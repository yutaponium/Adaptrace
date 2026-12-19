// The files that no document names (specs/002-unrecorded-files): files in
// the scope that no resource or sources[].resource of the bundle points at,
// so that a file added without a document to stand in for it is noticed.
// A file is pointed at by the rules stale uses (resolveLocal, ER-007), so
// a file stale tells about is not listed here, paths being compared as
// written (research.md R8). Read only; no dates and no git (R2-R4).
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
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
  // Whether the root fell back to the bundle, as neither it nor its parent
  // holds .git, so the files around it were not looked in: told, as the
  // list may look short. Not when the bundle holds .git.
  bundleOnly: boolean;
}

// The root of the scope when none is given (research.md R2): the bundle
// when it holds .git (the bundle is the root of the repository), its
// parent when that holds .git, or else the bundle itself, so that the
// walk never reads past a boundary it cannot tell (a home directory).
// Only the name is looked at, not git.
// The parent is never taken when it is the home directory or the file
// system root, even with .git in it (a repository of dotfiles); a bundle
// that is one of them is refused by unrecorded (tooWide).
export function defaultRoot(bundleRoot: string): string {
  const root = resolve(bundleRoot);
  if (hasEntry(join(root, ".git"))) return root;
  const parent = dirname(root);
  if (tooWide(parent)) return root;
  return hasEntry(join(parent, ".git")) ? parent : root;
}

// The home directory or the file system root: far more than a workspace.
function tooWide(dir: string): boolean {
  // HOME read now, not when the process started (Bun's homedir caches it).
  const home = process.env.HOME || process.env.USERPROFILE || homedir();
  // Compared on disk: a guard, so that a home directory written through a
  // link (/home and /usr/home on FreeBSD) is caught all the same.
  return dirname(dir) === dir || realDir(dir) === realDir(resolve(home));
}

function hasEntry(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

// "/" between names, whatever the platform.
function slashed(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

// A .gitignore as text, or null when it cannot be read as UTF-8.
function readIgnore(file: string): string | null {
  try {
    // A leading BOM is skipped, as git skips it.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      readFileSync(file),
    );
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
  // Relative paths are read from the directory as the shell writes it,
  // so that they are written as an absolute --root typed in that shell.
  const here = workingDirectory();
  // resolveLocal reads from the working directory as the system gives it:
  // the same directory, written as the shell writes it.
  const cwd = process.cwd();
  const asHere = (file: string) =>
    here !== cwd && within(file, cwd) ? join(here, relative(cwd, file)) : file;
  const bundleRoot = drive(resolve(here, bundle.root));
  const scope = drive(resolve(here, root ?? defaultRoot(bundleRoot)));
  // A default root that is the home directory or the file system root (a
  // bundle there): what to list is not known, so a person gives --root.
  if (root === undefined && tooWide(scope)) {
    return {
      ...why("root-too-wide", null, "adaptrace unrecorded --root <dir>"),
      error: `the bundle is ${scope}, the home directory or the file system root, so its files are not listed by default; give --root with the directory whose files to list`,
    };
  }
  // Paths are compared as written, with no link resolved (research.md
  // R8): the bundle must be the root or below it as written.
  if (!within(bundleRoot, scope)) {
    return {
      ...why("bundle-outside-root", null, "adaptrace unrecorded --root <dir>"),
      error: `the bundle ${bundleRoot} is not in the root ${scope} as written; give --root a directory that holds the bundle, written as the bundle is (through the same links, such as --root . from the directory that holds it)`,
    };
  }
  const config = readUnrecordedExclude(bundleRoot);
  if (!config.ok) {
    return {
      ...why("invalid-config", CONFIG_FILE),
      error: `${config.message}; fix it by hand to list the unrecorded files`,
    };
  }
  // Every document, deprecated ones too: a file a deprecated document
  // names is recorded (health tells about the deprecated document). A
  // file is named when its path, as resolveLocal makes it, is the path
  // the walk meets: no link is resolved (research.md R8).
  const pointed = new Set<string>();
  for (const concept of bundle.concepts.values()) {
    for (const r of localResources(bundle, concept))
      pointed.add(drive(asHere(r.file)));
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
    bundleOnly:
      root === undefined &&
      scope === bundleRoot &&
      !hasEntry(join(bundleRoot, ".git")),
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
  const inBundle = (abs: string) => within(abs, bundleRoot);

  // The other bundles that hold the bundle: the root and the directories
  // on the way that have an adaptrace.yml.
  const enclosing = new Set<string>();
  const names =
    bundleRoot === scope ? [] : relative(scope, bundleRoot).split(sep);
  for (let k = 0; k < names.length; k++) {
    const dir = join(scope, ...names.slice(0, k));
    if (isFileThere(join(dir, CONFIG_FILE))) enclosing.add(dir);
  }
  const inEnclosing = (abs: string) =>
    [...enclosing].some((e) => abs === e || abs.startsWith(e + sep));
  type Reason = keyof Excluded;
  let bundleWalked = false;
  const walk = (
    abs: string,
    rel: string,
    inherited: readonly ExcludeRule[],
    passOnly: Reason | null,
  ): Failure | null => {
    if (abs === bundleRoot) bundleWalked = true;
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
        // A link to a directory is not entered: no loops, and nothing from
        // outside the scope. A link to a file is a file at the link's path,
        // as resolveLocal leaves links be (research.md R8).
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
        // A directory below one entered only on the way keeps its reason.
        const reason = excludedBy(name, childRel, true, rules) ?? passOnly;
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
        (isBundleText(name) || (name === CONFIG_FILE && abs === bundleRoot))
      ) {
        report.excluded.bundle++;
        continue;
      }
      // Another bundle that holds the bundle (the root or a directory on
      // the way): walked, as the bundle's files are in it, but its own
      // documents and adaptrace.yml are left out (FR-004b).
      if (
        isFile &&
        !inBundle(abs) &&
        (isBundleText(name)
          ? inEnclosing(abs)
          : enclosing.has(abs) && name === CONFIG_FILE)
      ) {
        report.excluded.otherBundles++;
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
  // A bundle the walk did not reach, as it is a link or below one: its
  // files were not read, so the list may be incomplete (research.md R8).
  if (!bundleWalked) {
    report.unreadable.push({
      path: slashed(relative(scope, bundleRoot)) || ".",
      reason: "directory",
    });
  }
  report.files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  report.unreadable.sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  return report;
}

// A Windows drive letter in upper case, as paths may be written either
// way (VS Code writes c: in lower case): a letter, not a link resolved.
function drive(path: string): string {
  return /^[a-z]:/.test(path)
    ? path.charAt(0).toUpperCase() + path.slice(1)
    : path;
}

// The working directory as the shell writes it (PWD, which may go through
// links, as /tmp on macOS), when PWD is that directory; else as the system
// gives it. No link is resolved in the paths compared (research.md R8).
function workingDirectory(): string {
  const cwd = process.cwd();
  const pwd = process.env.PWD;
  if (pwd === undefined || pwd === "" || pwd === cwd) return cwd;
  return isAbsolute(pwd) && realDir(pwd) === realDir(cwd) ? pwd : cwd;
}

// A directory as it is on disk, or as written when it cannot be resolved.
function realDir(dir: string): string {
  try {
    return realpathSync.native(dir);
  } catch {
    return dir;
  }
}

// Whether `path` is `dir` or below it, as written.
function within(path: string, dir: string): boolean {
  return path === dir || path.startsWith(dir.endsWith(sep) ? dir : dir + sep);
}

function isFileThere(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
