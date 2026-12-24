// Helpers shared by the tools of the MCP server.

import { DONE_STATES } from "../analysis/coverage";
import type { readBacklogConfig } from "../backlog/backlog-files";
import {
  type Refusal,
  refusal,
  refusalsOf,
  usageError,
} from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { parseDocument } from "../core/frontmatter";
import { untoldLines } from "../output";
import { proposal } from "../records/propose";
import { forTools } from "./words";

export interface McpOptions {
  bundle: string;
  backlog: string;
}

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

// A tool's result, its messages in the tools' words.
export function json(value: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(forTools(value), null, 2) }],
  };
}

// The same, then what cannot be told of the bundle as another text: the CLI
// tells it on stderr.
export function jsonOf(bundle: Bundle, value: unknown): ToolResult {
  const result = json(value);
  const unknown = untoldLines(bundle);
  return unknown.length === 0
    ? result
    : {
        content: [
          ...result.content,
          { type: "text", text: `Warning: ${unknown.join("\n")}` },
        ],
      };
}

// A tool's refusal: the message, then the refusal as JSON (ADR-107),
// which each caller classifies.
export function fail(message: string, refused: readonly Refusal[]): ToolResult {
  return {
    content: [
      { type: "text", text: message },
      { type: "text", text: JSON.stringify({ refused }, null, 2) },
    ],
    isError: true,
  };
}

// A tool's own check of its input: a usage error, as the CLI's is.
export function failUsage(message: string): ToolResult {
  return fail(message, refusalsOf(usageError(message)));
}

export const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;

// A proposal whose frontmatter would not read back as YAML (a rewritten
// block can meet a layout editFrontmatter does not follow, such as a list
// broken by a comment at column 0) is refused rather than returned.
export function proposeIfReadable(
  bundle: Bundle,
  path: string,
  before: string,
  text: string,
) {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) {
    {
      const message =
        "the proposed frontmatter would not read back as YAML; edit the document by hand";
      return fail(message, [refusal("unsafe-edit", path, message)]);
    }
  }
  return json(proposal(bundle, path, before, text));
}

// What a tool is given: the server's options, and how to read the bundle
// and the Backlog.md config on each call.
export interface ToolContext {
  options: McpOptions;
  // `older` opens a bundle not migrated to this data format too.
  open: (older?: boolean) => Promise<Bundle>;
  readConfig: () => ReturnType<typeof readBacklogConfig> | Promise<undefined>;
}

// The done parameter of the tools that tell finished work.
export const DONE_DESCRIPTION = `work_state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, Backlog.md's config.yml adds its last status and takes out the ones before it, from the given values too. A draft is never done`;

// The settled parameter of the tools that tell decided change requests.
export const SETTLED_DESCRIPTION =
  "decision_state values that mean decided, in any case, in place of the ones that mean approved, rejected or deferred";
