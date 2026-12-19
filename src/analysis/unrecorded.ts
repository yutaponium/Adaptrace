// The files that no document names (specs/002-unrecorded-files): files in
// the scope that no resource or sources[].resource of the bundle points at,
// so that a file added without a document to stand in for it is noticed.
// A file is pointed at by the rules stale uses (resolveLocal, ER-007), so
// a file stale tells about is never listed here. Read only; no dates and
// no git (research.md R2-R4).
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import type { Failure } from "../checks/refusal";
import { why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { CONFIG_FILE, readUnrecordedExclude } from "../core/config";
import { type ExcludeRule, parseIgnoreLine, ruleVerdict } from "../core/ignore";
import { localResources } from "../core/resource";
import { RESERVED_FILENAMES } from "../core/schema";

// What was left out, by reason (data-model.md, UnrecordedReport.excluded):
// entries, a directory not entered counting once.
export interface Excluded {
  // The documents, index.md, log.md, adaptrace.yml and .md.body files of
  // the bundle (FR-003).
  bundle: number;
  // Directories of other bundles (FR-004b).
  otherBundles: number;
  // Names starting with "." and node_modules (FR-004).
  hidden: number;
  // Matched by a .gitignore (FR-004a).
  gitignore: number;
  // Matched by unrecorded_exclude (FR-011).
  config: number;
}

export interface Unreadable {
  path: string;
  reason: "frontmatter" | "directory";
}

// data-model.md, UnrecordedReport.
export interface UnrecordedReport {
  root: string;
  bundle: string;
  files: string[];
  unreadable: Unreadable[];
  excluded: Excluded;
  // Whether adaptrace.yml has unrecorded_exclude: the text output points
  // to it when it has not. Not part of the JSON.
  excludeWritten: boolean;
}

// The root of the scope when none is given (research.md R2): the parent
// of the bundle, or the bundle itself when it holds .git (the bundle is
// the root of the repository). Only the name is looked at, not git.
export function defaultRoot(bundleRoot: string): string {
  const root = resolve(bundleRoot);
  try {
    lstatSync(join(root, ".git"));
    return root;
  } catch {
    return dirname(root);
  }
}

// "/" between names, whatever the platform.
function slashed(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

// A .gitignore as text, or null when it cannot be read as UTF-8.
function readIgnore(file: string): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  } catch {
    return null;
  }
}

// A file of the bundle left out (FR-003): the documents, index.md and
// log.md (all .md), and the bodies written for --body-file.
function isBundleText(name: string): boolean {
  return name.endsWith(".md") || name.endsWith(".md.body");
}

function isReserved(path: string): boolean {
  return (RESERVED_FILENAMES as readonly string[]).includes(basename(path));
}

export function unrecorded(
  bundle: Bundle,
  root?: string,
): UnrecordedReport | Failure {
  const bundleRoot = resolve(bundle.root);
  const scope = resolve(root ?? defaultRoot(bundleRoot));
  const config = readUnrecordedExclude(bundleRoot);
  if (!config.ok) {
    return {
      ...why("invalid-config", CONFIG_FILE),
      error: `${config.message}; fix it by hand to list the unrecorded files`,
    };
  }
  // Every document, deprecated ones too: a file a deprecated document
  // names is recorded (health tells about the deprecated document).
  const pointed = new Set<string>();
  for (const concept of bundle.concepts.values()) {
    for (const r of localResources(bundle, concept))
      pointed.add(resolve(r.file));
  }
  const report: UnrecordedReport = {
    root: scope,
    bundle: bundleRoot,
    files: [],
    unreadable: [],
    excluded: {
      bundle: 0,
      otherBundles: 0,
      hidden: 0,
      gitignore: 0,
      config: 0,
    },
    excludeWritten: config.written,
  };
  for (const invalid of bundle.invalid) {
    // An index.md or log.md names no file: only documents count.
    if (isReserved(invalid.path)) continue;
    report.unreadable.push({
      path: slashed(relative(scope, join(bundleRoot, invalid.path))),
      reason: "frontmatter",
    });
  }
  // The directories from the root down to the bundle: entered even when
  // hidden or excluded, but only on the way to the bundle (FR-001b).
  const onTheWay = (abs: string) =>
    abs !== bundleRoot && bundleRoot.startsWith(abs + sep);
  const inBundle = (abs: string) =>
    abs === bundleRoot || abs.startsWith(bundleRoot + sep);

  type Reason = keyof Excluded;
  const walk = (
    abs: string,
    rel: string,
    inherited: readonly ExcludeRule[],
    passOnly: Reason | null,
  ): Failure | null => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      report.unreadable.push({
        path: rel === "" ? "." : rel,
        reason: "directory",
      });
      return null;
    }
    let rules = inherited;
    if (entries.some((e) => e.name === ".gitignore")) {
      const file = join(abs, ".gitignore");
      const text = readIgnore(file);
      if (text === null) {
        const path = rel === "" ? ".gitignore" : `${rel}/.gitignore`;
        return {
          ...why("unreadable-file", path),
          error: `${path} cannot be read as a UTF-8 file; fix it to list the unrecorded files`,
        };
      }
      const source = rel === "" ? ".gitignore" : `${rel}/.gitignore`;
      // A line git cannot read either matches nothing, as in git.
      const own = text.split("\n").flatMap((line, i) => {
        const parsed = parseIgnoreLine(line, rel, `${source}:${i + 1}`);
        return parsed.ok && parsed.rule !== null ? [parsed.rule] : [];
      });
      rules = [...inherited, ...own];
    }
    const sorted = entries
      .map((e) => e.name)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const byName = new Map(entries.map((e) => [e.name, e]));
    for (const name of sorted) {
      const entry = byName.get(name);
      if (entry === undefined) continue;
      const childAbs = join(abs, name);
      const childRel = rel === "" ? name : `${rel}/${name}`;
      let isDirectory = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        // A link to a directory is not entered (no loops); a link to a file
        // is a file at the link's path, as resolveLocal leaves links be.
        try {
          isFile = statSync(childAbs).isFile();
        } catch {
          isFile = false;
        }
        isDirectory = false;
      }
      if (!isDirectory && !isFile) continue;
      if (isDirectory && childAbs === bundleRoot) {
        const failure = walk(childAbs, childRel, rules, null);
        if (failure !== null) return failure;
        continue;
      }
      if (isDirectory && onTheWay(childAbs)) {
        const reason = excludedBy(name, childRel, true, rules);
        const failure = walk(childAbs, childRel, rules, reason);
        if (failure !== null) return failure;
        continue;
      }
      // Inside a directory entered only on the way to the bundle, the rest
      // is left out for the reason that directory was.
      if (passOnly !== null) {
        report.excluded[passOnly]++;
        continue;
      }
      if (
        inBundle(abs) &&
        isFile &&
        (isBundleText(name) || (abs === bundleRoot && name === CONFIG_FILE))
      ) {
        report.excluded.bundle++;
        continue;
      }
      if (isDirectory && isFileThere(join(childAbs, CONFIG_FILE))) {
        report.excluded.otherBundles++;
        continue;
      }
      const reason = excludedBy(name, childRel, isDirectory, rules);
      if (reason !== null) {
        report.excluded[reason]++;
        continue;
      }
      if (isDirectory) {
        const failure = walk(childAbs, childRel, rules, null);
        if (failure !== null) return failure;
      } else if (!pointed.has(childAbs)) {
        report.files.push(childRel);
      }
    }
    return null;
  };

  // Why an entry is left out by FR-004, a .gitignore or unrecorded_exclude,
  // or null when it is not.
  const excludedBy = (
    name: string,
    rel: string,
    isDirectory: boolean,
    gitignore: readonly ExcludeRule[],
  ): Reason | null => {
    if (name.startsWith(".") || (isDirectory && name === "node_modules"))
      return "hidden";
    if (ruleVerdict(gitignore, rel, isDirectory) === "exclude")
      return "gitignore";
    if (ruleVerdict(config.rules, rel, isDirectory) === "exclude")
      return "config";
    return null;
  };

  const failure = walk(scope, "", [], null);
  if (failure !== null) return failure;
  report.files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  report.unreadable.sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  return report;
}

function isFileThere(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
