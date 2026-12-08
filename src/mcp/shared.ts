// Helpers shared by the tools of the MCP server.
import type { readBacklogConfig } from "../backlog-files";
import type { Bundle } from "../bundle";
import { DONE_STATES } from "../coverage";
import { parseDocument } from "../frontmatter";
import { proposal } from "../propose";

export interface McpOptions {
  bundle: string;
  backlog: string;
}

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

export function json(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

export function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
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
    return fail(
      "the proposed frontmatter would not read back as YAML; edit the document by hand",
    );
  }
  return json(proposal(bundle, path, before, text));
}

// What a tool is given: the server's options, and how to read the bundle
// and the Backlog.md config on each call.
export interface ToolContext {
  options: McpOptions;
  open: () => Promise<Bundle>;
  readConfig: () => ReturnType<typeof readBacklogConfig> | Promise<undefined>;
}

// The done parameter of the tools that tell finished work.
export const DONE_DESCRIPTION = `state values that mean done, in any case (default ${DONE_STATES.join(", ")}). For Tasks, Backlog.md's config.yml adds its last status and takes out the ones before it, from the given values too. A draft is never done`;
