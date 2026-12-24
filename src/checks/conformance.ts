// Whether documents follow the rules of the data format (ADR-082): the
// form of their records and review requests, not their state. A document
// changed by hand after its record, or with a review request left, still
// follows them; the commands deal with that. A document with no record yet
// (new, written by hand) follows them too: stamp records it.

import { type Bundle, type Concept, withFiles } from "../core/bundle";
import {
  type BundleConfig,
  configProblem,
  notMigrated,
  readConfig,
} from "../core/config";
import { buildGraph } from "../core/graph";
import {
  BASELINE_KEY,
  baselineHash,
  contentShapeProblem,
  HASH_METHOD,
  type HashMethod,
  hashable,
  OLDER_METHOD,
  recordHash,
  safeBaseline,
} from "../core/hash";
import { reviewRequests } from "../core/history";
import {
  backfillable,
  hasRequests,
  latestRecords,
  legacyBaseline,
  newestEntries,
  wellFormedRecord,
} from "../core/record-read";
import { migrateBundleCommand, migrateReviewedCommand } from "./next-command";
import { type Failure, type Refusal, refusal, why } from "./refusal";
import { validate } from "./validate";

// The reason of a document with validate's errors: fixed by hand first,
// whatever a step of migrate says about it.
export const VALIDATE_ERRORS = "validate reports errors in it";

export interface FormIssue {
  path: string;
  // What does not follow the rules, for a person.
  reason: string;
  // What brings it to the rules (ADR-084): every advice is told from it,
  // and a test runs each to see the entry check then passes.
  remedy: Remedy;
}

// How a document is brought to the rules. Only migrate writes over a
// document that does not follow them; stamp records one that does.
export type Remedy =
  // A latest record without a hash, in a migrated bundle: migrate adds it
  // on the word of --by for a content checked to be as recorded, or the
  // person reviews it (ADR-085).
  // whole: any issue before the bundle is migrated: migrate on the whole
  // bundle takes dates and hashes from git first.
  | { kind: "migrate"; whole?: boolean }
  // Every other record or request the rules do not read (no hash, no by,
  // no readable at, a sha256 that is not valid, the legacy timestamp, a
  // review_requested that is not a list): the person reviews the whole
  // document, and migrate --reviewed makes its records anew.
  | { kind: "reviewed" }
  // What no command can fix: validate's errors, a frontmatter that cannot
  // be read or edited safely, the records given for a new document.
  | { kind: "hand"; fix: string }
  // A hash an earlier version wrote, in a bundle of this format: migrate on
  // the whole bundle writes it anew (ADR-149).
  | { kind: "older" }
  // A record a later version wrote: that version reads it.
  | { kind: "update" };

// The form issue of one document, or null, apart from validate's errors,
// as in a migrated bundle. The sha256 of a record or review request (what
// versions before ADR-086 wrote) is not read: content_sha256 holds the
// hash.
function recordIssue(concept: Concept, method = HASH_METHOD): FormIssue | null {
  const issue = recordIssueOf(concept, method);
  // Content keys outside the simple forms get no hash (ADR-091): a
  // review or migrate would be refused, so the shape is fixed by hand
  // first, as validate shows. A later version's hash is told as it is.
  if (
    issue !== null &&
    issue.remedy.kind !== "update" &&
    issue.remedy.kind !== "older" &&
    !hashable(
      [...concept.frontmatterLines, ""].join("\n") + concept.body,
      method,
    )
  ) {
    const shape = contentShapeProblem(
      concept.frontmatterLines.slice(1, -1),
      concept.frontmatter,
      method,
    );
    return {
      path: concept.path,
      reason: `${issue.reason}, and its content keys are not in the simple forms (non-json-content)`,
      remedy: {
        kind: "hand",
        fix:
          issue.remedy.kind === "hand"
            ? `fix the content keys by hand (${shape}); also ${issue.remedy.fix}`
            : `fix the content keys by hand (${shape}), then follow the advice for the rest`,
      },
    };
  }
  return issue;
}

function recordIssueOf(concept: Concept, method: HashMethod): FormIssue | null {
  const fm = concept.frontmatter;
  const path = concept.path;
  const base = baselineHash(fm, method);
  // A later version's hash first: nothing here may record over it,
  // whatever else the document has.
  if (base.kind === "unknown-method") {
    return {
      path,
      reason: "it has a hash of a method a later version wrote",
      remedy: { kind: "update" },
    };
  }
  // One a merge brought in: nothing is recorded beside it either.
  if (base.kind === "older-method") {
    return { path, reason: OLDER_METHOD, remedy: { kind: "older" } };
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
        remedy: { kind: "reviewed" },
      };
    }
  }
  const requests = fm.review_requested;
  const requested = requests !== undefined && requests !== null;
  if (requested) {
    if (!Array.isArray(requests)) {
      return {
        path,
        reason: "review_requested is not a list",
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
          remedy: { kind: "reviewed" },
        };
      }
    }
  }
  const latest = latestRecords(fm);
  if (latest.some((e) => typeof e === "string")) {
    return {
      path,
      reason: "its latest record is the legacy timestamp, without by or a hash",
      remedy: { kind: "reviewed" },
    };
  }
  if (base.kind === "invalid") {
    return {
      path,
      reason: `its ${BASELINE_KEY} is not valid`,
      remedy: { kind: "reviewed" },
    };
  }
  // A record or a request, but no hash of the content Adaptrace last wrote
  // or recorded: nothing tells a change made without a record. With a
  // request left, a rewrite nobody reviewed may be in the content: the
  // review records it anew; otherwise the person's word that the content
  // is as recorded adds it, as migrate's hash step does (backfillable).
  // The sha256 an earlier version wrote in the newest entries, when there
  // is no content_sha256 yet: one of a method this version does not know
  // is a later version's; one that cannot be read, a person reviews.
  if (base.kind === "none") {
    const legacy = newestEntries(fm).map(recordHash);
    if (legacy.some((r) => r.kind === "unknown-method")) {
      return {
        path,
        reason:
          "the sha256 in its newest record is of a method this version does not know",
        remedy: { kind: "update" },
      };
    }
    if (legacy.some((r) => r.kind === "invalid")) {
      return {
        path,
        reason: "the sha256 in its newest record is not valid",
        remedy: { kind: "reviewed" },
      };
    }
    // One that matches the content now: migrate on the whole bundle adds
    // content_sha256 from it, with no one's word or review (ADR-086), as
    // planBaselines decides it, where it can be written safely.
    const text = [...concept.frontmatterLines, ""].join("\n") + concept.body;
    if (
      legacyBaseline(concept, method) &&
      safeBaseline(text, path, method) === null
    ) {
      return {
        path,
        reason: `${BASELINE_KEY} cannot be written safely (a comment, a quoted key or another form the edit would change)`,
        remedy: {
          kind: "hand",
          fix: "fix that form of the frontmatter by hand (never write a hash), then run adaptrace migrate on the whole bundle",
        },
      };
    }
    if (legacyBaseline(concept, method)) {
      return {
        path,
        reason: `it has no ${BASELINE_KEY}, which the sha256 in its newest record gives`,
        remedy: { kind: "migrate", whole: true },
      };
    }
  }
  if (base.kind === "none" && (latest.length > 0 || hasRequests(fm))) {
    return {
      path,
      reason: `it has no ${BASELINE_KEY} (the hash of the content Adaptrace last wrote or recorded)`,
      remedy: backfillable(concept, method)
        ? { kind: "migrate" }
        : { kind: "reviewed" },
    };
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
  // migrated: the issues as they are once the bundle is migrated, for
  // migrate's own plan, which declares the format as it writes.
  // method: the one the hashes of the format it reads are written by.
  options: {
    errors?: boolean;
    migrated?: boolean;
    method?: HashMethod;
  } = {},
): FormIssue[] {
  const wanted = paths === undefined ? null : new Set(paths);
  const errors =
    options.errors === false ? new Map<string, string[]>() : errorsIn(bundle);
  const issues: FormIssue[] = [];
  const notMigrated = options.migrated !== true && unmigrated(bundle.root);
  // A file whose frontmatter cannot be read is no concept: validate
  // reports it, and it is fixed by hand first.
  for (const e of bundle.invalid) {
    if (wanted !== null && !wanted.has(e.path)) continue;
    issues.push({
      path: e.path,
      reason: VALIDATE_ERRORS,
      remedy: { kind: "hand", fix: fixErrors([e.message]) },
    });
  }
  for (const concept of bundle.concepts.values()) {
    if (wanted !== null && !wanted.has(concept.path)) continue;
    // validate's errors first: they are fixed by hand before anything
    // else, and a record issue would hide them.
    const found = errors.get(concept.path);
    if (found !== undefined) {
      issues.push({
        path: concept.path,
        reason: VALIDATE_ERRORS,
        remedy: { kind: "hand", fix: fixErrors(found) },
      });
      continue;
    }
    const issue = recordIssue(concept, options.method);
    if (issue !== null)
      issues.push(notMigrated ? beforeMigration(issue) : issue);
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
// A document to be created, checked before it is: made from the command
// line or a tool's input ("given"), or drafted by an LLM ("draft").
export interface Proposed {
  path: string;
  text: string;
  from?: "given" | "draft";
}

export function entryCheck(
  bundle: Bundle,
  paths: readonly string[],
  proposed: readonly Proposed[] = [],
): Failure | null {
  return configRefusal(bundle) ?? recordsCheck(bundle, paths, proposed);
}

// The code and the action of a document's issue (ADR-107), from its
// remedy, as its advice is (ADR-084).
export function refusalOf(root: string, issue: FormIssue): Refusal {
  const { remedy } = issue;
  const message = `${issue.path}: ${issue.reason}: ${adviceOf(issue)}`;
  const { path } = issue;
  switch (remedy.kind) {
    case "migrate":
      return remedy.whole === true
        ? refusal(
            "bundle-not-migrated",
            path,
            message,
            migrateBundleCommand(root),
          )
        : // Two ways, by what the person finds: --by on their word that
          // the content is as recorded, or --reviewed after a review.
          // The message tells both; neither is the one next command.
          refusal("record-without-hash", path, message);
    case "reviewed":
      return refusal(
        "record-to-review",
        path,
        message,
        migrateReviewedCommand(root, path),
      );
    case "hand":
      return refusal("record-to-fix", path, message);
    case "older":
      return refusal(
        "older-hash-method",
        path,
        message,
        migrateBundleCommand(root),
      );
    case "update":
      return refusal("record-from-later-version", path, message);
  }
}

// The entry check without the bundle's adaptrace.yml: for a preview, which
// writes nothing (new without --write), as extract and meeting show
// theirs.
export function recordsCheck(
  bundle: Bundle,
  paths: readonly string[],
  proposed: readonly Proposed[] = [],
): Failure | null {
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
  // A document not written yet has no file to fix: what to change is
  // the values given for it, or the draft (ADR-107).
  const from = new Map(proposed.map((p) => [p.path, p.from ?? "given"]));
  const refusals = issues.map((i) => {
    const source = from.get(i.path);
    if (source === undefined) return refusalOf(bundle.root, i);
    // The records of a draft are Adaptrace's: no one gave them.
    const advice =
      source === "draft"
        ? "run it again, or write the document by hand"
        : adviceOf(i);
    return refusal(
      source === "draft" ? "draft-record-invalid" : "invalid-record-given",
      i.path,
      `${i.path}: ${i.reason}: ${advice}`,
    );
  });
  return { error: refusals.map((r) => r.message).join("; "), refusals };
}

// Whether the bundle at `root` is not migrated yet: no adaptrace.yml, or
// an older format. migrate on the whole bundle dates it from git then.
export function unmigrated(root: string): boolean {
  return notMigrated(readConfig(root));
}

// configIssue as a refusal (ADR-107).
export function configRefusal(bundle: Bundle): Failure | null {
  return configRefusalOf(bundle.root, readConfig(bundle.root));
}

// The refusal for the settings `config` of the bundle at `root`, or null:
// for the commands that write documents and those that write beside them.
export function configRefusalOf(
  root: string,
  config: BundleConfig,
): Failure | null {
  const command = notMigrated(config) ? migrateBundleCommand(root) : null;
  const problem = configProblem(config, command ?? "");
  if (problem === null) return null;
  return { ...why(problem.code, null, command), error: problem.message };
}

// The refusal for a bundle of another data format, or of none, or null: for
// every command and tool that opens a bundle, reading ones too (ADR-141).
// This version would read its keys by the wrong rules and show no problem.
// `older` lets one that is not migrated yet pass: for what brings it here, or
// reads no key that changed. A setting that does not read is left to the
// commands that need it.
export function formatRefusal(root: string, older = false): Failure | null {
  const config = readConfig(root);
  return config.state === "newer" || (!older && notMigrated(config))
    ? configRefusalOf(root, config)
    : null;
}

// Why no document of the bundle may be written, from its adaptrace.yml,
// with what to do; or null. For the entry check, and for what tells a
// command to run (assess, validate), so none points to one that refuses.
export function configIssue(bundle: Bundle): string | null {
  return configRefusal(bundle)?.error ?? null;
}

// How a document that does not follow the rules of the data format is
// brought to them (ADR-082): what the entry check and validate advise.
// Literals only: drift.ts and stamp.ts import this module in a cycle.
export const reviewedAdvice =
  "review it, then run adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)";

export const wholeMigrateAdvice =
  "run adaptrace migrate on the whole bundle first, which takes dates and hashes from git (outside git, with --no-git), then follow what it lists";

export const migrateAdvice =
  "if you checked that its content is as its record records, add the hash with adaptrace migrate <document> --by <you>; otherwise review it, then run adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)";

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
    case "older":
      return olderAdvice;
    case "update":
      return "update Adaptrace to the version that wrote it";
  }
}

export const olderAdvice =
  "run adaptrace migrate on the whole bundle; where its content changed after its record, record that first with adaptrace migrate <document> --stamp or --reviewed";

// The advice for `concept`, or null when it follows the rules (apart from
// validate's errors): for validate's messages.
export function formAdviceOf(
  concept: Concept,
  notMigrated = false,
): string | null {
  const issue = recordIssue(concept);
  if (issue === null) return null;
  return adviceOf(notMigrated ? beforeMigration(issue) : issue);
}

// An issue in a bundle not migrated yet (ADR-085): migrate on the whole
// bundle comes first, whatever the issue, as it takes dates and hashes
// from git that a record made now would lose. A later version's hash is
// still read by that version.
function beforeMigration(issue: FormIssue): FormIssue {
  return issue.remedy.kind === "update"
    ? issue
    : { ...issue, remedy: { kind: "migrate", whole: true } };
}

// The documents among `paths` that validate reports an error for: they
// are fixed first, as new does. A dependency whose document is
// gone is not: the record comes first, and link removes it after (it
// refuses a document changed without a record), as review records it.
export function withErrors(bundle: Bundle, paths: string[]): string[] {
  const errors = errorsIn(bundle);
  return paths.filter((p) => errors.has(p));
}

// The errors themselves are told, as validate opens no bundle of an earlier
// format.
export const fixErrors = (messages: readonly string[]) =>
  `fix them first: ${messages.join("; ")}`;

// What those errors are, by document.
export function errorsIn(bundle: Bundle): Map<string, string[]> {
  const errors = new Map<string, string[]>();
  const add = (path: string, message: string) =>
    errors.set(path, [...(errors.get(path) ?? []), message]);
  const issues = validate(bundle).filter((i) => i.severity === "error");
  for (const i of issues) {
    if (i.code !== "dependency-target") add(i.file, i.message);
  }
  // Other dependency-target errors (a URL, a path outside the bundle, a
  // file that is not a document) still stop it.
  const wrong = new Set(
    buildGraph(bundle).unresolved.flatMap((u) =>
      u.kind !== "references" && u.reason !== "missing" ? [u.from] : [],
    ),
  );
  for (const path of wrong) {
    const told = issues.filter(
      (i) => i.file === path && i.code === "dependency-target",
    );
    if (told.length === 0 && !errors.has(path)) {
      add(path, "a dependency is not a document");
    }
    for (const i of told) add(path, i.message);
  }
  return errors;
}
