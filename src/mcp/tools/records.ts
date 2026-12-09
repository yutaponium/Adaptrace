// The MCP tools that propose what the CLI's link, settle, stamp and
// supersede write (ADR-076), with the same code. Like the other propose_*
// tools, they never write files: they return each new content, its diff and
// what validate would say (ADR-012, design principle 6).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import type { Bundle } from "../../bundle";
import { withFiles } from "../../bundle";
import { migrateAdvice } from "../../conformance";
import { editFrontmatter } from "../../frontmatter";
import { findConcept } from "../../impact";
import { ackedDocuments, type LinkOption, planLink } from "../../link";
import { withoutFrontmatter } from "../../llm";
import { linkChangeToJson, stampToJson, supersedeToJson } from "../../output";
import { proposeFiles } from "../../propose";
import { planReview, planSettle } from "../../review";
import { planStamp } from "../../stamp";
import { isoSeconds } from "../../stamps";
import { planSupersede } from "../../supersede";
import { fail, json, READ_ONLY, type ToolContext } from "../shared";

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
function planned<T>(plan: () => T): T | { error: string } {
  try {
    return plan();
  } catch (e) {
    if (e instanceof Unreadable) return { error: e.message };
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
  [/adaptrace settle/g, "propose_settle"],
  [/adaptrace link/g, "propose_link"],
  [/adaptrace review/g, "propose_review"],
  [/(?<![\w-])--meaning-changed\b/g, "meaningChanged: true"],
  [/(?<![\w-])--files\b/g, "files: true"],
  [/: use (?:adaptrace )?supersede\b/g, ": use propose_supersede"],
  [/, then run set\b/g, ", then call propose_update"],
  [
    /; give a later --at/g,
    "; the time written is now, so check the dates in the document",
  ],
  [/(?<![\w-])--(verified|changed|reviewed)\b/g, "$1: true"],
  [/(?<![\w-])--(add|remove|because|ack|set|unset)\b/g, "$1"],
];

// The advice to run migrate names a CLI command with no tool (ADR-082):
// it stays as the CLI's, its options too.
const MIGRATE = migrateAdvice.replace(
  "with adaptrace migrate (",
  "with the CLI's adaptrace migrate (",
);

export function failed(message: string) {
  return fail(
    message
      .split(migrateAdvice)
      .map((part) =>
        HINTS.reduce((m, [from, to]) => m.replace(from, to), part).replace(
          /adaptrace migrate/g,
          "the CLI's adaptrace migrate",
        ),
      )
      .join(MIGRATE),
  );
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
        "Add or remove dependencies of a document, as adaptrace link does: each new dependency gets a review request, or, with reviewed: true, a review (verified); a draft gets generated instead, and reviewed is refused for it. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        add: z.array(DEPENDENCY).optional(),
        remove: z.array(DEPENDENCY).optional(),
        reviewed: z
          .boolean()
          .optional()
          .describe(
            "The person judged that the body still holds under the new dependencies",
          ),
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({ path, add, remove, reviewed, by, ack }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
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
          { by, at: isoSeconds(new Date()) },
          { reviewed: reviewed ?? false, ack, given: false },
        ),
      );
      if ("error" in change) return failed(change.error);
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

export function registerProposeSettle(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_settle",
    {
      title: "Propose settling review requests",
      description:
        "Settle the review requests of a document after reviewing it, as adaptrace settle does: remove their entries and record the review (verified, or generated with changed: true). Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        path: z.string(),
        because: z
          .array(z.string())
          .optional()
          .describe(
            "Only the requests because of these documents (default all)",
          ),
        changed: z
          .boolean()
          .optional()
          .describe(
            "The review changed the meaning of the body: generated, not verified. For a wording fix, record it with propose_stamp (verified: true) first, apply that, then call propose_settle",
          ),
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({ path, because, changed, by, ack }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
      const change = planned(() =>
        planSettle(
          bundle,
          found,
          because ?? [],
          readerOf(bundle),
          { by, at: isoSeconds(new Date()) },
          { changed: changed ?? false, ack, given: false },
        ),
      );
      if ("error" in change) return failed(change.error);
      const c = checked(bundle, [change]);
      return json(
        withProposedFiles(
          linkChangeToJson({
            command: "settle",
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
      title: "Propose recording a change or a review",
      description:
        "Record that the content of documents was changed (generated) or reviewed with no change of meaning (verified: true), with the hash of the content, as adaptrace stamp does. Use it after editing a document by hand. It does not remove review requests: record the review with propose_review, which settles them (for a request without a hash, which it refuses, propose_settle). Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        paths: z.array(z.string()).min(1),
        verified: z.boolean().optional(),
        by: BY,
        ack: ACK.describe(
          "With verified: true, dependencies (bundle paths) that changed after the document and that the person reviewed too (ADR-072)",
        ),
      },
      annotations: READ_ONLY,
    },
    async ({ paths, verified, by, ack }) => {
      if (ack !== undefined && ack.length > 0 && !verified) {
        return fail("ack is for verified: true");
      }
      const bundle = await open();
      const found: string[] = [];
      for (const p of paths) {
        const f = findConcept(bundle, p);
        if (f === null) return fail(`'${p}' is not a document`);
        found.push(f);
      }
      const acked = ackedDocuments(bundle, ack ?? [], "ack");
      if ("error" in acked) return failed(acked.error);
      const plan = planned(() =>
        planStamp(
          bundle,
          found,
          readerOf(bundle),
          { by, at: isoSeconds(new Date()) },
          { verified: verified ?? false, given: false, ack: acked },
        ),
      );
      if ("error" in plan) return failed(plan.error);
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
        "Replace an old document (a decision, for example) with a new one, as adaptrace supersede does: the new one takes over what the old one satisfies, depends on and blocks; the old one becomes deprecated; live documents that pointed at it point at the new one, with a review request. Nothing is written; do not apply the result when errors is true (the CLI would not write it).",
      inputSchema: {
        old: z.string(),
        new: z.string(),
        by: z
          .string()
          .refine((s) => s.trim() !== "", "by must not be empty")
          .optional()
          .describe("Who replaces it (default adaptrace/<version>)"),
      },
      annotations: READ_ONLY,
    },
    async ({ old, new: newArg, by }) => {
      const bundle = await open();
      const oldPath = findConcept(bundle, old);
      if (oldPath === null) return fail(`'${old}' is not a document`);
      const newPath = findConcept(bundle, newArg);
      if (newPath === null) return fail(`'${newArg}' is not a document`);
      const plan = planned(() =>
        planSupersede(bundle, oldPath, newPath, readerOf(bundle), {
          by: by ?? `adaptrace/${pkg.version}`,
          at: isoSeconds(new Date()),
          given: false,
        }),
      );
      if ("error" in plan) return failed(plan.error);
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
            "The review changed the meaning of the body: generated, not verified. Leave it out for no change or a wording fix",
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
        by: BY,
        ack: ACK,
      },
      annotations: READ_ONLY,
    },
    async ({ path, body, meaningChanged, because, files, by, ack }) => {
      const opened = await open();
      const found = findConcept(opened, path);
      if (found === null) return fail(`'${path}' is not a document`);
      const read = readerOf(opened);
      const original = planned(() => read(found));
      if (typeof original !== "string") return failed(original.error);
      // The review works on the document as the fix leaves it.
      // As for propose_update: an empty body would erase the text, and a
      // frontmatter given with the body is not part of it.
      if (body !== undefined && withoutFrontmatter(body).trim() === "") {
        return fail(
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
          { by, at: isoSeconds(new Date()) },
          {
            changed: meaningChanged ?? false,
            files: files ?? false,
            ack,
            given: false,
          },
        ),
      );
      if ("error" in reviewed) return failed(reviewed.error);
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
