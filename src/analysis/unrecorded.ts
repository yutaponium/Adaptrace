// The files that no document names (specs/002-unrecorded-files): files in
// the scope that no resource or sources[].resource of the bundle points at,
// so that a file added without a document to stand in for it is noticed.
// A file is pointed at by the rules stale uses (resolveLocal, ER-007), so
// a file stale tells about is never listed here. Read only; no dates and
// no git (research.md R2-R4).
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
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
  return dirname(dir) === dir || realDir(dir) === realDir(home);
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
  const givenBundle = resolve(bundle.root);
  const scope = resolve(root ?? defaultRoot(givenBundle));
  // A default root that is the home directory or the file system root (a
  // bundle there): what to list is not known, so a person gives --root.
  if (root === undefined && tooWide(scope)) {
    return {
      ...why("root-too-wide", null, "adaptrace unrecorded --root <dir>"),
      error: `the bundle is ${scope}, the home directory or the file system root, so its files are not listed by default; give --root with the directory whose files to list`,
    };
  }
  // The bundle as the walk meets it: when the root names the bundle, or a
  // directory above it, through another path (a link, /tmp and
  // /private/tmp on macOS), the bundle's path below that root.
  const realBundle = realDir(givenBundle);
  const bundleRoot = ((): string => {
    if (givenBundle === scope || givenBundle.startsWith(scope + sep))
      return givenBundle;
    const realScope = realDir(scope);
    if (realBundle === realScope) return scope;
    if (realBundle.startsWith(realScope + sep))
      return join(scope, relative(realScope, realBundle));
    return givenBundle;
  })();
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
  // A file is named when the path written opens it (SC-003: what stale
  // reads). Paths are compared with their directories resolved on disk
  // (a link to a directory, /tmp and /private/tmp on macOS) and the name
  // kept as written, so that a link to a file stays a file of its own, as
  // resolveLocal leaves it. A name that differs only in case or Unicode
  // normalization opens the same file on macOS and Windows: it counts
  // when it is the same file on disk. A hard link elsewhere does not.
  const realDirs = new Map<string, string>();
  const cachedReal = (dir: string) => {
    let real = realDirs.get(dir);
    if (real === undefined) {
      real = realDir(dir);
      realDirs.set(dir, real);
    }
    return real;
  };
  const canonical = (file: string) =>
    join(cachedReal(dirname(file)), basename(file));
  const named = new Set<string>();
  const namedIds = new Map<string, Set<string>>();
  for (const file of pointed) {
    const path = canonical(file);
    named.add(path);
    const id = fileId(path);
    if (id === null) continue;
    const folds = namedIds.get(id) ?? new Set<string>();
    folds.add(fold(path));
    namedIds.set(id, folds);
  }
  const isPointed = (file: string) => {
    if (pointed.has(file)) return true;
    const path = canonical(file);
    if (named.has(path)) return true;
    if (namedIds.size === 0) return false;
    const id = fileId(path);
    return id !== null && (namedIds.get(id)?.has(fold(path)) ?? false);
  };
  const report: UnrecordedReport = {
    root: scope,
    bundle: givenBundle,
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
      scope === givenBundle &&
      !hasEntry(join(givenBundle, ".git")),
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
  // In the bundle, also when the root reaches into it through a link.
  const inBundle = (abs: string) => {
    if (abs === bundleRoot || abs.startsWith(bundleRoot + sep)) return true;
    const real = cachedReal(abs);
    return real === realBundle || real.startsWith(realBundle + sep);
  };

  // The other bundles that hold the bundle: the root and the directories
  // on the way that have an adaptrace.yml, the bundle itself not included
  // (compared on disk, as the same directory may be named two ways).
  const enclosing = new Set<string>();
  const holds = bundleRoot === scope || bundleRoot.startsWith(scope + sep);
  const holders = holds ? [scope] : [];
  if (holds && bundleRoot !== scope) {
    const names = relative(scope, bundleRoot).split(sep);
    for (let k = 1; k < names.length; k++)
      holders.push(join(scope, ...names.slice(0, k)));
  }
  for (const dir of holders) {
    if (
      dir !== bundleRoot &&
      realDir(dir) !== realBundle &&
      isFileThere(join(dir, CONFIG_FILE))
    )
      enclosing.add(dir);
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
        // outside the scope (a bundle reached through one is walked on its
        // own, below). A link to a file is a file at the link's path, as
        // resolveLocal leaves links be.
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
        (isBundleText(name) ||
          (name === CONFIG_FILE &&
            (abs === bundleRoot || cachedReal(abs) === realBundle)))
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
      } else if (!isPointed(childAbs)) {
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

  // A root that is another bundle not holding the bundle is left out whole
  // (FR-004b): only passed through, its entries counted.
  const failure = walk(
    scope,
    "",
    [],
    !holds && isFileThere(join(scope, CONFIG_FILE)) ? "otherBundles" : null,
  );
  if (failure !== null) return failure;
  // A bundle in the scope that the walk did not reach, as it is a link or
  // below one: its own files are listed all the same, at the path through
  // the link. The .gitignore files on the way are not read.
  if (!bundleWalked && bundleRoot.startsWith(scope + sep)) {
    const rest = walk(
      bundleRoot,
      slashed(relative(scope, bundleRoot)),
      [],
      null,
    );
    if (rest !== null) return rest;
  }
  report.files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  report.unreadable.sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  return report;
}

// A directory as it is on disk, or as written when it cannot be resolved.
function realDir(dir: string): string {
  try {
    return realpathSync.native(dir);
  } catch {
    return dir;
  }
}

// A path as a file system that ignores case and Unicode normalization
// reads it (macOS, Windows).
function fold(path: string): string {
  return path.normalize("NFC").toLowerCase();
}

// A file's identity on disk (device and inode), or null when it cannot be
// told (a missing file, or a file system without inode numbers). A link
// is itself, not its target.
function fileId(file: string): string | null {
  try {
    const st = lstatSync(file, { bigint: true });
    return st.ino === 0n ? null : `${st.dev}:${st.ino}`;
  } catch {
    return null;
  }
}

function isFileThere(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
