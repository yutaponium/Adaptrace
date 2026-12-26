// The MCP tools that propose what the CLI's link, review, stamp, migrate,
// decide, finalize and revoke write (ADR-076, ADR-089, ADR-138), with the same code. Like the other propose_*
// tools, they never write files: they return each new content, its diff and
// what validate would say (ADR-012, design principle 6).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { type Failure, refusalsOf, why } from "../../checks/refusal";
import type { Bundle } from "../../core/bundle";
import { withFiles } from "../../core/bundle";
import { bundleTimeZone } from "../../core/config";
import { editFrontmatter } from "../../core/frontmatter";
import { findConcept } from "../../core/impact";
import { wrongTime } from "../../core/stamps";
import { zonedSeconds } from "../../core/time";
import { withoutFrontmatter } from "../../llm/llm";
import {
  decideToJson,
  finalizeToJson,
  linkChangeToJson,
  migrateToJson,
  revokeToJson,
  type SettledResult,
  stampToJson,
} from "../../output";
import { planDecide } from "../../records/decide";
import { planFinalize } from "../../records/finalize";
import {
  ackedDocuments,
  LINK_KEYS,
  type LinkOption,
  planLink,
} from "../../records/link";
import { planMigrate } from "../../records/migrate";
import type { Written } from "../../records/permit";
import { proposeFiles } from "../../records/propose";
import { planReview } from "../../records/review";
import { planRevoke } from "../../records/revoke";
import { planStamp } from "../../records/stamp";
import { fail, failUsage, json, READ_ONLY, type ToolContext } from "../shared";
import { inTools, toolCommand } from "../words";

// A file of the bundle that cannot be read stops the plan.
class Unreadable extends Error {}

function readerOf(bundle: Bundle): (path: string) => string {
  return (p) => {
    try {
      return readFileSync(join(bundle.root, p), "utf8");
    } catch (e) {
      throw new Unreadable(`cannot read ${p}: ${(e as Error).message}`);
    }
  };
}

// Runs a plan, turning a file that cannot be read into a tool error.
function planned<T>(plan: () => T): T | Failure {
  try {
    return plan();
  } catch (e) {
    if (e instanceof Unreadable) {
      return { ...why("unreadable-file"), error: e.message };
    }
    throw e;
  }
}

// Runs validate on the change, as the CLI does before writing.
function checked(
  bundle: Bundle,
  changes: { path: string; before: string; text: string }[],
) {
  const set = proposeFiles(bundle, changes);
  return {
    set,
    diffs: set.proposals.map((p) => p.diff),
    newIssues: set.newIssues,
    errors: set.newIssues.some((i) => i.severity === "error"),
  };
}

// The CLI's JSON for the change (nothing written), with what a client
// needs to apply it: each file's new content and its issues after the
// change, and the issues the change resolves.
function withProposedFiles<T extends object>(
  json: T,
  set: ReturnType<typeof proposeFiles>,
) {
  return {
    ...json,
    files: set.proposals.map((p) => ({
      path: p.path,
      content: p.content,
      issues: p.issues,
    })),
    resolvedIssues: set.resolvedIssues,
  };
}

// The refusal goes with it as JSON (ADR-107), each message and command in
// the tools' words.
export function failed(failure: Failure) {
  const refused = refusalsOf(failure).map(
    ({ path, code, action, message, command }) => ({
      path,
      code,
      action,
      message: inTools(message),
      command: command === null ? null : toolCommand(command),
    }),
  );
  return fail(inTools(failure.error), refused);
}

// Written as given, as the CLI's --by; only an empty one is refused.
const BY = z
  .string()
  .refine((s) => s.trim() !== "", "by must not be empty")
  .describe("Who made the change or the review, such as human:sato");

const ACK = z
  .array(z.string())
  .optional()
  .describe(
    "Dependencies (bundle paths) that changed after the document and that the person reviewed too (ADR-072)",
  );

const DEPENDENCY = z.object({
  key: z
    .string()
    .describe(
      `One of ${LINK_KEYS.join(", ")}; which a document may have follows from its phase and type`,
    ),
  to: z.string().describe("The document, as a bundle path"),
});

export function registerProposeLink(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_link",
    {
      title: "Propose a change of dependencies",
      description:
        "Add or remove dependencies of a document, as adaptrace link does: each new dependency gets a review request, or, with reviewed: true, a review (verified); removing alone writes only modified, or, with meaningChanged: true (the person judged the change changed its meaning), generated, so its dependents are to be reviewed; meaningChanged with add needs reviewed (ADR-093). A draft gets generated instead, and reviewed and meaningChanged are refused for it. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        add: z.array(DEPENDENCY).optional(),
        remove: z.array(DEPENDENCY).optional(),
        dedupe: z
          .array(DEPENDENCY)
          .optional()
          .describe(
            "Targets written twice or more under one key, to leave once: only modified is written (ADR-113)",
          ),
        reviewed: z
          .boolean()
          .optional()
          .describe(
            "The person judged that the body still holds under the new dependencies",
          ),
        meaningChanged: z
          .boolean()
          .optional()
          .describe(
            "The person judged that the change changed the meaning of the document: generated is written",
          ),
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({
      path,
      add,
      remove,
      dedupe,
      reviewed,
      meaningChanged,
      by,
      ack,
    }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const options = (list: { key: string; to: string }[] = []) =>
        list.map(
          (d): LinkOption => ({ key: d.key.trim(), value: d.to.trim() }),
        );
      const change = planned(() =>
        planLink(
          bundle,
          found,
          options(add),
          options(remove),
          readerOf(bundle),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          {
            reviewed: reviewed ?? false,
            meaningChanged: meaningChanged ?? false,
            ack,
            given: false,
            dedupe: options(dedupe),
          },
        ),
      );
      if ("error" in change) return failed(change);
      const c = checked(bundle, [change]);
      return json(
        withProposedFiles(
          linkChangeToJson({
            command: "link",
            change,
            diff: c.diffs[0] ?? "",
            newIssues: c.newIssues,
            errors: c.errors,
            written: false,
            writeError: null,
          }),
          c.set,
        ),
      );
    },
  );
}

export function registerProposeStamp(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_stamp",
    {
      title: "Propose recording a change of the content",
      description:
        "Record that the content of documents was changed (generated), and content_sha256 with the hash of the content, as adaptrace stamp does. Use it after editing a document by hand when the change is no review. To record a review, a wording fix included, use propose_review (ADR-089), which also settles review requests. A first record of a document written by hand (no content_sha256) also writes its version to the dependents with a record and no entry for it (ADR-103): they are in changes (record dependency_versions) and files. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        paths: z.array(z.string()).min(1),
        by: BY,
        // Removed in v3.0.0 (ADR-089): refused, not ignored, so that a
        // client still sending them gets no generated for a review.
        verified: z
          .unknown()
          .optional()
          .describe("Removed in v3.0.0: use propose_review"),
        ack: z
          .unknown()
          .optional()
          .describe("Removed in v3.0.0: use propose_review"),
      },
      annotations: READ_ONLY,
    },
    async ({ paths, by, verified, ack }) => {
      // false and an empty list, which never did anything, are let through.
      if (verified !== undefined && verified !== false) {
        return failUsage(
          "verified was removed in v3.0.0 (ADR-089): record a review, a wording fix included, with propose_review",
        );
      }
      if (ack !== undefined && !(Array.isArray(ack) && ack.length === 0)) {
        return failUsage(
          "ack was removed in v3.0.0 (ADR-089): propose_stamp records no review; record a review with propose_review",
        );
      }
      const bundle = await open();
      const found: string[] = [];
      for (const p of paths) {
        const f = findConcept(bundle, p);
        if (f === null) return failUsage(`'${p}' is not a document`);
        found.push(f);
      }
      const plan = planned(() =>
        planStamp(
          bundle,
          found,
          readerOf(bundle),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          { verified: false, given: false, firstVersion: true },
        ),
      );
      if ("error" in plan) return failed(plan);
      const c = checked(bundle, plan.changes);
      return json(
        withProposedFiles(
          stampToJson({
            plan,
            diffs: c.diffs,
            newIssues: c.newIssues,
            errors: c.errors,
            written: [],
            writeError: null,
          }),
          c.set,
        ),
      );
    },
  );
}

export function registerProposeDecide(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_decide",
    {
      title: "Propose recording a decision about a change request",
      description:
        "Record what was decided about a Change Request, as adaptrace decide does: decision_state becomes the value given, and an entry with who recorded it, when, and the content it was decided on is added to decisions, after the earlier ones. The entry holds resource and its SHA-256 too: when that file is not as recorded, it is refused (unrecorded-change), so have it reviewed first with propose_review and files. The files of sources are not looked at. The same value can be recorded again, when a request changed after its approval is approved anew. A document of type Decision or Approval is not decided with it. Never guess the decision, who agreed, when, or the basis: ask the user, and leave out what is not known. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        decision_state: z
          .string()
          .describe(
            "What was decided: approved, rejected, deferred, or a value of the project (decision_states in adaptrace.yml)",
          ),
        by: BY.describe("Who records the decision, such as human:sato"),
        agreed_by: z.string().optional().describe("Who decided"),
        agreed_at: z
          .string()
          .optional()
          .describe(
            "When it was decided: a day (2026-11-30), or a date and time with a UTC offset",
          ),
        basis: z
          .string()
          .optional()
          .describe(
            "The document that shows the decision, such as the minutes, as a bundle path",
          ),
        at: z
          .string()
          .optional()
          .describe(
            "The time of the record, with a UTC offset (default now); when it was decided is agreed_at",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ path, decision_state, by, agreed_by, agreed_at, basis, at }) => {
      const wrong = at === undefined ? null : wrongTime(at, "at");
      if (wrong !== null) return failUsage(wrong);
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const change = planned(() =>
        planDecide(
          bundle,
          found,
          readerOf(bundle),
          { by, at: at ?? zonedSeconds(bundleTimeZone(bundle.root)) },
          {
            state: decision_state,
            agreedBy: agreed_by,
            agreedAt: agreed_at,
            basis,
            given: at !== undefined,
          },
        ),
      );
      if ("error" in change) {
        // Of the time given, not of now as the other tools' messages are.
        const given = (m: string) =>
          at === undefined
            ? m
            : m
                .replaceAll("; give a later --at", "; give a later at")
                .replaceAll("(--at ", "(at ");
        return failed({
          ...change,
          error: given(change.error),
          ...("refusals" in change && change.refusals !== undefined
            ? {
                refusals: change.refusals.map((r) => ({
                  ...r,
                  message: given(r.message),
                })),
              }
            : {}),
        });
      }
      const c = checked(bundle, [change]);
      return json(
        withProposedFiles(
          decideToJson({
            change,
            diff: c.diffs[0] ?? "",
            newIssues: c.newIssues,
            errors: c.errors,
            written: false,
            writeError: null,
          }),
          c.set,
        ),
      );
    },
  );
}

// The write of finalize and revoke: the document itself, then the copies, in
// the order the CLI writes them (ADR-134).
function settledFiles(
  bundle: Bundle,
  change: Written & { copies: Written[] },
): { set: ReturnType<typeof proposeFiles>; result: SettledResult } {
  const c = checked(bundle, [change, ...change.copies]);
  return {
    set: c.set,
    result: {
      diffs: c.diffs,
      newIssues: c.newIssues,
      errors: c.errors,
      written: [],
      writeError: null,
    },
  };
}

const IN_ORDER =
  "files holds the document first, then the old documents whose copies change: write them in that order, as the first write is what takes effect. Nothing is written; do not apply the result when errors is true (the CLI would not write it).";

export function registerProposeFinalize(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_finalize",
    {
      title: "Propose finalizing a draft",
      description: `Fix the content of a draft that is not rewritten (a decision, an approval, minutes and the like), as adaptrace finalize does. Its supersedes and amends take effect: effects tells which documents are retired, amended, or to be reviewed, leftOut the dependencies of a replaced document this one has not, and confirm what to ask the user. A finalized document is not changed any more, only replaced, amended or taken back with propose_revoke, so show the user its text and effects, and apply it only when they agree. Never guess what was decided, who agreed, when, or the basis: ask the user, and leave out what is not known. Where decisions compete, do not choose which one stays: that is for whoever decides. ${IN_ORDER}`,
      inputSchema: {
        path: z.string(),
        by: BY.describe("Who records it, such as human:sato"),
        decision_state: z
          .string()
          .optional()
          .describe(
            "What was decided, needed for a Decision or an Approval and refused for others: accepted, rejected, or a value of the project (decision_states in adaptrace.yml)",
          ),
        agreed_by: z.string().optional().describe("Who agreed"),
        agreed_at: z
          .string()
          .optional()
          .describe(
            "When it was agreed: a day (2026-11-30), or a date and time with a UTC offset",
          ),
        basis: z
          .string()
          .optional()
          .describe(
            "The document that shows the agreement, such as the minutes, as a bundle path",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ path, by, decision_state, agreed_by, agreed_at, basis }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const change = planned(() =>
        planFinalize(
          bundle,
          found,
          readerOf(bundle),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          {
            state: decision_state,
            agreedBy: agreed_by,
            agreedAt: agreed_at,
            basis,
            given: false,
          },
        ),
      );
      if ("error" in change) return failed(change);
      const { set, result } = settledFiles(bundle, change);
      return json(
        withProposedFiles(finalizeToJson({ change, ...result }), set),
      );
    },
  );
}

export function registerProposeRevoke(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_revoke",
    {
      title: "Propose taking a finalize back",
      description: `Take the finalize of a document back, as adaptrace revoke does: for one finalized by mistake. The document is out of effect for good (it is no draft again), and what it replaced or amended is as it was before: effects tells which documents are in effect again and which are to be reviewed, named the documents that depend on it, and confirm what to ask the user. Refused while a later document replaces or amends it: that one is revoked first. When a decision was right then and has changed since, do not revoke it: finalize a new document with supersedes. Never guess the reason: ask the user. Where decisions compete, do not choose which one is revoked: that is for whoever decides. ${IN_ORDER}`,
      inputSchema: {
        path: z.string(),
        reason: z
          .string()
          .describe("Why the finalize is taken back, in one line"),
        by: BY.describe("Who records it, such as human:sato"),
      },
      annotations: READ_ONLY,
    },
    async ({ path, reason, by }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const change = planned(() =>
        planRevoke(
          bundle,
          found,
          readerOf(bundle),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          { reason, given: false },
        ),
      );
      if ("error" in change) return failed(change);
      const { set, result } = settledFiles(bundle, change);
      return json(withProposedFiles(revokeToJson({ change, ...result }), set));
    },
  );
}

export function registerProposeReview(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_review",
    {
      title: "Propose recording a review",
      description:
        "Record the review of a document, as adaptrace review does (ADR-077). Say only what the person judged: whether the review changed the meaning (meaningChanged), which requests it settles (because), and whether the files in resource and sources were reviewed too (files); body applies a fix made in the review. How it is recorded follows from the document: verified, or generated when the meaning changed; its review requests are settled in the same write. A draft is recorded too; a body edited by hand before is recorded as a wording fix unless meaningChanged. Refused, with meaningChanged too: a title, dependency or sources changed without a record, and a document that does not follow the rules of the bundle's data format (bring it to them with the CLI's adaptrace migrate). Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        body: z
          .string()
          .optional()
          .describe("The body fixed in the review, replacing the old one"),
        meaningChanged: z
          .boolean()
          .optional()
          .describe(
            "The review changed the meaning of the body: generated, not verified. Leave it out for no change or a wording fix. With the body unchanged, it records that a change of a dependency, or what a review request tells, changed the meaning (ADR-098), or, with files, that the file of resource did; refused when the document has none of these",
          ),
        because: z
          .array(z.string())
          .optional()
          .describe(
            "Only the review requests because of these documents (default all)",
          ),
        files: z
          .boolean()
          .optional()
          .describe(
            "The files named in resource and sources were reviewed too: record their SHA-256. When that of resource is new, files of sources that cannot be read are not refused but listed in unread: their SHA-256 is not recorded now, and an earlier record stays; tell the user",
          ),
        keepRequests: z
          .boolean()
          .optional()
          .describe(
            "A wording fix while the review requests wait for their review: verified, and no request is settled",
          ),
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({
      path,
      body,
      meaningChanged,
      because,
      files,
      keepRequests,
      by,
      ack,
    }) => {
      const opened = await open();
      const found = findConcept(opened, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const read = readerOf(opened);
      const original = planned(() => read(found));
      if (typeof original !== "string") return failed(original);
      // The review works on the document as the fix leaves it.
      // As for propose_update: an empty body would erase the text, and a
      // frontmatter given with the body is not part of it.
      if (body !== undefined && withoutFrontmatter(body).trim() === "") {
        return failUsage(
          "an empty body is no fix; leave out body to record the review",
        );
      }
      const fixed =
        body === undefined
          ? original
          : editFrontmatter(original, {}, [], withoutFrontmatter(body));
      const bundle =
        fixed === original
          ? opened
          : withFiles(opened, [{ path: found, text: fixed }]);
      const reviewed = planned(() =>
        planReview(
          bundle,
          found,
          because ?? [],
          (p) => (p === found ? fixed : read(p)),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          {
            changed: meaningChanged ?? false,
            files: files ?? false,
            ack,
            given: false,
            keepRequests: keepRequests ?? false,
          },
        ),
      );
      if ("error" in reviewed) return failed(reviewed);
      const change = { ...reviewed, before: original };
      const c = checked(opened, [change]);
      return json(
        withProposedFiles(
          linkChangeToJson({
            command: "review",
            change,
            diff: c.diffs[0] ?? "",
            newIssues: c.newIssues,
            errors: c.errors,
            written: false,
            writeError: null,
          }),
          c.set,
        ),
      );
    },
  );
}

export function registerProposeMigrate(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_migrate",
    {
      title: "Propose bringing one document to the rules",
      description:
        "Bring one document of a migrated bundle to the rules of its data format, as adaptrace migrate <document> --by does (ADR-079, ADR-089): the person checked that its content is as its record records, and content_sha256 is added. With reviewed: true, as adaptrace migrate <document> --reviewed does: the person reviewed the document whole; its review requests go, and the review is recorded (verified, or generated with meaningChanged: true); with keepRequests: true its review requests stay. With stamp: true, as adaptrace migrate <document> --stamp does: a change of its content that has no record is recorded as it is, without a review (generated). Use it for a document review and stamp refuse for not following the rules. Migrating the whole bundle is for the CLI. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        reviewed: z
          .boolean()
          .optional()
          .describe("The person reviewed the document whole"),
        meaningChanged: z
          .boolean()
          .optional()
          .describe(
            "With reviewed: true, the review changed the meaning of the body: generated, not verified",
          ),
        stamp: z
          .boolean()
          .optional()
          .describe(
            "The content changed without a record, and is recorded as it is, without a review",
          ),
        keepRequests: z
          .boolean()
          .optional()
          .describe(
            "With reviewed: true, the review requests of the document stay, for a review of their own",
          ),
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({
      path,
      reviewed,
      meaningChanged,
      stamp,
      keepRequests,
      by,
      ack,
    }) => {
      if (stamp && reviewed) {
        return failUsage(
          "stamp records a change that is no review: give either stamp or reviewed",
        );
      }
      if (keepRequests && !reviewed) {
        return failUsage("keepRequests is for reviewed: true");
      }
      if (keepRequests && meaningChanged) {
        return failUsage(
          "keepRequests leaves the review requests for a review of their own: leave out meaningChanged, and record the change of meaning after it with stamp: true",
        );
      }
      if (meaningChanged && !reviewed) {
        return failUsage("meaningChanged is for reviewed: true");
      }
      if (ack !== undefined && ack.length > 0 && !reviewed) {
        return failUsage("ack is for reviewed: true");
      }
      const bundle = await open(true);
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const acked = ackedDocuments(bundle, ack ?? [], "ack");
      if ("error" in acked) return failed(acked);
      const plan = planned(() =>
        planMigrate(
          bundle,
          readerOf(bundle),
          { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
          {
            named: [found],
            reviewed: reviewed ?? false,
            stamp: stamp ?? false,
            keepRequests: keepRequests ?? false,
            meaningChanged: meaningChanged ?? false,
            ack: acked,
            given: false,
          },
        ),
      );
      if ("error" in plan) return failed(plan);
      const c = checked(bundle, plan.changes);
      return json(
        withProposedFiles(
          {
            ...migrateToJson({
              plan,
              diffs: c.diffs,
              newIssues: c.newIssues,
              written: [],
              writeError: null,
            }),
            diffs: c.diffs,
            // As the other propose_* tools: a client applies no draft
            // with errors, as the CLI writes none.
            errors: c.errors,
          },
          c.set,
        ),
      );
    },
  );
}
