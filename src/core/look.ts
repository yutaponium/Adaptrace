// How a dependency looks to the document that depends on it, and whether
// that differs from what it was last reviewed against (ADR-134, ADR-142).
// One comparison stands for every change a dependent has to look at: a
// change of meaning, the end of the dependency, an amendment, a
// replacement. No date is compared, and nothing is written in a dependent.
import { createHash } from "node:crypto";
import type { Bundle, Concept } from "./bundle";
import { components } from "./components";
import { type Frontmatter, parseDocument } from "./frontmatter";
import { baselineHash, OLDER_METHOD } from "./hash";
import { reviewRequests } from "./history";
import {
  amendedBy,
  documentAt,
  followed,
  type Lifecycle,
  type Problem,
  phaseOf,
  type Standing,
  standingOf,
  type Told,
  targetsOf,
} from "./lifecycle";
import { timeOf } from "./stamps";
import {
  hasRecord,
  ownOf,
  PROPAGATING_KEYS,
  SEEN_KEY,
  sameVersion,
  seenKey,
  type Version,
  versionOf,
  writeSeen,
} from "./version";

export interface Look {
  // The dependency as it is written, and the document it leads to.
  target: string;
  to: string;
  // Of the document it leads to; null when it has none.
  version: Version | null;
  standing: Standing;
  // The documents that amend it, each with a short hash of how it looks.
  amended: Record<string, string>;
}

// An entry of dependency_versions with what ADR-134 adds. What is as usual
// (live, not replaced, not amended) is left out.
export interface LookEntry {
  by?: string;
  at?: string;
  verified?: true;
  standing?: Exclude<Standing, "live">;
  to?: string;
  amended?: Record<string, string>;
  of?: string;
}

export type LookElement = "version" | "standing" | "amended" | "target";
export type Since = "never" | "content" | LookElement;

// Why nothing is told by the record of a document: its hash is of an earlier
// format, as a merge brings it in (ADR-149). Its phase is told all the same.
function unread(lc: Lifecycle, path: string): Problem | null {
  const fm = lc.bundle.concepts.get(path)?.frontmatter;
  return baselineHash(fm, lc.method).kind === "older-method"
    ? {
        code: "older-hash-method",
        path,
        message: `${path}: ${OLDER_METHOD}; run adaptrace migrate on the whole bundle`,
      }
    : null;
}

// How `target` looks to `viewer`, whose own amendments and replacements are
// no news to it. Without a viewer nothing is left out, and with `follow`
// false the document itself is looked at, not what replaced it.
export function lookOf(
  lc: Lifecycle,
  target: string,
  viewer?: string,
  follow = viewer !== undefined,
): Told<{ look: Look }> {
  const through = follow ? followed(lc, target, viewer) : [target];
  // Where it leads cannot be told past a document nothing is told of.
  for (const at of through) {
    const problem = lc.problems.get(at);
    if (problem !== undefined) return { ok: false, problem };
  }
  const to = through.at(-1) ?? target;
  const older = unread(lc, to);
  if (older !== null) return { ok: false, problem: older };
  const except = ownActs(lc, viewer);
  const standing = standingOf(lc, to, except);
  if (!standing.ok) return standing;
  const amended =
    except.length > 0 ? amendmentsOf(lc, to, except) : amendmentsSeen(lc, to);
  if (!amended.ok) return amended;
  return {
    ok: true,
    look: {
      target,
      to,
      version: versionOf(lc.bundle.concepts.get(to)?.frontmatter, lc.method),
      standing: standing.standing,
      amended: amended.amended,
    },
  };
}

// amendmentsOf without a viewer, worked out once: many documents may depend on
// one that was amended many times.
const seenAmendments = new WeakMap<
  Lifecycle,
  Map<string, ReturnType<typeof amendmentsOf>>
>();
function amendmentsSeen(lc: Lifecycle, path: string) {
  const known = seenAmendments.get(lc) ?? new Map();
  seenAmendments.set(lc, known);
  const amended = known.get(path) ?? amendmentsOf(lc, path, []);
  known.set(path, amended);
  return amended as ReturnType<typeof amendmentsOf>;
}

// The amendments of `path` in effect, each with the first 8 digits of the
// SHA-256 of its version, its standing and its own amendments in turn, so
// that a change anywhere below changes the value here.
function amendmentsOf(
  lc: Lifecycle,
  path: string,
  except: readonly string[],
): Told<{ amended: Record<string, string> }> {
  const amended: Record<string, string> = {};
  const within = [...except, path];
  for (const by of amendedBy(lc, path)) {
    if (within.includes(by)) continue;
    const older = unread(lc, by);
    if (older !== null) return { ok: false, problem: older };
    const standing = standingOf(lc, by, within);
    if (!standing.ok) return standing;
    const below = amendmentsOf(lc, by, within);
    if (!below.ok) return below;
    const v = versionOf(lc.bundle.concepts.get(by)?.frontmatter, lc.method);
    amended[by] = createHash("sha256")
      .update(
        JSON.stringify([
          v && [v.by, v.at, v.verified === true],
          standing.standing,
          Object.entries(below.amended),
        ]),
      )
      .digest("hex")
      .slice(0, 8);
  }
  return { ok: true, amended };
}

// What `viewer` has in effect, left out of how a document looks to it: itself.
// Without that, a target looks the same to every viewer.
function ownActs(lc: Lifecycle, viewer: string | undefined): string[] {
  const own = viewer === undefined ? undefined : lc.facts.get(viewer);
  const acts = own !== undefined && (own.supersedes.length > 0 || own.amends);
  return viewer !== undefined && acts ? [viewer] : [];
}

// The entry a review writes for `look`, in a document whose content is `own`
// (ownOf). Null for a dependency without a version that nothing happened to:
// that is what no entry means (ADR-142).
export function entryOf(look: Look, own: string | null): LookEntry | null {
  const amended = Object.entries(look.amended);
  const entry: LookEntry = {
    ...(look.version ?? {}),
    ...(look.standing !== "live" ? { standing: look.standing } : {}),
    ...(look.to !== look.target ? { to: seenKey(look.to) } : {}),
    ...(amended.length > 0
      ? {
          amended: Object.fromEntries(
            amended.map(([p, hash]) => [seenKey(p), hash]),
          ),
        }
      : {}),
  };
  if (Object.keys(entry).length === 0) return null;
  return own === null ? entry : { ...entry, of: own };
}

const isMapping = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const isPath = (v: unknown) => typeof v === "string" && /^\/./.test(v);
const matches = (v: unknown, form: RegExp) =>
  typeof v === "string" && form.test(v);

// The form of each key of an entry. A hash written without quotes may read
// as a number: it is no hash then, and the entry tells nothing.
const FORMS: Record<keyof LookEntry, (v: unknown) => boolean> = {
  by: (v) => matches(v, /\S/),
  at: (v) => !Number.isNaN(timeOf(v)),
  verified: (v) => v === true,
  standing: (v) => v === "rejected" || v === "retired",
  to: isPath,
  amended: (v) =>
    isMapping(v) &&
    Object.keys(v).length > 0 &&
    Object.entries(v).every(
      ([p, hash]) => isPath(p) && matches(hash, /^[0-9a-f]{8}$/),
    ),
  of: (v) => matches(v, /^[0-9a-f]{8}\/[0-9a-f]{8}$/),
};

// An entry as read, or null when this version does not read it: it then
// counts as missing, so what it would have told is reviewed again.
export function readEntry(value: unknown): LookEntry | null {
  if (!isMapping(value)) return null;
  for (const [key, v] of Object.entries(value)) {
    if (!Object.hasOwn(FORMS, key)) return null;
    if (!FORMS[key as keyof LookEntry](v)) return null;
  }
  const { by, at, verified } = value;
  if ((by === undefined) !== (at === undefined)) return null;
  if (verified !== undefined && by === undefined) return null;
  return value as LookEntry;
}

// The elements in which a look differs from an entry. A dependency without a
// version now is not compared by its version.
export function differences(entry: LookEntry, look: Look): LookElement[] {
  const out: LookElement[] = [];
  const { by, at, verified } = entry;
  const was: Version | null =
    by === undefined || at === undefined
      ? null
      : { by, at, ...(verified === true ? { verified } : {}) };
  if (look.version !== null) {
    if (was === null || !sameVersion(was, look.version)) out.push("version");
  }
  if ((entry.standing ?? "live") !== look.standing) out.push("standing");
  const listed = (a: Record<string, string>) =>
    JSON.stringify(Object.entries(a).sort(([p], [q]) => (p < q ? -1 : 1)));
  const now = Object.entries(look.amended).map(([p, h]) => [seenKey(p), h]);
  if (listed(entry.amended ?? {}) !== listed(Object.fromEntries(now))) {
    out.push("amended");
  }
  if ((entry.to ?? seenKey(look.target)) !== seenKey(look.to)) {
    out.push("target");
  }
  return out;
}

type Written = Pick<Concept, "path" | "frontmatter">;

// What a document is reviewed against: its dependencies a change passes
// through, and what it amends. A version is a record of what was agreed, and
// its changes come through the documents it was made from (ADR-138). One that
// cannot be told is not left out, so that what amends it is not hidden.
export function reviewedTargets(lc: Lifecycle, concept: Written): string[] {
  const amends = targetsOf(lc.bundle, concept, "amends").filter((t) => {
    const p = phaseOf(lc, t);
    return !p.ok || !p.version;
  });
  const depends = dependedOn(lc.bundle, concept);
  return [...new Set([...depends, ...amends])].sort();
}

function dependedOn(bundle: Bundle, concept: Written): string[] {
  return PROPAGATING_KEYS.flatMap((key) => targetsOf(bundle, concept, key));
}

// The documents the review requests of a document name: nobody looked at them
// yet (ADR-094).
export function askedOf(
  lc: Lifecycle,
  path: string,
  frontmatter: Frontmatter,
): Set<string | null> {
  return new Set(
    reviewRequests({ frontmatter }).map(({ because }) =>
      because === null ? null : documentAt(lc.bundle, because, path),
    ),
  );
}

// The targets of a document, each with the documents it leads through. What is
// amended stays the document that was amended, whatever replaced it.
export function viewed(lc: Lifecycle, concept: Written) {
  const depends = new Set(dependedOn(lc.bundle, concept));
  return reviewedTargets(lc, concept).map((target) => {
    const follow = depends.has(target);
    const through = follow ? followed(lc, target, concept.path) : [target];
    return { target, follow, through };
  });
}

// What a write does to dependency_versions:
// - review, created: every dependency is recorded as it looks now, a retired
//   one too. A review leaves the entry of one that a review request still
//   there names, as nobody looked at it yet (ADR-094): of that document alone,
//   as link, which writes the requests, names the dependency itself;
// - edit: nothing was looked at. The first record of a document was written
//   against the dependencies it had before the write: those without an entry
//   are recorded as they look now (ADR-090);
// An entry left as it was, written for the content before the write (`before`),
// is moved to the content after it, by `of` alone (ADR-092, ADR-094); one for
// other content stays, and still tells nothing.
// An entry of what the document no longer depends on is dropped, and one whose
// look cannot be told is left as it is.
export type LookMode =
  { kind: "created" } | { kind: "review" | "edit"; before: Frontmatter | null };

// The document at `path` with dependency_versions written for `mode`. `text`
// is what the write leaves, content_sha256 included, and `lc` the bundle with
// it. Null when it cannot be written safely, each entry on a line of its own:
// one that has to stay but is no record is fixed by hand, not dropped.
export function writeLooks(
  text: string,
  path: string,
  lc: Lifecycle,
  mode: LookMode,
): string | null {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const fm = parsed.frontmatter;
  const own = ownOf(fm, lc.method);
  const had = fm[SEEN_KEY];
  const old = isMapping(had) ? had : {};
  const asked = askedOf(lc, path, fm);
  // Not a mapping, it held something (ADR-142). It is written over only when
  // every dependency is recorded anew; else a person mends it.
  const broken = had !== undefined && had !== null && !isMapping(had);
  if (broken && mode.kind === "edit") return null;
  const was = mode.kind === "created" ? own : ownOf(mode.before, lc.method);
  // Those the first record of the document takes.
  const first = new Set(
    mode.kind === "edit" &&
      mode.before !== null &&
      !hasRecord({ frontmatter: mode.before }) &&
      hasRecord({ frontmatter: fm })
      ? reviewedTargets(lc, { path, frontmatter: mode.before })
      : [],
  );
  const next: Record<string, object> = {};
  for (const { target, follow } of viewed(lc, {
    path,
    frontmatter: fm,
  })) {
    const key = seenKey(target);
    const kept = Object.hasOwn(old, key) ? old[key] : undefined;
    const taken =
      mode.kind === "created" ||
      (mode.kind === "review"
        ? !asked.has(target)
        : kept === undefined && first.has(target));
    const told = taken ? lookOf(lc, target, path, follow) : null;
    if (told?.ok) {
      const entry = entryOf(told.look, own);
      if (entry !== null) next[key] = entry;
      continue;
    }
    if (broken) return null;
    if (kept === undefined) continue;
    const entry = readEntry(kept);
    if (entry !== null) {
      const { of, ...rest } = entry;
      const moved = (of ?? null) === was ? own : of;
      next[key] = moved == null ? rest : { ...rest, of: moved };
    } else next[key] = kept as object;
  }
  return writeSeen(text, next, Object.hasOwn(fm, SEEN_KEY) ? had : undefined);
}

// How a document stands against one dependency:
// - same, or changed with what differs since the last review. "never" (no
//   entry) and "content" (the entry was written for other content of the
//   document) stand alone: the entry tells nothing of the rest;
// - uncompared: the document has no record of its own;
// - unknown: the phase of the dependency, or of what it leads to, cannot be
//   told, or the record of one of them or of the document is of an earlier
//   format. It is neither same nor changed.
export type TargetState = {
  target: string;
  // The documents the dependency leads through, the last being where to.
  through: string[];
} & (
  | { state: "same" | "uncompared" }
  | { state: "changed"; since: Since[]; look: Look }
  | { state: "unknown"; problem: Problem }
);

export function reviewStateOf(lc: Lifecycle, path: string): TargetState[] {
  const concept = lc.bundle.concepts.get(path);
  if (concept === undefined) return [];
  const own = ownOf(concept.frontmatter, lc.method);
  const recorded = hasRecord(concept);
  const older = unread(lc, path);
  const seen = concept.frontmatter[SEEN_KEY];
  return viewed(lc, concept).map(({ target, follow, through }): TargetState => {
    const at = { target, through };
    if (!recorded) return { ...at, state: "uncompared" };
    if (older !== null) return { ...at, state: "unknown", problem: older };
    const told = lookOf(lc, target, path, follow);
    if (!told.ok) return { ...at, state: "unknown", problem: told.problem };
    const { look } = told;
    const key = seenKey(target);
    // One that is there but does not read held something: only where nothing
    // is written was nothing seen to have happened (ADR-142).
    const written = isMapping(seen)
      ? Object.hasOwn(seen, key)
      : seen !== undefined && seen !== null;
    const entry = isMapping(seen) && written ? readEntry(seen[key]) : null;
    const since: Since[] =
      entry === null
        ? look.version !== null || written
          ? ["never"]
          : differences({}, look)
        : (entry.of ?? null) !== own
          ? ["content"]
          : differences(entry, look);
    return since.length === 0
      ? { ...at, state: "same" }
      : { ...at, state: "changed", since, look };
  });
}

// A document to review, or one it cannot be told of.
export interface ToReview {
  path: string;
  verdict: "review" | "unknown";
  // Its own dependencies that changed, are not known, or are not compared.
  targets: TargetState[];
  // The documents it rests on that have to be reviewed first, by path. Of
  // those that rest on each other, one nearer to a change comes first, so that
  // no two wait for each other.
  after: string[];
}

// `from`, and all that `next` leads to from there, but for `except`, if any.
export function closure(
  from: readonly string[],
  next: (path: string) => readonly string[],
  except?: string,
): Set<string> {
  const out = new Set(from);
  // A set is walked with what is added to it on the way.
  for (const at of out) for (const n of next(at)) if (n !== except) out.add(n);
  return out;
}

// Whether how `path` sees a target can change with `start`: with a document
// it leads through, one that ever replaced or amended those, or one that ends
// it, which is what it amends, or what replaced that. Asked of the viewer, as
// each is told something else of the same document.
export function judgedBy(
  lc: Lifecycle,
  path: string,
  { target, through }: TargetState,
  start: string,
): boolean {
  const ever = (at: string) => [
    ...(lc.everReplacers.get(at) ?? []),
    ...(lc.everAmenders.get(at) ?? []),
  ];
  if (closure(through, ever, path).has(start)) return true;
  // The walk up goes through the viewer as well, as retirement() does.
  const ends = new Set([through.at(-1) ?? target]);
  for (const at of ends) {
    const up = lc.facts.get(at)?.amends;
    if (up) ends.add(up);
  }
  // One whose own record does not read makes what it names untold, however it
  // names it. A copy to fix leaves the record as it is.
  const broken = !lc.facts.has(start);
  return [...ends].some(
    (at) =>
      at === start ||
      lc.everReplacers.get(at)?.includes(start) ||
      (broken && lc.everAmenders.get(at)?.includes(start)),
  );
}

// How every document stands against its dependencies, and for each document
// those whose dependencies rest on it, and which: worked out once, as impact
// is asked of many documents of one bundle.
export interface Viewed {
  states: ReadonlyMap<string, TargetState[]>;
  viewers: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;
}
const allViewed = new WeakMap<Lifecycle, Viewed>();
export function viewedAll(lc: Lifecycle): Viewed {
  const known = allViewed.get(lc);
  if (known !== undefined) return known;
  const states = new Map<string, TargetState[]>();
  const viewers = new Map<string, Map<string, Set<string>>>();
  for (const path of [...lc.bundle.concepts.keys()].sort()) {
    const all = reviewStateOf(lc, path);
    states.set(path, all);
    for (const s of all) {
      const last = s.through.at(-1) ?? s.target;
      const now = closure([last], (at) => amendedBy(lc, at), path);
      for (const at of new Set([...s.through, ...now])) {
        const by = viewers.get(at) ?? new Map<string, Set<string>>();
        by.set(path, (by.get(path) ?? new Set()).add(s.target));
        viewers.set(at, by);
      }
    }
  }
  const viewed = { states, viewers };
  allViewed.set(lc, viewed);
  return viewed;
}

// How a dependency stands, as the commands tell it: the document it leads to,
// the version of that now and the one last reviewed (null: none), and what
// differs. Null when they are not compared, or it cannot be told.
export interface Against {
  target: string;
  to: string;
  version: Version | null;
  reviewed: Version | null;
  since: Since[];
  // Decisions compete about where it leads (competingOf): `to` is only what
  // it is compared with until that is settled.
  provisional?: true;
}
export function againstOf(
  lc: Lifecycle,
  path: string,
  s: TargetState,
): Against | null {
  if (s.state === "uncompared" || s.state === "unknown") return null;
  const to = s.through.at(-1) ?? s.target;
  const seen = lc.bundle.concepts.get(path)?.frontmatter[SEEN_KEY];
  const key = seenKey(s.target);
  const entry =
    isMapping(seen) && Object.hasOwn(seen, key) ? readEntry(seen[key]) : null;
  return {
    target: s.target,
    to,
    version: versionOf(lc.bundle.concepts.get(to)?.frontmatter, lc.method),
    reviewed:
      entry?.by === undefined || entry.at === undefined
        ? null
        : {
            by: entry.by,
            at: entry.at,
            ...(entry.verified === true ? { verified: true as const } : {}),
          },
    since: s.state === "changed" ? s.since : [],
    ...(competingOf(lc).some((c) => s.through.includes(c.of))
      ? { provisional: true as const }
      : {}),
  };
}

// What a state was judged from, document by document, for a reader who is to
// judge what differs: where the dependency leads the viewer, whether that is in
// effect, and what replaced or amends it. Null for what cannot be told.
export interface Beside {
  path: string;
  relation: "replaces" | "amends";
  // The document it replaced, or amends.
  of: string;
  standing: Standing | null;
}
export interface Shown {
  target: string;
  to: string;
  standing: Standing | null;
  // Why it cannot be told, which may be the record of the viewer itself.
  problem: string | null;
  // What differs from the last review; empty when nothing does, null when it
  // is not compared, or cannot be told.
  since: Since[] | null;
  // Decisions that compete about where it leads: `to` is only the first.
  competing?: Competing[];
  beside: Beside[];
}

// Of each dependency through which the document at `path` sees `start`.
export function shownThrough(
  lc: Lifecycle,
  path: string,
  start: string,
): Shown[] {
  const { states, viewers } = viewedAll(lc);
  const seen = viewers.get(start)?.get(path);
  return (states.get(path) ?? [])
    .filter((s) => seen?.has(s.target) || judgedBy(lc, path, s, start))
    .map((s) => shownOf(lc, path, s));
}

function shownOf(lc: Lifecycle, viewer: string, s: TargetState): Shown {
  const { target, through } = s;
  const to = through.at(-1) ?? target;
  const except = ownActs(lc, viewer);
  const competing = competingOf(lc).filter((c) => through.includes(c.of));
  const standingIn = (path: string, without: readonly string[]) => {
    const told = standingOf(lc, path, without);
    return told.ok && unread(lc, path) === null ? told.standing : null;
  };
  // What amends one that is not in effect ended with it.
  const amendments = (path: string, above: readonly string[]): Beside[] => {
    const within = [...above, path];
    return amendedBy(lc, path).flatMap((by) => {
      if (within.includes(by)) return [];
      const standing = standingIn(by, within);
      return [
        { path: by, relation: "amends" as const, of: path, standing },
        ...(standing === "retired" ? [] : amendments(by, within)),
      ];
    });
  };
  return {
    target,
    to,
    // Where it leads cannot be told past a document nothing is told of.
    standing: s.state === "unknown" ? null : standingIn(to, except),
    problem: s.state === "unknown" ? s.problem.message : null,
    since: s.state === "changed" ? s.since : s.state === "same" ? [] : null,
    ...(competing.length === 0 ? {} : { competing }),
    beside: [
      ...through.slice(1).map((path, i) => ({
        path,
        relation: "replaces" as const,
        of: through[i] ?? target,
        standing: standingIn(path, except),
      })),
      ...amendments(to, except),
    ],
  };
}

// Why a document cannot be told to need a review or not, or null: its own
// phase, no record to compare from, or what it depends on.
export function untoldReason(lc: Lifecycle, path: string): string | null {
  const phase = phaseOf(lc, path);
  if (!phase.ok) return phase.problem.message;
  const older = unread(lc, path);
  if (older !== null) return older.message;
  const states = viewedAll(lc).states.get(path) ?? [];
  const unknown = states.find((s) => s.state === "unknown");
  if (unknown?.state === "unknown") return unknown.problem.message;
  const concept = lc.bundle.concepts.get(path);
  return concept !== undefined && !hasRecord(concept)
    ? "it has no record (generated or verified) to compare its dependencies from"
    : null;
}

// The documents that have to be reviewed, those that rest on another one to
// review included (ADR-088): of the whole bundle, or because of `start`,
// that is, along what leads to it. What an amendment rests on reaches the
// dependents of the document it amends (ADR-135); that document itself is
// not listed for it. A retired document is not reviewed, so it passes
// nothing on but its own look. By path; the order of the walk changes
// nothing, as a document only ever turns to needing a review. `asked` tells
// those a review was asked of, whatever they look at.
export function needsReview(
  lc: Lifecycle,
  start?: string,
  asked: (path: string) => boolean = () => false,
): ToReview[] {
  const { states, viewers } = viewedAll(lc);
  // The targets of each document that `start` leads to; all without one.
  const reached = new Map<string, Set<string>>();
  const reach = (path: string, targets: Iterable<string>) => {
    const known = reached.get(path) ?? new Set<string>();
    for (const t of targets) known.add(t);
    reached.set(path, known);
  };
  if (start !== undefined) {
    for (const [path, all] of states) {
      if (path === start) continue;
      for (const s of all) {
        // Without the settings, nothing is ruled out.
        if (!lc.settled || judgedBy(lc, path, s, start)) {
          reach(path, [s.target]);
        }
      }
    }
  }
  const retired = (path: string) => {
    const p = phaseOf(lc, path);
    return p.ok && p.phase === "retired";
  };
  // One whose own phase cannot be told may be retired: it is not known to need
  // a review, cannot be reviewed before that is mended, and passes nothing on.
  // Nor can one be whose record is of an earlier format.
  const told = (path: string) =>
    phaseOf(lc, path).ok && unread(lc, path) === null;
  const reviewable = (path: string) => !retired(path) && told(path);
  // From there on, only a document still reviewed passes anything on.
  const passed = new Set([...reached.keys()].filter(reviewable));
  for (const at of passed) {
    for (const [path, targets] of viewers.get(at) ?? []) {
      if (path === start) continue;
      reach(path, targets);
      if (reviewable(path)) passed.add(path);
    }
  }
  const found = new Map<string, ToReview>();
  const queue: string[] = [];
  const mark = (path: string, wanted: ToReview["verdict"]) => {
    const verdict = told(path) ? wanted : "unknown";
    const targets = (states.get(path) ?? []).filter(
      (s) =>
        s.state !== "same" &&
        (start === undefined || reached.get(path)?.has(s.target)),
    );
    const f = found.get(path);
    if (f === undefined) {
      found.set(path, { path, verdict, targets, after: [] });
    } else if (f.verdict === "review") return;
    else f.verdict = verdict;
    if (verdict === "review") queue.push(path);
  };
  for (const [path, all] of states) {
    if (start !== undefined && !reached.has(path)) continue;
    if (retired(path)) continue;
    const own = all.filter(
      (s) => start === undefined || reached.get(path)?.has(s.target),
    );
    if (asked(path) || own.some((s) => s.state === "changed")) {
      mark(path, "review");
    } else if (
      own.some((s) => s.state !== "same") ||
      unread(lc, path) !== null
    ) {
      mark(path, "unknown");
    }
  }
  // How far each is from a change of its own: the queue is walked in order,
  // with what is added to it on the way.
  const steps = new Map(queue.map((path) => [path, 0]));
  const next = new Map<string, string[]>();
  for (const at of queue) {
    const step = (steps.get(at) ?? 0) + 1;
    for (const path of viewers.get(at)?.keys() ?? []) {
      if (start !== undefined && !reached.has(path)) continue;
      if (retired(path)) continue;
      mark(path, "review");
      if (!steps.has(path)) steps.set(path, step);
      found.get(path)?.after.push(at);
      const on = next.get(at) ?? [];
      on.push(path);
      next.set(at, on);
    }
  }
  // Two amendments of one document see each other through it, and so rest on
  // each other, as those in a cycle of dependencies do.
  const ring = components([...found.keys()], next);
  const isFirst = (at: string, path: string) =>
    ring.get(at) !== ring.get(path) ||
    (steps.get(at) ?? 0) < (steps.get(path) ?? 0);
  return [...found.values()]
    .map((f) => ({
      ...f,
      after: f.after.filter((at) => isFirst(at, f.path)).sort(),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

// Two or more decisions about one document that cannot all hold: a merge
// brings them together. Which one holds is for whoever decides to say
// (ADR-151), so the candidates are by path, and none comes first.
export interface Competing {
  // Replaced by two or more, or replaced after it was revoked.
  kind: "replaced-twice" | "replaces-revoked";
  of: string;
  candidates: string[];
}
const competings = new WeakMap<Lifecycle, readonly Competing[]>();
export function competingOf(lc: Lifecycle): readonly Competing[] {
  const known =
    competings.get(lc) ??
    competingAmong(lc, "ends").filter(
      (c) => c.kind !== "replaced-twice" || !isSettled(lc, c.candidates),
    );
  competings.set(lc, known);
  return known;
}
// The documents replacements lead to from `paths`, themselves included, and
// those of them nothing replaced, without going through `except`.
export function replacementsOf(
  lc: Lifecycle,
  paths: readonly string[],
  except?: string,
): { all: Set<string>; ends: Set<string> } {
  const all = new Set<string>();
  const ends = new Set<string>();
  const left = [...paths];
  for (let at = left.pop(); at !== undefined; at = left.pop()) {
    if (all.has(at) || at === except) continue;
    all.add(at);
    const by = lc.replacers.get(at) ?? [];
    if (by.length === 0) ends.add(at);
    left.push(...by);
  }
  return { all, ends };
}
// Whether one decision settled what these competed about: however the
// replacements are followed, they go through it. What came of it later is
// another matter.
function isSettled(lc: Lifecycle, candidates: readonly string[]): boolean {
  // In a ring made by hand, a candidate may lead to no end at all.
  return [...replacementsOf(lc, candidates).all].some(
    (at) =>
      replacementsOf(lc, candidates, at).ends.size === 0 &&
      candidates.every((c) => replacementsOf(lc, [c]).all.has(at)) &&
      replacementsOf(lc, [at]).ends.size > 0,
  );
}
// Those that are settled as well, which compete again once what settled them
// is revoked.
export function competingIn(lc: Lifecycle): Competing[] {
  return competingAmong(lc, "all");
}
// Of one that was revoked, one a person cancelled leaves nothing in effect
// beside what the revoke brought back, but for what replaced it since: at the
// `ends`, or anywhere on the way (`all`), where a revoke may bring it back.
function competingAmong(lc: Lifecycle, where: "ends" | "all"): Competing[] {
  const live = (p: string) => !lc.facts.get(p)?.cancelled;
  // One that ended with what it amends is not in effect either.
  const inEffect = (p: string) => {
    const is = phaseOf(lc, p);
    return !is.ok || is.phase !== "retired";
  };
  const counts = where === "ends" ? inEffect : live;
  return [...lc.replacers]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([of, by]): Competing[] => {
      const revoked = lc.facts.get(of)?.revoked === true;
      const candidates = [...by]
        .filter(
          (r) =>
            !revoked ||
            live(r) ||
            [...replacementsOf(lc, [r])[where]].some(counts),
        )
        .sort();
      return [
        ...(candidates.length > 1
          ? [{ kind: "replaced-twice" as const, of, candidates }]
          : []),
        ...(revoked && candidates.length > 0
          ? [{ kind: "replaces-revoked" as const, of, candidates }]
          : []),
      ];
    });
}

export interface CompetingFor extends Competing {
  // The documents in use whose dependency leads through it: where to is not
  // settled, whatever the one it is compared with now.
  dependents: string[];
}
// `among` leaves those that have nothing to do with these documents out.
export function competingFor(
  lc: Lifecycle,
  among?: ReadonlySet<string>,
): CompetingFor[] {
  const all = competingOf(lc);
  if (all.length === 0) return [];
  const through = new Map<string, Set<string>>();
  for (const [path, states] of viewedAll(lc).states) {
    const is = phaseOf(lc, path);
    if (is.ok && is.phase === "retired") continue;
    for (const s of states)
      for (const at of s.through)
        through.set(at, (through.get(at) ?? new Set()).add(path));
  }
  return all
    .map((c) => ({
      ...c,
      dependents: [...(through.get(c.of) ?? [])].sort(),
    }))
    .filter(
      (c) =>
        among === undefined ||
        // What replaced a candidate since is a part of it as well.
        [c.of, ...replacementsOf(lc, c.candidates).all, ...c.dependents].some(
          (p) => among.has(p),
        ),
    );
}
