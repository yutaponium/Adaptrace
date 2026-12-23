// The records migrate writes in a bundle of format 2 (ADR-135, specs/004),
// so that a change without a record can be recorded before the migration to
// format 3: stamp's and review's rules, with the hashes and the entries of
// format 2. The commands of those names write the format of this version.
import { formIssues, refusalOf, withErrors } from "../../../checks/conformance";
import { type Failure, usageError, why } from "../../../checks/refusal";
import { type Bundle, type Concept, withFiles } from "../../../core/bundle";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "../../../core/frontmatter";
import {
  type ContentHash,
  recordHash,
  sameHash,
  UNSAFE_BASELINE,
} from "../../../core/hash";
import { reviewRequests } from "../../../core/history";
import { documentAt } from "../../../core/lifecycle";
import type { RecordKind } from "../../../core/record-kind";
import {
  latestRecords,
  newestEntries,
  wellFormedRecord,
} from "../../../core/record-read";
import { type Stamp, timeOf, withModified } from "../../../core/stamps";
import { ackedDocuments } from "../../link";
import {
  type ReviewChange,
  settledBecause,
  unchangedError,
} from "../../review";
import { hiddenFailure, recordStamp, withEntry } from "../../stamp";
import { firstVersionDependents } from "./first-version";
import {
  asRecorded,
  baselineHash,
  conceptHash,
  safeBaseline,
  V1,
} from "./hash";
import {
  dependencyState,
  propagatingTargets,
  UNSAFE_SEEN,
  withRefreshedSeen,
  withSeen,
} from "./seen";
import { isRetired } from "./standing";

interface Written {
  path: string;
  before: string;
  text: string;
}

// `text` with the record, modified and content_sha256 written: all but
// dependency_versions, which is written from the bundle this leaves.
function withContentRecord(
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
  const hashed = safeBaseline(dated, path);
  if (hashed === null) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: ${UNSAFE_BASELINE}`,
    };
  }
  return withRefreshedSeen(dated, hashed);
}

const unsafeSeen = (path: string): Failure => ({
  ...why("unsafe-edit", path, null),
  error: `${path}: ${UNSAFE_SEEN}`,
});

// migrate <document>... --stamp: the content of each document as it is,
// recorded as a change that is no review (generated), as adaptrace stamp
// records it. Those that depend on a document recorded for the first time
// take that version (ADR-103).
export function planStamped(
  bundle: Bundle,
  paths: readonly string[],
  read: (path: string) => string,
  stamp: Stamp,
  given: boolean,
): { stamped: Written[]; dependents: Written[] } | Failure {
  const named = [...new Set(paths)];
  const issues = formIssues(bundle, named, {
    errors: false,
    migrated: true,
    method: V1,
  }).map((i) => refusalOf(bundle.root, i));
  if (issues.length > 0) {
    return { error: issues.map((r) => r.message).join("; "), refusals: issues };
  }
  const broken = withErrors(bundle, named);
  if (broken.length > 0) {
    return {
      ...why("validate-errors", null, null),
      error: `validate reports errors in ${broken.join(", ")}; fix them first`,
    };
  }
  const stamped: Written[] = [];
  for (const path of named) {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) continue;
    const fm = concept.frontmatter;
    // As stamp: a generated for a content that did not change would make
    // what depends on it look out of date for nothing.
    if (
      asRecorded(concept) === true &&
      latestRecords(fm).includes(fm.generated) &&
      reviewRequests(concept).length === 0
    ) {
      return {
        ...why("no-change-since-record", path, null),
        error: `${path}: its content has not changed since its latest record: no record is needed for a change of other keys`,
      };
    }
    const before = read(path);
    const text = withContentRecord(path, before, stamp, {
      verified: false,
      given,
    });
    if (typeof text !== "string") return text;
    stamped.push({ path, before, text });
  }
  const after = withFiles(bundle, stamped);
  for (const s of stamped) {
    const text = withSeen(s.text, s.path, after, {
      kind: "edit",
      before: bundle.concepts.get(s.path)?.frontmatter ?? null,
    });
    if (text === null) return unsafeSeen(s.path);
    s.text = text;
  }
  const planned = new Map(stamped.map((s) => [s.path, s]));
  const firsts = firstVersionDependents(
    bundle,
    withFiles(bundle, stamped),
    named,
    stamp,
    (p) => planned.get(p)?.text ?? read(p),
  );
  if ("error" in firsts) return firsts;
  const dependents: Written[] = [];
  for (const d of firsts) {
    // One recorded in this write takes the entry in its own text.
    const own = planned.get(d.path);
    if (own !== undefined) own.text = d.text;
    else dependents.push({ path: d.path, before: d.before, text: d.text });
  }
  return { stamped, dependents };
}

// The dependencies of the document at `path` that changed since it was last
// reviewed, but for `skip` and those its review requests are about, which
// stay listed: a review recorded now would hide the change.
function hiddenDependencies(
  bundle: Bundle,
  path: string,
  skip: Iterable<string> = [],
): string[] {
  const concept = bundle.concepts.get(path);
  if (concept === undefined || isRetired(bundle, path)) return [];
  const left = new Set(skip);
  for (const { because } of reviewRequests(concept)) {
    const at = because === null ? null : documentAt(bundle, because, path);
    if (at !== null) left.add(at);
  }
  return propagatingTargets(bundle, concept.frontmatter, path).filter(
    (t) =>
      !left.has(t) &&
      !isRetired(bundle, t) &&
      (dependencyState(bundle, path, t)?.since ?? null) !== null,
  );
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
  const generated = changed || !generatedKept || frontmatterMoved(doc) === true;
  // A meaning changed in the review changed the content: one still what
  // Adaptrace last wrote or recorded changed nothing (ADR-086).
  if (
    changed &&
    unchangedSinceRecord(doc) &&
    !hasReasonToReview(bundle, path, entries)
  ) {
    return {
      ...why("meaning-unchanged", path, null),
      error: unchangedError(path, "--meaning-changed"),
    };
  }
  const refused = hiddenFailure(
    path,
    hiddenDependencies(bundle, path, [
      ...ack,
      ...settledBecause(bundle, path, entries, kept),
    ]),
  );
  if (refused !== null) return refused;
  const before = read(path);
  const edited =
    unset.length === 0 && Object.keys(set).length === 0
      ? before
      : safeEdit(before, set, unset);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: its records cannot be rewritten safely (a comment, a quoted key or another form the edit would change); edit the frontmatter by hand`,
    };
  }
  // A person reviewed the whole document (ADR-084, ADR-088). A generated
  // only made anew is no change of meaning.
  const kind: RecordKind =
    changed || frontmatterMoved(doc) === true ? "reviewed-changed" : "reviewed";
  const recorded = withContentRecord(path, edited, stamp, {
    verified: !generated,
    given: options.given ?? false,
  });
  if (typeof recorded !== "string") return recorded;
  const text = withSeen(
    recorded,
    path,
    withFiles(bundle, [{ path, text: recorded }]),
    { kind: "review" },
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
    kind,
  };
}

// Whether the title, a dependency key or sources changed after Adaptrace
// last wrote or recorded the content (content_sha256, ADR-086); without
// one, the sha256 an earlier version wrote in the newest entries tell it.
// null when neither has a hash this version reads.
function frontmatterMoved(doc: Concept): boolean | null {
  const now = conceptHash(doc).frontmatter;
  const base = baselineHash(doc.frontmatter);
  if (base.kind === "hash") return base.hash.frontmatter !== now;
  if (base.kind !== "none") return null;
  const legacy = legacyHashes(doc, true).map((h) => h.frontmatter);
  return legacy.length === 0 ? null : !legacy.includes(now);
}

// Whether the content is the one Adaptrace last wrote or recorded. Not past
// a request whose at cannot be read, which may be newer; frontmatterMoved
// passes it over, as it errs toward a change.
function unchangedSinceRecord(doc: Concept): boolean {
  if (baselineHash(doc.frontmatter).kind === "none") {
    return legacyHashes(doc, false).some((h) => sameHash(h, conceptHash(doc)));
  }
  return asRecorded(doc) === true;
}

function legacyHashes(doc: Concept, skipUnreadable: boolean): ContentHash[] {
  return newestEntries(doc.frontmatter, { skipUnreadable })
    .map(recordHash)
    .flatMap((r) => (r.kind === "hash" ? [r.hash] : []));
}

// Whether something tells the meaning may have changed without a change of
// the content (ADR-098).
function hasReasonToReview(
  bundle: Bundle,
  path: string,
  requests: readonly unknown[],
): boolean {
  return requests.length > 0 || hiddenDependencies(bundle, path).length > 0;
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
