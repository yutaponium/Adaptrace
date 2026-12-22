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
  "supersede-in-force": {
    why: "superseded-target",
    steps: [
      add("d1", "decision"),
      finalize("d1", "rejected"),
      add("d2", "decision", { supersedes: "d1" }),
      finalize("d2"),
    ],
  },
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
  "keep-amends": {
    why: "amends-lost",
    steps: [
      add("d1", "decision"),
      finalize("d1"),
      add("d2", "decision", { amends: "d1" }),
      finalize("d2"),
      add("d3", "decision", { supersedes: "d2" }),
      finalize("d3"),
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
};

test("each rule the walks seldom reach has a case of its own", () => {
  expect(Object.keys(cases).sort()).toEqual([...RARE].sort());
});

for (const [rule, { why, steps }] of Object.entries(cases))
  test(`the rule ${rule} refuses with ${why}`, () => {
    const last = steps.at(-1) as Step;
    let s: M.State = { docs: {}, clock: 1 };
    for (const step of steps.slice(0, -1)) {
      const r = step(s);
      expect(r).toMatchObject({ ok: true });
      s = M.apply(s, r);
    }
    expect(last(s)).toEqual({ ok: false, why });
    M.off.add(rule);
    expect(last(s)).toMatchObject({ ok: true });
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
