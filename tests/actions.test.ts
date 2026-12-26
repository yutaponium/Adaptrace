// What may be done to a document in each phase: the table of ADR-134, row by
// row, with its conditions. The model does not hold these rules (R7), so they
// are compared with the table here.
import { describe, expect, test } from "bun:test";
import {
  actionsOf,
  type Details,
  type Judgement,
  judge,
  judgeNow,
  laterThan,
  OPERATIONS,
  type Operation,
  revokeSteps,
} from "../src/checks/actions";
import type { Frontmatter } from "../src/core/frontmatter";
import { type Lifecycle, lifecycleOf, phaseOf } from "../src/core/lifecycle";
import { over } from "./model/bundle";
import {
  amends,
  DAY,
  type Docs,
  fin,
  item,
  OTHERS,
  off,
  record,
  request,
  STATES,
  type State,
  stamp,
  version,
} from "./states";

const of = (docs: Docs) => over({ ...OTHERS, ...docs });
const T = "d/t.md";

const ask = <O extends Operation>(lc: Lifecycle, op: O, d?: Details[O]) =>
  judge(lc, T, op, d);
// Yes, no, or yes with something to know.
const short = (j: Judgement) =>
  j.verdict === "refused"
    ? "no"
    : j.verdict === "conditional"
      ? "depends"
      : j.conditions.length > 0
        ? "warns"
        : "yes";

// One row of the table: the answer in a draft, in use, fixed and retired.
type Answers = readonly [string, string, string, string];
const PHASES: readonly (readonly State[])[] = [
  ["draft", "record draft"],
  ["updating"],
  ["fixed"],
  [
    "cancelled",
    "record cancelled draft",
    "record cancelled",
    "superseded",
    "ended",
    "revoked",
  ],
];
const row = <O extends Operation>(
  name: string,
  op: O,
  d: Details[O] | undefined,
  answers: Answers,
) => ({ name, run: (lc: Lifecycle) => short(ask(lc, op, d)), answers });

const TABLE = [
  row("review, nothing changed", "review", {}, ["yes", "yes", "yes", "no"]),
  row("review, a typo", "review", { bodyChanged: true }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
  row("review, another meaning", "review", { meaningChanged: true }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
  row("stamp of the body", "stamp", { bodyChanged: true }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
  row("review, a file of sources", "review", { files: ["sources"] }, [
    "yes",
    "yes",
    "yes",
    "no",
  ]),
  row(
    "link --add, what it rested on",
    "link-add",
    { key: "derived_from", target: "/d/decision.md" },
    ["yes", "yes", "yes", "no"],
  ),
  ...(["satisfies", "blocks", "changes"] as const).map((key) =>
    row(`link --add ${key}`, "link-add", { key, target: "/d/item.md" }, [
      "yes",
      "yes",
      "no",
      "no",
    ]),
  ),
  row(
    "link --remove",
    "link-remove",
    { key: "depends_on", target: "/d/item.md" },
    ["yes", "yes", "warns", "yes"],
  ),
  row("move in the directory", "move", { to: "/d/u.md" }, [
    "yes",
    "yes",
    "yes",
    "yes",
  ]),
  row("move out of the directory", "move", { to: "/e/t.md" }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
  row("set another key", "set", { key: "owner", value: "sato" }, [
    "yes",
    "yes",
    "yes",
    "yes",
  ]),
  row("set title", "set", { key: "title", value: "x" }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
  row("set sources, one more", "set", { key: "sources", value: ["x"] }, [
    "yes",
    "yes",
    "yes",
    "no",
  ]),
  row("set resource", "set", { key: "resource", value: "x.pdf" }, [
    "yes",
    "yes",
    "no",
    "no",
  ]),
];

describe("the table of ADR-134", () => {
  for (const { name, run, answers } of TABLE)
    test(name, () => {
      PHASES.forEach((states, i) => {
        for (const state of states)
          expect([state, run(of(STATES[state]))]).toEqual([
            state,
            answers[i] as string,
          ]);
      });
    });

  // Those that depend on the class as well, state by state.
  const by = (
    op: Operation,
    d: unknown,
    yes: State[],
    but: State[] = [],
    on: State[] = [],
  ) => {
    for (const state of Object.keys(STATES) as State[]) {
      const got = short(ask(of(STATES[state]), op, d as never));
      const want = yes.includes(state) ? "yes" : "no";
      expect([state, got]).toEqual([
        state,
        but.includes(state) ? "warns" : on.includes(state) ? "depends" : want,
      ]);
    }
  };

  test("link --add amends and supersedes, for a draft to be finalized", () => {
    const target = "/d/decision.md";
    by("link-add", { key: "amends", target }, ["record draft"]);
    by("link-add", { key: "supersedes", target }, ["record draft"]);
  });

  test("link --remove amends and supersedes, before a finalize", () => {
    const yes: State[] = [
      "draft",
      "updating",
      "cancelled",
      "record draft",
      "record cancelled draft",
    ];
    const target = "/d/decision.md";
    by("link-remove", { key: "amends", target }, yes);
    by("link-remove", { key: "supersedes", target }, yes);
  });

  test("set decision_state, before a finalize", () => {
    const yes: State[] = [
      "draft",
      "updating",
      "cancelled",
      "record draft",
      "record cancelled draft",
    ];
    by("set", { key: "decision_state", value: "accepted" }, yes);
  });

  test("the source of a snapshot is in use", () => {
    by("snapshot-source", undefined, ["updating"]);
  });

  test("what is replaced or amended is fixed", () => {
    by("supersede-target", undefined, ["fixed", "version fixed"]);
    by("amend-target", undefined, ["fixed", "version fixed"]);
  });

  // ER-009.
  test("a change of the state follows the graph", () => {
    const drafts: State[] = ["draft", "record draft", "version draft"];
    const fixed: State[] = ["fixed", "version fixed"];
    by("cancel", undefined, [...drafts, "updating", ...fixed, "ended"]);
    by("reopen-draft", undefined, [], ["cancelled"]);
    by(
      "unset-status",
      undefined,
      ["draft"],
      ["cancelled", "record cancelled draft"],
    );
    by("finalize", undefined, [], [], ["record draft", "version draft"]);
    by("revoke", undefined, [
      ...fixed,
      "record cancelled",
      "version cancelled",
    ]);
    // set of status is judged as the change of the state it is.
    for (const state of Object.keys(STATES) as State[]) {
      const lc = of(STATES[state]);
      for (const [value, op] of [
        ["deprecated", "cancel"],
        ["draft", "reopen-draft"],
        [undefined, "unset-status"],
      ] as const)
        expect(ask(lc, "set", { key: "status", value })).toEqual(ask(lc, op));
    }
  });
});

describe("the conditions", () => {
  const fixed = (more: Frontmatter, end: Frontmatter = {}): Docs => ({
    [T]: { ...record, ...fin(end), ...more },
  });

  test("a target is named from the bundle root, as link does", () => {
    const lc = of({
      [T]: item,
      "a.md": { ...item, depends_on: "/d/t.md" },
      "d/a.md": item,
      "d/x#1.md": item,
    });
    const add = (target: string) =>
      ask(lc, "link-add", { key: "depends_on", target });
    for (const name of ["a.md", "/a.md", "a"])
      expect(add(name).refusal?.code).toBe("dependency-cycle");
    for (const name of ["d/a", "/d/a.md", "d/x#1.md"])
      expect(short(add(name))).toBe("yes");
    expect(add("../a.md").refusal?.code).toBe("not-in-bundle");
  });

  test("a target whose phase cannot be told is refused", () => {
    const c0 = { ...record, amends: "/b.md", ...fin({ amends: "/b.md" }) };
    const lc = over({ [T]: item, "c.md": c0 }, ["b.md"]);
    const c = phaseOf(lc, "c.md");
    expect(c.ok).toBe(false);
    const add = ask(lc, "link-add", { key: "depends_on", target: "/c.md" });
    expect(add.refusal?.code).toBe(c.ok ? undefined : c.problem.code);
    expect(add.refusal?.message).toContain("fix b.md first");
  });

  test("a finalized version is not made again", () => {
    const d = { key: "derived_from", target: "/d/item.md" } as const;
    for (const op of ["link-add", "link-remove"] as const) {
      const fixed = ask(of(STATES["version fixed"]), op, d).refusal;
      expect(fixed?.message).toContain("make a new version");
      expect(
        ask(of(STATES["version draft"]), op, d).refusal?.message,
      ).toContain("with snapshot");
    }
  });

  // ER-006.
  test("what a fixed document rested on is no later than its finalize", () => {
    const add = (target: Frontmatter) =>
      short(
        ask(
          of({ ...STATES.fixed, "x.md": { type: "Meeting", ...target } }),
          "link-add",
          {
            key: "depends_on",
            target: "/x.md",
          },
        ),
      );
    expect(add({ created: stamp(DAY) })).toBe("yes");
    expect(add({ created: stamp(DAY + 1) })).toBe("warns");
    expect(add({})).toBe("warns");
    expect(add({ created: { by: "x", at: "?" } })).toBe("warns");
    // The first of the three that is there, whatever the others say.
    const late = { created: stamp(DAY + 5) };
    expect(add({ ...late, occurred_at: stamp(DAY - 1).at })).toBe("yes");
    expect(add({ ...late, ...fin({ agreed_at: stamp(3).at }) })).toBe("yes");
    const agreed = fin({ agreed_at: stamp(3).at });
    expect(add({ ...agreed, occurred_at: stamp(DAY + 2).at })).toBe("warns");
    // A date alone is compared as a date.
    expect(add({ occurred_at: "2026-01-10" })).toBe("yes");
    expect(add({ occurred_at: "2026-01-11" })).toBe("warns");
    // A day there is not is not known to be earlier.
    for (const day of ["2025-13-45", "2025-02-30", "2025-02-30T10:00:00Z"])
      expect(add({ occurred_at: day })).toBe("warns");
  });

  // ER-007.
  test("the file of a fixed resource is recorded once", () => {
    const files = ["resource"] as const;
    const with_ = (more: Frontmatter) =>
      short(
        ask(of(fixed({ resource: "x.pdf", ...more })), "review", { files }),
      );
    expect(with_({})).toBe("yes");
    expect(with_({ resource_sha256: "a".repeat(64) })).toBe("no");
    // Those tell of the original, not of the file resource names (ADR-146).
    const sha256 = "a".repeat(64);
    expect(with_({ snapshot: { sha256 } })).toBe("yes");
    expect(with_(fin({ file: { name: "x.pdf", sha256 } }))).toBe("yes");
  });

  // ER-008.
  test("a stamp of the frontmatter alone, while the record holds", () => {
    const only = { bodyChanged: false };
    const run = (docs: Docs) => {
      const lc = of(docs);
      // A review records the same, so it is refused for the same.
      if (ask(lc, "stamp", only).verdict === "refused")
        expect(short(ask(lc, "review", {}))).toBe("no");
      else expect(short(ask(lc, "review", {}))).toBe("yes");
      return [short(ask(lc, "stamp")), short(ask(lc, "stamp", only))];
    };
    const a = "/d/decision.md";
    expect(run(fixed({}))).toEqual(["depends", "warns"]);
    expect(run(fixed({ amends: a }, { amends: a }))).toEqual([
      "depends",
      "warns",
    ]);
    expect(run(fixed({ amends: ["decision.md"] }, { amends: a }))).toEqual([
      "depends",
      "warns",
    ]);
    expect(run(fixed({ amends: a }))).toEqual(["no", "no"]);
    expect(run(fixed({}, { supersedes: a }))).toEqual(["no", "no"]);
    const gone = fixed({ amends: "gone.md" }, { amends: "/gone.md" });
    expect(run(gone)).toEqual(["no", "no"]);
    // The same documents, however they are written; what is no path is none.
    const twice = ["/d/decision.md", "decision"];
    const same = fixed({ supersedes: twice }, { supersedes: a });
    expect(run(same)).toEqual(["depends", "warns"]);
    const lost = fixed({ supersedes: "/d/gone" }, { supersedes: "/d/gone.md" });
    expect(run(lost)).toEqual(["depends", "warns"]);
    for (const value of ["", "https://x.example/a", 3])
      expect(run(fixed({ amends: value }))).toEqual(["depends", "warns"]);
    const living = of({ [T]: { ...item, ...fin(), supersedes: a } });
    for (const op of ["review", "stamp"] as const)
      expect(ask(living, op).refusal?.message).toContain(
        "take out its finalized",
      );
    const rejected = { decision_state: "rejected", amends: a };
    expect(run(fixed(rejected))).toEqual(["depends", "warns"]);
    expect(run(STATES.revoked)).toEqual(["no", "no"]);
  });

  test("the sources of a fixed document only gain entries", () => {
    const a = { title: "a", resource: "a.pdf" };
    const run = (value: unknown) =>
      short(
        ask(of(fixed({ sources: [a, "b"] })), "set", { key: "sources", value }),
      );
    expect(run([{ resource: "a.pdf", title: "a" }, "b", "c"])).toBe("yes");
    expect(run(["b"])).toBe("no");
    const twice = of(fixed({ sources: ["b", "b"] }));
    const once = { key: "sources", value: ["b"] };
    expect(short(ask(twice, "set", once))).toBe("no");
    expect(run([{ ...a, title: "z" }, "b"])).toBe("no");
    expect(run(undefined)).toBe("no");
  });

  test("a value that names nothing does not keep it from being replaced", () => {
    const lc = of({ [T]: { ...record, ...fin(), amends: [] } });
    expect(short(ask(lc, "supersede-target"))).toBe("yes");
  });

  // ADR-136.
  test("what was decided is asked for in the command", () => {
    const finalize = (type: string) =>
      ask(of({ [T]: { type } }), "unset-status").refusal?.command;
    for (const type of ["Decision", "Approval"])
      expect(finalize(type)).toContain("finalize d/t.md --decision-state <");
    expect(finalize("Meeting")).toContain("finalize d/t.md --by");
    const d = { key: "decision_state", value: "approved" };
    expect(ask(of({ [T]: request }), "set", d).refusal?.command).toContain(
      "decide d/t.md --decision-state approved --by",
    );
  });

  // ER-010.
  test("a version is changed through what it was made from", () => {
    for (const state of [
      "version draft",
      "version fixed",
      "version cancelled",
    ] as const) {
      const lc = of(STATES[state]);
      const to = { key: "derived_from", target: "/d/item.md" } as const;
      expect(short(ask(lc, "link-add", to))).toBe("no");
      expect(short(ask(lc, "link-remove", to))).toBe("no");
    }
    const draft = of(STATES["version draft"]);
    expect(short(ask(draft, "review", {}))).toBe("no");
    expect(short(ask(draft, "stamp", { bodyChanged: false }))).toBe("no");
    for (const key of ["title", "sources", "resource"])
      expect(short(ask(draft, "set", { key, value: "x" }))).toBe("no");
    expect(short(ask(draft, "set", { key: "owner", value: "x" }))).toBe("yes");
    expect(short(ask(of(STATES["version fixed"]), "review", {}))).toBe("yes");
  });

  test("only amends names a version", () => {
    const run = (docs: Docs, key: Details["link-add"]["key"]) =>
      short(ask(of(docs), "link-add", { key, target: "/d/version.md" }));
    for (const state of ["updating", "record draft", "fixed"] as const)
      expect(run(STATES[state], "depends_on")).toBe("no");
    expect(run(STATES["record draft"], "amends")).toBe("yes");
    expect(run(STATES["record draft"], "supersedes")).toBe("no");
  });

  // ADR-143.
  test("one document is amended at a time", () => {
    const lc = of({
      [T]: { ...record, ...amends },
      "d/b.md": { ...record, ...fin() },
    });
    const add = (target: string, key: "amends" | "supersedes" = "amends") =>
      ask(lc, "link-add", { key, target });
    expect(add("/d/b.md").refusal?.command).toContain(
      "link d/t.md --remove amends=/d/decision.md --by",
    );
    expect(short(add("/d/decision.md"))).toBe("yes");
    expect(short(add("/d/b.md", "supersedes"))).toBe("yes");
    // One that is not in the bundle counts as well.
    const command = (value: unknown) =>
      ask(of({ [T]: { ...record, amends: value } }), "link-add", {
        key: "amends",
        target: "/d/decision.md",
      }).refusal?.command;
    expect(command("/gone.md")).toContain("--remove amends=/gone.md ");
    expect(command("gone.md")).toContain("--remove amends=/d/gone.md ");
    // No link command finds what is no path: by hand.
    for (const value of ["", "https://x.example/a", 3])
      expect(command(value)).toBeNull();
  });

  test("a key that is not for set is not set, in any phase", () => {
    for (const docs of Object.values(STATES))
      for (const key of [
        "type",
        "state",
        "depends_on",
        "supersedes",
        "amends",
        "snapshot",
        "finalized",
        "moved",
        "decisions",
        "work_events",
        "origin",
        "superseded_by",
        "amended_by",
        "generated",
        "content_sha256",
      ])
        expect(ask(of(docs), "set", { key, value: "x" }).refusal?.code).toBe(
          "usage",
        );
  });

  test("a state left from format 2 may be taken out", () => {
    for (const docs of Object.values(STATES))
      expect(short(ask(of(docs), "set", { key: "state" }))).toBe("yes");
  });

  test("a key named as what every object has is a key as any", () => {
    const d = { key: "constructor", value: "x" };
    expect(short(ask(of(STATES.updating), "set", d))).toBe("yes");
  });

  test("no document depends on itself, by any key", () => {
    for (const state of ["updating", "record draft"] as const)
      for (const key of [
        "depends_on",
        "blocks",
        "changes",
        "amends",
      ] as const) {
        const j = ask(of(STATES[state]), "link-add", { key, target: T });
        expect(j.verdict).toBe("refused");
        const self = ask(of(STATES[state]), "link-add", {
          key,
          target: `/${T}`,
        });
        expect(self.refusal?.message).toContain("cannot depend on itself");
      }
    const j = ask(of(fixed({ created: stamp(1) })), "link-add", {
      key: "derived_from",
      target: `/${T}`,
    });
    expect(j.refusal?.code).toBe("dependency-cycle");
  });

  test("a status that says nothing may be written and taken out", () => {
    const set = (docs: Docs, value?: string) =>
      ask(of(docs), "set", { key: "status", value });
    for (const state of ["updating", "fixed"] as const) {
      expect(short(set(STATES[state], "stable"))).toBe("yes");
      const stable = { [T]: { ...STATES[state][T], status: "stable" } };
      expect(short(set(stable))).toBe("yes");
      expect(short(set(STATES[state]))).toBe("no");
    }
    expect(short(set(STATES.draft, "stable"))).toBe("yes");
    expect(short(set(STATES["record draft"], "stable"))).toBe("no");
    expect(short(set(STATES.cancelled, "stable"))).toBe("warns");
    // What is to be finalized is reopened by taking the status out alone.
    const again = set(STATES["record cancelled draft"], "stable");
    expect(again.refusal?.command).toContain("--unset status");
    expect(short(set(STATES["record cancelled"], "stable"))).toBe("no");
    expect(set(STATES.draft, "approved").refusal?.code).toBe("usage");
  });

  test("a finalized written by hand is no ground to revoke", () => {
    for (const more of [{}, off]) {
      const lc = of({ [T]: { ...item, ...fin(), ...more } });
      expect(ask(lc, "revoke").refusal?.message).toContain("by hand");
    }
  });

  test("a rejected or amending document is not replaced", () => {
    const run = (docs: Docs) =>
      (["supersede-target", "amend-target"] as const).map((o) =>
        short(ask(of(docs), o)),
      );
    expect(run(fixed({ decision_state: "rejected" }))).toEqual(["no", "no"]);
    const a = { amends: "/d/decision.md" };
    expect(run(fixed(a, a))).toEqual(["no", "yes"]);
  });

  // ER-010a.
  test("a change request is decided with decide alone", () => {
    const run = (more: Frontmatter) => {
      const lc = of({ [T]: { ...request, ...more } });
      const d = { key: "decision_state", value: "approved" };
      return [short(ask(lc, "decide")), short(ask(lc, "set", d))];
    };
    expect(run({})).toEqual(["yes", "no"]);
    expect(run({ status: "draft" })).toEqual(["yes", "no"]);
    expect(run(off)).toEqual(["no", "no"]);
    expect(short(ask(of(STATES.updating), "decide"))).toBe("no");
    // Told before it is reopened as well.
    const d = { key: "decision_state", value: "approved" };
    const cancelled = of({ [T]: { ...request, ...off } });
    expect(ask(cancelled, "set", d).refusal?.message).toMatch(
      /written by decide alone; reopen it first/,
    );
    // A version is approved with its finalize.
    expect(run({ snapshot: {} })).toEqual(["no", "no"]);
  });
});

// Every detail tried on every state, for what holds of all of them.
const TRIES: { [O in Operation]?: Details[O][] } = {
  review: [
    {},
    { bodyChanged: true },
    { frontmatterChanged: true },
    { meaningChanged: true },
    { files: ["resource"] },
    { files: ["sources"] },
  ],
  stamp: [{ bodyChanged: true }, { bodyChanged: false }],
  "link-add": (
    [
      "depends_on",
      "derived_from",
      "satisfies",
      "blocks",
      "changes",
      "supersedes",
      "amends",
    ] as const
  ).flatMap((key) =>
    [...Object.keys(OTHERS), "none.md"].map((t) => ({ key, target: `/${t}` })),
  ),
  "link-remove": (["depends_on", "supersedes", "amends"] as const).map(
    (key) => ({ key, target: "/d/decision.md" }),
  ),
  set: [
    { key: "title", value: "x" },
    { key: "sources", value: ["x"] },
    { key: "sources" },
    { key: "resource", value: "x" },
    { key: "decision_state", value: "approved" },
    { key: "owner", value: "x" },
  ],
  move: [{ to: "/d/u.md" }, { to: "/e/u.md" }],
};
const EVERY: Docs[] = [
  ...Object.values(STATES),
  { [T]: request },
  { [T]: { ...request, ...off } },
  { [T]: { ...request, ...fin() } },
  { [T]: { ...request, snapshot: {} } },
  { [T]: { ...version, ...off } },
  { [T]: { ...item, status: "draft", supersedes: "/d/item.md" } },
  { [T]: { ...record, ...amends } },
  { [T]: { ...record, ...amends, ...fin(amends) } },
  { [T]: { ...record, resource: "x", resource_sha256: "y", ...fin() } },
  { [T]: { ...record, decision_state: "rejected", ...fin() } },
  { [T]: { ...record, ...amends, ...fin() } },
  // finalized by hand, in a type that is not.
  { [T]: { ...item, ...fin() } },
  { [T]: { ...item, ...fin(), ...off } },
  // Not to be told.
  { [T]: { ...record, finalized: "x" } },
  { [T]: { ...item, superseded_by: "/d/item.md" } },
  {
    [T]: { ...item, depends_on: "/x.md" },
    "x.md": { ...item, depends_on: `/${T}` },
  },
];

describe("every answer", () => {
  test("the list says what judge() does without details", () => {
    for (const docs of EVERY) {
      const lc = of(docs);
      const list = actionsOf(lc, T);
      expect(Object.keys(list)).toEqual([...OPERATIONS]);
      for (const op of OPERATIONS) expect(list[op]).toEqual(judge(lc, T, op));
    }
  });

  test("the list promises no more and no less than the details give", () => {
    for (const docs of EVERY) {
      const lc = of(docs);
      for (const [op, tries] of Object.entries(TRIES)) {
        const whole = ask(lc, op as Operation).verdict;
        const each = tries.map(
          (d) => ask(lc, op as Operation, d as never).verdict,
        );
        const at = JSON.stringify([docs[T], op, whole]);
        expect(each).not.toContain("conditional");
        // Nothing in a list of what can be done is refused for the phase.
        if (whole === "allowed")
          expect([at, each.includes("refused")]).toEqual([at, false]);
        else if (whole === "refused")
          expect([at, each.includes("allowed")]).toEqual([at, false]);
        else expect([at, each.includes("allowed")]).toEqual([at, true]);
      }
    }
  });

  test("the list names each key that set refuses", () => {
    const named = new Set<string>();
    for (const docs of EVERY) {
      const lc = of(docs);
      if (!phaseOf(lc, T).ok) continue;
      const whole = ask(lc, "set").conditions.join("; ");
      for (const d of TRIES.set ?? []) {
        if (ask(lc, "set", d).verdict !== "refused") continue;
        expect([docs[T], whole]).toEqual([
          docs[T],
          expect.stringMatching(new RegExp(`\\b${d.key}\\b`)),
        ]);
        named.add(d.key);
      }
    }
    expect(named.size).toBe(4);
  });

  test("the list tells what a person confirms or loses", () => {
    let told = 0;
    for (const docs of EVERY) {
      const lc = of(docs);
      for (const [op, tries] of Object.entries(TRIES)) {
        // Those of link --add name the document.
        if (op === "link-add") continue;
        const whole = ask(lc, op as Operation).conditions;
        for (const d of tries)
          for (const c of ask(lc, op as Operation, d as never).conditions) {
            expect(whole).toContain(c);
            told++;
          }
      }
    }
    expect(told).toBeGreaterThan(10);
  });

  test("a refusal gives why, the phase and what to do", () => {
    const codes = new Set<string>();
    for (const docs of EVERY) {
      const lc = of(docs);
      const p = phaseOf(lc, T);
      for (const op of OPERATIONS)
        for (const d of [undefined, ...(TRIES[op] ?? [])]) {
          const j = ask(lc, op, d as never);
          expect(j.phase).toBe(p.ok ? p.phase : undefined);
          expect(j.reason).toBe(p.ok ? p.reason : undefined);
          expect(j.refusal !== undefined).toBe(j.verdict === "refused");
          if (j.refusal === undefined) continue;
          codes.add(j.refusal.code);
          expect(j.refusal.path).toBe(T);
          expect(j.refusal.message).toMatch(/^\S+: .+; \S.+$/);
          if (j.refusal.command !== null)
            // What came later is revoked first, and that is another document.
            expect(j.refusal.command).toMatch(
              /^adaptrace (\S+ d\/t\.md|revoke \S+) /,
            );
        }
    }
    expect([...codes].sort()).toEqual([
      "dependency-cycle",
      "not-in-bundle",
      "phase-ask-person",
      "phase-fix-by-hand",
      "phase-not-allowed",
      "phase-nothing-to-do",
      "record-to-fix",
    ]);
  });

  // The code tells what kind of thing to do next (ADR-148).
  const KINDS: [string, State | Docs, Operation, unknown, string][] = [
    // One command, or another document to name.
    [
      "reopen a decision",
      "record cancelled draft",
      "review",
      {},
      "not-allowed",
    ],
    ["what replaced it", "superseded", "review", {}, "not-allowed"],
    ["finalize it", "record draft", "unset-status", undefined, "not-allowed"],
    ["cancel, not revoke", "record draft", "revoke", undefined, "not-allowed"],
    ["make it from others", "version draft", "review", {}, "not-allowed"],
    [
      "use decide",
      { [T]: request },
      "set",
      { key: "decision_state", value: "approved" },
      "not-allowed",
    ],
    // Ways a person chooses among.
    ["draft or approved", "cancelled", "review", {}, "ask-person"],
    ["replace or amend", "fixed", "stamp", { bodyChanged: true }, "ask-person"],
    ["a new version", "version fixed", "link-remove", undefined, "ask-person"],
    [
      "edit or finalize",
      "record draft",
      "amend-target",
      undefined,
      "ask-person",
    ],
    [
      "its title or the rest",
      "fixed",
      "review",
      { frontmatterChanged: true },
      "ask-person",
    ],
    ["leave or cancel it", "ended", "revoke", undefined, "ask-person"],
    // A file or a record to put right.
    [
      "the file of its resource",
      { [T]: { ...record, ...fin(), resource_sha256: "0" } },
      "review",
      { files: ["resource"] },
      "fix-by-hand",
    ],
    [
      "supersedes as finalized",
      { [T]: { ...record, ...fin({ supersedes: "/d/decision.md" }) } },
      "stamp",
      { bodyChanged: false },
      "fix-by-hand",
    ],
    [
      "finalized where there is none",
      { [T]: { ...item, ...fin() } },
      "revoke",
      undefined,
      "fix-by-hand",
    ],
    // It is so already.
    ["cancelled", "superseded", "cancel", undefined, "nothing-to-do"],
    ["finalized", "fixed", "finalize", undefined, "nothing-to-do"],
    ["a draft", "draft", "reopen-draft", undefined, "nothing-to-do"],
    ["no status", "updating", "unset-status", undefined, "nothing-to-do"],
    ["revoked", "revoked", "revoke", undefined, "nothing-to-do"],
    ["never finalized", "cancelled", "revoke", undefined, "nothing-to-do"],
  ];
  test.each(KINDS)("the code tells what to do: %s", (_, docs, op, d, kind) => {
    const lc = of(typeof docs === "string" ? STATES[docs] : docs);
    const { refusal } = ask(lc, op, d as never);
    expect(refusal?.code as string).toBe(`phase-${kind}`);
    expect(refusal?.action as string).toBe(
      kind === "not-allowed" ? "fix-command" : kind,
    );
  });

  test("a command is given only where it is all there is to do", () => {
    for (const docs of EVERY) {
      const lc = of(docs);
      for (const op of OPERATIONS)
        for (const d of [undefined, ...(TRIES[op] ?? [])]) {
          const { refusal } = ask(lc, op, d as never);
          if (refusal == null || refusal.action === "fix-command") continue;
          expect([refusal.message, refusal.command]).toEqual([
            refusal.message,
            null,
          ]);
        }
    }
  });

  // What a command given would do is judged as well, and it has to help: a
  // document reopened to be told no again was better left alone.
  test("a command given can be run, and leads on", () => {
    const seen = new Set<string>();
    for (const docs of EVERY) {
      const lc = of(docs);
      const reopened = of({ ...docs, [T]: { ...docs[T], status: undefined } });
      for (const op of OPERATIONS)
        for (const d of [undefined, ...(TRIES[op] ?? [])]) {
          const command = ask(lc, op, d as never).refusal?.command;
          if (command == null) continue;
          const at = JSON.stringify([docs[T], op, d, command]);
          const next = command.includes("--unset status")
            ? "unset-status"
            : command.includes("status=deprecated")
              ? "cancel"
              : command.includes("link d/t.md --remove")
                ? "link-remove"
                : (command.split(" ")[1] as Operation);
          seen.add(next);
          const [, , on = T] = command.split(" ");
          if (on !== T) {
            expect([at, judge(lc, on, next).verdict]).toEqual([at, "allowed"]);
            continue;
          }
          expect([at, ask(lc, next).verdict]).not.toEqual([at, "refused"]);
          const p = phaseOf(lc, T);
          // What was asked in detail may have another reason to be refused.
          if (d !== undefined || !p.ok || p.phase !== "retired") continue;
          // There the command does all that was asked.
          if (op === "reopen-draft" || next !== "unset-status") continue;
          expect([at, ask(reopened, op).verdict]).not.toEqual([at, "refused"]);
        }
    }
    expect([...seen].sort()).toEqual([
      "cancel",
      "decide",
      "finalize",
      "link-remove",
      "revoke",
      "unset-status",
    ]);
  });

  test("nothing is done to a document that cannot be told", () => {
    const lc = lifecycleOf(
      of(STATES.updating).bundle,
      { ok: false, message: "adaptrace.yml: no" },
      { ok: true, value: new Map() },
    );
    for (const j of Object.values(actionsOf(lc, T))) {
      expect(j.refusal?.code).toBe("invalid-config");
      expect(j.refusal?.message).toContain("fix adaptrace.yml first");
    }
  });

  test("no advice is given that the state does not allow", () => {
    for (const docs of EVERY) {
      const lc = of(docs);
      const p = phaseOf(lc, T);
      if (!p.ok) continue;
      const own = docs[T] ?? {};
      for (const op of OPERATIONS)
        for (const d of [undefined, ...(TRIES[op] ?? [])]) {
          const message = ask(lc, op, d as never).refusal?.message ?? "";
          const at = [own, op, d, message];
          // Of the document itself: "edit d/item.md itself" is of another.
          const edits = /; (edit it|make a version of it)/.test(message);
          const editable =
            !p.version && (p.phase === "draft" || p.phase === "updating");
          if (edits) expect([...at, editable]).toEqual([...at, true]);
          expect(message).not.toContain("adaptrace supersede");
        }
    }
  });

  test("one that ended is cancelled before it is revoked", () => {
    const old = { ...record, ...fin() };
    const n = { ...record, ...fin({ supersedes: "/d/t.md", amends: "/x.md" }) };
    const y = { ...record, ...fin({ supersedes: "/x.md" }) };
    const lc = of({ [T]: old, "x.md": old, "n.md": n, "y.md": y });
    expect(revokeSteps(lc, laterThan(lc, T))).toEqual([
      { path: "n.md", cancel: true },
    ]);
    const { refusal } = ask(lc, "revoke");
    expect(refusal?.message).toContain("cancel n.md first");
    expect(refusal?.command).toContain("adaptrace set n.md --set status=");
  });

  test("what came later is told in the order to revoke it", () => {
    const old = { ...record, ...fin() };
    const acts = (key: string, to: string, more: Frontmatter = {}) => ({
      ...record,
      ...fin({ [key]: to }),
      ...more,
    });
    const cases: [Docs, string[]][] = [
      [{ [T]: old }, []],
      [{ [T]: old, "a.md": acts("amends", "/d/t.md") }, ["a.md"]],
      // Each is in force again once the one before it is revoked.
      [
        {
          [T]: old,
          "a.md": acts("amends", "/d/t.md"),
          "b.md": acts("amends", "/a.md"),
          "n.md": acts("supersedes", "/d/t.md"),
        },
        ["n.md", "b.md", "a.md"],
      ],
      // Without effect: cancelled, or ended with the one a person cancelled.
      [{ [T]: old, "a.md": acts("amends", "/d/t.md", off) }, []],
      [{ [T]: { ...old, ...off }, "a.md": acts("amends", "/d/t.md") }, []],
      [
        {
          [T]: { ...old, ...off },
          "a.md": acts("amends", "/d/t.md"),
          "n.md": acts("supersedes", "/d/t.md"),
        },
        ["n.md"],
      ],
      // Cancelled, it does not come back with the document.
      [
        {
          [T]: old,
          "a.md": acts("amends", "/d/t.md", off),
          "n.md": acts("supersedes", "/d/t.md"),
        },
        ["n.md"],
      ],
      // What amends one that is retired with another is not in force, and
      // is not once that one is cancelled and revoked.
      [
        {
          [T]: old,
          "p.md": { ...old, ...off },
          "n.md": {
            ...record,
            ...fin({ supersedes: "/d/t.md", amends: "/p.md" }),
          },
          "m.md": acts("amends", "/n.md"),
        },
        ["n.md"],
      ],
      // Edited by hand: an amendment that was replaced comes back only when
      // what replaced it is to be revoked as well.
      [
        {
          [T]: old,
          "a.md": acts("amends", "/d/t.md"),
          "z.md": {
            ...record,
            ...fin({ supersedes: "/a.md", amends: "/d/t.md" }),
          },
        },
        ["z.md", "a.md"],
      ],
      // In a ring, neither waits for the other.
      [
        {
          [T]: { ...record, ...fin({ supersedes: "/a.md" }) },
          "a.md": acts("amends", "/d/t.md"),
        },
        [],
      ],
      [
        {
          [T]: old,
          "a.md": acts("amends", "/d/t.md"),
          "n.md": acts("supersedes", "/d/t.md"),
          "z.md": acts("supersedes", "/a.md"),
        },
        ["n.md"],
      ],
    ];
    for (const [docs, order] of cases) {
      const lc = of(docs);
      expect(laterThan(lc, T)).toEqual(order);
      const { refusal, verdict } = ask(lc, "revoke");
      expect(verdict).toBe(order.length === 0 ? "allowed" : "refused");
      expect(refusal?.command?.split(" ")[2]).toBe(
        order.length === 1 ? order[0] : undefined,
      );
    }
  });

  test("what to do instead fits the state", () => {
    const say = (docs: Docs) =>
      ask(of(docs), "review", { meaningChanged: true }).refusal;
    expect(say(STATES.fixed)?.message).toContain("supersedes it, or amends");
    expect(say(STATES.superseded)?.message).toContain("replaced it, n.md");
    // The end of the chain, for the one before it is replaced as well.
    const chain = of({
      ...STATES.superseded,
      "o.md": { ...record, ...fin({ supersedes: "/n.md" }) },
    });
    expect(ask(chain, "stamp").refusal?.message).toContain("replaced it, o.md");
    expect(ask(chain, "revoke").refusal?.message).toContain(
      "revoke these first, in this order: o.md, n.md",
    );
    // One that was never finalized is not revoked, whatever replaced it.
    const never = of({ ...STATES.superseded, [T]: record });
    expect(ask(never, "revoke").refusal?.message).toContain("never finalized");
    const changed = { frontmatterChanged: true };
    const later = ask(of(STATES.fixed), "review", changed).refusal;
    // No command does the first of the two steps.
    expect(later?.command).toBeNull();
    expect(later?.message).toContain("put its title back");
    // Without a status a requirement is approved: a person says which.
    expect(say(STATES.cancelled)?.command).toBeNull();
    expect(say(STATES.cancelled)?.message).toContain("status=draft as a draft");
    const again = ask(of(STATES["record cancelled draft"]), "review", {});
    expect(again.refusal?.command).toContain("--unset status");
    expect(say(STATES["version fixed"])?.message).toContain("a new version");
    // Not what its finalized says: the same advice as stamp gives.
    const strayed = of({ [T]: { ...record, ...amends, ...fin() } });
    const out = { key: "amends", target: "/d/decision.md" } as const;
    expect(ask(strayed, "link-remove", out).refusal?.message).toBe(
      ask(strayed, "stamp").refusal?.message as string,
    );
    const own = { ...record, ...amends, ...fin(amends) };
    expect(say({ [T]: own })?.message).toContain("document that amends it");
    const living = ask(of(STATES.updating), "link-add", {
      key: "supersedes",
      target: "/d/decision.md",
    });
    expect(living.refusal?.message).not.toContain("edit d/decision.md");
    expect(
      ask(of(STATES.updating), "supersede-target").refusal?.message,
    ).toContain("edit it as it is");
  });
});

describe("a cycle", () => {
  const on = (...at: string[]) => ({
    ...item,
    depends_on: at.map((p) => `/${p}`),
  });
  const add = (
    docs: Docs,
    target: string,
    key: Details["link-add"]["key"] = "depends_on",
  ) => judge(over(docs), "a.md", "link-add", { key, target: `/${target}` });

  test("is shown by its shortest way, and what can be taken out", () => {
    const docs = {
      "a.md": item,
      "b.md": on("a.md"),
      "c.md": { ...item, satisfies: "/b.md", derived_from: "/b.md" },
      "d.md": on("a.md", "c.md"),
      "z.md": on("a.md"),
      "y.md": on("a.md"),
      "x.md": on("z.md", "y.md"),
    };
    const j = add(docs, "c.md");
    expect(j.refusal?.code).toBe("dependency-cycle");
    expect(j.cycle).toEqual({
      path: ["a.md", "c.md", "b.md", "a.md"],
      removable: [
        { path: "c.md", key: "derived_from", target: "b.md" },
        { path: "c.md", key: "satisfies", target: "b.md" },
        { path: "b.md", key: "depends_on", target: "a.md" },
      ],
    });
    expect(add(docs, "d.md").cycle?.path).toEqual(["a.md", "d.md", "a.md"]);
    expect(add(docs, "x.md").cycle?.path).toEqual([
      "a.md",
      "x.md",
      "y.md",
      "a.md",
    ]);
    expect(add(docs, "a.md").cycle).toEqual({
      path: ["a.md", "a.md"],
      removable: [],
    });
    expect(add({ ...docs, "c.md": item }, "c.md").verdict).toBe("allowed");
  });

  test("goes along what is depended on only", () => {
    const docs = { "a.md": item, "b.md": on("a.md") };
    for (const key of ["blocks", "changes"] as const)
      expect(add(docs, "b.md", key).verdict).toBe("allowed");
    for (const key of ["blocks", "changes", "supersedes"])
      expect(
        add({ "a.md": item, "b.md": { ...item, [key]: "/a.md" } }, "b.md")
          .verdict,
      ).toBe("allowed");
  });

  // Written by hand: no command names a draft in amends, or a version so.
  test("goes through amends, and offers only what can be taken out", () => {
    const amending = { ...record, amends: "/a.md" };
    const docs = { "a.md": item, "b.md": amending };
    expect(add(docs, "b.md").cycle?.removable).toEqual([
      { path: "b.md", key: "amends", target: "a.md" },
    ]);
    const made = { ...version, derived_from: "/a.md" };
    const through = { "a.md": item, "c.md": on("v.md"), "v.md": made };
    expect(add(through, "c.md").cycle).toEqual({
      path: ["a.md", "c.md", "v.md", "a.md"],
      removable: [{ path: "c.md", key: "depends_on", target: "v.md" }],
    });
  });

  test("names every key of a step, and not the step to be added", () => {
    const docs = {
      "a.md": { ...item, satisfies: "/c.md" },
      "b.md": on("a.md"),
      "c.md": { ...item, satisfies: "/b.md", derived_from: "/b.md" },
    };
    const j = add(docs, "c.md");
    expect(j.refusal?.message).toContain(
      "take out with link --remove derived_from and satisfies /b.md of c.md, or depends_on /a.md of b.md",
    );
    expect(j.cycle?.removable.map((r) => r.path)).not.toContain("a.md");
    // Each of the two is enough.
    expect(add({ ...docs, "c.md": item }, "c.md").verdict).toBe("allowed");
    expect(add({ ...docs, "b.md": item }, "c.md").verdict).toBe("allowed");
  });

  test("does not go through what is fixed or retired", () => {
    for (const b of [
      { ...record, ...fin(), depends_on: "/a.md" },
      { ...on("a.md"), ...off },
    ])
      expect(add({ "a.md": item, "b.md": b }, "b.md").verdict).toBe("allowed");
  });

  test("stops a reopening, and never a removal", () => {
    const docs = { "a.md": { ...on("b.md"), ...off }, "b.md": on("a.md") };
    const lc = over(docs);
    for (const op of ["reopen-draft", "unset-status"] as const) {
      const j = judge(lc, "a.md", op);
      expect(j.refusal?.code).toBe("dependency-cycle");
      expect(j.cycle?.removable).toEqual([
        { path: "a.md", key: "depends_on", target: "b.md" },
        { path: "b.md", key: "depends_on", target: "a.md" },
      ]);
    }
    const both = over({ "a.md": on("b.md"), "b.md": on("a.md") });
    const out = { key: "depends_on", target: "/b.md" } as const;
    expect(judge(both, "a.md", "link-remove", out).verdict).toBe("allowed");
    // Already in one: it is taken apart first.
    expect(
      add({ ...docs, "a.md": on("b.md"), "c.md": item }, "c.md").cycle?.path,
    ).toEqual(["a.md", "b.md", "a.md"]);
  });
});

test("a version is finalized and revoked by a later version alone", () => {
  for (const [state, op] of [
    ["version draft", "finalize"],
    ["version fixed", "revoke"],
  ] as const) {
    const lc = of(STATES[state]);
    // The rules let it; only the command is not there.
    expect(judge(lc, T, op).verdict).not.toBe("refused");
    const { verdict, refusal } = judgeNow(lc, T, op);
    expect(verdict).toBe("refused");
    expect(refusal?.message).toContain("this version of Adaptrace does not");
  }
  // Every other answer is that of the rules.
  for (const docs of Object.values(STATES)) {
    const lc = of(docs);
    for (const op of OPERATIONS) {
      if (lc.facts.get(T)?.version && ["finalize", "revoke"].includes(op))
        continue;
      expect(judgeNow(lc, T, op)).toEqual(judge(lc, T, op));
    }
  }
});
