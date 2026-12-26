// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// A small executable model of the v4 lifecycle rules (ADR-134 to ADR-140). It holds only what the
// rules decide on: phases, records, dependencies and versions. No Markdown.
export type Kind = "item" | "work" | "decision" | "memo" | "version" | "cr";
export type Phase = "draft" | "updating" | "fixed" | "retired";
export interface Doc {
  id: string;
  kind: Kind;
  deprecated: boolean; // status: deprecated, set by a person or as a copy
  copyOf: string | null; // superseded_by: with it, the status is a copy
  statusDraft: boolean; // status: draft, only of kinds not finalized
  body: number; // the content
  recorded: number; // the content last recorded
  old: boolean; // recorded with the hash of an earlier format, as a merge brings it in
  generated: number | null; // clock of the last change of meaning; null: written by hand and never recorded, so it has no version
  deps: string[]; // depends_on, derived_from, satisfies: never rewritten
  seen: Record<string, string>; // dependency_versions: how each target looked
  changes: string[];
  supersedes: string[]; // several made into one; a version only one
  amends: string | null;
  finalized: null | {
    at: number;
    result: "accepted" | "rejected";
    revoked: boolean;
    supersedes: string[]; // what it put in effect, kept from later edits
    amends: string | null;
    members: Record<string, number | null>;
  };
  snapshot: null | {
    at: number;
    provisional: boolean;
    members: Record<string, number>;
  };
  decisions: ("approved" | "rejected")[]; // decision_state is the last one
  work: null | "in_progress" | "implemented"; // work_state
}
export interface State {
  docs: Record<string, Doc>;
  clock: number;
}
export type Write = [string, Doc];
export type Result = { ok: true; writes: Write[] } | { ok: false; why: string };

// Rules switched off one at a time, to see that the checks notice (mutants).
export const off = new Set<string>();
const on = (r: string) => !off.has(r);

export const needsFinalize = (d: Doc) =>
  ["decision", "memo", "version"].includes(d.kind);
// What a document replaces and amends now. Only a finalize puts it in effect,
// and it is written in that document alone, so that one write settles it: the
// documents it supersedes, amends or is depended on through are worked out, not
// rewritten. What is not finalized is changed, not replaced.
const replaces = (d: Doc): string[] =>
  d.finalized && !d.finalized.revoked
    ? d.finalized.supersedes.slice(0, on("each-replaced") ? undefined : 1)
    : [];
export const replacedBy = (s: State, id: string): Doc | null =>
  Object.values(s.docs).find((x) => replaces(x).includes(id)) ?? null;
// Retired by a person: a status beside superseded_by is only a copy.
const cancelled = (d: Doc) =>
  d.deprecated && (d.copyOf === null || !on("status-copy"));
const amends = (d: Doc): string | null =>
  d.finalized && !d.finalized.revoked && !cancelled(d)
    ? d.finalized.amends
    : null;
export const amendedBy = (s: State, id: string): Doc[] =>
  Object.values(s.docs).filter((x) => amends(x) === id);
// Whether a document is retired: by a person, revoked, superseded, or with the
// document it amends, which ends what it changed there. What the documents in
// `trail` superseded is left out.
function ended(s: State, d: Doc, trail: string[] = []): boolean {
  if (cancelled(d) || d.finalized?.revoked) return true;
  // Two may have replaced one, in branches merged: only its own is no news.
  const by = Object.values(s.docs).filter((x) => replaces(x).includes(d.id));
  if (by.some((x) => !trail.includes(x.id))) return true;
  const up = amends(d);
  return up !== null && on("ends-with") && ended(s, s.docs[up]!, trail);
}

export function phase(s: State, d: Doc): Phase {
  if (ended(s, d)) return "retired";
  if (d.finalized) return "fixed";
  if (needsFinalize(d) || d.statusDraft) return "draft";
  return "updating";
}
// Which documents share a table of transitions (transitions.ts).
export type Class = "living" | "record" | "version";
export const classOf = (d: Doc): Class =>
  d.kind === "version" ? "version" : needsFinalize(d) ? "record" : "living";
// The phase, with a retired document told apart by why it is retired: what can
// still be done with it depends on that.
export type Status =
  | "draft"
  | "updating"
  | "fixed"
  | "cancelled draft"
  | "cancelled"
  | "superseded"
  | "revoked"
  | "ended";
export function statusOf(s: State, d: Doc): Status {
  const p = phase(s, d);
  if (p !== "retired") return p;
  if (d.finalized?.revoked) return "revoked";
  if (replacedBy(s, d.id)) return "superseded";
  if (!cancelled(d)) return "ended";
  return d.finalized || !needsFinalize(d) ? "cancelled" : "cancelled draft";
}
const rejected = (d: Doc) => d.finalized?.result === "rejected";
export const inForce = (s: State, d: Doc) =>
  phase(s, d) === "fixed" && !rejected(d);

// The document a dependency on `id` leads to now: what superseded it, and so
// on, but never the dependent itself.
export function follow(s: State, id: string, me = ""): string {
  if (!on("follow")) return id;
  const passed = [id];
  for (;;) {
    const next = replacedBy(s, passed.at(-1)!);
    // No command makes a ring. One written by hand has to end somewhere.
    if (!next || next.id === me || passed.includes(next.id))
      return passed.at(-1)!;
    passed.push(next.id);
  }
}

// How a document looks to what depends on it. One value stands for every
// change a dependent has to look at, so no request needs to be written. What
// the documents in `trail`, the dependent first, did themselves is left out.
export function look(s: State, id: string, trail: string[] = []): string {
  const d = s.docs[id]!;
  const standing = !on("standing")
    ? "live"
    : ended(s, d, trail)
      ? "retired"
      : rejected(d)
        ? "rejected"
        : "live";
  const amended = Object.values(s.docs)
    .filter((a) => amends(a) === id && !trail.includes(a.id))
    .filter(() => on("amend-look"))
    .map((a) => look(s, a.id, [...trail, id]))
    .sort();
  return `${id}@${d.generated ?? ""}/${standing}/(${amended.join(",")})`;
}
// What a document is reviewed against: its dependencies, and what it amends
// unless that is a version. Its own amendment is not news to it.
export const reviewed = (s: State, d: Doc) => [
  ...new Set([
    ...d.deps,
    ...(d.amends && s.docs[d.amends]!.kind !== "version" ? [d.amends] : []),
  ]),
];
// A dependency leads to what replaced its target. What is amended stays the
// document that was amended.
const target = (s: State, d: Doc, t: string) =>
  d.deps.includes(t) ? follow(s, t, d.id) : t;
const lookFrom = (s: State, d: Doc, t: string) =>
  look(s, target(s, d, t), on("own-amendment") ? [d.id] : []);
// The record of an old document is not read, so neither its version nor that of
// what it amends is known (ADR-149).
const untold = (s: State, id: string, trail: string[]): boolean =>
  s.docs[id]!.old ||
  Object.values(s.docs).some(
    (a) =>
      amends(a) === id &&
      !trail.includes(a.id) &&
      untold(s, a.id, [...trail, id]),
  );
// What a document cannot be told to need a review against or not.
export const unknown = (s: State, d: Doc) =>
  d.generated === null || !on("old-untold")
    ? []
    : reviewed(s, d).filter((t) => d.old || untold(s, target(s, d, t), [d.id]));
// A document without a version is not compared by its version, but by all else
// (ADR-142). With nothing recorded about it, it was seen as nothing had
// happened to it: a dependency nobody recorded is no reason for a review.
const untouched = (id: string) => `${id}@/live/()`;
function differs(s: State, d: Doc, t: string): boolean {
  const now = lookFrom(s, d, t);
  const at = target(s, d, t);
  if (s.docs[at]!.generated !== null) return d.seen[t] !== now;
  if (!on("no-version")) return false;
  const was = d.seen[t] ?? (on("no-record") ? untouched(t) : "");
  return was.replace(/@\d*/, "@") !== now;
}
// A document with no record of its own is not compared.
export const stale = (s: State, d: Doc) =>
  d.generated === null
    ? []
    : reviewed(s, d).filter(
        (t) => !unknown(s, d).includes(t) && differs(s, d, t),
      );
export const unrecorded = (d: Doc) =>
  d.body !== d.recorded || d.generated === null || d.old;
const decided = (d: Doc) =>
  d.decisions.at(-1) === "approved" ||
  (!on("decision-only") && d.work === "implemented");

// A document to write. Its copy is put right with every write, but for one a
// person retired: a copy there would hide that (ADR-143).
function clone(s: State, d: Doc): Doc {
  const n = structuredClone(d);
  const by = replacedBy(s, d.id)?.id ?? null;
  const kept = n.deprecated && n.copyOf === null && on("keep-cancelled");
  if (by !== n.copyOf && !kept) {
    n.deprecated = by !== null;
    n.copyOf = by;
  }
  return n;
}
// The document that settles it first, then the copies in those it supersedes.
function settle(s: State, d: Doc): Result {
  const after = { ...s, docs: { ...s.docs, [d.id]: d } };
  const copies = (d.finalized?.supersedes ?? []).map(
    (old): Write => [old, clone(after, s.docs[old]!)],
  );
  // A copy is not written into one whose record is not read.
  if (copies.some(([, x]) => x.old)) return no("older-hash");
  const writes: Write[] = [[d.id, d], ...copies];
  return ok(on("settle-first") ? writes : writes.reverse());
}
const ok = (writes: Write[]): Result => ({ ok: true, writes });
const no = (why: string): Result => ({ ok: false, why });
// No command writes what would be recorded beside a hash it does not read.
const older = (s: State, id: string) =>
  s.docs[id]!.old && on("old-refused") ? no("older-hash") : null;
// The class check of supersedes and amends, the same for every command: both
// documents are of a kind that is finalized, and a version is superseded by a
// version. Null, or why not.
export function misfit(s: State, d: Doc): string | null {
  if (!on("class")) return null;
  for (const t of [...d.supersedes, d.amends])
    if (t && !(needsFinalize(d) && needsFinalize(s.docs[t]!)))
      return "edit-instead";
  const old = d.supersedes.map((t) => s.docs[t]!);
  // A second amendment changes only what it names; superseding the first would
  // drop the rest of it.
  if (old.some((o) => o.amends)) return "amend-again";
  return old.every((o) => (o.kind === "version") === (d.kind === "version"))
    ? null
    : "another-kind";
}
export const approved = (s: State, id: string) => decided(s.docs[id]!);
// The documents still worked on whose dependencies lead back to them. What a
// fixed document depends on is a record of its time and leads no further, so
// neither a finalize nor a revoke can make a circle.
export function circled(s: State): string[] {
  const next = (id: string) =>
    ["draft", "updating"].includes(phase(s, s.docs[id]!))
      ? reviewed(s, s.docs[id]!)
      : [];
  return Object.keys(s.docs).filter((id) => {
    const seen = new Set<string>();
    const todo = next(id);
    for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
      if (at === id) return true;
      if (!seen.has(at)) todo.push(...next(at));
      seen.add(at);
    }
    return false;
  });
}
// For link and for reopening: a new circle goes through the document changed.
// Taking a dependency out is never refused.
function uncircled(s: State, r: Result, id: string): Result {
  return r.ok && on("cycle") && circled(apply(s, r)).includes(id)
    ? no("cycle")
    : r;
}
export const versions = (s: State) =>
  Object.values(s.docs).filter((d) => d.kind === "version");
export const current = (s: State) =>
  versions(s)
    .filter((v) => inForce(s, v))
    .at(-1) ?? null;
export const items = (s: State) =>
  Object.values(s.docs).filter((d) => d.kind === "item");

// The content last agreed, item by item: the version in force, then what
// amended it, in order. null: removed by an amendment.
export function agreed(
  s: State,
): Record<string, { body: number | null; at: number }> {
  const v = current(s);
  const out: Record<string, { body: number | null; at: number }> = {};
  if (!v) return out;
  for (const [i, b] of Object.entries(v.snapshot!.members))
    out[i] = { body: b, at: v.snapshot!.at };
  const memos = amendedBy(s, v.id)
    .filter((m) => inForce(s, m))
    .sort((a, b) => a.finalized!.at - b.finalized!.at);
  for (const m of memos)
    for (const [i, b] of Object.entries(m.finalized!.members))
      out[i] = { body: b, at: m.finalized!.at };
  return out;
}
// Change requests behind the items that differ from what was agreed.
export function requestsOf(
  s: State,
  members: Record<string, number>,
): string[] {
  const a = agreed(s);
  const out = new Set<string>();
  for (const i of items(s)) {
    const now = members[i.id] ?? null;
    const was = a[i.id]?.body ?? null;
    if (now !== was || !on("by-difference"))
      for (const t of i.deps) if (s.docs[t]!.kind === "cr") out.add(t);
  }
  return [...out].sort();
}
const unfinished = (s: State, i: Doc) =>
  unrecorded(i) || stale(s, i).length > 0;
// A draft version that cannot be finalized, only made again: made with --force,
// or the version before it was amended, or an amendment undone, since.
export function provisional(s: State, d: Doc): boolean {
  if (!d.snapshot || d.finalized) return false;
  if (d.snapshot.provisional && on("forced")) return true;
  return (
    d.supersedes.some((t) => d.seen[t] !== look(s, t)) && on("amended-since")
  );
}

// Whether what replaced it since is in force in the end.
const leadsToLive = (s: State, d: Doc, seen: string[] = []): boolean => {
  const next = Object.values(s.docs).filter((n) => replaces(n).includes(d.id));
  if (next.length === 0) return phase(s, d) !== "retired";
  return next.some(
    (n) => !seen.includes(n.id) && leadsToLive(s, n, [...seen, d.id]),
  );
};
// Documents in force, or that lead to one, that replaced one that is revoked. Two branches merged
// leave this, and what the revoked one had replaced is in force as well.
export const contradicts = (s: State): string[] =>
  Object.values(s.docs)
    .filter((d) => {
      return (
        (!cancelled(d) || leadsToLive(s, d)) &&
        replaces(d).some((o) => s.docs[o]!.finalized?.revoked)
      );
    })
    .map((d) => d.id);
// Amendments to the version before `v` that `v` was made without: its own
// record of how that one looked does not name them. Two branches merged leave
// this when one agrees a version and the other amends the one before it. What
// was agreed would drop out, so validate reports it.
export function missed(s: State, v: Doc): string[] {
  const old = v.finalized?.supersedes[0];
  if (!old || !v.snapshot || v.finalized?.revoked) return [];
  const seen = v.seen[old] ?? "";
  const named = seen.split(/[(,)]/).map((x) => x.split("@")[0]);
  return amendedBy(s, old)
    .map((m) => m.id)
    .filter((id) => !named.includes(id));
}

export function blank(id: string, kind: Kind, clock: number): Doc {
  return {
    id,
    kind,
    deprecated: false,
    copyOf: null,
    statusDraft: false,
    body: clock,
    recorded: clock,
    old: false,
    generated: clock,
    deps: [],
    seen: {},
    changes: [],
    supersedes: [],
    amends: null,
    finalized: null,
    snapshot: null,
    decisions: [],
    work: null,
  };
}
export const readNow = (s: State, d: Doc) => {
  // A version keeps how the one before it looked when it was made.
  const old = d.snapshot ? d.supersedes[0] : undefined;
  const before = old && d.seen[old];
  d.seen = Object.fromEntries(
    reviewed(s, d)
      // How one looks that cannot be told is left as it was.
      .map(
        (t) =>
          [
            t,
            untold(s, target(s, d, t), [d.id]) ? d.seen[t] : lookFrom(s, d, t),
          ] as const,
      )
      .filter(
        (e): e is [string, string] =>
          (e[1] ?? untouched(e[0])) !== untouched(e[0]),
      ),
  );
  if (old && before !== undefined) d.seen[old] = before;
};

export function create(s: State, d: Doc): Result {
  if (d.deps.some((t) => s.docs[t]!.kind === "version"))
    return no("version-as-dependency");
  const why = misfit(s, d);
  if (why) return no(why);
  // Written by hand: nothing is recorded, not even what it was written against.
  if (d.generated !== null) readNow(s, d);
  return ok([[d.id, d]]);
}
export function edit(s: State, id: string, body: number): Result {
  // by hand
  const d = structuredClone(s.docs[id]!);
  d.body = body;
  return ok([[id, d]]);
}
// A merge brings in the document as an earlier version recorded it.
export function mergeOld(s: State, id: string): Result {
  const d = structuredClone(s.docs[id]!);
  if (d.generated === null) return no("no-record");
  d.old = true;
  return ok([[id, d]]);
}
// migrate, of the whole bundle: only what is as recorded.
export function migrate(s: State): Result {
  const olds = Object.values(s.docs).filter((d) => d.old);
  if (olds.some((d) => d.body !== d.recorded)) return no("unrecorded");
  return ok(olds.map((d) => [d.id, { ...structuredClone(d), old: false }]));
}
export function review(s: State, id: string, meaning: boolean): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (p === "retired") return no("retired");
  if (d.kind === "version" && p === "draft") return no("edit-the-source");
  // Not even a typo: what is fixed can be looked at again, not changed.
  if (p === "fixed" && (meaning || unrecorded(d)) && on("fixed-content"))
    return no("fixed-document");
  d.recorded = d.body;
  // The first record gives it its version.
  if (meaning || d.generated === null) d.generated = s.clock;
  readNow(s, d);
  return ok([[id, d]]);
}
export function link(s: State, id: string, to: string, remove = false): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (!remove && (p === "retired" || p === "fixed")) return no(p);
  if (s.docs[to]!.kind === "version") return no("version-as-dependency");
  if (d.kind === "version") return no("edit-the-source");
  if (remove) {
    d.deps = d.deps.filter((t) => t !== to);
    // Still what it amends, it was reviewed as that too.
    if (!reviewed(s, d).includes(to)) delete d.seen[to];
    return ok([[id, d]]);
  }
  if (!d.deps.includes(to)) d.deps.push(to); // not seen yet: to review
  return uncircled(s, ok([[id, d]]), id);
}
export function setStatus(
  s: State,
  id: string,
  to: "deprecated" | "draft" | null,
): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (p === "retired") {
    if (to === "deprecated") {
      // An amendment that ended with its target can be retired by a person too.
      if (cancelled(d) || !amends(d)) return no("already");
      d.deprecated = true;
      return ok([[id, d]]);
    }
    // What needs a finalize is a draft without it: no status says so.
    if (d.finalized || (to === "draft" && needsFinalize(d)))
      return no("cannot-reopen");
    d.deprecated = false;
    d.statusDraft = to === "draft";
    return uncircled(s, ok([[id, d]]), id);
  }
  if (to === "deprecated") {
    d.deprecated = true;
    d.statusDraft = false;
    return ok([[id, d]]);
  }
  if (p === "fixed" || needsFinalize(d)) return no("finalize-needed");
  // Approved, it is changed as it is: it does not go back to a draft.
  if (p === "updating") return no(to === "draft" ? "edit-instead" : "already");
  if (to === "draft") return no("already");
  d.statusDraft = false;
  return ok([[id, d]]);
}
export function decide(
  s: State,
  id: string,
  r: "approved" | "rejected",
): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  if (d.kind !== "cr" || phase(s, d) === "retired") return no("not-a-request");
  d.decisions.push(r);
  return ok([[id, d]]);
}
export function work(s: State, id: string, to: Doc["work"]): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  if (d.kind !== "cr" || phase(s, d) === "retired") return no("not-a-request");
  d.work = to;
  return ok([[id, d]]);
}
export function snapshot(s: State, id: string, force: boolean): Result {
  const live = items(s).filter(
    (i) => phase(s, i) === "updating" || (force && phase(s, i) === "draft"),
  );
  if (
    !force &&
    on("draft-item") &&
    items(s).some((i) => phase(s, i) === "draft")
  )
    return no("draft-item");
  if (live.length === 0) return no("nothing");
  const all = items(s).filter((i) => phase(s, i) !== "draft");
  if (
    !force &&
    all.some((i) => (phase(s, i) === "updating" ? unfinished(s, i) : false)) &&
    on("unfinished")
  )
    return no("unfinished-source");
  const old = s.docs[id];
  if (
    old &&
    (!old.snapshot ||
      phase(s, old) !== "draft" ||
      (force && !old.snapshot.provisional))
  )
    return no("exists");
  const d = blank(id, "version", s.clock);
  const members = Object.fromEntries(live.map((i) => [i.id, i.body]));
  d.snapshot = { at: s.clock, provisional: force, members };
  if (!force) {
    const last = current(s)?.id;
    d.supersedes = last ? [last] : [];
    d.deps = requestsOf(s, members);
    readNow(s, d);
    if (last) d.seen[last] = look(s, last);
  }
  return ok([[id, d]]);
}
export function finalize(
  s: State,
  id: string,
  result: "accepted" | "rejected",
  chosen: string[] = [],
): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  if (phase(s, d) !== "draft" || !needsFinalize(d)) return no("not-a-draft");
  const why = misfit(s, d);
  if (why) return no(why);
  const members: Record<string, number | null> = {};
  if (d.kind === "version") {
    if (result === "rejected") return no("use-deprecated");
    if ((current(s)?.id ?? "") !== d.supersedes.join())
      return no("not-the-latest");
    if (provisional(s, d)) return no("provisional");
    if (d.deps.some((c) => !approved(s, c)) && on("approved"))
      return no("not-approved");
  } else if (unrecorded(d)) return no("unrecorded");
  // Its content cannot change after, so what a review would change in it is
  // settled first (ADR-151). Whether a version needs it too is not decided.
  else if (on("reviewed-first")) {
    if (unknown(s, d).length > 0) return no("older-hash");
    if (stale(s, d).length > 0) return no("not-reviewed");
  }
  const amended = result === "accepted" && d.amends ? s.docs[d.amends]! : null;
  if (
    chosen.length > 0 &&
    amended?.kind !== "version" &&
    on("member-of-version")
  )
    return no("member-of-version");
  if (
    result === "accepted" &&
    !d.supersedes.every((t) => inForce(s, s.docs[t]!))
  )
    return no("superseded-target");
  if (amended) {
    const t = amended;
    if (!inForce(s, t)) return no("amended-target");
    const before = agreed(s);
    for (const i of t.kind === "version" ? chosen : []) {
      const x = s.docs[i]!;
      if (phase(s, x) === "draft" && on("member-draft"))
        return no("draft-member");
      if (phase(s, x) === "updating" && unfinished(s, x))
        return no("unfinished-source");
      const now = phase(s, x) === "retired" ? null : x.body;
      if (
        on("member-approved") &&
        x.deps.some((c) => s.docs[c]!.kind === "cr" && !approved(s, c)) &&
        (before[i]?.body ?? null) !== now
      )
        return no("not-approved");
      members[i] = now;
    }
  }
  const [supersedes, amends] =
    result === "accepted" ? [d.supersedes, d.amends] : [[], null];
  d.finalized = {
    at: s.clock,
    result,
    revoked: false,
    supersedes,
    amends,
    members,
  };
  // What it replaces may be what it amends, or lead to it: it would end itself.
  const after = settle(s, d);
  return phase(apply(s, after), d) === "fixed" || !on("ends-itself")
    ? after
    : no("ends-itself");
}
export function revoke(s: State, id: string): Result {
  const refused = older(s, id);
  if (refused) return refused;
  const d = clone(s, s.docs[id]!);
  // Also what a person retired by mistake, unless another version followed.
  if (!d.finalized || d.finalized.revoked) return no("not-finalized");
  if (phase(s, d) === "retired" && (!cancelled(d) || replacedBy(s, id)))
    return no("later-first");
  if (cancelled(d) && d.kind === "version" && current(s))
    return no("later-first");
  if (amendedBy(s, id).some((a) => phase(s, a) === "fixed"))
    return no("later-first");
  d.finalized.revoked = true;
  return settle(s, d);
}
export function apply(s: State, r: Result, upTo = Infinity): State {
  if (!r.ok) return s;
  const n = structuredClone(s);
  r.writes.slice(0, upTo).forEach(([id, d]) => {
    n.docs[id] = structuredClone(d);
  });
  n.clock++;
  return n;
}
