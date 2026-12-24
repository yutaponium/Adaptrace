// link (ADR-072): the CLI writes the records for a change of dependencies,
// so the skills only ask the person what they judged. review is in
// src/records/review.ts.

import { posix } from "node:path";
import type { Judgement } from "../checks/actions";
import { entryCheck } from "../checks/conformance";
import { hashDrift, staleGenerated } from "../checks/drift";
import { stampCommand } from "../checks/next-command";
import { type Failure, usageError, why } from "../checks/refusal";
import { validate } from "../checks/validate";
import {
  type Bundle,
  type Concept,
  withConcepts,
  withFiles,
} from "../core/bundle";
import {
  addReviewRequest,
  comments,
  parseDocument,
  safeEdit,
} from "../core/frontmatter";
import { conceptAt, dependencyTarget, dependencyTargets } from "../core/graph";
import { documentHash, UNSAFE_BASELINE } from "../core/hash";
import { reviewRequests } from "../core/history";
import { isDraft, isRetired, lifecycle } from "../core/lifecycle";
import { resolvePath } from "../core/links";
import { reviewStateOf, type Since } from "../core/look";
import {
  dependencyChangeKind,
  withRecord,
  writesGenerated,
} from "../core/record-kind";
import { latestRecords } from "../core/record-read";
import { DEPENDENCY_KEY_NAMES, type DependencyKey } from "../core/schema";
import { type Stamp, withModified } from "../core/stamps";
import { hasRecord, PROPAGATING_KEYS, UNSAFE_SEEN } from "../core/version";
import { copied, permitted, toldOf } from "./permit";
import { proposeFiles } from "./propose";
import { hiddenError, planStamp, recordStamp } from "./stamp";

// The dependency keys link changes: all of them. Which a document may have
// follows from its phase and type, and judge() tells it.
export const LINK_KEYS = DEPENDENCY_KEY_NAMES;

// Who writes the review requests of link.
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
  // A target written twice or more under one key, left once (ADR-113).
  deduped: { key: string; to: string }[];
  // Review requests removed with their dependency, by their because.
  dropped: string[];
  // What was written for it: a review request for each new dependency, a
  // review (verified), only modified for removing alone (ADR-090), or
  // generated: for a draft, or with --meaning-changed (ADR-093).
  record: "review_requested" | "verified" | "modified" | "generated";
  // The dependencies removed that changed since the last review: nothing
  // tells of those changes any more.
  unreviewed: { dependency: string; since: Since[] }[];
  // What a person confirms of this change (ADR-134).
  confirm: string[];
}

// The bundle with `path` as these options leave its dependencies: what the
// next one is judged against. One that names nothing is told of later.
function withLinks(
  bundle: Bundle,
  doc: Concept,
  remove: readonly LinkOption[],
  add: readonly LinkOption[],
): Bundle {
  if (remove.length === 0 && add.length === 0) return bundle;
  const frontmatter = { ...doc.frontmatter };
  const named = (value: string) =>
    namedDocument(bundle, value) ?? givenAs(value);
  for (const { key, value } of remove) {
    frontmatter[key] = (dependencyTargets(frontmatter[key]) ?? []).filter(
      (v) =>
        (dependencyTarget(bundle, v, doc.path) ?? writtenAs(v, doc.path)) !==
        named(value),
    );
  }
  for (const { key, value } of add) {
    frontmatter[key] = [
      ...(dependencyTargets(frontmatter[key]) ?? []),
      `/${named(value)}`,
    ];
  }
  return withConcepts(bundle, [{ ...doc, frontmatter }]);
}

// A single value stays a scalar if it was written as one, or is new.
function same(written: unknown, value: string[]): unknown {
  const scalar =
    written === undefined || written === null || typeof written === "string";
  return scalar && value.length === 1 ? value[0] : value;
}

const isLinkKey = (key: string): key is DependencyKey =>
  (LINK_KEYS as readonly string[]).includes(key);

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
): string[] | Failure {
  const out: string[] = [];
  for (const a of ack) {
    const p = namedDocument(bundle, a);
    if (p === null) return usageError(`${option} '${a}' is not a document`);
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
// its entry is removed (review); with `reviewed`, the person judged that
// the body still holds, so verified is written instead. Removing alone
// is an edit, with no review and no change of meaning (ADR-090): only
// modified and content_sha256 are written, and the dependents keep their
// version. With `meaningChanged`, the person judged that the change
// changed its meaning: generated is written, so the dependents are to be
// reviewed; with --reviewed too, as a review (ADR-093). A draft is still
// being written: the change is recorded with generated. `dedupe` leaves
// once a target written twice or more under one key (ADR-113): the
// dependencies stay the same, so it is an edit, as removing alone.
export function planLink(
  bundle: Bundle,
  path: string,
  add: LinkOption[],
  remove: LinkOption[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    reviewed?: boolean;
    meaningChanged?: boolean;
    ack?: string[];
    given?: boolean;
    dedupe?: LinkOption[];
  } = {},
): LinkChange | Failure {
  const dedupe = options.dedupe ?? [];
  // What the command line alone decides comes first, whatever the
  // bundle's state: a usage error (ADR-095).
  if (add.length === 0 && remove.length === 0 && dedupe.length === 0) {
    return usageError("nothing to change: give --add, --remove or --dedupe");
  }
  // A duplicate left once changes no dependency, so no meaning either.
  if (
    dedupe.length > 0 &&
    add.length === 0 &&
    remove.length === 0 &&
    (options.meaningChanged || options.reviewed)
  ) {
    return usageError(
      `${options.reviewed ? "--reviewed" : "--meaning-changed"} is for a change of dependencies; --dedupe alone leaves them the same`,
    );
  }
  for (const { key, value } of dedupe) {
    if (!isLinkKey(key)) {
      return usageError(`link dedupes ${LINK_KEYS.join(", ")}, not '${key}'`);
    }
    const to = namedDocument(bundle, value);
    if (
      [...remove, ...add].some(
        (r) =>
          r.key === key &&
          (to !== null
            ? namedDocument(bundle, r.value) === to
            : givenAs(r.value) === givenAs(value)),
      )
    ) {
      return usageError(
        `${path}: --dedupe ${key}=${value} is also given to --add or --remove`,
      );
    }
  }
  if (options.reviewed && add.length === 0) {
    return usageError("--reviewed is for a new dependency (--add)");
  }
  // A new dependency is reviewed before its meaning is told (ADR-093).
  const changes = options.meaningChanged === true;
  if (changes && add.length > 0 && !options.reviewed) {
    return usageError(
      "--meaning-changed with --add needs --reviewed: the review against the new dependency tells the meaning changed",
    );
  }
  for (const { key } of add) {
    if (!isLinkKey(key)) {
      return usageError(`link adds ${LINK_KEYS.join(", ")}, not '${key}'`);
    }
  }
  if (add.filter((o) => o.key === "amends").length > 1) {
    return usageError(
      "a document amends only one: give one --add amends, and make another document for each of the others",
    );
  }
  for (const { key } of remove) {
    if (!isLinkKey(key)) {
      return usageError(`link removes ${LINK_KEYS.join(", ")}, not '${key}'`);
    }
  }
  // A review, with or without a change of meaning, checks the
  // dependencies (ADR-072); a change only, none. --reviewed needs --add.
  if (!options.reviewed && (options.ack ?? []).length > 0) {
    return usageError(
      `--ack is for a record of a review (--reviewed); ${options.meaningChanged ? "--meaning-changed alone records a change of meaning, no review" : add.length === 0 ? "removing alone is no review" : "adding without --reviewed writes review requests"}`,
    );
  }
  // The documents named: one that names none, the document itself, or
  // one removed and added back under the same key is a usage error too.
  const acked = ackedDocuments(bundle, options.ack ?? []);
  if ("error" in acked) return acked;
  for (const { key, value } of add) {
    const to = namedDocument(bundle, value);
    if (to === null) return usageError(`'${value}' is not a document`);
    if (to === path) return usageError(`${path} cannot depend on itself`);
    if (
      remove.some((r) => r.key === key && namedDocument(bundle, r.value) === to)
    ) {
      return usageError(
        `${path}: a dependency is both removed and added under the same key, which changes nothing`,
      );
    }
  }
  const doc = bundle.concepts.get(path);
  if (doc === undefined)
    return {
      ...why("not-in-bundle", path, null),
      error: `${path} is not in the bundle`,
    };
  // The entry check (ADR-082): every record and request has a hash, so a
  // change made before without a record can be told.
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
  const fm = doc.frontmatter;
  const judged = [
    // Each as the document is by then: without those taken out, and with
    // those added before it.
    ...add.map((o, i) =>
      permitted(
        withLinks(bundle, doc, remove, add.slice(0, i)),
        path,
        "link-add",
        { key: o.key as DependencyKey, target: o.value },
      ),
    ),
    // One left once is judged as one taken out: both write the key anew.
    ...[...remove, ...dedupe].map((o) =>
      permitted(bundle, path, "link-remove", {
        key: o.key as DependencyKey,
        target: o.value,
      }),
    ),
    ...(options.reviewed || changes
      ? [permitted(bundle, path, "review", { meaningChanged: changes })]
      : []),
  ];
  const allowed: Judgement[] = [];
  for (const j of judged) {
    if ("error" in j) return j;
    allowed.push(j);
  }
  const confirm = toldOf(allowed);
  const draft = isDraft(bundle, path);
  const lists = new Map<string, string[]>();
  const listOf = (key: string): string[] | Failure => {
    const had = lists.get(key);
    if (had !== undefined) return had;
    const written = dependencyTargets(fm[key]);
    if (written === null) {
      return {
        ...why("invalid-dependency-value", path, null),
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
    if (hits.length === 0)
      return {
        ...why("no-such-dependency", path, null),
        error: `${path} has no ${key}: ${value}`,
      };
    for (const from of hits) removed.push({ key, from });
    list.splice(0, list.length, ...list.filter((v) => !matches(v)));
    if (to !== null) gone.add(to);
  }
  const deduped: { key: string; to: string }[] = [];
  for (const { key, value } of dedupe) {
    const list = listOf(key);
    if ("error" in list) return list;
    const to = namedDocument(bundle, value);
    // A target that no longer exists stays an error when left once:
    // --remove takes it off.
    if (to === null)
      return usageError(
        `'${value}' is not a document; to take off a dependency whose document is gone, use --remove`,
      );
    const matches = (v: string) => dependencyTarget(bundle, v, path) === to;
    const hits = list.filter(matches);
    if (hits.length === 0)
      return {
        ...why("no-such-dependency", path, null),
        error: `${path} has no ${key}: ${value}`,
      };
    if (hits.length === 1)
      return {
        ...why("no-duplicate-dependency", path, null),
        error: `${path} has ${key}: ${value} only once; nothing to dedupe`,
      };
    // The first entry stays, as it is written.
    const first = list.findIndex(matches);
    list.splice(
      0,
      list.length,
      ...list.filter((v, i) => i === first || !matches(v)),
    );
    deduped.push({ key, to: `/${to}` });
  }
  const added: { key: string; to: string }[] = [];
  for (const { key, value } of add) {
    const list = listOf(key);
    if ("error" in list) return list;
    const to = namedDocument(bundle, value);
    if (to === null) return usageError(`'${value}' is not a document`);
    if (to === path) return usageError(`${path} cannot depend on itself`);
    if (isRetired(bundle, to)) {
      return {
        ...why("deprecated-target", path, null),
        error: `${to} is deprecated`,
      };
    }
    if (list.some((v) => dependencyTarget(bundle, v, path) === to)) {
      return {
        ...why("dependency-exists", path, null),
        error: `${path} already has ${key}: /${to}`,
      };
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
    return usageError(
      `${path}: a dependency is both removed and added under the same key, which changes nothing`,
    );
  }
  // A target still named under a key stale follows is still one that can
  // make the document out of date.
  for (const key of PROPAGATING_KEYS) {
    for (const v of lists.get(key) ?? dependencyTargets(fm[key]) ?? []) {
      const t = dependencyTarget(bundle, v, path);
      if (t !== null) gone.delete(t);
    }
  }
  const unreviewed = reviewStateOf(lifecycle(bundle), path).flatMap((s) =>
    s.state === "changed" && gone.has(s.target)
      ? [{ dependency: s.target, since: s.since }]
      : [],
  );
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
    LINK_KEYS.some((key) =>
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
  // The kind, from the table link and the sync import share (ADR-096).
  const kind = dependencyChangeKind({
    draft,
    added: added.length > 0,
    reviewed: options.reviewed === true,
    meaningChanged: changes,
  });
  const record: LinkChange["record"] = writesGenerated(kind, true)
    ? "generated"
    : kind === "reviewed"
      ? "verified"
      : kind === "unlinked"
        ? "modified"
        : "review_requested";
  if (draft && (options.reviewed || changes)) {
    return {
      ...why("draft-not-reviewed", path, null),
      error: `${path} is a draft: its change is recorded with generated, and it is reviewed when approved; leave out ${options.reviewed ? "--reviewed" : "--meaning-changed"}`,
    };
  }
  // Never recorded: a review of no recorded content would leave verified
  // alone, which validate warns about; as review refuses it (ADR-097).
  if (record === "verified" && latestRecords(fm).length === 0) {
    return {
      // Two ways, by what the person finds: stamp the content as it is,
      // or --meaning-changed; neither is the one next command.
      ...why("review-without-record", path, null),
      error: `${path} has no record of its content (generated); record its content as it is with adaptrace stamp first, or give --meaning-changed when its meaning changed, so its dependents are to be reviewed (ADR-103)`,
    };
  }
  // A review, with or without a change of meaning, checks the
  // dependencies (ADR-072); a change only, none.
  const reviews = options.reviewed === true && added.length > 0;
  if (!draft) {
    // A change made before without a record would be taken as recorded.
    if (staleGenerated(bundle, doc) !== undefined) {
      return {
        ...why("unrecorded-change", path, null),
        error: `${path}: its content changed after Adaptrace last wrote or recorded it (stale-generated); record that first with adaptrace stamp`,
      };
    }
    if (!reviews) {
      // content_sha256 takes the content after the change (ADR-086); the
      // one before needs it to tell nobody changed it before.
      // Removing alone needs a record too: with none, the edit would take
      // every dependency at its version now (ADR-088, ADR-090).
      if (hashDrift(doc) === null || (added.length === 0 && !hasRecord(doc))) {
        // After the entry check, only a document never recorded.
        return {
          ...why("no-content-record", path, stampCommand(bundle.root, path)),
          error: `${path} has no record of its content (generated, content_sha256); record it with adaptrace stamp first`,
        };
      }
    } else {
      const ack = ackedDocuments(bundle, options.ack ?? []);
      if ("error" in ack) return ack;
      const refused = hiddenError(bundle, path, [...ack, ...gone]);
      if (refused !== null) return refused;
    }
  }
  const before = read(path);
  const start = copied(bundle, path, before);
  if (typeof start !== "string") return start;
  const edited = safeEdit(start, set, unset);
  if (edited === null || comments(edited) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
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
      ...why("errors-with-change", path, null),
      error: `validate reports errors in ${path} with this change (a missing target or a cycle, for example); fix them first`,
    };
  }
  if (record === "verified" || record === "generated") {
    const plan = planStamp(bundle, [path], () => edited, stamp, {
      verified: record === "verified",
      given: options.given ?? false,
      check: false,
      errors: false,
      // --reviewed: a review, checked above (ADR-088); with
      // --meaning-changed, one that changed the meaning (ADR-093).
      // A draft's generated, or --meaning-changed alone, is a change of
      // meaning with no check: a dependency new to it is still to review.
      kind,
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
      added,
      removed,
      deduped,
      dropped: droppedBecause,
      record,
      unreviewed,
      confirm,
    };
  }
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      ...why("unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  const timed = recordStamp(
    path,
    parsed.frontmatter,
    stamp,
    options.given ?? false,
  );
  if ("error" in timed) return timed;
  if (documentHash(edited, path) === null) {
    return {
      ...why("unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  let text: string | null = edited;
  for (const a of added) {
    if (text === null) break;
    text = addReviewRequest(
      text,
      { by: LINK_BY, at: timed.at, because: a.to },
      "generated",
    );
  }
  if (text === null || comments(text) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: a review request cannot be added safely; edit it by hand`,
    };
  }
  // The content Adaptrace wrote, in content_sha256 (ADR-086). A review
  // request, or removing alone (ADR-088, ADR-090): a dependency added is
  // not recorded as reviewed, one removed loses its entry, and dependents
  // keep their version.
  const recorded = withRecord(
    withModified(text, timed),
    path,
    bundle,
    kind,
    parsed.frontmatter,
  );
  if ("error" in recorded) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: ${recorded.error === "content" ? UNSAFE_BASELINE : UNSAFE_SEEN}`,
    };
  }
  const written = recorded.text;
  return {
    path,
    before,
    text: written,
    added,
    removed,
    deduped,
    dropped: droppedBecause,
    record,
    unreviewed,
    confirm,
  };
}
