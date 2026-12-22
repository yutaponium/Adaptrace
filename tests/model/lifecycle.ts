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
  generated: number; // clock of the last change of meaning
  deps: string[]; // depends_on, derived_from, satisfies: never rewritten
  seen: Record<string, string>; // dependency_versions: how each target looked
  changes: string[];
  supersedes: string | null;
  amends: string | null;
  finalized: null | {
    at: number;
    result: "accepted" | "rejected";
    revoked: boolean;
    supersedes: string | null; // what it put in effect, kept from later edits
    amends: string | null;
    requests: string[]; // the change requests whose approval was judged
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
// What a document replaces and amends now. It is written in that document
// alone, so that one write settles it: the documents it supersedes, amends or
// is depended on through are worked out, not rewritten. A kind that is not
// finalized replaces as soon as it is no draft.
const replaces = (d: Doc): string | null =>
  d.finalized
    ? d.finalized.revoked
      ? null
      : d.finalized.supersedes
    : needsFinalize(d) || (d.statusDraft && on("draft-replaces"))
      ? null
      : d.supersedes;
export const replacedBy = (s: State, id: string): Doc | null =>
  Object.values(s.docs).find((x) => replaces(x) === id) ?? null;
// Retired by a person: a status beside superseded_by is only a copy.
const cancelled = (d: Doc) =>
  d.deprecated && (d.copyOf === null || !on("status-copy"));
// An amendment has no effect once it is retired; what superseded a document
// keeps its place.
const amends = (d: Doc): string | null =>
  d.finalized && !d.finalized.revoked && !cancelled(d)
    ? d.finalized.amends
    : null;
export const amendedBy = (s: State, id: string): Doc[] =>
  Object.values(s.docs).filter((x) => amends(x) === id && !replacedBy(s, x.id));

export function phase(s: State, d: Doc): Phase {
  if (cancelled(d) || d.finalized?.revoked || replacedBy(s, d.id))
    return "retired";
  if (d.finalized) return "fixed";
  if (needsFinalize(d) || d.statusDraft) return "draft";
  return "updating";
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
    // Two branches merged can make documents replace each other: stop there.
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
  const replaced = (x: Doc) => {
    const by = replacedBy(s, x.id);
    return by !== null && !trail.includes(by.id);
  };
  const retired = cancelled(d) || d.finalized?.revoked || replaced(d);
  const standing = !on("standing")
    ? "live"
    : retired
      ? "retired"
      : rejected(d)
        ? "rejected"
        : "live";
  const amended = Object.values(s.docs)
    .filter((a) => amends(a) === id && !trail.includes(a.id))
    .filter((a) => on("amend-look") && !replaced(a))
    .map((a) => look(s, a.id, [...trail, id]))
    .sort();
  return `${id}@${d.generated}/${standing}/(${amended.join(",")})`;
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
export const stale = (s: State, d: Doc) =>
  reviewed(s, d).filter((t) => d.seen[t] !== lookFrom(s, d, t));
export const unrecorded = (d: Doc) => d.body !== d.recorded;
const decided = (d: Doc) =>
  d.decisions.at(-1) === "approved" ||
  (!on("decision-only") && d.work === "implemented");

// A document to write. Its copy is put right with every write.
function clone(s: State, d: Doc): Doc {
  const n = structuredClone(d);
  const by = replacedBy(s, d.id)?.id ?? null;
  if (by !== n.copyOf) {
    n.deprecated = by !== null;
    n.copyOf = by;
  }
  return n;
}
// The document that settles it first, then the copy in the one it supersedes.
function settle(
  s: State,
  d: Doc,
  other = d.finalized?.supersedes ?? d.supersedes,
): Result {
  const after = { ...s, docs: { ...s.docs, [d.id]: d } };
  const old = other ? s.docs[other] : undefined;
  const copies: Write[] = old ? [[old.id, clone(after, old)]] : [];
  const writes: Write[] = [[d.id, d], ...copies];
  return uncircled(s, ok(on("settle-first") ? writes : writes.reverse()));
}
const ok = (writes: Write[]): Result => ({ ok: true, writes });
const no = (why: string): Result => ({ ok: false, why });
// Whether a change request, or what replaced it, is approved.
export const approved = (s: State, id: string) =>
  decided(s.docs[follow(s, id)]!);
// The live documents whose dependencies lead back to them.
export function circled(s: State): string[] {
  const next = (id: string) => {
    const d = s.docs[id]!;
    return phase(s, d) === "retired"
      ? []
      : reviewed(s, d).map((t) => target(s, d, t));
  };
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
// Every command that changes where a dependency leads ends here. A circle that
// was there, from two branches merged, does not keep it from being taken out.
function uncircled(s: State, r: Result): Result {
  if (!r.ok || !on("cycle")) return r;
  const after = circled(apply(s, r));
  if (after.length === 0) return r;
  const before = circled(s);
  return after.every((id) => before.includes(id)) ? r : no("cycle");
}
// Whether something later rests on `id`. In a ring of replacements, which two
// branches merged can leave, nothing is later.
function later(s: State, id: string): boolean {
  if (amendedBy(s, id).length > 0) return true;
  const passed: string[] = [];
  let at = replacedBy(s, id)?.id;
  while (at && at !== id && !passed.includes(at)) {
    passed.push(at);
    at = replacedBy(s, at)?.id;
  }
  return passed.length > 0 && at !== id;
}
// Why `d` cannot replace what it supersedes, or null.
function unfit(s: State, d: Doc): string | null {
  const old = s.docs[d.supersedes!]!;
  if (old.id === d.id) return "already";
  if ((old.kind === "cr") !== (d.kind === "cr")) return "another-kind";
  return needsFinalize(d)
    ? inForce(s, old)
      ? null
      : "superseded-target"
    : phase(s, old) === "updating"
      ? null
      : "superseded-target";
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
    .filter((m) => m.kind === "memo" && inForce(s, m))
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
  if (!d.snapshot) return false;
  if (d.snapshot.provisional && on("forced")) return true;
  return (
    d.supersedes !== null &&
    d.seen[d.supersedes] !== look(s, d.supersedes) &&
    on("amended-since")
  );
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
    generated: clock,
    deps: [],
    seen: {},
    changes: [],
    supersedes: null,
    amends: null,
    finalized: null,
    snapshot: null,
    decisions: [],
    work: null,
  };
}
const see = (s: State, d: Doc) => {
  d.seen = Object.fromEntries(
    reviewed(s, d).map((t) => [t, lookFrom(s, d, t)]),
  );
};

export function create(s: State, d: Doc): Result {
  if (d.deps.some((t) => s.docs[t]!.kind === "version"))
    return no("version-as-dependency");
  const why = replaces(d) ? unfit(s, d) : null;
  if (why) return no(why);
  see(s, d);
  return settle(s, d);
}
export function edit(s: State, id: string, body: number): Result {
  // by hand
  const d = structuredClone(s.docs[id]!);
  d.body = body;
  return ok([[id, d]]);
}
export function review(s: State, id: string, meaning: boolean): Result {
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (p === "retired") return no("retired");
  if (d.kind === "version" && p === "draft") return no("edit-the-source");
  if (p === "fixed" && meaning && on("fixed-meaning"))
    return no("fixed-document");
  d.recorded = d.body;
  if (meaning) d.generated = s.clock;
  see(s, d);
  return ok([[id, d]]);
}
export function link(s: State, id: string, to: string, remove = false): Result {
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (!remove && (p === "retired" || p === "fixed")) return no(p);
  if (s.docs[to]!.kind === "version") return no("version-as-dependency");
  if (d.kind === "version") return no("edit-the-source");
  if (remove) {
    d.deps = d.deps.filter((t) => t !== to);
    delete d.seen[to];
  } else if (!d.deps.includes(to)) d.deps.push(to); // not seen yet: to review
  return uncircled(s, ok([[id, d]]));
}
export function setStatus(
  s: State,
  id: string,
  to: "deprecated" | "draft" | null,
): Result {
  const d = clone(s, s.docs[id]!);
  const p = phase(s, d);
  if (p === "retired") {
    if (replacedBy(s, id) || d.finalized) return no("cannot-reopen");
    if (to === "deprecated") return no("already");
    d.deprecated = false;
    d.statusDraft = to === "draft";
    return settle(s, d);
  }
  if (to === "deprecated") {
    // Retired, it would no longer be told from a document that replaced.
    if (p === "draft" && !needsFinalize(d) && d.supersedes && on("in-effect"))
      return no("remove-supersedes");
    d.deprecated = true;
    d.statusDraft = false;
    return ok([[id, d]]);
  }
  if (p === "fixed" || needsFinalize(d)) return no("finalize-needed");
  d.statusDraft = to === "draft";
  const why = p === "draft" && replaces(d) ? unfit(s, d) : null;
  return why ? no(why) : settle(s, d);
}
// Replaces a document of a kind that is not finalized.
export function supersede(s: State, from: string, to: string): Result {
  const d = clone(s, s.docs[to]!);
  if (needsFinalize(d) || phase(s, d) !== "updating")
    return no("finalize-needed");
  if (d.supersedes) return no("already");
  d.supersedes = from;
  const why = unfit(s, d);
  return why ? no(why) : settle(s, d);
}
// link --remove supersedes: takes that back.
export function unsupersede(s: State, id: string): Result {
  const d = clone(s, s.docs[id]!);
  if (d.finalized) return no("fixed-document");
  if (later(s, id)) return no("later-first");
  const old = d.supersedes;
  d.supersedes = null;
  return settle(s, d, old);
}
export function decide(
  s: State,
  id: string,
  r: "approved" | "rejected",
): Result {
  const d = clone(s, s.docs[id]!);
  if (d.kind !== "cr" || phase(s, d) === "retired") return no("not-a-request");
  d.decisions.push(r);
  return ok([[id, d]]);
}
export function work(s: State, id: string, to: Doc["work"]): Result {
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
    d.supersedes = current(s)?.id ?? null;
    d.deps = requestsOf(s, members);
    see(s, d);
    if (d.supersedes) d.seen[d.supersedes] = look(s, d.supersedes);
  }
  return ok([[id, d]]);
}
export function finalize(
  s: State,
  id: string,
  result: "accepted" | "rejected",
  chosen: string[] = [],
): Result {
  const d = clone(s, s.docs[id]!);
  if (phase(s, d) !== "draft" || !needsFinalize(d)) return no("not-a-draft");
  const members: Record<string, number | null> = {};
  if (d.kind === "version") {
    if (result === "rejected") return no("use-deprecated");
    if ((current(s)?.id ?? null) !== d.supersedes) return no("not-the-latest");
    if (provisional(s, d)) return no("provisional");
    if (d.deps.some((c) => !approved(s, c)) && on("approved"))
      return no("not-approved");
  } else if (unrecorded(d)) return no("unrecorded");
  if (result === "accepted" && d.supersedes) {
    const t = s.docs[d.supersedes]!;
    const why = unfit(s, d);
    if (why) return no(why);
    if (t.amends && d.amends !== t.amends) return no("amends-lost");
  }
  if (result === "accepted" && d.amends) {
    const t = s.docs[d.amends]!;
    if (!inForce(s, t)) return no("amended-target");
    if (chosen.length > 0 && t.kind !== "version" && on("member-of-version"))
      return no("member-of-version");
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
    result === "accepted" ? [d.supersedes, d.amends] : [null, null];
  d.finalized = {
    at: s.clock,
    result,
    revoked: false,
    supersedes,
    amends,
    requests: d.deps
      .map((t) => follow(s, t))
      .filter((t) => s.docs[t]!.kind === "cr"),
    members,
  };
  return settle(s, d);
}
export function revoke(s: State, id: string): Result {
  const d = clone(s, s.docs[id]!);
  if (!d.finalized || d.finalized.revoked || cancelled(d))
    return no("not-finalized");
  if (later(s, id)) return no("later-first");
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
