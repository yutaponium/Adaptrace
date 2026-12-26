// MCP server over stdio (ADR-012). Every tool reads the bundle from disk on
// each call. Tools never write files: the propose_* tools return the new
// content, a diff and what validate would say, and a person or the agent's
// own editor applies them (design principle 6 in AGENTS.md).
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import pkg from "../package.json";
import { readBacklogConfig } from "./backlog/backlog-files";
import { formatRefusal } from "./checks/conformance";
import { type Failure, refusalsOf } from "./checks/refusal";
import { loadBundle } from "./core/bundle";
import { fail, type McpOptions, type ToolContext } from "./mcp/shared";
import {
  registerBoard,
  registerConflicts,
  registerCoverage,
  registerHealth,
  registerImpact,
  registerProgress,
  registerStale,
  registerSyncPlan,
  registerUnrecordedFiles,
} from "./mcp/tools/analysis";
import {
  registerAssessContext,
  registerConflictsContext,
  registerEstimateContext,
  registerExtractContext,
  registerMeetingContext,
} from "./mcp/tools/context";
import {
  registerProposeDocument,
  registerProposeUpdate,
} from "./mcp/tools/propose";
import {
  registerGraph,
  registerListDocuments,
  registerReadDocument,
  registerValidate,
} from "./mcp/tools/read";
import {
  registerProposeDecide,
  registerProposeFinalize,
  registerProposeLink,
  registerProposeMigrate,
  registerProposeReview,
  registerProposeRevoke,
  registerProposeStamp,
} from "./mcp/tools/records";

export type { McpOptions } from "./mcp/shared";

// A bundle no tool opens (ADR-141): returned as a refusal, with its code.
class Refused extends Error {
  readonly failure: Failure;
  constructor(failure: Failure) {
    super(failure.error);
    this.failure = failure;
  }
}

export function createServer(options: McpOptions): McpServer {
  const server = new McpServer({ name: "adaptrace", version: pkg.version });
  returnRefusals(server);
  refuseUnknownArguments(server);
  // The Backlog.md config: a config.yml that cannot be read is left out
  // (on stderr, not stdout).
  const readConfig = async () =>
    (await stat(options.backlog).catch(() => null))?.isDirectory()
      ? await readBacklogConfig(options.backlog, (m) =>
          console.error(`adaptrace: ${m}`),
        )
      : undefined;
  // The bundle may not exist yet: the Claude Code plugin starts the server
  // in every project (ADR-060). Each tool then says how to make one.
  const open = async (older = false) => {
    // Only a missing path is "not found"; another error (no permission, a
    // loop of links) is reported as it is.
    const info = await stat(options.bundle).catch((e: { code?: string }) => {
      if (e.code === "ENOENT") return null;
      // A file on the way, as in "index.md/.adaptrace".
      if (e.code === "ENOTDIR") return { isDirectory: () => false };
      throw e;
    });
    if (info !== null && !info.isDirectory()) {
      throw new Error(
        `'${resolve(options.bundle)}' is not a directory: give the bundle's directory to adaptrace mcp`,
      );
    }
    if (info === null) {
      // The full path shows a wrong working directory or --bundle.
      throw new Error(
        `bundle directory '${resolve(options.bundle)}' not found: if the bundle is elsewhere, give its path to adaptrace mcp (with the Claude Code plugin, turn its server off in /mcp and register adaptrace mcp <path> yourself), or create it with adaptrace init`,
      );
    }
    const refused = formatRefusal(options.bundle, older);
    if (refused !== null) throw new Refused(refused);
    return loadBundle(options.bundle);
  };
  const ctx: ToolContext = { options, open, readConfig };
  // In this order in the list of tools.
  registerValidate(server, ctx);
  registerListDocuments(server, ctx);
  registerReadDocument(server, ctx);
  registerGraph(server, ctx);
  registerImpact(server, ctx);
  registerProgress(server, ctx);
  registerAssessContext(server, ctx);
  registerExtractContext(server, ctx);
  registerEstimateContext(server, ctx);
  registerConflicts(server, ctx);
  registerConflictsContext(server, ctx);
  registerMeetingContext(server, ctx);
  registerStale(server, ctx);
  registerHealth(server, ctx);
  registerUnrecordedFiles(server, ctx);
  registerCoverage(server, ctx);
  registerBoard(server, ctx);
  registerSyncPlan(server, ctx);
  registerProposeDocument(server, ctx);
  registerProposeUpdate(server, ctx);
  registerProposeLink(server, ctx);
  registerProposeReview(server, ctx);
  registerProposeDecide(server, ctx);
  registerProposeFinalize(server, ctx);
  registerProposeRevoke(server, ctx);
  registerProposeStamp(server, ctx);
  registerProposeMigrate(server, ctx);
  return server;
}

// A tool with parameters refuses an argument it does not know, as the CLI
// refuses an option it does not read: zod drops unknown keys by default,
// and a misspelt one (meaning_changed for meaningChanged) would be ignored
// without a word, recording a review that changed the meaning as one that
// did not. The tools give their parameters as a shape of zod types.
// - The listed schema stays as it was, with no additionalProperties: some
//   function-calling APIs refuse that keyword. zod merges the metadata
//   into the JSON Schema it makes, and an undefined value is left out.
// - A tool with no parameters (health) takes any, as before: some clients
//   send a placeholder argument to such a tool.
function refuseUnknownArguments(server: McpServer): void {
  const register = server.registerTool.bind(server);
  const strict: typeof register = (name, config, cb) => {
    const shape = config.inputSchema as z.ZodRawShape | undefined;
    if (shape === undefined) return register(name, config, cb);
    const schema = z
      .strictObject(shape)
      .meta({ additionalProperties: undefined });
    return register(
      name,
      {
        ...config,
        inputSchema: schema as unknown as typeof config.inputSchema,
      },
      cb,
    );
  };
  server.registerTool = strict;
}

// A tool whose bundle was refused returns the refusal as JSON too (ADR-107),
// as the tools return their own; other errors stay the SDK's to report.
function returnRefusals(server: McpServer): void {
  const register = server.registerTool.bind(server);
  const caught: typeof register = (name, config, cb) => {
    const run = cb as (...args: unknown[]) => unknown;
    const wrapped = async (...args: unknown[]) => {
      try {
        return await run(...args);
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        return fail(e.failure.error, refusalsOf(e.failure));
      }
    };
    return register(name, config, wrapped as unknown as typeof cb);
  };
  server.registerTool = caught;
}

// Serves until the client closes stdin.
export async function serve(options: McpOptions): Promise<void> {
  const server = createServer(options);
  const closed = new Promise<void>((resolve) => {
    process.stdin.once("end", resolve);
    process.stdin.once("close", resolve);
  });
  await server.connect(new StdioServerTransport());
  await closed;
  await server.close();
}
