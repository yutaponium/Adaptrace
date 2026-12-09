// Whether documents follow the rules of the data format (ADR-082): the
// form of their records and review requests, not their state. A document
// changed by hand after its record, or with a review request left, still
// follows them; the commands deal with that. A document with no record yet
// (new, written by hand) follows them too: stamp records it.
import type { Bundle, Concept } from "./bundle";
import { backfillable, latestRecords, wellFormedRecord } from "./drift";
import { recordHash } from "./hash";
import { reviewRequests } from "./history";
import { withErrors } from "./stamp";

export interface FormIssue {
  path: string;
  // What does not follow the rules, for a person.
  reason: string;
  // Whether adaptrace migrate can fix it without a person: a latest
  // record without a hash, where git shows no change since.
  mechanical: boolean;
}

// The form issue of one document, or null, apart from validate's errors.
function recordIssue(concept: Concept): FormIssue | null {
  const fm = concept.frontmatter;
  const path = concept.path;
  // A later version's hash first, anywhere: nothing here may record over
  // it, whatever else the document has.
  // A single request written by hand as a mapping counts as one entry.
  const r = fm.review_requested;
  const listed = Array.isArray(r)
    ? r
    : r !== null && typeof r === "object"
      ? [r]
      : [];
  for (const entry of [...latestRecords(fm), ...listed]) {
    if (recordHash(entry).kind === "unknown-method") {
      return {
        path,
        reason: "it has a hash of a method a later version wrote",
        mechanical: false,
      };
    }
  }
  // Every record entry, latest or not, in the form the commands read: one
  // without by, or with an at that has no time or UTC offset, is not
  // read as a record at all.
  const v = fm.verified;
  for (const [key, entries] of [
    ["generated", fm.generated === undefined ? [] : [fm.generated]],
    ["verified", Array.isArray(v) ? v : v === undefined ? [] : [v]],
  ] as const) {
    if (entries.some((e) => !wellFormedRecord(e))) {
      return {
        path,
        reason: `its ${key} has no by, or no at with a time and a UTC offset`,
        mechanical: false,
      };
    }
  }
  // The review requests before the latest records: a request without a
  // hash stops stamp --backfill too, so it decides what migrate can do.
  const requests = fm.review_requested;
  if (requests !== undefined && requests !== null) {
    if (!Array.isArray(requests)) {
      return {
        path,
        reason: "review_requested is not a list",
        mechanical: false,
      };
    }
    for (const entry of requests) {
      if (
        reviewRequests({ frontmatter: { review_requested: [entry] } })
          .length !== 1
      ) {
        return {
          path,
          reason:
            "it has a review request that cannot be read (no by, or an at without a UTC offset, for example)",
          mechanical: false,
        };
      }
      const r = recordHash(entry);
      if (r.kind !== "hash") {
        return {
          path,
          reason:
            r.kind === "none"
              ? "it has a review request without a hash (written before hashes)"
              : "it has a review request with a sha256 that is not valid",
          mechanical: false,
        };
      }
    }
  }
  for (const entry of latestRecords(fm)) {
    if (typeof entry === "string") {
      return {
        path,
        reason:
          "its latest record is the legacy timestamp, without by or a hash",
        mechanical: false,
      };
    }
    const r = recordHash(entry);
    if (r.kind === "none") {
      return {
        path,
        reason: "its latest record has no hash",
        // As stamp --backfill picks its documents: every latest record a
        // mapping without a hash.
        mechanical: backfillable(fm),
      };
    }
    if (r.kind === "invalid") {
      return {
        path,
        reason: "its latest record has a sha256 that is not valid",
        mechanical: false,
      };
    }
  }
  return null;
}

// The documents among `paths` (all when omitted) that do not follow the
// rules: their records and requests, then validate's errors. A dependency
// whose document is gone is not one: link removes it, as the record
// commands leave it (withErrors).
export function formIssues(
  bundle: Bundle,
  paths?: readonly string[],
): FormIssue[] {
  const wanted = paths === undefined ? null : new Set(paths);
  const errors = new Set(
    withErrors(
      bundle,
      paths === undefined ? [...bundle.concepts.keys()] : [...paths],
    ),
  );
  const issues: FormIssue[] = [];
  // A file whose frontmatter cannot be read is no concept: validate
  // reports it, and it is fixed by hand first.
  for (const e of bundle.invalid) {
    if (wanted !== null && !wanted.has(e.path)) continue;
    issues.push({
      path: e.path,
      reason: "validate reports errors in it",
      mechanical: false,
    });
  }
  for (const concept of bundle.concepts.values()) {
    if (wanted !== null && !wanted.has(concept.path)) continue;
    // validate's errors first: they are fixed by hand before anything
    // else, and a record issue would hide them.
    if (errors.has(concept.path)) {
      issues.push({
        path: concept.path,
        reason: "validate reports errors in it",
        mechanical: false,
      });
      continue;
    }
    const issue = recordIssue(concept);
    if (issue !== null) issues.push(issue);
  }
  return issues;
}
