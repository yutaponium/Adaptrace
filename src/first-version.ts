// When a write gives a document its first version, the documents that
// depend on it and have no entry for it take that version (ADR-102): they
// did not compare with it before, so they are taken as written against it,
// as a first record takes its own dependencies at their version now
// (ADR-097). Without this, stale would tell a different result by the order
// the documents were recorded in.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Bundle, withFiles } from "./bundle";
import { recordsCheck } from "./conformance";
import type { Frontmatter } from "./frontmatter";
import { updatedOf } from "./history";
import {
  entryOf,
  ownOf,
  propagatingTargets,
  SEEN_KEY,
  type SeenEntry,
  seenKey,
  seenOf,
  unreviewed,
  versionOf,
  writeSeen,
} from "./seen";
import { recordTime, type Stamp, withModified } from "./stamps";

export interface DependentWrite {
  path: string;
  before: string;
  text: string;
  // The document whose first version it takes.
  dependency: string;
}

// The writes for the dependents of the documents in `written` that get
// their first version: in `before` a document has none, in `after` it has
// one. A dependent written in the same write is included when the write
// leaves it with no entry for it (an edit keeps the entries it had);
// `read` gives its text as written then, and the caller takes the result in
// its place. One whose entry cannot be written safely is an error, with
// the documents whose first version it could not take.
export function firstVersionDependents(
  before: Bundle,
  after: Bundle,
  written: string[],
  stamp: Stamp,
  read: (path: string) => string,
): DependentWrite[] | { error: string; path: string; of: string[] } {
  const firsts = written.filter(
    (p) =>
      versionOf(before.concepts.get(p)?.frontmatter) === null &&
      versionOf(after.concepts.get(p)?.frontmatter) !== null,
  );
  if (firsts.length === 0) return [];
  // The entries to add, per dependent.
  const adds = new Map<string, { fm: Frontmatter; keys: string[] }>();
  for (const concept of after.concepts.values()) {
    const fm = concept.frontmatter;
    if (fm.status === "deprecated") continue;
    // Only a document with a version of its own compares: one with no
    // record takes its dependencies when it is first recorded.
    if (versionOf(fm) === null) continue;
    const targets = propagatingTargets(after, fm, concept.path);
    // Only a dependency it had before the write: one the write adds (a
    // review request of link, supersede or sync) was not written against.
    const was = before.concepts.get(concept.path)?.frontmatter;
    const had =
      was === undefined ? [] : propagatingTargets(before, was, concept.path);
    const seen = seenOf(fm);
    // Not one it has a review request about, nor a deprecated one: a
    // review leaves those as they are too (ADR-094).
    const skipped = unreviewed(after, fm, concept.path, targets);
    // Only one with no date before this write: its first record then
    // dates its content, which it was written against. One with a date
    // (a generated without content_sha256, for example) is recorded here as
    // changed at a time not known, perhaps after this dependent was
    // written: stale keeps telling it, as before.
    const dated = (p: string) => {
      const prior = before.concepts.get(p)?.frontmatter;
      return prior !== undefined && updatedOf({ frontmatter: prior }) !== null;
    };
    // An entry there, read or not, stays (one not read is the person's).
    const raw = fm[SEEN_KEY];
    const has = (p: string) =>
      seen.has(seenKey(p)) ||
      (raw !== null &&
        typeof raw === "object" &&
        Object.hasOwn(raw as object, seenKey(p)));
    const keys = firsts.filter(
      (p) =>
        targets.includes(p) &&
        had.includes(p) &&
        !has(p) &&
        !skipped.has(p) &&
        !dated(p),
    );
    if (keys.length === 0) continue;
    // One not written here that does not follow the rules of the data
    // format is left as it is, as every command leaves it (ADR-082): stale
    // tells it until it is fixed and reviewed.
    if (!written.includes(concept.path)) {
      if (recordsCheck(before, [concept.path]) !== null) continue;
    }
    adds.set(concept.path, { fm, keys });
  }
  const out: DependentWrite[] = [];
  for (const [path, { fm, keys }] of adds) {
    // From the mapping as written, so an entry this version does not read
    // stays as it is.
    const raw = fm[SEEN_KEY];
    const written =
      raw === undefined
        ? {}
        : raw !== null && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as Record<string, SeenEntry>)
          : null;
    const next: Record<string, SeenEntry> | null =
      written === null ? null : { ...written };
    if (next === null) {
      return {
        path,
        of: keys,
        error: `${path}: its dependency_versions is not a mapping, so it cannot take the first version of ${keys.join(", ")}; edit it by hand`,
      };
    }
    for (const p of keys) {
      const version = versionOf(after.concepts.get(p)?.frontmatter);
      if (version !== null) next[seenKey(p)] = entryOf(version, ownOf(fm));
    }
    const text = read(path);
    const seen = writeSeen(text, next, fm[SEEN_KEY]);
    if (seen === null) {
      return {
        path,
        of: keys,
        error: `${path}: its dependency_versions cannot be written safely to take the first version of ${keys.join(", ")}; edit it by hand`,
      };
    }
    // modified moves with it (ADR-063), unless it is later already.
    const m = recordTime(fm.modified);
    const moved =
      !Number.isNaN(m) && m > new Date(stamp.at).getTime()
        ? seen
        : withModified(seen, stamp);
    out.push({
      path,
      before: text,
      text: moved,
      dependency: keys.join(", "),
    });
  }
  return out;
}

// For a command that writes one file only (set, propose_update, an assess
// proposal): the dependents a first version of `path` written as `text`
// would leave with no entry, or null when there are none. It refuses then,
// and the first version is recorded with stamp, which gives it to them.
export function firstVersionRefusal(
  bundle: Bundle,
  path: string,
  text: string,
  stamp: Stamp,
): string | null {
  const dependents = firstVersionDependents(
    bundle,
    withFiles(bundle, [{ path, text }]),
    [path],
    stamp,
    (p) => (p === path ? text : readFileSync(join(bundle.root, p), "utf8")),
  );
  const names =
    "error" in dependents
      ? [dependents.path]
      : dependents.filter((d) => d.path !== path).map((d) => d.path);
  if (names.length === 0) return null;
  return `${path}: this would give it its first version, and ${names.join(", ")} depend on it with no entry for it; record it first with adaptrace stamp (propose_stamp), which gives them that version (ADR-102)`;
}
