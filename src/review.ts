// review (ADR-067, ADR-072, ADR-077, ADR-089): the CLI writes the record
// of a review and settles the review requests it answers, so the skills
// only ask the person what they judged.
import type { Bundle, Concept } from "./bundle";
import { entryCheck } from "./conformance";
import { latestRecords, newestEntries, wellFormedRecord } from "./drift";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "./frontmatter";
import { buildGraph, dependencyTarget } from "./graph";
import {
  baselineHash,
  type ContentHash,
  conceptHash,
  recordHash,
  sameHash,
} from "./hash";
import { reviewRequests } from "./history";
import {
  ackedDocuments,
  errorsIn,
  givenAs,
  namedDocument,
  writtenAs,
} from "./link";
import { stampCommand } from "./next-command";
import type { RecordKind } from "./record-kind";
import { type Failure, usageError, why } from "./refusal";
import { fileSha256, localResources, recordResources } from "./resource";
import { hiddenDependencies, hiddenError, planStamp } from "./stamp";
import { type Stamp, timeOf } from "./stamps";

export interface SettleChange {
  path: string;
  before: string;
  text: string;
  // The requests removed, by the document each came from (null: none).
  settled: (string | null)[];
  kept: number;
  record: "verified" | "generated";
}

// A review recorded by planReview: also the keys it set for the files
// named in resource and sources (resource_sha256, sources).
export interface ReviewChange extends SettleChange {
  recorded: string[];
  // What the review records (ADR-088), as the table in record-kind reads.
  kind?: RecordKind;
}

// The documents the removed review requests came from (their because), as
// bundle paths: `entries` as written, `kept` the ones left.
function settledBecause(
  bundle: Bundle,
  path: string,
  entries: unknown[],
  kept: unknown[],
): string[] {
  const left = new Set(kept.map((e) => JSON.stringify(e)));
  return entries
    .filter((e) => !left.has(JSON.stringify(e)))
    .map((e) =>
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).because
        : undefined,
    )
    .filter((b): b is string => typeof b === "string")
    .map((b) => dependencyTarget(bundle, b, path))
    .filter((b): b is string => b !== null);
}

// Records the review of the document at `path` (ADR-077): the person says
// whether the meaning changed (`changed`) and whether the files named in
// resource and sources were reviewed too (`files`); how it is recorded
// follows from the document. Its review requests (those for `because`, or
// all) are settled in the same write. A document with no request and a
// draft are recorded too, and a content changed by hand without a change
// of meaning is recorded with verified. It replaced settle (ADR-089).
export function planReview(
  bundle: Bundle,
  path: string,
  because: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    changed?: boolean;
    files?: boolean;
    ack?: string[];
    given?: boolean;
    keepRequests?: boolean;
  } = {},
): ReviewChange | Failure {
  return planReviewed(bundle, path, because, read, stamp, options);
}

function planReviewed(
  bundle: Bundle,
  path: string,
  because: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    changed?: boolean;
    files?: boolean;
    ack?: string[];
    given?: boolean;
    // A wording fix recorded while the review requests wait for their
    // review (ADR-089): none is settled. It took the place of stamp
    // --verified; a change of meaning is recorded with stamp.
    keepRequests?: boolean;
  },
): ReviewChange | Failure {
  const changedOption = "--meaning-changed";
  if (options.keepRequests && (options.changed || because.length > 0)) {
    return usageError(
      `--keep-requests records a review that settles no request and changes no meaning: leave out ${options.changed ? "--meaning-changed (record a change of meaning with adaptrace stamp)" : "--because"}`,
    );
  }
  // An --ack naming no document is a usage error, told before the
  // bundle's state (ADR-095).
  const ack = ackedDocuments(bundle, options.ack ?? []);
  if ("error" in ack) return ack;
  const doc = bundle.concepts.get(path);
  if (doc === undefined)
    return {
      ...why("fix-command", "not-in-bundle", path, null),
      error: `${path} is not in the bundle`,
    };
  // The entry check (ADR-082).
  const refusedEntry = entryCheck(bundle, [path]);
  if (refusedEntry !== null) return refusedEntry;
  const fm = doc.frontmatter;
  const list = fm.review_requested;
  if (list !== undefined && list !== null && !Array.isArray(list)) {
    return {
      ...why("fix-by-hand", "invalid-review-requested", path, null),
      error: `review_requested in ${path} is not a list; fix it first`,
    };
  }
  const entries: unknown[] = Array.isArray(list) ? list : [];
  if (entries.length === 0 && because.length > 0) {
    return {
      ...why("nothing-to-do", "no-review-request", path, null),
      error: `${path} has no review request`,
    };
  }
  if (entries.length === 0 && options.keepRequests) {
    return {
      ...why("fix-command", "no-review-request", path, null),
      error: `${path} has no review request; leave out --keep-requests`,
    };
  }
  // A dependency whose document is gone is left as it is (link removes
  // it); review changes no dependency, so it adds no error.
  if (
    errorsIn(bundle, path, ["dependency-target"]) ||
    buildGraph(bundle).unresolved.some(
      (u) =>
        u.from === path && u.kind !== "references" && u.reason !== "missing",
    )
  ) {
    return {
      ...why("fix-by-hand", "validate-errors", path, null),
      error: `validate reports errors in ${path}; fix them first`,
    };
  }
  const from = (e: unknown): string | null => {
    const b =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).because
        : undefined;
    return typeof b === "string" ? b : null;
  };
  let picked = entries.map(() => because.length === 0 && !options.keepRequests);
  for (const b of because) {
    // A document that no longer exists is matched by how it is written.
    const to = namedDocument(bundle, b);
    const want = givenAs(b);
    const hits = entries.map((e) => {
      const v = from(e);
      if (v === null) return false;
      return to !== null
        ? dependencyTarget(bundle, v, path) === to
        : writtenAs(v, path) === want;
    });
    if (!hits.some(Boolean)) {
      return {
        ...why("fix-command", "no-such-review-request", path, null),
        error: `${path} has no review request because of /${to ?? want}`,
      };
    }
    picked = picked.map((p, i) => p || (hits[i] ?? false));
  }
  // An entry stale cannot read was never shown as a request: removing it
  // would drop it without anyone being told.
  if (
    entries.some(
      (e, i) =>
        picked[i] &&
        reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1,
    )
  ) {
    return {
      ...why("fix-by-hand", "invalid-review-requested", path, null),
      error: `${path} has a review request stale cannot read (no by, or an at without a UTC offset, for example); fix it by hand first`,
    };
  }
  const settled = entries.filter((_, i) => picked[i]).map(from);
  const kept = entries.filter((_, i) => !picked[i]);
  // A person edits only the body by hand; the title, the dependency keys
  // and sources are changed with the CLI, the MCP tools or the skills,
  // which record the change (ADR-078). review records a review of the
  // body, so such a change left without a record is recorded first, with
  // or without --meaning-changed. content_sha256 tells it (ADR-086).
  const recorded = latestRecords(fm).length > 0;
  const moved = frontmatterMoved(doc);
  if (moved === true) {
    return {
      ...why("record-change-first", "unrecorded-change", path, null),
      error: `${path}: its title, dependency keys or sources changed by hand after Adaptrace last wrote or recorded it; review records a body edited by hand only: record that change with adaptrace stamp first, or undo a dependency edited by hand and make it with adaptrace link`,
    };
  }
  // Never recorded: a review of no recorded content would date it.
  if (!options.changed && !recorded) {
    return {
      ...why(
        "stamp-first",
        "no-content-record",
        path,
        stampCommand(bundle.root, path),
      ),
      error: `${path} has no record of its content (generated); record its content as it is with adaptrace stamp first, or give --meaning-changed when its meaning changed, so its dependents are to be reviewed (ADR-103)`,
    };
  }
  // --changed with a content that is still what Adaptrace last wrote or
  // recorded (ADR-086): a meaning changed by a change of a dependency, or
  // by a review request, without a change of the body (ADR-098). With
  // neither, nothing changed since.
  if (
    options.changed &&
    unchangedSinceBaseline(doc) &&
    !hasReasonToReview(bundle, path, entries)
  ) {
    return {
      ...why("fix-command", "meaning-unchanged", path, null),
      error: unchangedError(path, changedOption),
    };
  }
  const refused = hiddenError(bundle, path, [
    ...ack,
    ...settledBecause(bundle, path, entries, kept),
  ]);
  if (refused !== null) return refused;
  const before = read(path);
  // The files named in resource and sources: recorded only when the
  // person reviewed them too (stale keeps them otherwise).
  const files = options.files ? recordResources(bundle, doc) : {};
  if (options.files) {
    const named = localResources(bundle, doc);
    if (named.length === 0) {
      return {
        ...why("fix-command", "no-local-file", path, null),
        error: `${path} names no local file in resource or sources; leave out --files`,
      };
    }
    const unreadable = named.filter((r) => fileSha256(r.file) === null);
    if (unreadable.length > 0) {
      return {
        ...why("fix-by-hand", "unreadable-file", path, null),
        error: `${path}: ${unreadable.map((r) => r.raw).join(", ")} cannot be read, so its SHA-256 cannot be recorded; fix resource or sources first`,
      };
    }
  }
  const requests =
    entries.length === 0
      ? null
      : kept.length > 0
        ? { review_requested: kept }
        : null;
  // An empty list goes too: no request is left.
  const emptyList = entries.length === 0 && list !== undefined;
  // --keep-requests settles none: review_requested is left as written.
  const edited =
    entries.length === 0 || options.keepRequests
      ? Object.keys(files).length === 0 && !emptyList
        ? before
        : safeEdit(before, files, emptyList ? ["review_requested"] : [])
      : safeEdit(
          before,
          { ...files, ...(requests ?? {}) },
          kept.length > 0 ? [] : ["review_requested"],
        );
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("fix-by-hand", "unsafe-edit", path, null),
      error: `${path}: ${Object.keys(files).length > 0 ? "the frontmatter" : "review_requested"} cannot be edited safely; edit it by hand`,
    };
  }
  const plan = planStamp(bundle, [path], () => edited, stamp, {
    verified: !options.changed,
    given: options.given ?? false,
    check: false,
    errors: false,
    // A review, in generated too (ADR-088).
    kind: options.changed ? "reviewed-changed" : "reviewed",
  });
  if ("error" in plan) return plan;
  const [change] = plan.changes;
  if (change === undefined)
    return {
      ...why("nothing-to-do", "nothing-to-record", path, null),
      error: `${path}: nothing to record`,
    };
  return {
    path,
    before,
    text: change.text,
    settled,
    kept: kept.length,
    record: options.changed ? "generated" : "verified",
    recorded: Object.keys(files),
  };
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
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: { changed?: boolean; ack?: string[]; given?: boolean } = {},
): ReviewChange | Failure {
  // A usage error before the document's state (ADR-095).
  const ack = ackedDocuments(bundle, options.ack ?? []);
  if ("error" in ack) return ack;
  const doc = bundle.concepts.get(path);
  if (doc === undefined)
    return {
      ...why("fix-command", "not-in-bundle", path, null),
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
  if (list !== undefined) unset.push("review_requested");
  if (fm.timestamp !== undefined) unset.push("timestamp");
  const generatedKept = fm.generated !== undefined && usable(fm.generated);
  if (fm.generated !== undefined && !generatedKept) unset.push("generated");
  const v = fm.verified;
  if (v !== undefined) {
    const all = Array.isArray(v) ? v : [v];
    const kept = all.filter(usable);
    if (kept.length === 0) unset.push("verified");
    else if (kept.length < all.length) set.verified = kept;
  }
  const changed = options.changed === true;
  // A title, dependency key or sources changed by hand after the record
  // is recorded with generated, as set records title and sources
  // (ADR-078): what depends on it is shown out of date.
  const generated = changed || !generatedKept || frontmatterMoved(doc) === true;
  // A meaning changed in the review changed the content: one still what
  // Adaptrace last wrote or recorded changed nothing (ADR-086).
  if (
    changed &&
    unchangedSinceBaseline(doc) &&
    !hasReasonToReview(bundle, path, entries)
  ) {
    return {
      ...why("fix-command", "meaning-unchanged", path, null),
      error: unchangedError(path, "--meaning-changed"),
    };
  }
  const refused = hiddenError(bundle, path, [
    ...ack,
    ...settledBecause(bundle, path, entries, []),
  ]);
  if (refused !== null) return refused;
  const before = read(path);
  const edited =
    unset.length === 0 && Object.keys(set).length === 0
      ? before
      : safeEdit(before, set, unset);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("fix-by-hand", "unsafe-edit", path, null),
      error: `${path}: its records cannot be rewritten safely (a comment, a quoted key or another form the edit would change); edit the frontmatter by hand`,
    };
  }
  // A person reviewed the whole document (ADR-084, ADR-088). A generated
  // only made anew is no change of meaning.
  const kind: RecordKind =
    changed || frontmatterMoved(doc) === true ? "reviewed-changed" : "reviewed";
  const plan = planStamp(bundle, [path], () => edited, stamp, {
    verified: !generated,
    given: options.given ?? false,
    check: false,
    errors: false,
    kind,
  });
  if ("error" in plan) return plan;
  const [change] = plan.changes;
  if (change === undefined)
    return {
      ...why("nothing-to-do", "nothing-to-record", path, null),
      error: `${path}: nothing to record`,
    };
  // A document the migration of dates left has no created, and no
  // command writes it after the migration: the review writes it, with the
  // earliest record the document had or now has (as the migration of
  // dates never puts created after the content's date).
  const text =
    fm.created === undefined
      ? withCreated(change.text, fm, stamp)
      : change.text;
  return {
    path,
    before,
    text,
    settled: entries.map((e) =>
      e !== null &&
      typeof e === "object" &&
      typeof (e as Record<string, unknown>).because === "string"
        ? ((e as Record<string, unknown>).because as string)
        : null,
    ),
    kept: 0,
    record: generated ? "generated" : "verified",
    recorded: [],
    kind,
  };
}

// Whether the title, a dependency key or sources changed after Adaptrace
// last wrote or recorded the content (content_sha256, ADR-086). Without
// content_sha256, as migrate --reviewed finds a document an earlier
// version wrote, the sha256 of its newest entries tell it. null when
// neither has a hash this version reads.
function frontmatterMoved(doc: Concept): boolean | null {
  const fm = doc.frontmatter;
  const now = conceptHash(doc).frontmatter;
  const base = baselineHash(fm);
  if (base.kind === "hash") return base.hash.frontmatter !== now;
  if (base.kind !== "none") return null;
  const legacy = legacyHashes(doc).map((h) => h.frontmatter);
  return legacy.length === 0 ? null : !legacy.includes(now);
}

// The sha256 that versions before ADR-086 wrote in the newest entries, for
// migrate --reviewed on a document without content_sha256. A request whose
// at cannot be read is passed over: these judgements err toward a change.
function legacyHashes(doc: Concept): ContentHash[] {
  return newestEntries(doc.frontmatter, { skipUnreadable: true })
    .map(recordHash)
    .flatMap((r) => (r.kind === "hash" ? [r.hash] : []));
}

// Whether something tells the meaning may have changed without a change of
// the content (ADR-098): a dependency changed since its review (stale's
// older-than-dependency), or a review request.
function hasReasonToReview(
  bundle: Bundle,
  path: string,
  requests: readonly unknown[],
): boolean {
  return requests.length > 0 || hiddenDependencies(bundle, path).length > 0;
}

function unchangedError(path: string, option: string): string {
  return `${path}: its content has not changed since Adaptrace last wrote or recorded it, and no dependency changed since its review nor a review request tells its meaning changed; leave out ${option} to record the review with verified`;
}

// Whether the content is the one Adaptrace last wrote or recorded.
// Without content_sha256, the newest entries' sha256; not past a request
// whose at cannot be read, which may be newer (this takes the content as
// recorded, so it does not skip, as frontmatterMoved does).
function unchangedSinceBaseline(doc: Concept): boolean {
  const base = baselineHash(doc.frontmatter);
  const now = conceptHash(doc);
  if (base.kind === "hash") return sameHash(base.hash, now);
  if (base.kind !== "none") return false;
  return newestEntries(doc.frontmatter)
    .map(recordHash)
    .some((r) => r.kind === "hash" && sameHash(r.hash, now));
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
