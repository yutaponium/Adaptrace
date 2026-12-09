// Whether documents follow the rules of the data format (ADR-082): the
// form of their records and review requests, not their state. A document
// changed by hand after its record, or with a review request left, still
// follows them; the commands deal with that. A document with no record yet
// (new, written by hand) follows them too: stamp records it.
import { type Bundle, type Concept, withFiles } from "./bundle";
import { CONFIG_FILE, FORMAT, readConfig } from "./config";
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
  // hash stops migrate's hash step too, so it decides what migrate can do.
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
        // As migrate's hash step picks its documents: every latest record a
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

// The check every command that writes runs first (ADR-082): the bundle
// declares a data format this version reads, and the documents it writes
// follow its rules. `proposed` holds the text of documents not written yet
// (new ones), checked as they would be. Only adaptrace migrate goes
// without it. null when the command may go on, or why it may not.
export function entryCheck(
  bundle: Bundle,
  paths: readonly string[],
  proposed: readonly { path: string; text: string }[] = [],
): string | null {
  const config = readConfig(bundle.root);
  if (config.state === "missing") {
    return `the bundle has no ${CONFIG_FILE}, so its documents may follow the rules of an older version: run adaptrace migrate`;
  }
  if (config.state === "invalid") return `${config.message}; fix it by hand`;
  if (config.state === "newer") {
    return `${CONFIG_FILE} has format ${config.format}, newer than ${FORMAT} of this version: update Adaptrace`;
  }
  if (config.format < FORMAT) {
    return `${CONFIG_FILE} has format ${config.format}, older than ${FORMAT} of this version: run adaptrace migrate`;
  }
  const checked =
    proposed.length === 0 ? bundle : withFiles(bundle, [...proposed]);
  const issues = formIssues(checked, [
    ...new Set([...paths, ...proposed.map((p) => p.path)]),
  ]);
  if (issues.length === 0) return null;
  return `${issues.map((i) => `${i.path}: ${i.reason}`).join("; ")}; ${refusalAdvice}`;
}

// How a document that does not follow the rules of the data format is
// brought to them (ADR-082): what the entry check and validate advise.
// Literals only: drift.ts and stamp.ts import this module in a cycle.
export const migrateAdvice =
  "bring it to the rules with adaptrace migrate (adaptrace migrate <document> --by <you> for a content you checked is as recorded, --reviewed for one you reviewed)";

// What to do with a document the entry check refuses, whatever made it so.
export const refusalAdvice = `fix validate's errors, or ${migrateAdvice}`;
