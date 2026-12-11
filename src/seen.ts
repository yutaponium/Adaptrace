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

import type { Bundle, Concept } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import {
  comments,
  editFrontmatter,
  frontmatterLines,
  parseDocument,
} from "./frontmatter";
import { conceptAt, dependencyTargets } from "./graph";
import { baselineHash } from "./hash";
import { reviewedAt, reviewRequests, updatedOf } from "./history";
import { resolvePath } from "./links";
import { DEPENDENCY_KEYS } from "./schema";
import { timeOf } from "./stamps";

export const SEEN_KEY = "dependency_versions";

// A document's version, as its dependents record it: its generated's by
// and at, or its earliest verified's, marked.
export interface Version {
  by: string;
  at: string;
  verified?: true;
}

// An entry: the dependency's version, and `of`, the short form of the
// holder's content_sha256 when it was written (none when it had none).
export interface SeenEntry extends Version {
  of?: string;
}

const OF_VALUE = /^[0-9a-f]{8}\/[0-9a-f]{8}$/;

// The dependency keys a change of the target makes the holder out of date
// by (stale's older-than-dependency).
export const PROPAGATING_KEYS = (
  Object.keys(DEPENDENCY_KEYS) as (keyof typeof DEPENDENCY_KEYS)[]
).filter((k) => DEPENDENCY_KEYS[k].propagates);

// The version of a document, as its dependents record it (ADR-088,
// ADR-092): its generated record's by and at, as written. Only a record of
// a change of meaning writes generated, so only one moves it: a review
// (verified), a review request or a change of other keys does not.
// Compared for equality alone, never by date. Null, and not compared, when
// the document has no content_sha256 this version reads (not yet migrated,
// ADR-082), or no record the commands read (a by, and an at with a time
// and a UTC offset): a review makes one anew, and the document gets its
// first version then. A document with no generated has the version of its
// earliest verified, as stale took that for the date of its content
// before; later reviews leave it, and a generated written moves it.
export function versionOf(fm: Frontmatter | null | undefined): Version | null {
  if (baselineHash(fm).kind !== "hash") return null;
  if (fm?.generated !== undefined) {
    const g = usableRecord(fm.generated);
    return g === null ? null : { by: g.by, at: g.at };
  }
  const v = fm?.verified;
  let earliest: { by: string; at: string; time: number } | null = null;
  for (const entry of Array.isArray(v) ? v : [v]) {
    const r = usableRecord(entry);
    if (r === null) continue;
    const time = timeOf(r.at);
    // Ties are broken by by, then at, so the order of the list (a merge
    // may change it) does not change the version.
    if (
      earliest === null ||
      time < earliest.time ||
      (time === earliest.time &&
        (r.by < earliest.by || (r.by === earliest.by && r.at < earliest.at)))
    ) {
      earliest = { ...r, time };
    }
  }
  // Marked, so a generated later written with the same by and at moves it.
  return earliest === null
    ? null
    : { by: earliest.by, at: earliest.at, verified: true };
}

// Whether two versions are the same: by, at and the mark, as written.
export function sameVersion(a: Version, b: Version): boolean {
  return (
    a.by === b.by &&
    a.at === b.at &&
    (a.verified === true) === (b.verified === true)
  );
}

// The short form of a document's content_sha256, as `of` holds it: the
// first 8 hexadecimal digits of each side, joined by "/". Null when it has
// none this version reads.
export function ownOf(fm: Frontmatter | null | undefined): string | null {
  const h = baselineHash(fm);
  if (h.kind !== "hash") return null;
  const short = (v: string) => v.slice(v.indexOf(":") + 1, v.indexOf(":") + 9);
  return `${short(h.hash.frontmatter)}/${short(h.hash.body)}`;
}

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

// A record entry as wellFormedRecord (drift.ts) reads it: a non-empty by,
// and an at with a time and a UTC offset.
function usableRecord(entry: unknown): { by: string; at: string } | null {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }
  const { by, at } = entry as Record<string, unknown>;
  if (typeof by !== "string" || by.trim() === "") return null;
  if (typeof at !== "string" || Number.isNaN(timeOf(at))) return null;
  return { by, at };
}

// Whether the document has a record (generated, timestamp or verified) a
// review of its dependencies is told by; one without is not compared with
// them, as before ADR-088 a document without a date was not.
export function hasRecord(concept: Pick<Concept, "frontmatter">): boolean {
  return updatedOf(concept) !== null;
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

// The key a dependency is recorded under: its bundle absolute path.
export function seenKey(conceptPath: string): string {
  return `/${conceptPath}`;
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
//   those the check leaves out, which keep their entry (ADR-094): one a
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
  | { kind: "review"; before?: Frontmatter | null; also?: string[] }
  | { kind: "created" }
  | { kind: "edit"; before: Frontmatter | null; also?: string[] };

// The dependencies a review does not record (ADR-094): those its review
// requests left after the write are about, and the deprecated ones.
function unreviewed(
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
    if (bundle.concepts.get(t)?.frontmatter.status === "deprecated") {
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
    // Not reviewed: its entry, if any, stays as it was before the write,
    // for the content it was written for: not as the content's record
    // moved it to the content now (withRefreshedSeen).
    // One the write itself reviewed (assess's judged dependency) is
    // recorded, though a request about it is left.
    if (skipped.has(t) && !also.has(t)) {
      const had =
        mode.kind === "review" && mode.before != null
          ? seenOf(mode.before).get(key)
          : e;
      if (had !== undefined) next[key] = had;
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

// The document with dependency_versions set to `next` (removed when empty),
// or null when that cannot be written safely. `had` is the value there now.
export function writeSeen(
  text: string,
  next: Record<string, SeenEntry>,
  had: unknown,
): string | null {
  const empty = Object.keys(next).length === 0;
  if (had !== undefined && JSON.stringify(had) === JSON.stringify(next)) {
    return text;
  }
  if (empty && had === undefined) return text;
  const out = empty
    ? editFrontmatter(text, {}, [SEEN_KEY])
    : editFrontmatter(text, { [SEEN_KEY]: next });
  const back = parseDocument(out);
  if (
    !back.ok ||
    back.frontmatter === null ||
    (empty
      ? Object.hasOwn(back.frontmatter, SEEN_KEY)
      : JSON.stringify(back.frontmatter[SEEN_KEY]) !== JSON.stringify(next)) ||
    comments(out) < comments(text) ||
    frontmatterLines(out).filter((l) =>
      new RegExp(`^["']?${SEEN_KEY}["']?\\s*:`).test(l),
    ).length > 1 ||
    (!empty && !oneLineEach(out, Object.keys(next).length))
  ) {
    return null;
  }
  return out;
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
  // as stale read them before the migration wrote dates from git or a
  // review dated them now (by default the same).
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

// Whether each of the `n` entries is on one line of its own (ADR-092): two
// branches changing an entry change the same line, so a merge shows it.
function oneLineEach(text: string, n: number): boolean {
  const lines = frontmatterLines(text);
  const at = lines.indexOf(`${SEEN_KEY}:`);
  if (at === -1) return false;
  const block: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (!/^\s/.test(l)) break;
    block.push(l);
  }
  return block.length === n && block.every((l) => /^ {2}\S.*\{.*\}$/.test(l));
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
