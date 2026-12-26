#!/usr/bin/env bun
import pkg from "../package.json";
import { type Refusal, refusalsOf, usageError } from "./checks/refusal";
import { assessCommand } from "./cli/commands/assess";
import { boardCommand } from "./cli/commands/board";
import { bodyCommand } from "./cli/commands/body";
import { configCommand } from "./cli/commands/config";
import { conflictsCommand } from "./cli/commands/conflicts";
import { coverageCommand } from "./cli/commands/coverage";
import { decideCommand } from "./cli/commands/decide";
import { estimateCommand } from "./cli/commands/estimate";
import { extractCommand } from "./cli/commands/extract";
import { finalizeCommand } from "./cli/commands/finalize";
import { graphCommand } from "./cli/commands/graph";
import { healthCommand } from "./cli/commands/health";
import { impactCommand } from "./cli/commands/impact";
import { indexCommand } from "./cli/commands/index";
import { infoCommand } from "./cli/commands/info";
import { initCommand } from "./cli/commands/init";
import { linkCommand } from "./cli/commands/link";
import { listCommand } from "./cli/commands/list";
import { logCommand } from "./cli/commands/log";
import { mcpCommand } from "./cli/commands/mcp";
import { meetingCommand } from "./cli/commands/meeting";
import { migrateCommand } from "./cli/commands/migrate";
import { newCommand } from "./cli/commands/new";
import { progressCommand } from "./cli/commands/progress";
import { reviewCommand } from "./cli/commands/review";
import { revokeCommand } from "./cli/commands/revoke";
import { setCommand } from "./cli/commands/set";
import { showCommand } from "./cli/commands/show";
import { staleCommand } from "./cli/commands/stale";
import { stampCommand } from "./cli/commands/stamp";
import { supersedeCommand } from "./cli/commands/supersede";
import { syncCommand } from "./cli/commands/sync";
import { todayCommand } from "./cli/commands/today";
import { unrecordedCommand } from "./cli/commands/unrecorded";
import { validateCommand } from "./cli/commands/validate";
import {
  type Command,
  OPTIONS,
  type OptionName,
  parse,
  RefusedError,
  UsageError,
} from "./cli/shared";
import { USAGE } from "./cli/usage";

// In the order of --help: the lists of commands in messages follow it.
export const COMMANDS: readonly Command[] = [
  initCommand,
  validateCommand,
  migrateCommand,
  graphCommand,
  impactCommand,
  assessCommand,
  extractCommand,
  estimateCommand,
  staleCommand,
  healthCommand,
  unrecordedCommand,
  progressCommand,
  syncCommand,
  boardCommand,
  meetingCommand,
  conflictsCommand,
  coverageCommand,
  listCommand,
  showCommand,
  todayCommand,
  infoCommand,
  logCommand,
  configCommand,
  bodyCommand,
  indexCommand,
  newCommand,
  supersedeCommand,
  stampCommand,
  setCommand,
  linkCommand,
  reviewCommand,
  decideCommand,
  finalizeCommand,
  revokeCommand,
  mcpCommand,
];

// "a", "a and b", "a, b and c".
function andList(words: readonly string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

// Whether the command line asks for JSON: a refusal is printed as JSON
// then too (ADR-107), even when the options cannot be parsed.
function wantsJson(args: readonly string[]): boolean {
  return args.some(
    (a, i) =>
      a === "--format=json" || (a === "--format" && args[i + 1] === "json"),
  );
}

// A refusal as --format json prints it: on stdout, where the output would
// have been; the message stays on stderr.
function printRefusals(refusals: Refusal[]): void {
  // The keys in one order, whichever planner made the refusal.
  const refused = refusals.map(({ path, code, action, message, command }) => ({
    path,
    code,
    action,
    message,
    command,
  }));
  console.log(JSON.stringify({ refused }, null, 2));
}

export async function run(args: string[]): Promise<number> {
  try {
    const { values, positionals } = parse(args);
    const [command, dir, ...rest] = positionals;
    if (values.version) {
      console.log(pkg.version);
      return 0;
    }
    if (values.help || command === undefined) {
      console.log(USAGE);
      return 0;
    }
    const spec = COMMANDS.find((c) => c.name === command);
    if (spec === undefined) {
      throw new UsageError(`unknown command '${command}'`);
    }
    const extra = spec.extraPositionals;
    if (extra !== "any" && rest.length > extra) {
      throw new UsageError(`unexpected argument '${rest[extra]}'`);
    }
    if (
      !spec.takesDocument &&
      dir !== undefined &&
      values.bundle !== undefined
    ) {
      throw new UsageError(
        "give the bundle either as [bundle] or --bundle, not both",
      );
    }
    for (const name of Object.keys(OPTIONS) as OptionName[]) {
      if (
        values[name] === undefined ||
        name === "bundle" ||
        name === "help" ||
        name === "version" ||
        spec.options.includes(name)
      ) {
        continue;
      }
      const only = COMMANDS.filter((c) => c.options.includes(name));
      throw new UsageError(
        `--${name} is only for ${andList(only.map((c) => c.name))}`,
      );
    }
    const bundleDir = spec.takesDocument
      ? values.bundle
      : (values.bundle ?? dir);
    return await spec.run({ command, dir, rest, bundleDir, values });
  } catch (e) {
    // A refusal by the bundle's state: its advice alone, with no usage
    // to bury it (ADR-095).
    if (e instanceof RefusedError) {
      if (wantsJson(args)) printRefusals(e.refusals);
      console.error(`adaptrace: ${e.message}`);
      return 1;
    }
    if (
      e instanceof UsageError ||
      (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")
    ) {
      const message = (e as Error).message;
      if (wantsJson(args)) printRefusals(refusalsOf(usageError(message)));
      console.error(`adaptrace: ${message}\n\n${USAGE}`);
      return 2;
    }
    throw e;
  }
}

if (import.meta.main) {
  process.exit(await run(process.argv.slice(2)));
}
