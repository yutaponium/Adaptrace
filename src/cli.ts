#!/usr/bin/env bun
import pkg from "../package.json";
import { runAssess } from "./cli/commands/assess";
import { runBoard } from "./cli/commands/board";
import { runConflicts } from "./cli/commands/conflicts";
import { runCoverage } from "./cli/commands/coverage";
import { runEstimate } from "./cli/commands/estimate";
import { runExtract } from "./cli/commands/extract";
import { runGraph } from "./cli/commands/graph";
import { runHealth } from "./cli/commands/health";
import { runImpact } from "./cli/commands/impact";
import { runInit } from "./cli/commands/init";
import { runLinkSettle } from "./cli/commands/link";
import { runList } from "./cli/commands/list";
import { runMcp } from "./cli/commands/mcp";
import { runMeeting } from "./cli/commands/meeting";
import { runMigrateDates } from "./cli/commands/migrate-dates";
import { runNew } from "./cli/commands/new";
import { runProgress } from "./cli/commands/progress";
import { runStale } from "./cli/commands/stale";
import { runStamp } from "./cli/commands/stamp";
import { runSupersede } from "./cli/commands/supersede";
import { runSync } from "./cli/commands/sync";
import { runValidate } from "./cli/commands/validate";
import { type Context, parse, UsageError } from "./cli/shared";
import { USAGE } from "./cli/usage";

const COMMANDS = new Map<string, (ctx: Context) => Promise<number>>(
  Object.entries({
    validate: runValidate,
    graph: runGraph,
    impact: runImpact,
    assess: runAssess,
    extract: runExtract,
    estimate: runEstimate,
    progress: runProgress,
    init: runInit,
    "migrate-dates": runMigrateDates,
    stale: runStale,
    health: runHealth,
    sync: runSync,
    board: runBoard,
    coverage: runCoverage,
    conflicts: runConflicts,
    meeting: runMeeting,
    "new": runNew,
    supersede: runSupersede,
    stamp: runStamp,
    link: runLinkSettle,
    settle: runLinkSettle,
    list: runList,
    mcp: runMcp,
  }),
);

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
    if (
      rest.length > (command === "supersede" ? 1 : 0) &&
      command !== "estimate" &&
      command !== "meeting" &&
      command !== "stamp"
    ) {
      throw new UsageError(
        `unexpected argument '${rest[command === "supersede" ? 1 : 0]}'`,
      );
    }
    // These take a document (or documents) as their positional; the others
    // take the bundle.
    const takesDocument =
      command === "impact" ||
      command === "assess" ||
      command === "extract" ||
      command === "estimate" ||
      command === "progress" ||
      command === "meeting" ||
      command === "new" ||
      command === "supersede" ||
      command === "stamp" ||
      command === "link" ||
      command === "settle";
    if (!takesDocument && dir !== undefined && values.bundle !== undefined) {
      throw new UsageError(
        "give the bundle either as [bundle] or --bundle, not both",
      );
    }
    const bundleDir = takesDocument ? values.bundle : (values.bundle ?? dir);
    if (command !== "meeting" && values.audience !== undefined) {
      throw new UsageError("--audience is only for meeting");
    }
    if (command !== "conflicts" && values.settled !== undefined) {
      throw new UsageError("--settled is only for conflicts");
    }
    if (command !== "coverage" && values.milestone !== undefined) {
      throw new UsageError("--milestone is only for coverage");
    }
    if (
      command !== "coverage" &&
      command !== "stale" &&
      command !== "board" &&
      command !== "estimate" &&
      values.done !== undefined
    ) {
      throw new UsageError(
        "--done is only for coverage, stale, board and estimate",
      );
    }
    if (
      command !== "list" &&
      command !== "coverage" &&
      command !== "new" &&
      values.type !== undefined
    ) {
      throw new UsageError("--type is only for list, coverage and new");
    }
    if (command !== "new") {
      for (const name of ["set", "body-file"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for new`);
        }
      }
    }
    if (command !== "meeting") {
      for (const name of ["date", "name"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for meeting`);
        }
      }
    }
    if (command !== "validate" && values.strict !== undefined) {
      throw new UsageError("--strict is only for validate");
    }
    if (
      command !== "supersede" &&
      command !== "stamp" &&
      command !== "link" &&
      command !== "settle" &&
      values.at !== undefined
    ) {
      throw new UsageError(
        "--at is only for supersede, stamp, link and settle",
      );
    }
    for (const [name, only] of [
      ["add", ["link"]],
      ["remove", ["link"]],
      ["reviewed", ["link"]],
      ["because", ["settle"]],
      ["changed", ["settle"]],
      ["ack", ["stamp", "link", "settle"]],
    ] as const) {
      if (
        values[name] !== undefined &&
        !(only as readonly string[]).includes(command)
      ) {
        throw new UsageError(`--${name} is only for ${only.join(", ")}`);
      }
    }
    if (values.ack !== undefined && command === "stamp" && !values.verified) {
      throw new UsageError("--ack is for stamp --verified");
    }
    if (command !== "stamp") {
      for (const name of ["verified", "backfill"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for stamp`);
        }
      }
    }
    if (command !== "list") {
      for (const name of ["state", "status", "columns", "sort"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for list`);
        }
      }
    }

    const handler = COMMANDS.get(command);
    if (handler !== undefined) {
      return await handler({ command, dir, rest, bundleDir, values });
    }
    throw new UsageError(`unknown command '${command}'`);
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
