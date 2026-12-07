// The MCP tools that analyze the bundle: impact, progress, conflicts, stale, health,
// coverage, board and sync_plan.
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
import { coverage, isWorkType } from "../../coverage";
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

import {
  DONE_DESCRIPTION,
  fail,
  json,
  READ_ONLY,
  type ToolContext,
} from "../shared";

export function registerImpact(server: McpServer, { open }: ToolContext): void {
  server.registerTool(
    "impact",
    {
      title: "Impact of a change",
      description:
        "Documents to review when the given document changes, direct and indirect. needsReview marks those older than it, or with a review request because of it, of what it supersedes, with no because, or with one no longer in the bundle. Review them by ascending step: upstream first, each once.",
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
  { open }: ToolContext,
): void {
  server.registerTool(
    "progress",
    {
      title: "Review progress of a change request",
      description:
        "For each document a change request reaches, upstream first by step: reviewed, to-review (review it now) or waiting (for waitingFor). requested: true marks a review request left; draft: true marks a draft, which clears only when approved or deprecated; waitsForDraft marks one that waits on a draft. done is true when all are reviewed. After a review, settle a review request with propose_settle (because: the documents the settled requests name; for a draft, which it refuses, propose_update with review: true and unset review_requested), or record the review with propose_stamp (verified: true).",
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
  { open }: ToolContext,
): void {
  server.registerTool(
    "conflicts",
    {
      title: "Change requests that overlap",
      description:
        "Change requests not yet decided (state not in settled) whose changes reach the same documents: pairs with sharedTargets (both change them) and overlap (both reach them). Read them and judge whether both can be done; the owners of the overlap and each request's requested_by are the people involved. unlinked lists requests that name no live document in changes; noChanges those with changes: null.",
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
  { open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "stale",
    {
      title: "Stale documents",
      description:
        "Documents to review: older than a direct dependency; with local files (resource, sources) changed or not recorded (resource-changed, resource-unrecorded); with a review request left (review-requested, with because); or past stale_after. done marks finished work, still listed. After reviewing, settle a review request with propose_settle (because: the documents the settled requests name; for a draft, which it refuses, propose_update with review: true and unset review_requested); record a review against a dependency with propose_stamp (verified: true), and against a file with propose_update (review: true), which records its SHA-256.",
      inputSchema: {
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(DONE_DESCRIPTION),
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

export function registerHealth(server: McpServer, { open }: ToolContext): void {
  server.registerTool(
    "health",
    {
      title: "Health of the dependencies",
      description:
        "Suggestions to tidy the dependencies, none of them errors: live documents that point at a deprecated one (deprecated-target, with replacedBy), dependencies already reached through others or listed twice (redundant-dependency, with via), and live documents with no dependency to or from a live one (orphan). Show each to a person; change nothing without their approval.",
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
  { open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "coverage",
    {
      title: "Requirement coverage",
      description:
        "For each requirement (type Requirement unless types is given), the live documents that satisfy it and its status: uncovered, open (one of them is not done, is a draft, or is a requirement not covered) or covered. With milestone, only the milestone's scope: what it waits for through depends_on and blocks, the work under it, and the requirements they satisfy. scope lists those documents with owner, due, late, draft and done.",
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
            `${DONE_DESCRIPTION}. Only Tasks and Milestones use them; doneTasks in the result lists the values for Tasks`,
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
  { open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "board",
    {
      title: "Task board",
      description:
        "Tasks grouped by state, with the unfinished tasks each one waits for. A draft (status: draft) is never finished.",
      inputSchema: {
        done: z
          .array(z.string().trim().min(1))
          .min(1)
          .optional()
          .describe(DONE_DESCRIPTION),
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
  { options, open }: ToolContext,
): void {
  server.registerTool(
    "sync_plan",
    {
      title: "Backlog.md sync plan",
      description:
        "What adaptrace sync would change between Tasks and Backlog.md, including conflicts. Nothing is written; adaptrace sync --write applies it.",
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
