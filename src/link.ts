// link (ADR-072): the CLI writes the records for a change of dependencies,
// so the skills only ask the person what they judged. settle and review
// are in src/review.ts.

import { posix } from "node:path";
import { type Bundle, withFiles } from "./bundle";
import {
  backfillable,
  hashDrift,
  staleGenerated,
  uncheckedError,
} from "./drift";
import {
  addReviewRequest,
  comments,
  parseDocument,
  safeEdit,
} from "./frontmatter";
import { conceptAt, dependencyTarget, dependencyTargets } from "./graph";
import { documentHash, recordHash } from "./hash";
import { reviewRequests } from "./history";
import { resolvePath } from "./links";
import { proposeFiles } from "./propose";
import { DEPENDENCY_KEY_NAMES, DEPENDENCY_KEYS } from "./schema";
import { hiddenError, planStamp, recordStamp } from "./stamp";
import { type Stamp, withModified } from "./stamps";
import { same } from "./supersede";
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
const LINK_BY = "adaptrace/link";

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

// The document an option names, from the bundle root: "/tasks/a.md",
// "tasks/a.md" or the ID "tasks/a". Null when there is none.
export function namedDocument(bundle: Bundle, value: string): string | null {
  const v = posix.normalize(value.trim().replace(/^\/+/, ""));
  if (v === "." || v.startsWith("..")) return null;
  return conceptAt(bundle, v);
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
export function writtenAs(value: string, from: string): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null
    ? null
    : posix.normalize(resolved).replace(/\.md$/, "");
}

// An option's value (from the bundle root) as writtenAs compares it.
export function givenAs(value: string): string {
  return (
    writtenAs(`/${value.trim().replace(/^\/+/, "")}`, "") ??
    posix.normalize(value.trim().replace(/^\/+/, ""))
  );
}

export function errorsIn(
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
        ? dependencyTarget(bundle, v, path) === to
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
    if (list.some((v) => dependencyTarget(bundle, v, path) === to)) {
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
          r.key === a.key &&
          dependencyTarget(bundle, r.from, path) === a.to.slice(1),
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
      const t = dependencyTarget(bundle, v, path);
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
    const t = dependencyTarget(bundle, b, path);
    return t !== null
      ? dependencyTarget(bundle, v, path) === t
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
    if (staleGenerated(bundle, doc) !== undefined) {
      return {
        error: `${path}: its content changed after its latest record (stale-generated); record that first with adaptrace stamp`,
      };
    }
    // Without a hash, such a change cannot be told (v3.0.0).
    if (record === "verified") {
      const unchecked = uncheckedError(doc, "run link again");
      if (unchecked !== null) return { error: unchecked };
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
        return {
          error: backfillable(fm)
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
  const edited = safeEdit(before, set, unset);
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
