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

// The reason of a document with validate's errors: fixed by hand first,
// whatever a step of migrate says about it.
export const VALIDATE_ERRORS = "validate reports errors in it";

export interface FormIssue {
  path: string;
  // What does not follow the rules, for a person.
  reason: string;
  // Whether adaptrace migrate can fix it without a person: a latest
  // record without a hash, where git shows no change since.
  mechanical: boolean;
  // What brings it to the rules (ADR-084): every advice is told from it,
  // and a test runs each to see the entry check then passes.
  remedy: Remedy;
}

// How a document is brought to the rules. Only migrate writes over a
// document that does not follow them; stamp records one that does.
export type Remedy =
  // A latest record without a hash: migrate adds it (from git, or on the
  // word of --by for a content checked to be as recorded).
  // whole: migrate on the whole bundle, before it is migrated (the date of
  // a generated without at, from git).
  | { kind: "migrate"; whole?: boolean }
  // Every other record or request the rules do not read (no hash, no by,
  // no readable at, a sha256 that is not valid, the legacy timestamp, a
  // review_requested that is not a list): the person reviews the whole
  // document, and migrate --reviewed makes its records anew.
  | { kind: "reviewed" }
  // What no command can fix: validate's errors, a frontmatter that cannot
  // be read or edited safely, the records given for a new document.
  | { kind: "hand"; fix: string }
  // A record a later version wrote: that version reads it.
  | { kind: "update" };

// The form issue of one document, or null, apart from validate's errors.
// `unmigrated`: the bundle is not migrated yet, so migrate on the whole
// bundle still takes dates from git.
function recordIssue(concept: Concept, unmigrated = false): FormIssue | null {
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
        remedy: { kind: "update" },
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
      // A generated with its by and no at, before the bundle is migrated:
      // migrate on the whole bundle dates it from git, which a review
      // with today's date would lose.
      const g = fm.generated as Record<string, unknown> | null | undefined;
      if (
        key === "generated" &&
        unmigrated &&
        g !== null &&
        typeof g === "object" &&
        !Array.isArray(g) &&
        typeof g.by === "string" &&
        g.by.trim() !== "" &&
        g.at === undefined
      ) {
        return {
          path,
          reason: "its generated has no at",
          mechanical: false,
          remedy: { kind: "migrate", whole: true },
        };
      }
      return {
        path,
        reason: `its ${key} has no by, or no at with a time and a UTC offset`,
        mechanical: false,
        remedy: { kind: "reviewed" },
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
        remedy: { kind: "reviewed" },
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
          remedy: { kind: "reviewed" },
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
          remedy: { kind: "reviewed" },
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
        remedy: { kind: "reviewed" },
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
        // migrate's hash step adds the hash only where every latest
        // record lacks one: beside a hashed record at the same time, the
        // review records the content anew.
        remedy: backfillable(fm) ? { kind: "migrate" } : { kind: "reviewed" },
      };
    }
    if (r.kind === "invalid") {
      return {
        path,
        reason: "its latest record has a sha256 that is not valid",
        mechanical: false,
        remedy: { kind: "reviewed" },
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
  options: { errors?: boolean } = {},
): FormIssue[] {
  const wanted = paths === undefined ? null : new Set(paths);
  const errors = new Set(
    options.errors === false
      ? []
      : withErrors(
          bundle,
          paths === undefined ? [...bundle.concepts.keys()] : [...paths],
        ),
  );
  const issues: FormIssue[] = [];
  const notMigrated = unmigrated(bundle.root);
  // A file whose frontmatter cannot be read is no concept: validate
  // reports it, and it is fixed by hand first.
  for (const e of bundle.invalid) {
    if (wanted !== null && !wanted.has(e.path)) continue;
    issues.push({
      path: e.path,
      reason: VALIDATE_ERRORS,
      mechanical: false,
      remedy: { kind: "hand", fix: "fix them first" },
    });
  }
  for (const concept of bundle.concepts.values()) {
    if (wanted !== null && !wanted.has(concept.path)) continue;
    // validate's errors first: they are fixed by hand before anything
    // else, and a record issue would hide them.
    if (errors.has(concept.path)) {
      issues.push({
        path: concept.path,
        reason: VALIDATE_ERRORS,
        mechanical: false,
        remedy: { kind: "hand", fix: "fix them first" },
      });
      continue;
    }
    const issue = recordIssue(concept, notMigrated);
    if (issue !== null) issues.push(issue);
  }
  return issues;
}

// The issue of the document at `path`, or undefined, from one check of
// the whole bundle: for a command that asks about many documents (sync,
// assess), each of which would otherwise validate the bundle again.
const issueMaps = new WeakMap<Bundle, Map<string, FormIssue>>();
export function formIssueOf(
  bundle: Bundle,
  path: string,
): FormIssue | undefined {
  let map = issueMaps.get(bundle);
  if (map === undefined) {
    map = new Map(
      formIssues(bundle, undefined, { errors: false }).map((i) => [i.path, i]),
    );
    issueMaps.set(bundle, map);
  }
  return map.get(path);
}

// The check every command that writes runs first (ADR-082): the bundle
// declares a data format this version reads, and the documents it writes
// follow its rules. `proposed` holds the text of documents not written yet
// (new ones), whose records are checked as they would be. Only adaptrace migrate goes
// without it. null when the command may go on, or why it may not.
export function entryCheck(
  bundle: Bundle,
  paths: readonly string[],
  proposed: readonly { path: string; text: string }[] = [],
): string | null {
  return configIssue(bundle) ?? recordsCheck(bundle, paths, proposed);
}

// The entry check without the bundle's adaptrace.yml: for a preview, which
// writes nothing (new without --write), as extract and meeting show
// theirs.
export function recordsCheck(
  bundle: Bundle,
  paths: readonly string[],
  proposed: readonly { path: string; text: string }[] = [],
): string | null {
  // The records only: validate's errors are each command's to judge, as
  // before ADR-082 (a command that fixes one, or that adds one).
  const issues = formIssues(bundle, paths, { errors: false });
  // A new document's records only: validate's errors in it are the
  // command's to show, with its diff, as a change that would add errors.
  if (proposed.length > 0) {
    const checked = withFiles(bundle, [...proposed]);
    for (const p of proposed) {
      const concept = checked.concepts.get(p.path);
      // A frontmatter that cannot be read has no records to check: it is
      // refused as one.
      if (concept === undefined) {
        issues.push({
          path: p.path,
          reason: "its frontmatter cannot be read",
          mechanical: false,
          remedy: { kind: "hand", fix: "fix its frontmatter" },
        });
        continue;
      }
      const issue = recordIssue(concept);
      // Not in the bundle yet: migrate cannot act on it, and the records
      // given with it are what to change.
      if (issue !== null) {
        issues.push({
          ...issue,
          remedy: {
            kind: "hand",
            fix: "change the records given for it (a new document needs none: adaptrace stamp records it once written)",
          },
        });
      }
    }
  }
  if (issues.length === 0) return null;
  return issues.map((i) => `${i.path}: ${i.reason}: ${adviceOf(i)}`).join("; ");
}

// Whether the bundle at `root` is not migrated yet: no adaptrace.yml, or
// an older format. migrate on the whole bundle dates it from git then.
export function unmigrated(root: string): boolean {
  const config = readConfig(root);
  return (
    config.state === "missing" ||
    (config.state === "ok" && config.format < FORMAT)
  );
}

// Why no document of the bundle may be written, from its adaptrace.yml,
// with what to do; or null. For the entry check, and for what tells a
// command to run (assess, validate), so none points to one that refuses.
export function configIssue(bundle: Bundle): string | null {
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
  return null;
}

// How a document that does not follow the rules of the data format is
// brought to them (ADR-082): what the entry check and validate advise.
// Literals only: drift.ts and stamp.ts import this module in a cycle.
export const reviewedAdvice =
  "review it, then run adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)";

export const wholeMigrateAdvice =
  "run adaptrace migrate on the whole bundle, which takes the date of its generated from git (outside git, it lists what to do)";

export const migrateAdvice =
  "bring it to the rules with adaptrace migrate (adaptrace migrate <document> --by <you> for a content you checked is as recorded, --reviewed for one you reviewed)";

// The advice for an issue, from its remedy alone.
export function adviceOf(issue: { remedy: Remedy }): string {
  const { remedy } = issue;
  switch (remedy.kind) {
    case "migrate":
      return remedy.whole === true ? wholeMigrateAdvice : migrateAdvice;
    case "reviewed":
      return reviewedAdvice;
    case "hand":
      return remedy.fix;
    case "update":
      return "update Adaptrace to the version that wrote it";
  }
}

// The advice for `concept`, or null when it follows the rules (apart from
// validate's errors): for validate's messages.
export function formAdviceOf(
  concept: Concept,
  unmigrated = false,
): string | null {
  const issue = recordIssue(concept, unmigrated);
  return issue === null ? null : adviceOf(issue);
}
