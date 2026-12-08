// link and settle (ADR-072): the CLI writes the records for a change of
// dependencies and for a settled review request, so the skills only ask
// the person what they judged.
import { posix } from "node:path";
import { type Bundle, type Concept, withFiles } from "./bundle";
import { driftIssues, hashDrift, latestRecords } from "./drift";
import { addReviewRequest, comments, parseDocument } from "./frontmatter";
import { buildGraph, conceptAt, dependencyTargets } from "./graph";
import { conceptHash, documentHash, recordHash, sameHash } from "./hash";
import { reviewRequests } from "./history";
import { resolvePath } from "./links";
import { proposeFiles } from "./propose";
import { fileSha256, localResources, recordResources } from "./resource";
import { DATETIME, DEPENDENCY_KEY_NAMES, DEPENDENCY_KEYS } from "./schema";
import { hiddenError, planStamp, recordStamp } from "./stamp";
import { type Stamp, withModified } from "./stamps";
import { edit, same } from "./supersede";
import { validate } from "./validate";

// The dependency keys link changes. supersedes is supersede's own.
export const LINK_KEYS = [
  "depends_on",
  "derived_from",
  "satisfies",
  "blocks",
  "changes",
] as const;

// The dependency keys stale follows (older-than-dependency).
const PROPAGATING_KEYS = DEPENDENCY_KEY_NAMES.filter(
  (k) => DEPENDENCY_KEYS[k].propagates,
);

// Who writes the review requests of link, as supersede does its own.
export const LINK_BY = "adaptrace/link";

export interface LinkOption {
  key: string;
  // As given: a path from the bundle root, with or without the leading /.
  value: string;
}

export interface LinkChange {
  path: string;
  before: string;
  text: string;
  added: { key: string; to: string }[];
  removed: { key: string; from: string }[];
  // Review requests removed with their dependency, by their because.
  dropped: string[];
  // What was written for it: a review request for each new dependency, a
  // review (verified), or, for a draft, generated.
  record: "review_requested" | "verified" | "generated";
}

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

// The document an option names, from the bundle root: "/tasks/a.md",
// "tasks/a.md" or the ID "tasks/a". Null when there is none.
export function namedDocument(bundle: Bundle, value: string): string | null {
  const v = posix.normalize(value.trim().replace(/^\/+/, ""));
  if (v === "." || v.startsWith("..")) return null;
  return conceptAt(bundle, v);
}

function target(bundle: Bundle, value: string, from: string): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null ? null : conceptAt(bundle, resolved);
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
    .map((b) => target(bundle, b, path))
    .filter((b): b is string => b !== null);
}

// The documents an edit (`set`, `unset`) stops depending on through the
// keys stale follows: a change of them can no longer make it out of date.
export function removedDependencies(
  bundle: Bundle,
  path: string,
  fm: Record<string, unknown>,
  set: Record<string, unknown>,
  unset: string[],
): string[] {
  const names = (f: Record<string, unknown>) =>
    new Set(
      PROPAGATING_KEYS.flatMap((k) =>
        (dependencyTargets(f[k]) ?? [])
          .map((v) => target(bundle, v, path))
          .filter((t): t is string => t !== null),
      ),
    );
  const after: Record<string, unknown> = { ...fm, ...set };
  for (const k of unset) delete after[k];
  const now = names(after);
  return [...names(fm)].filter((t) => !now.has(t));
}

// A review request without a hash (by supersede before hashes, or over a
// change without a record) cannot tell what changed beside it: it is
// settled with every other request, as a review of the whole document
// (ADR-072). The refusal when `kept` is left of `entries`, or null.
export function partialSettle(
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

// The documents named in --ack (ack in MCP), or an error for one that is
// not a document.
export function ackedDocuments(
  bundle: Bundle,
  ack: string[],
  option = "--ack",
): string[] | { error: string } {
  const out: string[] = [];
  for (const a of ack) {
    const p = namedDocument(bundle, a);
    if (p === null) return { error: `${option} '${a}' is not a document` };
    out.push(p);
  }
  return out;
}

// How a dependency value is written, as a path from the bundle root
// without .md, for a target that no longer exists.
function writtenAs(value: string, from: string): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null
    ? null
    : posix.normalize(resolved).replace(/\.md$/, "");
}

// An option's value (from the bundle root) as writtenAs compares it.
function givenAs(value: string): string {
  return (
    writtenAs(`/${value.trim().replace(/^\/+/, "")}`, "") ??
    posix.normalize(value.trim().replace(/^\/+/, ""))
  );
}

function errorsIn(
  bundle: Bundle,
  path: string,
  allow: readonly string[] = [],
): boolean {
  return validate(bundle).some(
    (i) => i.severity === "error" && i.file === path && !allow.includes(i.code),
  );
}

// Changes the dependency keys of the document at `path` (ADR-072): adds
// and removes targets, and leaves the body and the other keys. A new
// dependency gets a review request (by adaptrace/link), which stays until
// its entry is removed (settle); with `reviewed`, the person judged that
// the body still holds, so verified is written instead. Removing alone
// does not change the meaning, so it is recorded with verified. A draft
// is still being written: the change is recorded with generated.
export function planLink(
  bundle: Bundle,
  path: string,
  add: LinkOption[],
  remove: LinkOption[],
  read: (path: string) => string,
  stamp: Stamp,
  options: { reviewed?: boolean; ack?: string[]; given?: boolean } = {},
): LinkChange | { error: string } {
  const doc = bundle.concepts.get(path);
  if (doc === undefined) return { error: `${path} is not in the bundle` };
  const fm = doc.frontmatter;
  if (fm.status === "deprecated") return { error: `${path} is deprecated` };
  if (add.length === 0 && remove.length === 0) {
    return { error: "nothing to change: give --add or --remove" };
  }
  if (options.reviewed && add.length === 0) {
    return { error: "--reviewed is for a new dependency (--add)" };
  }
  for (const { key } of [...add, ...remove]) {
    if (!(LINK_KEYS as readonly string[]).includes(key)) {
      return {
        error: `link changes ${LINK_KEYS.join(", ")}, not '${key}'${key === "supersedes" ? ": use supersede" : ""}`,
      };
    }
  }
  const lists = new Map<string, string[]>();
  const listOf = (key: string): string[] | { error: string } => {
    const had = lists.get(key);
    if (had !== undefined) return had;
    const written = dependencyTargets(fm[key]);
    if (written === null) {
      return {
        error: `${key} in ${path} is not a path or a list of paths; fix it first`,
      };
    }
    const list = [...written];
    lists.set(key, list);
    return list;
  };
  const removed: { key: string; from: string }[] = [];
  const gone = new Set<string>();
  for (const { key, value } of remove) {
    const list = listOf(key);
    if ("error" in list) return list;
    const to = namedDocument(bundle, value);
    const want = givenAs(value);
    // A target that no longer exists is matched by how it is written.
    // Every entry that names it: one written twice is removed whole.
    const matches = (v: string) =>
      to !== null
        ? target(bundle, v, path) === to
        : writtenAs(v, path) === want;
    const hits = list.filter(matches);
    if (hits.length === 0) return { error: `${path} has no ${key}: ${value}` };
    for (const from of hits) removed.push({ key, from });
    list.splice(0, list.length, ...list.filter((v) => !matches(v)));
    if (to !== null) gone.add(to);
  }
  const added: { key: string; to: string }[] = [];
  for (const { key, value } of add) {
    const list = listOf(key);
    if ("error" in list) return list;
    const to = namedDocument(bundle, value);
    if (to === null) return { error: `'${value}' is not a document` };
    if (to === path) return { error: `${path} cannot depend on itself` };
    if (bundle.concepts.get(to)?.frontmatter.status === "deprecated") {
      return { error: `${to} is deprecated` };
    }
    if (list.some((v) => target(bundle, v, path) === to)) {
      return { error: `${path} already has ${key}: /${to}` };
    }
    list.push(`/${to}`);
    added.push({ key, to: `/${to}` });
  }
  // Removed and added back under the same key: nothing changes.
  if (
    added.some((a) =>
      removed.some(
        (r) =>
          r.key === a.key && target(bundle, r.from, path) === a.to.slice(1),
      ),
    )
  ) {
    return {
      error: `${path}: a dependency is both removed and added under the same key, which changes nothing`,
    };
  }
  // A target still named under a key stale follows is still one that can
  // make the document out of date.
  for (const key of PROPAGATING_KEYS) {
    for (const v of lists.get(key) ?? dependencyTargets(fm[key]) ?? []) {
      const t = target(bundle, v, path);
      if (t !== null) gone.delete(t);
    }
  }
  // Review requests for a dependency removed whole: nothing is left to
  // review against it, so they go in the same write (ADR-072).
  const requests = Array.isArray(fm.review_requested)
    ? (fm.review_requested as unknown[])
    : [];
  const removedNames = new Set(
    removed.map((r) => writtenAs(r.from, path)).filter((v) => v !== null),
  );
  // Under any dependency key, changed or not, as gone is told.
  const named = (v: string, b: string) => {
    const t = target(bundle, b, path);
    return t !== null
      ? target(bundle, v, path) === t
      : writtenAs(v, path) === writtenAs(b, path);
  };
  const stillNamed = (b: string) =>
    [...LINK_KEYS, "supersedes"].some((key) =>
      (lists.get(key) ?? dependencyTargets(fm[key]) ?? []).some((v) =>
        named(v, b),
      ),
    );
  const dropped = requests.filter((e) => {
    const b =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).because
        : undefined;
    if (typeof b !== "string") return false;
    const name = writtenAs(b, path);
    return (
      name !== null &&
      removedNames.has(name) &&
      !stillNamed(b) &&
      reviewRequests({ frontmatter: { review_requested: [e] } }).length === 1
    );
  });
  const droppedBecause = dropped.map(
    (e) => (e as Record<string, unknown>).because as string,
  );
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  if (dropped.length > 0) {
    const kept = requests.filter((e) => !dropped.includes(e));
    if (kept.length === 0) unset.push("review_requested");
    else set.review_requested = kept;
  }
  for (const [key, list] of lists) {
    if (list.length === 0) {
      if (fm[key] !== undefined) unset.push(key);
    } else {
      set[key] = same(fm[key], list);
    }
  }
  const draft = fm.status === "draft";
  const record: LinkChange["record"] = draft
    ? "generated"
    : added.length > 0 && !options.reviewed
      ? "review_requested"
      : "verified";
  if (draft && options.reviewed) {
    return {
      error: `${path} is a draft (status: draft): its change is recorded with generated, and it is reviewed when approved; leave out --reviewed`,
    };
  }
  if (record !== "verified" && (options.ack ?? []).length > 0) {
    return {
      error: `--ack is for a record of a review (verified); this change writes ${record === "generated" ? "generated (a draft)" : "review requests"}`,
    };
  }
  if (!draft) {
    // A request without a hash (left or dropped) cannot tell what changed
    // beside it; settle, a review of the whole document, comes first.
    // (One with a hash of a later version's method is settled as well.)
    const unhashed = requests.filter((e) => recordHash(e).kind !== "hash");
    // An entry stale cannot read, with or without a hash, is fixed first.
    const broken = (e: unknown) =>
      recordHash(e).kind === "invalid" ||
      reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1;
    if (unhashed.length > 0 || requests.some(broken)) {
      return {
        error: requests.some(broken)
          ? `${path} has a review request stale cannot read, or with a sha256 that is not valid; fix it by hand first`
          : `${path} has a review request without a hash, so whether its content changed before cannot be told; review it and settle every request first (adaptrace settle, --changed when its meaning changed; for a wording fix, adaptrace stamp --verified first)`,
      };
    }
    // A change made before without a record would be taken as recorded.
    if (driftIssues(bundle, [doc]).some((i) => i.code === "stale-generated")) {
      return {
        error: `${path}: its content changed after its latest record (stale-generated); record that first with adaptrace stamp`,
      };
    }
    if (record === "review_requested") {
      // The request records the content after the change (ADR-070); the
      // latest record needs a hash to tell nobody changed it before.
      // Without the requests this change removes (dropped above).
      const left = requests.filter((e) => !dropped.includes(e));
      const sides = hashDrift({
        ...doc,
        frontmatter: {
          ...fm,
          review_requested: left.length > 0 ? left : undefined,
        },
      });
      if (sides === null) {
        // Every request has a hash here (refused above): the latest
        // record has none this version reads.
        const latest = latestRecords(fm);
        // As planBackfill picks its documents: records written as a
        // mapping (not the legacy timestamp) and requests in a list.
        const backfill =
          latest.length > 0 &&
          latest.every(
            (e) => typeof e === "object" && recordHash(e).kind === "none",
          ) &&
          (fm.review_requested === undefined ||
            Array.isArray(fm.review_requested));
        return {
          error: backfill
            ? `${path}: its latest record has no hash; add one first with adaptrace stamp --backfill (or record it with adaptrace stamp, --verified when its content did not change)`
            : `${path}: its latest record has no hash this version reads; record it first with adaptrace stamp (--verified when its content did not change)`,
        };
      }
    } else {
      const ack = ackedDocuments(bundle, options.ack ?? []);
      if ("error" in ack) return ack;
      const refused = hiddenError(bundle, path, [
        ...ack,
        ...gone,
        ...added.map((a) => a.to.slice(1)),
      ]);
      if (refused !== null) return { error: refused };
    }
  }
  const before = read(path);
  const edited = edit(before, set, unset);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      error: `${path}: its dependencies cannot be changed safely (a comment or a quoted key, for example); edit it by hand`,
    };
  }
  // Errors left after the change: one the change fixes (a missing target
  // removed) does not stop it.
  // A cycle is reported on one of its documents, perhaps another one:
  // any new error stops it too.
  if (
    errorsIn(withFiles(bundle, [{ path, text: edited }]), path) ||
    proposeFiles(bundle, [{ path, before, text: edited }]).newIssues.some(
      (i) => i.severity === "error",
    )
  ) {
    return {
      error: `validate reports errors in ${path} with this change (a missing target or a cycle, for example); fix them first`,
    };
  }
  if (record !== "review_requested") {
    const plan = planStamp(bundle, [path], () => edited, stamp, {
      verified: record === "verified",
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
      added,
      removed,
      dropped: droppedBecause,
      record,
    };
  }
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return { error: `${path} cannot be read; fix its frontmatter first` };
  }
  const timed = recordStamp(
    path,
    parsed.frontmatter,
    stamp,
    options.given ?? false,
  );
  if ("error" in timed) return timed;
  const sha256 = documentHash(edited, path);
  if (sha256 === null) {
    return { error: `${path} cannot be read; fix its frontmatter first` };
  }
  let text: string | null = edited;
  for (const a of added) {
    if (text === null) break;
    text = addReviewRequest(
      text,
      { by: LINK_BY, at: timed.at, because: a.to, sha256 },
      "generated",
    );
  }
  if (text === null || comments(text) < comments(before)) {
    return {
      error: `${path}: a review request cannot be added safely; edit it by hand`,
    };
  }
  return {
    path,
    before,
    text: withModified(text, timed),
    added,
    removed,
    dropped: droppedBecause,
    record,
  };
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
        ? target(bundle, v, path) === to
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
  // would drop it without anyone being told (as propose_update refuses).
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
  if (
    settle &&
    !options.changed &&
    driftIssues(bundle, [doc]).some((i) => i.code === "stale-generated")
  ) {
    return {
      error: `${path}: its content changed after its latest record or request (stale-generated); if the body was fixed in this review and its meaning changed, give --changed; if only the wording changed, record that first with adaptrace stamp --verified, then adaptrace settle`,
    };
  }
  // A person edits only the body by hand; the title, the dependency keys
  // and sources are changed with the CLI, the MCP tools or the skills,
  // which record the change (ADR-078). review records a review of the
  // body, so such a change left without a record is recorded first, with
  // or without --meaning-changed. The newest record or request tells it by
  // its hash. Without one, git tells only whether the content changed, not
  // every part that did, so the review is recorded only when git confirms
  // that nothing changed on disk; otherwise the change is recorded first.
  const recorded = latestRecords(fm).length > 0;
  const moved = settle ? false : frontmatterMoved(doc);
  if (moved === true) {
    return {
      error: `${path}: its title, dependency keys or sources changed after its newest record or request without a record (by hand, or by a supersede rewrite of an earlier version whose review request is dated before a later record); review records a body edited by hand only: record that change with adaptrace stamp first (--verified when it does not change the meaning, as a supersede rewrite does not), or undo a dependency edited by hand and make it with adaptrace link`,
    };
  }
  // Without a hash on the newest record or request, what changed cannot
  // be told (git cannot tell the parts): the content is recorded first,
  // with stamp --backfill where git shows it did not change, or stamp.
  if (moved === null && recorded) {
    // stamp --backfill adds a hash only to latest records without one (not
    // a legacy timestamp, nor one of an unknown method), and skips a
    // document with a request without a hash: otherwise stamp records it.
    const latest = latestRecords(fm);
    const backfill =
      latest.every((e) => typeof e !== "string") &&
      latest.map(recordHash).every((r) => r.kind === "none") &&
      (Array.isArray(fm.review_requested) ? fm.review_requested : [])
        .map(recordHash)
        .every((r) => r.kind === "hash");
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
        : edit(before, files, emptyList ? ["review_requested"] : [])
      : edit(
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
  const time = (e: unknown) => {
    const at =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : e;
    return typeof at === "string" && DATETIME.test(at)
      ? Date.parse(at)
      : Number.NaN;
  };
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
