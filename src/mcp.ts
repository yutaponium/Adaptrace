// MCP server over stdio (ADR-012). Every tool reads the bundle from disk on
// each call. Tools never write files: the propose_* tools return the new
// content, a diff and what validate would say, and a person or the agent's
// own editor applies them (design principle 6 in AGENTS.md).
import { readFile, stat } from "node:fs/promises";
import { posix, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import pkg from "../package.json";
import { assessContext } from "./assess";
import {
  finishedConfig,
  finishedStates,
  loadBacklog,
  loadBacklogConfig,
  nowIso,
  planSync,
} from "./backlog";
import { board } from "./board";
import { type Bundle, loadBundle } from "./bundle";
import {
  CONFLICTS_INSTRUCTIONS,
  changedBy,
  conflicts,
  conflictsContext,
  SETTLED_STATES,
} from "./conflicts";
import { coverage, DONE_STATES, isWorkType } from "./coverage";
import { notBeforeLatest, validateAll } from "./drift";
import { estimate, estimateContext } from "./estimate";
import { extractContext } from "./extract";
import {
  addVerified,
  DELIMITER,
  editFrontmatter,
  parseDocument,
} from "./frontmatter";
import { buildGraph } from "./graph";
import { textHashedStamp } from "./hash";
import { health } from "./health";
import { lastUpdated, reviewRequests } from "./history";
import { findConcept, impact, stale } from "./impact";
import {
  ackedDocuments,
  partialSettle,
  removedDependencies,
  settledBecause,
} from "./link";
import { withoutFrontmatter } from "./llm";
import { customerView, MEETING_INSTRUCTIONS, meetingPlan } from "./meeting";
import {
  assessToJson,
  graphToJson,
  healthToJson,
  impactToJson,
  progressToJson,
  staleToJson,
  syncToJson,
} from "./output";
import { progress } from "./progress";
import { newDocument, proposal, withoutKeys } from "./propose";
import {
  fileSha256,
  localResources,
  recordResources,
  resolveLocal,
  resourceStates,
} from "./resource";
import { hiddenError } from "./stamp";
import { bodyText, contentChanged, withModified } from "./stamps";

export interface McpOptions {
  bundle: string;
  backlog: string;
}

type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function json(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

const ASSESS_INSTRUCTIONS =
  "For each item, decide whether the document needs an update because of `change`: none (still correct), minor (wording or details) or major (its substance no longer holds). A null change means the earlier version is unknown; compare with `content` of the target. For major, draft the new text with propose_update and body, which moves generated (if the document has review_requested entries the update settles, also unset them, or set the ones to keep, in the same call). For minor, a wording fix that keeps the meaning, propose_update with review: true and body: the body is replaced and the review added to verified, leaving generated as is (ADR-063), with review_requested as for none. For none, propose_update with review: true adds the review to verified, leaving generated as is (if the document has review_requested entries this review settles, also unset them, or set the ones to keep, in the same call); for a document with generated.at (or timestamp), the documents that depend on it are then not made out of date. Show the user the proposals; do not write files without their consent. A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).";

const EXTRACT_INSTRUCTIONS =
  "Draft only what the meeting decided, assigned, required or flagged as a risk, and nothing that already exists in `documents` (link to those instead). Draft each with propose_document: frontmatter status: draft and derived_from: /<meeting path>, plus state, owner, due, depends_on, satisfies or blocks where the notes say so. Use the language of the notes. Show the user the drafts; do not write files without their consent.";

const ESTIMATE_INSTRUCTIONS =
  "For each item, estimate how much the change affects it: size none, small (wording or a few lines), medium (a part) or large (its substance or most of its work redone), and the person-hours to update it and do the work it stands for, or unknown. Weigh finished tasks to reopen and milestones at risk. Present it as a rough estimate to support the decision, not a quote, and do not write files.";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

// A proposal whose frontmatter would not read back as YAML (a rewritten
// block can meet a layout editFrontmatter does not follow, such as a list
// broken by a comment at column 0) is refused rather than returned.
function proposeIfReadable(
  bundle: Bundle,
  path: string,
  before: string,
  text: string,
) {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) {
    return fail(
      "the proposed frontmatter would not read back as YAML; edit the document by hand",
    );
  }
  return json(proposal(bundle, path, before, text));
}

export function createServer(options: McpOptions): McpServer {
  const server = new McpServer({ name: "adaptrace", version: pkg.version });
  // The Backlog.md config for the finished states of stale and coverage: a
  // config.yml that cannot be read is left out (on stderr, not stdout).
  const readConfig = async () =>
    (await stat(options.backlog).catch(() => null))?.isDirectory()
      ? await finishedConfig(options.backlog, (m) =>
          console.error(`adaptrace: ${m}`),
        )
      : undefined;
  // The bundle may not exist yet: the Claude Code plugin starts the server
  // in every project (ADR-060). Each tool then says how to make one.
  const open = async () => {
    // Only a missing path is "not found"; another error (no permission, a
    // loop of links) is reported as it is.
    const info = await stat(options.bundle).catch((e: { code?: string }) => {
      if (e.code === "ENOENT") return null;
      // A file on the way, as in "index.md/.adaptrace".
      if (e.code === "ENOTDIR") return { isDirectory: () => false };
      throw e;
    });
    if (info !== null && !info.isDirectory()) {
      throw new Error(
        `'${resolve(options.bundle)}' is not a directory: give the bundle's directory to adaptrace mcp`,
      );
    }
    if (info === null) {
      // The full path shows a wrong working directory or --bundle.
      throw new Error(
        `bundle directory '${resolve(options.bundle)}' not found: if the bundle is elsewhere, give its path to adaptrace mcp (with the Claude Code plugin, turn its server off in /mcp and register adaptrace mcp <path> yourself), or create it with adaptrace init`,
      );
    }
    return loadBundle(options.bundle);
  };

  server.registerTool(
    "validate",
    {
      title: "Validate the bundle",
      description:
        "Check OKF conformance and dependencies (missing targets, cycles, deadlocks) of the whole bundle, and the dates: documents without generated, and content (the body, title, dependency keys, sources) changed without a new generated or verified (compared with the sha256 the latest record holds, or with git for a record without one; a content that matches the sha256 of a review_requested entry is Adaptrace's rewrite, not a missed update). Run it after editing a document by hand. With strict, also report the recommended keys of each type that live documents (not draft or deprecated) lack (missing-recommended). The CLI's --strict fails on every warning except stale-generated-skipped (about the clone, not a document), broken-link in log.md (a record), missing-recommended or a date-only invalid-datetime for occurred_at (the time may be unknown; ask the user, do not guess), and missing-content-hash and unknown-hash-method (records checked with git; do not write a sha256 by hand); do not edit documents for the first two. To clear stale-generated, call propose_update: with review: true when only the wording changed, or with the edit; it writes the record with its sha256.",
      inputSchema: {
        strict: z
          .boolean()
          .optional()
          .describe("Also report missing recommended keys"),
      },
      annotations: READ_ONLY,
    },
    async ({ strict }) =>
      json(validateAll(await open(), { strict: strict ?? false })),
  );

  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description:
        "List concept documents with their type, title, status, state and last update. Filters are exact matches.",
      inputSchema: {
        type: z.string().optional().describe("e.g. Requirement, Task"),
        state: z.string().optional(),
        status: z.string().optional().describe("draft, stable or deprecated"),
      },
      annotations: READ_ONLY,
    },
    async ({ type, state, status }) => {
      const bundle = await open();
      const updated = lastUpdated(bundle);
      const docs = [...bundle.concepts.values()]
        .map((c) => ({
          path: c.path,
          type: c.frontmatter.type ?? null,
          title: c.frontmatter.title ?? null,
          status: c.frontmatter.status ?? "stable",
          state: c.frontmatter.state ?? null,
          updated: updated.get(c.path)?.raw ?? null,
          // A later review that needed no change (verified.at), or null.
          reviewed: updated.get(c.path)?.reviewed?.raw ?? null,
        }))
        .filter(
          (d) =>
            (type === undefined || d.type === type) &&
            (state === undefined || d.state === state) &&
            (status === undefined || d.status === status),
        );
      return json(docs);
    },
  );

  server.registerTool(
    "read_document",
    {
      title: "Read a document",
      description:
        "Read one document: its text, frontmatter, the dependencies it declares and the documents that point at it.",
      inputSchema: {
        path: z
          .string()
          .describe("Bundle path or concept ID, e.g. tasks/mfa.md"),
      },
      annotations: READ_ONLY,
    },
    async ({ path }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
      const concept = bundle.concepts.get(found);
      const graph = buildGraph(bundle);
      const text = await readFile(posix.join(bundle.root, found), "utf8");
      return json({
        path: found,
        frontmatter: concept?.frontmatter,
        content: text,
        outgoing: graph.edges
          .filter((e) => e.from === found)
          .map(({ to, kind }) => ({ to, kind })),
        incoming: (graph.backlinks.get(found) ?? []).map(({ from, kind }) => ({
          from,
          kind,
        })),
      });
    },
  );

  server.registerTool(
    "graph",
    {
      title: "Dependency graph",
      description: "The dependency graph as nodes, edges and backlinks.",
      inputSchema: {
        references: z
          .boolean()
          .optional()
          .describe("Include body links as untyped edges"),
      },
      annotations: READ_ONLY,
    },
    async ({ references }) => {
      const bundle = await open();
      return json(graphToJson(bundle, buildGraph(bundle), references ?? false));
    },
  );

  server.registerTool(
    "impact",
    {
      title: "Impact of a change",
      description:
        "Documents to review when the given document changes, direct and indirect, with 'needsReview' for those older than it, or with a review request left whose because is the given document or one it supersedes, or that has no because or a because no longer in the bundle (ADR-067). Review them by ascending 'step' (upstream first), so each is reviewed once, after what it depends on.",
      inputSchema: { document: z.string() },
      annotations: READ_ONLY,
    },
    async ({ document }) => {
      const bundle = await open();
      const target = findConcept(bundle, document);
      if (target === null) return fail(`'${document}' is not a document`);
      return json(
        impactToJson(
          impact(bundle, buildGraph(bundle), lastUpdated(bundle), target),
        ),
      );
    },
  );

  server.registerTool(
    "progress",
    {
      title: "Review progress of a change request",
      description:
        "For each document a change request reaches, upstream first by 'step': 'reviewed', 'to-review' (its upstream is reviewed, but it is older than 'newer', has no date, has a review request left (requested: true; ADR-067: removing the entry settles it), or is a draft (draft: true, status: draft, not approved yet: a review does not clear it; it clears when approved, with the status key removed (or set to stable), or when deprecated): review it now) or 'waiting' (for the documents in 'waitingFor'). waitsForDraft marks a waiting document (not a draft) whose wait leads, through other waiting ones, to a draft: it cannot be reviewed until the draft is settled. drafts and waitingForDrafts count the two kinds. 'done' is true when all are reviewed. To record a review that needed no change, call propose_update with review: true (it adds to verified; if the document has review_requested entries this review settles, also unset them, or set the ones to keep; an update that settles them does the same in the same call). A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
      inputSchema: { request: z.string() },
      annotations: READ_ONLY,
    },
    async ({ request }) => {
      const bundle = await open();
      const found = findConcept(bundle, request);
      if (found === null) return fail(`'${request}' is not a document`);
      return json(
        progressToJson(
          progress(bundle, buildGraph(bundle), lastUpdated(bundle), found),
        ),
      );
    },
  );

  server.registerTool(
    "assess_context",
    {
      title: "Material to judge an impact",
      description:
        "For each direct dependent of a changed document: what changed in it since the dependent was last updated (a diff from git) and the dependent's text. Judge each, then draft changes with propose_update.",
      inputSchema: {
        document: z.string(),
        all: z
          .boolean()
          .optional()
          .describe("Also dependents that are not older than the document"),
      },
      annotations: READ_ONLY,
    },
    async ({ document, all }) => {
      const bundle = await open();
      const target = findConcept(bundle, document);
      if (target === null) return fail(`'${document}' is not a document`);
      const ctx = await assessContext(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        target,
        { all },
      );
      const out = assessToJson(ctx, null);
      return json({
        ...out,
        content: ctx.content,
        items: out.items.map((item, i) => ({
          ...item,
          content: ctx.items[i]?.content,
        })),
        instructions: ASSESS_INSTRUCTIONS,
      });
    },
  );

  server.registerTool(
    "extract_context",
    {
      title: "Material to draft documents from a meeting",
      description:
        "The meeting notes and the documents that already exist, with instructions to draft the decisions, tasks, requirements and risks it produced. Draft each with propose_document.",
      inputSchema: { meeting: z.string() },
      annotations: READ_ONLY,
    },
    async ({ meeting }) => {
      const bundle = await open();
      const found = findConcept(bundle, meeting);
      if (found === null) return fail(`'${meeting}' is not a document`);
      return json({
        ...(await extractContext(bundle, found)),
        instructions: EXTRACT_INSTRUCTIONS,
      });
    },
  );

  server.registerTool(
    "estimate_context",
    {
      title: "Material to estimate a change",
      description:
        "What changing the given documents would reach (documents, tasks by state, owners, finished tasks to reopen, milestones at risk), with the change request and the documents' text, and instructions to size each document. Each item's 'step' is the order to update and review it, upstream first. Nothing is written.",
      inputSchema: {
        documents: z
          .array(z.string())
          .optional()
          .describe(
            "The documents the change starts from; without them, the request's changes",
          ),
        request: z.string().optional().describe("The change request document"),
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(
            `state values that mean a Task or a Milestone is finished, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added (even with done), and without done the ones before it are taken out of the defaults; other types use done or the defaults only. A status: draft document is not finished`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ documents, request, done }) => {
      const bundle = await open();
      const targets: string[] = [];
      for (const d of documents ?? []) {
        const found = findConcept(bundle, d);
        if (found === null) return fail(`'${d}' is not a document`);
        if (!targets.includes(found)) targets.push(found);
      }
      const req = request === undefined ? null : findConcept(bundle, request);
      if (request !== undefined && req === null) {
        return fail(`'${request}' is not a document`);
      }
      if (targets.length === 0 && req !== null) {
        targets.push(...changedBy(buildGraph(bundle), req));
      }
      if (targets.length === 0) {
        return fail(
          "give documents, or a request that names what it changes in changes",
        );
      }
      const config = await loadBacklogConfig(options.backlog);
      const report = estimate(bundle, buildGraph(bundle), targets, {
        request: req,
        done: finishedStates(done, config),
      });
      const ctx = await estimateContext(bundle, report);
      return json({
        ...report,
        requestContent: ctx.request,
        contents: ctx.contents,
        instructions: ESTIMATE_INSTRUCTIONS,
      });
    },
  );

  server.registerTool(
    "conflicts",
    {
      title: "Change requests that overlap",
      description:
        "Change requests not yet decided (state not in settled) whose changes reach the same documents, through the dependencies: pairs with the documents both would change (sharedTargets) and both reach (overlap). Such requests may contradict each other: read them (read_document) and judge whether they can both be done; to prepare a meeting, the owners of the overlapping documents and each request's requested_by are the people involved. unlinked lists the change requests that name no live document in changes, so they could not be compared; noChanges those with changes: null, which change no existing document (such as a new feature). Nothing is written.",
      inputSchema: {
        settled: z
          .array(z.string())
          .min(1)
          .optional()
          .describe(
            `state values that mean decided, in any case (default ${SETTLED_STATES.join(", ")})`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ settled }) => {
      const bundle = await open();
      return json(conflicts(bundle, buildGraph(bundle), settled));
    },
  );

  server.registerTool(
    "conflicts_context",
    {
      title: "Material to judge overlapping change requests",
      description:
        "The conflicts result with, for each pair (materials), the documents to read in full, and their text once each by path (texts), and instructions to judge whether both can be done. Nothing is written.",
      inputSchema: {
        settled: z
          .array(z.string())
          .min(1)
          .optional()
          .describe(
            `state values that mean decided, in any case (default ${SETTLED_STATES.join(", ")})`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ settled }) => {
      const bundle = await open();
      const report = conflicts(bundle, buildGraph(bundle), settled);
      const contexts = await conflictsContext(bundle, report);
      // Each text once, by path; each pair names the paths to read.
      const texts: Record<string, string> = {};
      for (const c of contexts) {
        texts[c.pair.a] = c.a;
        texts[c.pair.b] = c.b;
        Object.assign(texts, c.targets);
      }
      return json({
        ...report,
        materials: contexts.map((c) => ({
          a: c.pair.a,
          b: c.pair.b,
          targets: Object.keys(c.targets),
          others: c.others,
        })),
        texts,
        instructions: CONFLICTS_INSTRUCTIONS,
      });
    },
  );

  server.registerTool(
    "meeting_context",
    {
      title: "Material to prepare a meeting on change requests",
      description:
        "For the change requests to settle together: the people to invite (names, sides from Stakeholder documents, roles), what the requests change and reach, where they overlap, the baselines they reach, and instructions to draft the agenda, the invitation and a Meeting document. audience internal is the team's meeting first; customer leaves internal analysis out. No contact details are kept in the bundle, nothing is sent and nothing is written.",
      inputSchema: {
        requests: z.array(z.string()).min(1).describe("The change requests"),
        audience: z
          .enum(["internal", "customer"])
          .optional()
          .describe("internal (default) or customer"),
      },
      annotations: READ_ONLY,
    },
    async ({ requests, audience }) => {
      const bundle = await open();
      const found: string[] = [];
      for (const r of requests) {
        const path = findConcept(bundle, r);
        if (path === null) return fail(`'${r}' is not a document`);
        if (!found.includes(path)) found.push(path);
      }
      const plan = meetingPlan(
        bundle,
        buildGraph(bundle),
        found,
        audience ?? "internal",
      );
      // For the customer, the same view as the CLI (ADR-025).
      const view = customerView(plan);
      return json({ ...view, instructions: MEETING_INSTRUCTIONS });
    },
  );

  server.registerTool(
    "stale",
    {
      title: "Stale documents",
      description:
        "Documents older than a direct dependency, whose local files named in resource or sources[].resource changed since their SHA-256 was recorded or have none recorded (kind resource-changed / resource-unrecorded: review the document against the file, then propose_update with review: true, which records the SHA-256 and verified), rewritten by Adaptrace (supersede moving a dependency, for example) with a review request still there (kind review-requested, with by, at and because: the document the rewrite came from), or past their stale_after. A request stays until its entry in review_requested is removed; a newer generated or verified does not settle it (ADR-067). Review the document, then settle the request with propose_update: review: true with unset ['review_requested'] (or set it to the entries to keep) when no change was needed, or an edit that also removes the entry. done is true for a document whose state is a done one (finished work, such as a Task done or a Risk closed): it is still listed, as a change upstream may mean reopening it, but it is not work in progress. A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
      inputSchema: {
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(
            `state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added (even with done), and without done the ones before it are taken out of the defaults; other types use done or the defaults only. A status: draft document is not finished`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ done }) => {
      const bundle = await open();
      return json(
        staleToJson(
          stale(
            bundle,
            buildGraph(bundle),
            lastUpdated(bundle),
            new Date(),
            resourceStates(bundle),
            finishedStates(done, await readConfig()),
          ),
        ),
      );
    },
  );

  server.registerTool(
    "health",
    {
      title: "Health of the dependencies",
      description:
        "Suggestions to tidy the dependencies, none of them errors: live documents that still point at a deprecated one, supersedes and changes left out (deprecated-target, with replacedBy: the live documents that supersede it), propagating dependencies already reached through a longer path of the same key over live documents, or listed twice (redundant-dependency, with via), and live documents with no dependency to or from another live one, except replacements of deprecated ones and Stakeholders named in owner, requested_by or participants (orphan). Show each to a person; change nothing without their approval.",
      annotations: READ_ONLY,
    },
    async () => {
      const bundle = await open();
      return json(healthToJson(health(bundle, buildGraph(bundle))));
    },
  );

  server.registerTool(
    "coverage",
    {
      title: "Requirement coverage",
      description:
        "For each requirement (type Requirement unless types is given), the live documents that satisfy it, and its status: uncovered (nothing that counts satisfies it), open (one of them is not done: a Task or a Milestone whose state is not a done one, a requirement not covered (status), or any document with status: draft (draft: true, not approved yet)) or covered. With milestone, only the milestone's scope: what it waits for through depends_on and blocks, followed on through Tasks and Milestones and through the Tasks (not those another Milestone waits for) and requirements that satisfy a requirement in it, and the requirements that work (and the milestone) satisfies. A requirement in the scope counts everything that satisfies it; another shown one counts only Tasks and Milestones in the scope (counted false for the others: another release). scope lists the documents in it, nearest first, with owner, due, late (a Task or a Milestone not done, due after the milestone), draft (status: draft: not approved, so not done whatever its state) and, for Tasks and Milestones, done. Nothing is written.",
      inputSchema: {
        milestone: z.string().optional(),
        types: z
          .array(
            z
              .string()
              .trim()
              .min(1)
              .refine((t) => !isWorkType(t), {
                message: "Tasks and Milestones are work, not requirements",
              }),
          )
          .min(1)
          .optional(),
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(
            `state values that mean a Task or a Milestone is done, in any case (default ${DONE_STATES.join(", ")}), as for stale. For Tasks, the Backlog.md config.yml statuses change them: the last one is added (even with done), and without done the ones before it are taken out of the defaults; other types use done or the defaults only. A status: draft document is not finished; doneTasks in the result lists the values for Tasks`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ milestone, types, done }) => {
      const bundle = await open();
      let found: string | undefined;
      if (milestone !== undefined) {
        const path = findConcept(bundle, milestone);
        if (path === null) return fail(`'${milestone}' is not a document`);
        const fm = bundle.concepts.get(path)?.frontmatter;
        if (fm?.type !== "Milestone" || fm.status === "deprecated") {
          return fail(`'${milestone}' is not a live Milestone`);
        }
        found = path;
      }
      return json(
        coverage(bundle, buildGraph(bundle), {
          milestone: found,
          types,
          done: finishedStates(done, await readConfig()),
        }),
      );
    },
  );

  server.registerTool(
    "board",
    {
      title: "Task board",
      description:
        "Tasks grouped by state, with the unfinished tasks each one waits for. A task is finished when it is not status: draft and its state is a finished value (see done).",
      inputSchema: {
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(
            `state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added (even with done), and without done the ones before it are taken out of the defaults; other types use done or the defaults only. A status: draft document is not finished`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ done }) => {
      const bundle = await open();
      const config = await loadBacklogConfig(options.backlog);
      return json({
        columns: board(
          bundle,
          buildGraph(bundle),
          config,
          finishedStates(done, config).tasks,
        ),
      });
    },
  );

  server.registerTool(
    "sync_plan",
    {
      title: "Backlog.md sync plan",
      description:
        "What `adaptrace sync` would change between Tasks and Backlog.md, including conflicts. Never writes; run `adaptrace sync --write` to apply.",
      inputSchema: {
        direction: z.enum(["both", "import", "export"]).optional(),
      },
      annotations: READ_ONLY,
    },
    async ({ direction }) => {
      const bundle = await open();
      // As the CLI: without Backlog.md there is nothing to sync with, not
      // a plan to export every Task.
      const found = await stat(options.backlog).catch(() => null);
      if (!found?.isDirectory()) {
        return fail(
          `Backlog.md directory '${resolve(options.backlog)}' not found; this bundle is not synced with Backlog.md`,
        );
      }
      const backlog = await loadBacklog(options.backlog);
      const plan = planSync(bundle, backlog, {
        direction,
        generatedBy: `adaptrace/${pkg.version}`,
      });
      return json(syncToJson(plan, false));
    },
  );

  server.registerTool(
    "propose_document",
    {
      title: "Propose a new document",
      description:
        "Draft a new concept document. Returns its content, a diff, the validate issues it would have, and missingRecommended: the keys recommended for its type that it lacks (e.g. state and owner for a Task; occurred_at, channel and participants for a Communication). Ask the user for those rather than guessing. For the basis of a Requirement, Decision or Acceptance, ask for the documents in the bundle (derived_from, depends_on) or the material outside it, such as an RFP or a proposal (sources, a list of mappings such as [{title: 'RFP v2'}] or [{resource: '../rfp.pdf'}]); if the user says there is none, set derived_from to null. Likewise, set any other recommended key to null when the user confirms it has no value (no owner yet, or no changes for a request for something new); never null to silence the warning. Nothing is written: apply the content yourself after review.",
      inputSchema: {
        path: z
          .string()
          .describe("Bundle path for the new file, e.g. tasks/mfa.md"),
        type: z.string().describe("e.g. Requirement, Decision, Task"),
        title: z.string(),
        frontmatter: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("More keys, e.g. state, depends_on, satisfies"),
        body: z.string().optional(),
        by: z
          .string()
          .optional()
          .describe(
            "Actor for by of created, modified and generated, e.g. claude-code/1.0 or human:tanaka",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ path, type, title, frontmatter, body, by }) => {
      const bundle = await open();
      const drafted = newDocument(bundle, {
        path,
        type,
        title,
        frontmatter,
        body,
        by: by ?? `adaptrace/${pkg.version}`,
        at: nowIso(new Date()),
      });
      if ("error" in drafted) {
        return fail(
          drafted.exists
            ? `${drafted.error}; use propose_update`
            : drafted.error,
        );
      }
      return json({
        ...drafted.proposal,
        missingRecommended: drafted.missingRecommended,
      });
    },
  );

  server.registerTool(
    "propose_update",
    {
      title: "Propose a change to a document",
      description:
        "Draft a change to an existing document: set or remove frontmatter keys and/or replace the body. modified is set to now; generated is set to now only when the content changes: the body, title, a dependency key or sources (ADR-063), not state, owner or tags alone. created, generated, modified and timestamp in set or unset are ignored (timestamp goes when generated is written), and an edit left with nothing else is refused. With review: true, record a review that needed no change of meaning instead: an entry for now is added to verified and generated stays; with it, set or unset may only touch review_requested, to remove the review requests this review settles, and body may fix the wording. With or without review, set of review_requested only keeps entries there now (entries stale cannot read stay; unset is refused while there are any); while a readable request without a sha256 is there, every readable request is removed together (ADR-072), and an edit that removes requests without changing the content is refused: use review: true (ADR-067: a request stays until its entry is removed; dates do not settle it). Either way, the SHA-256 of the local files named in resource and sources (resource_sha256, sources[].sha256) is set to what they are now with review: true, or with resources: true for an edit. generated and verified are written with the sha256 of the content they record (ADR-064). Returns the new content, a diff and the validate issues. Nothing is written. A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
      inputSchema: {
        path: z.string(),
        set: z.record(z.string(), z.unknown()).optional(),
        unset: z.array(z.string()).optional(),
        body: z.string().optional().describe("New body, replacing the old one"),
        by: z
          .string()
          .optional()
          .describe(
            "Actor for by of modified, and of generated (or verified with review); at is set to now",
          ),
        resources: z
          .boolean()
          .optional()
          .describe(
            "With an edit: also record the SHA-256 the files named in resource and sources have now (review: true always does)",
          ),
        review: z
          .boolean()
          .optional()
          .describe(
            "Record a review that needed no change of meaning in verified; set or unset only for review_requested (the requests it settles), and body only to fix the wording",
          ),
        ack: z
          .array(z.string())
          .optional()
          .describe(
            "With review: true, or an edit that removes review requests: dependencies (bundle paths) that changed after the document and that the person reviewed it against too. Such a call is refused while the document is older than a dependency not named here, other than the documents of its review requests (settled or kept) and the dependencies the edit removes (ADR-072). Refused with other calls",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({
      path,
      set: setIn,
      unset: unsetIn,
      body,
      by,
      review,
      resources,
      ack,
    }) => {
      let set = setIn;
      let unset = unsetIn;
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
      if (unset?.includes("type")) {
        return fail("'type' is required by OKF and cannot be removed");
      }
      if (
        set &&
        "type" in set &&
        (typeof set.type !== "string" || set.type.trim() === "")
      ) {
        return fail("'type' must be a non-empty string");
      }
      const concept = bundle.concepts.get(found);
      const before = await readFile(posix.join(bundle.root, found), "utf8");
      // Not before its latest record (ADR-064): modified and the record
      // written then share one time.
      const stamp = notBeforeLatest(
        { by: by ?? `adaptrace/${pkg.version}`, at: nowIso(new Date()) },
        before,
      );
      if (review) {
        // Empty values change nothing; agents often send them. Only the
        // review requests the review settles may go with it (ADR-067), and
        // a body that fixes the wording only (ADR-063).
        const other = (k: string) => k !== "review_requested";
        if (Object.keys(set ?? {}).some(other) || (unset ?? []).some(other)) {
          return fail(
            "review records a review that needed no change of meaning: set or unset nothing but review_requested (a body that only fixes the wording may go with it)",
          );
        }
        // A wording fix keeps the text: an empty body would erase it.
        if (body !== undefined && withoutFrontmatter(body).trim() === "") {
          return fail(
            "an empty body is no wording fix; leave out body to record the review, or edit without review: true",
          );
        }
        let settleSet: Record<string, unknown> = {};
        let settleUnset: string[] = [];
        const settling = settleRequests(
          concept?.frontmatter.review_requested,
          set,
          unset,
        );
        if ("error" in settling) return fail(settling.error);
        const current = concept?.frontmatter.review_requested;
        // A key left with no value (null) or an empty list goes too.
        const removes =
          settling.kept !== undefined &&
          (current === null ||
            (settling.kept.length === 0 && current !== undefined) ||
            settling.kept.length !==
              (Array.isArray(current) ? current.length : 0));
        if (settling.kept !== undefined && removes) {
          const partial = partialSettle(
            found,
            Array.isArray(current) ? current : [],
            settling.kept,
            "remove every readable request",
          );
          if (partial !== null) return fail(partial);
          if (settling.kept.length === 0) settleUnset = ["review_requested"];
          else settleSet = { review_requested: settling.kept };
        }
        // A review covers every dependency changed since: those not
        // reviewed must not be settled with it (ADR-072).
        const settledFrom = [
          ...(removes
            ? settledBecause(
                bundle,
                found,
                Array.isArray(current) ? current : [],
                settling.kept ?? [],
              )
            : []),
        ];
        const acked = ackedDocuments(bundle, ack ?? [], "ack");
        if ("error" in acked) return fail(acked.error);
        const hidden = hiddenError(
          bundle,
          found,
          [...acked, ...settledFrom],
          "ack",
        );
        if (hidden !== null) return fail(hidden);
        const settled =
          Object.keys(settleSet).length > 0 || settleUnset.length > 0
            ? editFrontmatter(before, settleSet, settleUnset)
            : before;
        if (
          settling.kept !== undefined &&
          !requestsReadBack(settled, removes ? settling.kept : undefined)
        ) {
          return fail(REQUESTS_NOT_EDITABLE);
        }
        // A wording fix keeps generated: the meaning did not change.
        const worded =
          body === undefined
            ? settled
            : editFrontmatter(settled, {}, [], withoutFrontmatter(body));
        // With the hash of the content it reviewed (ADR-064).
        const reviewed = addVerified(
          worded,
          textHashedStamp(stamp, worded, found),
        );
        if (reviewed === null) {
          return fail(
            "could not add to verified without losing an earlier entry; edit it by hand",
          );
        }
        // Reviewed against the files it names as they are now (ADR-022).
        const record = concept ? recordResources(bundle, concept) : {};
        const text = withModified(
          Object.keys(record).length > 0
            ? editFrontmatter(reviewed, record)
            : reviewed,
          stamp,
        );
        return proposeIfReadable(bundle, found, before, text);
      }
      // Settling requests with an edit: only removals, as with review.
      const settling = settleRequests(
        concept?.frontmatter.review_requested,
        set,
        unset,
      );
      if ("error" in settling) return fail(settling.error);
      // Whether the edit settles requests, and whether it removes any: an
      // edit that keeps them all leaves the key as written.
      let settles = false;
      if (settling.kept !== undefined) {
        const current = concept?.frontmatter.review_requested;
        const count = Array.isArray(current) ? current.length : 0;
        // A key left with no value (null) or an empty list goes too.
        settles =
          current === null ||
          (settling.kept.length === 0 && current !== undefined) ||
          settling.kept.length !== count;
        set = { ...(set ?? {}) };
        delete set.review_requested;
        unset = (unset ?? []).filter((k) => k !== "review_requested");
        if (settles) {
          const partial = partialSettle(
            found,
            Array.isArray(current) ? current : [],
            settling.kept,
            "remove every readable request",
          );
          if (partial !== null) return fail(partial);
          if (settling.kept.length === 0) unset.push("review_requested");
          else set.review_requested = settling.kept;
          // Settling with an edit moves generated past every dependency,
          // as settle --changed: the others must have been looked at
          // (ADR-072).
          const acked = ackedDocuments(bundle, ack ?? [], "ack");
          if ("error" in acked) return fail(acked.error);
          const hidden = hiddenError(
            bundle,
            found,
            [
              ...acked,
              ...removedDependencies(
                bundle,
                found,
                concept?.frontmatter ?? {},
                set,
                unset,
              ),
              ...settledBecause(
                bundle,
                found,
                Array.isArray(current) ? current : [],
                settling.kept,
              ),
            ],
            "ack",
          );
          if (hidden !== null) return fail(hidden);
        }
      }
      if ((ack ?? []).length > 0 && !settles) {
        return fail(
          "ack is for a review (review: true) or an edit that settles review requests",
        );
      }
      // The dates are Adaptrace's to set (ADR-063): created is the
      // creation record, which no edit rewrites, and timestamp goes only
      // when generated replaces it.
      const managed = ["created", "generated", "modified", "timestamp"];
      set = withoutKeys(set ?? {}, managed);
      unset = (unset ?? []).filter((k) => !managed.includes(k));
      // Nothing left to change: resources alone records the files' SHA-256
      // with a review instead.
      if (
        Object.keys(set).length === 0 &&
        unset.length === 0 &&
        body === undefined
      ) {
        return fail(
          resources
            ? "resources records the files' sha256 along with an edit; to record them without one, use review: true"
            : settling.kept !== undefined
              ? "keeping every review request changes nothing: remove the requests a review settles, with review: true when nothing else changes"
              : "nothing to change: created, modified, generated and timestamp are set by Adaptrace (fix a malformed created or modified by hand); give the keys or the body to change",
        );
      }
      // With resources: hash the files as the edit leaves the frontmatter,
      // so the caller's own resource and sources are what get hashed, and
      // drop a resource_sha256 left without a local resource.
      const edited = concept && {
        ...concept,
        frontmatter: {
          ...withoutKeys(concept.frontmatter, unset ?? []),
          ...(set ?? {}),
        },
      };
      const record = resources && edited ? recordResources(bundle, edited) : {};
      // A record describes only the file it was computed from: drop it when
      // no local resource is left, or when resource now names a file that
      // cannot be hashed yet.
      const top =
        edited === undefined
          ? undefined
          : localResources(bundle, edited).find((r) => r.key === "resource");
      // The old record goes when resource is removed or moved, unless the
      // new file is hashed (resources) and matches it.
      // Moved means it names another file now (not just written another
      // way), or it is gone.
      const moved =
        concept !== undefined &&
        (unset?.includes("resource") ||
          (set?.resource !== undefined &&
            resolveLocal(bundle, concept, set.resource) !==
              resolveLocal(bundle, concept, concept.frontmatter.resource)));
      const leftover =
        moved &&
        edited !== undefined &&
        edited.frontmatter.resource_sha256 !== undefined &&
        !(set && "resource_sha256" in set) &&
        (top === undefined || !resources || fileSha256(top.file) === null)
          ? ["resource_sha256"]
          : [];
      // An empty body erases the document: no edit means that.
      if (body !== undefined && withoutFrontmatter(body).trim() === "") {
        return fail(
          "an empty body would erase the document; give the new body, or leave out body to change only keys",
        );
      }
      const rewritten = editFrontmatter(
        before,
        { ...withoutKeys(set, leftover), ...record },
        [...unset, ...leftover],
        body === undefined ? undefined : withoutFrontmatter(body),
      );
      // An edit that leaves the file as it was changes nothing: modified
      // would record a change that did not happen.
      if (rewritten === before || sameDocument(before, rewritten)) {
        return fail(
          "nothing to change: the document already has these values and this body",
        );
      }
      // generated moves only when the content changed: the body, title, a
      // dependency key or sources, as read (ADR-063). modified always.
      const changed = contentChanged(before, rewritten, found);
      const text = withModified(
        changed
          ? editFrontmatter(
              rewritten,
              {
                generated: textHashedStamp(stamp, rewritten, found),
              },
              ["timestamp"],
            )
          : rewritten,
        stamp,
      );
      if (
        settling.kept !== undefined &&
        settles &&
        !requestsReadBack(text, settling.kept)
      ) {
        return fail(REQUESTS_NOT_EDITABLE);
      }
      // A request is settled with a review or a change of the content
      // (ADR-067): an edit that changes no content records neither.
      // Naming the requests but keeping them all, with nothing else
      // changed, is no edit either.
      if (
        settling.kept !== undefined &&
        !changed &&
        (settles || rewritten === before)
      ) {
        return fail(
          "this edit changes no content (body, title, dependency keys or sources), so it records no review: settle review_requested with review: true, and make the other changes in another call",
        );
      }
      return proposeIfReadable(bundle, found, before, text);
    },
  );

  return server;
}

// Whether two versions read the same: the frontmatter as parsed, and the
// body as compared for content (bodyText).
function sameDocument(a: string, b: string): boolean {
  const x = parseDocument(a);
  const y = parseDocument(b);
  return (
    x.ok &&
    y.ok &&
    canonical(x.frontmatter) === canonical(y.frontmatter) &&
    bodyText(x.body) === bodyText(y.body)
  );
}

const REQUESTS_NOT_EDITABLE =
  "review_requested cannot be changed safely in this frontmatter (a quoted key, or a comment at column 0 inside the list, for example); edit it by hand";

// Whether review_requested reads back from `text` as `kept` (absent when
// empty), written under one key. Undefined kept: left as it was, checked
// only for one key.
function requestsReadBack(text: string, kept: unknown[] | undefined): boolean {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  const keys = lines
    .slice(1, end === -1 ? lines.length : end)
    .filter((l) => /^(["']?)review_requested\1\s*:/.test(l)).length;
  if (keys > 1) return false;
  if (kept === undefined) return true;
  const back = parseDocument(text);
  if (!back.ok) return false;
  const value = back.frontmatter?.review_requested;
  return kept.length === 0
    ? value === undefined
    : canonical(value) === canonical(kept);
}

const KEPT_REQUESTS_ONLY =
  "set review_requested only to entries it has now (the requests not settled), each once; use unset to remove them all. Entries stale cannot read stay anyway. While a readable request without a sha256 is there, every readable request is removed together";

// What set and unset of review_requested leave (ADR-067): only removals
// of the requests there now. No kept when neither names the key.
function settleRequests(
  written: unknown,
  set: Record<string, unknown> | undefined,
  unset: string[] | undefined,
): { kept?: unknown[] } | { error: string } {
  const inSet = set !== undefined && "review_requested" in set;
  const inUnset = unset?.includes("review_requested") ?? false;
  if (!inSet && !inUnset) return {};
  if (inSet && inUnset) {
    return { error: "give review_requested in set or in unset, not both" };
  }
  if (written !== undefined && written !== null && !Array.isArray(written)) {
    return {
      error:
        "review_requested is not a list; fix it by hand (validate reports it)",
    };
  }
  // unset removes every request; entries stale cannot read would stay
  // without anyone being told, so they are fixed by hand first.
  if (
    inUnset &&
    Array.isArray(written) &&
    written.some(
      (e) =>
        reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1,
    )
  ) {
    return {
      error:
        "review_requested has entries that cannot be read (validate reports them); fix or remove them by hand first, or set the entries to keep",
    };
  }
  const kept = keptRequests(written, inSet ? set?.review_requested : []);
  return kept === null ? { error: KEPT_REQUESTS_ONLY } : { kept };
}

// JSON with the keys of objects in order, so the order they were written
// in does not matter.
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

// The review_requested to write when `sent` lists the requests to keep
// (ADR-067): the entries written now, in their order and as written,
// that `sent` names by by, at and because, each once. Entries stale
// cannot read stay, since nobody could have reviewed them. Null when
// `sent` is not a list of entries there now.
function keptRequests(written: unknown, sent: unknown): unknown[] | null {
  if (!Array.isArray(sent)) return null;
  const key = (e: unknown) => {
    if (typeof e !== "object" || e === null || Array.isArray(e)) return null;
    const o = e as Record<string, unknown>;
    const at = typeof o.at === "string" ? new Date(o.at).getTime() : Number.NaN;
    return JSON.stringify([
      o.by,
      Number.isNaN(at) ? o.at : at,
      typeof o.because === "string" ? o.because : null,
    ]);
  };
  const entries = Array.isArray(written) ? written : [];
  const readable = entries.map(
    (e) => reviewRequests({ frontmatter: { review_requested: [e] } }).length,
  );
  const keys = entries.map((e, n) => (readable[n] === 1 ? key(e) : null));
  const keep = entries.map((_, n) => readable[n] !== 1);
  for (const e of sent) {
    // An entry stale cannot read stays anyway: one sent as it is written
    // is fine; any other is a mistake, not a removal.
    if (
      reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1
    ) {
      const same = entries.some(
        (w, n) => readable[n] !== 1 && canonical(w) === canonical(e),
      );
      if (!same) return null;
      continue;
    }
    const k = key(e);
    const n = keys.findIndex((x, m) => x !== null && x === k && !keep[m]);
    if (k === null || n === -1) return null;
    keep[n] = true;
  }
  return entries.filter((_, n) => keep[n]);
}

// Serves until the client closes stdin.
export async function serve(options: McpOptions): Promise<void> {
  const server = createServer(options);
  const closed = new Promise<void>((resolve) => {
    process.stdin.once("end", resolve);
    process.stdin.once("close", resolve);
  });
  await server.connect(new StdioServerTransport());
  await closed;
  await server.close();
}
