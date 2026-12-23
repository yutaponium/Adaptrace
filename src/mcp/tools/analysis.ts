// The MCP tools that analyze the bundle: impact, progress, conflicts, stale, health,
// unrecorded_files, coverage, board and sync_plan.

import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import { conflicts, SETTLED_STATES } from "../../analysis/conflicts";
import { coverage, isWorkType } from "../../analysis/coverage";
import { health } from "../../analysis/health";
import { progress } from "../../analysis/progress";
import { unrecorded } from "../../analysis/unrecorded";
import { planSync } from "../../backlog/backlog";
import {
  defaultBacklogConfig,
  finishedStates,
  loadBacklog,
} from "../../backlog/backlog-files";
import { board } from "../../backlog/board";
import { addSyncErrors } from "../../backlog/sync-errors";
import { compareWarning } from "../../checks/conformance";
import { refusalsOf, why } from "../../checks/refusal";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import { deprecatedNote, findConcept, impact, stale } from "../../core/impact";
import { isRetired } from "../../core/lifecycle";
import { resourceStates } from "../../core/resource";
import {
  healthToJson,
  impactToJson,
  progressToJson,
  staleToJson,
  syncToJson,
  unrecordedToJson,
} from "../../output";
import {
  DONE_DESCRIPTION,
  fail,
  failUsage,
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
        "Documents to review when the given document changes, direct and indirect. needsReview marks those older than it, or with a review request because of it, of what it supersedes, with no because, or with one no longer in the bundle. Review them by ascending step: upstream first, each once. version, reviewedVersion and since tell how each stands against via (ADR-092): the version of via now, the one it was last reviewed against (null when none), and why it counts as changed (never: no entry; dependency: another version; content: its own content changed after that review, or a merge took the entry from another branch; null when unchanged or not compared).",
      inputSchema: { document: z.string() },
      annotations: READ_ONLY,
    },
    async ({ document }) => {
      const bundle = await open();
      const target = findConcept(bundle, document);
      if (target === null) return failUsage(`'${document}' is not a document`);
      return json(
        withWarning(
          bundle,
          impactToJson(
            impact(bundle, buildGraph(bundle), lastUpdated(bundle), target),
          ),
          deprecatedNote(bundle, target),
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
        "For each document a change request reaches, upstream first by 'step', its review: 'reviewed', 'to-review' (its upstream is reviewed, but it is older than what 'changed' lists, has no date, has a review request left (requested: true; ADR-067: removing the entry settles it), or is a draft (draft: true, status: draft, not approved yet: a review does not clear it; it clears when approved, with the status key removed (or set to stable), or when deprecated): review it now) or 'waiting' (for the documents in 'waitingFor'). waitsForDraft marks a waiting document (not a draft) whose wait leads, through other waiting ones, to a draft: it cannot be reviewed until the draft is settled. drafts and waitingForDrafts count the two kinds. 'done' is true when all are reviewed. Record each review with propose_review (meaningChanged: true when the review changed the meaning); it settles the document's review requests in the same write. propose_review is refused while the document is older than a dependency that is neither named in ack nor the document of a review request it settles: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
      inputSchema: { request: z.string() },
      annotations: READ_ONLY,
    },
    async ({ request }) => {
      const bundle = await open();
      const found = findConcept(bundle, request);
      if (found === null) return failUsage(`'${request}' is not a document`);
      return json(
        withWarning(
          bundle,
          progressToJson(
            progress(bundle, buildGraph(bundle), lastUpdated(bundle), found),
          ),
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
        "Documents older than a direct dependency (kind older-than-dependency, with version: the dependency's version now, reviewedVersion: the one the document was last reviewed against or null, and since: never, dependency or content, the last when the document's own content changed after that review or a merge took the entry from another branch; ADR-092), whose local files named in resource or sources[].resource changed since their SHA-256 was recorded or have none recorded (kind resource-changed / resource-unrecorded: review the document against the file, then propose_review with files: true, which records the SHA-256 with the review), rewritten by Adaptrace (supersede moving a dependency, for example) with a review request still there (kind review-requested, with by, at and because: the document the rewrite came from), or past their stale_after. A request stays until its entry in review_requested is removed; a newer generated or verified does not settle it (ADR-067). Review the document, then record the review with propose_review, which settles the request in the same write (because picks the requests it settles); for a request without a hash, which propose_review refuses, propose_migrate with reviewed: true records the review. done is true for a document whose state is a done one (finished work, such as a Task done or a Risk closed): it is still listed, as a change upstream may mean reopening it, but it is not work in progress. propose_review is refused while the document is older than a dependency that is neither named in ack nor the document of a review request it settles: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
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
        withWarning(
          bundle,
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
        ),
      );
    },
  );
}

// The files no document names (specs/002-unrecorded-files, contracts/
// mcp.md). No input: the root is the CLI's default, so that an agent gets
// no list of names outside the workspace.
export function registerUnrecordedFiles(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "unrecorded_files",
    {
      title: "Files no document names",
      description:
        "Files in the workspace that no document names in resource or sources[].resource (as stale reads them: a path starting with ./ or ../, or a file:/// URI), so that a file added without a document to stand in for it is noticed. The workspace is the bundle when it holds .git, its parent when that holds .git, or else the bundle itself (bundleOnly is true then: the files around the bundle were not looked in; tell the person, who can run adaptrace unrecorded --root). Left out: the documents, index.md, log.md, adaptrace.yml and .md.body files of the bundle, names starting with a dot, node_modules, directories of other bundles (with an adaptrace.yml), what a .gitignore names (read as a file, not through git) and what unrecorded_exclude in adaptrace.yml names. files are paths from root. unreadable lists documents whose frontmatter cannot be read and directories that cannot be read: the list may be incomplete then. For a file on the list, a document can stand in for it (the adaptrace-adopt skill, or propose_document with resource); a file the person decides not to manage goes in unrecorded_exclude, which the person writes by hand. Refused (invalid-config, unreadable-file) when adaptrace.yml or a .gitignore cannot be read, as what to leave out is unknown then. Writes nothing.",
      annotations: READ_ONLY,
    },
    async () => {
      const result = unrecorded(await open());
      if ("error" in result) return fail(result.error, refusalsOf(result));
      return json(unrecordedToJson(result));
    },
  );
}

export function registerHealth(server: McpServer, { open }: ToolContext): void {
  server.registerTool(
    "health",
    {
      title: "Health of the dependencies",
      description:
        "Suggestions to tidy the dependencies, none of them errors: live documents that point at a deprecated one, other than through supersedes and changes (deprecated-target, with replacedBy), dependencies already reached through others or listed twice (redundant-dependency, with via), and live documents with no dependency to or from a live one (orphan), except replacements of deprecated ones and Stakeholders named in owner, requested_by or participants. A suggestion a person decided to keep carries the record (kept: code, kind, to, reason, by, at; ADR-106), written with the CLI's health --keep; a record that matches no suggestion now is listed as unmatched-kept. Show each to a person; change nothing without their approval.",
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
        "For each requirement (type Requirement unless types is given), the live documents that satisfy it and its coverage: uncovered, open (one of them is not done, is a draft, or is a requirement not covered) or covered. With milestone, only the milestone's scope: what it waits for through depends_on and blocks, the work under it, and the requirements they satisfy. scope lists those documents with owner, due, late, draft and done.",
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
        if (path === null) return failUsage(`'${milestone}' is not a document`);
        const fm = bundle.concepts.get(path)?.frontmatter;
        if (fm?.type !== "Milestone" || isRetired(bundle, path)) {
          return failUsage(`'${milestone}' is not a live Milestone`);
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
        const message = `Backlog.md directory '${resolve(options.backlog)}' not found; this bundle is not synced with Backlog.md`;
        // Not an input of the tool: the server's; nothing to sync.
        return fail(
          message,
          refusalsOf({ ...why("no-backlog"), error: message }),
        );
      }
      const backlog = await loadBacklog(options.backlog);
      const plan = planSync(bundle, backlog, {
        direction,
        generatedBy: `adaptrace/${pkg.version}`,
      });
      // As the CLI preview: the errors the sync would bring.
      addSyncErrors(bundle, plan);
      return json(syncToJson(plan, false));
    },
  );
}

// The result with a warning when the bundle is not migrated to this data
// format (ADR-088): its documents are listed against every dependency.
// `also`, another warning, is joined to it.
function withWarning<T extends object>(
  bundle: { root: string },
  result: T,
  also: string | null = null,
): T | (T & { warning: string }) {
  const warnings = [compareWarning(bundle.root), also].filter(
    (w): w is string => w !== null,
  );
  return warnings.length === 0
    ? result
    : { ...result, warning: warnings.join("\n") };
}
