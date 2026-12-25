// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// Walks through the commands of the lifecycle model in a random order, and
// checks after each step what has to hold whatever the order (ADR-140).
//   bun tests/model/walk.ts <walks> <steps> <first seed>
import type { Doc, Result, State } from "./lifecycle";
import * as M from "./lifecycle";

// What the commands cannot know, kept apart from the model: who has to look
// again, and why each item was changed.
interface Truth {
  meant: Record<string, number>; // changes of meaning of each document
  read: Record<string, Record<string, string>>; // what each last reviewed
  causes: Record<string, { body: number | null; cause: string | null }[]>; // the history of each item
  fixed: Record<string, number>; // the content of each finalized document
  clean: Set<string>; // versions made when no item was being changed
  made: Record<string, { gone: string[]; at: Record<string, number> }>; // items retired, and the length of each history, when a version was made
  next: Record<string, string>; // what each document was replaced by
  yes: Set<string>; // approved change requests
  left: Set<string>; // retired by a person or revoked
}
let seed = 1;
// mulberry32: below 1, and every walk has numbers of its own.
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 0x100000000;
};
const pick = <T>(a: T[]): T | undefined => a[Math.floor(rnd() * a.length)];
class Bad extends Error {}
// Whether a document has ended, but for what `me` replaced.
const gone = (s: State, t: Truth, id: string, me: string): boolean => {
  const d = s.docs[id]!;
  if (t.next[id] && t.next[id] !== me) return true;
  if (t.left.has(id)) return true;
  const up = d.finalized?.result === "accepted" ? d.amends : null;
  return up !== null && gone(s, t, up, me);
};
// What a dependent would find on reading `id` now, or what replaced it. Worked
// out from the commands that were accepted and a count of changes of meaning.
function reads(s: State, t: Truth, id: string, me: string): string {
  let at = id;
  const follows = me === "" || s.docs[me]!.deps.includes(id);
  while (follows && t.next[at] && t.next[at] !== me) at = t.next[at]!;
  const d = s.docs[at]!;
  const by = Object.values(s.docs).filter(
    (x) =>
      x.amends === at &&
      x.id !== me &&
      x.finalized?.result === "accepted" &&
      !t.left.has(x.id),
  );
  return JSON.stringify([
    at,
    d.generated === null ? null : (t.meant[at] ?? 0),
    gone(s, t, at, me),
    d.finalized?.result === "rejected",
    by.map((x) => [x.id, reads(s, t, x.id, me)]).sort(),
  ]);
}
const leads = (t: Truth, id: string): string =>
  t.next[id] ? leads(t, t.next[id]) : id;
const readAll = (s: State, t: Truth, id: string) => {
  t.read[id] = Object.fromEntries(
    M.reviewed(s, s.docs[id]!).map((x) => [x, reads(s, t, x, id)]),
  );
};
export const count = {
  needless: 0,
  told: 0,
  versions: 0,
  focus: 0,
  refused: new Map<string, number>(),
};
// What holds after every step.
function invariants(s: State, t: Truth) {
  for (const [id, body] of Object.entries(t.fixed))
    if (s.docs[id]!.recorded !== body)
      throw new Bad(`fixed content changed: ${id}`);
  for (const d of Object.values(s.docs)) {
    if (M.phase(s, d) === "retired" || d.kind === "version") continue;
    if (d.generated === null) continue; // not compared until it is recorded
    const st = M.stale(s, d);
    for (const w of M.reviewed(s, d)) {
      const now = reads(s, t, w, d.id);
      // One without a version, not read yet: there is nothing to look at until
      // something happens to it (ADR-142).
      const plain = JSON.stringify([w, null, false, false, []]);
      const read = t.read[d.id]?.[w];
      const differs = (read ?? (now === plain ? plain : undefined)) !== now;
      if (differs && !st.includes(w))
        throw new Bad(`${d.id} is not told about ${w}`);
      if (now === plain && !differs && st.includes(w))
        throw new Bad(`${d.id} is told about ${w}, never recorded`);
      if (differs) count.told++;
      else if (st.includes(w)) count.needless++;
    }
  }
  if (M.circled(s).length > 0) throw new Bad("a circle of dependencies");
  const inf = M.versions(s).filter((v) => M.inForce(s, v));
  if (inf.length > 1) throw new Bad("two versions in force");
  for (const d of Object.values(s.docs))
    if (t.next[d.id] && d.amends)
      throw new Bad(`${d.id} was not amended again`);
  if (M.contradicts(s).length > 0) throw new Bad("replaced what was revoked");
  // Only a merge can leave out an amendment.
  for (const v of M.versions(s))
    if (M.missed(s, v).length > 0)
      throw new Bad(`${v.id} leaves out ${M.missed(s, v)}`);
  for (const d of Object.values(s.docs)) {
    const by = M.replacedBy(s, d.id)?.id;
    if (by !== t.next[d.id]) throw new Bad(`${d.id} is not replaced as told`);
    if (by && M.phase(s, s.docs[by]!) === "draft")
      throw new Bad(`${d.id} is replaced by a draft`);
    if (by && M.phase(s, d) !== "retired")
      throw new Bad(`superseded but not retired: ${d.id}`);
  }
}
// Everything the commands judge from: the copies are no part of it.
function judged(s: State): string {
  const docs = Object.values(s.docs).sort((x, y) => (x.id < y.id ? -1 : 1));
  return JSON.stringify([
    docs.map((d) => [d.id, M.phase(s, d), M.look(s, d.id), M.stale(s, d)]),
    docs.map((d) => M.provisional(s, d)),
    M.current(s)?.id,
    M.agreed(s),
  ]);
}
// Stopped after any write, a command has either done all it does or nothing.
function crash(s: State, r: Result, name: string) {
  if (!r.ok) return;
  const full = judged(M.apply(s, r));
  for (let k = 1; k < r.writes.length; k++)
    if (judged(M.apply(s, r, k)) !== full)
      throw new Bad(`${name} is half done after ${k} writes`);
}
// Only approved changes are agreed, and the version lists each request.
function agreedCheck(
  s: State,
  t: Truth,
  members: Record<string, number | null>,
  listed: string[] | null,
  was: ReturnType<typeof M.agreed>,
  upTo: Record<string, number>,
) {
  for (const [i, b] of Object.entries(members)) {
    const before = was[i]?.body ?? null;
    if (before === b) continue;
    const h = t.causes[i]!.slice(0, upTo[i]);
    const to = h.findLastIndex((x) => x.body === b);
    const from = h.slice(0, to + 1).findLastIndex((x) => x.body === before);
    for (const c of h.slice(from + 1, to + 1))
      if (c.cause) {
        if (!s.docs[i]!.deps.includes(c.cause)) continue; // taken out by a person
        const cause = leads(t, c.cause);
        if (!t.yes.has(cause))
          throw new Bad(`${i} agreed with ${c.cause}, not approved`);
        if (listed && !listed.some((x) => leads(t, x) === cause))
          throw new Bad(`${c.cause} behind ${i} is missing from the version`);
      }
  }
}
// One walk: null, or the commands run and the violation they led to. `each`
// gets the state after every command, also one stopped before the copies.
export function walk(
  n: number,
  steps: number,
  each: (s: State) => void = () => {},
): string[] | null {
  seed = Math.imul(n, 0x9e3779b1);
  const log: string[] = [];
  let s: State = { docs: {}, clock: 1 };
  const t: Truth = {
    meant: {},
    read: {},
    causes: {},
    fixed: {},
    clean: new Set(),
    made: {},
    yes: new Set(),
    left: new Set(),
    next: {},
  };
  let k = 0;
  const add = (d: Doc) => {
    const r = M.create(s, d);
    if (r.ok) {
      s = M.apply(s, r);
      each(s);
      readAll(s, t, d.id);
    }
    return r.ok;
  };
  const review = (id: string, m: boolean, pre = "") => {
    if (
      !go(
        `${pre}review ${id}${m ? " --meaning-changed" : ""}`,
        M.review(s, id, m),
      )
    )
      return false;
    if (m) t.meant[id] = (t.meant[id] ?? 0) + 1;
    readAll(s, t, id);
    return true;
  };
  const go = (name: string, r: Result) => {
    log.push(`${name}${r.ok ? "" : `  -> refused: ${r.why}`}`);
    if (!r.ok) count.refused.set(r.why, (count.refused.get(r.why) ?? 0) + 1);
    // Now and then a command stops before it writes the copies, and the walk
    // goes on from there.
    const stopped = r.ok && r.writes.length > 1 && rnd() < 0.3;
    if (stopped) log.push("  (stopped before the copies)");
    if (r.ok) {
      s = M.apply(s, r, stopped ? 1 : Infinity);
      each(s);
    }
    return r.ok;
  };
  for (const i of ["i1", "i2"]) {
    const d = M.blank(i, "item", s.clock);
    add(d);
    t.causes[i] = [{ body: d.body, cause: null }];
  }
  {
    const d = M.blank("x0", "work", s.clock);
    d.deps = ["i1"];
    add(d);
  }
  // Takes out of `id` what leads to `to`.
  const unlink = (id: string, to: string) => {
    for (const x of s.docs[id]!.deps)
      if (leads(t, x) === to)
        go(`settle: unlink ${id} ${x}`, M.link(s, id, x, true));
  };
  const lengths = () =>
    Object.fromEntries(Object.entries(t.causes).map(([i, h]) => [i, h.length]));
  const made = (id: string, settled: boolean) => {
    t.clean[settled ? "add" : "delete"](id);
    const gone = M.items(s).filter((i) => M.phase(s, i) === "retired");
    t.made[id] = { gone: gone.map((i) => i.id), at: lengths() };
  };
  const by = (f: (d: Doc) => boolean) => pick(Object.values(s.docs).filter(f));
  // review what is to review
  const reviewNext = () => {
    const d = by(
      (d) =>
        M.phase(s, d) !== "retired" &&
        (M.unrecorded(d) || M.stale(s, d).length > 0),
    );
    if (!d) return;
    const m = M.unrecorded(d);
    review(d.id, m);
  };
  const ops: (() => void)[] = [
    // new change request
    () => {
      const d = M.blank(`cr${++k}`, "cr", s.clock);
      d.changes = ["i1"];
      add(d);
      log.push(`new ${d.id}`);
    },
    // decide a change request
    () => {
      const c = by((d) => d.kind === "cr" && M.phase(s, d) !== "retired");
      if (c) {
        const r = rnd() < 0.7 ? "approved" : "rejected";
        if (go(`decide ${c.id} ${r}`, M.decide(s, c.id, r)))
          t.yes[r === "approved" ? "add" : "delete"](c.id);
      }
    },
    // set the work_state of a change request
    () => {
      const c = by((d) => d.kind === "cr" && M.phase(s, d) !== "retired");
      if (c) {
        const w = pick(["in_progress", "implemented"] as const)!;
        go(`set ${c.id} work_state=${w}`, M.work(s, c.id, w));
      }
    },
    () => {
      // change an item for a request: link, edit, record, in one or in parts
      const i = by((d) => d.kind === "item" && M.phase(s, d) !== "retired");
      const c =
        rnd() < 0.7
          ? by((d) => d.kind === "cr" && M.phase(s, d) !== "retired")
          : undefined;
      if (!i) return;
      if (c) go(`link ${i.id} derived_from=${c.id}`, M.link(s, i.id, c.id));
      const b = s.clock * 10 + 1;
      go(`edit ${i.id}`, M.edit(s, i.id, b));
      t.causes[i.id]!.push({ body: b, cause: c?.id ?? null });
      if (rnd() < 0.8) review(i.id, true);
    },
    reviewNext,
    // take an item back to what was agreed
    () => {
      const i = by((d) => d.kind === "item" && M.phase(s, d) === "updating");
      const a = i && M.agreed(s)[i.id];
      if (!i || !a || a.body === null || a.body === i.body) return; // back to what was agreed
      go(`edit ${i.id} back`, M.edit(s, i.id, a.body));
      t.causes[i.id]!.push({ body: a.body, cause: null });
      review(i.id, true);
    },
    // new item, as a draft
    () => {
      const d = M.blank(`i${++k + 10}`, "item", s.clock);
      d.statusDraft = true;
      add(d);
      t.causes[d.id] = [{ body: d.body, cause: null }];
      log.push(`new ${d.id} (draft)`);
    },
    // supersede or amend a document, whatever the kinds of the two
    () => {
      const [o, like] = [by(() => true)!, by((x) => x.kind !== "version")!];
      const d = M.blank(`y${++k}`, like.kind, s.clock);
      if (rnd() < 0.5) d.supersedes = [o.id];
      else d.amends = o.id;
      const r = M.create(s, d);
      if (r.ok && !(M.needsFinalize(o) && M.needsFinalize(d)))
        throw new Bad(`${d.kind} replaces or amends ${o.kind}`);
      if (!r.ok) count.refused.set(r.why, (count.refused.get(r.why) ?? 0) + 1);
    },
    // link a document to another
    () => {
      const other = (d: Doc) =>
        ["work", "decision"].includes(d.kind) && M.phase(s, d) !== "retired";
      const [a, b] = [by(other), by(other)];
      if (a && b && a.id !== b.id)
        go(`link ${a.id} depends_on=${b.id}`, M.link(s, a.id, b.id));
    },
    // new document that depends on another
    () => {
      const o = by((x) => x.kind === "work" && M.phase(s, x) !== "retired");
      if (!o) return;
      const d = M.blank(`x${++k}`, "work", s.clock);
      d.deps = [o.id];
      add(d);
      log.push(`new ${d.id} depends_on=${o.id}`);
    },
    // write a document by hand, without a record
    () => {
      const o = by((x) => x.kind === "work" && M.phase(s, x) !== "retired");
      const d = M.blank(`x${++k}`, pick(["work", "decision"] as const)!, 1);
      d.generated = null;
      if (o && rnd() < 0.5) d.deps = [o.id];
      add(d);
      log.push(`write ${d.id} by hand${d.deps.length ? ` on ${o!.id}` : ""}`);
      // Something is already built on it.
      if (rnd() < 0.7) {
        const x = M.blank(`x${++k}`, "work", s.clock);
        x.deps = [d.id];
        add(x);
        log.push(`new ${x.id} depends_on=${d.id}`);
      }
    },
    // retire an item for a request
    () => {
      const i = by((d) => d.kind === "item" && M.phase(s, d) === "updating");
      const c = by((d) => d.kind === "cr" && M.phase(s, d) !== "retired");
      if (!i || !c) return;
      go(`link ${i.id} derived_from=${c.id}`, M.link(s, i.id, c.id));
      if (rnd() < 0.5) review(i.id, false);
      go(`set ${i.id} status=deprecated`, M.setStatus(s, i.id, "deprecated"));
      t.left.add(i.id);
      t.causes[i.id]!.push({ body: null, cause: c.id });
    },
    // set the status of a document that is not finalized
    () => {
      const d = by((d) => !d.finalized);
      if (!d) return;
      const to = pick(["deprecated", "draft", null] as const)!;
      const p = M.phase(s, d);
      if (!go(`set ${d.id} status=${to}`, M.setStatus(s, d.id, to))) return;
      t.left[to === "deprecated" ? "add" : "delete"](d.id);
      if (
        d.kind === "item" &&
        (p === "retired") !== (M.phase(s, s.docs[d.id]!) === "retired")
      )
        t.causes[d.id]!.push({
          body: p === "retired" ? d.body : null,
          cause: null,
        });
    },
    // snapshot
    () => {
      const f = rnd() < 0.15;
      const settled = M.items(s).every(
        (i) =>
          M.phase(s, i) !== "updating" ||
          (i.body === i.recorded &&
            i.deps.every((x) => t.read[i.id]?.[x] === reads(s, t, x, i.id))),
      );
      // Now and then the same draft is made again.
      const old = by((d) => d.kind === "version" && M.phase(s, d) === "draft");
      const id = old && rnd() < 0.3 ? old.id : `v${++k}`;
      if (go(`snapshot ${id}${f ? " --force" : ""}`, M.snapshot(s, id, f)))
        made(id, settled);
    },
    // finalize a version
    () => {
      const v = by((d) => d.kind === "version" && M.phase(s, d) === "draft");
      if (!v) return;
      const was = M.agreed(s);
      const r = M.finalize(s, v.id, "accepted");
      if (r.ok && v.snapshot!.provisional)
        throw new Bad(`${v.id} agreed though provisional`);
      if (r.ok && !t.clean.has(v.id))
        throw new Bad(`${v.id} agreed with an item still being changed`);
      if (r.ok)
        for (const i of Object.keys(was))
          if (
            was[i]!.body !== null &&
            !(i in v.snapshot!.members) &&
            !t.made[v.id]!.gone.includes(i)
          )
            throw new Bad(`${i} dropped out of ${v.id} without being retired`);
      if (r.ok) {
        const gone = Object.fromEntries(
          Object.keys(was)
            .filter((i) => !(i in v.snapshot!.members))
            .map((i) => [i, null]),
        );
        agreedCheck(
          s,
          t,
          { ...v.snapshot!.members, ...gone },
          v.deps,
          was,
          t.made[v.id]!.at,
        );
      }
      crash(s, r, `finalize ${v.id}`);
      if (go(`finalize ${v.id}`, r)) {
        t.fixed[v.id] = s.docs[v.id]!.recorded;
        for (const old of v.supersedes) t.next[old] = v.id;
      }
    },
  ];
  // merge a document recorded with the hash of an earlier format, and migrate
  const mergeOld = () => {
    const d = by((x) => x.generated !== null && x.body === x.recorded);
    if (!d) return;
    const [was, before] = [judged(s), s];
    const others = Object.values(s.docs).filter((x) => x.id !== d.id);
    go(`merge ${d.id} (old hash)`, M.mergeOld(s, d.id));
    // Whatever is recorded now would stand beside a hash that is not read.
    const tried: [string, Result][] = [
      ["review", M.review(s, d.id, true)],
      ["link", M.link(s, d.id, "x0", true)],
      ["set", M.setStatus(s, d.id, "deprecated")],
      ["decide", M.decide(s, d.id, "approved")],
      ["work", M.work(s, d.id, "implemented")],
      ["finalize", M.finalize(s, d.id, "accepted")],
      ["revoke", M.revoke(s, d.id)],
    ];
    for (const [name, r] of tried)
      if (r.ok) throw new Bad(`${name} records ${d.id} beside an old hash`);
    for (const x of others) {
      const [then, now] = [M.stale(before, x), M.stale(s, x)];
      const all = M.reviewed(s, x);
      const direct = all.filter((w) => w === d.id && !t.next[w]);
      const untold = M.unknown(s, x);
      if (x.generated !== null && direct.some((w) => !untold.includes(w)))
        throw new Bad(`${x.id} is told how ${d.id} looks`);
      // What does not lead to it is told as before.
      for (const w of all)
        if (!untold.includes(w) && then.includes(w) !== now.includes(w))
          throw new Bad(`${x.id} is told otherwise about ${w}`);
    }
    if (M.stale(s, s.docs[d.id]!).length > 0)
      throw new Bad(`${d.id} is told though its record is not read`);
    if (!go("migrate", M.migrate(s))) throw new Bad(`${d.id} stays old`);
    if (judged(s) !== was) throw new Bad("the migration changes what is told");
  };
  // Those on documents that are finalized, walked alone half of the time.
  const focus: (() => void)[] = [
    reviewNext,
    mergeOld,
    // new decision, which may supersede or amend another
    () => {
      const d = M.blank(`d${++k}`, "decision", s.clock);
      const o = by((x) => x.kind === "decision" && M.phase(s, x) !== "retired");
      const w = rnd();
      if (o && w < 0.4) d.supersedes = [o.id];
      else if (o && w < 0.8) d.amends = o.id;
      const also = by((x) => x.kind === "decision" && M.inForce(s, x));
      if (o && w < 0.4 && also && rnd() < 0.3) d.amends = also.id;
      if (rnd() < 0.3) d.deps = ["i1"];
      if (o && rnd() < 0.2) d.deps.push(o.id);
      add(d);
      log.push(
        `new ${d.id}${d.supersedes.length ? ` supersedes=${d.supersedes}` : ""}${d.amends ? ` amends=${d.amends}` : ""}`,
      );
    },
    // new document that depends on a decision
    () => {
      const o = by((x) => x.kind === "decision" && M.phase(s, x) !== "retired");
      if (!o) return;
      const d = M.blank(`x${++k}`, "work", s.clock);
      d.deps = [o.id];
      add(d);
      log.push(`new ${d.id} depends_on=${o.id}`);
    },
    // new memo that amends another memo
    () => {
      const o = by((x) => x.kind === "memo" && M.inForce(s, x));
      if (!o || rnd() < 0.5) return;
      const d = M.blank(`m${++k}`, "memo", s.clock);
      d.amends = o.id;
      add(d);
      log.push(`new ${d.id} amends=${o.id}`);
    },
    // new memo that amends the version in force
    () => {
      const v = M.current(s);
      if (!v) return;
      const d = M.blank(`m${++k}`, "memo", s.clock);
      d.amends = v.id;
      add(d);
      log.push(`new ${d.id} amends=${v.id}`);
    },
    // finalize a decision or a memo
    () => {
      const d = by(
        (x) =>
          (x.kind === "decision" || x.kind === "memo") &&
          M.phase(s, x) === "draft",
      );
      if (!d) return;
      const res = rnd() < 0.8 ? ("accepted" as const) : ("rejected" as const);
      const ch =
        d.kind === "memo" && (d.amends === M.current(s)?.id || rnd() < 0.3)
          ? M.items(s)
              .filter(() => rnd() < 0.5)
              .map((i) => i.id)
          : [];
      const was = M.agreed(s);
      const r = M.finalize(s, d.id, res, ch);
      const f = r.ok ? r.writes.find(([w]) => w === d.id)![1].finalized! : null;
      if (
        f &&
        d.kind === "memo" &&
        res === "accepted" &&
        d.amends === M.current(s)?.id
      )
        agreedCheck(s, t, f.members, null, was, lengths());
      crash(s, r, `finalize ${d.id}`);
      if (r.ok && M.stale(s, d).length + M.unknown(s, d).length > 0)
        throw new Bad(`${d.id} is finalized though not reviewed`);
      if (
        go(`finalize ${d.id} ${res}${ch.length ? ` --member ${ch}` : ""}`, r)
      ) {
        t.fixed[d.id] = s.docs[d.id]!.recorded;
        if (M.phase(s, s.docs[d.id]!) !== "fixed")
          throw new Bad(`${d.id} ended itself`);
        if (res === "accepted")
          for (let up = d.amends; up; up = s.docs[up]!.amends)
            if (t.next[up]) throw new Bad(`${d.id} amends what ${up} was`);
        if (res === "accepted")
          for (const old of d.supersedes) t.next[old] = d.id;
        // What a memo is told to agree is agreed.
        const now = M.agreed(s);
        if (res === "accepted")
          for (const i of ch) {
            const x = s.docs[i]!;
            if (M.phase(s, x) === "draft")
              throw new Bad(`${i} was agreed while a draft`);
            const body = M.phase(s, x) === "retired" ? null : x.body;
            if ((now[i]?.body ?? null) !== body)
              throw new Bad(`${i} was not agreed with ${d.id}`);
          }
        const told = M.stale(s, s.docs[d.id]!);
        if (told.length > 0)
          throw new Bad(`${d.id} has to be reviewed because of itself`);
      }
    },
    // revoke
    () => {
      const d = by(
        (x) => !!x.finalized && (rnd() < 0.3 || M.phase(s, x) === "fixed"),
      );
      if (!d) return;
      const r = M.revoke(s, d.id);
      crash(s, r, `revoke ${d.id}`);
      const mine = d.supersedes.filter((old) => t.next[old] === d.id);
      if (!go(`revoke ${d.id}`, r)) return;
      t.left.add(d.id);
      for (const old of mine) {
        delete t.next[old];
        // One a person retired as well stays retired (ADR-143).
        if ((M.phase(s, s.docs[old]!) === "fixed") === t.left.has(old))
          throw new Bad(`${old} is not as it was before ${d.id}`);
      }
    },
    // make two decisions into one
    () => {
      const free = Object.values(s.docs).filter(
        (x) => x.kind === "decision" && M.inForce(s, x) && !x.amends,
      );
      const o = pick(free);
      if (!o) return;
      let two = pick(free.filter((x) => x.id !== o.id));
      const agree = (d: Doc) => {
        const r = M.finalize(s, d.id, "accepted");
        crash(s, r, `finalize ${d.id}`);
        if (!go(`finalize ${d.id} accepted`, r))
          throw new Bad(`${d.id} cannot be finalized`);
        t.fixed[d.id] = d.recorded;
        for (const old of d.supersedes) t.next[old] = d.id;
      };
      if (!two) {
        two = M.blank(`d${++k}`, "decision", s.clock);
        add(two);
        log.push(`new ${two.id}`);
        agree(two);
      }
      if (rnd() < 0.5) {
        const x = M.blank(`x${++k}`, "work", s.clock);
        x.deps = [two.id];
        add(x);
        log.push(`new ${x.id} depends_on=${two.id}`);
      }
      const d = M.blank(`d${++k}`, "decision", s.clock);
      d.supersedes = [o.id, two.id];
      add(d);
      log.push(`new ${d.id} supersedes=${d.supersedes}`);
      if (rnd() < 0.8) agree(d);
    },
    // merge a branch where a decision retired here was replaced
    () => {
      const o = by(
        (x) =>
          x.kind === "decision" &&
          M.statusOf(s, x) === "cancelled" &&
          x.finalized?.result === "accepted" &&
          !x.amends,
      );
      if (!o) return;
      const d = M.blank(`d${++k}`, "decision", s.clock);
      d.supersedes = [o.id];
      d.finalized = {
        at: s.clock,
        result: "accepted",
        revoked: false,
        supersedes: [o.id],
        amends: null,
        members: {},
      };
      log.push(`merge ${d.id} supersedes=${o.id}`);
      s = M.apply(s, { ok: true, writes: [[d.id, d]] });
      each(s);
      t.next[o.id] = d.id;
      t.fixed[d.id] = d.recorded;
      // Its copies are put right with the next write of it.
      if (rnd() < 0.5)
        go(`link ${o.id} --remove x0`, M.link(s, o.id, "x0", true));
    },
    // retire a finalized document
    () => {
      const d = by((x) => !!x.finalized);
      if (!d) return;
      if (
        go(`set ${d.id} status=deprecated`, M.setStatus(s, d.id, "deprecated"))
      )
        t.left.add(d.id);
    },
    // change the content of a finalized document
    () => {
      const d = by((x) => M.phase(s, x) === "fixed");
      if (!d) return;
      const b = d.body;
      go(`edit ${d.id} (fixed)`, M.edit(s, d.id, s.clock * 10 + 2));
      go(`review ${d.id}`, M.review(s, d.id, false));
      if (!go(`review ${d.id} --meaning-changed`, M.review(s, d.id, true)))
        go(`edit ${d.id} back`, M.edit(s, d.id, b));
    },
  ];
  // Three walks in four begin with a version in force.
  if (n % 4 !== 1) {
    go("snapshot v0", M.snapshot(s, "v0", false));
    made("v0", true);
    go("finalize v0", M.finalize(s, "v0", "accepted"));
    t.fixed.v0 = s.docs.v0!.recorded;
  }
  const from = n % 2 === 0 ? focus : [...ops, ...focus];
  count.focus = focus.length;
  try {
    for (let i = 0; i < steps; i++) {
      pick(from)!();
      invariants(s, t);
    }
    // From any state, a person who settles everything can agree a new version.
    for (const i of M.items(s))
      if (M.phase(s, i) === "draft")
        rnd() < 0.5
          ? go(`settle: set ${i.id}`, M.setStatus(s, i.id, null))
          : go(`settle: end ${i.id}`, M.setStatus(s, i.id, "deprecated")) &&
            t.left.add(i.id);
    if (rnd() < 0.5) {
      for (const c of Object.values(s.docs))
        if (c.kind === "cr" && !M.replacedBy(s, c.id) && !M.approved(s, c.id)) {
          if (M.phase(s, c) !== "retired") {
            go(
              `settle: decide ${c.id} rejected`,
              M.decide(s, c.id, "rejected"),
            );
            t.yes.delete(c.id);
          }
          for (const i of M.items(s))
            if (M.phase(s, i) === "retired") unlink(i.id, c.id);
          for (const i of M.items(s))
            if (
              s.docs[i.id]!.deps.some((x) => leads(t, x) === c.id) &&
              M.phase(s, i) !== "retired"
            ) {
              const a = M.agreed(s)[i.id];
              if (a && a.body !== null) {
                if (s.docs[i.id]!.body !== a.body) {
                  go(`settle: edit ${i.id} back`, M.edit(s, i.id, a.body));
                  review(i.id, true, "settle: ");
                }
              } else {
                go(
                  `settle: rewrite ${i.id}`,
                  M.edit(s, i.id, s.clock * 10 + 3),
                );
                unlink(i.id, c.id);
                review(i.id, true, "settle: ");
              }
            }
        }
    } else {
      for (const c of Object.values(s.docs))
        if (c.kind === "cr" && M.phase(s, c) === "retired")
          go(`settle: reopen ${c.id}`, M.setStatus(s, c.id, null)) &&
            t.left.delete(c.id);
      for (const c of Object.values(s.docs))
        if (c.kind === "cr" && !M.approved(s, c.id)) {
          if (go(`settle: decide ${c.id}`, M.decide(s, c.id, "approved")))
            t.yes.add(c.id);
        }
    }
    for (let r = 0; r < 8; r++)
      for (const d of Object.values(s.docs))
        if (
          M.phase(s, d) !== "retired" &&
          d.kind !== "version" &&
          (M.unrecorded(d) || M.stale(s, d).length)
        )
          review(
            d.id,
            M.unrecorded(d) && M.phase(s, d) !== "fixed",
            "settle: ",
          );
    for (const d of Object.values(s.docs))
      if (
        M.phase(s, d) !== "retired" &&
        d.kind !== "version" &&
        M.stale(s, d).length
      )
        throw new Bad(`${d.id} stays to review`);
    if (M.items(s).some((i) => M.phase(s, i) === "updating")) {
      if (!go("settle: snapshot vz", M.snapshot(s, "vz", false)))
        throw new Bad("no version can be made");
      const before = M.current(s)?.id;
      if (!go("settle: finalize vz", M.finalize(s, "vz", "accepted")))
        throw new Bad("no version can be agreed");
      if (before) t.next[before] = "vz";
      count.versions++;
      invariants(s, t);
    }
    // Whatever was finalized last can be revoked: no cancelled amendment is left
    // in the way.
    for (const d of Object.values(s.docs)) {
      if (!["fixed", "cancelled"].includes(M.statusOf(s, d))) continue;
      if (!d.finalized || (d.kind === "version" && M.phase(s, d) !== "fixed"))
        continue;
      const later = Object.values(s.docs).some(
        (x) =>
          M.phase(s, x) === "fixed" &&
          x.finalized?.result === "accepted" &&
          (x.amends === d.id || x.supersedes.includes(d.id)),
      );
      const r = M.revoke(s, d.id);
      if (!later && !r.ok) throw new Bad(`${d.id} cannot be revoked`);
    }
    return null;
  } catch (e) {
    if (!(e instanceof Bad)) throw e;
    return [...log, `VIOLATION: ${e.message}`];
  }
}
// Violations of many walks, each kind with its shortest walk.
export function run(
  walks: number,
  steps: number,
  first = 1,
  each?: (s: State, walk: number) => void,
) {
  const found = new Map<string, { n: number; log: string[] }>();
  for (let n = first; n < first + walks; n++) {
    const l = walk(n, steps, each && ((s) => each(s, n)));
    if (!l) continue;
    const key = l.at(-1)!.replace(/\b(i|x|d|m|v|cr)\d+|vz/g, "$1#");
    const f = found.get(key);
    if (!f || l.length < f.log.length)
      found.set(key, { n: (f?.n ?? 0) + 1, log: l });
    else f.n++;
  }
  return found;
}
if (import.meta.main) {
  const w = Number(process.argv[2] ?? 20000);
  const st = Number(process.argv[3] ?? 25);
  const t0 = Date.now();
  const f = run(w, st, Number(process.argv[4] ?? 1));
  console.log(
    `${w} walks of ${st} steps, ${((Date.now() - t0) / 1000).toFixed(1)}s: ${f.size} kinds of violation`,
  );
  console.log(
    `focused operations: ${count.focus}; to review and told: ${count.told}; told with nothing changed: ${count.needless}; walks that ended with a new version: ${count.versions}; refused: ${[
      ...count.refused,
    ]
      .sort((a, b) => b[1] - a[1])
      .map(([w, n]) => `${w} ${n}`)
      .join(", ")}`,
  );
  for (const [k, v] of [...f].sort((a, b) => b[1].n - a[1].n))
    console.log(`\n## ${k}  (${v.n})\n${v.log.join("\n")}`);
}
