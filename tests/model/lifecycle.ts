// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// A small executable model of the v4 lifecycle rules (ADR-134 to ADR-140). It holds only what the
// rules decide on: phases, records, dependencies and versions. No Markdown.
export type Kind = "item" | "work" | "decision" | "memo" | "version" | "cr";
export type Phase = "draft" | "updating" | "fixed" | "retired";
export interface Doc {
  id: string;
  kind: Kind;
  deprecated: boolean;
  statusDraft: boolean; // status: draft, only of kinds not finalized
  body: number;
  recorded: number; // the content, and what was last recorded
  generated: number; // clock of the last change of meaning
  deps: string[]; // depends_on, derived_from, satisfies
  seen: Record<string, string>; // dependency_versions: how each target looked
  changes: string[];
  supersedes: string | null;
  amends: string | null;
  supersededBy: string | null;
  amendedBy: string[];
  relinked: { from: string; to: string }[];
  finalized: null | {
    at: number;
    result: "accepted" | "rejected";
    revoked: boolean;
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
export function phase(d: Doc): Phase {
  if (d.deprecated) return "retired";
  if (d.finalized) return "fixed";
  if (needsFinalize(d) || d.statusDraft) return "draft";
  return "updating";
}
const rejected = (d: Doc) => d.finalized?.result === "rejected";
export const inForce = (d: Doc) => phase(d) === "fixed" && !rejected(d);

// How a document looks to what depends on it. One value stands for every
// change a dependent has to look at, so no request needs to be written.
export function look(s: State, id: string, trail: string[] = []): string {
  const d = s.docs[id]!;
  const standing = on("standing")
    ? d.deprecated
      ? "retired"
      : rejected(d)
        ? "rejected"
        : "live"
    : "live";
  const am = on("amend-look")
    ? d.amendedBy
        .filter((a) => !trail.includes(a))
        .map((a) => `${a}(${look(s, a, [...trail, id])})`)
        .sort()
        .join(",")
    : "";
  return `${d.generated}/${standing}/${am}`;
}
// What a document is reviewed against: its dependencies, and what it amends
// unless that is a version. Its own amendment is not news to it.
export const reviewed = (s: State, d: Doc) => [
  ...new Set([
    ...d.deps,
    ...(d.amends && s.docs[d.amends]!.kind !== "version" ? [d.amends] : []),
  ]),
];
const lookFrom = (s: State, d: Doc, t: string) =>
  look(s, t, on("own-amendment") ? [d.id] : []);
export const stale = (s: State, d: Doc) =>
  reviewed(s, d).filter((t) => d.seen[t] !== lookFrom(s, d, t));
export const unrecorded = (d: Doc) => d.body !== d.recorded;
export const approved = (d: Doc) =>
  d.decisions.at(-1) === "approved" ||
  (!on("decision-only") && d.work === "implemented");

const clone = <T>(x: T): T => structuredClone(x);
const ok = (writes: Write[]): Result => ({ ok: true, writes });
const no = (why: string): Result => ({ ok: false, why });
export const versions = (s: State) =>
  Object.values(s.docs).filter((d) => d.kind === "version");
export const current = (s: State) => versions(s).filter(inForce).at(-1) ?? null;
export const items = (s: State) =>
  Object.values(s.docs).filter((d) => d.kind === "item");

// The content last agreed, item by item: the version in force, then what
// amended it, in order. null: removed by an amendment.
// `finishing`: a finalize stopped half way, seen as before it began.
export function agreed(
  s: State,
  finishing = "",
): Record<string, { body: number | null; at: number }> {
  const v = current(s);
  const out: Record<string, { body: number | null; at: number }> = {};
  if (!v) return out;
  for (const [i, b] of Object.entries(v.snapshot!.members))
    out[i] = { body: b, at: v.snapshot!.at };
  const ms = Object.values(s.docs)
    .filter(
      (m) =>
        m.kind === "memo" &&
        m.amends === v.id &&
        !rejected(m) &&
        m.finalized &&
        (inForce(m) || m.supersededBy === finishing),
    )
    .sort((a, b) => a.finalized!.at - b.finalized!.at);
  for (const m of ms)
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
  const before = d.supersedes ? s.docs[d.supersedes]! : null;
  return (
    before !== null &&
    before.supersededBy !== d.id &&
    d.seen[before.id] !== look(s, before.id) &&
    on("amended-since")
  );
}
// A finalize or a revoke of `d` stopped half way: the marks on what it
// supersedes or amends do not say what `d` says.
export function halfDone(s: State, d: Doc): boolean {
  const marks = [
    d.supersedes && s.docs[d.supersedes]!.supersededBy === d.id,
    d.amends && s.docs[d.amends]!.amendedBy.includes(d.id),
  ].filter((m) => typeof m === "boolean");
  if (phase(d) === "draft") return marks.includes(true);
  return phase(d) === "fixed" && !rejected(d) && marks.includes(false);
}

export function blank(id: string, kind: Kind, clock: number): Doc {
  return {
    id,
    kind,
    deprecated: false,
    statusDraft: false,
    body: clock,
    recorded: clock,
    generated: clock,
    deps: [],
    seen: {},
    changes: [],
    supersedes: null,
    amends: null,
    supersededBy: null,
    amendedBy: [],
    relinked: [],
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
  see(s, d);
  return ok([[d.id, d]]);
}
export function edit(s: State, id: string, body: number): Result {
  // by hand
  const d = clone(s.docs[id]!);
  d.body = body;
  return ok([[id, d]]);
}
export function review(s: State, id: string, meaning: boolean): Result {
  const d = clone(s.docs[id]!);
  const p = phase(d);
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
  const d = clone(s.docs[id]!);
  const p = phase(d);
  if (!remove && (p === "retired" || p === "fixed")) return no(p);
  if (s.docs[to]!.kind === "version") return no("version-as-dependency");
  if (d.kind === "version") return no("edit-the-source");
  if (remove) {
    d.deps = d.deps.filter((t) => t !== to);
    delete d.seen[to];
  } else if (!d.deps.includes(to)) d.deps.push(to); // not seen yet: to review
  return ok([[id, d]]);
}
export function setStatus(
  s: State,
  id: string,
  to: "deprecated" | "draft" | null,
): Result {
  const d = clone(s.docs[id]!);
  const p = phase(d);
  if (p === "retired") {
    if (d.supersededBy || d.finalized) return no("cannot-reopen");
    d.deprecated = false;
    d.statusDraft = to === "draft";
    return to === "deprecated" ? no("already") : ok([[id, d]]);
  }
  if (halfDone(s, d) && on("finish-first")) return no("finish-first");
  if (to === "deprecated") {
    d.deprecated = true;
    return ok([[id, d]]);
  }
  if (p === "fixed" || needsFinalize(d)) return no("finalize-needed");
  d.statusDraft = to === "draft";
  return ok([[id, d]]);
}
export function decide(
  s: State,
  id: string,
  r: "approved" | "rejected",
): Result {
  const d = clone(s.docs[id]!);
  if (d.kind !== "cr" || phase(d) === "retired") return no("not-a-request");
  d.decisions.push(r);
  return ok([[id, d]]);
}
export function work(s: State, id: string, to: Doc["work"]): Result {
  const d = clone(s.docs[id]!);
  if (d.kind !== "cr" || phase(d) === "retired") return no("not-a-request");
  d.work = to;
  return ok([[id, d]]);
}
export function snapshot(s: State, id: string, force: boolean): Result {
  const live = items(s).filter(
    (i) => phase(i) === "updating" || (force && phase(i) === "draft"),
  );
  if (!force && on("draft-item") && items(s).some((i) => phase(i) === "draft"))
    return no("draft-item");
  if (live.length === 0) return no("nothing");
  const all = items(s).filter((i) => phase(i) !== "draft");
  if (
    !force &&
    all.some((i) => (phase(i) === "updating" ? unfinished(s, i) : false)) &&
    on("unfinished")
  )
    return no("unfinished-source");
  const old = s.docs[id];
  if (
    old &&
    (!old.snapshot ||
      phase(old) !== "draft" ||
      (force && !old.snapshot.provisional))
  )
    return no("exists");
  if (old && halfDone(s, old) && on("finish-first")) return no("finish-first");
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
// Relinks what depends on `from`; the new target is not in seen, so each is to review.
function relink(s: State, from: string, to: string, writes: Write[]) {
  for (const x of Object.values(s.docs))
    if (x.deps.includes(from) && x.id !== to && phase(x) !== "retired") {
      const n = clone(x);
      n.deps = [...new Set(n.deps.map((t) => (t === from ? to : t)))];
      delete n.seen[from];
      delete n.seen[to];
      n.relinked.push({ from, to });
      writes.push([n.id, n]);
    }
}
export function finalize(
  s: State,
  id: string,
  result: "accepted" | "rejected",
  chosen: string[] = [],
): Result {
  const d0 = s.docs[id]!;
  if (phase(d0) !== "draft" || !needsFinalize(d0)) return no("not-a-draft");
  const d = clone(d0);
  const writes: Write[] = [];
  const members: Record<string, number | null> = {};
  if (d.kind === "version") {
    if (result === "rejected") return no("use-deprecated");
    // A version this draft already superseded is still the one before it.
    const prev =
      versions(s).find((v) => v.supersededBy === id && on("rerun")) ??
      current(s);
    if ((prev?.id ?? null) !== d.supersedes) return no("not-the-latest");
    if (provisional(s, d)) return no("provisional");
    if (d.deps.some((c) => !approved(s.docs[c]!)) && on("approved"))
      return no("not-approved");
  }
  if (d.kind !== "version" && unrecorded(d)) return no("unrecorded");
  if (result === "rejected" && halfDone(s, d) && on("finish-first"))
    return no("finish-first");
  if (result === "accepted" && d.supersedes) {
    const t = s.docs[d.supersedes]!;
    const mine = t.supersededBy === id && on("rerun");
    if (
      !mine &&
      !(on("supersede-in-force") ? inForce(t) : phase(t) === "fixed")
    )
      return no("superseded-target");
    if (t.amends && d.amends !== t.amends && on("keep-amends"))
      return no("amends-lost");
    // The marks come first: they tell that a finalize was begun.
    const n = clone(t);
    n.deprecated = true;
    n.supersededBy = id;
    writes.push([n.id, n]);
    if (t.amends) {
      // the mark passes to the one that replaces it
      const a = clone(s.docs[t.amends]!);
      a.amendedBy = a.amendedBy.filter((x) => x !== t.id);
      if (!a.amendedBy.includes(id)) a.amendedBy.push(id);
      writes.push([a.id, a]);
    }
    relink(s, t.id, id, writes);
  }
  if (result === "accepted" && d.amends) {
    const t = s.docs[d.amends]!;
    if (!inForce(t)) return no("amended-target");
    if (chosen.length > 0 && t.kind !== "version" && on("member-of-version"))
      return no("member-of-version");
    if (t.kind === "version") {
      const before = agreed(s, id);
      for (const i of chosen) {
        const x = s.docs[i]!;
        if (phase(x) === "draft" && on("member-draft"))
          return no("draft-member");
        if (phase(x) === "updating" && unfinished(s, x))
          return no("unfinished-source");
        const now = phase(x) === "retired" ? null : x.body;
        if (
          on("member-approved") &&
          x.deps.some(
            (c) => s.docs[c]!.kind === "cr" && !approved(s.docs[c]!),
          ) &&
          (before[i]?.body ?? null) !== now
        )
          return no("not-approved");
        members[i] = now;
      }
    }
    if (!writes.some(([w]) => w === t.id) && !t.amendedBy.includes(id)) {
      const n = clone(t);
      n.amendedBy.push(id);
      writes.push([n.id, n]);
    }
  }
  d.finalized = { at: s.clock, result, revoked: false, members };
  if (on("last")) writes.push([id, d]);
  else writes.unshift([id, d]);
  return ok(writes);
}
export function revoke(s: State, id: string): Result {
  const d = clone(s.docs[id]!);
  if (phase(d) !== "fixed") return no("not-finalized");
  // An amendment that was retired is no later change: it cannot be revoked.
  const later = d.amendedBy.some(
    (a) => phase(s.docs[a]!) !== "retired" || !on("retired-amendment"),
  );
  if (d.supersededBy || later) return no("later-first");
  const writes: Write[] = [];
  const back = d.supersedes ? s.docs[d.supersedes]! : null;
  const undone = back && back.supersededBy === id;
  if (d.amends && !rejected(d)) {
    const n = clone(s.docs[d.amends]!);
    n.amendedBy = n.amendedBy.filter((x) => x !== id);
    if (undone && back.amends === d.amends && !n.amendedBy.includes(back.id))
      n.amendedBy.push(back.id);
    writes.push([n.id, n]);
  }
  if (undone) {
    const n = clone(back);
    n.deprecated = false;
    n.supersededBy = null;
    writes.push([n.id, n]);
  }
  for (const x of Object.values(s.docs))
    if (
      back &&
      x.deps.includes(id) &&
      x.relinked.findLast((r) => r.to === id)?.from === back.id
    ) {
      const n = clone(x);
      n.deps = [...new Set(n.deps.map((t) => (t === id ? back.id : t)))];
      delete n.seen[id];
      delete n.seen[back.id];
      n.relinked.push({ from: id, to: back.id });
      writes.push([n.id, n]);
    }
  d.deprecated = true;
  d.finalized!.revoked = true;
  writes.push([id, d]);
  return ok(writes);
}
export function apply(s: State, r: Result, upTo = Infinity): State {
  if (!r.ok) return s;
  const n = clone(s);
  r.writes.slice(0, upTo).forEach(([id, d]) => {
    n.docs[id] = clone(d);
  });
  n.clock++;
  return n;
}
