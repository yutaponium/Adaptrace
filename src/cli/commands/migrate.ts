import {
  type Dirent,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import pkg from "../../../package.json";
import { SKIPPED_DIRS } from "../../bundle";
import { CONFIG_FILE } from "../../config";
import { parseDocument } from "../../frontmatter";
import { git } from "../../history";
import { findConcept } from "../../impact";
import { ackedDocuments } from "../../link";
import { type MigratePlan, planMigrate } from "../../migration";
import { pushWriteTail } from "../../output";
import { proposeFiles } from "../../propose";
import type { Issue } from "../../validate";
import {
  atOption,
  type Command,
  type Context,
  DEFAULT_BUNDLE,
  openBundle,
  pickFormat,
  readerFor,
  UsageError,
  writeChanges,
} from "../shared";

// Whether `dir` has an index.md that declares okf_version: only a bundle
// root's does (OKF §8).
function okfIndex(dir: string): boolean {
  try {
    const parsed = parseDocument(readFileSync(join(dir, "index.md"), "utf8"));
    return parsed.ok && parsed.frontmatter?.okf_version !== undefined;
  } catch {
    return false;
  }
}

// A bundle root by its marks: adaptrace.yml, the OKF log.md, or an
// index.md that declares okf_version. A directory with one is taken as
// the root given.
function bundleRoot(dir: string): boolean {
  return (
    existsSync(join(dir, CONFIG_FILE)) ||
    existsSync(join(dir, "log.md")) ||
    okfIndex(dir)
  );
}

// A bundle root by a mark only a root has: adaptrace.yml, or an index.md
// that declares okf_version.
function sureRoot(dir: string): boolean {
  return existsSync(join(dir, CONFIG_FILE)) || okfIndex(dir);
}

// The bundle `given` is inside, or null. A directory that is a bundle
// root itself is not looked above: a log.md or an index.md of the
// project around it does not make it part of another. Real paths are
// compared, as git gives them. In git, the walk goes up to the top of
// the repository; outside git, to the parent only, since nothing tells
// where the project ends.
function enclosingBundle(given: string): string | null {
  const real = realpathSync(given);
  if (bundleRoot(real)) return null;
  // Above, only the sure marks count: a log.md may be a project's own.
  const top = git(real, ["rev-parse", "--show-toplevel"])?.trim();
  if (top === undefined || top === "") {
    const parent = dirname(real);
    return parent !== real && sureRoot(parent) ? parent : null;
  }
  const topReal = realpathSync(top);
  for (let up = dirname(real); ; up = dirname(up)) {
    const rel = relative(topReal, up);
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      return null;
    }
    if (sureRoot(up)) return up;
    if (dirname(up) === up) return null;
  }
}

// A bundle root under `dir`, or null: adaptrace.yml, or an index.md that
// declares okf_version. The directories loadBundle skips are not entered.
function bundleBelow(dir: string): string | null {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    if (!e.isDirectory() || SKIPPED_DIRS.has(e.name)) continue;
    const sub = join(dir, e.name);
    if (existsSync(join(sub, CONFIG_FILE)) || okfIndex(sub)) return sub;
    const deeper = bundleBelow(sub);
    if (deeper !== null) return deeper;
  }
  return null;
}

export async function runMigrate({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const args = dir === undefined ? [] : [dir, ...rest];
  const isDir = (p: string) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  // One positional that is a directory is the bundle, as validate's;
  // otherwise, or with --bundle, the positionals are documents.
  const asBundle =
    args.length === 1 &&
    dir !== undefined &&
    values.bundle === undefined &&
    isDir(dir);
  const docs = asBundle ? [] : args;
  const reviewed = values.reviewed ?? false;
  if (values["meaning-changed"] && !reviewed) {
    throw new UsageError("--meaning-changed is for migrate --reviewed");
  }
  if (values.ack !== undefined && !reviewed) {
    throw new UsageError("--ack is for migrate --reviewed");
  }
  if (reviewed && docs.length === 0) {
    throw new UsageError("migrate --reviewed needs the documents you reviewed");
  }
  if (values.by !== undefined && values.by.trim() === "") {
    throw new UsageError("--by must not be empty");
  }
  // A directory inside a bundle taken as the bundle would get its own
  // adaptrace.yml, and its documents hashed with other paths: refused,
  // whichever way the bundle is given, and in a dry run too, so the plan
  // shown is one --write can apply.
  {
    const shown = asBundle ? dir : (bundleDir ?? DEFAULT_BUNDLE);
    const given = resolve(shown);
    const up = existsSync(given) ? enclosingBundle(given) : null;
    if (up !== null) {
      throw new UsageError(
        `'${shown}' is inside the bundle at ${up}; give the bundle's root`,
      );
    }
    // A directory around a bundle, such as the project's root, would get
    // adaptrace.yml in place of the bundle.
    // A directory that is a root by its own marks is the bundle given.
    const below =
      existsSync(given) && !bundleRoot(realpathSync(given))
        ? bundleBelow(given)
        : null;
    if (below !== null) {
      throw new UsageError(
        `'${shown}' holds the bundle at ${below}; give the bundle's root`,
      );
    }
  }
  const at = atOption(values.at);
  const bundle = await openBundle(asBundle ? dir : bundleDir);
  const read = readerFor(bundle.root);
  const by = values.by ?? `adaptrace/${pkg.version}`;
  const named = docs.map((arg) => {
    const path = findConcept(bundle, arg);
    if (path === null) {
      // One positional may be a mistyped bundle directory.
      throw new UsageError(
        docs.length === 1 && values.bundle === undefined
          ? `'${arg}' is neither a bundle directory nor a document in ${bundle.root}`
          : `'${arg}' is not a document in ${bundle.root}`,
      );
    }
    return path;
  });
  // The person's word is taken for named documents: not guessed.
  if (named.length > 0 && values.by === undefined) {
    throw new UsageError(
      `migrate <document>... needs --by: who ${reviewed ? "reviewed each document" : "checked that each content is as its record records"}, such as human:sato`,
    );
  }
  const plan = planMigrate(
    bundle,
    read,
    { by, at },
    {
      ...(named.length > 0 ? { named } : {}),
      reviewed,
      meaningChanged: values["meaning-changed"] ?? false,
      ...(values.ack !== undefined
        ? {
            ack: (() => {
              const acked = ackedDocuments(bundle, values.ack);
              if ("error" in acked) throw new UsageError(acked.error);
              return acked;
            })(),
          }
        : {}),
      given: values.at !== undefined,
    },
  );
  if ("error" in plan) throw new UsageError(plan.error);
  const set = proposeFiles(bundle, plan.changes);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const files = [
    ...plan.changes,
    ...(plan.config === null ? [] : [plan.config]),
  ];
  const { written, writeError } = await writeChanges(
    bundle.root,
    files,
    values.write ?? false,
    errors,
  );
  const result: MigrateResult = {
    plan,
    diffs: set.proposals.map((p) => p.diff),
    newIssues: set.newIssues,
    written,
    writeError,
  };
  console.log(
    format === "json"
      ? JSON.stringify(migrateToJson(result), null, 2)
      : formatMigrate(result, values.write ?? false),
  );
  // A step not run (outside git, a shallow clone) leaves the bundle
  // unmigrated: a script is told.
  return errors || writeError !== null || plan.stepErrors.length > 0 ? 1 : 0;
}

export interface MigrateResult {
  plan: MigratePlan;
  diffs: string[];
  newIssues: Issue[];
  written: string[];
  writeError: string | null;
}

export function migrateToJson(result: MigrateResult): unknown {
  const { plan } = result;
  return {
    documents: plan.changes.map((c) => ({
      path: c.path,
      steps: c.steps,
      written: result.written.includes(c.path),
    })),
    config:
      plan.config === null
        ? null
        : {
            path: plan.config.path,
            raised: plan.config.raised ?? false,
            written: result.written.includes(plan.config.path),
          },
    notes: plan.notes,
    stepErrors: plan.stepErrors,
    remaining: plan.remaining,
    newIssues: result.newIssues,
    writeError: result.writeError,
  };
}

const STEP_NAMES = {
  dates: "dates from git",
  hash: "hash",
  reviewed: "reviewed",
} as const;

export function formatMigrate(result: MigrateResult, write: boolean): string {
  const { plan } = result;
  const lines: string[] = [];
  const pending = write ? "" : "  (not written; --write applies it)";
  if (
    plan.changes.length === 0 &&
    plan.config === null &&
    plan.stepErrors.length === 0 &&
    plan.remaining.length === 0 &&
    plan.notes.length === 0
  ) {
    lines.push("Nothing to migrate.", "");
  } else if (plan.changes.length === 0 && plan.config === null) {
    lines.push("No change to write.", "");
  }
  plan.changes.forEach((c, n) => {
    const done = result.written.includes(c.path);
    lines.push(
      `${c.path}  ${c.steps.map((s) => STEP_NAMES[s]).join(", ")}${done ? "  (written)" : pending}`,
    );
    if (!done) {
      lines.push(...(result.diffs[n] ?? "").split("\n").map((l) => `    ${l}`));
    }
    lines.push("");
  });
  if (plan.config !== null) {
    const done = result.written.includes(plan.config.path);
    lines.push(
      `${plan.config.path}  ${plan.config.raised ? "format raised" : "created with the data format"}${done ? "  (written)" : pending}`,
      "",
    );
  }
  if (plan.stepErrors.length > 0) {
    lines.push("Steps not run", ...plan.stepErrors.map((e) => `  ${e}`), "");
  }
  if (plan.notes.length > 0) {
    lines.push(
      "Left as they are",
      ...plan.notes.map((s) => `  ${s.path}  ${s.reason}`),
      "",
    );
  }
  if (plan.remaining.length > 0) {
    lines.push(
      "Still not following the rules after this (fix validate's errors, and a record without by or a readable at, by hand; for a content you checked is as recorded, run adaptrace migrate <document> --by <you>; otherwise review it, then run adaptrace migrate <document> --reviewed --by <you>, with --meaning-changed when the meaning changed; for a hash of a method a later version wrote, update Adaptrace)",
      ...plan.remaining.map(
        (i) =>
          `  ${i.path}  ${i.reason}${i.note === undefined ? "" : ` (${i.note})`}`,
      ),
      "",
    );
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const migrateCommand: Command = {
  name: "migrate",
  takesDocument: true,
  extraPositionals: "any",
  options: [
    "format",
    "at",
    "write",
    "by",
    "reviewed",
    "meaning-changed",
    "ack",
  ],
  run: runMigrate,
};
