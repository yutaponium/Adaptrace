// The records of format 2 that migrate adds to a bundle: content_sha256 from
// the hashes earlier versions wrote, and dependency_versions from the dates.
import type { Bundle } from "../../../core/bundle";
import { legacyBaseline } from "../../../core/record-read";
import { DATETIME } from "../../../core/schema";
import { type Stamp, withModified } from "../../../core/stamps";
import * as version from "../../../core/version";
import {
  SEEN_KEY,
  seenKey,
  type Version,
  writeSeen,
} from "../../../core/version";
import type { Skipped } from "../plan";
import { hashable, ownOf, safeBaseline, V1 } from "./hash";
import {
  entryHolds,
  entryOf,
  type SeenEntry,
  seenFromDates,
  seenOf,
  UNSAFE_SEEN,
  withRefreshedSeen,
} from "./seen";

// content_sha256 taken from the sha256 that versions before ADR-086 wrote
// in records and review requests (ADR-086): written only where the content
// is the one the newest of them holds, so a change made without a record
// is never taken as recorded. git is not read, so a migrated bundle gets
// it too. What it leaves, the hash step or a person brings to the rules.
export function planBaselines(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  for (const concept of bundle.concepts.values()) {
    const fm = concept.frontmatter;
    if (!legacyBaseline(concept, V1)) continue;
    const before = read(concept.path);
    // Not JSON-shaped: validate reports it, fixed by hand (ADR-091).
    if (!hashable(before)) continue;
    // Entries of dependency_versions move with the content (ADR-092).
    const hashed = safeBaseline(before, concept.path);
    const edited = hashed === null ? null : withRefreshedSeen(before, hashed);
    if (edited === null) continue;
    const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
    const later =
      typeof m === "string" &&
      DATETIME.test(m) &&
      new Date(m).getTime() > new Date(stamp.at).getTime();
    out.push({
      path: concept.path,
      before,
      text: later ? edited : withModified(edited, stamp),
    });
  }
  return out;
}

// dependency_versions from the dates (ADR-088): in each document with a
// record that has none, when the format is raised; or, with `hashed`, for
// the documents that had no version before (no content_sha256, or no
// generated with a by and an at), so were not compared: the entries missing
// in those documents, and their dependents' entries for them, which were
// not compared either.
// One that cannot be written safely is noted: stale lists it against each
// dependency until it is reviewed.
export function planSeen(
  bundle: Bundle,
  read: (path: string) => string,
  notes: Skipped[],
  hashed?: Set<string>,
  // Documents whose date is read as it was before this migration (in
  // `before`): a review that keeps the version dependents compare with
  // (ADR-088) is no change after them, though it dates the document now.
  datedBefore?: { bundle: Bundle; paths: Set<string> },
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  const frontmatterOf = (p: string) => bundle.concepts.get(p)?.frontmatter;
  for (const concept of bundle.concepts.values()) {
    const fm = concept.frontmatter;
    const had = Object.hasOwn(fm, SEEN_KEY);
    if (hashed === undefined && had) continue;
    const dated = seenFromDates(
      fm,
      concept.path,
      bundle,
      frontmatterOf,
      (p) =>
        (datedBefore?.paths.has(p) === true
          ? datedBefore.bundle
          : bundle
        ).concepts.get(p)?.frontmatter,
    );
    if (dated === null) continue;
    const old = seenOf(fm);
    const next: Record<string, SeenEntry> = Object.fromEntries(old);
    let moved = false;
    for (const [key, value] of Object.entries(dated)) {
      if (old.has(key) && hashed?.has(key.slice(1)) !== true) continue;
      const had = old.get(key);
      if (had !== undefined && JSON.stringify(had) === JSON.stringify(value)) {
        continue;
      }
      if (
        hashed !== undefined &&
        !hashed.has(concept.path) &&
        !hashed.has(key.slice(1))
      ) {
        continue;
      }
      next[key] = value;
      moved = true;
    }
    if (!moved) continue;
    const before = read(concept.path);
    const text = writeSeen(before, next, had ? fm[SEEN_KEY] : undefined);
    if (text === null) {
      notes.push({
        path: concept.path,
        reason: `${UNSAFE_SEEN}; until then, stale lists it against each dependency`,
      });
      continue;
    }
    out.push({ path: concept.path, before, text });
  }
  return out;
}

// The dependents' entries for `path` that hold `old`, given `now`: a
// review that kept the meaning moved its version (ADR-088). Their `of`
// stays: their own content does not change (ADR-092).
export function planCarried(
  bundle: Bundle,
  read: (path: string) => string,
  notes: Skipped[],
  path: string,
  old: Version,
  now: Version,
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  const key = seenKey(path);
  for (const concept of bundle.concepts.values()) {
    const seen = seenOf(concept.frontmatter);
    const entry = seen.get(key);
    // One migrated before a merge brought `path` in has entries of format 3
    // beside: they stay.
    const later = version.ownOf(concept.frontmatter);
    if (
      later === null
        ? !entryHolds(entry, old, concept.frontmatter)
        : entry === undefined ||
          !version.sameVersion(entry, old) ||
          entry.of !== later
    ) {
      continue;
    }
    const next = {
      ...(later === null
        ? Object.fromEntries(seen)
        : (concept.frontmatter[SEEN_KEY] as object)),
      [key]: entryOf(now, later ?? ownOf(concept.frontmatter)),
    };
    const before = read(concept.path);
    const text = writeSeen(before, next, concept.frontmatter[SEEN_KEY]);
    if (text === null) {
      notes.push({
        path: concept.path,
        reason: `${UNSAFE_SEEN}; until then, stale lists it against ${path}`,
      });
      continue;
    }
    out.push({ path: concept.path, before, text });
  }
  return out;
}
