// migrate <document> --reviewed: the records of a document made anew from a
// person's review of the whole of it (ADR-084), in a bundle of either format.
// What differs between them is in the rules given.
import {
  adviceOf,
  formIssues,
  VALIDATE_ERRORS,
} from "../../checks/conformance";
import { type Failure, usageError, why } from "../../checks/refusal";
import { type Bundle, type Concept, withFiles } from "../../core/bundle";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "../../core/frontmatter";
import {
  baselineHash,
  type ContentHash,
  conceptHash,
  type HashMethod,
  recordHash,
  safeBaseline,
  sameHash,
  UNSAFE_BASELINE,
  V1,
} from "../../core/hash";
import { hasContentDate } from "../../core/history";
import type { RecordKind } from "../../core/record-kind";
import { newestEntries, wellFormedRecord } from "../../core/record-read";
import { type Stamp, timeOf, withModified } from "../../core/stamps";
import { UNSAFE_SEEN } from "../../core/version";
import { ackedDocuments } from "../link";
import { type ReviewChange, settledBecause, unchangedError } from "../review";
import { hiddenFailure, recordStamp, withEntry } from "../stamp";
import type { MigrateOptions } from "./plan";

// How a format records a content.
export interface RecordRules {
  method: HashMethod;
  // The dependencies of a document that changed since it was last reviewed,
  // but for `skip` and those its review requests are about, which stay
  // listed: a review recorded now would hide the change.
  hidden(bundle: Bundle, path: string, skip?: Iterable<string>): string[];
  // `after`, that is `before` with a new content_sha256, with the entries of
  // dependency_versions moved to it. Null when that cannot be written safely.
  moved(
    bundle: Bundle,
    path: string,
    before: string,
    after: string,
  ): string | null;
  // `text`, which `bundle` holds already, with every dependency recorded as it
  // looks now; `before` is the frontmatter it had.
  reviewed(
    bundle: Bundle,
    path: string,
    text: string,
    before: Frontmatter,
  ): string | null;
  // Why the content of the document may not be recorded anew, or null, and the
  // text to start from.
  refused?(bundle: Bundle, path: string, changed: boolean): Failure | null;
  start?(bundle: Bundle, path: string, text: string): string | Failure;
}

export const unsafeSeen = (path: string): Failure => ({
  ...why("unsafe-edit", path, null),
  error: `${path}: ${UNSAFE_SEEN}`,
});

// Whether the content is the one content_sha256 was written for; null when
// there is none of this method.
function asRecorded(concept: Concept, method: HashMethod): boolean | null {
  const base = baselineHash(concept.frontmatter, method);
  return base.kind === "hash"
    ? sameHash(base.hash, conceptHash(concept, method))
    : null;
}

// `text` with the record, modified and content_sha256 written: all but
// dependency_versions, which is written from the bundle this leaves.
export function withContentRecord(
  rules: RecordRules,
  bundle: Bundle,
  path: string,
  text: string,
  stamp: Stamp,
  options: { verified: boolean; given: boolean },
): string | Failure {
  const parsed = parseDocument(text);
  const fm = parsed.ok ? (parsed.frontmatter ?? {}) : {};
  const timed = recordStamp(path, fm, stamp, options.given, !options.verified);
  if ("error" in timed) return timed;
  const entered = withEntry(text, path, timed, options);
  if (typeof entered !== "string") return entered;
  const dated = withModified(entered, timed);
  const hashed = safeBaseline(dated, path, rules.method);
  if (hashed === null) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: ${UNSAFE_BASELINE}`,
    };
  }
  return rules.moved(bundle, path, dated, hashed) ?? unsafeSeen(path);
}

// migrate <document> --reviewed (ADR-084): the person reviewed the whole
// document, so its records are made anew from that review, whatever form
// the old ones had. Every review request goes (one not in a list, or one
// stale cannot read, too), the legacy timestamp goes, a generated without
// by or a readable at goes, and so do such entries of verified. A legacy
// sha256 in an entry stays, as migrate never removes it (ADR-086). The
// content is then recorded with the hash: with generated when the meaning
// changed (`changed`) or no generated is left, with verified otherwise.
// Unlike review, no change made without a record is looked for: the
// person's review covers it (ADR-082). The caller refuses a document with
// validate's errors or a later version's hash.
export function planWholeReview(
  rules: RecordRules,
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    changed?: boolean;
    ack?: string[];
    given?: boolean;
    keepRequests?: boolean;
  } = {},
): ReviewChange | Failure {
  // A usage error before the document's state (ADR-095).
  const ack = ackedDocuments(bundle, options.ack ?? []);
  if ("error" in ack) return ack;
  const doc = bundle.concepts.get(path);
  if (doc === undefined)
    return {
      ...why("not-in-bundle", path, null),
      error: `${path} is not in the bundle`,
    };
  const fm = doc.frontmatter;
  const usable = (e: unknown) => wellFormedRecord(e);
  const unset: string[] = [];
  const set: Record<string, unknown> = {};
  const list = fm.review_requested;
  const entries: unknown[] =
    list === undefined || list === null
      ? []
      : Array.isArray(list)
        ? list
        : [list];
  // With keepRequests they wait for a review of their own: what changed for
  // them stays listed (ADR-094).
  const keep = options.keepRequests === true;
  // As review: a review that leaves requests does not judge the meaning. A
  // title, a dependency key or sources changed by hand is recorded in
  // generated even so, as --stamp records it, which leaves requests too.
  if (keep && options.changed) {
    return usageError(
      "--keep-requests leaves the review requests for a review of their own: leave out --meaning-changed, and record the change of meaning after it with adaptrace migrate <document> --stamp",
    );
  }
  if (keep && entries.length === 0) {
    return {
      ...why("nothing-to-keep", path, null),
      error: `${path} has no review request; leave out --keep-requests`,
    };
  }
  const kept = keep ? entries : [];
  if (list !== undefined && !keep) unset.push("review_requested");
  if (fm.timestamp !== undefined) unset.push("timestamp");
  const generatedKept = fm.generated !== undefined && usable(fm.generated);
  if (fm.generated !== undefined && !generatedKept) unset.push("generated");
  const v = fm.verified;
  if (v !== undefined) {
    const all = Array.isArray(v) ? v : [v];
    const good = all.filter(usable);
    if (good.length === 0) unset.push("verified");
    else if (good.length < all.length) set.verified = good;
  }
  const changed = options.changed === true;
  // A title, dependency key or sources changed by hand after the record
  // is recorded with generated, as set records title and sources
  // (ADR-078): what depends on it is shown out of date.
  const generated =
    changed || !generatedKept || frontmatterMoved(rules, doc) === true;
  // A meaning changed in the review changed the content: one still what
  // Adaptrace last wrote or recorded changed nothing (ADR-086).
  if (
    changed &&
    unchangedSinceRecord(rules, doc) &&
    entries.length === 0 &&
    rules.hidden(bundle, path).length === 0
  ) {
    return {
      ...why("meaning-unchanged", path, null),
      error: unchangedError(path, "--meaning-changed"),
    };
  }
  const refused = hiddenFailure(
    path,
    rules.hidden(bundle, path, [
      ...ack,
      ...settledBecause(bundle, path, entries, kept),
    ]),
  );
  if (refused !== null) return refused;
  const refusedNow = rules.refused?.(bundle, path, changed) ?? null;
  if (refusedNow !== null) return refusedNow;
  const before = read(path);
  const start = rules.start?.(bundle, path, before) ?? before;
  if (typeof start !== "string") return start;
  const edited =
    unset.length === 0 && Object.keys(set).length === 0
      ? start
      : safeEdit(start, set, unset);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: its records cannot be rewritten safely (a comment, a quoted key or another form the edit would change); edit the frontmatter by hand`,
    };
  }
  // A person reviewed the whole document (ADR-084, ADR-088). A generated
  // only made anew is no change of meaning.
  const kind: RecordKind =
    changed || frontmatterMoved(rules, doc) === true
      ? "reviewed-changed"
      : "reviewed";
  const recorded = withContentRecord(rules, bundle, path, edited, stamp, {
    verified: !generated,
    given: options.given ?? false,
  });
  if (typeof recorded !== "string") return recorded;
  const text = rules.reviewed(
    withFiles(bundle, [{ path, text: recorded }]),
    path,
    recorded,
    fm,
  );
  if (text === null) return unsafeSeen(path);
  // A document the migration of dates left has no created, and no
  // command writes it after the migration: the review writes it, with the
  // earliest record the document had or now has (as the migration of
  // dates never puts created after the content's date).
  return {
    path,
    before,
    text: fm.created === undefined ? withCreated(text, fm, stamp) : text,
    settled: (keep ? [] : entries).map((e) =>
      e !== null &&
      typeof e === "object" &&
      typeof (e as Record<string, unknown>).because === "string"
        ? ((e as Record<string, unknown>).because as string)
        : null,
    ),
    kept: kept.length,
    record: generated ? "generated" : "verified",
    recorded: [],
    unread: [],
    kind,
  };
}

// Whether the title, a dependency key or sources changed after Adaptrace
// last wrote or recorded the content (content_sha256, ADR-086); without
// one, the sha256 an earlier version wrote in the newest entries tell it.
// null when neither has a hash this version reads.
function frontmatterMoved(rules: RecordRules, doc: Concept): boolean | null {
  const base = baselineHash(doc.frontmatter, rules.method);
  if (base.kind === "hash") {
    return base.hash.frontmatter !== conceptHash(doc, rules.method).frontmatter;
  }
  if (base.kind !== "none") return null;
  // The hashes of the records are of v1, whatever the format.
  const now = conceptHash(doc, V1).frontmatter;
  const legacy = legacyHashes(doc, true).map((h) => h.frontmatter);
  return legacy.length === 0 ? null : !legacy.includes(now);
}

// Whether the content is the one Adaptrace last wrote or recorded. Not past
// a request whose at cannot be read, which may be newer; frontmatterMoved
// passes it over, as it errs toward a change.
function unchangedSinceRecord(rules: RecordRules, doc: Concept): boolean {
  const base = baselineHash(doc.frontmatter, rules.method);
  if (base.kind === "none") {
    const now = conceptHash(doc, V1);
    return legacyHashes(doc, false).some((h) => sameHash(h, now));
  }
  return (
    base.kind === "hash" && sameHash(base.hash, conceptHash(doc, rules.method))
  );
}

function legacyHashes(doc: Concept, skipUnreadable: boolean): ContentHash[] {
  return newestEntries(doc.frontmatter, { skipUnreadable })
    .map(recordHash)
    .flatMap((r) => (r.kind === "hash" ? [r.hash] : []));
}

// The text with created: the by and at of the earliest record, of those
// the document had (generated, verified entries) and those written. The
// legacy timestamp has no by to copy, so it is not taken. With no record
// to read, the stamp of the review.
function withCreated(text: string, had: Frontmatter, stamp: Stamp): string {
  const doc = parseDocument(text);
  const now = doc.ok && doc.frontmatter !== null ? doc.frontmatter : {};
  const records: unknown[] = [had.generated, now.generated];
  for (const fm of [had, now]) {
    if (fm.verified !== undefined) {
      records.push(
        ...(Array.isArray(fm.verified) ? fm.verified : [fm.verified]),
      );
    }
  }
  let earliest: { by: string; at: string } | null = null;
  for (const r of records) {
    if (r === null || typeof r !== "object") continue;
    const { by, at } = r as Record<string, unknown>;
    if (typeof by !== "string" || by.trim() === "" || typeof at !== "string")
      continue;
    if (Number.isNaN(timeOf(at))) continue;
    if (earliest === null || timeOf(at) < timeOf(earliest.at)) {
      earliest = { by, at };
    }
  }
  return editFrontmatter(
    text,
    { created: earliest ?? { by: stamp.by, at: stamp.at } },
    [],
    undefined,
    "modified",
  );
}

// migrate <document> --reviewed (ADR-084): the records made anew from the
// person's review of the whole document, in a migrated bundle.
export function planReviewed(
  rules: RecordRules,
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: MigrateOptions,
): { before: string; text: string; kind?: RecordKind } | Failure {
  const [issue] = formIssues(bundle, [path], {
    migrated: true,
    method: rules.method,
  });
  const concept = bundle.concepts.get(path);
  // A document with no content date, or a legacy timestamp behind a later
  // record, follows the rules, and no other command records it anew. Nor is
  // one refused whose content changed without a record: it has to be recorded
  // before the migration to format 3 (ADR-149).
  if (
    issue === undefined &&
    concept !== undefined &&
    hasContentDate(concept) &&
    asRecorded(concept, rules.method) !== false &&
    concept.frontmatter.timestamp === undefined
  ) {
    return {
      ...why("already-follows-rules", path, null),
      error: `${path} follows the rules already; record a review with adaptrace review`,
    };
  }
  // validate's errors are fixed by hand first, and a later version's hash
  // is read by that version: nothing else stops the review.
  if (issue?.reason === VALIDATE_ERRORS) {
    return {
      ...why("record-to-fix", path, null),
      error: `${path}: ${issue.reason}: ${adviceOf(issue)}; then run migrate again`,
    };
  }
  if (issue?.remedy.kind === "update") {
    return {
      ...why("record-from-later-version", path, null),
      error: `${path}: ${issue.reason}; update Adaptrace instead of recording over it`,
    };
  }
  const change = planWholeReview(rules, bundle, path, read, stamp, {
    changed: options.meaningChanged ?? false,
    ack: options.ack ?? [],
    given: options.given ?? false,
    keepRequests: options.keepRequests ?? false,
  });
  if ("error" in change) return change;
  // A review that leaves the document not following the rules is fixed by
  // hand first.
  const [left] = formIssues(
    withFiles(bundle, [{ path, text: change.text }]),
    [path],
    { migrated: true, method: rules.method },
  );
  if (left !== undefined) {
    return {
      ...why("record-to-fix", path, null),
      error: `${path}: ${left.reason}, and a review does not fix it; fix it by hand first, then run migrate again`,
    };
  }
  return change;
}
