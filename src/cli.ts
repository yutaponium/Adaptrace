#!/usr/bin/env bun
import pkg from "../package.json";
import { assessCommand } from "./cli/commands/assess";
import { boardCommand } from "./cli/commands/board";
import { conflictsCommand } from "./cli/commands/conflicts";
import { coverageCommand } from "./cli/commands/coverage";
import { estimateCommand } from "./cli/commands/estimate";
import { extractCommand } from "./cli/commands/extract";
import { graphCommand } from "./cli/commands/graph";
import { healthCommand } from "./cli/commands/health";
import { impactCommand } from "./cli/commands/impact";
import { initCommand } from "./cli/commands/init";
import { linkCommand, reviewCommand, settleCommand } from "./cli/commands/link";
import { listCommand } from "./cli/commands/list";
import { mcpCommand } from "./cli/commands/mcp";
import { meetingCommand } from "./cli/commands/meeting";
import { migrateDatesCommand } from "./cli/commands/migrate-dates";
import { newCommand } from "./cli/commands/new";
import { progressCommand } from "./cli/commands/progress";
import { setCommand } from "./cli/commands/set";
import { staleCommand } from "./cli/commands/stale";
import { stampCommand } from "./cli/commands/stamp";
import { supersedeCommand } from "./cli/commands/supersede";
import { syncCommand } from "./cli/commands/sync";
import { validateCommand } from "./cli/commands/validate";
import {
  type Command,
  OPTIONS,
  type OptionName,
  parse,
  UsageError,
  warn,
} from "./cli/shared";
import { USAGE } from "./cli/usage";

// In the order of --help: the lists of commands in messages follow it.
const COMMANDS: readonly Command[] = [
  initCommand,
  validateCommand,
  migrateDatesCommand,
  graphCommand,
  impactCommand,
  assessCommand,
  extractCommand,
  estimateCommand,
  staleCommand,
  healthCommand,
  progressCommand,
  syncCommand,
  boardCommand,
  meetingCommand,
  conflictsCommand,
  coverageCommand,
  listCommand,
  newCommand,
  supersedeCommand,
  stampCommand,
  setCommand,
  linkCommand,
  settleCommand,
  reviewCommand,
  mcpCommand,
];

// The options checked since before commands declared theirs: given to a
// command that does not read them, they are an error. Any other option a
// command does not read is ignored with a warning, to become an error in
// v3.0.0.
const CHECKED: ReadonlySet<OptionName> = new Set<OptionName>([
  "audience",
  "settled",
  "milestone",
  "done",
  "type",
  "set",
  "unset",
  "body-file",
  "date",
  "name",
  "strict",
  "at",
  "add",
  "remove",
  "reviewed",
  "because",
  "changed",
  "meaning-changed",
  "files",
  "ack",
  "verified",
  "backfill",
  "state",
  "status",
  "columns",
  "sort",
]);

// "a", "a and b", "a, b and c".
function andList(words: readonly string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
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
      if (!CHECKED.has(name)) {
        warn(`--${name} is ignored by ${command}`);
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
    if (
      e instanceof UsageError ||
      (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")
    ) {
      console.error(`adaptrace: ${(e as Error).message}\n\n${USAGE}`);
      return 2;
    }
    throw e;
  }
}

if (import.meta.main) {
  process.exit(await run(process.argv.slice(2)));
}
