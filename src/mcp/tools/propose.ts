// The MCP tools that propose a new document or a change. They never write files: they
// return the new content, a diff and what validate would say (design principle 6).
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import { bundleTimeZone } from "../../config";
import { findConcept } from "../../impact";
import { withoutFrontmatter } from "../../llm";
import { newDocument } from "../../propose";
import { refusalsOf, why } from "../../refusal";
import { isNullText } from "../../schema";
import { planSet } from "../../set";
import { zonedSeconds } from "../../stamps";
import {
  fail,
  failUsage,
  json,
  proposeIfReadable,
  READ_ONLY,
  type ToolContext,
} from "../shared";
import { failed } from "./records";

export function registerProposeDocument(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_document",
    {
      title: "Propose a new document",
      description:
        "Draft a new document. Returns its content, a diff, the validate issues and missingRecommended: the recommended keys of its type it lacks. Ask the user for those rather than guessing. For the basis of a Requirement, Decision or Acceptance, ask for the documents it comes from (derived_from, depends_on) or the material outside the bundle (sources, such as [{title: 'RFP v2'}] or [{resource: '../rfp.pdf'}]). Set a key to null only when the user confirms it has no value (derived_from: null for no basis), never to silence the warning. Nothing is written: apply the content after the user reviews it.",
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
        at: zonedSeconds(bundleTimeZone(bundle.root)),
      });
      if ("error" in drafted) {
        return failed(
          drafted.exists
            ? { ...drafted, error: `${drafted.error}; use propose_update` }
            : drafted,
        );
      }
      return json({
        ...drafted.proposal,
        missingRecommended: drafted.missingRecommended,
      });
    },
  );
}

// The titles of a sources list given as titles (a string, or a mapping
// with a title only), as {title} mappings; null for any other list.
function sourceTitles(value: unknown): { title: string }[] | null {
  // An empty list names no source either: unset removes them.
  if (!Array.isArray(value) || value.length === 0) return null;
  const titles: { title: string }[] = [];
  for (const v of value) {
    const t =
      typeof v === "string"
        ? v.trim()
        : v !== null &&
            typeof v === "object" &&
            !Array.isArray(v) &&
            Object.keys(v).length === 1 &&
            typeof (v as { title?: unknown }).title === "string"
          ? (v as { title: string }).title.trim()
          : null;
    // "null" names no source, as set's sources=null: unset removes them.
    if (t === null || t === "" || isNullText(t)) return null;
    titles.push({ title: t });
  }
  return titles;
}

// propose_update (ADR-076, ADR-078): the frontmatter keys other than the
// dependency keys and the records, and the body, with the rules and code of
// the CLI's set. A review is recorded with propose_review, a dependency
// changed with propose_link.
export function registerProposeUpdate(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "propose_update",
    {
      title: "Propose a change to a document",
      description:
        "Draft a change to an existing document, as adaptrace set does: set or remove frontmatter keys and/or replace the body. A change of the body, title or sources writes generated; any other key, modified only (ADR-063). Dependency keys are refused (use propose_link or propose_supersede), and so are the records: created, generated, verified, modified, timestamp, review_requested and resource_sha256 (record a review with propose_review, a change with propose_stamp). Any change is refused on a document that does not follow the rules of the bundle's data format (ADR-082; the message says how to bring it to them). A change of the body, title or sources is also refused while the content changed after its latest record without a record, and while validate reports errors in the document. Returns the new content, a diff and the validate issues. Nothing is written.",
      inputSchema: {
        path: z.string(),
        set: z.record(z.string(), z.unknown()).optional(),
        unset: z.array(z.string()).optional(),
        body: z.string().optional().describe("New body, replacing the old one"),
        by: z
          .string()
          .refine((s) => s.trim() !== "", "by must not be empty")
          .describe("Who made the change, such as human:sato"),
        // Removed in v3.0.0 (ADR-088): a change is not a review, so no
        // dependency is acknowledged. Refused, not ignored.
        ack: z
          .unknown()
          .optional()
          .describe("Removed in v3.0.0: a change is no review (ADR-088)"),
        // Removed in v3.0.0 (ADR-076): refused, not ignored, so that a
        // client still sending them is told.
        review: z
          .unknown()
          .optional()
          .describe("Removed in v3.0.0: use propose_review"),
        resources: z
          .unknown()
          .optional()
          .describe("Removed in v3.0.0: use propose_review with files: true"),
      },
      annotations: READ_ONLY,
    },
    async ({ path, set, unset, body, by, ack, review, resources }) => {
      // false, which never did anything, is let through.
      if (review !== undefined && review !== false) {
        return failUsage(
          "review was removed in v3.0.0 (ADR-076): record a review with propose_review",
        );
      }
      if (ack !== undefined && !(Array.isArray(ack) && ack.length === 0)) {
        return failUsage(
          "ack was removed in v3.0.0 (ADR-088): a change is no review, and leaves the dependencies as last reviewed; record a review with propose_review",
        );
      }
      if (resources !== undefined && resources !== false) {
        return failUsage(
          "resources was removed in v3.0.0 (ADR-076): record the files' sha256 with propose_review and files: true",
        );
      }
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      if (
        Object.keys(set ?? {}).length === 0 &&
        (unset ?? []).length === 0 &&
        body === undefined
      ) {
        return failUsage("give set, unset or body");
      }
      // sources takes titles, as set's --set sources=<title>: a source
      // with a file or a URL is added by hand and recorded with stamp
      // (ADR-078), and its sha256 is a record.
      const given = set ?? {};
      if (Object.hasOwn(given, "sources")) {
        const titles = sourceTitles(given.sources);
        if (titles === null) {
          return failUsage(
            "sources takes titles: a list of strings, or of mappings with a title only; a source with a resource or url is added by hand and recorded with propose_stamp (to remove sources, unset them)",
          );
        }
        given.sources = titles;
      }
      let text: string;
      try {
        text = readFileSync(posix.join(bundle.root, found), "utf8");
      } catch (e) {
        const message = `cannot read ${found}: ${(e as Error).message}`;
        return fail(
          message,
          refusalsOf({
            ...why("unreadable-file", found),
            error: message,
          }),
        );
      }
      const change = planSet(
        bundle,
        found,
        () => text,
        { by, at: zonedSeconds(bundleTimeZone(bundle.root)) },
        {
          set: given,
          unset: unset ?? [],
          given: false,
          body: body === undefined ? undefined : withoutFrontmatter(body),
        },
      );
      if ("error" in change) return failed(change);
      return proposeIfReadable(bundle, found, change.before, change.text);
    },
  );
}
