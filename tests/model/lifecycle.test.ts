import { afterEach, expect, test } from "bun:test";
import * as M from "./lifecycle";
import { FREQUENT, noticed, RARE } from "./mutants";
import { ASKS, confused, histories, STORES } from "./states";
import { run } from "./walk";

afterEach(() => M.off.clear());

test("no order of the commands breaks what has to hold", () => {
  const found = run(1200, 30);
  expect([...found.values()].map((f) => f.log.join("\n"))).toEqual([]);
}, 60_000);

for (const rule of FREQUENT)
  test(`the walks notice that the rule ${rule} is missing`, () => {
    expect(noticed(rule, 3000)).toStartWith("VIOLATION");
  }, 60_000);

// The rules the walks seldom reach, each in the shortest order that needs it.
// Every step but the last is accepted; the last is refused only by the rule.
type Step = (s: M.State) => M.Result;
const add =
  (id: string, kind: M.Kind, more: Partial<M.Doc> = {}): Step =>
  (s) =>
    M.create(s, { ...M.blank(id, kind, s.clock), ...more });
const finalize =
  (
    id: string,
    result: "accepted" | "rejected" = "accepted",
    members: string[] = [],
  ): Step =>
  (s) =>
    M.finalize(s, id, result, members);
const snapshot =
  (id: string): Step =>
  (s) =>
    M.snapshot(s, id, false);
const draftItem = (id: string, deps: string[] = []) =>
  add(id, "item", { statusDraft: true, deps });
const agreedOnce = [add("i1", "item"), snapshot("v1"), finalize("v1")];

const cases: Record<string, { why: string; steps: Step[] }> = {
  "decision-only": {
    why: "not-approved",
    steps: [
      add("cr1", "cr"),
      (s) => M.decide(s, "cr1", "rejected"),
      (s) => M.work(s, "cr1", "implemented"),
      add("i1", "item", { deps: ["cr1"] }),
      snapshot("v1"),
      finalize("v1"),
    ],
  },
  "member-approved": {
    why: "not-approved",
    steps: [
      ...agreedOnce,
      add("cr1", "cr"),
      add("i2", "item", { deps: ["cr1"] }),
      add("m1", "memo", { amends: "v1" }),
      finalize("m1", "accepted", ["i2"]),
    ],
  },
  "draft-item": {
    why: "draft-item",
    steps: [add("i1", "item"), draftItem("i2"), snapshot("v1")],
  },
  "member-draft": {
    why: "draft-member",
    steps: [
      ...agreedOnce,
      draftItem("i2"),
      add("m1", "memo", { amends: "v1" }),
      finalize("m1", "accepted", ["i2"]),
    ],
  },
  "amended-since": {
    why: "provisional",
    steps: [
      ...agreedOnce,
      snapshot("v2"),
      add("m1", "memo", { amends: "v1" }),
      finalize("m1"),
      finalize("v2"),
    ],
  },
  "member-of-version": {
    why: "member-of-version",
    steps: [
      ...agreedOnce,
      add("m1", "memo", { amends: "v1" }),
      finalize("m1"),
      add("m2", "memo", { amends: "m1" }),
      finalize("m2", "accepted", ["i1"]),
    ],
  },
  "in-effect": {
    why: "remove-supersedes",
    steps: [
      add("a", "work"),
      add("b", "work", { statusDraft: true, supersedes: "a" }),
      (s) => M.setStatus(s, "b", "deprecated"),
    ],
  },
};

test("each rule the walks seldom reach has a case of its own", () => {
  expect(Object.keys(cases).sort()).toEqual([...RARE].sort());
});

for (const [rule, { why, steps }] of Object.entries(cases))
  test(`the rule ${rule} refuses with ${why}`, () => {
    const last = steps.at(-1) as Step;
    const s = play(steps.slice(0, -1));
    expect(last(s)).toEqual({ ok: false, why });
    M.off.add(rule);
    expect(last(s)).toMatchObject({ ok: true });
  });

function play(steps: Step[]): M.State {
  let s: M.State = { docs: {}, clock: 1 };
  for (const step of steps) {
    const r = step(s);
    expect(r).toMatchObject({ ok: true });
    s = M.apply(s, r);
  }
  return s;
}

test("a memo cannot agree to retire an item for a request not approved", () => {
  const s = play([
    ...agreedOnce,
    add("cr1", "cr"),
    (s) => M.decide(s, "cr1", "rejected"),
    (s) => M.link(s, "i1", "cr1"),
    (s) => M.setStatus(s, "i1", "deprecated"),
    add("m1", "memo", { amends: "v1" }),
  ]);
  expect(finalize("m1", "accepted", ["i1"])(s)).toEqual({
    ok: false,
    why: "not-approved",
  });
});

test("a draft version is made again when a memo amends the one before it", () => {
  const s = play([
    ...agreedOnce,
    snapshot("v2"),
    add("i2", "item"),
    add("m1", "memo", { amends: "v1" }),
    finalize("m1", "accepted", ["i2"]),
  ]);
  expect(finalize("v2")(s)).toEqual({ ok: false, why: "provisional" });
  const again = M.apply(s, snapshot("v2")(s));
  expect(finalize("v2")(again)).toMatchObject({ ok: true });
});

// What a decision needs before it supersedes another: refused for the person's
// sake, as nothing else breaks without them.
test("a decision supersedes only one in force, and keeps what it amends", () => {
  const rejected = play([
    add("d1", "decision"),
    finalize("d1", "rejected"),
    add("d2", "decision", { supersedes: "d1" }),
  ]);
  expect(finalize("d2")(rejected)).toMatchObject({ why: "superseded-target" });
  const amending = play([
    add("d1", "decision"),
    finalize("d1"),
    add("d2", "decision", { amends: "d1" }),
    finalize("d2"),
    add("d3", "decision", { supersedes: "d2" }),
  ]);
  expect(finalize("d3")(amending)).toMatchObject({ why: "amends-lost" });
});

test("a dependency leads to what replaced it, and back when that is revoked", () => {
  const before = play([
    ...["d1", "e1"].flatMap((id) => [add(id, "decision"), finalize(id)]),
    add("x1", "work", { deps: ["d1", "e1"] }),
    add("d2", "decision", { supersedes: "d1" }),
    finalize("d2"),
    add("e2", "decision", { supersedes: "e1" }),
    finalize("e2"),
    add("d3", "decision", { supersedes: "d2" }),
    finalize("d3"),
  ]);
  const leads = (s: M.State) =>
    s.docs.x1?.deps.map((id) => M.follow(s, id, "x1"));
  expect(leads(before)).toEqual(["d3", "e2"]);
  let s = M.apply(before, M.revoke(before, "d3"));
  expect(leads(s)).toEqual(["d2", "e2"]);
  s = M.apply(s, M.revoke(s, "d2"));
  expect(leads(s)).toEqual(["d1", "e2"]);
  expect(s.docs.x1?.deps).toEqual(["d1", "e1"]);
});

test("a finalize or a revoke is settled by its first write", () => {
  const s = play([
    ...agreedOnce,
    snapshot("v2"),
    finalize("v2"),
    add("x1", "work"),
  ]);
  const stopped = M.apply(s, M.revoke(s, "v2"), 1);
  expect(M.current(stopped)?.id).toBe("v1");
  // The copy still says that v1 is superseded: it is not read.
  expect(stopped.docs.v1).toMatchObject({ deprecated: true, copyOf: "v2" });
});

test("replacing is refused when the dependencies would lead in a circle", () => {
  const s = play([
    add("z", "work"),
    add("d1", "decision", { deps: ["z"] }),
    finalize("d1"),
    add("y", "work", { deps: ["d1"] }),
    add("d2", "decision", { supersedes: "d1" }),
    finalize("d2"),
    (s) => M.link(s, "z", "y"),
  ]);
  expect(M.revoke(s, "d2")).toEqual({ ok: false, why: "cycle" });
});

test("a version needs the approval of what replaced its change request", () => {
  const with2 = (r: "approved" | "rejected") =>
    play([
      add("cr1", "cr"),
      (s) => M.decide(s, "cr1", r === "approved" ? "rejected" : "approved"),
      add("i1", "item", { deps: ["cr1"] }),
      add("cr2", "cr"),
      (s) => M.decide(s, "cr2", r),
      (s) => M.supersede(s, "cr1", "cr2"),
      (s) => M.review(s, "i1", false),
      snapshot("v1"),
    ]);
  expect(finalize("v1")(with2("approved"))).toMatchObject({ ok: true });
  expect(finalize("v1")(with2("rejected"))).toMatchObject({
    why: "not-approved",
  });
});

test("a draft version follows a change request that is put back", () => {
  const s = play([
    add("cr1", "cr"),
    (s) => M.decide(s, "cr1", "rejected"),
    add("i1", "item", { deps: ["cr1"] }),
    add("cr2", "cr"),
    (s) => M.decide(s, "cr2", "approved"),
    (s) => M.supersede(s, "cr1", "cr2"),
    (s) => M.review(s, "i1", false),
    snapshot("v1"),
    (s) => M.unsupersede(s, "cr2"),
  ]);
  expect(finalize("v1")(s)).toMatchObject({ why: "not-approved" });
});

test("a change request is replaced only by a change request", () => {
  const s = play([add("cr1", "cr"), add("w", "work")]);
  expect(M.supersede(s, "cr1", "w")).toMatchObject({ why: "another-kind" });
});

test("supersede has effect while the new document is no draft", () => {
  const s = play([
    ...["a", "b"].map((id) => add(id, "work")),
    (s) => M.supersede(s, "a", "b"),
  ]);
  const phaseOf = (s: M.State) => M.phase(s, s.docs.a as M.Doc);
  expect(phaseOf(s)).toBe("retired");
  expect(phaseOf(M.apply(s, M.setStatus(s, "b", "deprecated")))).toBe(
    "retired",
  );
  expect(phaseOf(M.apply(s, M.setStatus(s, "b", "draft")))).toBe("updating");
  expect(phaseOf(M.apply(s, M.unsupersede(s, "b")))).toBe("updating");
});

test("a key changed after the finalize replaces nothing", () => {
  const s = play([
    ...["d1", "e1"].flatMap((id) => [add(id, "decision"), finalize(id)]),
    add("d2", "decision", { supersedes: "d1" }),
    finalize("d2"),
  ]);
  s.docs.d2 = { ...s.docs.d2, supersedes: "e1" } as M.Doc;
  expect(M.replacedBy(s, "e1")).toBeNull();
  expect(M.replacedBy(s, "d1")?.id).toBe("d2");
});

test("a decision can take over an amendment to the one it supersedes", () => {
  const s = play([
    add("d1", "decision"),
    finalize("d1"),
    add("m1", "decision", { amends: "d1" }),
    finalize("m1"),
    add("d2", "decision", { supersedes: "d1", deps: ["m1"] }),
  ]);
  expect(finalize("d2")(s)).toMatchObject({ ok: true });
});

test("one write takes back a replacement, also in the middle of a chain", () => {
  const s = play([
    ...["a", "b", "c"].map((id) => add(id, "work")),
    (s) => M.supersede(s, "a", "b"),
    (s) => M.supersede(s, "b", "c"),
  ]);
  const back = M.apply(s, M.unsupersede(s, "b"), 1);
  const phases = ["a", "b", "c"].map((id) =>
    M.phase(back, back.docs[id] as M.Doc),
  );
  expect(phases).toEqual(["updating", "retired", "updating"]);
});

test("a version records the change requests it was agreed under", () => {
  const s = play([
    add("cr1", "cr"),
    add("i1", "item", { deps: ["cr1"] }),
    add("cr2", "cr"),
    (s) => M.decide(s, "cr2", "approved"),
    (s) => M.supersede(s, "cr1", "cr2"),
    (s) => M.review(s, "i1", false),
    snapshot("v1"),
    finalize("v1"),
    (s) => M.unsupersede(s, "cr2"),
  ]);
  expect(s.docs.v1?.finalized?.requests).toEqual(["cr2"]);
});

test("finalized documents that replace each other can be revoked", () => {
  const s = play(
    ["d1", "d2"].flatMap((id) => [add(id, "decision"), finalize(id)]),
  );
  for (const [id, old] of [
    ["d1", "d2"],
    ["d2", "d1"],
  ] as const) {
    const d = s.docs[id] as M.Doc;
    if (d.finalized) d.finalized.supersedes = old;
  }
  const back = M.apply(s, M.revoke(s, "d2"));
  expect(M.phase(back, back.docs.d1 as M.Doc)).toBe("fixed");
});

// What two branches merged can leave, which no command makes by itself.
test("a ring of replacements and circles of dependencies are taken apart", () => {
  const ring = play(["a", "b", "c"].map((id) => add(id, "work")));
  for (const [id, old] of [
    ["b", "a"],
    ["c", "b"],
    ["a", "c"],
  ] as const)
    (ring.docs[id] as M.Doc).supersedes = old;
  expect(M.follow(ring, "a")).toBe("c");
  const open = M.apply(ring, M.unsupersede(ring, "a"));
  expect(M.phase(open, open.docs.c as M.Doc)).toBe("updating");

  const s = play(["a", "b", "c", "d"].map((id) => add(id, "work")));
  for (const [id, to] of [
    ["a", "b"],
    ["b", "a"],
    ["c", "d"],
    ["d", "c"],
  ] as const)
    (s.docs[id] as M.Doc).deps = [to];
  expect(M.circled(s)).toEqual(["a", "b", "c", "d"]);
  // What was there does not let a new one in.
  const more = M.apply(s, M.create(s, M.blank("e", "work", 9)));
  const onward = M.apply(more, M.link(more, "e", "a"));
  expect(M.link(onward, "a", "e")).toMatchObject({ why: "cycle" });
  const half = M.apply(s, M.link(s, "a", "b", true));
  expect(M.circled(M.apply(half, M.link(half, "c", "d", true)))).toEqual([]);
});

test("the change requests of a version are not changed by hand", () => {
  const s = play([
    add("cr1", "cr"),
    add("i1", "item", { deps: ["cr1"] }),
    snapshot("v1"),
  ]);
  expect(M.link(s, "v1", "cr1", true)).toEqual({
    ok: false,
    why: "edit-the-source",
  });
});

test("only decision_state and work_state answer every question", () => {
  const all = histories(5);
  const cannot = Object.fromEntries(
    Object.entries(STORES).map(([name, store]) => [
      name,
      Object.keys(ASKS).filter((q) =>
        confused(store, ASKS[q] as (typeof ASKS)[string], all),
      ),
    ]),
  );
  expect(cannot).toEqual({
    state: ["approved", "decided", "finished", "under way"],
    "state and decisions": ["finished", "under way"],
    "decision_state and work_state": [],
  });
});
