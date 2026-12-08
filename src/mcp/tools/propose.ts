// The MCP tools that propose a new document or a change. They never write files: they
// return the new content, a diff and what validate would say (design principle 6).
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import { nowIso } from "../../backlog";
import { findConcept } from "../../impact";
import { withoutFrontmatter } from "../../llm";
import { newDocument } from "../../propose";
import { planSet } from "../../set";
import {
  fail,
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
        "Draft a change to an existing document, as adaptrace set does: set or remove frontmatter keys and/or replace the body. A change of the body, title or sources writes generated; any other key, modified only (ADR-063). Dependency keys are refused (use propose_link or propose_supersede), and so are the records: created, generated, verified, modified, timestamp, review_requested and resource_sha256 (record a review with propose_review, a change with propose_stamp). Refused too while the content changed after its latest record without a record, or while that record has no hash. Returns the new content, a diff and the validate issues. Nothing is written.",
      inputSchema: {
        path: z.string(),
        set: z.record(z.string(), z.unknown()).optional(),
        unset: z.array(z.string()).optional(),
        body: z.string().optional().describe("New body, replacing the old one"),
        by: z
          .string()
          .refine((s) => s.trim() !== "", "by must not be empty")
          .describe("Who made the change, such as human:sato"),
        ack: z
          .array(z.string())
          .optional()
          .describe(
            "For a change that writes generated: dependencies (bundle paths) that changed after the document and that the person reviewed it against too (ADR-072)",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ path, set, unset, body, by, ack }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
      if (
        Object.keys(set ?? {}).length === 0 &&
        (unset ?? []).length === 0 &&
        body === undefined
      ) {
        return fail("give set, unset or body");
      }
      let change: ReturnType<typeof planSet>;
      try {
        change = planSet(
          bundle,
          found,
          (p) => readFileSync(posix.join(bundle.root, p), "utf8"),
          { by, at: nowIso(new Date()) },
          {
            set: set ?? {},
            unset: unset ?? [],
            given: false,
            ack,
            body: body === undefined ? undefined : withoutFrontmatter(body),
          },
        );
      } catch (e) {
        return fail(`cannot read ${found}: ${(e as Error).message}`);
      }
      if ("error" in change) return failed(change.error);
      return proposeIfReadable(bundle, found, change.before, change.text);
    },
  );
}
