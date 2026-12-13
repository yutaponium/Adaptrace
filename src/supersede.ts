import { type Bundle, type Concept, withFiles } from "./bundle";
import { entryCheck } from "./conformance";
import { hashDrift, latestRecords, staleGenerated } from "./drift";
import { firstVersionDependents } from "./first-version";
import {
  addReviewRequest,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "./frontmatter";
import { dependencyTarget, dependencyTargets } from "./graph";
import { contentDate, openReviewRequests } from "./history";
import {
  withRecord,
  withRecordedContent,
  withRecordedDependencies,
} from "./record-kind";
import { usageError } from "./refusal";
import { DATETIME, RELINKED_KEYS } from "./schema";
import { propagatingTargets } from "./seen";
import { CLOCK_AHEAD_MS, isoSeconds, recordTime } from "./stamps";

// Whether a document never recorded, with review requests, changed after
// Adaptrace last wrote it (content_sha256, ADR-086): by hand. One without
// content_sha256 cannot tell: the entry check refuses it, and the caller
// asks it before telling the drift. For a relinked document, staleGenerated
// tells a change first; the new document is asked before anything else.
function requestDrift(doc: Concept): boolean {
  if (latestRecords(doc.frontmatter).length > 0) return false;
  const requests = doc.frontmatter.review_requested;
  if (!Array.isArray(requests) || requests.length === 0) return false;
  const sides = hashDrift(doc);
  return sides === null || sides.length > 0;
}

// Whether nobody changed the content of a document (its text at `path`)
// since Adaptrace last wrote or recorded it, as content_sha256 shows
// (ADR-086). After the entry check (ADR-082), only a document never
// recorded has none: no record, so no change is hidden.
function cleanByHash(text: string, path: string): boolean {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return false;
  const sides = hashDrift({
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    path,
  });
  return sides === null || sides.length === 0;
}

// The keys of the old document that the new one takes over: what it was
// for. derived_from is where it came from, which the new one has its own of.
export const INHERITED_KEYS = ["satisfies", "depends_on", "blocks"] as const;

export type NotInherited = "missing" | "deprecated" | "invalid";

export interface Relink {
  key: string;
  // The value written before, and the bundle path it becomes.
  from: string;
  to: string;
}

export interface SupersedeChange {
  path: string;
  before: string;
  text: string;
  // What changed, for the report.
  relinked: Relink[];
  // The time of the review request on a moved document (ADR-065), and
  // whether this run adds it (false: an open one for the new document was
  // there already).
  requested: string | null;
  requestAdded: boolean;
  inherited: { key: string; to: string }[];
  // Entries of the old document not taken over: they name no document, a
  // deprecated one, or the value is not a path or a list of paths.
  notInherited: { key: string; from: string; reason: NotInherited }[];
  dropped: { key: string; from: string }[];
  addedSupersedes: boolean;
  deprecated: boolean;
  // The new generated.at, when it changes (the new document only).
  stamped: string | null;
  // For a document only taking the first version of documents it depends
  // on (ADR-102): those documents. Null for the others.
  firstVersionOf: string | null;
}

export interface SupersedePlan {
  old: string;
  new: string;
  changes: SupersedeChange[];
  // Documents now pointing at the new one: they were written for the old
  // one. Each gets a review request (review_requested), so stale lists it
  // until its entry is removed after a review (ADR-065, ADR-067).
  review: string[];
  // Live documents that already block the new one, while the old one is
  // not yet deprecated: moved by an earlier run, or written for the new one.
  blocking: string[];
  // Documents the new one now blocks, taken over from the old one: they may
  // be work for the old one only. stale does not show them.
  waiting: string[];
  // Live documents that name the old one in changes: left as they are.
  requests: string[];
  // Markdown files whose frontmatter cannot be read: not checked.
  unreadable: string[];
}

// `set` with modified added just before generated, so a generated new to
// the file comes after it, as new documents have them.
function withModifiedFirst(
  set: Record<string, unknown>,
  modified: { by: string; at: string },
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(set)) {
    if (k === "generated") out.modified = modified;
    out[k] = v;
  }
  if (!("modified" in out)) out.modified = modified;
  return out;
}

export function same(written: unknown, value: string[]): unknown {
  // A single value stays a scalar if it was written as one, or is new.
  const scalar =
    written === undefined || written === null || typeof written === "string";
  return scalar && value.length === 1 ? value[0] : value;
}

// Replaces `oldPath` with `newPath` (ADR-053): the new document supersedes
// the old one and takes over what it satisfied, depended on and blocked;
// the old one becomes deprecated; live documents that depend on it, are
// derived from it, satisfy it or block it point at the new one instead. The
// new document takes over a role, so its generated becomes `stamp.by` at
// `at`: who decided the replacement (ADR-100). The moved documents keep their generated: Adaptrace
// rewrote them, and nobody has checked their content yet. Each gets a
// review request instead (ADR-065), which stale lists until its entry is
// removed after a review (ADR-067), through any key, even after a run that
// failed part way.
// The latest records and modified: a time written must not be before any
// of them, as stamp chooses it (ADR-080). modified counts as a record:
// the same instant is allowed, a later one moves the time.
// A time as whole seconds, rounded up: one shown or written in place of a
// time with a fraction of a second is not before it.
function upToSecond(t: number): string {
  return isoSeconds(Math.ceil(t / 1000) * 1000);
}

function timedEntries(fm: Record<string, unknown>): unknown[] {
  const modified = fm.modified;
  return [
    ...latestRecords(fm),
    ...(modified === undefined || modified === null ? [] : [modified]),
  ];
}

export function planSupersede(
  bundle: Bundle,
  oldPath: string,
  newPath: string,
  read: (path: string) => string,
  // given: the time came from --at, not the clock.
  stamp: { by: string; at: string; given?: boolean },
): SupersedePlan | { error: string } {
  if (oldPath === newPath) {
    return usageError("the old and the new document are the same");
  }
  const oldDoc = bundle.concepts.get(oldPath);
  const newDoc = bundle.concepts.get(newPath);
  if (oldDoc === undefined || newDoc === undefined) {
    return usageError("both documents must be in the bundle");
  }
  if (newDoc.frontmatter.status === "deprecated") {
    return { error: `${newPath} is deprecated` };
  }
  if (dependencyTargets(newDoc.frontmatter.supersedes) === null) {
    return {
      error: `supersedes in ${newPath} is not a path or a list of paths; fix it first`,
    };
  }
  // The generated written on the new document takes its content now: a
  // hand edit after an earlier supersede relinked it (content_sha256)
  // would be recorded as this supersede's.
  if (requestDrift(newDoc)) {
    // A document the entry check refuses is told its remedy, not stamp.
    const refused = entryCheck(bundle, [newPath]);
    if (refused !== null) return { error: refused };
    return {
      error: `${newPath}: its content changed after Adaptrace last wrote it (content_sha256) with no record; record it with adaptrace stamp, then run supersede again`,
    };
  }
  // Not back in time: the moved documents must end up older than it.
  // Read as stale reads it: a full datetime with an offset, or none.
  const dated = contentDate(newDoc);
  const current = dated?.raw;
  const source = dated?.source ?? "generated.at";
  let at = stamp.at;
  // Far ahead of the clock: no time to write can be later, so the date
  // itself must be fixed, with or without --at.
  if (
    typeof current === "string" &&
    new Date(current).getTime() > Date.now() + CLOCK_AHEAD_MS
  ) {
    return {
      error: `${newPath}'s ${source} (${current}) is in the future; fix it first`,
    };
  }
  const ahead =
    typeof current === "string"
      ? new Date(current).getTime() - new Date(at).getTime()
      : 0;
  // Without --at, a clock a few minutes fast that wrote it is no error.
  // Measured from the clock, as the check above, not from `at` (whole
  // seconds), so the two agree.
  if (!stamp.given && typeof current === "string" && ahead > 0) {
    if (new Date(current).getTime() <= Date.now() + CLOCK_AHEAD_MS) {
      at = current;
    }
  }
  // Nor before a verified a little ahead (another writer moved it there):
  // its time, as for generated above.
  // Its review requests count too: the hashed generated must be its
  // newest entry, which review compares the content with.
  // A record may share the instant (any of the newest entries matching
  // counts); a request may not, as its hash is of the content before.
  // Only full datetimes with an offset are read, as stale reads dates.
  const atOf = (e: unknown): string | null => {
    const v =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : e;
    return typeof v === "string" && DATETIME.test(v) ? v : null;
  };
  // Ahead of the clock by more than this (less a second, so that a time
  // moved past it stays within the limit): fixed by hand.
  const tooFarAhead = (t: number) => t >= Date.now() + CLOCK_AHEAD_MS - 1000;
  const newTimes = [
    ...timedEntries(newDoc.frontmatter).map((e) => ({
      v: atOf(e),
      request: false,
    })),
    ...(Array.isArray(newDoc.frontmatter.review_requested)
      ? newDoc.frontmatter.review_requested
      : []
    ).map((e) => ({ v: atOf(e), request: true })),
  ].flatMap(({ v, request }) =>
    v === null ? [] : [{ v, t: new Date(v).getTime(), request }],
  );
  const pastNew = (x: { t: number; request: boolean }) =>
    x.request ? x.t >= new Date(at).getTime() : x.t > new Date(at).getTime();
  if (!stamp.given) {
    for (const x of newTimes) {
      if (!pastNew(x) || tooFarAhead(x.t)) continue;
      // A record keeps its spelling, unless a fraction of a second would
      // be written: then the whole second after it.
      at = x.request
        ? isoSeconds(x.t + 1000)
        : x.t % 1000 === 0
          ? x.v
          : upToSecond(x.t);
    }
    // Nor at or before an entry of a document it rewrites (a record or a
    // request written in the same second, or by a clock a little ahead):
    // one second after it, as stamp moves its time. Its request must be
    // the newest entry there (below).
    for (const doc of bundle.concepts.values()) {
      if (doc.path === oldPath || doc.path === newPath) continue;
      if (doc.frontmatter.status === "deprecated") continue;
      const fm = doc.frontmatter;
      const relinks = RELINKED_KEYS.some((key) =>
        (dependencyTargets(fm[key]) ?? []).some(
          (v) => dependencyTarget(bundle, v, doc.path) === oldPath,
        ),
      );
      if (!relinks) continue;
      const entries = [
        ...latestRecords(fm),
        ...(Array.isArray(fm.review_requested) ? fm.review_requested : []),
      ];
      // modified may share the instant (ADR-080): it moves the time only
      // when it is later.
      const m = recordTime(fm.modified);
      if (!Number.isNaN(m) && m > new Date(at).getTime() && !tooFarAhead(m)) {
        // Rounded up: a fraction of a second must not leave it before m.
        at = upToSecond(m);
      }
      for (const e of entries) {
        const v =
          e !== null && typeof e === "object"
            ? (e as Record<string, unknown>).at
            : e;
        if (typeof v !== "string" || !DATETIME.test(v)) continue;
        const t = new Date(v).getTime();
        // Not past the clock-ahead limit: a time further ahead is fixed
        // by hand (below).
        if (t >= new Date(at).getTime() && !tooFarAhead(t)) {
          at = isoSeconds(t + 1000);
        }
      }
    }
  }
  if (
    typeof current === "string" &&
    new Date(at).getTime() < new Date(current).getTime()
  ) {
    return {
      error: stamp.given
        ? `the time to write (${at}) is before ${newPath}'s ${source} (${current}); give a later --at`
        : `${newPath}'s ${source} (${current}) is in the future; fix it first`,
    };
  }
  for (const key of RELINKED_KEYS) {
    if (dependencyTargets(newDoc.frontmatter[key]) === null) {
      return {
        error: `${key} in ${newPath} is not a path or a list of paths; fix it first`,
      };
    }
  }
  const newValue = `/${newPath}`;
  // Every document written gets this modified (ADR-063), or keeps its own
  // when that is later: an --at in the past does not move it back.
  const modified = { by: stamp.by, at };
  // A later modified stays as written: who changed it then, and when. Only a
  // full datetime with an offset is read, as stale reads dates.
  const modifiedFor = (fm: Record<string, unknown>) => {
    const m = fm.modified as Record<string, unknown> | null | undefined;
    const later =
      m !== null &&
      typeof m === "object" &&
      !Array.isArray(m) &&
      typeof m.by === "string" &&
      m.by.trim() !== "" &&
      typeof m.at === "string" &&
      DATETIME.test(m.at) &&
      new Date(m.at).getTime() > new Date(at).getTime();
    return later ? null : modified;
  };
  // `set` with this modified, or without the key when the document keeps
  // its own, left as written.
  const withModifiedOf = (
    fm: Record<string, unknown>,
    set: Record<string, unknown>,
  ) => {
    const m = modifiedFor(fm);
    return m === null ? set : withModifiedFirst(set, m);
  };
  // The entry check (ADR-082): the new and the old document, and every
  // live document it relinks.
  {
    const relinked = [...bundle.concepts.values()]
      .filter(
        (doc) =>
          doc.path !== oldPath &&
          doc.path !== newPath &&
          doc.frontmatter.status !== "deprecated" &&
          RELINKED_KEYS.some((key) =>
            (dependencyTargets(doc.frontmatter[key]) ?? []).some(
              (v) => dependencyTarget(bundle, v, doc.path) === oldPath,
            ),
          ),
      )
      .map((doc) => doc.path);
    // The old one only when it is not deprecated yet: one deprecated before
    // (a run that stopped) is not written again.
    const old =
      bundle.concepts.get(oldPath)?.frontmatter.status === "deprecated"
        ? []
        : [oldPath];
    const refused = entryCheck(bundle, [newPath, ...old, ...relinked]);
    if (refused !== null) return { error: refused };
  }
  const changes: SupersedeChange[] = [];
  const review: string[] = [];
  const requests: string[] = [];
  // Documents whose frontmatter could not be edited safely.
  const unsafe: string[] = [];
  // Drafts moved, with their frontmatter before (ADR-096).
  const drafts: { path: string; before: Frontmatter }[] = [];
  // The latest entry at or after --at among the documents it rewrites:
  // one error names the time every one of them is before.
  let early: { path: string; at: number; same: boolean } | null = null;

  // The new document; written first, but only known to change once the
  // documents that point at the old one are.
  const fm = newDoc.frontmatter;
  const set: Record<string, unknown> = {};
  const inherited: { key: string; to: string }[] = [];
  const notInherited: SupersedeChange["notInherited"] = [];
  const dropped: { key: string; from: string }[] = [];
  let addedSupersedes = false;
  {
    for (const key of RELINKED_KEYS) {
      const written = dependencyTargets(fm[key]) ?? [];
      // Pointing at the old document would point at itself once moved.
      const kept = written.filter(
        (v) => dependencyTarget(bundle, v, newPath) !== oldPath,
      );
      for (const v of written) {
        if (!kept.includes(v)) dropped.push({ key, from: v });
      }
      const taken: string[] = [];
      if ((INHERITED_KEYS as readonly string[]).includes(key)) {
        const has = new Set(
          kept.map((v) => dependencyTarget(bundle, v, newPath) ?? v),
        );
        const old = dependencyTargets(oldDoc.frontmatter[key]);
        if (old === null) {
          notInherited.push({
            key,
            from: JSON.stringify(oldDoc.frontmatter[key]),
            reason: "invalid",
          });
        }
        for (const v of old ?? []) {
          const to = dependencyTarget(bundle, v, oldPath);
          if (to === newPath || to === oldPath) continue;
          // A link that is already broken stays with the old document.
          if (to === null) {
            notInherited.push({ key, from: v, reason: "missing" });
            continue;
          }
          // Nor a link to a deprecated document: health would report it.
          if (bundle.concepts.get(to)?.frontmatter.status === "deprecated") {
            notInherited.push({ key, from: v, reason: "deprecated" });
            continue;
          }
          const value = `/${to}`;
          if (has.has(to)) continue;
          has.add(to);
          taken.push(value);
          inherited.push({ key, to: value });
        }
      }
      if (kept.length !== written.length || taken.length > 0) {
        const value = [...kept, ...taken];
        if (value.length === 0) set[key] = undefined;
        else set[key] = same(fm[key], value);
      }
    }
    const supersedes = dependencyTargets(fm.supersedes) ?? [];
    addedSupersedes = !supersedes.some(
      (v) => dependencyTarget(bundle, v, newPath) === oldPath,
    );
    if (addedSupersedes) {
      const value = [...supersedes, `/${oldPath}`];
      set.supersedes =
        fm.supersedes === undefined || fm.supersedes === null
          ? `/${oldPath}`
          : same(fm.supersedes, value);
    }
  }

  // A value that is not a path or a list of paths, but names the old one.
  const names = (value: unknown, from: string): boolean => {
    const written = dependencyTargets(value);
    if (written !== null) {
      return written.some((v) => dependencyTarget(bundle, v, from) === oldPath);
    }
    // Every string in it, resolved as a path.
    const strings: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === "string") strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v !== null && typeof v === "object") {
        Object.values(v).forEach(walk);
      }
    };
    walk(value);
    return strings.some((v) => dependencyTarget(bundle, v, from) === oldPath);
  };

  // The documents that point at it.
  for (const doc of bundle.concepts.values()) {
    if (doc.path === oldPath) continue;
    if (doc.frontmatter.status === "deprecated") continue;
    const fm = doc.frontmatter;
    if (names(fm.changes, doc.path)) requests.push(doc.path);
    if (doc.path === newPath) continue;
    const set: Record<string, unknown> = {};
    const relinked: Relink[] = [];
    for (const key of RELINKED_KEYS) {
      const written = dependencyTargets(fm[key]);
      // Not readable but naming the old one: not left behind silently.
      if (written === null) {
        if (names(fm[key], doc.path)) {
          unsafe.push(doc.path);
          break;
        }
        continue;
      }
      if (
        !written.some((v) => dependencyTarget(bundle, v, doc.path) === oldPath)
      ) {
        continue;
      }
      // The new document once, where the old one was; one that was there
      // already (several old ones replaced by one) is not written twice.
      const value: string[] = [];
      let placed = written.some(
        (v) => dependencyTarget(bundle, v, doc.path) === newPath,
      );
      for (const v of written) {
        const to = dependencyTarget(bundle, v, doc.path);
        if (to === oldPath) {
          relinked.push({ key, from: v, to: newValue });
          if (!placed) value.push(newValue);
          placed = true;
        } else {
          value.push(v);
        }
      }
      set[key] = same(fm[key], value);
    }
    if (relinked.length === 0 || unsafe.includes(doc.path)) continue;
    // review_requested is a list (ADR-065); anything else is fixed first.
    if (
      fm.review_requested !== undefined &&
      !Array.isArray(fm.review_requested)
    ) {
      return {
        error: `review_requested in ${doc.path} is not a list; fix it first`,
      };
    }
    // One open request for the same new document is enough: a second run,
    // or several old ones replaced by one, adds no other. The request is
    // at the time written; dates do not settle it (ADR-067).
    const matching = openReviewRequests(doc)
      .filter(
        (r) =>
          r.by === "adaptrace/supersede" &&
          r.because !== null &&
          dependencyTarget(bundle, r.because, doc.path) === newPath,
      )
      .sort((a, b) => b.at.getTime() - a.at.getTime());
    const open = matching[0];
    // The request must be the newest entry, as every record is after the
    // ones before it: review compares the content with the newest entry.
    // An open request that is still the newest is kept (and rehashed
    // below); otherwise a new one is added at --at, which must not be
    // before any record or request there, as stamp refuses an earlier
    // one. It may share their instant: the entries at the newest time
    // count together, and its hash is of the content after the rewrite.
    // A value that only looks like a datetime (month 13) is not read.
    const orNever = (t: number) =>
      Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
    const entryTime = (e: unknown) => orNever(recordTime(e));
    const requestEntries = Array.isArray(fm.review_requested)
      ? fm.review_requested
      : [];
    // A draft gets no request: its change is recorded with generated, as
    // link records it, and it is reviewed when approved (ADR-096).
    const draft = fm.status === "draft";
    // A draft keeps every request it has: its generated is written after
    // them all.
    const isOpen = (e: unknown) => {
      if (draft || open === undefined || e === null || typeof e !== "object")
        return false;
      const r = e as Record<string, unknown>;
      return (
        r.by === open.by &&
        String(r.at) === open.raw &&
        r.because === open.because
      );
    };
    const others = Math.max(
      ...latestRecords(fm).map(entryTime),
      ...requestEntries.filter((e) => !isOpen(e)).map(entryTime),
      Number.NEGATIVE_INFINITY,
    );
    const current =
      !draft && open !== undefined && open.at.getTime() > others
        ? open
        : undefined;
    // modified is written with the request, so it does not decide which
    // request is the newest; but the time written must not be before it,
    // as stamp chooses it (ADR-080), or modified would go back.
    // A kept request writes nothing at `at`, so only a date in the future
    // stops it there.
    const modifiedAt = orNever(recordTime(fm.modified));
    const notBefore =
      current === undefined ? Math.max(others, modifiedAt) : modifiedAt;
    if (tooFarAhead(notBefore)) {
      return {
        error: `${doc.path} has a record or request in the future (${upToSecond(notBefore)}); fix that date by hand first`,
      };
    }
    // A draft's generated, hashed, must be its newest entry, and must
    // move its version: not at the instant of a record or request there,
    // as for the new document (modified may share it, ADR-080).
    const time = new Date(at).getTime();
    if (
      current === undefined &&
      (time < notBefore || (draft && time <= others))
    ) {
      const same = draft && time >= notBefore;
      const limit = same ? others : notBefore;
      if (early === null || limit > early.at) {
        early = { path: doc.path, at: limit, same };
      }
      continue;
    }
    const requested = current !== undefined ? current.raw : at;
    const requestAdded = current === undefined;
    const before = read(doc.path);
    // content_sha256 takes the content after the rewrite (ADR-086), so
    // stale-generated can tell that nobody changed it since. Only when
    // nobody changed it before either, as content_sha256 shows: a change
    // made without a record would be taken as Adaptrace's.
    const drift = staleGenerated(bundle, doc);
    if (drift !== undefined) {
      return {
        error: `${doc.path}: ${drift.message}; then run supersede again (stale-generated; a review request written over it would hide that change)`,
      };
    }
    // Never recorded, but a request (an earlier supersede): a content
    // changed since is a change by hand, which content_sha256 written now
    // would take as Adaptrace's.
    if (requestDrift(doc)) {
      const refused = entryCheck(bundle, [doc.path]);
      if (refused !== null) return { error: refused };
      return {
        error: `${doc.path}: its content changed after Adaptrace last wrote it (content_sha256) with no record; record it with adaptrace stamp, then run supersede again`,
      };
    }
    // Checked above: a request written now would hide a change made
    // without a record, so one the hash shows is never written over.
    if (parseDocument(before).ok === false) {
      return {
        error: `${doc.path}: its frontmatter cannot be read; fix it first`,
      };
    }
    if (!cleanByHash(before, doc.path)) {
      return {
        error: `${doc.path}: its content changed without a record; record it, then run supersede again`,
      };
    }
    if (draft) {
      const { sha256: _, ...generated } =
        fm.generated !== null &&
        typeof fm.generated === "object" &&
        !Array.isArray(fm.generated)
          ? (fm.generated as Record<string, unknown>)
          : {};
      const moved = safeEdit(
        before,
        withModifiedOf(fm, {
          ...set,
          generated: { ...generated, by: stamp.by, at },
        }),
      );
      // Its dependency_versions are written once the new document is.
      const hashed =
        moved === null ? null : withRecordedContent(moved, doc.path);
      if (hashed === null) {
        unsafe.push(doc.path);
        continue;
      }
      drafts.push({ path: doc.path, before: fm });
      changes.push({
        path: doc.path,
        before,
        text: hashed,
        relinked,
        requested: null,
        requestAdded: false,
        inherited: [],
        notInherited: [],
        dropped: [],
        addedSupersedes: false,
        deprecated: false,
        stamped: at,
        firstVersionOf: null,
      });
      continue;
    }
    // modified: any change moves it (ADR-063); generated stays.
    const edited = safeEdit(before, withModifiedOf(fm, set));
    // An open request for the same new document asks for the review of
    // this rewrite as well: no new one.
    const requestedText =
      edited === null || current !== undefined
        ? edited
        : addReviewRequest(
            edited,
            {
              by: "adaptrace/supersede",
              at: requested,
              because: newValue,
            },
            "generated",
          );
    // The content Adaptrace wrote, in content_sha256 (ADR-086).
    // An edit (ADR-088): the new document gets no entry in
    // dependency_versions, so stale lists it until reviewed, and the old
    // one's entry goes.
    // Relinked with a review request: no change of meaning, so its
    // dependents keep the version they compare with.
    const recorded =
      requestedText === null
        ? null
        : withRecord(requestedText, doc.path, bundle, "requested", fm);
    const text =
      recorded === null || "error" in recorded ? null : recorded.text;
    if (text === null) {
      unsafe.push(doc.path);
      continue;
    }
    changes.push({
      path: doc.path,
      before,
      text,
      relinked,
      requested,
      requestAdded,
      inherited: [],
      notInherited: [],
      dropped: [],
      addedSupersedes: false,
      deprecated: false,
      stamped: null,
      firstVersionOf: null,
    });
    review.push(doc.path);
  }
  if (early !== null) {
    // One time that clears every entry: the new document's too.
    const own = newTimes
      .filter((x) => pastNew(x) && !tooFarAhead(x.t))
      .reduce<{ t: number; request: boolean } | null>(
        (a, x) => (a === null || x.t > a.t ? x : a),
        null,
      );
    const latest =
      own !== null && own.t > early.at
        ? { path: newPath, at: own.t, request: own.request }
        : { path: early.path, at: early.at, request: early.same };
    return {
      // The same time is refused only for a request of the new document.
      error: `${latest.path} has a record or request at ${upToSecond(latest.at)}, later than the time to write (${at})${latest.request ? " or the same" : ""}; give a later --at`,
    };
  }
  // The new document takes over a role when anything changes, so the moved
  // documents become older than it, and stale lists them.
  const deprecating = oldDoc.frontmatter.status !== "deprecated";
  if (Object.keys(set).length > 0 || changes.length > 0 || deprecating) {
    const unset = Object.keys(set).filter((k) => set[k] === undefined);
    for (const k of unset) delete set[k];
    // Its other items stay, as in migrate-dates; not its sha256, which
    // content_sha256 holds (ADR-086).
    const { sha256: _, ...generated } =
      fm.generated !== null &&
      typeof fm.generated === "object" &&
      !Array.isArray(fm.generated)
        ? (fm.generated as Record<string, unknown>)
        : {};
    // The same instant written with another offset keeps its spelling, if
    // it is one stale reads (a full datetime with an offset).
    const sameInstant =
      dated?.source === "generated.at" &&
      dated.at.getTime() === new Date(at).getTime();
    // At the same instant, generated does not move: it is left as written,
    // so the documents made with it at that time are not made older. When
    // it moves, who decided the replacement made the change, not the one
    // who wrote the document before (ADR-100).
    if (!(sameInstant && typeof generated.by === "string")) {
      set.generated = {
        ...generated,
        by: stamp.by,
        at: sameInstant ? generated.at : at,
      };
    }
    const before = read(newPath);
    const unmodified = safeEdit(before, set, unset);
    // modified too, when anything else changes (ADR-063).
    const text =
      unmodified === null || unmodified === before
        ? unmodified
        : safeEdit(before, withModifiedOf(fm, set), unset);
    // Its generated records the content as written now (ADR-064): a new
    // generated is checked below first, and one kept at the same instant
    // gets it only when the hash shows nobody changed the content before.
    const hashed =
      text === null || text === before
        ? text
        : !sameInstant || cleanByHash(before, newPath)
          ? withRecordedContent(text, newPath)
          : text;
    // An edit (ADR-088): its dependencies stay as last reviewed; on its
    // first record, they are taken as written against.
    const written =
      hashed === null || hashed === text
        ? hashed
        : withRecordedDependencies(
            hashed,
            newPath,
            bundle,
            "edited",
            newDoc.frontmatter,
          );
    // The hashed generated must be its latest record (ADR-064): a later
    // verified would stay the latest, with the hash of the content before.
    if (written !== null && written !== text) {
      // The latest one: a later --at past it clears every entry.
      const entry = newTimes
        .filter(pastNew)
        .reduce<{ t: number; v: string; request: boolean } | null>(
          (a, x) => (a === null || x.t > a.t ? x : a),
          null,
        );
      const later = entry?.v;
      if (later !== undefined && tooFarAhead(new Date(later).getTime())) {
        return {
          error: `${newPath} has a record or request in the future (${String(later)}); fix that date by hand first`,
        };
      }
      if (later !== undefined) {
        // The same time is refused only for a request.
        return {
          error: `${newPath} has a record or request at ${String(later)}, later than the time to write (${at})${entry?.request ? " or the same" : ""}; give a later --at`,
        };
      }
    }
    // A generated moved to `at` with its hash unchanged skips the check
    // above, but must not be before modified either (ADR-081).
    if (written !== null && written === text && !sameInstant) {
      const m = recordTime(fm.modified);
      if (!Number.isNaN(m) && tooFarAhead(m)) {
        return {
          error: `${newPath} has a record or request in the future (${upToSecond(m)}); fix that date by hand first`,
        };
      }
      if (!Number.isNaN(m) && m > new Date(at).getTime()) {
        return {
          error: `${newPath} has a record or request at ${upToSecond(m)}, later than the time to write (${at}); give a later --at`,
        };
      }
    }
    if (written === null) unsafe.unshift(newPath);
    // Nothing to change in it after all (the same time, nothing taken over).
    else if (text !== before) {
      // A new generated would hide a content change made earlier without a
      // record (ADR-069): stale-generated stops at the newest record. At the
      // same instant, the keys written here would join that change, and its
      // advice would undo them. That change is settled first.
      const drift = staleGenerated(bundle, newDoc);
      if (drift !== undefined) {
        return {
          // The skills match this text (at the same instant too, where the
          // keys written here would mix into that change).
          error: `${newPath}: ${drift.message}, then run again (moving its generated would hide it)`,
        };
      }
      changes.unshift({
        path: newPath,
        before,
        text: written,
        relinked: [],
        requested: null,
        requestAdded: false,
        inherited,
        notInherited,
        dropped,
        addedSupersedes,
        deprecated: false,
        // The same instant written with another offset is no change.
        stamped: sameInstant ? null : at,
        firstVersionOf: null,
      });
    }
  }
  // A moved draft is written against the new document as this run leaves
  // it, as link takes a draft's new dependency at its version now.
  if (drafts.length > 0) {
    const written = changes.find((c) => c.path === newPath);
    const after =
      written === undefined
        ? bundle
        : withFiles(bundle, [{ path: newPath, text: written.text }]);
    for (const d of drafts) {
      const change = changes.find((c) => c.path === d.path);
      if (change === undefined) continue;
      // Only when it did not follow the new document before: an entry it
      // has stays as last reviewed, as link leaves it.
      const had = propagatingTargets(bundle, d.before, d.path);
      const text = withRecordedDependencies(
        change.text,
        d.path,
        after,
        "changed",
        d.before,
        had.includes(newPath) ? [] : [newPath],
      );
      if (text === null) unsafe.push(d.path);
      else change.text = text;
    }
  }
  // The old document last: written last, so a write that fails part way
  // leaves it live, and running again finishes the job.
  if (deprecating) {
    const before = read(oldPath);
    const text = safeEdit(
      before,
      withModifiedOf(oldDoc.frontmatter, { status: "deprecated" }),
    );
    if (text === null) unsafe.push(oldPath);
    changes.push({
      path: oldPath,
      before,
      text: text ?? before,
      relinked: [],
      requested: null,
      requestAdded: false,
      inherited: [],
      notInherited: [],
      dropped: [],
      addedSupersedes: false,
      deprecated: true,
      stamped: null,
      firstVersionOf: null,
    });
  }
  // A document getting its first version here (the new one, or a moved
  // draft): its dependents with no entry for it take that version
  // (ADR-102).
  if (unsafe.length === 0) {
    const dependents = firstVersionDependents(
      bundle,
      withFiles(
        bundle,
        changes.map((c) => ({ path: c.path, text: c.text })),
      ),
      changes.map((c) => c.path),
      { by: stamp.by, at: stamp.at },
      (p) => changes.find((c) => c.path === p)?.text ?? read(p),
    );
    if ("error" in dependents) return { error: dependents.error };
    // Before the old document, which is written last.
    const last = deprecating ? changes.pop() : undefined;
    for (const d of dependents) {
      const own = changes.find((c) => c.path === d.path);
      if (own !== undefined) {
        own.text = d.text;
        continue;
      }
      changes.push({
        path: d.path,
        before: d.before,
        text: d.text,
        relinked: [],
        requested: null,
        requestAdded: false,
        inherited: [],
        notInherited: [],
        dropped: [],
        addedSupersedes: false,
        deprecated: false,
        stamped: null,
        firstVersionOf: d.dependency,
      });
    }
    if (last !== undefined) changes.push(last);
  }
  if (unsafe.length > 0) {
    return {
      error: `cannot change the frontmatter of ${unsafe.join(", ")} safely (a comment inside a list, a dependency key that is not a path or a list of paths, or content keys not in the simple forms, for example); edit it by hand, then run again`,
    };
  }
  const unreadable = bundle.invalid
    .map((i) => i.path)
    .filter((p) => p.endsWith(".md"));
  // Documents that already block the new one: moved through blocks by an
  // earlier run that failed part way (stale lists those by their review
  // request), or written for the new one. Listed here, apart from the
  // review.
  const blocking: string[] = [];
  if (deprecating) {
    for (const doc of bundle.concepts.values()) {
      if (doc.path === oldPath || doc.path === newPath) continue;
      if (doc.frontmatter.status === "deprecated") continue;
      if (review.includes(doc.path)) continue;
      const blocks = dependencyTargets(doc.frontmatter.blocks) ?? [];
      if (
        blocks.some((v) => dependencyTarget(bundle, v, doc.path) === newPath)
      ) {
        blocking.push(doc.path);
      }
    }
  }
  // From the old one's blocks, not only what this run takes over, so a
  // second run after a failed write still lists them.
  const waiting = (dependencyTargets(oldDoc.frontmatter.blocks) ?? [])
    .map((v) => dependencyTarget(bundle, v, oldPath))
    .filter(
      (p): p is string =>
        p !== null &&
        p !== newPath &&
        p !== oldPath &&
        bundle.concepts.get(p)?.frontmatter.status !== "deprecated" &&
        !review.includes(p),
    )
    .filter((p, n, all) => all.indexOf(p) === n);
  return {
    old: oldPath,
    new: newPath,
    changes,
    review,
    blocking,
    waiting,
    requests,
    unreadable,
  };
}
