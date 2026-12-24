// The version of a document, and what a record of one is written with
// (ADR-088, ADR-092): what stays the same whatever dependency_versions holds
// of a dependency beside it (look.ts).
import type { Concept } from "./bundle";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  frontmatterLines,
  parseDocument,
} from "./frontmatter";
import { baselineHash, HASH_METHOD } from "./hash";
import { updatedOf } from "./history";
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
export function versionOf(
  fm: Frontmatter | null | undefined,
  method = HASH_METHOD,
): Version | null {
  if (baselineHash(fm, method).kind !== "hash") return null;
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
export function ownOf(
  fm: Frontmatter | null | undefined,
  method = HASH_METHOD,
): string | null {
  const h = baselineHash(fm, method);
  if (h.kind !== "hash") return null;
  const short = (v: string) => v.slice(v.indexOf(":") + 1, v.indexOf(":") + 9);
  return `${short(h.hash.frontmatter)}/${short(h.hash.body)}`;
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

// The key a dependency is recorded under: its bundle absolute path.
export function seenKey(conceptPath: string): string {
  return `/${conceptPath}`;
}

export const UNSAFE_SEEN =
  "dependency_versions cannot be written safely (a comment on it, a quoted key or a value that is not a mapping, for example); edit it by hand";

// The document with dependency_versions set to `next` (removed when empty),
// or null when that cannot be written safely. `had` is the value there now.
export function writeSeen(
  text: string,
  next: Record<string, object>,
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
