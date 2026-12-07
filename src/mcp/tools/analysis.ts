// MCP server over stdio (ADR-012). Every tool reads the bundle from disk on
// each call. Tools never write files: the propose_* tools return the new
// content, a diff and what validate would say, and a person or the agent's
// own editor applies them (design principle 6 in AGENTS.md).
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import {
  defaultBacklogConfig,
  finishedStates,
  loadBacklog,
  planSync,
} from "../../backlog";
import { board } from "../../board";
import { conflicts, SETTLED_STATES } from "../../conflicts";
import { coverage, DONE_STATES, isWorkType } from "../../coverage";
import { buildGraph } from "../../graph";
import { health } from "../../health";
import { lastUpdated } from "../../history";
import { findConcept, impact, stale } from "../../impact";
import {
  healthToJson,
  impactToJson,
  progressToJson,
  staleToJson,
  syncToJson,
} from "../../output";
import { progress } from "../../progress";
import { resourceStates } from "../../resource";

import { fail, json, READ_ONLY, type ToolContext } from "../shared";

export function registerImpact(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
}

export function registerProgress(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
}

export function registerConflicts(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
}

export function registerStale(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
            `state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added and the ones before it are taken out, with done too; other types use done or the defaults only. A status: draft document is not finished`,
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
}

export function registerHealth(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
}

export function registerCoverage(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
            `state values that mean a Task or a Milestone is done, in any case (default ${DONE_STATES.join(", ")}), as for stale. For Tasks, the Backlog.md config.yml statuses change them: the last one is added and the ones before it are taken out, with done too; other types use done or the defaults only. A status: draft document is not finished; doneTasks in the result lists the values for Tasks`,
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
}

export function registerBoard(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
            `state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, the Backlog.md config.yml statuses change them: the last one is added and the ones before it are taken out, with done too; other types use done or the defaults only. A status: draft document is not finished`,
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ done }) => {
      const bundle = await open();
      const config = (await readConfig()) ?? defaultBacklogConfig();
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
}

export function registerSyncPlan(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
}
