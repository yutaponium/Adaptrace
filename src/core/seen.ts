// The version of each dependency a document was last reviewed against
// (ADR-088, ADR-092): `dependency_versions`, a mapping from the
// dependency's bundle absolute path to its version, as its generated's by
// and at, and to `of`, the document's own content_sha256 when the entry was
// written. stale, impact, progress and the check before a review (--ack)
// compare an entry with the dependency's version now and the document's
// content_sha256 now; no date is read, so the order records were written
// in, branches and clocks do not matter. A write that changes the content
// moves `of` in every entry it keeps, so two branches, one changing the
// content and one reviewing, change the same lines, and a merge shows it.

import type { Bundle } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import { parseDocument } from "./frontmatter";
import { conceptAt, dependencyTargets } from "./graph";
import { reviewedAt, reviewRequests, updatedOf } from "./history";
import { isRetired } from "./lifecycle";
import { resolvePath } from "./links";
import {
  hasRecord,
  ownOf,
  PROPAGATING_KEYS,
  SEEN_KEY,
  sameVersion,
  seenKey,
  type Version,
  versionOf,
  writeSeen,
} from "./version";

// An entry: the dependency's version, and `of`, the short form of the
// holder's content_sha256 when it was written (none when it had none).
export interface SeenEntry extends Version {
  of?: string;
}

const OF_VALUE = /^[0-9a-f]{8}\/[0-9a-f]{8}$/;

// An entry for `version`, written by a document whose content is `own`.
export function entryOf(version: Version, own: string | null): SeenEntry {
  return {
    by: version.by,
    at: version.at,
    ...(version.verified === true ? { verified: true as const } : {}),
    ...(own !== null ? { of: own } : {}),
  };
}

// Whether a value is an entry this version reads: by, at, verified (true)
// and of, and no other key.
export function isSeenEntry(value: unknown): value is SeenEntry {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    Object.keys(v).every((k) => ["by", "at", "verified", "of"].includes(k)) &&
    typeof v.by === "string" &&
    v.by.trim() !== "" &&
    typeof v.at === "string" &&
    (v.verified === undefined || v.verified === true) &&
    (v.of === undefined || (typeof v.of === "string" && OF_VALUE.test(v.of)))
  );
}

// The documents in the bundle a document depends on through the
// propagating keys, as concept paths, sorted and without repeats. A
// deprecated one is recorded as itself: it passes no change on (ADR-088).
export function propagatingTargets(
  bundle: Bundle,
  fm: Frontmatter,
  path: string,
): string[] {
  const out = new Set<string>();
  for (const key of PROPAGATING_KEYS) {
    for (const t of dependencyTargets(fm[key]) ?? []) {
      const resolved = resolvePath(t, path);
      const at = resolved === null ? null : conceptAt(bundle, resolved);
      if (at !== null && at !== path) out.add(at);
    }
  }
  return [...out].sort();
}

// The recorded entries, by bundle absolute path; entries this version does
// not read are left out. Empty when the key is missing or not a mapping.
export function seenOf(
  fm: Frontmatter | null | undefined,
): Map<string, SeenEntry> {
  const value = fm?.[SEEN_KEY];
  const out = new Map<string, SeenEntry>();
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return out;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (isSeenEntry(v)) out.set(k, v);
  }
  return out;
}

// Whether an entry tells that the holder, as it is (`fm`), was reviewed
// against `version`: the version is the same, and the entry was written
// for the content the holder has now (ADR-092).
export function entryHolds(
  entry: SeenEntry | undefined,
  version: Version,
  fm: Frontmatter | null | undefined,
): boolean {
  return (
    entry !== undefined &&
    sameVersion(entry, version) &&
    (entry.of ?? null) === ownOf(fm)
  );
}

// How the document at `path` stands against `dependency` (ADR-092): the
// dependency's version now, the version its entry records (null when it
// has none), and why it counts as changed since the last review, when it
// does: "never", no entry; "dependency", another version; "content", the
// entry was written for other content of the document (it changed after
// that review, or a merge took the entry from another branch). Null when
// they are not compared: the document has no record, or the dependency
// has no version.
export interface DependencyState {
  version: Version;
  reviewed: Version | null;
  since: "never" | "dependency" | "content" | null;
}

export function dependencyState(
  bundle: Bundle,
  path: string,
  dependency: string,
): DependencyState | null {
  const concept = bundle.concepts.get(path);
  const target = bundle.concepts.get(dependency);
  if (concept === undefined || target === undefined) return null;
  if (!hasRecord(concept)) return null;
  const version = versionOf(target.frontmatter);
  if (version === null) return null;
  const entry = seenOf(concept.frontmatter).get(seenKey(dependency));
  const reviewed =
    entry === undefined
      ? null
      : {
          by: entry.by,
          at: entry.at,
          ...(entry.verified === true ? { verified: true as const } : {}),
        };
  const since =
    entry === undefined
      ? "never"
      : !sameVersion(entry, version)
        ? "dependency"
        : !entryHolds(entry, version, concept.frontmatter)
          ? "content"
          : null;
  return { version, reviewed, since };
}

// Whether `dependency` changed since the document at `path` was last
// reviewed against it: its version now differs from the one recorded, the
// entry was written for other content of the document, or none is recorded. Null when they are not compared: the document has no
// record, or the dependency has no version.
export function dependencyChanged(
  bundle: Bundle,
  path: string,
  dependency: string,
): boolean | null {
  const state = dependencyState(bundle, path, dependency);
  return state === null ? null : state.since !== null;
}

// What a write does to dependency_versions:
// - review: every dependency is recorded as reviewed now (the check before
//   a review, --ack, made sure each changed one was looked at), but for
//   those the check leaves out, kept as an edit keeps them (ADR-094): one a
//   review request still left after the write is about (nobody reviewed
//   the document against it yet), and a deprecated one (nobody compares
//   with it, so nobody looked at its changes);
// - created: a new document, written against every dependency as it is,
//   deprecated ones too;
// - edit: none is, but for `also`; a document without a record before the
//   write (`before`) gets those it has no entry for when the write gives
//   it its first record (generated), as its writer wrote it against them;
//   only those it had before the write: one the write adds (supersede
//   carrying a dependency over, sync importing one) was not written
//   against, so it is not taken; a write that leaves it with no record
//   takes none (ADR-090);
// either way, entries for documents it no longer depends on are dropped,
// and a kept entry written for the content before the write moves its
// `of` to the content after it (ADR-092); one written for other content
// stays as it is, so it still tells nothing.
export type SeenMode =
  | { kind: "review"; also?: string[] }
  | { kind: "created" }
  | { kind: "edit"; before: Frontmatter | null; also?: string[] };

// The dependencies a review does not record (ADR-094): those its review
// requests left after the write are about, and the deprecated ones.
export function unreviewed(
  bundle: Bundle,
  fm: Frontmatter,
  path: string,
  targets: string[],
): Set<string> {
  const out = new Set<string>();
  for (const r of reviewRequests({ frontmatter: fm })) {
    if (r.because === null) continue;
    const resolved = resolvePath(r.because, path);
    const at = resolved === null ? null : conceptAt(bundle, resolved);
    if (at !== null) out.add(at);
  }
  for (const t of targets) {
    if (isRetired(bundle, t)) {
      out.add(t);
    }
  }
  return out;
}

// dependency_versions as a write with `mode` leaves the frontmatter `fm` of
// the document at `path`: one entry per dependency with a version.
export function nextSeen(
  fm: Frontmatter,
  path: string,
  bundle: Bundle,
  mode: SeenMode,
): Record<string, SeenEntry> {
  const all = mode.kind !== "edit" || mode.before === null;
  // The first record of a document written before: the dependencies it
  // has no entry for are taken as it was written against them; an entry
  // it has stays, as it tells what it was written against (ADR-090).
  const first =
    !all &&
    mode.before !== null &&
    !hasRecord({ frontmatter: mode.before }) &&
    hasRecord({ frontmatter: fm });
  // The dependencies it had before the write: the only ones its writer
  // wrote it against.
  const had = new Set(
    first && mode.kind === "edit" && mode.before !== null
      ? propagatingTargets(bundle, mode.before, path)
      : [],
  );
  const also = new Set(mode.kind !== "created" ? (mode.also ?? []) : []);
  const own = ownOf(fm);
  const was = mode.kind === "edit" ? ownOf(mode.before) : own;
  const old = seenOf(fm);
  // A kept entry: moved to the content now when it was written for the
  // content before the write.
  const kept = (e: SeenEntry): SeenEntry =>
    (e.of ?? null) === was ? entryOf(e, own) : e;
  const next: Record<string, SeenEntry> = {};
  const targets = propagatingTargets(bundle, fm, path);
  const skipped =
    mode.kind === "review"
      ? unreviewed(bundle, fm, path, targets)
      : new Set<string>();
  for (const t of targets) {
    const key = seenKey(t);
    const now = versionOf(bundle.concepts.get(t)?.frontmatter);
    const e = old.get(key);
    // Not reviewed: its entry, if any, is kept as an edit keeps it (its
    // version stays; the content's record moved its `of` with the content
    // when it was written for the content before, ADR-092). One the write
    // itself reviewed (assess's judged dependency) is recorded, though a
    // request about it is left.
    if (skipped.has(t) && !also.has(t)) {
      if (e !== undefined) next[key] = e;
      continue;
    }
    const value =
      all || also.has(t)
        ? now !== null
          ? entryOf(now, own)
          : e === undefined
            ? undefined
            : kept(e)
        : e !== undefined
          ? kept(e)
          : first && had.has(t) && now !== null
            ? entryOf(now, own)
            : undefined;
    if (value !== undefined) next[key] = value;
  }
  return next;
}

// The document with dependency_versions written for `mode` (removed when it
// would be empty), or null when it cannot be written safely (a comment on
// it, a quoted key).
export function withSeen(
  text: string,
  path: string,
  bundle: Bundle,
  mode: SeenMode,
): string | null {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const fm = parsed.frontmatter;
  return writeSeen(
    text,
    nextSeen(fm, path, bundle, mode),
    Object.hasOwn(fm, SEEN_KEY) ? fm[SEEN_KEY] : undefined,
  );
}

// dependency_versions from the dates, for a document migrated to ADR-088
// (format 2): each dependency with a version, whose content is not newer
// than the document's latest record, as stale compared them before. One
// newer is left out, so what stale showed stays. Only migrate does this,
// once; null for a document without a record, which is not compared.
export function seenFromDates(
  fm: Frontmatter,
  path: string,
  bundle: Bundle,
  // The frontmatter of a document as the migration leaves it.
  frontmatterOf: (path: string) => Frontmatter | undefined,
  // The one a date is read from, the document's and its dependencies':
  // as stale read them before the migration, with the dates the first
  // migration takes from git (ADR-099), and before a review dated them
  // now (by default the same).
  datedOf: (path: string) => Frontmatter | undefined = frontmatterOf,
): Record<string, SeenEntry> | null {
  if (updatedOf({ frontmatter: fm }) === null) return null;
  // Its date as stale read it before: one without was not compared with
  // its dependencies, so it is taken as written against them as they are.
  const own = updatedOf({ frontmatter: datedOf(path) ?? fm });
  const ownContent = ownOf(fm);
  const next: Record<string, SeenEntry> = {};
  for (const t of propagatingTargets(bundle, fm, path)) {
    const tfm = frontmatterOf(t);
    const version = versionOf(tfm);
    const dated = datedOf(t);
    const at = dated === undefined ? null : updatedOf({ frontmatter: dated });
    if (version === null) continue;
    // One without a date was not compared before: it is taken as it is,
    // so stale shows no more than it did.
    if (own !== null && at !== null && reviewedAt(own) < at.at) continue;
    next[seenKey(t)] = entryOf(version, ownContent);
  }
  return next;
}

export const UNSAFE_SEEN = `${SEEN_KEY} cannot be written safely (a comment on it or a quoted key, for example); edit it by hand`;

// The document `after`, written from `before` with a new content_sha256,
// with each entry written for the content before moved to the content
// after (ADR-092): the write records what it changed, and the reviews the
// entries tell stay. One written for other content stays as it is. As it
// was when that cannot be written safely: its entries then tell nothing,
// and stale lists it against each dependency until it is reviewed.
export function withRefreshedSeen(before: string, after: string): string {
  if (before === after) return after;
  const a = parseDocument(before);
  const b = parseDocument(after);
  if (!a.ok || !b.ok || a.frontmatter === null || b.frontmatter === null) {
    return after;
  }
  if (!Object.hasOwn(b.frontmatter, SEEN_KEY)) return after;
  const was = ownOf(a.frontmatter);
  const own = ownOf(b.frontmatter);
  if (was === own) return after;
  const next: Record<string, SeenEntry> = {};
  for (const [k, e] of seenOf(b.frontmatter)) {
    next[k] = (e.of ?? null) === was ? entryOf(e, own) : e;
  }
  return writeSeen(after, next, b.frontmatter[SEEN_KEY]) ?? after;
}
