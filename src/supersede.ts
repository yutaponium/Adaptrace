import { nowIso } from "./backlog";
import type { Bundle } from "./bundle";
import {
  CLOCK_AHEAD_MS,
  driftIssues,
  hashDrift,
  headVersion,
  latestRecords,
} from "./drift";
import {
  addReviewRequest,
  comments,
  DELIMITER,
  editFrontmatter,
  parseDocument,
} from "./frontmatter";
import { conceptAt, dependencyTargets } from "./graph";
import { documentHash, textHashedStamp } from "./hash";
import { contentDate, openReviewRequests, reviewRequests } from "./history";
import { resolvePath } from "./links";
import { DATETIME, RELINKED_KEYS } from "./schema";

// The time of generated.at in a version of a document, as stale reads it;
// null when it has none it can read.
function generatedAt(text: string): number | null {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const g = parsed.frontmatter.generated as Record<string, unknown> | null;
  const at = g?.at;
  if (typeof at !== "string" || !DATETIME.test(at)) return null;
  const t = new Date(at).getTime();
  return Number.isNaN(t) ? null : t;
}

// Whether nobody changed the content of a document (its text at `path`)
// since its last record, as the hash shows (ADR-070). False when there is
// no hash to tell.
function cleanByHash(text: string, path: string): boolean {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return false;
  const sides = hashDrift({
    frontmatter: parsed.frontmatter,
    body: parsed.body,
    path,
  });
  return sides !== null && sides.length === 0;
}

// The text with the hash of its content recorded in the review request
// that `match` picks (an open one supersede wrote before), or null when it
// cannot be edited safely.
function rehashRequest(
  text: string,
  path: string,
  match: (entry: unknown) => boolean,
): string | null {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const list = parsed.frontmatter.review_requested;
  if (!Array.isArray(list)) return null;
  const sha256 = documentHash(text, path);
  if (sha256 === null) return null;
  const out = edit(text, {
    review_requested: list.map((e) =>
      match(e) ? { ...(e as Record<string, unknown>), sha256 } : e,
    ),
  });
  // Not when it would remove a comment.
  return out !== null && comments(out) >= comments(text) ? out : null;
}

// The text with the hash of its content in its generated (ADR-064), or
// null when it cannot be edited safely.
function withNewHash(text: string, path: string): string | null {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const g = parsed.frontmatter.generated;
  if (g === null || typeof g !== "object" || Array.isArray(g)) return text;
  const out = edit(text, { generated: textHashedStamp(g, text, path) });
  // Not when it would remove a comment.
  return out !== null && comments(out) >= comments(text) ? out : null;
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

// Where a dependency value points, as a concept path, or null.
function target(bundle: Bundle, value: string, from: string): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null ? null : conceptAt(bundle, resolved);
}

// editFrontmatter, checked: the keys read back as set and unset, or null.
// A list broken by a comment at column 0, for one, is not edited safely.
export function edit(
  before: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): string | null {
  // New keys above generated, as the skills write them.
  const text = editFrontmatter(before, set, unset, undefined, "generated");
  // A key written another way ("depends_on": ...) is not edited but added
  // again; the YAML parser keeps the last, so count the lines.
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  const head = lines.slice(1, end === -1 ? lines.length : end);
  for (const k of [...Object.keys(set), ...unset]) {
    const key = new RegExp(`^(["']?)${k}\\1\\s*:`);
    if (head.filter((l) => key.test(l)).length > (k in set ? 1 : 0)) {
      return null;
    }
  }
  const back = parseDocument(text);
  if (!back.ok || back.frontmatter === null) return null;
  const fm = back.frontmatter;
  for (const [k, v] of Object.entries(set)) {
    if (JSON.stringify(fm[k]) !== JSON.stringify(v)) return null;
  }
  // The other keys read back as before: lines left behind by a removed key
  // must not join the key above them.
  const was = parseDocument(before);
  if (!was.ok || was.frontmatter === null) return null;
  const changed = new Set([...Object.keys(set), ...unset]);
  for (const k of new Set([
    ...Object.keys(was.frontmatter),
    ...Object.keys(fm),
  ])) {
    if (changed.has(k)) continue;
    if (JSON.stringify(fm[k]) !== JSON.stringify(was.frontmatter[k])) {
      return null;
    }
  }
  return unset.every((k) => fm[k] === undefined) ? text : null;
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
// new document takes over a role, so its generated.at becomes `at` (its
// generated.by stays). The moved documents keep their generated: Adaptrace
// rewrote them, and nobody has checked their content yet. Each gets a
// review request instead (ADR-065), which stale lists until its entry is
// removed after a review (ADR-067), through any key, even after a run that
// failed part way.
export function planSupersede(
  bundle: Bundle,
  oldPath: string,
  newPath: string,
  read: (path: string) => string,
  // given: the time came from --at, not the clock.
  stamp: { by: string; at: string; given?: boolean },
): SupersedePlan | { error: string } {
  if (oldPath === newPath) {
    return { error: "the old and the new document are the same" };
  }
  const oldDoc = bundle.concepts.get(oldPath);
  const newDoc = bundle.concepts.get(newPath);
  if (oldDoc === undefined || newDoc === undefined) {
    return { error: "both documents must be in the bundle" };
  }
  if (newDoc.frontmatter.status === "deprecated") {
    return { error: `${newPath} is deprecated` };
  }
  if (dependencyTargets(newDoc.frontmatter.supersedes) === null) {
    return {
      error: `supersedes in ${newPath} is not a path or a list of paths; fix it first`,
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
    new Date(current).getTime() > Date.now() + 10 * 60 * 1000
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
    if (new Date(current).getTime() <= Date.now() + 10 * 60 * 1000) {
      at = current;
    }
  }
  // Nor before a verified a little ahead (another writer moved it there):
  // its time, as for generated above.
  if (!stamp.given) {
    for (const e of latestRecords(newDoc.frontmatter)) {
      const v =
        e !== null && typeof e === "object"
          ? (e as Record<string, unknown>).at
          : e;
      if (
        typeof v === "string" &&
        new Date(v).getTime() > new Date(at).getTime() &&
        new Date(v).getTime() <= Date.now() + CLOCK_AHEAD_MS
      ) {
        at = v;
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
  const changes: SupersedeChange[] = [];
  const review: string[] = [];
  const requests: string[] = [];
  // Documents whose frontmatter could not be edited safely.
  const unsafe: string[] = [];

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
        (v) => target(bundle, v, newPath) !== oldPath,
      );
      for (const v of written) {
        if (!kept.includes(v)) dropped.push({ key, from: v });
      }
      const taken: string[] = [];
      if ((INHERITED_KEYS as readonly string[]).includes(key)) {
        const has = new Set(kept.map((v) => target(bundle, v, newPath) ?? v));
        const old = dependencyTargets(oldDoc.frontmatter[key]);
        if (old === null) {
          notInherited.push({
            key,
            from: JSON.stringify(oldDoc.frontmatter[key]),
            reason: "invalid",
          });
        }
        for (const v of old ?? []) {
          const to = target(bundle, v, oldPath);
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
      (v) => target(bundle, v, newPath) === oldPath,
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
      return written.some((v) => target(bundle, v, from) === oldPath);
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
    return strings.some((v) => target(bundle, v, from) === oldPath);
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
      if (!written.some((v) => target(bundle, v, doc.path) === oldPath)) {
        continue;
      }
      // The new document once, where the old one was; one that was there
      // already (several old ones replaced by one) is not written twice.
      const value: string[] = [];
      let placed = written.some((v) => target(bundle, v, doc.path) === newPath);
      for (const v of written) {
        const to = target(bundle, v, doc.path);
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
    const open = openReviewRequests(doc).find(
      (r) =>
        r.by === "adaptrace/supersede" &&
        r.because !== null &&
        target(bundle, r.because, doc.path) === newPath,
    );
    const requested = open !== undefined ? open.raw : at;
    let requestAdded = open === undefined;
    const before = read(doc.path);
    // The request records the content after the rewrite (ADR-070), so
    // stale-generated can tell that nobody changed it since. Only when
    // nobody changed it before either, as its hash shows: otherwise the
    // hash would hide that change, and the request goes without one (git
    // checks the document, as before hashes).
    const clean = cleanByHash(before, doc.path);
    // modified: any change moves it (ADR-063); generated stays.
    let edited = edit(before, withModifiedOf(fm, set));
    // An open request for the same new document records the content after
    // this rewrite as well.
    // When that would remove a comment, a new request with the hash goes
    // with it instead (below).
    let rehashed = false;
    if (edited !== null && open !== undefined && clean) {
      const out = rehashRequest(edited, doc.path, (e) => {
        const [r] = reviewRequests({ frontmatter: { review_requested: [e] } });
        return (
          r !== undefined &&
          r.by === open.by &&
          r.raw === open.raw &&
          r.because === open.because
        );
      });
      if (out !== null) {
        edited = out;
        rehashed = true;
      } else {
        // A new request goes with it (below).
        requestAdded = true;
      }
    }
    const sha256 =
      edited !== null && clean ? documentHash(edited, doc.path) : null;
    const text =
      edited === null || (open !== undefined && (rehashed || !clean))
        ? edited
        : addReviewRequest(
            edited,
            {
              by: "adaptrace/supersede",
              at: requested,
              because: newValue,
              ...(sha256 !== null ? { sha256 } : {}),
            },
            "generated",
          );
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
    });
    review.push(doc.path);
  }
  // The new document takes over a role when anything changes, so the moved
  // documents become older than it, and stale lists them.
  const deprecating = oldDoc.frontmatter.status !== "deprecated";
  if (Object.keys(set).length > 0 || changes.length > 0 || deprecating) {
    const unset = Object.keys(set).filter((k) => set[k] === undefined);
    for (const k of unset) delete set[k];
    // Its other items stay, as in migrate-dates.
    const generated =
      fm.generated !== null &&
      typeof fm.generated === "object" &&
      !Array.isArray(fm.generated)
        ? (fm.generated as Record<string, unknown>)
        : {};
    const by = typeof generated.by === "string" ? generated.by : stamp.by;
    // The same instant written with another offset keeps its spelling, if
    // it is one stale reads (a full datetime with an offset).
    const sameInstant =
      dated?.source === "generated.at" &&
      dated.at.getTime() === new Date(at).getTime();
    // Keys of its content change at the same instant as its generated in
    // HEAD: with no later generated, stale-generated would report them
    // (ADR-063). A second later instead, from the start, so every date
    // written agrees; with --at, a later one is asked for. A new document
    // not committed yet (one a skill has just written with the same time
    // as --at), or one whose generated a change not committed yet has
    // already moved, has no such version before, so it stays as written.
    const head = headVersion(bundle, newPath);
    if (
      sameInstant &&
      (Object.keys(set).length > 0 || unset.length > 0) &&
      head.text !== null &&
      generatedAt(head.text) === new Date(at).getTime()
    ) {
      if (stamp.given) {
        return {
          error: `the time to write (${at}) is ${newPath}'s generated.at, and its content changes; give a later --at`,
        };
      }
      return planSupersede(bundle, oldPath, newPath, read, {
        ...stamp,
        at: nowIso(new Date(dated.at.getTime() + 1000)),
        given: true,
      });
    }
    // Unchanged: left as written, not reflowed.
    if (!(sameInstant && typeof generated.by === "string")) {
      set.generated = { ...generated, by, at: sameInstant ? generated.at : at };
    }
    const before = read(newPath);
    const unmodified = edit(before, set, unset);
    // modified too, when anything else changes (ADR-063).
    const text =
      unmodified === null || unmodified === before
        ? unmodified
        : edit(before, withModifiedOf(fm, set), unset);
    // Its generated records the content as written now (ADR-064): a new
    // generated is checked below first, and one kept at the same instant
    // gets it only when the hash shows nobody changed the content before.
    const written =
      text === null || text === before
        ? text
        : !sameInstant || cleanByHash(before, newPath)
          ? withNewHash(text, newPath)
          : text;
    // The hashed generated must be its latest record (ADR-064): a later
    // verified would stay the latest, with the hash of the content before.
    if (written !== null && written !== text) {
      const later = latestRecords(newDoc.frontmatter)
        .map((e) =>
          e !== null && typeof e === "object"
            ? (e as Record<string, unknown>).at
            : e,
        )
        .find(
          (v) =>
            typeof v === "string" &&
            new Date(v).getTime() > new Date(at).getTime(),
        );
      if (
        later !== undefined &&
        new Date(String(later)).getTime() > Date.now() + CLOCK_AHEAD_MS
      ) {
        return {
          error: `${newPath} has a record in the future (${String(later)}); fix that date by hand first`,
        };
      }
      if (later !== undefined) {
        return {
          error: `${newPath} has a record at ${String(later)}, later than the time to write (${at}); give a later --at`,
        };
      }
    }
    if (written === null) unsafe.unshift(newPath);
    // Nothing to change in it after all (the same time, nothing taken over).
    else if (text !== before) {
      // A new generated would hide a content change made earlier without a
      // record (ADR-069): stale-generated stops at the newest record. That
      // change is settled first.
      if (!sameInstant) {
        // Not in HEAD while documents of HEAD were deleted: it may be one of
        // them, moved and changed, whose history cannot be checked.
        // Not needed when its hash checks it.
        if (head.unsure.length > 0 && hashDrift(newDoc) === null) {
          return {
            error: `${newPath} is not in HEAD, and ${head.unsure.join(", ")} was deleted or moved without a commit, so whether it moved there cannot be told and its history cannot be checked (ADR-069); commit those changes first, then run again`,
          };
        }
        const drift = driftIssues(bundle, [newDoc]).find(
          (i) => i.code === "stale-generated",
        );
        if (drift !== undefined) {
          return {
            error: `${newPath}: ${drift.message}, then run again (moving its generated would hide it)`,
          };
        }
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
      });
    }
  }
  // The old document last: written last, so a write that fails part way
  // leaves it live, and running again finishes the job.
  if (deprecating) {
    const before = read(oldPath);
    const text = edit(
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
    });
  }
  if (unsafe.length > 0) {
    return {
      error: `cannot change the frontmatter of ${unsafe.join(", ")} safely (a comment inside a list, or a dependency key that is not a path or a list of paths, for example); edit it by hand, then run again`,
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
      if (blocks.some((v) => target(bundle, v, doc.path) === newPath)) {
        blocking.push(doc.path);
      }
    }
  }
  // From the old one's blocks, not only what this run takes over, so a
  // second run after a failed write still lists them.
  const waiting = (dependencyTargets(oldDoc.frontmatter.blocks) ?? [])
    .map((v) => target(bundle, v, oldPath))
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
