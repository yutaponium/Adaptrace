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
  join,
  relative,
  resolve,
  sep,
  win32,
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
  if (tooWide(root) || tooWide(parent) || isHomesDir(parent)) return root;
  return hasEntry(join(parent, ".git")) ? parent : root;
}

// The home directory or the file system root: far more than a workspace.
// Every name the home directory goes by is checked (HOME, USERPROFILE and
// homedir()), and so is where home directories are kept (/home/<name>,
// /Users/<name>, C:\Users\<name>, /root), as HOME may be set elsewhere
// (MSYS2, an MCP client starting the server with another HOME) and Bun's
// homedir() and userInfo() give HOME too.
// A project kept where home directories are (WORKDIR /home/app in a
// container) counts too: refusing it is the price of never listing a home
// whose HOME is set elsewhere; such a project gives --root.
export function tooWide(dir: string): boolean {
  if (dirname(dir) === dir) return true;
  const real = realDir(dir);
  if (isHomePlace(dir) || isHomePlace(real) || isHomesDir(dir)) return true;
  // HOME read now, not when the process started (Bun's homedir caches it).
  const homes = [process.env.HOME, process.env.USERPROFILE, homedir()];
  return homes.some(
    (home) =>
      home !== undefined && home !== "" && realDir(resolve(home)) === real,
  );
}

// Where home directories are kept: /home (and where it is a link to,
// /var/home on Fedora Silverblue, /usr/home on FreeBSD), /Users (macOS),
// a drive's Users (Windows, either separator) and its mount in WSL.
const HOME_PLACES: readonly RegExp[] = [
  /^\/home$/,
  /^\/var\/home$/,
  /^\/usr\/home$/,
  /^\/Users$/,
  /^[A-Za-z]:[\\/]Users$/i,
  /^\/mnt\/[A-Za-z]\/Users$/i,
];

// A directory that holds home directories (/home, /Users, ...): never the
// root, as it holds every user's home.
function isHomesDir(dir: string): boolean {
  return [dir, realDir(dir)].some((d) => HOME_PLACES.some((p) => p.test(d)));
}

// A directory where home directories are kept: a child of one of
// HOME_PLACES, or /root.
export function isHomePlace(dir: string): boolean {
  // A drive path is read as Windows reads it, on any platform.
  const parent = /^[A-Za-z]:[\\/]/.test(dir)
    ? win32.dirname(dir)
    : dirname(dir);
  if (parent === dir) return false;
  return dir === "/root" || HOME_PLACES.some((place) => place.test(parent));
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
  const bundleRoot = drive(resolve(bundle.root));
  const scope = drive(resolve(root ?? defaultRoot(bundleRoot)));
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
      error: `the bundle ${bundleRoot} is not in the root ${scope} as written; give --root a directory that holds the bundle, written as the bundle is (through the same links; a relative root such as --root . is read as a relative bundle is)`,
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
      pointed.add(drive(resolve(r.file)));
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
  // The bundle's path from the root, and the rules that do not match the
  // bundle itself: those are left behind when it is entered (FR-001b).
  const bundleRel = slashed(relative(scope, bundleRoot));
  const notBundle = (rules: readonly ExcludeRule[]) =>
    bundleRel === ""
      ? rules
      : rules.filter((r) => ruleVerdict([r], bundleRel, true) !== "exclude");
  const bundleConfig = notBundle(config.rules);
  const inBundleRel = (rel: string) =>
    bundleRel === "" || rel === bundleRel || rel.startsWith(`${bundleRel}/`);

  const walk = (
    abs: string,
    rel: string,
    inherited: readonly ExcludeRule[],
    passOnly: Reason | null,
    // Below a directory a .gitignore leaves out: git reads no .gitignore
    // there, as it does not enter it (unlike a hidden one or one left out
    // by unrecorded_exclude only).
    gitSkipped = false,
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
    // Only a regular .gitignore is read: git (2.32 on) does not follow a
    // link, and a FIFO would never end.
    if (
      !gitSkipped &&
      entries.some((e) => e.name === ".gitignore") &&
      isRegularFile(join(abs, ".gitignore"))
    ) {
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
      let isLink = entry.isSymbolicLink();
      // The type readdir gives may be unknown on some file systems.
      if (!isDirectory && !isFile && !isLink) {
        try {
          const st = lstatSync(childAbs);
          isDirectory = st.isDirectory();
          isFile = st.isFile();
          isLink = st.isSymbolicLink();
        } catch {
          // Gone since readdir: nothing to list.
        }
      }
      if (isLink) {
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
        // The bundle is entered even when a rule excludes it (FR-001b);
        // a rule that matches the bundle itself would then exclude all in
        // it (*, say), so that rule alone is left behind.
        const failure = walk(childAbs, childRel, notBundle(rules), null);
        if (failure !== null) return failure;
        continue;
      }
      if (isDirectory && onTheWay(childAbs)) {
        // A directory below one entered only on the way keeps its reason.
        const reason = excludedBy(name, childRel, true, rules) ?? passOnly;
        const failure = walk(
          childAbs,
          childRel,
          rules,
          reason,
          gitSkipped || ruleVerdict(rules, childRel, true) === "exclude",
        );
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
    const own = inBundleRel(rel) ? bundleConfig : config.rules;
    if (ruleVerdict(own, rel, isDirectory) === "exclude") return "config";
    return null;
  };

  const failure = walk(scope, "", [], null);
  if (failure !== null) return failure;
  // A bundle the walk did not reach, as it is a link or below one: its
  // files were not read, so the list may be incomplete (research.md R8).
  if (!bundleWalked) {
    report.unreadable.push({
      path: bundleRel || ".",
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

// A regular file, not followed through a link (lstat: the entry type
// readdir gives may be unknown on some file systems).
function isRegularFile(file: string): boolean {
  try {
    return lstatSync(file).isFile();
  } catch {
    return false;
  }
}

function isFileThere(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
