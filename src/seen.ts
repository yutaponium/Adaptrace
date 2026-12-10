// The version of each dependency a document was last reviewed against
// (ADR-088): `dependency_sha256`, a mapping from the dependency's bundle
// absolute path to a hash of its content_sha256. stale, impact, progress
// and the check before a review (--ack) compare it with the dependency's
// content_sha256 now; no date is read, so the order records were written
// in, branches and clocks do not matter.

import { createHash } from "node:crypto";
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
import { reviewedAt, updatedOf } from "./history";
import { resolvePath } from "./links";
import { DEPENDENCY_KEYS } from "./schema";
import { timeOf } from "./stamps";

export const SEEN_KEY = "dependency_sha256";
export const SEEN_VALUE = /^v1:[0-9a-f]{64}$/;

// The dependency keys a change of the target makes the holder out of date
// by (stale's older-than-dependency).
export const PROPAGATING_KEYS = (
  Object.keys(DEPENDENCY_KEYS) as (keyof typeof DEPENDENCY_KEYS)[]
).filter((k) => DEPENDENCY_KEYS[k].propagates);

// The version of a document, as its dependents record it (ADR-088): one
// hash of its generated record, its by and its at, as written. Only a
// record of a change of meaning writes generated, so only one moves it: a
// review (verified), a review request or a change of other keys does not.
// Compared for equality alone, never by date. Null, and not compared, when
// the document has no content_sha256 this version reads (not yet migrated,
// ADR-082), or no record the commands read (a by, and an at with a time
// and a UTC offset): a review makes one anew, and the document gets its
// first version then. A document with no generated has the version of its
// earliest verified, as stale took that for the date of its content
// before; later reviews leave it, and a generated written moves it.
export function versionOf(fm: Frontmatter | null | undefined): string | null {
  if (baselineHash(fm).kind !== "hash") return null;
  if (fm?.generated !== undefined) {
    const g = usableRecord(fm.generated);
    if (g === null) return null;
    return hashOf(`${g.by}\n${g.at}`);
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
    : hashOf(`verified\n${earliest.by}\n${earliest.at}`);
}

function hashOf(text: string): string {
  return `v1:${createHash("sha256").update(text, "utf8").digest("hex")}`;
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

// The recorded versions, by bundle absolute path; entries that are not a
// string are left out. Empty when the key is missing or not a mapping.
export function seenOf(
  fm: Frontmatter | null | undefined,
): Map<string, string> {
  const value = fm?.[SEEN_KEY];
  const out = new Map<string, string>();
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return out;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string") out.set(k, v);
  }
  return out;
}

// Whether `dependency` changed since the document at `path` was last
// reviewed against it: its version now differs from the one recorded, or
// none is recorded. Null when they are not compared: the document has no
// record, or the dependency has no version.
export function dependencyChanged(
  bundle: Bundle,
  path: string,
  dependency: string,
): boolean | null {
  const concept = bundle.concepts.get(path);
  const target = bundle.concepts.get(dependency);
  if (concept === undefined || target === undefined) return null;
  if (!hasRecord(concept)) return null;
  const now = versionOf(target.frontmatter);
  if (now === null) return null;
  return seenOf(concept.frontmatter).get(seenKey(dependency)) !== now;
}

// What a write does to dependency_sha256:
// - review: every dependency is recorded as reviewed now (the check before
//   a review, --ack, made sure each changed one was looked at);
// - edit: none is, but for `also`; a document without a record before the
//   write (`before`) gets those it has no entry for when the write gives
//   it its first record (generated), as its writer wrote it against them;
//   a write that leaves it with no record takes none (ADR-090);
// either way, entries for documents it no longer depends on are dropped.
export type SeenMode =
  | { kind: "review" }
  | { kind: "edit"; before: Frontmatter | null; also?: string[] };

// dependency_sha256 as a write with `mode` leaves the frontmatter `fm` of
// the document at `path`: one entry per dependency with a version.
export function nextSeen(
  fm: Frontmatter,
  path: string,
  bundle: Bundle,
  mode: SeenMode,
): Record<string, string> {
  const all = mode.kind === "review" || mode.before === null;
  // The first record of a document written before: the dependencies it
  // has no entry for are taken as it was written against them; an entry
  // it has stays, as it tells what it was written against (ADR-090).
  const first =
    !all &&
    mode.before !== null &&
    !hasRecord({ frontmatter: mode.before }) &&
    hasRecord({ frontmatter: fm });
  const also = new Set(mode.kind === "edit" ? (mode.also ?? []) : []);
  const old = seenOf(fm);
  const next: Record<string, string> = {};
  for (const t of propagatingTargets(bundle, fm, path)) {
    const key = seenKey(t);
    const now = versionOf(bundle.concepts.get(t)?.frontmatter);
    const value =
      all || also.has(t)
        ? (now ?? old.get(key))
        : (old.get(key) ?? (first ? (now ?? undefined) : undefined));
    if (value !== undefined) next[key] = value;
  }
  return next;
}

// The document with dependency_sha256 written for `mode` (removed when it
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

// The document with dependency_sha256 set to `next` (removed when empty),
// or null when that cannot be written safely. `had` is the value there now.
export function writeSeen(
  text: string,
  next: Record<string, string>,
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
    ).length > 1
  ) {
    return null;
  }
  return out;
}

// dependency_sha256 from the dates, for a document migrated to ADR-088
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
): Record<string, string> | null {
  if (updatedOf({ frontmatter: fm }) === null) return null;
  // Its date as stale read it before: one without was not compared with
  // its dependencies, so it is taken as written against them as they are.
  const own = updatedOf({ frontmatter: datedOf(path) ?? fm });
  const next: Record<string, string> = {};
  for (const t of propagatingTargets(bundle, fm, path)) {
    const tfm = frontmatterOf(t);
    const version = versionOf(tfm);
    const dated = datedOf(t);
    const at = dated === undefined ? null : updatedOf({ frontmatter: dated });
    if (version === null) continue;
    // One without a date was not compared before: it is taken as it is,
    // so stale shows no more than it did.
    if (own !== null && at !== null && reviewedAt(own) < at.at) continue;
    next[seenKey(t)] = version;
  }
  return next;
}

export const UNSAFE_SEEN = `${SEEN_KEY} cannot be written safely (a comment on it or a quoted key, for example); edit it by hand`;
