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
test("a decision supersedes only one in force, and none that amends", () => {
  const s = play([
    ...["d1", "e1"].flatMap((id) => [add(id, "decision"), finalize(id)]),
    add("a1", "decision", { amends: "d1" }),
    finalize("a1"),
    add("d2", "decision", { supersedes: ["d1"] }),
    add("d3", "decision", { supersedes: ["d1"] }),
    finalize("d2"),
  ]);
  expect(finalize("d3")(s)).toMatchObject({ why: "superseded-target" });
  const again = add("a2", "decision", { supersedes: ["a1"] })(s);
  expect(again).toMatchObject({ why: "amend-again" });
});

test("an amendment ends with the document it amends, and comes back with it", () => {
  const s = play([
    ...agreedOnce,
    add("m1", "memo", { amends: "v1" }),
    finalize("m1", "accepted", ["i1"]),
    add("m2", "memo", { amends: "m1" }),
    finalize("m2"),
    snapshot("v2"),
    finalize("v2"),
  ]);
  const phases = (s: M.State) =>
    ["m1", "m2"].map((id) => M.phase(s, s.docs[id] as M.Doc));
  expect(phases(s)).toEqual(["retired", "retired"]);
  expect(M.revoke(s, "m1")).toMatchObject({ why: "later-first" });
  expect(phases(M.apply(s, M.revoke(s, "v2")))).toEqual(["fixed", "fixed"]);
});

test("a second memo changes only the items it names", () => {
  const s = play([
    add("i1", "item"),
    add("i2", "item"),
    snapshot("v1"),
    finalize("v1"),
    ...[50, 60].flatMap((n, k) => [
      (s: M.State) => M.edit(s, `i${k + 1}`, n),
      (s: M.State) => M.review(s, `i${k + 1}`, true),
    ]),
    add("m1", "memo", { amends: "v1" }),
    finalize("m1", "accepted", ["i1", "i2"]),
    (s) => M.edit(s, "i1", 70),
    (s) => M.review(s, "i1", true),
    add("m2", "memo", { amends: "v1" }),
    finalize("m2", "accepted", ["i1"]),
  ]);
  const agreed = (s: M.State) => Object.values(M.agreed(s)).map((x) => x.body);
  expect(agreed(s)).toEqual([70, 60]);
});

test("a fixed document is reviewed again, but its text is not recorded", () => {
  const s = play([...agreedOnce, add("d1", "decision"), finalize("d1")]);
  for (const id of ["v1", "d1"]) {
    expect(M.review(s, id, false)).toMatchObject({ ok: true });
    const edited = M.apply(s, M.edit(s, id, 999));
    expect(M.review(edited, id, false)).toMatchObject({
      why: "fixed-document",
    });
  }
});

test("a version retired by mistake can be revoked, until another follows", () => {
  const s = play([
    ...agreedOnce,
    snapshot("v2"),
    finalize("v2"),
    (s) => M.setStatus(s, "v2", "deprecated"),
  ]);
  expect(M.current(M.apply(s, M.revoke(s, "v2")))?.id).toBe("v1");
  const later = M.apply(s, snapshot("v3")(s));
  const agreed = M.apply(later, finalize("v3")(later));
  expect(M.revoke(agreed, "v2")).toMatchObject({ why: "later-first" });
});

test("a dependency leads to what replaced it, and back when that is revoked", () => {
  const before = play([
    ...["d1", "e1"].flatMap((id) => [add(id, "decision"), finalize(id)]),
    add("x1", "work", { deps: ["d1", "e1"] }),
    add("d2", "decision", { supersedes: ["d1"] }),
    finalize("d2"),
    add("e2", "decision", { supersedes: ["e1"] }),
    finalize("e2"),
    add("d3", "decision", { supersedes: ["d2"] }),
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

test("what a fixed document depends on makes no circle", () => {
  // The minutes are on d1, and d2, which supersedes it, rests on the minutes.
  const s = play([
    add("d1", "decision"),
    finalize("d1"),
    add("mt", "memo", { deps: ["d1"] }),
    finalize("mt"),
    add("d2", "decision", { supersedes: ["d1"], deps: ["mt"] }),
    finalize("d2"),
  ]);
  expect(M.follow(s, "d1", "mt")).toBe("d2");
  expect(M.circled(s)).toEqual([]);
});

test("only kinds that are finalized supersede, are superseded or amend", () => {
  const s = play([
    ...agreedOnce,
    add("w", "work"),
    add("cr1", "cr"),
    add("d1", "decision"),
    finalize("d1"),
  ]);
  const why = (kind: M.Kind, extra: Partial<M.Doc>) => {
    const r = add("n", kind, extra)(s);
    return r.ok ? null : r.why;
  };
  expect(why("work", { supersedes: ["w"] })).toBe("edit-instead");
  expect(why("cr", { supersedes: ["cr1"] })).toBe("edit-instead");
  expect(why("work", { supersedes: ["d1"] })).toBe("edit-instead");
  expect(why("decision", { supersedes: ["w"] })).toBe("edit-instead");
  expect(why("decision", { amends: "i1" })).toBe("edit-instead");
  expect(why("decision", { supersedes: ["v1"] })).toBe("another-kind");
  expect(why("decision", { supersedes: ["d1"] })).toBeNull();
  expect(why("memo", { amends: "v1" })).toBeNull();
  // Written by hand it has no effect, and the finalize looks again.
  const byHand = play([add("w", "work"), add("d2", "decision")]);
  (byHand.docs.d2 as M.Doc).supersedes = ["w"];
  expect(M.phase(byHand, byHand.docs.w as M.Doc)).toBe("updating");
  expect(finalize("d2")(byHand)).toMatchObject({ why: "edit-instead" });
});

test("a key changed after the finalize replaces nothing", () => {
  const s = play([
    ...["d1", "e1"].flatMap((id) => [add(id, "decision"), finalize(id)]),
    add("d2", "decision", { supersedes: ["d1"] }),
    finalize("d2"),
  ]);
  s.docs.d2 = { ...s.docs.d2, supersedes: ["e1"] } as M.Doc;
  expect(M.replacedBy(s, "e1")).toBeNull();
  expect(M.replacedBy(s, "d1")?.id).toBe("d2");
});

test("a decision can take over an amendment to the one it supersedes", () => {
  const s = play([
    add("d1", "decision"),
    finalize("d1"),
    add("m1", "decision", { amends: "d1" }),
    finalize("m1"),
    add("d2", "decision", { supersedes: ["d1"], deps: ["m1"] }),
  ]);
  expect(finalize("d2")(s)).toMatchObject({ ok: true });
});

// What two branches merged can leave, which no command makes by itself. A
// finalize replaces only what was finalized before it, so there is no ring.
test("two that replaced the same document are told apart by one revoke", () => {
  const s = play(
    ["d1", "d2", "d3"].flatMap((id) => [add(id, "decision"), finalize(id)]),
  );
  for (const id of ["d2", "d3"]) {
    const d = s.docs[id] as M.Doc;
    d.supersedes = ["d1"];
    if (d.finalized) d.finalized.supersedes = ["d1"];
  }
  for (const [gone, left] of [
    ["d2", "d3"],
    ["d3", "d2"],
  ] as const)
    expect(M.follow(M.apply(s, M.revoke(s, gone)), "d1")).toBe(left);
});

test("an amendment to the version before, made on another branch, is reported", () => {
  const base = play([...agreedOnce, add("i2", "item")]);
  const run = (steps: Step[]) =>
    steps.reduce((s, step) => {
      const r = step(s);
      expect(r).toMatchObject({ ok: true });
      return M.apply(s, r);
    }, base);
  const memo = [
    add("m1", "memo", { amends: "v1" }),
    finalize("m1", "accepted", ["i2"]),
  ];
  const version = [snapshot("v2"), finalize("v2")];
  const [one, other] = [run(version), run(memo)];
  const merge = (s: M.State) => {
    const n = structuredClone(s);
    n.docs.m1 = other.docs.m1 as M.Doc;
    return n;
  };
  const merged = merge(one);
  expect(M.missed(merged, merged.docs.v2 as M.Doc)).toEqual(["m1"]);
  // Also when the other branch went on, until a person retires the memo.
  const next = M.apply(one, snapshot("v3")(one));
  const further = merge(M.apply(next, finalize("v3")(next)));
  expect(M.missed(further, further.docs.v2 as M.Doc)).toEqual(["m1"]);
  const settled = M.apply(further, M.setStatus(further, "m1", "deprecated"));
  expect(M.missed(settled, settled.docs.v2 as M.Doc)).toEqual([]);
  // On one branch the version is made with it, also after a review.
  const inOrder = run([...memo, ...version, (s) => M.review(s, "v2", false)]);
  expect(M.missed(inOrder, inOrder.docs.v2 as M.Doc)).toEqual([]);
});

test("a memo to a version that was replaced is not amended further", () => {
  const memo = [add("m1", "memo", { amends: "v1" }), finalize("m1")];
  const further = add("m2", "memo", { amends: "m1" });
  const before = play([...agreedOnce, ...memo, further]);
  expect(finalize("m2")(before)).toMatchObject({ ok: true });
  const after = play([
    ...agreedOnce,
    ...memo,
    snapshot("v2"),
    finalize("v2"),
    further,
    add("m3", "memo", { amends: "v2" }),
  ]);
  expect(finalize("m2")(after)).toEqual({ ok: false, why: "amended-target" });
  expect(finalize("m3")(after)).toMatchObject({ ok: true });
});

test("a document does not end itself, and one cancelled by mistake is revoked", () => {
  const s = play([
    add("d1", "decision"),
    finalize("d1"),
    add("d2", "decision", { supersedes: ["d1"], amends: "d1" }),
  ]);
  expect(finalize("d2")(s)).toMatchObject({ why: "ends-itself" });
  const amended = play([
    add("d1", "decision"),
    finalize("d1"),
    add("d2", "decision", { supersedes: ["d1"] }),
    finalize("d2"),
    add("a1", "decision", { amends: "d2" }),
    finalize("a1"),
    (s) => M.setStatus(s, "d2", "deprecated"),
  ]);
  const back = M.apply(amended, M.revoke(amended, "d2"));
  expect(M.phase(back, back.docs.d1 as M.Doc)).toBe("fixed");
});

test("a replacement of what another branch revoked is reported", () => {
  const s = play([
    add("d1", "decision"),
    finalize("d1"),
    add("d2", "decision", { supersedes: ["d1"] }),
    finalize("d2"),
    add("d3", "decision", { supersedes: ["d2"] }),
  ]);
  const merged = M.apply(s, finalize("d3")(s));
  merged.docs.d2 = M.apply(s, M.revoke(s, "d2")).docs.d2 as M.Doc;
  expect(M.contradicts(merged)).toEqual(["d3"]);
  const retired = M.apply(merged, M.setStatus(merged, "d3", "deprecated"));
  expect(M.contradicts(retired)).toEqual([]);
  // One that replaced it on another branch is in force beside d1 (ADR-151).
  let other = M.apply(
    merged,
    add("d4", "decision", { supersedes: ["d3"] })(merged),
  );
  other = M.apply(other, finalize("d4")(other));
  other.docs.d3 = retired.docs.d3 as M.Doc;
  expect(M.contradicts(other)).toContain("d3");
  const settled = M.apply(merged, M.revoke(merged, "d3"));
  expect(M.contradicts(settled)).toEqual([]);
  expect(M.phase(settled, settled.docs.d1 as M.Doc)).toBe("fixed");
});

test("circles of dependencies are taken apart one by one", () => {
  const s = play(["a", "b", "c", "d", "e"].map((id) => add(id, "work")));
  for (const [id, to] of [
    ["a", "b"],
    ["b", "a"],
    ["c", "d"],
    ["d", "c"],
  ] as const)
    (s.docs[id] as M.Doc).deps = [to];
  expect(M.circled(s)).toEqual(["a", "b", "c", "d"]);
  // What was there lets others go on, but no new one in.
  const onward = M.apply(s, M.link(s, "e", "a"));
  expect(onward.docs.e?.deps).toEqual(["a"]);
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
