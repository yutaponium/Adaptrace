import { expect, test } from "bun:test";
import * as M from "./lifecycle";
import { type Command, TRANSITIONS } from "./transitions";

// What people come to do, as the commands they run and the status each document
// ends in. Together they use every change of status in the table: a change that
// no use case needs has no reason to be there (ADR-140).
type Step = [command: string, id: string, run: (s: M.State) => M.Result];
type Expected = Record<string, M.Status>;

const add = (id: string, kind: M.Kind, x: Partial<M.Doc> = {}): Step => [
  "new",
  id,
  (s) => M.create(s, { ...M.blank(id, kind, s.clock), ...x }),
];
const review = (id: string, meaning = false): Step => [
  meaning ? "review --meaning-changed" : "review",
  id,
  (s) => M.review(s, id, meaning),
];
const change = (id: string, body: number): Step[] => [
  ["edit", id, (s) => M.edit(s, id, body)],
  review(id, true),
];
const link = (id: string, to: string): Step => [
  "link --add",
  id,
  (s) => M.link(s, id, to),
];
const cancel = (id: string): Step => [
  "set status=deprecated",
  id,
  (s) => M.setStatus(s, id, "deprecated"),
];
const approve = (id: string): Step => [
  "set --unset status",
  id,
  (s) => M.setStatus(s, id, null),
];
const redraft = (id: string): Step => [
  "set status=draft",
  id,
  (s) => M.setStatus(s, id, "draft"),
];
const decide = (id: string, r: "approved" | "rejected"): Step => [
  "decide",
  id,
  (s) => M.decide(s, id, r),
];
const snapshot = (id: string): Step => [
  "snapshot",
  id,
  (s) => M.snapshot(s, id, false),
];
const finalize = (id: string, ...members: string[]): Step => [
  "finalize",
  id,
  (s) => M.finalize(s, id, "accepted", members),
];
const reject = (id: string): Step => [
  "finalize",
  id,
  (s) => M.finalize(s, id, "rejected"),
];
const revoke = (id: string): Step => ["revoke", id, (s) => M.revoke(s, id)];

const item = add("item", "item");
const v1 = [item, snapshot("v1"), finalize("v1")];
const task = add("task", "work", { deps: ["item"] });
const memo = (id: string) => add(id, "memo", { amends: "v1" });

const CASES: Record<string, { steps: Step[]; end: Expected }> = {
  "1 register a requirement and approve it": {
    steps: [add("item", "item", { statusDraft: true }), approve("item")],
    end: { item: "updating" },
  },
  "2 change a requirement for an approved request, and review what follows": {
    steps: [
      item,
      task,
      add("cr", "cr"),
      decide("cr", "approved"),
      link("item", "cr"),
      ...change("item", 50),
      review("task"),
    ],
    end: { item: "updating", task: "updating", cr: "updating" },
  },
  "3 reject a request, and drop the item drafted for it": {
    steps: [
      add("cr", "cr"),
      add("item", "item", { statusDraft: true, deps: ["cr"] }),
      decide("cr", "rejected"),
      cancel("item"),
    ],
    end: { cr: "updating", item: "cancelled" },
  },
  "4 put off a drafted item while a version is agreed": {
    steps: [
      item,
      add("next", "item", { statusDraft: true }),
      cancel("next"),
      snapshot("v1"),
      finalize("v1"),
      redraft("next"),
    ],
    end: { next: "draft", v1: "fixed" },
  },
  "5 stop a task, and take it up again": {
    steps: [item, task, cancel("task"), approve("task")],
    end: { task: "updating" },
  },
  "6 split a requirement: keep the first, add the second": {
    steps: [
      item,
      task,
      ...change("item", 50),
      add("more", "item"),
      link("task", "more"),
      review("task"),
    ],
    end: { item: "updating", more: "updating", task: "updating" },
  },
  "7 have a version checked, correct it, and agree it": {
    steps: [
      item,
      snapshot("v1"),
      ...change("item", 50),
      snapshot("v1"),
      finalize("v1"),
    ],
    end: { v1: "fixed" },
  },
  "8 agree the next version": {
    steps: [...v1, ...change("item", 50), snapshot("v2"), finalize("v2")],
    end: { v1: "superseded", v2: "fixed" },
  },
  "9 amend a version by a memo, and take it into the next version": {
    steps: [
      ...v1,
      ...change("item", 50),
      memo("m1"),
      finalize("m1", "item"),
      snapshot("v2"),
      finalize("v2"),
    ],
    end: { v1: "superseded", m1: "ended", v2: "fixed" },
  },
  "10 exchange a memo for another": {
    steps: [
      ...v1,
      memo("m1"),
      finalize("m1", "item"),
      memo("m2"),
      finalize("m2", "item"),
      cancel("m1"),
    ],
    end: { v1: "fixed", m1: "cancelled", m2: "fixed" },
  },
  "11 take back a version finalized by mistake": {
    steps: [...v1, snapshot("v2"), finalize("v2"), revoke("v2")],
    end: { v1: "fixed", v2: "revoked" },
  },
  "12 take back a version that was cancelled instead of revoked": {
    steps: [...v1, snapshot("v2"), finalize("v2"), cancel("v2"), revoke("v2")],
    end: { v1: "fixed", v2: "revoked" },
  },
  "13 end an agreement": {
    steps: [...v1, cancel("v1")],
    end: { v1: "cancelled" },
  },
  "14 give up a draft version, and come back to it": {
    steps: [item, snapshot("v1"), cancel("v1"), approve("v1"), finalize("v1")],
    end: { v1: "fixed" },
  },
  "15 record minutes, and decide on them": {
    steps: [
      add("mt", "memo"),
      finalize("mt"),
      add("d1", "decision", { deps: ["mt"] }),
      finalize("d1"),
    ],
    end: { mt: "fixed", d1: "fixed" },
  },
  "16 replace a decision, and review what rests on it": {
    steps: [
      add("d1", "decision"),
      finalize("d1"),
      add("task", "work", { deps: ["d1"] }),
      add("d2", "decision", { supersedes: "d1" }),
      finalize("d2"),
      review("task"),
    ],
    end: { d1: "superseded", d2: "fixed", task: "updating" },
  },
  "17 reject a proposed decision": {
    steps: [
      add("d1", "decision"),
      finalize("d1"),
      add("d2", "decision", { supersedes: "d1" }),
      reject("d2"),
    ],
    end: { d1: "fixed", d2: "fixed" },
  },
  "18 change a part of a decision": {
    steps: [
      add("d1", "decision"),
      finalize("d1"),
      add("d2", "decision", { amends: "d1" }),
      finalize("d2"),
    ],
    end: { d1: "fixed", d2: "fixed" },
  },
  "19 withdraw a proposal, and propose it again": {
    steps: [add("d1", "decision"), cancel("d1"), approve("d1"), finalize("d1")],
    end: { d1: "fixed" },
  },
  "20 a decision is no longer needed": {
    steps: [add("d1", "decision"), finalize("d1"), cancel("d1")],
    end: { d1: "cancelled" },
  },
  "21 take back a decision finalized, or cancelled, by mistake": {
    steps: [
      add("d1", "decision"),
      finalize("d1"),
      add("d2", "decision", { supersedes: "d1" }),
      finalize("d2"),
      cancel("d2"),
      revoke("d2"),
      add("d3", "decision", { supersedes: "d1" }),
      finalize("d3"),
      revoke("d3"),
    ],
    end: { d1: "fixed", d2: "revoked", d3: "revoked" },
  },
  "22 retire a memo a merge left out of the next version": {
    steps: [
      ...v1,
      memo("m1"),
      finalize("m1", "item"),
      snapshot("v2"),
      finalize("v2"),
      cancel("m1"),
    ],
    end: { v2: "fixed", m1: "cancelled" },
  },
};

const used = new Set<string>();
for (const [name, { steps, end }] of Object.entries(CASES))
  test(name, () => {
    let s: M.State = { docs: {}, clock: 1 };
    for (const [command, id, run] of steps) {
      const d = s.docs[id];
      if (d) used.add([M.classOf(d), M.statusOf(s, d), command].join(", "));
      const r = run(s);
      expect([command, id, r.ok ? "" : r.why]).toEqual([command, id, ""]);
      s = M.apply(s, r);
    }
    const now = Object.keys(end).map((id) => [
      id,
      M.statusOf(s, s.docs[id] as M.Doc),
    ]);
    expect(Object.fromEntries(now)).toEqual(end);
    for (const d of Object.values(s.docs))
      if (M.phase(s, d) === "updating") expect(M.stale(s, d)).toEqual([]);
  });

test("every change of status serves a use case", () => {
  const unused = Object.entries(TRANSITIONS).flatMap(([cls, rows]) =>
    Object.entries(rows).flatMap(([status, row]) =>
      Object.entries(row as Partial<Record<Command, M.Status>>)
        .filter(([, next]) => next !== status)
        .map(([command]) => [cls, status, command].join(", "))
        .filter((k) => !used.has(k)),
    ),
  );
  expect(unused).toEqual([]);
});
