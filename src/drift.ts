// Checks on dates that validate adds to the structural ones (ADR-029):
// documents with no date, and content changed without a new date, told by
// the hash in the latest record (ADR-064). A document without one is not
// checked, and validate says so (v3.0.0). git is read only by stamp
// --backfill (src/backfill.ts), migrate-dates and assess.

import { posix } from "node:path";
import { type Bundle, type Concept, findLine } from "./bundle";
import { type Frontmatter, parseDocument } from "./frontmatter";
import {
  type ContentHash,
  changedSides,
  conceptHash,
  recordHash,
  sameHash,
} from "./hash";
import { hasContentDate } from "./history";
import { missingRecommended } from "./propose";
import { DATETIME, writtenNullKeys } from "./schema";
import { CLOCK_AHEAD_MS, isoSeconds, timeOf } from "./stamps";
import { DATE_ONLY_OCCURRED_AT, type Issue, validate } from "./validate";

// Documents with no date for their content (a readable generated.at or
// timestamp). impact, stale and progress cannot compare them, or, with only
// verified, use the first review for the content. migrate-dates writes one.
export function missingDateIssues(bundle: Bundle): Issue[] {
  return (
    [...bundle.concepts.values()]
      // Not when validate already warns about generated (invalid-generated,
      // or invalid-datetime for an at it cannot read): a person fixes those.
      .filter((c) => !hasContentDate(c) && !generatedWarned(c))
      .map((c) => ({
        severity: "warning" as const,
        code: "missing-generated",
        file: c.path,
        line: 1,
        message:
          "no readable 'generated.at' with the date of the content, so it cannot be compared (for a bundle dated by git, run 'adaptrace migrate-dates' once)",
      }))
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

// `stamp` for a new record of a document: one second after its latest
// record when that is not earlier (a record given a later --at, or a
// clock a little ahead elsewhere), so the new record is the only latest
// one and its hash is the one compared. Only within the 10 minutes --at
// allows ahead: a date further on is a mistake, fixed by hand, and the
// stamp stays now rather than carry it on.

export function notBeforeLatest<T extends { at: string }>(
  stamp: T,
  doc: Frontmatter | string | null,
): T {
  const fm =
    typeof doc === "string"
      ? (() => {
          const p = parseDocument(doc);
          return p.ok ? p.frontmatter : null;
        })()
      : doc;
  if (fm === null) return stamp;
  const at = latestRecords(fm)
    .map((e) =>
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : e,
    )
    .find((v): v is string => typeof v === "string" && DATETIME.test(v));
  if (at === undefined) return stamp;
  const latest = new Date(at).getTime();
  if (
    latest < new Date(stamp.at).getTime() ||
    latest > Date.now() + CLOCK_AHEAD_MS
  ) {
    return stamp;
  }
  return {
    ...stamp,
    at: isoSeconds(latest + 1000),
  };
}

// The hash check of one document (ADR-064, ADR-070). Null when the hash
// cannot settle it, and the document is not checked: no latest record has
// a hash this version reads, or the content differs from it while a review
// request written before hashes (without one) may explain the change.
// Otherwise the sides changed since the latest record, empty when none:
// the content is the latest record's, or a review request's (Adaptrace
// rewrote it, and nobody changed it since).
export function hashDrift(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): ("frontmatter" | "body")[] | null {
  const recorded: ContentHash[] = [];
  // A latest record without a hash this version reads, beside one with:
  // the content may be what that one recorded, which cannot be told.
  let unread = false;
  for (const entry of latestRecords(concept.frontmatter)) {
    const r = recordHash(entry);
    if (r.kind === "hash") recorded.push(r.hash);
    else unread = true;
  }
  const first = recorded[0];
  if (first === undefined) return null;
  const now = conceptHash(concept);
  if (recorded.some((h) => sameHash(h, now))) return [];
  const requests = concept.frontmatter.review_requested;
  let unhashed = unread;
  for (const entry of Array.isArray(requests) ? requests : []) {
    const r = recordHash(entry);
    if (r.kind === "hash" && sameHash(r.hash, now)) return [];
    if (r.kind !== "hash") unhashed = true;
  }
  if (unhashed) return null;
  // The sides changed since the nearest record: against a request, a
  // rewrite by supersede is not reported as a change of the frontmatter.
  let fewest = changedSides(first, now);
  for (const entry of Array.isArray(requests) ? requests : []) {
    const r = recordHash(entry);
    if (r.kind !== "hash") continue;
    const sides = changedSides(r.hash, now);
    if (sides.length < fewest.length) fewest = sides;
  }
  for (const h of recorded) {
    const sides = changedSides(h, now);
    if (sides.length < fewest.length) fewest = sides;
  }
  return fewest;
}

// What to do about a content changed without a record, by the side that
// changed (ADR-078): the frontmatter is changed with commands, and a body
// edited by hand is recorded.
function recordAdvice(frontmatter: boolean, body: boolean): string {
  const advice: string[] = [];
  if (frontmatter) {
    advice.push(
      "the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources; a source with a resource or url is recorded with stamp), adaptrace link (dependency keys) or adaptrace supersede (supersedes), or record it with adaptrace stamp (generated)",
    );
  }
  if (body) {
    advice.push(
      "record the body edited by hand with adaptrace review (--meaning-changed when the meaning changed) or adaptrace stamp (--verified when it was only wording)",
    );
  }
  // The frontmatter first: review refuses while it changed without a record.
  return advice.join("; then ");
}

// One issue per document whose content changed after its last record, by
// the hash in that record (hashDrift). A document the hash cannot check is
// left out: validate reports it as missing-content-hash.
export function driftIssues(
  bundle: Bundle,
  only?: readonly Concept[],
): Issue[] {
  const issues: Issue[] = [];
  for (const concept of only ?? bundle.concepts.values()) {
    // A document without any record is reported as missing-generated.
    if (!hasRecord(concept)) continue;
    const sides = hashDrift(concept);
    if (sides === null) continue;
    if (sides.length === 0) continue;
    issues.push({
      severity: "warning",
      code: "stale-generated",
      file: concept.path,
      line: 1,
      message: `the content (${sides.map((s) => (s === "frontmatter" ? "frontmatter: title, dependency keys or sources" : s)).join("; ")}) changed after the last record (its sha256) without a new generated or verified: ${recordAdvice(sides.includes("frontmatter"), sides.includes("body"))}; with MCP, ${sides.includes("frontmatter") ? "propose_stamp" : "propose_review (meaningChanged when the meaning changed) or propose_stamp"}; a generated or verified written by hand keeps the old sha256`,
    });
  }
  return issues;
}

// Why a command cannot write a new record over `concept` (v3.0.0), or
// null: it has a record, but no hash to tell whether its content changed
// after it, and a new record would take such a change as recorded.
// `then` is what to run after.
export function uncheckedError(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
  then: string,
): string | null {
  // No record with a time it can read (a date-only generated.at): no
  // latest record to compare with, as for a document without a record.
  // validate reports the time, and supersede writes a readable one over it.
  if (
    !hasRecord(concept as Concept) ||
    latestRecords(concept.frontmatter).length === 0 ||
    hashDrift(concept) !== null
  ) {
    return null;
  }
  return `${concept.path}: its latest record or a review request has no hash, so a change made without a record cannot be told; ${uncheckedAdvice(concept.frontmatter)}, then ${then}`;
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

// Whether `fm` has a review request without a hash this version reads (or
// review_requested written as no list): nothing tells what changed since.
export function unhashedRequest(fm: Frontmatter): boolean {
  const requests = fm.review_requested;
  return (
    requests !== undefined &&
    requests !== null &&
    (!Array.isArray(requests) ||
      requests.some((e) => recordHash(e).kind !== "hash"))
  );
}

// Whether stamp --backfill can add the hash to `fm`, as planBackfill picks
// its documents: every latest record is a mapping without a hash (not the
// legacy timestamp, nor one of a method a later version wrote), and every
// review request has one.
export function backfillable(fm: Frontmatter): boolean {
  const latest = latestRecords(fm);
  return (
    latest.length > 0 &&
    !unhashedRequest(fm) &&
    latest.every(
      (e) =>
        e !== null && typeof e === "object" && recordHash(e).kind === "none",
    )
  );
}

// The stale-generated issue of `doc` (its content changed after its latest
// record, by the hash), or undefined.
export function staleGenerated(
  bundle: Bundle,
  doc: Concept,
): Issue | undefined {
  return driftIssues(bundle, [doc]).find((i) => i.code === "stale-generated");
}

// What to run so that a document the hash cannot check can be checked:
// stamp --backfill adds a hash only where every latest record is a mapping
// without one and every review request has one (as planBackfill picks its
// documents); otherwise the content is recorded with stamp, or a request
// without a hash settled with a review of the whole document.
function uncheckedAdvice(fm: Frontmatter): string {
  const latest = latestRecords(fm);
  if (latest.some((e) => recordHash(e).kind === "unknown-method")) {
    return "update Adaptrace, or record it with adaptrace stamp";
  }
  if (backfillable(fm)) {
    return "adaptrace stamp --backfill adds the hash when git shows no missed update (name the document with --by <you> when you just wrote it with the time of its source); otherwise record it with adaptrace stamp";
  }
  if (latest.some((e) => typeof e !== "object")) {
    return "record it with adaptrace stamp, which writes generated with the hash";
  }
  // settle and review read only a list of requests: fixed by hand first.
  const requests = fm.review_requested;
  if (requests !== undefined && requests !== null && !Array.isArray(requests)) {
    return "fix review_requested by hand first (it is not a list)";
  }
  // settle waits for a draft's approval; review settles its requests.
  if (unhashedRequest(fm) && fm.status === "draft") {
    return "record it with adaptrace stamp, then settle its requests with adaptrace review";
  }
  return unhashedRequest(fm)
    ? "review it, record it with adaptrace stamp (--verified for a wording fix), then settle its requests with adaptrace settle"
    : "record it with adaptrace stamp (--verified for a wording fix)";
}

// Documents the hash cannot check (ADR-064, v3.0.0): a record, but no
// latest record or review request with a hash this version reads to tell a
// change made without a record. A document whose latest records all use a
// method a later version wrote is reported too, beside unknown-hash-method:
// nothing checks it in this version.
export function missingHashIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter((c) => {
      const latest = latestRecords(c.frontmatter);
      return (
        latest.length > 0 &&
        // Left to invalid-content-hash, which tells how to fix it.
        !latest.some((e) => recordHash(e).kind === "invalid") &&
        hashDrift(c) === null
      );
    })
    .map((c) => {
      const latest = latestRecords(c.frontmatter);
      const what = latest.some((e) => recordHash(e).kind === "unknown-method")
        ? "the latest record has a sha256 of a method this version does not know"
        : latest.some((e) => typeof e !== "object")
          ? "the latest record is the legacy timestamp, with no sha256"
          : latest.every((e) => recordHash(e).kind === "none")
            ? "the latest record (generated or verified) has no sha256"
            : "a review request or a latest record has no sha256 this version reads, and the content differs from the ones that have one";
      return {
        severity: "warning" as const,
        code: "missing-content-hash",
        file: c.path,
        line: 1,
        message: `${what}, so a change made without a record is not checked (${uncheckedAdvice(c.frontmatter)})`,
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
