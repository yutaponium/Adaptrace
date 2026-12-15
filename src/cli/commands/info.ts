import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import pkg from "../../../package.json";
import { CONFIG_FILE, FORMAT, isTimeZoneName, readConfig } from "../../config";
import { FEATURES } from "../../features";
import { migrateBundleCommand } from "../../next-command";
import { zonedSeconds } from "../../stamps";
import {
  type Command,
  type Context,
  DEFAULT_BUNDLE,
  isDirectory,
  pickFormat,
  UsageError,
} from "../shared";

// How deep below the working directory candidates are looked for: a
// bundle at docs/requirements is found, tests/fixtures/a is not.
const CANDIDATE_DEPTH = 2;

// What a skill checks before its work, in one run (ADR-115): the version
// and its features, the bundle and whether it is migrated, its time zone
// and today's date, and the directories with adaptrace.yml nearby. It
// writes nothing and refuses nothing: a bundle not found is told.
export async function runInfo({ bundleDir, values }: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const root = bundleDir ?? DEFAULT_BUNDLE;
  // The time zone the person gave, for today when adaptrace.yml has none.
  const given = values.timezone;
  if (given !== undefined && !isTimeZoneName(given)) {
    throw new UsageError(
      `--timezone takes the IANA name of a time zone, such as Asia/Tokyo or UTC, not '${given}'`,
    );
  }
  const info = {
    version: pkg.version,
    features: [...FEATURES],
    bundle: await bundleInfo(root, given),
    candidates: candidates("."),
  };
  console.log(
    format === "json" ? JSON.stringify(info, null, 2) : infoToText(info),
  );
  return 0;
}

type Config = "ok" | "missing" | "invalid" | "newer" | "older";

async function bundleInfo(root: string, given?: string) {
  const found = await isDirectory(root);
  const config = found ? readConfig(root) : ({ state: "missing" } as const);
  const state: Config =
    config.state === "ok" && config.format < FORMAT ? "older" : config.state;
  const ok = config.state === "ok" && state === "ok";
  const timezone = ok ? (config.timezone ?? null) : null;
  return {
    root,
    found,
    config: state,
    migrated: ok,
    format:
      config.state === "ok" || config.state === "newer" ? config.format : null,
    timezone,
    // In adaptrace.yml's timezone, or the one given when it has none.
    // An older format may have one too: it comes before the one given.
    today: todayIn(
      (config.state === "ok" ? config.timezone : undefined) ?? given,
    ),
    // The way to migrate it, when it is a bundle not migrated yet.
    migrate:
      found && (state === "missing" || state === "older")
        ? migrateBundleCommand(root)
        : null,
    message: config.state === "invalid" ? config.message : null,
  };
}

function todayIn(zone: string | undefined): string | null {
  return zone === undefined ? null : zonedSeconds(zone).slice(0, 10);
}

// Directories with adaptrace.yml, from `start` down to CANDIDATE_DEPTH
// levels, as paths from it; .git and node_modules are not looked in.
export function candidates(start: string): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number) => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === CONFIG_FILE)) {
      // The same on every OS: a path with /.
      found.push(relative(start, dir).split(sep).join("/") || ".");
    }
    if (depth === CANDIDATE_DEPTH) return;
    for (const e of entries) {
      if (!e.isDirectory() || e.name === ".git" || e.name === "node_modules")
        continue;
      walk(join(dir, e.name), depth + 1);
    }
  };
  walk(start, 0);
  return found.sort();
}

function infoToText(info: {
  version: string;
  features: string[];
  bundle: Awaited<ReturnType<typeof bundleInfo>>;
  candidates: string[];
}): string {
  const b = info.bundle;
  const lines = [
    `version   ${info.version}`,
    `features  ${info.features.join(", ")}`,
    `bundle    ${b.root}${b.found ? "" : " (not found)"}`,
  ];
  if (b.found) {
    lines.push(
      `config    ${b.config}${b.message === null ? "" : `: ${b.message}`}`,
      `migrated  ${b.migrated ? "yes" : `no${b.migrate === null ? "" : `: ${b.migrate}`}`}`,
      `timezone  ${b.timezone ?? "(none)"}`,
      `today     ${b.today ?? "(no timezone: adaptrace today --timezone <name>)"}`,
    );
  }
  lines.push(
    `candidates ${info.candidates.length === 0 ? "(none)" : info.candidates.join(", ")}`,
  );
  return lines.join("\n");
}

export const infoCommand: Command = {
  name: "info",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "timezone"],
  run: runInfo,
};
