// The MCP tools that return what an agent needs to judge with its own model
// (the *_context tools), in place of the CLI's --llm.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CONFLICTS_INSTRUCTIONS,
  changedBy,
  conflicts,
  conflictsContext,
} from "../../analysis/conflicts";
import { estimate, estimateContext } from "../../analysis/estimate";
import {
  customerView,
  MEETING_INSTRUCTIONS,
  meetingPlan,
} from "../../analysis/meeting";
import {
  defaultBacklogConfig,
  finishedStates,
} from "../../backlog/backlog-files";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import { findConcept } from "../../core/impact";
import { leadingGraph } from "../../core/lifecycle";
import { assessContext } from "../../llm/assess";
import { extractContext } from "../../llm/extract";
import { assessToJson } from "../../output";

import {
  DONE_DESCRIPTION,
  failUsage,
  json,
  jsonOf,
  READ_ONLY,
  SETTLED_DESCRIPTION,
  type ToolContext,
} from "../shared";

const ASSESS_INSTRUCTIONS =
  'For each item, decide whether the document needs an update because of `change`: none (still correct), minor (wording or details) or major (its substance no longer holds). A null change means the earlier version is unknown; compare with `content` of the target. unchanged: true means the target is unchanged by its version and in git, with no review request: there is nothing to review or record, so leave it. Otherwise an empty change ("") means git shows no change, but there is a reason to review it (a review request, or no version to compare): judge from `content` of the target (ADR-101). shown tells, for each dependency through which it sees the document, where that leads now, whether that is in effect (standing: live, rejected, retired, or null when it cannot be told) and what differs from the last review (since: target, standing, amended among others), and related what replaced or amends those, with the text of those in effect: read them too, as change does not show them. An item with askPerson has a dependency that is not in effect, or that cannot be told: do not judge it nor record a review; tell the user the reason. Record the review with propose_review (ADR-077): for none, as it is; for minor, with body, the wording fixed (verified is added and generated stays, ADR-063); for major, with body and meaningChanged: true (generated moves, so its dependents are to be reviewed). It settles the document\'s review requests in the same write (because picks them). Change other frontmatter keys with propose_update, and dependencies with propose_link; each result is the whole new file, so apply such a change first and call propose_review after it, on the written file. Show the user the proposals; do not write files without their consent. propose_review is refused while the document is older than a dependency that is neither named in ack nor the document of a review request it settles: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).';

const EXTRACT_INSTRUCTIONS =
  "Draft only what the meeting decided, assigned, required or flagged as a risk, and nothing that already exists in `documents` (link to those instead). Draft each with propose_document: frontmatter status: draft and derived_from: /<meeting path>, plus work_state (Task, Risk, Milestone) or decision_state (Decision), owner, due, depends_on, satisfies or blocks where the notes say so. Use the language of the notes. Show the user the drafts; do not write files without their consent.";

const ESTIMATE_INSTRUCTIONS =
  "For each item, estimate how much the change affects it: size none, small (wording or a few lines), medium (a part) or large (its substance or most of its work redone), and the person-hours to update it and do the work it stands for, or unknown. Weigh finished tasks to reopen and milestones at risk. Present it as a rough estimate to support the decision, not a quote, and do not write files.";

export function registerAssessContext(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "assess_context",
    {
      title: "Material to judge an impact",
      description:
        'For each direct dependent of a changed document: how it stands against the document by version, as impact tells it (version, reviewedVersion, since; ADR-092), what changed in the document since the dependent was last committed (change: a diff from git, "" when git shows none; null when the earlier text is unknown: no commit, or, when the version changed since the review, a commit that does not hold the version reviewed, as when both changes are in one commit, where the diff would show a part of the change or none: judge from the full text then; ADR-101), where what it names leads now and whether that is in effect (shown), what replaced or amends that (related, with the text of those in effect), and the dependent\'s text. An item with askPerson has no text: a person decides about it. Judge each other one, then record each review with propose_review.',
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
      if (target === null) return failUsage(`'${document}' is not a document`);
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
        // One for a person has no text to judge from.
        items: out.items.map((item, i) =>
          item.askPerson !== null
            ? item
            : {
                ...item,
                related: ctx.items[i]?.related,
                content: ctx.items[i]?.content,
              },
        ),
        instructions: ASSESS_INSTRUCTIONS,
      });
    },
  );
}

export function registerExtractContext(
  server: McpServer,
  { open }: ToolContext,
): void {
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
      if (found === null) return failUsage(`'${meeting}' is not a document`);
      return json({
        ...(await extractContext(bundle, found)),
        instructions: EXTRACT_INSTRUCTIONS,
      });
    },
  );
}

export function registerEstimateContext(
  server: McpServer,
  { open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "estimate_context",
    {
      title: "Material to estimate a change",
      description:
        "What changing the given documents would reach (documents, tasks by state, owners, finished tasks to reopen, milestones at risk), with the change request, the documents' text and instructions to size each document. step is the order to update and review them, upstream first.",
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
          .describe(`${DONE_DESCRIPTION}. Only Tasks and Milestones use them`),
      },
      annotations: READ_ONLY,
    },
    async ({ documents, request, done }) => {
      const bundle = await open();
      const targets: string[] = [];
      for (const d of documents ?? []) {
        const found = findConcept(bundle, d);
        if (found === null) return failUsage(`'${d}' is not a document`);
        if (!targets.includes(found)) targets.push(found);
      }
      const req = request === undefined ? null : findConcept(bundle, request);
      if (request !== undefined && req === null) {
        return failUsage(`'${request}' is not a document`);
      }
      if (targets.length === 0 && req !== null) {
        targets.push(
          ...changedBy(leadingGraph(bundle, buildGraph(bundle)), req),
        );
      }
      if (targets.length === 0) {
        return failUsage(
          "give documents, or a request that names what it changes in changes",
        );
      }
      const config = (await readConfig()) ?? defaultBacklogConfig();
      const report = estimate(bundle, buildGraph(bundle), targets, {
        request: req,
        done: finishedStates(done, config),
      });
      const ctx = await estimateContext(bundle, report);
      return jsonOf(bundle, {
        ...report,
        requestContent: ctx.request,
        contents: ctx.contents,
        instructions: ESTIMATE_INSTRUCTIONS,
      });
    },
  );
}

export function registerConflictsContext(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "conflicts_context",
    {
      title: "Material to judge overlapping change requests",
      description:
        "The conflicts result with, for each pair, the documents to read (materials), their text once each (texts) and instructions to judge whether both can be done.",
      inputSchema: {
        settled: z
          .array(z.string())
          .min(1)
          .optional()
          .describe(SETTLED_DESCRIPTION),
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
      return jsonOf(bundle, {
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
}

export function registerMeetingContext(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "meeting_context",
    {
      title: "Material to prepare a meeting on change requests",
      description:
        "For change requests to settle together: the people to invite (from Stakeholder documents), what the requests change and reach, where they overlap, the baselines they reach, and instructions to draft the agenda, the invitation and a Meeting document. audience customer leaves internal analysis out. Nothing is sent or written, and the bundle keeps no contact details.",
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
        if (path === null) return failUsage(`'${r}' is not a document`);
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
      const result = { ...view, instructions: MEETING_INSTRUCTIONS };
      // Nor the paths of the documents nothing is told of.
      return audience === "customer" ? json(result) : jsonOf(bundle, result);
    },
  );
}
