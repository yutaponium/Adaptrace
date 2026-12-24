// review (ADR-067, ADR-072, ADR-077, ADR-089): the CLI writes the record
// of a review and settles the review requests it answers, so the skills
// only ask the person what they judged.

import { entryCheck } from "../checks/conformance";
import { hashDrift } from "../checks/drift";
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle, Concept } from "../core/bundle";
import { comments, safeEdit } from "../core/frontmatter";
import { buildGraph, dependencyTarget } from "../core/graph";
import { baselineHash, conceptHash, sameHash } from "../core/hash";
import { reviewRequests } from "../core/history";
import type { RecordKind } from "../core/record-kind";
import { latestRecords } from "../core/record-read";
import { fileSha256, localResources, recordResources } from "../core/resource";
import type { Stamp } from "../core/stamps";
import {
  ackedDocuments,
  errorsIn,
  givenAs,
  namedDocument,
  writtenAs,
} from "./link";
import { copied, permitted } from "./permit";
import { hiddenDependencies, hiddenError, planStamp } from "./stamp";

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
  // The files of sources that cannot be read here, as written: their record
  // stays, and stale goes on telling of them.
  unread: string[];
  // What the review records (ADR-088), as the table in record-kind reads.
  kind?: RecordKind;
}

// The documents the removed review requests came from (their because), as
// bundle paths: `entries` as written, `kept` the ones left.
export function settledBecause(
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
      ...why("not-in-bundle", path, null),
      error: `${path} is not in the bundle`,
    };
  // The entry check (ADR-082).
  const refusedEntry = entryCheck(bundle, [path]);
  if (refusedEntry !== null) return refusedEntry;
  const sides = hashDrift(doc);
  // The keys whose files are not what was last recorded.
  const filesChanged = options.files
    ? localResources(bundle, doc)
        // One that cannot be read is refused below, for that.
        .filter((r) => {
          const now = fileSha256(r.file);
          return now !== null && now !== r.recorded;
        })
        .map((r) => r.key)
    : [];
  const judged = permitted(bundle, path, "review", {
    bodyChanged: sides?.includes("body") ?? false,
    frontmatterChanged: sides?.includes("frontmatter") ?? false,
    meaningChanged: options.changed ?? false,
    files: filesChanged,
  });
  if ("error" in judged) return judged;
  const fm = doc.frontmatter;
  const list = fm.review_requested;
  if (list !== undefined && list !== null && !Array.isArray(list)) {
    return {
      ...why("invalid-review-requested", path, null),
      error: `review_requested in ${path} is not a list; fix it first`,
    };
  }
  const entries: unknown[] = Array.isArray(list) ? list : [];
  if (entries.length === 0 && because.length > 0) {
    return {
      ...why("no-review-request", path, null),
      error: `${path} has no review request`,
    };
  }
  if (entries.length === 0 && options.keepRequests) {
    return {
      ...why("nothing-to-keep", path, null),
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
      ...why("validate-errors", path, null),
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
        ...why("no-such-review-request", path, null),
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
      ...why("invalid-review-requested", path, null),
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
  if (sides?.includes("frontmatter")) {
    return {
      ...why("unrecorded-change", path, null),
      error: `${path}: its title, dependency keys or sources changed by hand after Adaptrace last wrote or recorded it; review records a body edited by hand only: record that change with adaptrace stamp first, or undo a dependency edited by hand and make it with adaptrace link`,
    };
  }
  // Never recorded: a review of no recorded content would date it.
  if (!options.changed && !recorded) {
    return {
      // Two ways, by what the person finds: stamp the content as it is,
      // or --meaning-changed; neither is the one next command.
      ...why("review-without-record", path, null),
      error: `${path} has no record of its content (generated); record its content as it is with adaptrace stamp first, or give --meaning-changed when its meaning changed, so its dependents are to be reviewed (ADR-103)`,
    };
  }
  // The files named in resource and sources: recorded only when the
  // person reviewed them too (stale keeps them otherwise).
  const files = options.files ? recordResources(bundle, doc) : {};
  const original = Object.hasOwn(files, "resource_sha256");
  let unread: string[] = [];
  if (options.files) {
    const named = localResources(bundle, doc);
    if (named.length === 0) {
      return {
        ...why("no-local-file", path, null),
        error: `${path} names no local file in resource or sources; leave out --files`,
      };
    }
    unread = named.filter((r) => fileSha256(r.file) === null).map((r) => r.raw);
    // The file of resource is the content, which decide needs recorded: a
    // source that is not here does not stop that (ADR-150).
    if (unread.length > 0 && !original) {
      return {
        ...why("unreadable-file", path, null),
        error: `${path}: ${unread.join(", ")} cannot be read, so its SHA-256 cannot be recorded; fix resource or sources first`,
      };
    }
  }
  // --changed with a content that is still what Adaptrace last wrote or
  // recorded (ADR-086): a meaning changed by a change of a dependency, or
  // by a review request, without a change of the body (ADR-098), or of the
  // file that is the content of the document (ADR-134), or one not recorded
  // yet, as after resource was changed to it (ADR-150). With none of them,
  // nothing changed since.
  if (
    options.changed &&
    !original &&
    unchangedSinceBaseline(doc) &&
    !hasReasonToReview(bundle, path, entries)
  ) {
    return {
      ...why("meaning-unchanged", path, null),
      error: unchangedError(
        path,
        changedOption,
        options.files
          ? Object.hasOwn(files, "sources")
            ? " (of the files, only a changed one of resource does, not one of sources)"
            : ""
          : " (a changed file of resource does, with --files)",
      ),
    };
  }
  const refused = hiddenError(bundle, path, [
    ...ack,
    ...settledBecause(bundle, path, entries, kept),
  ]);
  if (refused !== null) return refused;
  const before = read(path);
  const start = copied(bundle, path, before);
  if (typeof start !== "string") return start;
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
        ? start
        : safeEdit(start, files, emptyList ? ["review_requested"] : [])
      : safeEdit(
          start,
          { ...files, ...(requests ?? {}) },
          kept.length > 0 ? [] : ["review_requested"],
        );
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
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
      ...why("nothing-to-record", path, null),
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
    unread,
  };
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

export function unchangedError(
  path: string,
  option: string,
  more = "",
): string {
  return `${path}: its content has not changed since Adaptrace last wrote or recorded it, and no dependency changed since its review nor a review request tells its meaning changed${more}; leave out ${option} to record the review with verified`;
}

// Whether the content is the one Adaptrace last wrote or recorded.
function unchangedSinceBaseline(doc: Concept): boolean {
  const base = baselineHash(doc.frontmatter);
  return base.kind === "hash" && sameHash(base.hash, conceptHash(doc));
}
