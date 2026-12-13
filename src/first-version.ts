// When a write gives a document its first version, the documents that
// depend on it and have no entry for it take that version (ADR-102): they
// did not compare with it before, so they are taken as written against it,
// as a first record takes its own dependencies at their version now
// (ADR-097). Without this, stale would tell a different result by the order
// the documents were recorded in.
import type { Bundle } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import {
  entryOf,
  ownOf,
  propagatingTargets,
  SEEN_KEY,
  seenKey,
  seenOf,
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
// one. A dependent written in the same write is left out: it takes the
// version itself. One whose entry cannot be written safely is an error.
export function firstVersionDependents(
  before: Bundle,
  after: Bundle,
  written: string[],
  stamp: Stamp,
  read: (path: string) => string,
): DependentWrite[] | { error: string; path: string } {
  const own = new Set(written);
  const firsts = written.filter(
    (p) =>
      versionOf(before.concepts.get(p)?.frontmatter) === null &&
      versionOf(after.concepts.get(p)?.frontmatter) !== null,
  );
  if (firsts.length === 0) return [];
  // The entries to add, per dependent.
  const adds = new Map<string, { fm: Frontmatter; keys: string[] }>();
  for (const concept of after.concepts.values()) {
    if (own.has(concept.path)) continue;
    const fm = concept.frontmatter;
    if (fm.status === "deprecated") continue;
    // Only a document with a version of its own compares: one with no
    // record takes its dependencies when it is first recorded.
    if (versionOf(fm) === null) continue;
    const targets = propagatingTargets(after, fm, concept.path);
    const seen = seenOf(fm);
    const keys = firsts.filter(
      (p) => targets.includes(p) && !seen.has(seenKey(p)),
    );
    if (keys.length > 0) adds.set(concept.path, { fm, keys });
  }
  const out: DependentWrite[] = [];
  for (const [path, { fm, keys }] of adds) {
    const next = Object.fromEntries(seenOf(fm));
    for (const p of keys) {
      const version = versionOf(after.concepts.get(p)?.frontmatter);
      if (version !== null) next[seenKey(p)] = entryOf(version, ownOf(fm));
    }
    const text = read(path);
    const seen = writeSeen(text, next, fm[SEEN_KEY]);
    if (seen === null) {
      return {
        path,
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
