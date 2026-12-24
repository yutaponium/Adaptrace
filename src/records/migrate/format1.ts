// The steps that bring a bundle to format 2 the first time (ADR-082): dates
// and hashes taken from git. The only part of Adaptrace that reads git
// history: once a bundle is migrated, no command does.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { formIssues, reviewedAdvice } from "../../checks/conformance";
import { type Failure, why } from "../../checks/refusal";
import { type Bundle, type Concept, SKIPPED_DIRS } from "../../core/bundle";
import {
  comments,
  DELIMITER,
  editFrontmatter,
  parseDocument,
} from "../../core/frontmatter";
import {
  BASELINE_KEY,
  contentShapeProblem,
  hashable as hashableBy,
  safeBaseline as safeBaselineBy,
} from "../../core/hash";
import {
  firstGitDate,
  git,
  gitDate,
  hasContentDate,
  verifiedRange,
} from "../../core/history";
import { backfillable, latestRecords } from "../../core/record-read";
import {
  DATETIME,
  DEPENDENCY_KEY_NAMES,
  RESERVED_FILENAMES,
} from "../../core/schema";
import {
  bodyText,
  CONTENT_KEYS,
  contentKeysChanged,
  type Stamp,
  timeOf,
  withModified,
} from "../../core/stamps";
import type { StampChange, StampPlan } from "../stamp";
import { hashable, safeBaseline, V1 } from "./format2/hash";
import { withRefreshedSeen } from "./format2/seen";
import type { Skipped } from "./plan";

// The hash step (ADR-064, ADR-085): the hash added to a latest record without
// one, where git shows the content was not changed after it; or on the word of
// --by alone.

// What a version records: each date on its own, so moving any one forward
// counts, even below another (a generated.at newer than before but older
// than a verified.at).
function recorded(text: string): number[] {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return [];
  const fm = parsed.frontmatter;
  const at = timeOf;
  const g = fm.generated as Record<string, unknown> | null | undefined;
  const content = Math.max(
    ...[at(g?.at), at(fm.timestamp)].filter((d) => !Number.isNaN(d)),
    Number.NEGATIVE_INFINITY,
  );
  // A review older than the content is no review of it.
  const latest =
    verifiedRange({ frontmatter: fm } as Concept)?.latest.at.getTime() ??
    Number.NaN;
  const verified = latest >= content ? latest : Number.NaN;
  return [at(g?.at), at(fm.timestamp), verified];
}

// The body of a version: what follows the frontmatter. Compared as text,
// so git's diff settings (context, drivers) do not matter.
function body(text: string): string {
  const parsed = parseDocument(text);
  if (parsed.ok) return parsed.body;
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  return end === -1 ? text : lines.slice(end + 1).join("\n");
}

// What a change from one version to the next does: which parts of the
// content changed (ADR-063: the body, the title, a dependency key,
// sources), and whether a date was recorded (one of them moved forward). A
// new by, a reformatted block or a removed entry is no record. Nor is a
// review request (ADR-066): nobody checked the content. A rewrite by
// supersede counts as a change too: the guess that told it apart was
// removed in v3.0.0 (ADR-070), so such a document is recorded with stamp.
// `path` is the document's bundle path in `after`, and `beforePath` the
// one it had in `before`; null for a version outside the bundle, whose
// relative dependencies cannot be resolved as the bundle does, so only the
// other parts are compared.
function classify(
  before: string,
  after: string,
  path: string | null,
  beforePath: string | null,
): { changed: string[]; record: boolean } {
  const was = recorded(before);
  const now = recorded(after);
  const record = now.some(
    (d, i) =>
      !Number.isNaN(d) &&
      (Number.isNaN(was[i] ?? Number.NaN) || d > (was[i] ?? 0)),
  );
  const changed: string[] = [];
  if (bodyText(body(before)) !== bodyText(body(after))) changed.push("body");
  const a = parseDocument(before);
  const b = parseDocument(after);
  // A frontmatter that cannot be read: validate reports it, and only the
  // body is compared.
  if (a.ok && b.ok) {
    for (const key of CONTENT_KEYS) {
      const dependency = (DEPENDENCY_KEY_NAMES as readonly string[]).includes(
        key,
      );
      // Other keys are not resolved from the path.
      const here = path ?? beforePath ?? "";
      if (dependency && (path === null || beforePath === null)) continue;
      if (
        !contentKeysChanged(
          a.frontmatter,
          b.frontmatter,
          path ?? here,
          [key],
          beforePath ?? here,
        )
      ) {
        continue;
      }
      changed.push(key);
    }
  }
  return { changed, record };
}

// How far back to look for a content change after the last record.
const MAX_COMMITS = 50;

// The documents of HEAD (paths from the repository's root) deleted or
// moved away in the working tree or the index, not committed yet, with
// their blobs. A move shows as one of these and a document at a path HEAD
// does not have, whether git mv, mv or git add made it.
function uncommittedMoves(bundle: Bundle, prefix: string): Map<string, string> {
  const out = new Map<string, string>();
  const deleted = git(bundle.root, [
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=D",
    // Paths as they are, never quoted, each ended by a NUL.
    "-z",
    "HEAD",
    "--",
  ]);
  for (const path of (deleted ?? "").split("\0")) {
    if (!path.startsWith(prefix) || !path.endsWith(".md")) continue;
    // index.md and log.md are no documents of the bundle.
    if (
      (RESERVED_FILENAMES as readonly string[]).includes(posix.basename(path))
    ) {
      continue;
    }
    // Only what the bundle reads as a document: not under .git or
    // node_modules, and with a frontmatter.
    if (path.split("/").some((part) => SKIPPED_DIRS.has(part))) continue;
    // Still in the working tree (git rm --cached): not deleted.
    if (existsSync(join(bundle.root, path.slice(prefix.length)))) continue;
    const text = git(bundle.root, ["show", `HEAD:${path}`]);
    if (text === null) continue;
    const parsed = parseDocument(text);
    if (!parsed.ok || parsed.frontmatter === null) continue;
    const blob = git(bundle.root, ["rev-parse", `HEAD:${path}`])?.trim();
    if (blob) out.set(path, blob);
  }
  return out;
}

// The path in HEAD (from the repository's root) that the document at
// `file` (bundle path) was moved from without a commit: one of `moves`
// with the same content, as git stores it. Null for none: a document much
// like a deleted one, but not the same, is no move.
function movedFrom(
  bundle: Bundle,
  file: string,
  prefix: string,
  moves: Map<string, string>,
): string | null {
  if (moves.size === 0) return null;
  if (git(bundle.root, ["cat-file", "-e", `HEAD:./${file}`]) !== null) {
    return null;
  }
  const blob = git(bundle.root, ["hash-object", "--", file])?.trim();
  for (const [path, b] of moves) {
    if (b === blob && path !== `${prefix}${file}`) return path;
  }
  return null;
}

// What git shows of each document's content since its last record.
export interface GitCheck {
  // Changed after the last record: where (a commit, or "uncommitted
  // changes") and which parts.
  stale: Map<string, { where: string; changed: string[] }>;
  // Git cannot tell: not in HEAD, or no record in the commits read.
  unsure: Set<string>;
  // Why nothing could be checked (a shallow clone, a history git could not
  // read), or null.
  refused: string | null;
}

// For migrate's hash step only (ADR-064): walking back from the working tree
// through the commits that touched each document, newest first, until a
// change that recorded a newer date. Nothing outside git and before the
// first commit. In a shallow clone, where a commit's parent may be missing,
// nothing is checked. `only` is the documents to check.
export function gitCheck(bundle: Bundle, only: readonly Concept[]): GitCheck {
  const result: GitCheck = {
    stale: new Map(),
    unsure: new Set(),
    refused: null,
  };
  const unsure = result.unsure;
  if (only.length === 0) return result;
  if (git(bundle.root, ["rev-parse", "--git-dir"]) === null) return result;
  if (git(bundle.root, ["rev-parse", "--verify", "-q", "HEAD"]) === null) {
    return result;
  }
  const shallow =
    git(bundle.root, ["rev-parse", "--is-shallow-repository"])?.trim() ===
    "true";
  if (shallow) {
    result.refused =
      "a shallow clone, so git cannot show whether the content changed after the record (fetch the whole history with git fetch --unshallow, then run again)";
    return result;
  }
  // Documents git could not read: reported, not taken as fine.
  const failed: string[] = [];
  // The bundle's place in the repository, to turn the paths git gives
  // (from the repository's root) into bundle paths.
  const prefix = git(bundle.root, ["rev-parse", "--show-prefix"])?.trim() ?? "";
  // A bundle path for a path from the repository's root; null outside it.
  const inBundle = (p: string) =>
    p.startsWith(prefix) ? p.slice(prefix.length) : null;
  const moves = uncommittedMoves(bundle, prefix);
  for (const concept of only) {
    const file = concept.path;
    let where: string | null = null;
    let what: string[] = [];
    let settled = false;
    // The working tree against HEAD, when git says it changed (git's
    // filters, such as ident, make the raw file differ from the blob).
    // Where it is in HEAD, from the repository's root: moved since without
    // a commit, the path it had there (an exact move only).
    const headPath =
      movedFrom(bundle, file, prefix, moves) ?? `${prefix}${file}`;
    const head = git(bundle.root, ["show", `HEAD:${headPath}`]);
    const dirty =
      headPath !== `${prefix}${file}` ||
      git(bundle.root, ["diff", "--quiet", "HEAD", "--", file]) === null;
    if (head !== null && dirty) {
      const now = readFileSync(join(bundle.root, file), "utf8");
      const c = classify(head, now, file, inBundle(headPath));
      if (c.record) settled = true;
      else if (c.changed.length > 0) {
        where = "uncommitted changes";
        what = c.changed;
      }
    }
    // Not in HEAD: no history to read (a new document, not committed).
    if (!settled && where === null && head === null) unsure.add(file);
    if (!settled && where === null && head !== null) {
      // Following renames: each commit names the path it had then, and the
      // path before it for a rename.
      const log = git(bundle.root, [
        "log",
        `-${MAX_COMMITS}`,
        "--follow",
        "--first-parent",
        "--name-status",
        // Paths as they are, never quoted: each field ends with a NUL,
        // and each commit starts with \x01.
        "-z",
        "--format=%x01%H %P",
        "--",
        // From the bundle's root, where git runs: pathspecs are literal.
        posix.relative(prefix.replace(/\/$/, ""), headPath),
      ]);
      if (log === null) {
        failed.push(file);
        continue;
      }
      // Whether the walk reached an answer: a record, a change, or the
      // commit that added the document. Not when it ran out of commits.
      let reached = false;
      for (const entry of log.split("\x01").filter((e) => e.trim() !== "")) {
        reached = true;
        // The header, then the status and its paths: one path, or the old
        // and the new for a rename.
        const [header, ...fields] = entry.split("\0");
        const [commit, parent] = (header ?? "").trim().split(/\s+/);
        // No parent: the first commit, which added the file with its record.
        if (!commit || !parent) break;
        // Only the status follows the newline after the header: a path is
        // taken as it is.
        const [first, ...paths] = fields;
        const code = first?.replace(/^\n/, "");
        const status = /^[A-Z]/.test(code ?? "")
          ? [code, ...paths.filter((p) => p !== "")]
          : [];
        // Paths from the repository's root: the old one for a rename.
        const newPath = status.at(-1);
        const oldPath = status[0]?.startsWith("R") ? status[1] : newPath;
        if (!newPath || !oldPath) {
          unsure.add(file);
          break;
        }
        const after = git(bundle.root, ["show", `${commit}:${newPath}`]);
        // Against the first parent. Not there: added here, with its record.
        const before = git(bundle.root, ["show", `${parent}:${oldPath}`]);
        if (before === null) break;
        if (after === null) {
          failed.push(file);
          break;
        }
        // The paths it had in that commit and before it, in the bundle:
        // relative dependencies of each version are resolved from there.
        const c = classify(before, after, inBundle(newPath), inBundle(oldPath));
        if (c.record) break;
        if (c.changed.length > 0) {
          where = `commit ${commit.slice(0, 7)}`;
          what = c.changed;
          break;
        }
        reached = false;
      }
      if (!reached) unsure.add(file);
    }
    if (where !== null) result.stale.set(file, { where, changed: what });
  }
  if (failed.length > 0) {
    result.refused = `git could not read these documents' history, so they were not checked: ${failed.join(", ")}`;
  }
  return result;
}

// The document `concept` with content_sha256, the hash of the content now
// (ADR-086), and modified (not moved back by an --at in the past), or why
// it cannot be written: the edit must read back as intended and keep its
// comments.
export function hashLatest(
  concept: Concept,
  before: string,
  stamp: Stamp,
  method = V1,
  // The entries of dependency_versions move with the content (ADR-092).
  moved: (before: string, after: string) => string | null = withRefreshedSeen,
): StampChange | Skipped {
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      path: concept.path,
      reason: "cannot be read",
      remedy: { kind: "hand", fix: "fix its frontmatter by hand" },
    };
  }
  const fm = parsed.frontmatter;
  const key: "generated" | "verified" = latestRecords(fm).includes(fm.generated)
    ? "generated"
    : "verified";
  if (!hashableBy(before, method)) {
    return {
      path: concept.path,
      reason:
        "its content keys are not in the simple forms (non-json-content), which the hash is defined for",
      remedy: {
        kind: "hand",
        fix: `fix them by hand (${contentShapeProblem(concept.frontmatterLines.slice(1, -1), concept.frontmatter, method)}), then add the hash with adaptrace migrate <document> --by <you>`,
      },
    };
  }
  const hashed = safeBaselineBy(before, concept.path, method);
  const edited = hashed === null ? null : moved(before, hashed);
  if (edited === null) {
    return {
      path: concept.path,
      reason: `${BASELINE_KEY} cannot be written safely (a comment, a quoted key or another form the edit would change)`,
      remedy: {
        kind: "hand",
        fix: "fix that form of the frontmatter by hand (never write a hash), then add it with adaptrace migrate <document> --by <you>",
      },
    };
  }
  const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
  const later =
    typeof m === "string" &&
    DATETIME.test(m) &&
    new Date(m).getTime() > new Date(stamp.at).getTime();
  return {
    path: concept.path,
    before,
    text: later ? edited : withModified(edited, stamp),
    record: key,
  };
}

// The text of a document the dates step just dated, with the hash in the
// generated it wrote, or null. migrate-dates dates only a document
// unchanged since its last commit, and dates it with that commit: its
// content is the one recorded, so no git walk is needed (one would find
// an older commit that changed the body without a record).
export function hashDated(
  root: string,
  text: string,
  path: string,
  commit: string,
  stamp: Stamp,
): string | null {
  // The commit the date was taken from (gitDate): the content at that
  // commit must be the one now.
  const then = git(root, [
    "rev-parse",
    "-q",
    "--verify",
    `${commit}:./${path}`,
  ]);
  const now = git(root, ["rev-parse", "-q", "--verify", `HEAD:./${path}`]);
  if (then === null || now === null || then.trim() !== now.trim()) return null;
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const fm = parsed.frontmatter;
  // A hash written before, of whatever method, is never written over: it
  // may be a later version's, or tell of a change after it. A review
  // request may be a rewrite nobody reviewed: a hash of the content now
  // would take it as recorded (ADR-070).
  if (!backfillable({ frontmatter: fm, body: parsed.body, path }, V1))
    return null;
  const latest = latestRecords(fm);
  // A later verified keeps its own record: left to the git check.
  if (latest.length !== 1 || latest[0] !== fm.generated) return null;
  if (!hashable(text)) return null;
  // Entries of dependency_versions move with the content (ADR-092).
  const hashed = safeBaseline(text, path);
  const edited = hashed === null ? null : withRefreshedSeen(text, hashed);
  if (edited === null || comments(edited) < comments(text)) return null;
  // modified does not go back (an --at in the past).
  const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
  return typeof m === "string" &&
    DATETIME.test(m) &&
    new Date(m).getTime() > new Date(stamp.at).getTime()
    ? edited
    : withModified(edited, stamp);
}

// The hash added, in the first migration of a bundle in git (ADR-085), to
// the latest record of each document that has none yet (ADR-064), where
// git shows its content was not changed after that record: a hash of a
// content changed without a record would hide that change. The caller
// checked that git can read the bundle's history (gitReady). What it
// leaves is listed with its remedy: the person's word, or a review.
export function planBackfill(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
): StampPlan | Failure {
  const skipped: Skipped[] = [];
  // As backfillable picks them; the others are listed by the form check.
  const candidates = [...bundle.concepts.values()].filter((c) =>
    backfillable(c, V1),
  );
  const checked = gitCheck(bundle, candidates);
  if (checked.refused !== null) {
    return {
      ...why("hash-not-checked", null, null),
      error: `${checked.refused}; no hash is added`,
    };
  }
  const changes: StampChange[] = [];
  for (const concept of candidates) {
    if (checked.stale.has(concept.path)) {
      skipped.push({
        path: concept.path,
        reason: `stale-generated: its content changed after its latest record; ${reviewedAdvice}`,
        remedy: { kind: "reviewed" },
      });
      continue;
    }
    // The person's word, or a review: git cannot tell (not committed in
    // the commits read, or no record in them).
    if (checked.unsure.has(concept.path)) {
      skipped.push({
        path: concept.path,
        reason:
          "git cannot tell whether its content changed after its latest record (no record in the commits read)",
        remedy: { kind: "migrate" },
      });
      continue;
    }
    const change = hashLatest(concept, read(concept.path), stamp);
    if ("text" in change) changes.push(change);
    else skipped.push(change);
  }
  return { changes, skipped };
}

// The hash added on the word of --by (migrate <document>... --by, ADR-085):
// the person checked that each content is as its latest record records.
// git is not asked. A document whose records the rules read already, or
// whose issue is not a missing hash, is left with why and its remedy.
export function planVouched(
  bundle: Bundle,
  named: string[],
  read: (path: string) => string,
  stamp: Stamp,
  method = V1,
  moved?: (path: string, before: string, after: string) => string | null,
): StampPlan {
  const skipped: Skipped[] = [];
  const changes: StampChange[] = [];
  for (const path of [...new Set(named)]) {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) continue;
    const [issue] = formIssues(bundle, [path], {
      migrated: true,
      method,
    });
    if (issue === undefined) {
      skipped.push({
        path,
        reason:
          latestRecords(concept.frontmatter).length === 0
            ? "it has no record to add the hash to: a document never recorded follows the rules, and adaptrace stamp records it"
            : `it has ${BASELINE_KEY} already`,
      });
      continue;
    }
    if (issue.remedy.kind !== "migrate") {
      skipped.push({ path, reason: issue.reason, remedy: issue.remedy });
      continue;
    }
    const change = hashLatest(
      concept,
      read(path),
      stamp,
      method,
      moved && ((before, after) => moved(path, before, after)),
    );
    if ("text" in change) changes.push(change);
    else skipped.push(change);
  }
  return { changes, skipped };
}

// The date step (ADR-029, ADR-063): a bundle that relied on git dates gets
// them written into generated once, so it keeps comparing the same way now
// that the git date is no longer read; and every document gets created and
// modified, recommended since ADR-063.
export interface DateChange {
  path: string;
  before: string;
  text: string;
  // The at written into each key, or null when the key is left as it is.
  at: string | null;
  created: string | null;
  modified: string | null;
  // The last commit of a document unchanged since, when `at` is its date:
  // the content is the one that commit holds. Null otherwise.
  commit: string | null;
}

export interface DateMigration {
  // Documents to get generated, created or modified, with the new text.
  changes: DateChange[];
  // Documents without a date that git has no commit for (new files), or
  // with uncommitted changes, whose content is newer than the last commit.
  uncommitted: string[];
  // Documents whose generated is there but has no by or no readable at:
  // fixed by hand, so the person in by is kept, and created and modified
  // copy it.
  unreadable: string[];
  // Documents with only the legacy timestamp: generated is written by hand,
  // since there is no by to copy into created and modified.
  timestampOnly: string[];
  // Why nothing could be taken from git, if so.
  refused: string | null;
  // Every document already has its dates.
  nothingMissing: boolean;
}

function readable(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DATETIME.test(value) &&
    !Number.isNaN(new Date(value).getTime())
  );
}

// The latest of `base` (the content's date) and the verified and
// review_requested entries with a non-empty by and a readable at.
function lastChange(
  fm: Record<string, unknown>,
  base: { by: string; at: string },
): { by: string; at: string } {
  let last = { ...base };
  // Reviews, and rewrites by Adaptrace waiting for one (ADR-065): both
  // changed the document after its content.
  const v = fm.verified;
  const r = fm.review_requested;
  for (const entry of [
    ...(Array.isArray(v) ? v : [v]),
    // A single request written by hand as a mapping is one entry.
    ...(Array.isArray(r) ? r : [r]),
  ]) {
    if (entry === null || typeof entry !== "object") continue;
    const { by, at } = entry as Record<string, unknown>;
    if (typeof by !== "string" || by.trim() === "" || !readable(at)) continue;
    if (new Date(at).getTime() > new Date(last.at).getTime()) {
      last = { by, at };
    }
  }
  return last;
}

export function migrateDates(bundle: Bundle): DateMigration {
  // missing-generated, and the recommended created and modified. A key
  // written as null or with another value is left to validate.
  // Outside git, no document has a commit: a content date cannot be
  // taken, so only created and modified are written, from the records
  // (migrate --no-git, ADR-085); the others are left to a person.
  const inGit = git(bundle.root, ["rev-parse", "--git-dir"]) !== null;
  const missing = [...bundle.concepts.values()]
    .filter((c) => inGit || hasContentDate(c))
    .filter(
      (c) =>
        !hasContentDate(c) ||
        c.frontmatter.created === undefined ||
        c.frontmatter.modified === undefined,
    );
  const result: DateMigration = {
    changes: [],
    uncommitted: [],
    unreadable: [],
    timestampOnly: [],
    refused: null,
    nothingMissing: missing.length === 0,
  };
  if (missing.length === 0) return result;
  // A shallow clone dates every file by the one commit it has.
  if (
    inGit &&
    git(bundle.root, ["rev-parse", "--is-shallow-repository"])?.trim() ===
      "true"
  ) {
    result.refused =
      "a shallow clone, whose commit dates are not each file's own: run it in a full clone";
    return result;
  }
  for (const concept of missing) {
    const fm = concept.frontmatter;
    const g = fm.generated as Record<string, unknown> | null | undefined;
    // The generated to write, if any, and the one created and modified
    // copy: { by, at } as written, or as this run writes it.
    let generated: Record<string, unknown> | null = null;
    let base: { by: string; at: string };
    let commit: string | null = null;
    // A path that is not in HEAD (deleted, then written again without a
    // commit) has no commit of its content: it is dated as one never
    // committed, and no add of the path before is its own.
    let headChecked: boolean | undefined;
    const inHead = () => {
      headChecked ??=
        inGit &&
        git(bundle.root, ["cat-file", "-e", `HEAD:./${concept.path}`]) !== null;
      return headChecked;
    };
    if (!hasContentDate(concept)) {
      // A generated with by and no at gets an at, keeping its other fields;
      // any other generated (no by, an at that cannot be read) is fixed by
      // hand.
      let fields: Record<string, unknown> = { by: "process:git" };
      if (g !== undefined) {
        if (
          g === null ||
          typeof g !== "object" ||
          typeof g.by !== "string" ||
          g.by.trim() === "" ||
          g.at !== undefined
        ) {
          result.unreadable.push(concept.path);
          continue;
        }
        fields = { ...g };
      }
      // The date the last update was taken from until now: the last
      // commit, or, for a document never committed, its first review
      // (ADR-021). A document changed since its last commit has no date to
      // take.
      const date = inHead() ? gitDate(bundle.root, concept.path) : undefined;
      const dirty =
        date !== undefined &&
        git(bundle.root, ["diff", "--quiet", "HEAD", "--", concept.path]) ===
          null;
      const at = dirty
        ? undefined
        : (date?.raw ?? verifiedRange(concept)?.earliest.raw);
      if (at === undefined) {
        result.uncommitted.push(concept.path);
        continue;
      }
      generated = { ...fields, at };
      base = { by: String(fields.by), at };
      commit = date?.commit ?? null;
    } else if (
      g !== null &&
      typeof g === "object" &&
      !Array.isArray(g) &&
      typeof g.by === "string" &&
      g.by.trim() !== "" &&
      readable(g.at)
    ) {
      base = { by: g.by, at: g.at };
    } else if (g === undefined) {
      // Only the legacy timestamp: no by to copy.
      result.timestampOnly.push(concept.path);
      continue;
    } else {
      result.unreadable.push(concept.path);
      continue;
    }
    // modified: the last change written in the document: generated, or a
    // later review in verified (ADR-063, ADR-068).
    // A modified written before is kept, unless the generated this run
    // writes is later: modified is never older than the content.
    const last = lastChange(fm, base);
    const m = fm.modified as Record<string, unknown> | null | undefined;
    const older =
      generated !== null &&
      m !== null &&
      typeof m === "object" &&
      !Array.isArray(m) &&
      readable(m.at) &&
      new Date(m.at).getTime() < new Date(last.at).getTime();
    const modified = fm.modified === undefined || older ? last : null;
    // created: the first commit, but never after the content's date (a
    // document written before it was committed); one never committed is
    // created when its content was.
    let created: { by: string; at: string } | null = null;
    if (fm.created === undefined) {
      const first = inHead()
        ? firstGitDate(bundle.root, concept.path)
        : undefined;
      created =
        first !== undefined && first.at.getTime() < new Date(base.at).getTime()
          ? { by: "process:git", at: first.raw }
          : { ...base };
    }
    const set: Record<string, unknown> = {};
    if (created !== null) set.created = created;
    if (modified !== null) set.modified = modified;
    if (generated !== null) set.generated = generated;
    const before = readFileSync(join(bundle.root, concept.path), "utf8");
    // created and modified above generated, as new documents have them.
    const text = editFrontmatter(before, set, [], undefined, "generated");
    result.changes.push({
      path: concept.path,
      before,
      text,
      at: generated === null ? null : String(generated.at),
      created: created?.at ?? null,
      modified: modified?.at ?? null,
      commit,
    });
  }
  return result;
}
