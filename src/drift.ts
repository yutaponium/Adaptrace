// Checks on dates that validate adds to the structural ones (ADR-029):
// documents with no date, and content changed without a new date, told by
// content_sha256 (ADR-064, ADR-086). A document without one is not
// checked, and validate says so (v3.0.0). git is read only by migrate
// (src/migration.ts) and assess.

import { posix } from "node:path";
import { type Bundle, type Concept, findLine } from "./bundle";
import {
  configIssue,
  formAdviceOf,
  migrateAdvice,
  unmigrated,
  wholeMigrateAdvice,
} from "./conformance";
import type { Frontmatter } from "./frontmatter";
import {
  baselineHash,
  changedSides,
  conceptHash,
  recordHash,
  sameHash,
} from "./hash";
import { hasContentDate } from "./history";
import { missingRecommended } from "./propose";
import { DATETIME, writtenNullKeys } from "./schema";
import { recordTime, timeOf } from "./stamps";
import { DATE_ONLY_OCCURRED_AT, type Issue, validate } from "./validate";

// Documents with no date for their content (a readable generated.at or
// timestamp). impact, stale and progress cannot compare them, or, with only
// verified, use the first review for the content. migrate writes one.
export function missingDateIssues(bundle: Bundle): Issue[] {
  return (
    [...bundle.concepts.values()]
      // Not when validate already warns about generated (invalid-generated,
      // or invalid-datetime for an at it cannot read): a person fixes those.
      .filter((c) => !hasContentDate(c) && !generatedWarned(c))
      .map((c) => {
        const summary =
          "no readable 'generated.at' with the date of the content, so it cannot be compared";
        // What the bundle needs comes first, as in the entry check; then a
        // record that does not follow the rules is fixed as the entry check
        // tells it (ADR-084), and one never recorded is recorded by stamp.
        const first = bundleAdvice(bundle, c) ?? formAdviceOf(c);
        const advice = first ?? "record it with 'adaptrace stamp'";
        return {
          severity: "warning" as const,
          code: "missing-generated",
          file: c.path,
          line: 1,
          message: `${summary} (${advice})`,
          summary,
          advice,
          // Never recorded: review takes no document without a record.
          ...(first === null ? { records: ["stamp" as const] } : {}),
        };
      })
  );
}

// Whether validate warns about this document's generated already.
function generatedWarned(concept: Concept): boolean {
  const g = concept.frontmatter.generated as Record<string, unknown> | null;
  if (g === undefined) return false;
  if (g === null || typeof g !== "object" || typeof g.by !== "string") {
    return true;
  }
  // An at that the last update cannot read: the regex, then a real date.
  return (
    g.at !== undefined &&
    !(
      typeof g.at === "string" &&
      DATETIME.test(g.at) &&
      !Number.isNaN(new Date(g.at).getTime())
    )
  );
}

function hasRecord(concept: Concept): boolean {
  const fm = concept.frontmatter;
  return (
    fm.generated !== undefined ||
    fm.timestamp !== undefined ||
    fm.verified !== undefined
  );
}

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

// The hash check of one document (ADR-064, ADR-070, ADR-086): the sides
// of the content that differ from content_sha256, the content Adaptrace
// last wrote or recorded; empty when none. Null when content_sha256 has no
// hash this version reads, and the document is not checked. No record or
// date is read: an older content taken back by hand is a change too.
export function hashDrift(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): ("frontmatter" | "body")[] | null {
  const base = baselineHash(concept.frontmatter);
  if (base.kind !== "hash") return null;
  return changedSides(base.hash, conceptHash(concept));
}

// What to do about a content changed without a record, by the side that
// changed (ADR-078): the frontmatter is changed with commands, and a body
// edited by hand is recorded.
function recordAdvice(
  frontmatter: boolean,
  body: boolean,
  requested: boolean,
): string {
  const advice: string[] = [];
  if (frontmatter) {
    advice.push(
      "the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources; a source with a resource or url is recorded with stamp), adaptrace link (dependency keys; it removes supersedes) or adaptrace supersede (adds supersedes), or record it with adaptrace stamp (generated)",
    );
  }
  if (body) {
    advice.push(
      `record the body edited by hand with adaptrace review (--meaning-changed when the meaning changed${requested ? "; --keep-requests to leave its review requests that were not judged" : ""}), or with adaptrace stamp when it was no review`,
    );
  }
  // The frontmatter first: review refuses while it changed without a record.
  return advice.join("; then ");
}

// One issue per document whose content changed after Adaptrace last wrote
// or recorded it, by content_sha256 (hashDrift). A document the hash cannot check is
// left out: validate reports it as missing-content-hash.
export function driftIssues(
  bundle: Bundle,
  only?: readonly Concept[],
): Issue[] {
  const issues: Issue[] = [];
  // Before the bundle is migrated, or with an adaptrace.yml this version
  // does not take, review and stamp refuse it: that comes first.
  for (const concept of only ?? bundle.concepts.values()) {
    // With or without a record: content_sha256 alone tells a change, as
    // one Adaptrace wrote with a review request and no record has it too.
    const sides = hashDrift(concept);
    if (sides === null) continue;
    if (sides.length === 0) continue;
    const first = bundleAdvice(bundle, concept) ?? formAdviceOf(concept);
    const advice = `${first ?? recordCommandsAdvice(concept, sides)}; a generated or verified written by hand leaves content_sha256 as it was`;
    issues.push({
      severity: "warning",
      code: "stale-generated",
      file: concept.path,
      line: 1,
      message: `the content (${sides.map((s) => (s === "frontmatter" ? "frontmatter: title, dependency keys or sources" : s)).join("; ")}) changed after Adaptrace last wrote or recorded it (content_sha256) without a new generated or verified: ${advice}`,
      summary: `the ${sides.join(" and ")} changed after its last record`,
      advice,
      // review refuses a frontmatter changed without a record (ADR-078),
      // and a document never recorded unless the meaning changed: stamp
      // records either as it is.
      ...(first === null
        ? {
            records:
              sides.includes("frontmatter") ||
              latestRecords(concept.frontmatter).length === 0
                ? ["stamp" as const]
                : ["review" as const, "stamp" as const],
          }
        : {}),
    });
  }
  return issues;
}

// How a document changed after its record is recorded, when its bundle
// and its record let review and stamp take it: driftIssues tells first
// what the bundle needs, then a record the entry check refuses (ADR-084),
// each without the commands they refuse.
function recordCommandsAdvice(concept: Concept, sides: string[]): string {
  const frontmatter = sides.includes("frontmatter");
  // review settles every request by default: one not judged is kept with
  // --keep-requests (ADR-089).
  const list = concept.frontmatter.review_requested;
  const requested = Array.isArray(list) && list.length > 0;
  return `${recordAdvice(frontmatter, sides.includes("body"), requested)}; with MCP, ${frontmatter ? "propose_stamp" : `propose_review (meaningChanged when the meaning changed${requested ? "; keepRequests to leave the requests" : ""}) or propose_stamp`}`;
}

// What a document needs from its bundle before it is recorded, or null:
// migrate on the whole bundle before it is migrated (ADR-085), unless its
// hash is a later version's (update Adaptrace), or what its adaptrace.yml
// tells (a newer format, one that cannot be read). The bundle's part is
// read once per bundle (validate runs often); the document's is not.
const bundleAdvices = new WeakMap<Bundle, { advice: string | null }>();
function bundleAdvice(bundle: Bundle, concept: Concept): string | null {
  let cached = bundleAdvices.get(bundle);
  if (cached === undefined) {
    cached = {
      advice: unmigrated(bundle.root)
        ? wholeMigrateAdvice
        : configIssue(bundle),
    };
    bundleAdvices.set(bundle, cached);
  }
  // Before the migration, a later version's hash is still told to update
  // Adaptrace, as the entry check tells it: migrating does not help.
  return cached.advice === wholeMigrateAdvice
    ? (formAdviceOf(concept, true) ?? wholeMigrateAdvice)
    : cached.advice;
}

// The checks on dates, for validate.
function dateIssues(bundle: Bundle): Issue[] {
  return [
    ...missingDateIssues(bundle),
    ...driftIssues(bundle),
    ...missingHashIssues(bundle),
  ];
}

// The recommended keys that documents lack, for validate --strict
// (ADR-057). Drafts and deprecated documents are left out: a draft is
// still being written (a Meeting before the meeting has no occurred_at),
// and a deprecated one is no longer kept up to date.
export function recommendedIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter(
      (c) =>
        c.frontmatter.status !== "draft" &&
        c.frontmatter.status !== "deprecated",
    )
    .flatMap((c) =>
      missingRecommended(
        c.path,
        c.frontmatter,
        false,
        writtenNullKeys(c.frontmatterLines),
      ).map((i) => ({
        ...i,
        line: findLine(c, /^["']?type["']?\s*:/),
      })),
    );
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
// every newest entry has a hash, and one of them is the content now.
export function legacyBaseline(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): boolean {
  const fm = concept.frontmatter;
  if (baselineHash(fm).kind !== "none") return false;
  const newest = newestEntries(fm).map(recordHash);
  if (newest.length === 0 || newest.some((r) => r.kind !== "hash")) {
    return false;
  }
  const now = conceptHash(concept);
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
): boolean {
  const fm = concept.frontmatter;
  const latest = latestRecords(fm);
  const requests = fm.review_requested;
  if (
    latest.length === 0 ||
    baselineHash(fm).kind !== "none" ||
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
  const now = conceptHash(concept);
  return legacy.length === 0 || legacy.some((h) => sameHash(h, now));
}

// The stale-generated issue of `doc` (its content changed after Adaptrace
// last wrote or recorded it, by content_sha256), or undefined.
export function staleGenerated(
  bundle: Bundle,
  doc: Concept,
): Issue | undefined {
  return driftIssues(bundle, [doc]).find((i) => i.code === "stale-generated");
}

// What brings a document the hash cannot check to the rules (ADR-084),
// as the entry check tells it.
function uncheckedAdvice(bundle: Bundle, concept: Concept): string {
  return (
    bundleAdvice(bundle, concept) ?? formAdviceOf(concept) ?? migrateAdvice
  );
}

// Documents the hash cannot check (ADR-064, ADR-086): a record or a review
// request, but no content_sha256 this version reads to tell a change made
// without a record. One of a method a later version wrote is reported too,
// beside unknown-hash-method: nothing checks it in this version. A
// malformed one is left to invalid-content-hash, which tells how to fix it.
export function missingHashIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter((c) => {
      const kind = baselineHash(c.frontmatter).kind;
      return (
        (hasRecord(c) || hasRequests(c.frontmatter)) &&
        (kind === "none" || kind === "unknown-method")
      );
    })
    .map((c) => {
      const unknown = baselineHash(c.frontmatter).kind === "unknown-method";
      const what = unknown
        ? "content_sha256 uses a method this version does not know"
        : "it has no content_sha256 (the hash of the content Adaptrace last wrote or recorded)";
      const advice = uncheckedAdvice(bundle, c);
      return {
        severity: "warning" as const,
        code: "missing-content-hash",
        file: c.path,
        line: 1,
        message: `${what}, so a change made without a record is not checked (${advice})`,
        summary: `${unknown ? "content_sha256 of an unknown method" : "no content_sha256"}, so a change made without a record is not checked`,
        advice,
      };
    });
}

// Whether an issue fails validate --strict (ADR-057): errors, and warnings
// about documents.
// A broken link in a log.md (at any level) does not fail either: log.md is
// a record, and an old entry may link to a document deleted later. Nor does
// a missing occurred_at: the time of a meeting or a call may be unknown, and
// a guess would be worse (ADR-059). missing-resource still fails: ADR-057
// tells to keep referenced files in the repository.
export function failsStrict(issue: Issue): boolean {
  // A method a later version wrote: no edit here clears it.
  if (issue.code === "unknown-hash-method") return false;
  if (
    issue.code === "missing-recommended" &&
    issue.message.startsWith("no 'occurred_at':")
  ) {
    return false;
  }
  // Nor the day of a meeting kept without its time (ADR-062).
  if (
    issue.code === "invalid-datetime" &&
    issue.message.startsWith(DATE_ONLY_OCCURRED_AT)
  ) {
    return false;
  }
  return !(
    issue.code === "broken-link" && posix.basename(issue.file) === "log.md"
  );
}

// What the CLI and MCP validate report: the structure, then the dates
// (and with strict, the recommended keys), in one order by file and line.
export function validateAll(
  bundle: Bundle,
  options: { strict?: boolean } = {},
): Issue[] {
  return [
    ...validate(bundle),
    ...dateIssues(bundle),
    ...(options.strict ? recommendedIssues(bundle) : []),
  ].sort(
    // By code point, not locale: the same order on every machine.
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      (a.line ?? 0) - (b.line ?? 0),
  );
}
