// The MCP tools that propose what the CLI's link, review, stamp, migrate
// and supersede write (ADR-076, ADR-089), with the same code. Like the other propose_*
// tools, they never write files: they return each new content, its diff and
// what validate would say (ADR-012, design principle 6).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Bundle } from "../../bundle";
import { withFiles } from "../../bundle";
import { migrateToJson } from "../../cli/commands/migrate";
import { bundleTimeZone } from "../../config";
import { editFrontmatter } from "../../frontmatter";
import { findConcept } from "../../impact";
import { ackedDocuments, type LinkOption, planLink } from "../../link";
import { withoutFrontmatter } from "../../llm";
import { planMigrate } from "../../migration";
import { linkChangeToJson, stampToJson, supersedeToJson } from "../../output";
import { proposeFiles } from "../../propose";
import { type Failure, refusalsOf, why } from "../../refusal";
import { planReview } from "../../review";
import { planStamp } from "../../stamp";
import { zonedSeconds } from "../../stamps";
import { planSupersede } from "../../supersede";
import { fail, failUsage, json, READ_ONLY, type ToolContext } from "../shared";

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

// The plans speak to a CLI user: their messages name the CLI's commands
// and options. A client of these tools gets the tools and parameters of
// the same names instead.
const HINTS: [RegExp, string][] = [
  [/(?<!CLI's )adaptrace stamp/g, "propose_stamp"],
  [/adaptrace link/g, "propose_link"],
  [/adaptrace review/g, "propose_review"],
  [/(?<![\w-])--meaning-changed\b/g, "meaningChanged: true"],
  [/(?<![\w-])--files\b/g, "files: true"],
  [/(?<![\w-])--keep-requests\b/g, "keepRequests: true"],
  [/: use (?:adaptrace )?supersede\b/g, ": use propose_supersede"],
  [/, then run set\b/g, ", then call propose_update"],
  [
    /; give a later --at/g,
    "; the time written is now, so check the dates in the document",
  ],
  [/(?<![\w-])--(verified|changed|reviewed)\b/g, "$1: true"],
  [/(?<![\w-])--(add|remove|dedupe|because|ack|set|unset)\b/g, "$1"],
];

// The advice to run migrate on one document names propose_migrate
// (ADR-089). Migrating the whole bundle has no tool (ADR-082, ADR-084):
// from "adaptrace migrate" to the end of its clause, it stays as the
// CLI's, its options too. The rest names the tools.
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

// A refusal's command as the tool to call: the CLI's own command for
// migrating the whole bundle, which has no tool.
function toolCommand(command: string): string {
  // A word as next-command.ts writes it: quoted when it has to be.
  const W = "('(?:[^']|'\\\\'')*'|\\S+)";
  const unquote = (w: string) =>
    w.startsWith("'") ? w.slice(1, -1).replaceAll("'\\''", "'") : w;
  // The tools work in the server's bundle: --bundle goes.
  const migrate = new RegExp(
    `^adaptrace migrate ${W} --reviewed --by <you> --bundle ${W}$`,
  ).exec(command);
  if (migrate?.[1] !== undefined) {
    return `propose_migrate with path: ${JSON.stringify(unquote(migrate[1]))}, reviewed: true and by`;
  }
  const stamp = new RegExp(
    `^adaptrace stamp ${W} --by <you> --bundle ${W}$`,
  ).exec(command);
  if (stamp?.[1] !== undefined) {
    return `propose_stamp with paths: [${JSON.stringify(unquote(stamp[1]))}] and by`;
  }
  return `the CLI's ${command}`;
}

function inTools(message: string): string {
  const tools = (m: string) =>
    HINTS.reduce((t, [from, to]) => t.replace(from, to), m);
  return message
    .split(/(adaptrace migrate[^;]*)/)
    .map((part, n) =>
      n % 2 === 0
        ? tools(part)
        : part.startsWith("adaptrace migrate <document>")
          ? tools(
              part.replace(
                /^adaptrace migrate <document>((?: --[\w-]+(?: <you>)?)*)/,
                (_, options: string) =>
                  `propose_migrate with ${[...options.matchAll(/--([\w-]+)/g)]
                    .map(([, o]) => (o === "by" ? "by" : `${o}: true`))
                    .join(" and ")}`,
              ),
            )
          : `the CLI's ${part}`,
    )
    .join("")
    .replace(/\brun propose_migrate\b/g, "call propose_migrate")
    .replace(/ with propose_migrate with\b/g, ": call propose_migrate with");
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
    .describe("depends_on, derived_from, satisfies, blocks or changes"),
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
        "Add or remove dependencies of a document, as adaptrace link does (supersedes is only removed; propose_supersede adds it): each new dependency gets a review request, or, with reviewed: true, a review (verified); removing alone writes only modified, or, with meaningChanged: true (the person judged the change changed its meaning), generated, so its dependents are to be reviewed; meaningChanged with add needs reviewed (ADR-093). A draft gets generated instead, and reviewed and meaningChanged are refused for it. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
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

export function registerProposeSupersede(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_supersede",
    {
      title: "Propose replacing a document with a new one",
      description:
        "Replace an old document (a decision, for example) with a new one, as adaptrace supersede does: the new one takes over what the old one satisfies, depends on and blocks; the old one becomes deprecated; live documents that pointed at it point at the new one, with a review request; a draft (status: draft) gets none, and its generated moves instead, as propose_link records a draft (requested null, stamped set; ADR-096). Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        old: z.string(),
        new: z.string(),
        by: z
          .string()
          .refine((s) => s.trim() !== "", "by must not be empty")
          .describe("Who decided the replacement, such as human:sato"),
      },
      annotations: READ_ONLY,
    },
    async ({ old, new: newArg, by }) => {
      const bundle = await open();
      const oldPath = findConcept(bundle, old);
      if (oldPath === null) return failUsage(`'${old}' is not a document`);
      const newPath = findConcept(bundle, newArg);
      if (newPath === null) return failUsage(`'${newArg}' is not a document`);
      const plan = planned(() =>
        planSupersede(bundle, oldPath, newPath, readerOf(bundle), {
          by,
          at: zonedSeconds(bundleTimeZone(bundle.root)),
          given: false,
        }),
      );
      if ("error" in plan) return failed(plan);
      const c = checked(bundle, plan.changes);
      return json(
        withProposedFiles(
          supersedeToJson({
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
            "The review changed the meaning of the body: generated, not verified. Leave it out for no change or a wording fix. With the body unchanged, it records that a change of a dependency, or what a review request tells, changed the meaning (ADR-098); refused when the document has neither",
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
            "The files named in resource and sources were reviewed too: record their SHA-256",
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
        "Bring one document of a migrated bundle to the rules of its data format, as adaptrace migrate <document> --by does (ADR-079, ADR-089): the person checked that its content is as its record records, and content_sha256 is added. With reviewed: true, as adaptrace migrate <document> --reviewed does: the person reviewed the document whole; its review requests go, and the review is recorded (verified, or generated with meaningChanged: true). Use it for a document review and stamp refuse for not following the rules. Migrating the whole bundle is for the CLI. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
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
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({ path, reviewed, meaningChanged, by, ack }) => {
      if (meaningChanged && !reviewed) {
        return failUsage("meaningChanged is for reviewed: true");
      }
      if (ack !== undefined && ack.length > 0 && !reviewed) {
        return failUsage("ack is for reviewed: true");
      }
      const bundle = await open();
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
