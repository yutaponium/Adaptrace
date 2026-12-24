// Reading the records of a document (ADR-063, ADR-086): the latest
// entries of generated and verified, the review requests, and whether
// migration can take content_sha256 from them. Apart from drift, so that
// the write checks read them without the checks of the bundle (ADR-132).
import type { Concept } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import {
  baselineHash,
  conceptHash,
  HASH_METHOD,
  recordHash,
  sameHash,
  V1,
} from "./hash";
import { recordTime, timeOf } from "./stamps";

// The latest records of a document: the entries of generated and verified
// (and the legacy timestamp, which has no hash) with the latest at. More
// than one when they share it.
export function latestRecords(fm: Frontmatter): unknown[] {
  const at = timeOf;
  const entries: { at: number; entry: unknown }[] = [];
  const g = fm.generated;
  if (g !== null && typeof g === "object" && !Array.isArray(g)) {
    entries.push({ at: at((g as Record<string, unknown>).at), entry: g });
  }
  if (fm.timestamp !== undefined) {
    entries.push({ at: at(fm.timestamp), entry: fm.timestamp });
  }
  const v = fm.verified;
  for (const e of Array.isArray(v) ? v : v === undefined ? [] : [v]) {
    if (e !== null && typeof e === "object") {
      entries.push({ at: at((e as Record<string, unknown>).at), entry: e });
    }
  }
  const dated = entries.filter((e) => !Number.isNaN(e.at));
  const latest = Math.max(...dated.map((e) => e.at));
  return dated.filter((e) => e.at === latest).map((e) => e.entry);
}

// Whether `fm` has a review request left: null and an empty list have
// none. One that is not a list counts (the entry check tells it).
export function hasRequests(fm: Frontmatter): boolean {
  const r = fm.review_requested;
  return r !== undefined && r !== null && !(Array.isArray(r) && r.length === 0);
}

// The newest entries of records and review requests, for the sha256 that
// versions before ADR-086 wrote in them: the records of the latest time,
// or the last request when it is later, or both at the same time. Only
// migration reads it (ADR-086); none when a request's at cannot be read.
// With `skipUnreadable`, a request whose at cannot be read is passed over
// instead: for a judgement that errs toward a change (migrate --reviewed),
// not for taking the content as recorded.
export function newestEntries(
  fm: Frontmatter,
  options: { skipUnreadable?: boolean } = {},
): unknown[] {
  const records = latestRecords(fm);
  const requests = fm.review_requested;
  const all = Array.isArray(requests) ? requests : [];
  const readable = all.filter((e) => Number.isFinite(recordTime(e)));
  if (readable.length < all.length && !options.skipUnreadable) return [];
  const list = readable;
  const recordAt = records.length > 0 ? recordTime(records[0]) : Number.NaN;
  let request: unknown;
  let requestAt = Number.NaN;
  for (const entry of list) {
    const t = recordTime(entry);
    if (!(t < requestAt)) {
      request = entry;
      requestAt = t;
    }
  }
  if (Number.isNaN(requestAt)) return records;
  if (Number.isNaN(recordAt) || requestAt > recordAt) return [request];
  return requestAt === recordAt ? [...records, request] : records;
}

// A record entry with the form the commands read: a mapping with a
// non-empty by and an at with a time and a UTC offset.
export function wellFormedRecord(entry: unknown): boolean {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return false;
  }
  const { by, at } = entry as Record<string, unknown>;
  return (
    typeof by === "string" && by.trim() !== "" && !Number.isNaN(timeOf(at))
  );
}

// Whether migrate on the whole bundle takes content_sha256 for `concept`
// from the sha256 versions before ADR-086 wrote (ADR-086): it has none,
// every newest entry has a hash, and one of them is the content now. Those
// hashes are always of v1 (recordHash).
export function legacyBaseline(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
  method = HASH_METHOD,
): boolean {
  const fm = concept.frontmatter;
  if (baselineHash(fm, method).kind !== "none") return false;
  const newest = newestEntries(fm).map(recordHash);
  if (newest.length === 0 || newest.some((r) => r.kind !== "hash")) {
    return false;
  }
  const now = conceptHash(concept, V1);
  return newest.some((r) => r.kind === "hash" && sameHash(r.hash, now));
}

// Whether migrate's hash step, or a person's word (migrate <document>
// --by), can add content_sha256 to `concept`: it has none, every latest
// record is a mapping (not the legacy timestamp), no review request is
// left (a rewrite nobody reviewed is not vouched for by git), and no
// sha256 an earlier version wrote in its newest entries tells a change
// after them, or cannot be read.
export function backfillable(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
  method = HASH_METHOD,
): boolean {
  const fm = concept.frontmatter;
  const latest = latestRecords(fm);
  const requests = fm.review_requested;
  if (
    latest.length === 0 ||
    baselineHash(fm, method).kind !== "none" ||
    !(
      requests === undefined ||
      requests === null ||
      (Array.isArray(requests) && requests.length === 0)
    ) ||
    !latest.every((e) => wellFormedRecord(e))
  ) {
    return false;
  }
  // The sha256 an earlier version wrote in the record tells a change made
  // after it: that content is not as recorded, whatever git or a person's
  // word says.
  // One it cannot read (not valid, or of a method this version does not
  // know) tells nothing either way: a person reviews it.
  const newest = newestEntries(fm).map(recordHash);
  if (newest.some((r) => r.kind === "invalid" || r.kind === "unknown-method")) {
    return false;
  }
  const legacy = newest.flatMap((r) => (r.kind === "hash" ? [r.hash] : []));
  const now = conceptHash(concept, V1);
  return legacy.length === 0 || legacy.some((h) => sameHash(h, now));
}
