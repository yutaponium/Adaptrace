// The MCP tools that return what an agent needs to judge with its own model
// (the *_context tools), in place of the CLI's --llm.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { assessContext } from "../../assess";
import { defaultBacklogConfig, finishedStates } from "../../backlog";
import {
  CONFLICTS_INSTRUCTIONS,
  changedBy,
  conflicts,
  conflictsContext,
  SETTLED_STATES,
} from "../../conflicts";
import { DONE_STATES } from "../../coverage";
import { estimate, estimateContext } from "../../estimate";
import { extractContext } from "../../extract";
import { buildGraph } from "../../graph";
import { lastUpdated } from "../../history";
import { findConcept } from "../../impact";
import { customerView, MEETING_INSTRUCTIONS, meetingPlan } from "../../meeting";
import { assessToJson } from "../../output";

import { fail, json, READ_ONLY, type ToolContext } from "../shared";

const ASSESS_INSTRUCTIONS =
  "For each item, decide whether the document needs an update because of `change`: none (still correct), minor (wording or details) or major (its substance no longer holds). A null change means the earlier version is unknown; compare with `content` of the target. For major, draft the new text with propose_update and body, which moves generated (if the document has review_requested entries the update settles, also unset them, or set the ones to keep, in the same call). For minor, a wording fix that keeps the meaning, propose_update with review: true and body: the body is replaced and the review added to verified, leaving generated as is (ADR-063), with review_requested as for none. For none, propose_update with review: true adds the review to verified, leaving generated as is (if the document has review_requested entries this review settles, also unset them, or set the ones to keep, in the same call); for a document with generated.at (or timestamp), the documents that depend on it are then not made out of date. Show the user the proposals; do not write files without their consent. A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).";

const EXTRACT_INSTRUCTIONS =
  "Draft only what the meeting decided, assigned, required or flagged as a risk, and nothing that already exists in `documents` (link to those instead). Draft each with propose_document: frontmatter status: draft and derived_from: /<meeting path>, plus state, owner, due, depends_on, satisfies or blocks where the notes say so. Use the language of the notes. Show the user the drafts; do not write files without their consent.";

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
      if (found === null) return fail(`'${meeting}' is not a document`);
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
            `state values that mean a Task or a Milestone is finished, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added and the ones before it are taken out, with done too; other types use done or the defaults only. A status: draft document is not finished`,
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
      const config = (await readConfig()) ?? defaultBacklogConfig();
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
}
