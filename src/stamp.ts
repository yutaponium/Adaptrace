// stamp (ADR-064, ADR-070): records, for a document a person edited by
// hand, that its content was changed (generated) or reviewed with no
// change of meaning (verified), with the hash of the content as it is now.
// Adding the hash to a record without one is migrate's (src/backfill.ts).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Bundle, withFiles } from "./bundle";
import { entryCheck } from "./conformance";
import { latestRecords } from "./drift";
import { firstVersionDependents } from "./first-version";
import {
  addVerified,
  comments,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "./frontmatter";
import { buildGraph, conceptAt } from "./graph";
import {
  baselineHash,
  contentHash,
  documentHash,
  sameHash,
  UNSAFE_BASELINE,
} from "./hash";
import { lastUpdated, reviewRequests } from "./history";
import { stale } from "./impact";
import { resolvePath } from "./links";
import {
  type RecordKind,
  reviewsDependencies,
  withRecordedContent,
  withRecordedDependencies,
} from "./record-kind";
import { type Failure, why } from "./refusal";
import { DATETIME } from "./schema";
import { sameVersion, seenKey, seenOf, UNSAFE_SEEN, versionOf } from "./seen";
import { CLOCK_AHEAD_MS, isoSeconds, type Stamp, withModified } from "./stamps";
import { validate } from "./validate";

export interface StampChange {
  path: string;
  before: string;
  text: string;
  // The record written, or the one the hash was added to; or, for a
  // document that depends on one getting its first version, the entry
  // taken for it (ADR-102).
  record: "generated" | "verified" | "dependency_versions";
  // For a dependency_versions write: the documents whose first version it
  // takes.
  of?: string;
}

export interface StampPlan {
  changes: StampChange[];
  // Documents left as they are, with the reason (backfill).
  skipped: { path: string; reason: string }[];
}

// The documents among `paths` that validate reports an error for: they
// are fixed first, as new and supersede do. A dependency whose document is
// gone is not: the record comes first, and link removes it after (it
// refuses a document changed without a record), as review records it.
export function withErrors(bundle: Bundle, paths: string[]): string[] {
  const errors = new Set(
    validate(bundle)
      .filter((i) => i.severity === "error" && i.code !== "dependency-target")
      .map((i) => i.file),
  );
  // Other dependency-target errors (a URL, a path outside the bundle, a
  // file that is not a document) still stop it.
  for (const u of buildGraph(bundle).unresolved) {
    if (u.kind !== "references" && u.reason !== "missing") errors.add(u.from);
  }
  return paths.filter((p) => errors.has(p));
}

// What stale reads of a bundle, which does not change while it is read.
interface StaleState {
  report: ReturnType<typeof stale>;
}
const staleStates = new WeakMap<Bundle, StaleState>();

// The dependencies of the document at `path` that changed after it was
// last looked at (older-than-dependency in stale), but for `skip`: a new
// verified would settle them too, though nobody reviewed the document
// against them (ADR-072). So would review's generated, which is checked
// too; stamp's generated records an edit, and is not. A document with no
// date is older than every dependency that has one.
export function hiddenDependencies(
  bundle: Bundle,
  path: string,
  skip: Iterable<string> = [],
): string[] {
  const left = new Set(skip);
  // Once per bundle: stamp and assess check many documents of one bundle.
  let state = staleStates.get(bundle);
  if (state === undefined) {
    const graph = buildGraph(bundle);
    const updated = lastUpdated(bundle);
    state = { report: stale(bundle, graph, updated) };
    staleStates.set(bundle, state);
  }
  const { report } = state;
  // The documents of its review requests: stale lists the document for
  // each while the request is there, so a record now hides none of them.
  const concept = bundle.concepts.get(path);
  if (concept !== undefined) {
    for (const r of reviewRequests(concept)) {
      if (r.because === null) continue;
      const resolved = resolvePath(r.because, path);
      const t = resolved === null ? null : conceptAt(bundle, resolved);
      if (t !== null) left.add(t);
    }
  }
  // A document with no record is not compared with its dependencies, so
  // stale shows no change of theirs that its first record would hide: it
  // is taken as written against them as they are now, as stamp's first
  // record takes it (ADR-097).
  const found = report.unknown.includes(path)
    ? []
    : (report.stale.find((d) => d.path === path)?.reasons ?? [])
        .filter((r) => r.kind === "older-than-dependency")
        .map((r) => r.dependency)
        .filter((d): d is string => d !== undefined);
  return [...new Set(found.filter((d) => !left.has(d)))].sort();
}

// The refusal for hiddenDependencies, or null when there are none.
export function hiddenError(
  bundle: Bundle,
  path: string,
  skip: Iterable<string>,
  option = "--ack",
): Failure | null {
  const hidden = hiddenDependencies(bundle, path, skip);
  if (hidden.length === 0) return null;
  return {
    ...why("older-than-dependency", path),
    error: `${path} is older than ${hidden.join(", ")}, which it depends on: this record would count as a review of those changes too; review the document against them, then give ${option} for each`,
  };
}

// The time to record at for a document (frontmatter `fm`): not before its
// latest record, nor before modified. Without --at (`given`), one second
// after one a little ahead (another writer moved it there, or a clock
// ahead), as the other writers do.
// Whether another document records the version `by` and `at` of `path`
// in dependency_versions (ADR-088), read from the entries as written, so
// a document whose own version cannot be read is checked too.
export function versionHeld(
  bundle: Bundle,
  path: string,
  by: string,
  at: string,
): boolean {
  const key = seenKey(path);
  for (const concept of bundle.concepts.values()) {
    if (concept.path === path) continue;
    const entry = seenOf(concept.frontmatter).get(key);
    if (
      entry !== undefined &&
      entry.verified !== true &&
      entry.by === by &&
      entry.at === at
    ) {
      return true;
    }
  }
  return false;
}

// Whether the document is as new wrote it: created, modified and
// generated all with the by and at given, and no verified. A migrated
// document can have created as generated, but migrate writes modified at
// its own time.
function firstRecord(fm: Record<string, unknown>, stamp: Stamp): boolean {
  const same = (v: unknown) =>
    typeof v === "object" &&
    v !== null &&
    (v as Record<string, unknown>).by === stamp.by &&
    (v as Record<string, unknown>).at === stamp.at;
  return same(fm.created) && same(fm.modified) && fm.verified === undefined;
}

export function recordStamp(
  path: string,
  fm: Record<string, unknown>,
  stamp: Stamp,
  given: boolean,
  // Whether the write writes generated (a change of meaning).
  writesGenerated = false,
  // Whether another document records the version of these by and at:
  // only then would a generated with them hide the change from it
  // (ADR-110). Without it, every such record is refused.
  held?: (by: string, at: string) => boolean,
): Stamp | Failure {
  const latest = Math.max(
    ...[
      ...latestRecords(fm).map((e) =>
        typeof e === "object" && e !== null
          ? (e as Record<string, unknown>).at
          : e,
      ),
      (fm.modified as Record<string, unknown> | null | undefined)?.at,
    ]
      .filter((v): v is string => typeof v === "string" && DATETIME.test(v))
      .map((v) => new Date(v).getTime())
      // A date of the right form that is no day (month 13) is left out,
      // or Math.max would be NaN and every check below would pass.
      .filter(Number.isFinite),
    Number.NEGATIVE_INFINITY,
  );
  // A date ahead of the clock cannot be passed: --at must not be in the
  // future, so the date itself is fixed first.
  if (latest > Date.now() + CLOCK_AHEAD_MS) {
    return {
      ...why("future-date", path, null),
      error: `${path} has a record or modified in the future; fix that date by hand first`,
    };
  }
  let docStamp = stamp;
  if (
    !given &&
    latest >= new Date(stamp.at).getTime() &&
    Number.isFinite(latest)
  ) {
    docStamp = {
      ...stamp,
      at: isoSeconds(latest + 1000),
    };
  }
  if (new Date(docStamp.at).getTime() < latest) {
    return {
      ...why("at-before-record", path, null),
      error: `${path} has a record or modified later than ${stamp.at}; give a later --at`,
    };
  }
  // The version dependents compare with is made from generated's by and
  // at (ADR-088): a record with both as they are would not move it.
  const g = fm.generated as Record<string, unknown> | null | undefined;
  if (
    given &&
    writesGenerated &&
    typeof g === "object" &&
    g !== null &&
    g.by === docStamp.by &&
    g.at === docStamp.at &&
    // Allowed only for the first record after new (created as generated)
    // that no document has taken the version of yet (ADR-110).
    !(
      firstRecord(fm, docStamp) &&
      held !== undefined &&
      !held(docStamp.by, docStamp.at)
    )
  ) {
    return {
      ...why("at-before-record", path, null),
      error: `${path} has a generated with this by and at; give a later --at`,
    };
  }
  return docStamp;
}

// generated (or, with `verified`, a new entry of verified) for each of
// `paths` (bundle paths), at `stamp`, with the hash of the content as it
// is; modified too (ADR-063). Review requests are left: removing their
// entry settles them (ADR-067).
export function planStamp(
  bundle: Bundle,
  paths: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    verified?: boolean;
    given?: boolean;
    // Dependencies whose changes the person looked at too (--ack), and
    // false to leave the check to the caller (ADR-072).
    ack?: string[];
    check?: boolean;
    // false: the caller checked the errors of the text it passes.
    errors?: boolean;
    // What the person did, which the table in record-kind decides the
    // hashes by (ADR-088). By default "reviewed" for verified, "changed"
    // for generated.
    kind?: RecordKind;
    // For a "changed" write: dependencies taken at their version now (a
    // draft's link records the ones new to it, written against them).
    also?: string[];
    // stamp (and propose_stamp) only: a document recorded as it is for the
    // first time gives its dependents that version (ADR-103).
    firstVersion?: boolean;
  } = {},
): StampPlan | Failure {
  // The entry check (ADR-082), unless the caller ran it on the text it
  // passes.
  if (options.errors !== false) {
    const refused = entryCheck(bundle, paths);
    if (refused !== null) return refused;
    const broken = withErrors(bundle, paths);
    if (broken.length > 0) {
      return {
        ...why("validate-errors", null, null),
        error: `validate reports errors in ${broken.join(", ")}; fix them first`,
      };
    }
  }
  const changes: StampChange[] = [];
  const befores: (Frontmatter | null)[] = [];
  const kind: RecordKind =
    options.kind ?? (options.verified ? "reviewed" : "changed");
  for (const path of [...new Set(paths)]) {
    const before = read(path);
    // Not before the latest record, nor before modified: an older record
    // would not be the latest, so it would settle nothing, and modified
    // would go back.
    const parsed = parseDocument(before);
    let docStamp = stamp;
    if (parsed.ok && parsed.frontmatter !== null) {
      const fm = parsed.frontmatter;
      // generated for a content that has not changed since its record
      // would make what depends on it look out of date for nothing.
      // A review that changed the meaning decides that itself: one with no
      // change of the content tells a change of a dependency (ADR-098).
      if (!options.verified && kind !== "reviewed-changed") {
        // Refused when the content is what Adaptrace last wrote or
        // recorded (content_sha256, ADR-086), generated is the latest
        // record, and no review request is left. A request left tells of a
        // rewrite or a dependency changed since generated, which the person
        // may record as a change. A newer verified is a review: the meaning
        // change it may have missed is still recorded with generated.
        // generated moves the version its dependents compare with
        // (ADR-088), whether or not the content changed.
        const base = baselineHash(fm);
        const requests = fm.review_requested;
        if (
          base.kind === "hash" &&
          sameHash(base.hash, contentHash(fm, parsed.body, path)) &&
          latestRecords(fm).includes(fm.generated) &&
          !(Array.isArray(requests) && requests.length > 0)
        ) {
          return {
            ...why("no-change-since-record", path, null),
            error: `${path}: its content has not changed since its latest record: no record is needed for a change of other keys (set only modified); to record a review, use adaptrace review, with --meaning-changed when a change of a dependency changed its meaning`,
          };
        }
      }
      const timed = recordStamp(
        path,
        fm,
        stamp,
        options.given ?? false,
        !options.verified,
        (by, at) => versionHeld(bundle, path, by, at),
      );
      if ("error" in timed) return timed;
      docStamp = timed;
    }
    // A review moves the document past every dependency: one changed
    // since must have been looked at too (ADR-072).
    if (options.verified && options.check !== false) {
      const refused = hiddenError(bundle, path, options.ack ?? []);
      if (refused !== null) return refused;
    }
    if (documentHash(before, path) === null) {
      return {
        ...why("unreadable-frontmatter", path, null),
        error: `${path} cannot be read; fix its frontmatter first`,
      };
    }
    const record = { ...docStamp };
    let text: string | null;
    if (options.verified) {
      text = addVerified(before, record);
      if (text === null) {
        return {
          ...why("unsafe-edit", path, null),
          error: `${path}: could not add to verified without losing an earlier entry; edit it by hand`,
        };
      }
    } else {
      // A new generated takes the place of the one there, keeping its
      // other items (as supersede does), and of the legacy timestamp.
      const g = parsed.ok ? parsed.frontmatter?.generated : undefined;
      // Not its sha256: the hash is kept in content_sha256 (ADR-086).
      const { sha256: _, ...kept } =
        g !== null && typeof g === "object" && !Array.isArray(g)
          ? (g as Record<string, unknown>)
          : {};
      text = safeEdit(before, { generated: { ...kept, ...record } }, [
        "timestamp",
      ]);
      if (text !== null && comments(text) < comments(before)) {
        return {
          ...why("unsafe-edit", path, null),
          error: `${path}: writing generated would remove a comment in the frontmatter; edit it by hand`,
        };
      }
      // One generated, as intended, and no timestamp left (a quoted key is
      // not edited but added again).
      if (text === null) {
        return {
          ...why("unsafe-edit", path, null),
          error: `${path}: generated cannot be written safely (a quoted key, for example); edit it by hand`,
        };
      }
    }
    // The content recorded, in content_sha256 (ADR-086), and what the
    // dependents compare with (ADR-088).
    const baselined = withRecordedContent(withModified(text, docStamp), path);
    if (baselined === null)
      return {
        ...why("unsafe-edit", path, null),
        error: `${path}: ${UNSAFE_BASELINE}`,
      };
    changes.push({
      path,
      before,
      text: baselined,
      record: options.verified ? "verified" : "generated",
    });
    befores.push(parsed.ok ? parsed.frontmatter : null);
  }
  // The versions of the dependencies reviewed (ADR-088): all for a review,
  // none for an edit but on a first record. From the bundle as this call
  // leaves it, so a dependency recorded in the same write is taken at its
  // new version, whichever order the documents are named in.
  const after = withFiles(
    bundle,
    changes.map((c) => ({ path: c.path, text: c.text })),
  );
  for (const [n, change] of changes.entries()) {
    // A review takes each dependency at its version after this write: one
    // that changes in this write must be looked at too.
    if (
      reviewsDependencies(kind) &&
      changes.length > 1 &&
      options.check !== false
    ) {
      const refused = hiddenError(after, change.path, options.ack ?? []);
      if (refused !== null) return refused;
    }
    const recorded = withRecordedDependencies(
      change.text,
      change.path,
      after,
      kind,
      befores[n] ?? null,
      options.also,
    );
    if (recorded === null) {
      return {
        ...why("unsafe-edit", change.path, null),
        error: `${change.path}: ${UNSAFE_SEEN}`,
      };
    }
    change.text = recorded;
  }
  // A document recorded as it is for the first time: its dependents with
  // no entry for it take that version (ADR-103).
  if (options.firstVersion !== true) return { changes, skipped: [] };
  const planned = new Map(changes.map((c) => [c.path, c]));
  const dependents = firstVersionDependents(
    bundle,
    withFiles(
      bundle,
      changes.map((c) => ({ path: c.path, text: c.text })),
    ),
    changes.map((c) => c.path),
    stamp,
    (p) => planned.get(p)?.text ?? readFileSync(join(bundle.root, p), "utf8"),
  );
  if ("error" in dependents) return dependents;
  for (const d of dependents) {
    // One recorded in this write takes the entry in its own text.
    const own = planned.get(d.path);
    if (own !== undefined) {
      own.text = d.text;
      continue;
    }
    changes.push({
      path: d.path,
      before: d.before,
      text: d.text,
      record: "dependency_versions",
      of: d.dependency,
    });
  }
  return { changes, skipped: [] };
}
