// The MCP tools that read the bundle: validate, list_documents, read_document and graph.
import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { validateAll } from "../../checks/drift";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import { findConcept } from "../../core/impact";
import { statesIn } from "../../core/state";
import { graphToJson } from "../../output";
import { showDocument } from "../../records/show";

import {
  failUsage,
  json,
  jsonOf,
  READ_ONLY,
  type ToolContext,
} from "../shared";

export function registerValidate(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "validate",
    {
      title: "Validate the bundle",
      description:
        "Check OKF conformance and dependencies (missing targets, cycles, deadlocks) of the whole bundle, and the dates: documents without generated, and content (the body, title, dependency keys, sources) changed without a new generated or verified (compared with content_sha256, the hash of the content Adaptrace last wrote or recorded; what Adaptrace writes updates it). A document without content_sha256 is not checked and is reported as missing-content-hash (propose_migrate adds it to a document of a migrated bundle; the CLI's adaptrace migrate, to the whole bundle). Run it after editing a document by hand. With strict, also report the recommended keys of each type that live documents (not drafts or retired) lack (missing-recommended), and what the last decision about a change request does not tell of the agreement (missing-agreement). The CLI's --strict fails on every warning except broken-link in log.md (a record), missing-recommended or a date-only invalid-datetime for occurred_at (the time may be unknown; ask the user, do not guess), and unknown-hash-method (a content_sha256 a later version wrote; a document nothing checks then fails as missing-content-hash); do not edit documents for the first one. Never write content_sha256 or a sha256 by hand. To clear stale-generated, follow the advice in its message: a frontmatter changed by hand is undone or recorded with propose_stamp (generated), and a body edited by hand is recorded with propose_review or propose_stamp; each writes the record and content_sha256.",
      inputSchema: {
        strict: z
          .boolean()
          .optional()
          .describe(
            "Also report missing recommended keys, and the agreement the last decision about a change request lacks",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ strict }) =>
      json(validateAll(await open(), { strict: strict ?? false })),
  );
}

export function registerListDocuments(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description:
        "List concept documents with their type, title, status, work_state, decision_state (each where the type has it) and last update. Filters are exact matches.",
      inputSchema: {
        type: z.string().optional().describe("e.g. Requirement, Task"),
        work_state: z.string().optional(),
        decision_state: z.string().optional(),
        // Two keys since format 3 (ADR-136): refused, not ignored.
        state: z
          .unknown()
          .optional()
          .describe("Removed: use work_state or decision_state"),
        status: z.string().optional().describe("draft, stable or deprecated"),
      },
      annotations: READ_ONLY,
    },
    async ({ type, work_state, decision_state, state, status }) => {
      if (state !== undefined) {
        return failUsage(
          "state is two keys: use work_state for progress, or decision_state for a decision",
        );
      }
      const bundle = await open();
      const updated = lastUpdated(bundle);
      const docs = [...bundle.concepts.values()]
        .map((c) => ({
          path: c.path,
          type: c.frontmatter.type ?? null,
          title: c.frontmatter.title ?? null,
          status: c.frontmatter.status ?? "stable",
          ...statesIn(c.frontmatter),
          updated: updated.get(c.path)?.raw ?? null,
          // A later review that needed no change (verified.at), or null.
          reviewed: updated.get(c.path)?.reviewed?.raw ?? null,
        }))
        .filter(
          (d) =>
            (type === undefined || d.type === type) &&
            (work_state === undefined || d.work_state === work_state) &&
            (decision_state === undefined ||
              d.decision_state === decision_state) &&
            (status === undefined || d.status === status),
        );
      return jsonOf(bundle, docs);
    },
  );
}

export function registerReadDocument(
  server: McpServer,
  { open }: ToolContext,
): void {
  server.registerTool(
    "read_document",
    {
      title: "Read a document",
      description:
        "Read one document: its text, frontmatter, the dependencies it declares, the documents that point at it, its phase (lifecycle) and what may be done to it (actions), as adaptrace show does.",
      inputSchema: {
        path: z
          .string()
          .describe("Bundle path or concept ID, e.g. tasks/mfa.md"),
      },
      annotations: READ_ONLY,
    },
    async ({ path }) => {
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return failUsage(`'${path}' is not a document`);
      const text = await readFile(posix.join(bundle.root, found), "utf8");
      return json(showDocument(bundle, found, text));
    },
  );
}

export function registerGraph(server: McpServer, { open }: ToolContext): void {
  server.registerTool(
    "graph",
    {
      title: "Dependency graph",
      description: "The dependency graph as nodes, edges and backlinks.",
      inputSchema: {
        references: z
          .boolean()
          .optional()
          .describe("Include body links as untyped edges"),
      },
      annotations: READ_ONLY,
    },
    async ({ references }) => {
      const bundle = await open();
      return json(graphToJson(bundle, buildGraph(bundle), references ?? false));
    },
  );
}
