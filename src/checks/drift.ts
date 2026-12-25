// Checks on dates that validate adds to the structural ones (ADR-029):
// documents with no date, and content changed without a new date, told by
// content_sha256 (ADR-064, ADR-086). A document without one is not
// checked, and validate says so (v3.0.0). git is read only by migrate
// (src/records/migrate/) and assess.

import { posix } from "node:path";
import { type Bundle, type Concept, findLine } from "../core/bundle";
import { baselineHash, changedSides, conceptHash } from "../core/hash";
import { hasContentDate } from "../core/history";
import { isDraft, isRetired, lifecycle } from "../core/lifecycle";
import { hasRequests, latestRecords } from "../core/record-read";
import { DATETIME, writtenNullKeys } from "../core/schema";
import { judge } from "./actions";
import {
  configIssue,
  formAdviceOf,
  migrateAdvice,
  unmigrated,
  wholeMigrateAdvice,
} from "./conformance";
import { agreementIssues, NO_AGREEMENT } from "./lifecycle-check";
import { missingRecommended } from "./recommended";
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
        const { records, instead } =
          first === null
            ? recordsOf(bundle, c, ["stamp"], [])
            : { records: [], instead: null };
        const advice = first ?? instead ?? "record it with 'adaptrace stamp'";
        return {
          severity: "warning" as const,
          code: "missing-generated",
          file: c.path,
          line: 1,
          message: `${summary} (${advice})`,
          summary,
          advice,
          // Never recorded: review takes no document without a record.
          ...(records.length > 0 ? { records } : {}),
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

// The commands of `wanted` that record the document as it is, or, when its
// phase allows none of them, why and what to do instead (ADR-134): none is
// advised that would refuse it.
function recordsOf(
  bundle: Bundle,
  { path }: Concept,
  wanted: readonly ("review" | "stamp")[],
  sides: readonly ("frontmatter" | "body")[],
): { records: ("review" | "stamp")[]; instead: string | null } {
  const bodyChanged = sides.includes("body");
  const frontmatterChanged = sides.includes("frontmatter");
  const lc = lifecycle(bundle);
  const refusals = new Map(
    wanted.map((command) => [
      command,
      (command === "review"
        ? judge(lc, path, "review", { bodyChanged, frontmatterChanged })
        : judge(lc, path, "stamp", { bodyChanged })
      ).refusal,
    ]),
  );
  const records = wanted.filter((c) => refusals.get(c) === undefined);
  const why = [...refusals.values()][0]?.message.replace(`${path}: `, "it ");
  return { records, instead: records.length > 0 ? null : (why ?? null) };
}

function hasRecord(concept: Concept): boolean {
  const fm = concept.frontmatter;
  return (
    fm.generated !== undefined ||
    fm.timestamp !== undefined ||
    fm.verified !== undefined
  );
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
      "the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources; a source with a resource or url is recorded with stamp), adaptrace link (dependency keys), or record it with adaptrace stamp (generated)",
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
    // review refuses a frontmatter changed without a record (ADR-078), and
    // a document never recorded unless the meaning changed: stamp records
    // either as it is.
    const { records, instead } =
      first === null
        ? recordsOf(
            bundle,
            concept,
            sides.includes("frontmatter") ||
              latestRecords(concept.frontmatter).length === 0
              ? ["stamp"]
              : ["review", "stamp"],
            sides,
          )
        : { records: [], instead: null };
    const how =
      first ??
      (instead === null
        ? recordCommandsAdvice(concept, sides)
        : `put it back as it was recorded, from git for example; ${instead}`);
    const advice = `${how}; a generated or verified written by hand leaves content_sha256 as it was`;
    issues.push({
      severity: "warning",
      code: "stale-generated",
      file: concept.path,
      line: 1,
      message: `the content (${sides.map((s) => (s === "frontmatter" ? "frontmatter: title, dependency keys or sources" : s)).join("; ")}) changed after Adaptrace last wrote or recorded it (content_sha256) without a new generated or verified: ${advice}`,
      summary: `the ${sides.join(" and ")} changed after its last record`,
      advice,
      ...(records.length > 0 ? { records } : {}),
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
    .filter((c) => !isDraft(bundle, c.path) && !isRetired(bundle, c.path))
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
  // Nor what a finalize left out of the agreement: nothing can add it after.
  if (
    issue.code === "missing-agreement" &&
    issue.message.startsWith(NO_AGREEMENT)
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
    ...(options.strict
      ? [...recommendedIssues(bundle), ...agreementIssues(bundle)]
      : []),
  ].sort(
    // By code point, not locale: the same order on every machine.
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      (a.line ?? 0) - (b.line ?? 0),
  );
}
