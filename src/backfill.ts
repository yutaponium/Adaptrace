// The hash step of migrate (ADR-064, ADR-079, ADR-082): the hash added
// to a latest record
// without one, where git shows the content was not changed after it, or
// on the word of --by for a document git cannot follow. The only part of
// Adaptrace that reads git history to tell a change: validate does not.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { type Bundle, type Concept, SKIPPED_DIRS } from "./bundle";
import { type Remedy, reviewedAdvice } from "./conformance";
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
    "HEAD",
    "--",
  ]);
  for (const path of (deleted ?? "").split("\n")) {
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
        "--format=%x00%H %P",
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
      for (const entry of log.split("\0").filter((e) => e.trim() !== "")) {
        reached = true;
        const [header, ...rest] = entry.split("\n");
        const [commit, parent] = (header ?? "").trim().split(/\s+/);
        // No parent: the first commit, which added the file with its record.
        if (!commit || !parent) break;
        const status = rest.find((l) => /^[A-Z]/.test(l))?.split("\t") ?? [];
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

// The times of the latest records of `fm`.
function recordTimes(fm: Record<string, unknown>): string[] {
  return latestRecords(fm).flatMap((e) => {
    const at =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : undefined;
    return typeof at === "string" ? [at] : [];
  });
}

// Whether a commit of the history (any branch) under `root` added or
// removed text matching `pattern`, or null when git cannot search.
function historyHas(root: string, pattern: string[]): boolean | null {
  // The repository's root, as a path from `root`: git() reads pathspecs
  // literally, so ":/" is no magic there.
  const cdup = git(root, ["rev-parse", "--show-cdup"]);
  if (cdup === null) return null;
  const top = cdup.trim() === "" ? "." : cdup.trim();
  const found = git(root, [
    "log",
    "--all",
    // The root commit too, whatever log.showRoot says, and merges.
    "--root",
    "-m",
    // Commits only the reflog holds (a reset), and the raw text, not
    // what a textconv driver shows.
    "--reflog",
    "--no-textconv",
    "--format=%H",
    "-n",
    "1",
    ...pattern,
    "--",
    top,
  ]);
  return found === null ? null : found.trim() !== "";
}

// One search for all the times: in the usual adoption none is found, and
// then each needs no search of its own.
function seedSeen(
  root: string,
  times: string[],
  cache: Map<string, boolean | null>,
): void {
  const fresh = [...new Set(times)].filter((t) => !cache.has(t));
  if (fresh.length === 0) return;
  const alternation = fresh
    .map((t) => t.replace(/[.+*?()|^$\\[\]{}]/g, "\\$&"))
    .join("|");
  if (historyHas(root, ["--pickaxe-regex", `-S(${alternation})`]) === false) {
    for (const t of fresh) cache.set(t, false);
  }
}

// The time of a latest record of `fm` that a commit of the history added
// or removed, false for none, or null when git cannot search. A record
// written by an adoption is new to it.
function recordSeen(
  root: string,
  fm: Record<string, unknown>,
  cache: Map<string, boolean | null>,
): string | false | null {
  for (const at of recordTimes(fm)) {
    let seen = cache.get(at);
    if (seen === undefined) {
      seen = historyHas(root, [`-S${at}`]);
      cache.set(at, seen);
    }
    if (seen === null) return null;
    if (seen) return at;
  }
  return false;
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

// The hash added to the latest record of each document that has none yet
// (ADR-064), when git shows its content was not changed after that record:
// a hash of a content changed without a record would hide that change.
// modified moves too (ADR-063). Refused outside git, before the first
// commit, and where git cannot read the history (a shallow clone).
// `named`: the documents the person named (migrate <document>... --by).
// Git checks them where it can; where it cannot (not committed, outside git,
// no record in the commits read), the word of --by that the content is as
// recorded is taken, as an adopted document written by hand needs (it keeps
// the times of its source). The trust is that of stamp: git only keeps out
// the changes it shows. A shallow clone, where git checks nothing, and a
// repository git cannot read are refused.
export function planBackfill(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
  named?: string[],
): StampPlan | { error: string } {
  const inGit =
    git(bundle.root, ["rev-parse", "--verify", "-q", "HEAD"]) !== null;
  // Outside git only when no repository is there: git failing in one (not
  // installed, dubious ownership) is no ground to skip its checks, nor is
  // a HEAD without a commit in a repository with commits (an orphan
  // branch), whose history git could still show.
  if (
    !inGit &&
    (insideRepository(bundle.root) ||
      git(bundle.root, ["rev-parse", "--git-dir"]) !== null)
  ) {
    if (git(bundle.root, ["rev-parse", "--git-dir"]) === null) {
      return {
        error:
          "git cannot read the repository the bundle is in, so whether a content changed after its record cannot be checked; no hash is added",
      };
    }
    const any = git(bundle.root, ["rev-list", "-n", "1", "--all"]);
    if (any === null) {
      return {
        error:
          "git cannot read the repository the bundle is in, so whether a content changed after its record cannot be checked; no hash is added",
      };
    }
    if (any.trim() !== "") {
      return {
        error:
          "HEAD has no commit, but the repository has commits (an orphan branch?), so the history cannot be checked; check out a branch with commits; no hash is added",
      };
    }
  }
  if (!inGit && named === undefined) {
    return {
      error:
        "not in a git repository with a commit, so whether a content changed after its record cannot be checked; name the documents you have checked (adaptrace migrate <document>... --by <you>), or review each and record it with adaptrace migrate <document> --reviewed --by <you>",
    };
  }
  const skipped: Skipped[] = [];
  const seenCache = new Map<string, boolean | null>();
  let seeded = false;
  const pick =
    named === undefined
      ? [...bundle.concepts.values()]
      : [...new Set(named)].flatMap((p) => {
          const c = bundle.concepts.get(p);
          return c === undefined ? [] : [c];
        });
  const candidates = pick.filter((c) => {
    const latest = latestRecords(c.frontmatter);
    if (latest.length === 0) {
      if (named !== undefined) {
        // A record whose at cannot be read is no record of a time; none
        // at all is a new document, which follows the rules.
        const unread =
          c.frontmatter.generated !== undefined ||
          c.frontmatter.verified !== undefined;
        skipped.push(
          unread
            ? {
                path: c.path,
                reason:
                  "it has no record with a time to add the hash to: review it, then record the review with adaptrace migrate <document> --reviewed --by <you>, which makes its records anew",
                remedy: { kind: "reviewed" },
              }
            : {
                path: c.path,
                reason:
                  "it has no record to add the hash to: a document never recorded follows the rules, and adaptrace stamp records it once the bundle is migrated",
              },
        );
      }
      return false;
    }
    // A record without by or a readable at is fixed by hand first: a hash
    // in it would take a record nobody can read as one.
    if (latest.some((e) => typeof e === "object" && !wellFormedRecord(e))) {
      skipped.push({
        path: c.path,
        reason:
          "its latest record has no by or no readable at: review it, then record the review with adaptrace migrate <document> --reviewed --by <you>, which makes its records anew",
        remedy: { kind: "reviewed" },
      });
      return false;
    }
    if (latest.some((e) => recordHash(e).kind !== "none")) {
      if (named !== undefined) {
        skipped.push({
          path: c.path,
          reason: "its latest record has a hash already",
        });
      }
      return false;
    }
    if (latest.some((e) => typeof e !== "object")) {
      skipped.push({
        path: c.path,
        reason:
          "its latest record is the legacy timestamp: review it, then record the review with adaptrace migrate <document> --reviewed --by <you>, which makes its records anew",
        remedy: { kind: "reviewed" },
      });
      return false;
    }
    return true;
  });
  const checked: GitCheck = inGit
    ? gitCheck(bundle, candidates)
    : { stale: new Map(), unsure: new Set(), refused: null };
  // In a shallow clone git checks nothing, not even the working tree: the
  // person's word would also go over a change git could show.
  if (checked.refused !== null) {
    return { error: `${checked.refused}; no hash is added` };
  }
  const { stale, unsure } = checked;
  const changes: StampChange[] = [];
  for (const concept of candidates) {
    // A rewrite by supersede from before hashes, not reviewed yet: a hash
    // in its latest record would take the rewrite as recorded, and the
    // request could then be removed without a review (ADR-070).
    // A request that is not a list (written by hand) is not read by the
    // hash check either: the same.
    if (unhashedRequest(concept.frontmatter)) {
      skipped.push({
        path: concept.path,
        reason: `it has a review request without a hash: ${reviewedAdvice}`,
        remedy: { kind: "reviewed" },
      });
      continue;
    }
    if (stale.has(concept.path)) {
      skipped.push({
        path: concept.path,
        reason:
          "stale-generated: its content changed after its latest record; review it, then record the review with adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)",
        remedy: { kind: "reviewed" },
      });
      continue;
    }
    // Named by the person: their word where git cannot tell, only for a
    // record new to git, as an adoption writes it: when the time of its
    // latest record shows in any commit of the bundle's history, it is a
    // recorded document moved, copied or changed, whatever its name, and
    // git could not follow it (ADR-079).
    const vouched = named !== undefined && (!inGit || unsure.has(concept.path));
    if (vouched && inGit) {
      const inHead =
        git(bundle.root, ["cat-file", "-e", `HEAD:./${concept.path}`]) !== null;
      if (!seeded) {
        seeded = true;
        seedSeen(
          bundle.root,
          pick.flatMap((c) => recordTimes(c.frontmatter)),
          seenCache,
        );
      }
      const seen = recordSeen(bundle.root, concept.frontmatter, seenCache);
      if (seen !== false) {
        skipped.push({
          path: concept.path,
          reason:
            seen === null
              ? "git cannot search its history for the record, so whether this is a recorded document moved or changed cannot be told; review it, then record the review with adaptrace migrate <document> --reviewed --by <you>"
              : inHead
                ? "git cannot tell whether its content changed after its latest record (no record in the commits read); review it, then record the review with adaptrace migrate <document> --reviewed --by <you>"
                : `its record's time (${seen}) is in the git history, so it may be a recorded document moved, copied or changed, which git cannot follow; if you wrote it now with the time of its source (adopted from the same commit as another document), review it and record the review with adaptrace migrate <document> --reviewed --by <you>, which keeps generated (if it asks for --ack, review the newer dependencies first; do not give --ack without a review)`,
          remedy: { kind: "reviewed" },
        });
        continue;
      }
    }
    if (unsure.has(concept.path) && !vouched) {
      skipped.push({
        path: concept.path,
        reason:
          "git cannot tell whether its content changed after its latest record (not committed yet, or no record in the commits read); review it, then record the review with adaptrace migrate <document> --reviewed --by <you>, or, for a document you just wrote with the time of its source, add the hash with adaptrace migrate <document>... --by <you>",
        remedy: { kind: "reviewed" },
      });
      continue;
    }
    const before = read(concept.path);
    const parsed = parseDocument(before);
    if (!parsed.ok || parsed.frontmatter === null) {
      skipped.push({
        path: concept.path,
        reason: "cannot be read",
        remedy: { kind: "hand", fix: "fix its frontmatter by hand" },
      });
      continue;
    }
    const fm = parsed.frontmatter;
    const latest = latestRecords(fm);
    const hashed = (e: unknown) =>
      textHashedStamp(e as Record<string, unknown>, before, concept.path);
    // Every latest record: generated and verified at the same instant
    // both get it, or an unhashed one would leave the document unchecked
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
    // Only when it reads back as intended, and keeps its comments:
    // nothing else lost.
    if (edited === null || comments(edited) < comments(before)) {
      skipped.push({
        path: concept.path,
        reason: `its ${key} cannot be edited safely (a comment, a quoted key or another form the edit would change)`,
        remedy: {
          kind: "hand",
          fix: `write ${key}: { by, at } by hand on one line, with an unquoted key and no comment (never write a sha256), then run adaptrace migrate again`,
        },
      });
      continue;
    }
    // modified does not go back (an --at in the past).
    const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
    const later =
      typeof m === "string" &&
      DATETIME.test(m) &&
      new Date(m).getTime() > new Date(stamp.at).getTime();
    changes.push({
      path: concept.path,
      before,
      text: later ? edited : withModified(edited, stamp),
      record: key,
    });
  }
  return { changes, skipped };
}
