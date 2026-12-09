// The hash step of migrate (ADR-064, ADR-082, ADR-085): in the first
// migration of a bundle in git, the hash added to a latest record without
// one where git shows the content was not changed after it; after that,
// on the word of --by alone. The only part of Adaptrace that reads git
// history to tell a change: validate does not.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { type Bundle, type Concept, SKIPPED_DIRS } from "./bundle";
import { formIssues, type Remedy, reviewedAdvice } from "./conformance";
import { latestRecords, unhashedRequest, wellFormedRecord } from "./drift";
import { comments, DELIMITER, parseDocument, safeEdit } from "./frontmatter";
import { recordHash, textHashedStamp } from "./hash";
import { git, verifiedRange } from "./history";
import { DATETIME, DEPENDENCY_KEY_NAMES, RESERVED_FILENAMES } from "./schema";
import type { StampChange, StampPlan } from "./stamp";
import {
  bodyText,
  CONTENT_KEYS,
  contentKeysChanged,
  type Stamp,
  timeOf,
  withModified,
} from "./stamps";

// A document the hash step left, with why, and what brings it to the rules
// (ADR-084): migrate tells it in place of the entry check's remedy.
export interface Skipped {
  path: string;
  reason: string;
  remedy?: Remedy;
}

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

// Whether a .git (a directory, or a file for a worktree) is at `dir` or
// above it.
export function insideRepository(dir: string): boolean {
  let current = resolve(dir);
  for (;;) {
    if (existsSync(join(current, ".git"))) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

// The latest records of `concept` with the hash of the content now, and
// modified (not moved back by an --at in the past), or why it cannot be
// written: the edit must read back as intended and keep its comments.
export function hashLatest(
  concept: Concept,
  before: string,
  stamp: Stamp,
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
  const latest = latestRecords(fm);
  const hashed = (e: unknown) =>
    textHashedStamp(e as Record<string, unknown>, before, concept.path);
  // Every latest record: generated and verified at the same instant both
  // get it, or an unhashed one would leave the document unchecked
  // (missing-content-hash).
  const set: Record<string, unknown> = {};
  if (latest.includes(fm.generated)) set.generated = hashed(fm.generated);
  if (
    Array.isArray(fm.verified)
      ? fm.verified.some((e) => latest.includes(e))
      : latest.includes(fm.verified)
  ) {
    set.verified = Array.isArray(fm.verified)
      ? fm.verified.map((e) => (latest.includes(e) ? hashed(e) : e))
      : hashed(fm.verified);
  }
  const key: "generated" | "verified" =
    "generated" in set ? "generated" : "verified";
  const edited = safeEdit(before, set);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      path: concept.path,
      reason: `its ${key} cannot be edited safely (a comment, a quoted key or another form the edit would change)`,
      remedy: {
        kind: "hand",
        fix: `write ${key}: { by, at } by hand on one line, with an unquoted key and no comment (never write a sha256), then add the hash with adaptrace migrate <document> --by <you>`,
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
): StampPlan | { error: string } {
  const skipped: Skipped[] = [];
  // As backfillable picks them; the others are listed by the form check.
  const candidates = [...bundle.concepts.values()].filter((c) => {
    const latest = latestRecords(c.frontmatter);
    return (
      latest.length > 0 &&
      latest.every((e) => wellFormedRecord(e) && recordHash(e).kind === "none")
    );
  });
  const checked = gitCheck(bundle, candidates);
  if (checked.refused !== null) {
    return { error: `${checked.refused}; no hash is added` };
  }
  const changes: StampChange[] = [];
  for (const concept of candidates) {
    // A rewrite by supersede from before hashes, not reviewed yet: a hash
    // in its latest record would take the rewrite as recorded, and the
    // request could then be removed without a review (ADR-070).
    if (unhashedRequest(concept.frontmatter)) {
      skipped.push({
        path: concept.path,
        reason: `it has a review request without a hash: ${reviewedAdvice}`,
        remedy: { kind: "reviewed" },
      });
      continue;
    }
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
): StampPlan {
  const skipped: Skipped[] = [];
  const changes: StampChange[] = [];
  for (const path of [...new Set(named)]) {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) continue;
    const [issue] = formIssues(bundle, [path]);
    if (issue === undefined) {
      skipped.push({
        path,
        reason:
          latestRecords(concept.frontmatter).length === 0
            ? "it has no record to add the hash to: a document never recorded follows the rules, and adaptrace stamp records it"
            : "its latest record has a hash already",
      });
      continue;
    }
    if (issue.remedy.kind !== "migrate") {
      skipped.push({ path, reason: issue.reason, remedy: issue.remedy });
      continue;
    }
    const change = hashLatest(concept, read(path), stamp);
    if ("text" in change) changes.push(change);
    else skipped.push(change);
  }
  return { changes, skipped };
}
