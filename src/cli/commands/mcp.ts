import {
  type Command,
  type Context,
  DEFAULT_BACKLOG,
  DEFAULT_BUNDLE,
} from "../shared";

export async function runMcp({ bundleDir, values }: Context): Promise<number> {
  // Starts without the bundle: the plugin runs it in every project, and
  // the tools report a missing bundle (ADR-060).
  const bundle = bundleDir ?? DEFAULT_BUNDLE;
  const { serve } = await import("../../mcp");
  await serve({ bundle, backlog: values.backlog ?? DEFAULT_BACKLOG });
  return 0;
}

export const mcpCommand: Command = {
  name: "mcp",
  takesDocument: false,
  extraPositionals: 0,
  options: ["backlog"],
  run: runMcp,
};
