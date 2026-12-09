// settle and review (ADR-067, ADR-072, ADR-077): the CLI writes the record
// of a review and settles the review requests it answers, so the skills
// only ask the person what they judged.
import type { Bundle, Concept } from "./bundle";
import {
  backfillable,
  latestRecords,
  staleGenerated,
  uncheckedError,
} from "./drift";
import { comments, safeEdit } from "./frontmatter";
import { buildGraph, dependencyTarget } from "./graph";
import { conceptHash, recordHash, sameHash } from "./hash";
import { reviewRequests } from "./history";
import {
  ackedDocuments,
  errorsIn,
  givenAs,
  namedDocument,
  writtenAs,
} from "./link";
import { fileSha256, localResources, recordResources } from "./resource";
import { hiddenError, planStamp } from "./stamp";
import { recordTime, type Stamp } from "./stamps";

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

// A review request without a hash (by supersede before hashes, or over a
// change without a record) cannot tell what changed beside it: it is
// settled with every other request, as a review of the whole document
// (ADR-072). The refusal when `kept` is left of `entries`, or null.
function partialSettle(
  path: string,
  entries: readonly unknown[],
  kept: readonly unknown[],
  how = "leave out --because",
): string | null {
  if (kept.length === 0) return null;
  // An entry stale cannot read is not settled here (fixed by hand).
  const readable = (e: unknown) =>
    reviewRequests({ frontmatter: { review_requested: [e] } }).length === 1;
  if (!entries.some((e) => readable(e) && recordHash(e).kind !== "hash")) {
    return null;
  }
  if (kept.every((e) => !readable(e))) return null;
  return `${path} has a review request without a hash: settle every request together, as a review of the whole document (${how})`;
}

// Settles the review requests of the document at `path` (ADR-067,
// ADR-072): removes their entries (those for `because`, or all) and, in
// the same write, records the review with verified, or with generated when
// the body was changed too (`changed`).
export function planSettle(
  bundle: Bundle,
  path: string,
  because: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: { changed?: boolean; ack?: string[]; given?: boolean } = {},
): SettleChange | { error: string } {
  const change = planReviewed(bundle, path, because, read, stamp, {
    ...options,
    command: "settle",
  });
  if ("error" in change) return change;
  const { recorded: _, ...settled } = change;
  return settled;
}

// Records the review of the document at `path` (ADR-077): the person says
// whether the meaning changed (`changed`) and whether the files named in
// resource and sources were reviewed too (`files`); how it is recorded
// follows from the document. Its review requests (those for `because`, or
// all) are settled in the same write. Unlike settle, a document with no
// request and a draft are recorded too, and a content changed by hand
// without a change of meaning is recorded with verified.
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
    // migrate --reviewed (ADR-082): the person reviewed the whole document,
    // so a content without a hash this version reads is recorded too.
    whole?: boolean;
  } = {},
): ReviewChange | { error: string } {
  return planReviewed(bundle, path, because, read, stamp, {
    ...options,
    command: "review",
  });
}

function planReviewed(
  bundle: Bundle,
  path: string,
  because: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    command: "settle" | "review";
    changed?: boolean;
    files?: boolean;
    ack?: string[];
    given?: boolean;
    whole?: boolean;
  },
): ReviewChange | { error: string } {
  const settle = options.command === "settle";
  const changedOption = settle ? "--changed" : "--meaning-changed";
  const doc = bundle.concepts.get(path);
  if (doc === undefined) return { error: `${path} is not in the bundle` };
  const fm = doc.frontmatter;
  if (settle && fm.status === "draft") {
    return {
      error: `${path} is a draft (status: draft): approve it first (remove status, or set it to stable), then adaptrace settle`,
    };
  }
  const list = fm.review_requested;
  if (list !== undefined && list !== null && !Array.isArray(list)) {
    return { error: `review_requested in ${path} is not a list; fix it first` };
  }
  const entries: unknown[] = Array.isArray(list) ? list : [];
  if (entries.length === 0 && (settle || because.length > 0)) {
    return { error: `${path} has no review request` };
  }
  // A dependency whose document is gone is left as it is (link removes
  // it); settle and review change no dependency, so they add no error.
  if (
    errorsIn(bundle, path, ["dependency-target"]) ||
    buildGraph(bundle).unresolved.some(
      (u) =>
        u.from === path && u.kind !== "references" && u.reason !== "missing",
    )
  ) {
    return { error: `validate reports errors in ${path}; fix them first` };
  }
  const from = (e: unknown): string | null => {
    const b =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).because
        : undefined;
    return typeof b === "string" ? b : null;
  };
  let picked = entries.map(() => because.length === 0);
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
      error: `${path} has a review request stale cannot read (no by, or an at without a UTC offset, for example); fix it by hand first`,
    };
  }
  const settled = entries.filter((_, i) => picked[i]).map(from);
  const kept = entries.filter((_, i) => !picked[i]);
  const partial = partialSettle(path, entries, kept);
  if (partial !== null) return { error: partial };
  // review records a content changed by hand without a change of meaning
  // with verified (the person says so); settle asks for stamp first.
  // Without a hash to tell it, such a change cannot be told (v3.0.0), in
  // the latest record or in a request: the content is recorded first with
  // stamp (--verified for a wording fix), as review asks too.
  if (settle && !options.changed) {
    const unchecked = uncheckedError(
      doc,
      "run settle again (or give --changed when the review changed the meaning)",
    );
    if (unchecked !== null) return { error: unchecked };
  }
  if (settle && !options.changed && staleGenerated(bundle, doc) !== undefined) {
    return {
      error: `${path}: its content changed after its latest record or request (stale-generated); if the body was fixed in this review and its meaning changed, give --changed; if only the wording changed, record that first with adaptrace stamp --verified, then adaptrace settle`,
    };
  }
  // A person edits only the body by hand; the title, the dependency keys
  // and sources are changed with the CLI, the MCP tools or the skills,
  // which record the change (ADR-078). review records a review of the
  // body, so such a change left without a record is recorded first, with
  // or without --meaning-changed. The newest record or request tells it by
  // its hash. Without one, nothing tells what changed (v3.0.0), so the
  // content is recorded first.
  const recorded = latestRecords(fm).length > 0;
  const moved = settle ? false : frontmatterMoved(doc);
  if (moved === true) {
    return {
      error: `${path}: its title, dependency keys or sources changed after its newest record or request without a record (by hand, or by a supersede rewrite of an earlier version whose review request is dated before a later record); review records a body edited by hand only: record that change with adaptrace stamp first (--verified when it does not change the meaning, as a supersede rewrite does not), or undo a dependency edited by hand and make it with adaptrace link`,
    };
  }
  // Without a hash on the newest record or request, what changed cannot
  // be told: the content is recorded first,
  // with stamp --backfill where git shows it did not change, or stamp.
  // A review of the whole document (migrate --reviewed) needs no hash to
  // tell what changed: the person reviewed all of it.
  if (moved === null && recorded && !options.whole) {
    // stamp --backfill adds a hash only to latest records without one (not
    // a legacy timestamp, nor one of an unknown method), and skips a
    // document with a request without a hash: otherwise stamp records it.
    const backfill = backfillable(fm);
    // A title, dependency or sources changed by hand is undone first:
    // stamp would record it, and nothing here tells it from a wording fix.
    const undo =
      "undo a title, dependency or sources changed by hand (adaptrace link changes a dependency)";
    return {
      error: backfill
        ? `${path}: its latest record has no hash, so what changed cannot be told; ${undo}, then add the hash with adaptrace stamp --backfill (every document without one, where git shows no change since its record), or record the content with adaptrace stamp (--verified for a wording fix), then run adaptrace review`
        : `${path}: its newest record or review request has no hash this version reads, so what changed cannot be told; ${undo}, then record the content with adaptrace stamp (--verified for a wording fix), then run adaptrace review`,
    };
  }

  // Never recorded: a review of no recorded content would date it.
  if (!settle && !options.changed && !recorded) {
    return {
      error: `${path} has no record of its content (generated); give --meaning-changed to record it with generated, or record it with adaptrace stamp first`,
    };
  }
  // --changed is for a body changed in the review: a content that is still
  // what a request recorded changed nothing since.
  if (options.changed) {
    const now = conceptHash(doc);
    if (
      // Any request (a later link wrote its own, with the latest content)
      // or latest record (link or settle may have recorded it since).
      [...entries, ...latestRecords(doc.frontmatter)].some((e) => {
        const r = recordHash(e);
        return r.kind === "hash" && sameHash(r.hash, now);
      })
    ) {
      return {
        error: `${path}: its content has not changed since the review request or the latest record; leave out ${changedOption} to record the review with verified`,
      };
    }
  }
  const ack = ackedDocuments(bundle, options.ack ?? []);
  if ("error" in ack) return ack;
  const refused = hiddenError(bundle, path, [
    ...ack,
    ...settledBecause(bundle, path, entries, kept),
  ]);
  if (refused !== null) return { error: refused };
  const before = read(path);
  // The files named in resource and sources: recorded only when the
  // person reviewed them too (stale keeps them otherwise).
  const files = options.files ? recordResources(bundle, doc) : {};
  if (options.files) {
    const named = localResources(bundle, doc);
    if (named.length === 0) {
      return {
        error: `${path} names no local file in resource or sources; leave out --files`,
      };
    }
    const unreadable = named.filter((r) => fileSha256(r.file) === null);
    if (unreadable.length > 0) {
      return {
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
  const edited =
    entries.length === 0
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
      error: `${path}: ${Object.keys(files).length > 0 ? "the frontmatter" : "review_requested"} cannot be edited safely; edit it by hand`,
    };
  }
  const plan = planStamp(bundle, [path], () => edited, stamp, {
    verified: !options.changed,
    given: options.given ?? false,
    check: false,
    errors: false,
  });
  if ("error" in plan) return plan;
  const [change] = plan.changes;
  if (change === undefined) return { error: `${path}: nothing to record` };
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

// Whether the title, a dependency key or sources changed after Adaptrace
// last recorded the content: against the newest of the latest records and
// the review requests (link and supersede write those with the content
// they leave, dated after the latest record, so the newest is the last).
// An older one is not compared: what came after it may have changed them,
// and going back to it by hand is a change too. null when the newest has
// no hash this version reads.
function frontmatterMoved(doc: Concept): boolean | null {
  const fm = doc.frontmatter;
  // A legacy timestamp is a datetime string: dated, without a hash.
  const time = recordTime;
  const entries = [
    ...latestRecords(fm),
    ...(Array.isArray(fm.review_requested) ? fm.review_requested : []),
  ];
  const times = entries.map(time).filter(Number.isFinite);
  if (times.length === 0) return null;
  const newest = entries
    .filter((e) => time(e) === Math.max(...times))
    .map(recordHash);
  if (newest.some((r) => r.kind !== "hash")) return null;
  const now = conceptHash(doc).frontmatter;
  return !newest.some((r) => r.kind === "hash" && r.hash.frontmatter === now);
}
