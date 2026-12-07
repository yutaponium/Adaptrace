// The MCP tools that read the bundle: validate, list_documents, read_document and graph.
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
  { open }: ToolContext,
): void {
  server.registerTool(
    "validate",
    {
      title: "Validate the bundle",
      description:
        "Check the whole bundle: OKF conformance, dependencies (missing targets, cycles, deadlocks) and dates (stale-generated: content changed without a new generated or verified). Run it after editing a document by hand. strict also reports the recommended keys that live documents lack. To clear stale-generated, record the change with propose_stamp (verified: true when only the wording changed), or, when the edit was the review of a review request, with propose_settle (changed: true only when the meaning changed; for wording, propose_stamp with verified: true first). Do not write a sha256 by hand, do not guess a missing occurred_at (ask the user), and do not edit documents to clear broken-link in log.md or stale-generated-skipped.",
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
  { open }: ToolContext,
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
  { open }: ToolContext,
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
