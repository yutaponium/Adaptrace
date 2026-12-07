// MCP server over stdio (ADR-012). Every tool reads the bundle from disk on
// each call. Tools never write files: the propose_* tools return the new
// content, a diff and what validate would say, and a person or the agent's
// own editor applies them (design principle 6 in AGENTS.md).
import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { validateAll } from "../../drift";
import { buildGraph } from "../../graph";
import { lastUpdated } from "../../history";
import { findConcept } from "../../impact";
import { graphToJson } from "../../output";

import { fail, json, READ_ONLY, type ToolContext } from "../shared";

export function registerValidate(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "validate",
    {
      title: "Validate the bundle",
      description:
        "Check OKF conformance and dependencies (missing targets, cycles, deadlocks) of the whole bundle, and the dates: documents without generated, and content (the body, title, dependency keys, sources) changed without a new generated or verified (compared with the sha256 the latest record holds, or with git for a record without one; a content that matches the sha256 of a review_requested entry is Adaptrace's rewrite, not a missed update). Run it after editing a document by hand. With strict, also report the recommended keys of each type that live documents (not draft or deprecated) lack (missing-recommended). The CLI's --strict fails on every warning except stale-generated-skipped (about the clone, not a document), broken-link in log.md (a record), missing-recommended or a date-only invalid-datetime for occurred_at (the time may be unknown; ask the user, do not guess), and missing-content-hash and unknown-hash-method (records checked with git; do not write a sha256 by hand); do not edit documents for the first two. To clear stale-generated, call propose_update: with review: true when only the wording changed, or with the edit; it writes the record with its sha256.",
      inputSchema: {
        strict: z
          .boolean()
          .optional()
          .describe("Also report missing recommended keys"),
      },
      annotations: READ_ONLY,
    },
    async ({ strict }) =>
      json(validateAll(await open(), { strict: strict ?? false })),
  );
}

export function registerListDocuments(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "list_documents",
    {
      title: "List documents",
      description:
        "List concept documents with their type, title, status, state and last update. Filters are exact matches.",
      inputSchema: {
        type: z.string().optional().describe("e.g. Requirement, Task"),
        state: z.string().optional(),
        status: z.string().optional().describe("draft, stable or deprecated"),
      },
      annotations: READ_ONLY,
    },
    async ({ type, state, status }) => {
      const bundle = await open();
      const updated = lastUpdated(bundle);
      const docs = [...bundle.concepts.values()]
        .map((c) => ({
          path: c.path,
          type: c.frontmatter.type ?? null,
          title: c.frontmatter.title ?? null,
          status: c.frontmatter.status ?? "stable",
          state: c.frontmatter.state ?? null,
          updated: updated.get(c.path)?.raw ?? null,
          // A later review that needed no change (verified.at), or null.
          reviewed: updated.get(c.path)?.reviewed?.raw ?? null,
        }))
        .filter(
          (d) =>
            (type === undefined || d.type === type) &&
            (state === undefined || d.state === state) &&
            (status === undefined || d.status === status),
        );
      return json(docs);
    },
  );
}

export function registerReadDocument(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "read_document",
    {
      title: "Read a document",
      description:
        "Read one document: its text, frontmatter, the dependencies it declares and the documents that point at it.",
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
      if (found === null) return fail(`'${path}' is not a document`);
      const concept = bundle.concepts.get(found);
      const graph = buildGraph(bundle);
      const text = await readFile(posix.join(bundle.root, found), "utf8");
      return json({
        path: found,
        frontmatter: concept?.frontmatter,
        content: text,
        outgoing: graph.edges
          .filter((e) => e.from === found)
          .map(({ to, kind }) => ({ to, kind })),
        incoming: (graph.backlinks.get(found) ?? []).map(({ from, kind }) => ({
          from,
          kind,
        })),
      });
    },
  );
}

export function registerGraph(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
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
