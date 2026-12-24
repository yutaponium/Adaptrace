import { recordsCheck } from "../checks/conformance";
import { type Failure, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import type { Frontmatter } from "../core/frontmatter";
import { baselineHash } from "../core/hash";
import { updatedOf } from "../core/history";
import { isRetired, lifecycle } from "../core/lifecycle";
import {
  askedOf,
  entryOf,
  lookOf,
  reviewedTargets,
  viewed,
} from "../core/look";
import { recordTime, type Stamp, withModified } from "../core/stamps";
import {
  ownOf,
  SEEN_KEY,
  seenKey,
  versionOf,
  writeSeen,
} from "../core/version";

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
): DependentWrite[] | (Failure & { path: string; of: string[] }) {
  // Only one Adaptrace never wrote: with no content_sha256 before. Its
  // content is then as its author wrote it. Adaptrace refreshes
  // content_sha256 when it rewrites a document with no record (link's and
  // supersede's review requests), a change the dependents did not see; and
  // a content changed since content_sha256 is one too (ADR-103).
  const asItWas = (p: string) =>
    baselineHash(before.concepts.get(p)?.frontmatter).kind === "none";
  const firsts = written.filter(
    (p) =>
      versionOf(before.concepts.get(p)?.frontmatter) === null &&
      versionOf(after.concepts.get(p)?.frontmatter) !== null &&
      asItWas(p),
  );
  if (firsts.length === 0) return [];
  const lc = lifecycle(after);
  // The entries to add, per dependent.
  const adds = new Map<
    string,
    { fm: Frontmatter; entries: [string, object][] }
  >();
  for (const concept of after.concepts.values()) {
    const fm = concept.frontmatter;
    if (isRetired(after, concept.path)) continue;
    // Only a document with a version of its own compares: one with no
    // record takes its dependencies when it is first recorded.
    if (versionOf(fm) === null) continue;
    // Only a dependency it had before the write: one the write adds (a
    // review request of link, supersede or sync) was not written against.
    const was = before.concepts.get(concept.path);
    const had =
      was === undefined ? [] : reviewedTargets(lifecycle(before), was);
    // Not one it has a review request about: a review leaves those as they
    // are too (ADR-094).
    const asked = askedOf(lc, concept.path, fm);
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
      raw !== null &&
      typeof raw === "object" &&
      Object.hasOwn(raw as object, seenKey(p));
    const entries = viewed(lc, concept).flatMap(
      ({ target, follow }): [string, object][] => {
        if (
          !firsts.includes(target) ||
          !had.includes(target) ||
          has(target) ||
          asked.has(target) ||
          dated(target)
        ) {
          return [];
        }
        const told = lookOf(lc, target, concept.path, follow);
        const entry = told.ok ? entryOf(told.look, ownOf(fm)) : null;
        return entry === null ? [] : [[target, entry]];
      },
    );
    if (entries.length === 0) continue;
    // One not written here that does not follow the rules of the data
    // format is left as it is, as every command leaves it (ADR-082): stale
    // tells it until it is fixed and reviewed.
    if (!written.includes(concept.path)) {
      if (recordsCheck(before, [concept.path]) !== null) continue;
    }
    adds.set(concept.path, { fm, entries });
  }
  const out: DependentWrite[] = [];
  for (const [path, { fm, entries }] of adds) {
    const keys = entries.map(([target]) => target);
    // From the mapping as written, so an entry this version does not read
    // stays as it is.
    const raw = fm[SEEN_KEY];
    const written =
      raw === undefined
        ? {}
        : raw !== null && typeof raw === "object" && !Array.isArray(raw)
          ? (raw as Record<string, object>)
          : null;
    if (written === null) {
      return {
        path,
        of: keys,
        ...why("unsafe-edit", path, null),
        error: `${path}: its dependency_versions is not a mapping, so it cannot take the first version of ${keys.join(", ")}; edit it by hand`,
      };
    }
    const next = { ...written };
    for (const [target, entry] of entries) next[seenKey(target)] = entry;
    const text = read(path);
    const seen = writeSeen(text, next, fm[SEEN_KEY]);
    if (seen === null) {
      return {
        path,
        of: keys,
        ...why("unsafe-edit", path, null),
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
