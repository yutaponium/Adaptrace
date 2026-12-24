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
import { adviceOf, type Remedy } from "../../checks/conformance";
import { withRefused } from "../../checks/refusal";
import { SKIPPED_DIRS } from "../../core/bundle";
import { bundleTimeZone, CONFIG_FILE } from "../../core/config";
import { parseDocument } from "../../core/frontmatter";
import { git } from "../../core/history";
import { findConcept } from "../../core/impact";
import { type MigrateResult, migrateToJson, pushWriteTail } from "../../output";
import { ackedDocuments } from "../../records/link";
import { planMigrate } from "../../records/migrate";
import { proposeFiles } from "../../records/propose";
import {
  atOption,
  type Command,
  type Context,
  DEFAULT_BUNDLE,
  failure,
  openBundle,
  pickFormat,
  readerFor,
  requiredBy,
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

// A bundle root by a mark only a root has (ADR-083): adaptrace.yml, or an
// index.md that declares okf_version. A log.md is no mark: OKF allows it
// in any directory, and a project may have its own.
function sureRoot(dir: string): boolean {
  return existsSync(join(dir, CONFIG_FILE)) || okfIndex(dir);
}

// The bundle `given` is inside, or null. Real paths are
// compared, as git gives them. In git, the walk goes up to the top of
// the repository; outside git, to the filesystem root: the marks are
// sure ones (ADR-083).
function enclosingBundle(given: string): string | null {
  // Every directory is looked above, a root by its own marks too.
  const real = realpathSync(given);
  const top = git(real, ["rev-parse", "--show-toplevel"])?.trim();
  const topReal = top === undefined || top === "" ? null : realpathSync(top);
  for (let up = dirname(real); ; up = dirname(up)) {
    if (topReal !== null) {
      const rel = relative(topReal, up);
      if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        return null;
      }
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
  const stamp = values.stamp ?? false;
  if (values["keep-requests"] && !reviewed) {
    throw new UsageError("--keep-requests is for migrate --reviewed");
  }
  if (values["keep-requests"] && values["meaning-changed"]) {
    throw new UsageError(
      "--keep-requests leaves the review requests for a review of their own: leave out --meaning-changed, and record the change of meaning after it with adaptrace migrate <document> --stamp",
    );
  }
  if (stamp && reviewed) {
    throw new UsageError(
      "--stamp records a change that is no review: give either --stamp or --reviewed",
    );
  }
  if (stamp && docs.length === 0) {
    throw new UsageError(
      "migrate --stamp takes the documents whose content changed without a record",
    );
  }
  if (values["no-git"] && docs.length > 0) {
    throw new UsageError("--no-git is for migrate on the whole bundle");
  }
  if (values.ack !== undefined && !reviewed) {
    throw new UsageError("--ack is for migrate --reviewed");
  }
  // One document, as review takes: documents reviewed together would be
  // checked against each other in the order given.
  if (reviewed && docs.length !== 1) {
    throw new UsageError(
      "migrate --reviewed takes the one document you reviewed, as review does",
    );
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
    // adaptrace.yml in place of the bundle; a root with a bundle inside
    // would hash that bundle's documents with its own paths (ADR-083).
    const below = existsSync(given) ? bundleBelow(given) : null;
    if (below !== null) {
      throw new UsageError(
        `'${shown}' holds the bundle at ${below}; give the bundle's root`,
      );
    }
  }
  const bundle = await openBundle(asBundle ? dir : bundleDir, true);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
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
  if (named.length > 0) {
    requiredBy(
      values.by,
      `migrate <document>... needs --by: who ${reviewed ? "reviewed each document" : stamp ? "records the change of each document" : "checked that each content is as its record records"}`,
    );
  }
  const plan = planMigrate(
    bundle,
    read,
    { by, at },
    {
      ...(named.length > 0 ? { named } : {}),
      reviewed,
      stamp,
      keepRequests: values["keep-requests"] ?? false,
      meaningChanged: values["meaning-changed"] ?? false,
      ...(values.ack !== undefined
        ? {
            ack: (() => {
              const acked = ackedDocuments(bundle, values.ack);
              if ("error" in acked) throw failure(acked);
              return acked;
            })(),
          }
        : {}),
      given: values.at !== undefined,
      noGit: values["no-git"] ?? false,
    },
  );
  if ("error" in plan) throw failure(plan);
  const set = proposeFiles(bundle, plan.changes);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const files = [
    ...plan.changes,
    ...(plan.config === null ? [] : [plan.config]),
  ];
  const { written, writeError, refused } = await writeChanges(
    bundle,
    files,
    values.write ?? false,
    errors,
    undefined,
    "record-has-errors",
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
      ? JSON.stringify(withRefused(migrateToJson(result), refused), null, 2)
      : formatMigrate(result, values.write ?? false),
  );
  return errors || writeError !== null || plan.refused.length > 0 ? 1 : 0;
}

const STEP_NAMES = {
  dates: "dates",
  baseline: "hash from the records",
  hash: "hash",
  reviewed: "reviewed",
  stamped: "recorded",
  dependencies: "dependency versions",
  state: "state",
  finalized: "finalized",
  copies: "superseded_by",
} as const;

export function formatMigrate(result: MigrateResult, write: boolean): string {
  const { plan } = result;
  const lines: string[] = [];
  const pending = write ? "" : "  (not written; --write applies it)";
  if (
    plan.changes.length === 0 &&
    plan.config === null &&
    plan.remaining.length === 0 &&
    plan.notes.length === 0 &&
    plan.refused.length === 0 &&
    plan.confirm.length === 0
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
  // While adaptrace.yml is not written (a dry run, or a --write that was
  // refused or failed), the commands advised below refuse the bundle
  // until it is migrated (ADR-085).
  const after =
    plan.config !== null && !result.written.includes(plan.config.path)
      ? " (once the bundle is migrated)"
      : "";
  // A document listed below with its note is not told twice.
  const listed = new Set(
    plan.remaining.filter((i) => i.note !== undefined).map((i) => i.path),
  );
  const left = plan.notes.filter((s) => !listed.has(s.path));
  if (left.length > 0) {
    lines.push(
      `Left as they are${after}`,
      ...left.map((s) => `  ${s.path}  ${withAdvice(s.reason, s.remedy)}`),
      "",
    );
  }
  if (plan.remaining.length > 0) {
    lines.push(
      // Each with the advice of its remedy (ADR-084), as the entry check
      // tells it; a note from a step that left it says why first.
      `Still not following the rules after this${after}`,
      ...plan.remaining.map((i) => {
        // A note that tells the same issue stands for both.
        const head = i.reason.replace(/ \(.*\)$/, "");
        // The note of the step that left it tells what to do; otherwise
        // the remedy does.
        const text =
          i.note === undefined
            ? `${i.reason}: ${adviceOf(i)}`
            : withAdvice(
                i.note.startsWith(head) ? i.note : `${i.reason}; ${i.note}`,
                i.remedy,
              );
        return `  ${i.path}  ${text}`;
      }),
      "",
    );
  }
  if (plan.refused.length > 0) {
    lines.push(
      `Not migrated to format ${plan.to}: deal with each of these, then run adaptrace migrate again`,
      ...plan.refused.flatMap((r) => [
        `  ${r.message}`,
        ...r.keys.map(
          (k) =>
            `      now, in ${k.path}: ${k.key}: ${JSON.stringify(k.value)}`,
        ),
        ...r.choices.flatMap((c) => [
          `    - ${c.fix}`,
          ...(c.command === null ? [] : [`      then: ${c.command}`]),
        ]),
      ]),
      "",
    );
  }
  if (plan.confirm.length > 0) {
    lines.push(
      `For a person to confirm after the migration to format ${plan.to}`,
      ...plan.confirm.map((c) => `  ${c.path}  ${c.message}`),
      "",
    );
  }
  if (plan.from === 2 && plan.config !== null && !write) {
    lines.push(
      "An earlier version of Adaptrace cannot read format 3: before --write, update it for everyone who uses this bundle, and in CI",
      "",
    );
  }
  if (plan.next !== null) {
    lines.push(
      `This brings the bundle to format ${plan.to}. Once it is written${plan.from === null || plan.from < 2 ? " and what is listed above is dealt with" : ""}, go on with: ${plan.next}`,
      "",
    );
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  // A write that stopped part way leaves the bundle half migrated, and
  // the next run refuses its changes not committed.
  if (result.writeError !== null && result.written.length > 0) {
    lines.push(
      "",
      "Some files were written before the error: undo them (in git, with git restore on the bundle; outside git, from the copy you made, or by hand), fix the cause, then run adaptrace migrate again",
    );
  }
  return lines.join("\n").trimEnd();
}

// `text` with the advice of `remedy` after it, unless it tells that
// advice already (ADR-084): a note that only says why still says what to
// do.
function withAdvice(text: string, remedy: Remedy | undefined): string {
  if (remedy === undefined) return text;
  const advice = adviceOf({ remedy });
  return text.includes(advice) ? text : `${text}: ${advice}`;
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
    "stamp",
    "meaning-changed",
    "keep-requests",
    "no-git",
    "ack",
  ],
  run: runMigrate,
};
