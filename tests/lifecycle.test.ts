import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Bundle, withFiles } from "../src/core/bundle";
import { readDecisionStates, readRecordTypes } from "../src/core/config";
import {
  type Frontmatter,
  parseDocument,
  serializeDocument,
} from "../src/core/frontmatter";
import { V1 } from "../src/core/hash";
import {
  amendedBy,
  copiesOf,
  destinationOf,
  type Lifecycle,
  lifecycleOf,
  phaseOf,
  standingOf,
  withCopies,
} from "../src/core/lifecycle";
import {
  entryOf,
  lookOf,
  needsReview,
  readEntry,
  reviewStateOf,
  type Since,
  writeLooks,
} from "../src/core/look";
import { ownOf } from "../src/core/version";

// What the model (tests/model/agree.test.ts) does not reach: documents
// written by hand or merged, settings, and the reasons given.

const root = mkdtempSync(join(tmpdir(), "lifecycle-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

type Docs = Record<string, Frontmatter | string>;
const HASH = `v2:${"0123abcd".repeat(8)}`;
const stamp = (n: number) => ({
  by: "human:sato",
  at: `2026-01-01T00:00:${String(n).padStart(2, "0")}Z`,
});
const recorded = (n = 0) => ({
  generated: stamp(n),
  content_sha256: { frontmatter: HASH, body: HASH },
});
const finalized = (more: Frontmatter = {}) => ({
  finalized: { ...stamp(0), ...more },
});
const item = (more: Frontmatter = {}) => ({
  type: "Requirement",
  ...recorded(),
  ...more,
});
const task = (more: Frontmatter = {}) => ({
  type: "Task",
  ...recorded(),
  ...more,
});
const decision = (more: Frontmatter = {}, end: Frontmatter = {}) => ({
  type: "Decision",
  ...recorded(),
  ...finalized(end),
  ...more,
});

function of(docs: Docs, config = ""): Lifecycle {
  writeFileSync(join(root, "adaptrace.yml"), `format: 3\n${config}`);
  const empty: Bundle = {
    root,
    concepts: new Map(),
    reserved: [],
    invalid: [],
    files: new Set(),
    texts: new Map(),
  };
  const files = Object.entries(docs).map(([path, d]) => ({
    path,
    text: typeof d === "string" ? d : serializeDocument(d, "text\n"),
  }));
  return lifecycleOf(
    withFiles(empty, files),
    readRecordTypes(root),
    readDecisionStates(root),
  );
}
// The phase, with the reason of a retired one; or the code of the problem.
function phase(lc: Lifecycle, path: string): string {
  const p = phaseOf(lc, path);
  if (!p.ok) return p.problem.code;
  return p.reason === undefined ? p.phase : `${p.phase}: ${p.reason}`;
}

// `docs` with everything `path` depends on recorded as it looks now.
function reviewed(
  docs: Docs,
  path: string,
  config = "",
  lc = of(docs, config),
): Docs {
  const fm = docs[path] as Frontmatter;
  const own = ownOf(fm);
  const seen = Object.fromEntries(
    reviewStateOf(lc, path).flatMap((s) => {
      const told = lookOf(lc, s.target, path, s.through.length > 1);
      // What cannot be told gets no entry.
      const entry = told.ok ? entryOf(told.look, own) : null;
      return entry === null ? [] : [[`/${s.target}`, entry]];
    }),
  );
  const { dependency_versions: _, ...rest } = fm;
  return {
    ...docs,
    [path]:
      Object.keys(seen).length === 0
        ? rest
        : { ...rest, dependency_versions: seen },
  };
}
// What is to review in `path`, by dependency.
function since(docs: Docs, path: string, config = "") {
  return Object.fromEntries(
    reviewStateOf(of(docs, config), path)
      .filter((s) => s.state !== "same")
      .map((s) => [s.target, s.state === "changed" ? s.since : s.state]),
  );
}

describe("the phase", () => {
  const cases: [string, Frontmatter, string][] = [
    ["a decision without finalized", { type: "Decision" }, "draft"],
    [
      "a decision with another status",
      { type: "Decision", status: "stable" },
      "draft",
    ],
    ["a requirement", { type: "Requirement" }, "updating"],
    ["a draft requirement", { type: "Requirement", status: "draft" }, "draft"],
    ["a task that is done", { type: "Task", state: "done" }, "updating"],
    [
      "a cancelled task",
      { type: "Task", status: "deprecated" },
      "retired: cancelled",
    ],
    ["a finalized decision", decision(), "fixed"],
    [
      "a decision cancelled before",
      { type: "Decision", status: "deprecated" },
      "retired: cancelled-draft",
    ],
    [
      "a decision cancelled after",
      decision({ status: "deprecated" }),
      "retired: cancelled",
    ],
    [
      "a revoked one, cancelled as well",
      decision({ status: "deprecated" }, { revoked: stamp(1) }),
      "retired: revoked",
    ],
    [
      "a version not finalized",
      { type: "Requirement", snapshot: { version: "v1" } },
      "draft",
    ],
    ["a rejected decision", decision({ decision_state: "rejected" }), "fixed"],
    [
      "a copy with nothing it is a copy of",
      decision({ status: "deprecated", superseded_by: "/gone.md" }),
      "fixed",
    ],
  ];
  for (const [name, fm, want] of cases)
    test(name, () => expect(phase(of({ "a.md": fm }), "a.md")).toBe(want));

  test("tells the class and whether it is a version", () => {
    const lc = of({
      "a.md": decision(),
      "i.md": item(),
      "v.md": item({ snapshot: { version: "v1" } }),
    });
    expect(phaseOf(lc, "a.md")).toMatchObject({
      class: "record",
      version: false,
    });
    expect(phaseOf(lc, "i.md")).toMatchObject({
      class: "living",
      version: false,
    });
    expect(phaseOf(lc, "v.md")).toMatchObject({
      class: "record",
      version: true,
    });
  });

  test("a replacement counts without its copy, and only once finalized", () => {
    const b = { type: "Decision", supersedes: "/a.md" };
    expect(phase(of({ "a.md": decision(), "b.md": b }), "a.md")).toBe("fixed");
    const done = { ...b, ...finalized({ supersedes: "/a.md" }) };
    const lc = of({ "a.md": decision(), "b.md": done });
    expect(phase(lc, "a.md")).toBe("retired: superseded");
  });

  test("an amendment ends with what it amends, all the way down", () => {
    const docs = {
      "a.md": decision({ status: "deprecated" }),
      "b.md": decision({}, { amends: "/a.md" }),
      "c.md": decision({}, { amends: "/b.md" }),
    };
    expect(phase(of(docs), "c.md")).toBe("retired: ended");
    expect(phase(of({ ...docs, "a.md": decision() }), "c.md")).toBe("fixed");
  });
});

describe("documents no command makes", () => {
  test("two replace one: the first by path, whatever the order read", () => {
    const by = (old: string) => decision({}, { supersedes: old });
    const docs = {
      "a.md": decision(),
      "c.md": by("/a.md"),
      "b.md": by("/a.md"),
    };
    for (const d of [docs, Object.fromEntries(Object.entries(docs).reverse())])
      expect(destinationOf(of(d), "a.md", "t.md")).toBe("b.md");
  });

  test("several made into one all lead to it, and all come back", () => {
    const into = (more: Frontmatter = {}) =>
      decision({}, { supersedes: ["/a.md", "/c.md"], ...more });
    const old = { "a.md": decision(), "c.md": decision() };
    const lc = of({ ...old, "b.md": into() });
    const undone = of({ ...old, "b.md": into({ revoked: stamp(1) }) });
    for (const p of ["a.md", "c.md"]) {
      expect(phase(lc, p)).toBe("retired: superseded");
      expect(destinationOf(lc, p, "t.md")).toBe("b.md");
      expect(phase(undone, p)).toBe("fixed");
    }
    const snapshot = { version: "v2" };
    const v = item({
      snapshot,
      ...finalized({ supersedes: ["/a.md", "/c.md"] }),
    });
    expect(phase(of({ ...old, "v.md": v }), "v.md")).toBe("record-to-fix");
  });

  test("a ring of replacements ends before it comes back", () => {
    const lc = of({
      "a.md": decision({}, { supersedes: "/c.md" }),
      "b.md": decision({}, { supersedes: "/a.md" }),
      "c.md": decision({}, { supersedes: "/b.md" }),
      "t.md": task({ depends_on: "/a.md" }),
    });
    expect(destinationOf(lc, "a.md", "t.md")).toBe("c.md");
    expect(phase(lc, "a.md")).toBe("retired: superseded");
    expect(reviewStateOf(lc, "t.md")).toHaveLength(1);
  });

  test("a ring of amendments ends too", () => {
    const lc = of({
      "a.md": decision({}, { amends: "/b.md" }),
      "b.md": decision({}, { amends: "/a.md" }),
      "t.md": task({ depends_on: "/a.md" }),
    });
    expect(phase(lc, "a.md")).toBe("fixed");
    expect(reviewStateOf(lc, "t.md")[0]?.state).toBe("changed");
    expect(needsReview(lc).map((r) => r.path)).toEqual(["t.md"]);
  });

  test("a document that names itself does nothing to itself", () => {
    const self = { supersedes: "/a.md", amends: "/a.md" };
    expect(phase(of({ "a.md": decision({}, self) }), "a.md")).toBe("fixed");
  });

  test("what is not finalized replaces and amends nothing", () => {
    const keys = { supersedes: "/a.md", amends: "/a.md" };
    const lc = of({ "a.md": decision(), "i.md": item(keys) });
    expect(phase(lc, "a.md")).toBe("fixed");
    expect(amendedBy(lc, "a.md")).toEqual([]);
  });

  test("a kind that is not finalized is not replaced, nor replaces", () => {
    const ends = { supersedes: "/i.md", amends: "/i.md" };
    const lc = of({ "i.md": item(), "b.md": decision({}, ends) });
    expect(phase(lc, "i.md")).toBe("updating");
    expect(amendedBy(lc, "i.md")).toEqual([]);
    const back = of({
      "a.md": decision(),
      "i.md": item(finalized({ supersedes: "/a.md" })),
    });
    expect(phase(back, "a.md")).toBe("fixed");
  });

  test("a version is replaced by a version alone, but amended by any", () => {
    const v = item({ ...finalized(), snapshot: { version: "v1" } });
    const lc = of({
      "v.md": v,
      "b.md": decision({}, { supersedes: "/v.md" }),
      "m.md": decision({}, { amends: "/v.md" }),
    });
    expect(phase(lc, "v.md")).toBe("fixed");
    expect(amendedBy(lc, "v.md")).toEqual(["m.md"]);
  });

  test("a replacement cancelled later still holds, an amendment does not", () => {
    const off = { status: "deprecated" };
    const lc = of({
      "a.md": decision(),
      "b.md": decision(off, { supersedes: "/a.md" }),
      "c.md": decision(),
      "d.md": decision(off, { amends: "/c.md" }),
    });
    expect(phase(lc, "a.md")).toBe("retired: superseded");
    expect(standingOf(lc, destinationOf(lc, "a.md", ""))).toEqual({
      ok: true,
      standing: "retired",
    });
    expect(amendedBy(lc, "c.md")).toEqual([]);
  });
});

describe("what cannot be told", () => {
  const wrong: [string, unknown][] = [
    ["nothing", null],
    ["true", true],
    ["no by", { at: stamp(0).at }],
    ["a date without a time", { by: "human:sato", at: "2026-01-01" }],
    ["a list of nothing", { ...stamp(0), supersedes: [] }],
    ["two amended", { ...stamp(0), amends: ["/a.md", "/c.md"] }],
    ["an empty revoked", { ...stamp(0), revoked: null }],
  ];
  for (const [name, value] of wrong)
    test(`finalized with ${name}: neither the document nor what it names`, () => {
      const docs = {
        "a.md": decision(),
        "b.md": { type: "Decision", supersedes: "/a.md", finalized: value },
        "c.md": decision(),
        "d.md": decision({}, { amends: "/a.md" }),
        "t.md": task({ depends_on: ["/a.md", "/c.md"] }),
      };
      const lc = of(docs as Docs);
      expect(phase(lc, "b.md")).toBe("record-to-fix");
      expect(phase(lc, "a.md")).toBe("record-to-fix");
      // It may have ended with what it amends.
      expect(phase(lc, "d.md")).toBe("record-to-fix");
      expect(copiesOf(lc, "a.md").ok).toBe(false);
      expect(since(docs as Docs, "t.md")).toMatchObject({ "a.md": "unknown" });
      const told = phaseOf(lc, "a.md");
      expect(told.ok ? "" : told.problem.path).toBe("b.md");
    });

  test("every path of a list that is not right as a whole", () => {
    for (const key of ["supersedes", "amends"]) {
      const list = ["/a.md", null];
      const b = decision({ [key]: list }, { [key]: list });
      expect(phase(of({ "a.md": decision(), "b.md": b }), "a.md")).toBe(
        "record-to-fix",
      );
    }
  });

  test("a document that cannot be told is not to review, nor what rests on it", () => {
    const a = { type: "Decision", ...recorded(), depends_on: "/d.md" };
    const docs = {
      "a.md": a,
      "b.md": { type: "Decision", supersedes: "/a.md", finalized: null },
      "d.md": item(),
      "t.md": task({ depends_on: "/a.md" }),
    };
    for (const start of [undefined, "d.md"]) {
      const found = needsReview(of(docs), start);
      expect(found.map((r) => [r.path, r.verdict, r.after])).toEqual(
        start === undefined
          ? [
              ["a.md", "unknown", []],
              ["t.md", "unknown", []],
            ]
          : [["a.md", "unknown", []]],
      );
    }
  });

  test("a copy where none is written, or not in its form (ADR-145)", () => {
    const off = { status: "deprecated" };
    const n = { "new.md": item() };
    const wrong: Frontmatter[] = [
      item({ ...off, superseded_by: "/new.md" }),
      item({ superseded_by: "/new.md" }),
      item({ ...off, superseded_by: "" }),
      task({ ...off, superseded_by: [] }),
      task({ amended_by: ["/new.md"] }),
      decision({ ...off, superseded_by: false }),
      { type: "Decision", ...off, superseded_by: "/new.md" },
      { type: "Decision", amended_by: ["/new.md"] },
      { type: "Spec", snapshot: {}, ...off, superseded_by: "/new.md" },
      decision({ ...off, superseded_by: ["/new.md"] }),
      decision({ amended_by: ["/new.md", null] }),
    ];
    for (const a of wrong) {
      const docs = { ...n, "a.md": a, "t.md": task({ depends_on: "/a.md" }) };
      const lc = of(docs);
      expect(phase(lc, "a.md")).toBe("record-to-fix");
      const told = phaseOf(lc, "a.md");
      expect(told.ok ? "" : told.problem.path).toBe("a.md");
      expect(copiesOf(lc, "a.md").ok).toBe(false);
      expect(since(docs, "t.md")).toEqual({ "a.md": "unknown" });
      expect(phase(lc, "new.md")).toBe("updating");
    }
    const none = { ...off, superseded_by: null, amended_by: null };
    expect(phase(of({ "a.md": item(none) }), "a.md")).toBe(
      "retired: cancelled",
    );
  });

  test("a copy to fix brings in no document its own does not bear on", () => {
    const amend = decision({}, { amends: "/a.md" });
    const from = (b: Frontmatter) =>
      needsReview(
        of({
          "a.md": decision(),
          "b.md": b,
          "d.md": amend,
          "t.md": task({ depends_on: "/d.md" }),
          "u.md": task({ depends_on: "/a.md" }),
        }),
        "b.md",
      ).map((r) => r.path);
    expect(from(amend)).toEqual(["u.md"]);
    expect(from({ ...amend, superseded_by: false })).toEqual(["u.md"]);
  });

  test("what amends a version that cannot be told is listed as unknown", () => {
    const amends = "/v.md";
    const good = { type: "Spec", snapshot: {}, finalized: stamp(1) };
    const open = { type: "Decision", ...recorded(), amends };
    for (const d of [open, decision({ amends }, { amends })]) {
      const list = (v: Frontmatter, more: Docs = {}, config = "") =>
        needsReview(of({ "v.md": v, "d.md": d, ...more }, config))
          .filter((r) => r.path === "d.md")
          .map((r) => r.verdict);
      expect(list(good)).toEqual([]);
      const names = decision({}, { supersedes: "/v.md", amends: 3 });
      expect(list({ ...good, finalized: "x" })).toEqual(["unknown"]);
      expect(list({ ...good, superseded_by: 3 })).toEqual(["unknown"]);
      expect(list({ ...good, amended_by: 3 })).toEqual(["unknown"]);
      expect(list(good, { "n.md": names })).toEqual(["unknown"]);
      expect(list(good, {}, "record_types: 3\n")).toEqual(["unknown"]);
    }
  });

  test("a dependent is listed as unknown, not as unchanged", () => {
    const docs = {
      "a.md": { type: "Decision", ...recorded(), finalized: null },
      "t.md": task({ depends_on: "/a.md" }),
      "u.md": task({ depends_on: "/t.md" }),
    };
    const found = needsReview(of(reviewed(docs, "u.md")));
    expect(found.map((r) => [r.path, r.verdict])).toEqual([
      ["t.md", "unknown"],
    ]);
  });

  test("frontmatter that does not read", () => {
    const docs = {
      "a.md": "---\ntype: [\n---\n",
      "t.md": task({ depends_on: "/a.md" }),
    };
    expect(phase(of(docs), "a.md")).toBe("unreadable-frontmatter");
    expect(since(docs, "t.md")).toEqual({ "a.md": "unknown" });
  });

  test("a copy leads to its document whatever its name", () => {
    for (const name of ["b#2.md", "b?.md", "b%20c.md", "b c.md", "決定.md"]) {
      const docs = {
        "a.md": decision(),
        [name]: decision({}, { supersedes: "/a.md" }),
      };
      const c = copiesOf(of(docs), "a.md");
      if (!c.ok) throw new Error(c.problem.message);
      const copies = Object.fromEntries(
        c.differences.map((d) => [d.key, d.should]),
      );
      const broken = {
        "a.md": decision(copies),
        [name]: "---\ntype: [\n---\n",
      };
      expect(phase(of(broken), "a.md")).toBe("unreadable-frontmatter");
    }
  });

  test("a copy of what does not read is no longer to be told (ADR-144)", () => {
    const copies: Frontmatter[] = [
      { status: "deprecated", superseded_by: "/b.md" },
      { amended_by: ["/c.md", "/b.md"] },
    ];
    for (const copy of copies) {
      const a = decision(copy);
      const t = task({ depends_on: "/a.md" });
      const docs = { "a.md": a, "b.md": "---\n<<<<<<< x\n---\n", "t.md": t };
      const lc = of(docs);
      expect(phase(lc, "a.md")).toBe("unreadable-frontmatter");
      const told = phaseOf(lc, "a.md");
      expect(told.ok ? "" : told.problem.path).toBe("b.md");
      // The copies are kept until b.md is mended.
      expect(copiesOf(lc, "a.md").ok).toBe(false);
      expect(withCopies(lc, "a.md", "")).toMatchObject({ ok: false });
      expect(needsReview(lc, "b.md")).toMatchObject([
        { path: "t.md", verdict: "unknown" },
      ]);
      // One that is not there at all is a copy left over.
      const { "b.md": _, ...gone } = docs;
      expect(phase(of(gone), "a.md")).toBe("fixed");
    }
  });

  test("a dependency that is not there is left to validate", () => {
    expect(since({ "t.md": task({ depends_on: "/gone.md" }) }, "t.md")).toEqual(
      {},
    );
  });
});

describe("the settings", () => {
  test("record_types takes the place of the default list", () => {
    const docs = { "a.md": { type: "Decision" }, "n.md": { type: "Note" } };
    const lc = of(docs, "record_types: [Note]\n");
    expect(phase(lc, "a.md")).toBe("updating");
    expect(phase(lc, "n.md")).toBe("draft");
  });

  const wrong = [
    "record_types: Decision",
    "record_types:",
    "record_types: [Decision, 1]",
    'record_types: [Decision, " "]',
    "record_types: [Note]\nrecord_types: [Decision]",
    "decision_states: [rejected]",
    "decision_states:",
    "decision_states: { 見送り: no }",
    "decision_states: { No: rejected, no: approved }",
  ];
  for (const config of wrong)
    test(`tells nothing with ${JSON.stringify(config)}`, () => {
      const docs = {
        "a.md": decision(),
        "t.md": task({ depends_on: "/a.md" }),
      };
      const lc = of(docs, `${config}\n`);
      expect(phase(lc, "a.md")).toBe("invalid-config");
      expect(phase(lc, "t.md")).toBe("invalid-config");
      const told = phaseOf(lc, "a.md");
      expect(told.ok ? "" : told.problem.message).toContain(
        config.split(":")[0] ?? "",
      );
    });

  test("reads past a pattern YAML cannot read, and other settings", () => {
    const config = "unrecorded_exclude:\n  - *.log\nrecord_types: [Note]\n";
    expect(phase(of({ "n.md": { type: "Note" } }, config), "n.md")).toBe(
      "draft",
    );
  });

  test("takes the defaults beside nothing but such a pattern", () => {
    writeFileSync(
      join(root, "adaptrace.yml"),
      "unrecorded_exclude:\n  - *.log\n",
    );
    expect(readRecordTypes(root)).toMatchObject({ ok: true });
  });

  test("reads a mapping in any form YAML has", () => {
    const forms = [
      "{ 見送り: rejected }",
      "# ours\n  # 見送り: approved\n  見送り: 'rejected'",
      "\n  見送り: &no rejected\n  保留: *no",
    ];
    for (const form of forms) {
      const config = `decision_states: ${form}\ntimezone: Asia/Tokyo\n`;
      const lc = of({ "a.md": decision({ decision_state: "見送り" }) }, config);
      expect(standingOf(lc, "a.md")).toMatchObject({ standing: "rejected" });
    }
  });

  test("matches a value YAML reads as a number or a boolean", () => {
    const config = "decision_states:\n  0: rejected\n  false: rejected\n";
    for (const decision_state of [0, false]) {
      const b = decision({ decision_state }, { supersedes: "/a.md" });
      const lc = of({ "a.md": decision(), "b.md": b }, config);
      expect(phase(lc, "a.md")).toBe("fixed");
    }
  });

  test("a review started anywhere lists all as unknown without them", () => {
    const docs = {
      "a.md": decision(),
      "b.md": decision({}, { supersedes: "/a.md" }),
      "t.md": task({ depends_on: "/a.md" }),
    };
    expect(needsReview(of(docs, "record_types: 1\n"), "b.md")).toMatchObject([
      { path: "t.md", verdict: "unknown" },
    ]);
  });

  const states = "decision_states:\n  採用: approved\n  見送り: rejected\n";
  const rejected: [string, Frontmatter, string][] = [
    ["rejected", { decision_state: "rejected" }, "rejected"],
    ["Rejected", { decision_state: "Rejected" }, "rejected"],
    ["a value of the settings", { decision_state: "見送り" }, "rejected"],
    ["accepted", { decision_state: "accepted" }, "live"],
    ["an unknown value", { decision_state: "maybe" }, "live"],
    ["no value", {}, "live"],
    [
      "an approval",
      { type: "Approval", decision_state: "rejected" },
      "rejected",
    ],
    [
      "a meeting, which is not decided",
      { type: "Meeting", decision_state: "rejected" },
      "live",
    ],
  ];
  for (const [name, fm, want] of rejected)
    test(`rejected or not: ${name}`, () => {
      const lc = of({ "a.md": decision(fm) }, states);
      expect(standingOf(lc, "a.md")).toMatchObject({ standing: want });
    });

  test("a change request or a draft that is rejected stays live", () => {
    const no = { decision_state: "rejected" };
    const lc = of({
      "cr.md": { type: "Change Request", ...no },
      "d.md": { type: "Decision", ...no },
    });
    expect(standingOf(lc, "cr.md")).toMatchObject({ standing: "live" });
    expect(standingOf(lc, "d.md")).toMatchObject({ standing: "live" });
  });

  test("what is rejected replaces and amends nothing", () => {
    const lc = of(
      {
        "a.md": decision(),
        "b.md": decision(
          { decision_state: "見送り" },
          { supersedes: "/a.md", amends: "/a.md" },
        ),
      },
      states,
    );
    expect(phase(lc, "a.md")).toBe("fixed");
    expect(amendedBy(lc, "a.md")).toEqual([]);
  });
});

describe("the copies", () => {
  const b = decision({}, { supersedes: "/a.md" });
  const both = { status: "deprecated", superseded_by: "/b.md" };
  const keys = (docs: Docs) => {
    const c = copiesOf(of(docs), "a.md");
    return c.ok ? c.differences.map((d) => [d.key, d.should]) : c.problem;
  };

  test("missing, right, wrong and left over", () => {
    const missing = { "a.md": decision(), "b.md": b };
    const right = { "a.md": decision(both), "b.md": b };
    const wrong = {
      "a.md": decision({ ...both, superseded_by: "/x.md" }),
      "b.md": b,
    };
    const left = { "a.md": decision(both) };
    expect(keys(missing)).toEqual([
      ["status", "deprecated"],
      ["superseded_by", "/b.md"],
    ]);
    expect(keys(right)).toEqual([]);
    expect(keys(wrong)).toEqual([["superseded_by", "/b.md"]]);
    expect(keys(left)).toEqual([
      ["status", undefined],
      ["superseded_by", undefined],
    ]);
    for (const docs of [missing, right, wrong])
      expect(phase(of(docs), "a.md")).toBe("retired: superseded");
    expect(phase(of(left), "a.md")).toBe("fixed");
  });

  test("none is written in a document without finalized", () => {
    for (const a of [{ type: "Decision" }, item()])
      for (const end of [{ supersedes: "/a.md" }, { amends: "/a.md" }]) {
        const docs = { "a.md": a, "b.md": decision({}, end) };
        expect(keys(docs)).toEqual([]);
        // The record holds, though the decision has lost its own.
        const gone = a.type === "Decision" && "supersedes" in end;
        expect(phase(of(docs), "a.md") === "retired: superseded").toBe(gone);
        const text = serializeDocument(a, "text\n");
        expect(withCopies(of(docs), "a.md", text)).toEqual({ ok: true, text });
      }
  });

  test("amended_by lists every amendment in effect, by path", () => {
    const amend = decision({}, { amends: "/a.md" });
    const docs = { "a.md": decision(), "d.md": amend, "c.md": amend };
    expect(keys(docs)).toEqual([["amended_by", ["/c.md", "/d.md"]]]);
  });

  test("a status a person wrote is no copy, and stays", () => {
    const a = decision({ status: "deprecated" });
    expect(keys({ "a.md": a })).toEqual([]);
    // Two branches merged: retired in one, replaced in the other (ADR-143).
    const merged = { "a.md": a, "b.md": b };
    expect(phase(of(merged), "a.md")).toBe("retired: superseded");
    expect(keys(merged)).toEqual([]);
    const undone = decision({}, { supersedes: "/a.md", revoked: stamp(1) });
    const back = of({ "a.md": a, "b.md": undone });
    expect(phase(back, "a.md")).toBe("retired: cancelled");
  });

  const text = `---
type: Decision
title: "A"  # kept
${"generated: { by: human:sato, at: 2026-01-01T00:00:00Z }"}
finalized: { by: human:sato, at: 2026-01-01T00:00:00Z }
---

# A

body  \n`;

  test("withCopies changes the copies alone, and can undo them", () => {
    const lc = of({ "a.md": text, "b.md": b });
    const out = withCopies(lc, "a.md", text);
    if (!out.ok) throw new Error(out.message);
    const [was, now] = [parseDocument(text), parseDocument(out.text)];
    if (!was.ok || !now.ok) throw new Error("does not read");
    expect(now.body).toBe(was.body);
    expect(now.frontmatter).toEqual({ ...was.frontmatter, ...both });
    const lines = text.split("\n");
    expect(out.text.split("\n").filter((l) => lines.includes(l))).toEqual(
      lines,
    );
    expect(withCopies(lc, "a.md", out.text)).toEqual(out);
    const alone = of({ "a.md": out.text });
    expect(withCopies(alone, "a.md", out.text)).toEqual({ ok: true, text });
  });

  test("a cancellation set after withCopies stays, beside a copy left over", () => {
    const left = decision(both, {});
    const lc = of({ "a.md": left });
    const tidy = withCopies(lc, "a.md", serializeDocument(left, "text\n"));
    if (!tidy.ok) throw new Error(tidy.message);
    const read = parseDocument(tidy.text);
    if (!read.ok) throw new Error(read.error);
    expect(read.frontmatter).not.toHaveProperty("status");
    const off = { ...read.frontmatter, status: "deprecated" };
    expect(phase(of({ "a.md": off }), "a.md")).toBe("retired: cancelled");
    expect(keys({ "a.md": off })).toEqual([]);
  });

  test("withCopies does not write over what it cannot keep", () => {
    const commented = text.replace(
      "generated:",
      "superseded_by: /x.md  # why\ngenerated:",
    );
    const lc = of({ "a.md": commented });
    expect(withCopies(lc, "a.md", commented)).toMatchObject({
      ok: false,
      code: "unsafe-edit",
    });
    const broken = of({
      "a.md": text,
      "b.md": { type: "Decision", supersedes: "/a.md", finalized: null },
    });
    expect(withCopies(broken, "a.md", text)).toMatchObject({
      ok: false,
      code: "record-to-fix",
    });
  });
});

describe("a change of a dependency", () => {
  const on = (more: Frontmatter = {}) => task({ depends_on: "/a.md", ...more });
  const cases: Record<string, [Docs, Docs, Since[]]> = {
    "a change of meaning": [
      { "a.md": item() },
      { "a.md": item(recorded(5)) },
      ["version"],
    ],
    "a cancellation": [
      { "a.md": item() },
      { "a.md": item({ status: "deprecated" }) },
      ["standing"],
    ],
    "a reopening": [
      { "a.md": item({ status: "deprecated" }) },
      { "a.md": item({ status: "draft" }) },
      ["standing"],
    ],
    "a rejection": [
      { "a.md": { type: "Decision", ...recorded() } },
      { "a.md": decision({ decision_state: "rejected" }) },
      ["standing"],
    ],
    "a revocation": [
      { "a.md": decision() },
      { "a.md": decision({}, { revoked: stamp(1) }) },
      ["standing"],
    ],
    "an amendment": [
      { "a.md": decision() },
      { "a.md": decision(), "b.md": decision({}, { amends: "/a.md" }) },
      ["amended"],
    ],
    "an amendment taken back": [
      { "a.md": decision(), "b.md": decision({}, { amends: "/a.md" }) },
      {
        "a.md": decision(),
        "b.md": decision({}, { amends: "/a.md", revoked: stamp(1) }),
      },
      ["amended"],
    ],
    "a replacement": [
      { "a.md": decision() },
      {
        "a.md": decision(),
        "b.md": decision(recorded(7), { supersedes: "/a.md" }),
      },
      ["version", "target"],
    ],
  };
  test("there are eight kinds", () =>
    expect(Object.keys(cases)).toHaveLength(8));
  for (const [name, [before, after, want]] of Object.entries(cases))
    test(`${name}: to review once, with the reason`, () => {
      const seen = reviewed({ ...before, "t.md": on() }, "t.md");
      expect(since(seen, "t.md")).toEqual({});
      const now = { ...seen, ...after };
      expect(since(now, "t.md")).toEqual({ "a.md": want });
      expect(needsReview(of(now)).map((r) => r.path)).toEqual(["t.md"]);
      expect(since(reviewed(now, "t.md"), "t.md")).toEqual({});
    });

  test("where a replaced dependency leads is told", () => {
    const docs = {
      ...cases["a replacement"]?.[1],
      "t.md": on(),
    } as Docs;
    const [state] = reviewStateOf(of(docs), "t.md");
    expect(state).toMatchObject({
      since: ["never"],
      through: ["a.md", "b.md"],
      look: { to: "b.md", standing: "live" },
    });
    expect((reviewed(docs, "t.md")["t.md"] as Frontmatter).depends_on).toBe(
      "/a.md",
    );
  });

  test("an entry for other content, or none, stands alone", () => {
    const docs = { "a.md": item(), "t.md": on() };
    expect(since(docs, "t.md")).toEqual({ "a.md": ["never"] });
    const seen = reviewed(docs, "t.md");
    const t = seen["t.md"] as Frontmatter;
    const other = { frontmatter: HASH.replace("0", "f"), body: HASH };
    const edited = {
      ...seen,
      "a.md": item({ status: "deprecated" }),
      "t.md": { ...t, content_sha256: other },
    };
    expect(since(edited, "t.md")).toEqual({ "a.md": ["content"] });
  });

  const quiet: Record<string, [Docs, Docs]> = {
    "a rejected change request": [
      { "a.md": { type: "Change Request", ...recorded() } },
      {
        "a.md": {
          type: "Change Request",
          ...recorded(),
          decision_state: "rejected",
        },
      },
    ],
    "an approval of a draft": [
      { "a.md": item({ status: "draft" }) },
      { "a.md": item() },
    ],
    "a finalize": [
      { "a.md": { type: "Decision", ...recorded() } },
      { "a.md": decision({ decision_state: "accepted" }) },
    ],
    "work that is done": [
      { "a.md": task({ work_state: "in_progress" }) },
      { "a.md": task({ work_state: "done" }) },
    ],
    "a review, or a typo mended": [
      { "a.md": item() },
      { "a.md": item({ title: "mended", verified: [stamp(9)] }) },
    ],
    "a copy written or left out": [
      { "a.md": decision(), "b.md": decision({}, { supersedes: "/a.md" }) },
      {
        "a.md": decision({ status: "deprecated", superseded_by: "/b.md" }),
        "b.md": decision({}, { supersedes: "/a.md" }),
      },
    ],
    "a replacement taken back before a review": [
      { "a.md": decision() },
      {
        "a.md": decision(),
        "b.md": decision({}, { supersedes: "/a.md", revoked: stamp(1) }),
      },
    ],
  };
  for (const [name, [before, after]] of Object.entries(quiet))
    test(`no news: ${name}`, () => {
      const seen = reviewed({ ...before, "t.md": on() }, "t.md");
      expect(since({ ...seen, ...after }, "t.md")).toEqual({});
    });

  test("no news: what the document itself replaced or amended", () => {
    const draft = (key: string) => ({
      type: "Decision",
      ...recorded(),
      depends_on: "/a.md",
      [key]: "/a.md",
    });
    for (const key of ["supersedes", "amends"]) {
      const docs = { "a.md": decision(), "b.md": draft(key) };
      const seen = reviewed(docs, "b.md");
      const b = seen["b.md"] as Frontmatter;
      const after = {
        ...seen,
        "b.md": { ...b, ...finalized({ [key]: "/a.md" }) },
      };
      expect(since(after, "b.md")).toEqual({});
    }
  });

  test("an amendment of an amendment reaches the first dependents", () => {
    const docs = {
      "a.md": decision(),
      "c.md": decision({}, { amends: "/a.md" }),
      "t.md": on(),
    };
    const seen = reviewed(docs, "t.md");
    const after = { ...seen, "d.md": decision({}, { amends: "/c.md" }) };
    expect(since(after, "t.md")).toEqual({ "a.md": ["amended"] });
  });

  test("a version that is amended is no dependency to review", () => {
    const v = item({ ...finalized(), snapshot: { version: "v1" } });
    const m = { type: "Agreement", ...recorded(), amends: "/v.md" };
    expect(since({ "v.md": v, "m.md": m }, "m.md")).toEqual({});
    const d = { type: "Decision", ...recorded(), amends: "/a.md" };
    expect(since({ "a.md": decision(), "d.md": d }, "d.md")).toEqual({
      "a.md": ["never"],
    });
  });

  test("taking a dependency out settles what was still to review", () => {
    const seen = reviewed({ "a.md": item(), "t.md": on() }, "t.md");
    const now: Docs = { ...seen, "a.md": item({ status: "deprecated" }) };
    // Told before it is taken out,
    expect(since(now, "t.md")).toEqual({ "a.md": ["standing"] });
    // and not a reason any more after.
    const { depends_on: _, ...without } = now["t.md"] as Frontmatter;
    expect(since({ ...now, "t.md": without }, "t.md")).toEqual({});
  });
});

describe("a dependency without a version (ADR-142)", () => {
  const plain = { type: "Requirement" };
  const t = task({ depends_on: "/a.md" });

  test("is no reason for a review by itself, and gets no entry", () => {
    expect(since({ "a.md": plain, "t.md": t }, "t.md")).toEqual({});
    const seen: Docs = reviewed({ "a.md": plain, "t.md": t }, "t.md");
    expect(seen["t.md"]).not.toHaveProperty("dependency_versions");
  });

  test("is told of when it ends, once", () => {
    const docs = { "a.md": { ...plain, status: "deprecated" }, "t.md": t };
    expect(since(docs, "t.md")).toEqual({ "a.md": ["standing"] });
    const seen = reviewed(docs, "t.md");
    expect(since(seen, "t.md")).toEqual({});
    const back = { ...seen, "a.md": plain };
    expect(since(back, "t.md")).toEqual({ "a.md": ["standing"] });
    const first = { ...seen, "a.md": item({ status: "deprecated" }) };
    expect(since(first, "t.md")).toEqual({ "a.md": ["version"] });
  });

  test("is told of when it gets one, with no entry", () => {
    expect(since({ "a.md": item(), "t.md": t }, "t.md")).toEqual({
      "a.md": ["never"],
    });
  });

  test("an entry that does not read is reviewed again", () => {
    const wrong = [
      { standing: "retired", note: "x" },
      { amended: { "/b.md": 12345678 } },
      null,
    ];
    for (const entry of wrong) {
      const seen = { ...t, dependency_versions: { "/a.md": entry } };
      const docs = { "a.md": plain, "t.md": seen };
      expect(since(docs, "t.md")).toEqual({ "a.md": ["never"] });
      expect(since(reviewed(docs, "t.md"), "t.md")).toEqual({});
    }
    const list = { ...t, dependency_versions: ["/a.md"] };
    expect(since({ "a.md": plain, "t.md": list }, "t.md")).toEqual({
      "a.md": ["never"],
    });
  });

  test("a document without a record is not compared, but listed", () => {
    const docs = {
      "a.md": item({ status: "deprecated" }),
      "t.md": { type: "Task", depends_on: "/a.md" },
    };
    expect(since(docs, "t.md")).toEqual({ "a.md": "uncompared" });
    expect(needsReview(of(docs))).toMatchObject([
      { path: "t.md", verdict: "unknown" },
    ]);
  });
});

describe("the entries", () => {
  const of8 = "1a2b3c4d/5e6f7a8b";
  const read = (line: string) => {
    const p = parseDocument(
      `---\ndependency_versions:\n  /a.md: ${line}\n---\n`,
    );
    if (!p.ok) throw new Error(p.error);
    const seen = p.frontmatter?.dependency_versions as Frontmatter;
    return readEntry(seen["/a.md"]);
  };
  const v = "by: human:sato, at: 2026-12-20T10:00:00+09:00";

  test("are read as the data model writes them", () => {
    const lines = [
      `{ ${v}, of: ${of8} }`,
      `{ ${v}, verified: true }`,
      `{ ${v}, standing: retired, of: ${of8} }`,
      `{ ${v}, to: /decisions/db-2.md, of: ${of8} }`,
      `{ ${v}, amended: { /decisions/auth-mfa.md: "9f8e7d6c" }, of: ${of8} }`,
      `{ standing: rejected, of: ${of8} }`,
    ];
    for (const line of lines) expect(read(line)).not.toBeNull();
  });

  test("hashes that look like numbers read back, in quotes", () => {
    const amended = { "/b.md": "00001234", "/c.md": "1234e567" };
    const line = `{ ${v}, amended: { /b.md: "00001234", /c.md: "1234e567" } }`;
    expect(read(line)?.amended).toEqual(amended);
    expect(read(line.replaceAll('"', ""))).toBeNull();
    // And as a document is written with it, on one line.
    const text = serializeDocument(
      { dependency_versions: { "/a.md": { ...stamp(0), amended } } },
      "",
    );
    expect(text).toMatch(/^ {2}\/a\.md: \{ by: .*amended: \{ .* \} \}$/m);
    const back = parseDocument(text);
    const seen = back.ok && back.frontmatter?.dependency_versions;
    expect(readEntry((seen as Frontmatter)["/a.md"])?.amended).toEqual(amended);
  });

  test("of another form tell nothing", () => {
    const lines = [
      "null",
      "[]",
      "{ by: human:sato }",
      `{ ${v}, standing: live }`,
      `{ ${v}, to: db.md }`,
      `{ ${v}, amended: {} }`,
      `{ ${v}, amended: { /b.md: "9f8e" } }`,
      `{ ${v}, of: 1a2b }`,
      `{ ${v}, note: x }`,
      "{ verified: true }",
    ];
    for (const line of lines) expect([line, read(line)]).toEqual([line, null]);
  });

  test("are compared whatever the order of the amendments", () => {
    const amend = decision({}, { amends: "/a.md" });
    const docs = reviewed(
      {
        "a.md": decision(),
        "b.md": amend,
        "c.md": amend,
        "t.md": task({ depends_on: "/a.md" }),
      },
      "t.md",
    );
    const t = structuredClone(docs["t.md"]) as {
      dependency_versions: Record<string, { amended: Frontmatter }>;
    };
    const e = t.dependency_versions["/a.md"];
    if (e === undefined) throw new Error("no entry");
    e.amended = Object.fromEntries(Object.entries(e.amended).reverse());
    expect(since({ ...docs, "t.md": t as Frontmatter }, "t.md")).toEqual({});
  });
});

describe("writing the entries", () => {
  const OTHER = `v2:${"89abcdef".repeat(8)}`;
  const DEPS = ["/gone.md", "/live.md", "/old.md", "/plain.md", "/told.md"];
  // A dependency of each kind: cancelled, amended, replaced, without a
  // version or anything to tell, and as usual.
  const docs: Docs = {
    "gone.md": item({ status: "deprecated" }),
    "live.md": decision(),
    "amends.md": decision({}, { amends: "/live.md" }),
    "old.md": decision(),
    "new.md": decision({}, { supersedes: "/old.md" }),
    "plain.md": { type: "Requirement" },
    "told.md": item(),
    "t.md": task({ depends_on: DEPS }),
  };
  const textOf = (fm: Frontmatter) => serializeDocument(fm, "text\n");
  const write = (
    fm: Frontmatter,
    mode: Parameters<typeof writeLooks>[3],
    text = textOf(fm),
  ) => writeLooks(text, "t.md", of({ ...docs, "t.md": fm }), mode);
  const read = (text: string | null) => {
    const p = parseDocument(text ?? "");
    if (!p.ok || p.frontmatter === null) throw new Error("not written");
    return p.frontmatter;
  };
  const seen = (text: string | null) =>
    (read(text).dependency_versions ?? {}) as Record<string, Frontmatter>;
  const t = docs["t.md"] as Frontmatter;
  const own = ownOf(t) as string;
  const old = { ...stamp(9), of: own };

  test.each<[string, Parameters<typeof writeLooks>[3]]>([
    ["review", { kind: "review", before: t }],
    ["created", { kind: "created" }],
  ])("%s: every dependency as it looks now, a retired one too", (_, mode) => {
    const text = write(
      { ...t, dependency_versions: { "/told.md": old } },
      mode,
    );
    const entries = seen(text);
    expect(entries).toEqual({
      "/gone.md": { ...stamp(0), standing: "retired", of: own },
      "/live.md": {
        ...stamp(0),
        amended: { "/amends.md": expect.stringMatching(/^[0-9a-f]{8}$/) },
        of: own,
      },
      "/old.md": { ...stamp(0), to: "/new.md", of: own },
      "/told.md": { ...stamp(0), of: own },
    });
    expect(since({ ...docs, "t.md": read(text) }, "t.md")).toEqual({});
    // One line each, the one with amendments too.
    const lines = (text ?? "").split("\n");
    const at = lines.indexOf("dependency_versions:");
    expect(
      lines
        .slice(at + 1, at + 5)
        .map((l) => /^ {2}(\S+): \{.*\}$/.exec(l)?.[1]),
    ).toEqual(["/gone.md", "/live.md", "/old.md", "/told.md"]);
    expect(lines[at + 5]).toBe("---");
  });

  test("review: not what a request still there is about", () => {
    const fm = {
      ...t,
      review_requested: [
        { ...stamp(5), because: "/told.md" },
        { ...stamp(5), because: "/old.md" },
        { ...stamp(5) },
      ],
      dependency_versions: { "/told.md": old },
    };
    const entries = seen(write(fm, { kind: "review", before: fm }));
    expect(entries["/told.md"]).toEqual(old);
    expect(Object.keys(entries).sort()).toEqual([
      "/gone.md",
      "/live.md",
      "/told.md",
    ]);
    // A new document was written against all of them.
    expect(Object.keys(seen(write(fm, { kind: "created" })))).toHaveLength(4);
  });

  test("edit: only of moves, for the content before the write", () => {
    const after = {
      ...t,
      content_sha256: { frontmatter: HASH, body: OTHER },
      dependency_versions: {
        "/told.md": old,
        "/live.md": { ...stamp(8), of: "00000000/00000000" },
        "/gone.md": { by: "human:sato" },
        "/left.md": old,
      },
    };
    const text = write(after, { kind: "edit", before: t });
    const entries = seen(text);
    expect(entries).toEqual({
      // One that does not read stays; what is no dependency now goes.
      "/gone.md": { by: "human:sato" },
      "/live.md": { ...stamp(8), of: "00000000/00000000" },
      "/told.md": { ...stamp(9), of: ownOf(after) as string },
    });
    // Nothing is taken as looked at.
    expect(since({ ...docs, "t.md": read(text) }, "t.md")["old.md"]).toEqual([
      "never",
    ]);
  });

  test("edit: the first record takes what the document had before", () => {
    const { generated: _, content_sha256: __, ...before } = t;
    const mode = {
      kind: "edit",
      before: { ...before, depends_on: ["/old.md", "/told.md"] },
    } as const;
    const fm = { ...t, dependency_versions: { "/told.md": old } };
    // Not one the write adds, nor one that has an entry.
    expect(seen(write(fm, mode))).toEqual({
      "/old.md": { ...stamp(0), to: "/new.md", of: own },
      "/told.md": old,
    });
    // A write that leaves it without a record takes none.
    expect(seen(write(before, { kind: "edit", before }))).toEqual({});
  });

  test("review: the entry a request is left about moves with the content", () => {
    const after = {
      ...t,
      content_sha256: { frontmatter: HASH, body: OTHER },
      review_requested: [{ ...stamp(5), because: "/told.md" }],
    };
    const review = (entry: Frontmatter) =>
      seen(
        write(
          { ...after, dependency_versions: { "/told.md": entry } },
          { kind: "review", before: t },
        ),
      )["/told.md"];
    const now = ownOf(after) as string;
    expect(review(old)).toEqual({ ...old, of: now });
    const other = { ...old, of: "00000000/00000000" };
    expect(review(other)).toEqual(other);
  });

  test("review: a request about another document leaves the entry to it", () => {
    // /amends.md amends /live.md: a request names the dependency itself.
    const fm = {
      ...t,
      review_requested: [{ ...stamp(5), because: "/amends.md" }],
      dependency_versions: { "/live.md": old },
    };
    const entries = seen(write(fm, { kind: "review", before: fm }));
    expect(entries["/live.md"]).toMatchObject(stamp(0));
  });

  test("documents hashed by v1 are told apart as those by v2", () => {
    const v1 = (fm: Frontmatter) => ({
      ...fm,
      content_sha256: {
        frontmatter: HASH.replace("v2", "v1"),
        body: HASH.replace("v2", "v1"),
      },
    });
    const at = (told: Frontmatter, tfm: Frontmatter, method?: typeof V1) => {
      const { bundle } = of({ "told.md": told, "t.md": tfm });
      return lifecycleOf(
        bundle,
        readRecordTypes(root),
        readDecisionStates(root),
        method,
      );
    };
    const told = v1(item());
    const fm = v1(task({ depends_on: "/told.md" }));
    const text = writeLooks(textOf(fm), "t.md", at(told, fm, V1), {
      kind: "review",
      before: fm,
    });
    expect(seen(text)["/told.md"]).toEqual({ ...stamp(0), of: own });
    const moved = at({ ...told, generated: stamp(3) }, read(text), V1);
    expect(reviewStateOf(moved, "t.md")).toMatchObject([
      { state: "changed", since: ["version"] },
    ]);
    // Read by v2, they have no version.
    expect(
      seen(
        writeLooks(textOf(fm), "t.md", at(told, fm), {
          kind: "review",
          before: fm,
        }),
      ),
    ).toEqual({});
  });

  test("what cannot be told stays as it was", () => {
    const fm = {
      ...t,
      depends_on: ["/bad.md", "/told.md"],
      dependency_versions: { "/bad.md": old },
    };
    const lc = of({
      ...docs,
      "bad.md": decision({ finalized: "yes" }),
      "t.md": fm,
    });
    const text = writeLooks(textOf(fm), "t.md", lc, {
      kind: "review",
      before: fm,
    });
    expect(seen(text)["/bad.md"]).toEqual(old);
    expect(seen(text)["/told.md"]).toEqual({ ...stamp(0), of: own });
  });

  test("nothing is written where it is not safe, nor where nothing changes", () => {
    const fm = { ...t, dependency_versions: { "/told.md": old } };
    const text = textOf(fm);
    const review = { kind: "review", before: t } as const;
    for (const unsafe of [
      text.replace("dependency_versions:", "dependency_versions: # mine"),
      text.replace("dependency_versions:", '"dependency_versions":'),
      "no frontmatter",
    ])
      expect(write(fm, review, unsafe)).toBeNull();
    const once = write(fm, review);
    expect(write(read(once), review, once ?? "")).toBe(once);
    // A value that is no record, where the entry would have to stay.
    const broken = { ...fm, dependency_versions: { "/told.md": "x" } };
    expect(write(broken, { kind: "edit", before: null })).toBe(textOf(broken));
    const more = {
      ...broken,
      dependency_versions: { "/told.md": "x", "/left.md": old },
    };
    expect(write(more, { kind: "edit", before: null })).toBeNull();
    // Nor what is no mapping, but by a review, which looks at everything.
    const unread: Frontmatter = { ...fm, dependency_versions: "x" };
    const edit = { kind: "edit", before: unread } as const;
    expect(write(unread, edit)).toBeNull();
    expect(write({ ...unread, depends_on: null }, edit)).toBeNull();
    const { generated: _, content_sha256: __, ...first } = unread;
    expect(write(unread, { kind: "edit", before: first })).toBeNull();
    const asked = { review_requested: [{ ...stamp(5), because: "/told.md" }] };
    expect(write({ ...unread, ...asked }, review)).toBeNull();
    // Requests that leave no dependency out, and a new document.
    for (const because of [undefined, "/none.md", "/plain2.md"]) {
      const other = { review_requested: [{ ...stamp(5), because }] };
      expect(write({ ...unread, ...other }, review)).not.toBeNull();
    }
    expect(write({ ...unread, ...asked }, { kind: "created" })).not.toBeNull();
    // One whose look cannot be told.
    const untold = { ...unread, depends_on: ["/bad.md", "/told.md"] };
    const lc = of({
      ...docs,
      "bad.md": decision({ finalized: "yes" }),
      "t.md": untold,
    });
    expect(writeLooks(textOf(untold), "t.md", lc, review)).toBeNull();
    expect(Object.keys(seen(write(unread, review)))).toHaveLength(4);
    // The last entry goes with its dependency.
    const none = { ...fm, depends_on: "/plain.md" };
    expect(read(write(none, review)).dependency_versions).toBeUndefined();
  });
});

describe("what rests on it further away", () => {
  // d changed; c rests on it, b on c, a on b; x on something else.
  const chain = () => {
    let docs: Docs = {
      "d.md": item(),
      "c.md": item({ depends_on: "/d.md" }),
      "b.md": item({ derived_from: "/c.md" }),
      "a.md": task({ satisfies: "/b.md" }),
      "y.md": item(),
      "x.md": task({ depends_on: "/y.md" }),
    };
    for (const p of ["c.md", "b.md", "a.md", "x.md"]) docs = reviewed(docs, p);
    return { ...docs, "d.md": item(recorded(5)), "y.md": item(recorded(5)) };
  };
  const list = (lc: Lifecycle, start?: string) =>
    needsReview(lc, start).map((r) => [r.path, r.after]);

  test("is to review after it, in any order read", () => {
    const docs = chain();
    const want = [
      ["a.md", ["b.md"]],
      ["b.md", ["c.md"]],
      ["c.md", []],
      ["x.md", []],
    ];
    expect(list(of(docs))).toEqual(want as never);
    const turned = Object.fromEntries(Object.entries(docs).reverse());
    expect(needsReview(of(turned))).toEqual(needsReview(of(docs)));
  });

  test("from one document, only along what leads to it", () => {
    const lc = of(chain());
    expect(list(lc, "d.md").map(([p]) => p)).toEqual(["a.md", "b.md", "c.md"]);
    expect(list(lc, "y.md").map(([p]) => p)).toEqual(["x.md"]);
    // b is up to date with c; c itself is what has to be reviewed.
    expect(list(lc, "c.md")).toEqual([]);
  });

  test("a circle ends", () => {
    const lc = of({
      "a.md": item({ depends_on: "/b.md" }),
      "b.md": item({ depends_on: "/a.md" }),
    });
    // Neither waits for the other: both have never been reviewed.
    expect(list(lc)).toEqual([
      ["a.md", []],
      ["b.md", []],
    ]);
  });

  test("two amendments of one document do not wait for each other", () => {
    // What is to review, and after what, once the documents of `at` change.
    const changed = (also: string[], ...at: string[]) => {
      const amend = (on: string) =>
        decision({ depends_on: [on, ...also] }, { amends: "/a.md" });
      let docs: Docs = {
        "r.md": item(),
        "s.md": item(),
        "a.md": decision(),
        "m.md": amend("/r.md"),
        "n.md": amend("/s.md"),
        "t.md": task({ depends_on: "/a.md" }),
      };
      for (const p of ["m.md", "n.md", "m.md", "t.md"])
        docs = reviewed(docs, p);
      for (const p of at) docs = { ...docs, [p]: item(recorded(5)) };
      return Object.fromEntries(list(of(docs)));
    };
    const both = ["m.md", "n.md"];
    // Each sees the other through a.md, when it rests on that as well.
    const on = ["/a.md"];
    expect(changed(on, "r.md")).toEqual({
      "m.md": [],
      "n.md": ["m.md"],
      "t.md": both,
    });
    expect(changed(on, "s.md")).toEqual({
      "m.md": ["n.md"],
      "n.md": [],
      "t.md": both,
    });
    const free = { "m.md": [], "n.md": [], "t.md": both };
    expect(changed(on, "r.md", "s.md")).toEqual(free);
    expect(changed([], "r.md", "s.md")).toEqual(free);
    expect(changed([], "r.md")).toEqual({ "m.md": [], "t.md": ["m.md"] });
  });

  test("goes from an amendment to the dependents of what it amends", () => {
    let docs: Docs = {
      "r.md": item(),
      "a.md": decision(),
      "m.md": decision({ depends_on: "/r.md" }, { amends: "/a.md" }),
      "t.md": task({ depends_on: "/a.md" }),
    };
    for (const p of ["m.md", "t.md"]) docs = reviewed(docs, p);
    docs = { ...docs, "r.md": item(recorded(5)) };
    for (const start of [undefined, "r.md"])
      expect(list(of(docs), start)).toEqual([
        ["m.md", []],
        ["t.md", ["m.md"]],
      ]);
  });

  test("a retired document is not to review, and passes nothing on", () => {
    let docs: Docs = {
      "d.md": item(),
      "c.md": item({ depends_on: "/d.md", status: "deprecated" }),
      "b.md": item({ depends_on: "/c.md" }),
    };
    for (const p of ["c.md", "b.md"]) docs = reviewed(docs, p);
    expect(list(of({ ...docs, "d.md": item(recorded(5)) }))).toEqual([]);
  });
});

describe("found in the review of this change", () => {
  const t = task({ depends_on: "/a.md" });

  test("where a dependency leads is not told past a document that is not", () => {
    const docs = reviewed(
      {
        "a.md": decision(),
        "c.md": decision({}, { supersedes: "/a.md" }),
        "t.md": t,
      },
      "t.md",
    );
    const b = { type: "Decision", supersedes: "/a.md", finalized: null };
    expect(since({ ...docs, "b.md": b }, "t.md")).toEqual({
      "a.md": "unknown",
    });
    // The same in the middle of the chain.
    const d = decision({}, { supersedes: "/c.md" });
    const mid = { ...b, supersedes: "/c.md" };
    const long = { ...docs, "d.md": d, "b.md": mid };
    expect(since(long, "t.md")).toEqual({ "a.md": "unknown" });
  });

  test("an amendment of what does not read may have ended", () => {
    const docs = {
      "a.md": "---\ntype: [\n---\n",
      "b.md": decision({}, { amends: "/a.md" }),
    };
    expect(phase(of(docs), "b.md")).toBe("unreadable-frontmatter");
    const revoked = decision({}, { amends: "/a.md", revoked: stamp(1) });
    expect(phase(of({ ...docs, "b.md": revoked }), "b.md")).toBe(
      "retired: revoked",
    );
  });

  test("what is taken back leads to those it had reached", () => {
    for (const key of ["supersedes", "amends"]) {
      const docs = reviewed(
        {
          "a.md": decision(),
          "b.md": decision({}, { [key]: "/a.md" }),
          "t.md": t,
        },
        "t.md",
      );
      const undone = decision({}, { [key]: "/a.md", revoked: stamp(1) });
      const lc = of({ ...docs, "b.md": undone });
      expect(needsReview(lc, "b.md").map((r) => r.path)).toEqual(["t.md"]);
    }
    // Through an amendment that is still in effect.
    const seen = reviewed(
      {
        "a.md": decision(),
        "b.md": decision({}, { amends: "/a.md" }),
        "c.md": decision({}, { amends: "/b.md" }),
        "t.md": t,
      },
      "t.md",
    );
    const off = decision({ status: "deprecated" }, { amends: "/b.md" });
    const lc = of({ ...seen, "c.md": off });
    expect(needsReview(lc, "c.md").map((r) => r.path)).toEqual(["t.md"]);
  });

  test("an amendment that ends with what it amends leads on", () => {
    const v = item({ ...finalized(), snapshot: { version: "v1" } });
    for (const a of [decision(), v]) {
      const docs = reviewed(
        {
          "a.md": a,
          "b.md": decision({}, { amends: "/a.md" }),
          "t.md": task({ depends_on: "/b.md" }),
        },
        "t.md",
      );
      const off = of({ ...docs, "a.md": { ...a, status: "deprecated" } });
      expect(needsReview(off, "a.md").map((r) => r.path)).toEqual(["t.md"]);
      const n = { ...a, ...finalized({ supersedes: "/a.md" }) };
      const replaced = of({ ...docs, "n.md": n });
      expect(needsReview(replaced, "n.md").map((r) => r.path)).toEqual([
        "t.md",
      ]);
    }
  });

  test("an amendment retired by itself does not lead on", () => {
    const docs = reviewed(
      {
        "a.md": decision(),
        "b.md": decision({}, { amends: "/a.md" }),
        "b2.md": decision({}, { supersedes: "/b.md" }),
        "t.md": task({ depends_on: "/b.md" }),
      },
      "t.md",
    );
    const b2 = decision(recorded(5), { supersedes: "/b.md" });
    const lc = of({ ...docs, "b2.md": b2 });
    expect(needsReview(lc, "a.md")).toEqual([]);
    expect(needsReview(lc, "b2.md").map((r) => r.path)).toEqual(["t.md"]);
  });

  test("what replaced an amendment and rests on it is told of its end", () => {
    const docs = reviewed(
      {
        "a.md": decision(),
        "b.md": decision({}, { amends: "/a.md" }),
        "b2.md": decision({ depends_on: "/b.md" }, { supersedes: "/b.md" }),
      },
      "b2.md",
    );
    const off = { ...docs, "a.md": decision({}, { revoked: stamp(1) }) };
    const lc = of(off);
    expect(needsReview(lc).map((r) => r.path)).toEqual(["b2.md"]);
    expect(needsReview(lc, "a.md")).toEqual(needsReview(lc));
  });

  test("a draft leads to what it is to replace only when it may have", () => {
    const d = { type: "Decision", ...recorded(), supersedes: "/a.md" };
    const docs = { "a.md": decision(), "d.md": d, "t.md": t };
    const p = { type: "Decision", amends: "/d.md", finalized: null };
    const lc = of({ ...docs, "p.md": p });
    expect(needsReview(lc, "d.md").map((r) => r.path)).toEqual(["p.md"]);
    const broken = { ...docs, "d.md": { ...d, finalized: null } };
    expect(needsReview(of(broken), "d.md")).toMatchObject([
      { path: "t.md", verdict: "unknown" },
    ]);
  });

  test("a retired document on the way leads no further", () => {
    let docs: Docs = {
      "d.md": item(),
      "c.md": item({ depends_on: "/d.md" }),
      "b.md": item({ depends_on: "/c.md" }),
    };
    for (const p of ["c.md", "b.md"]) docs = reviewed(docs, p);
    const c = docs["c.md"] as Frontmatter;
    const lc = of({ ...docs, "c.md": { ...c, status: "deprecated" } });
    expect(needsReview(lc, "d.md")).toEqual([]);
    expect(needsReview(lc, "c.md").map((r) => r.path)).toEqual(["b.md"]);
  });
});

// Documents written by hand or merged, in combinations no command makes: when
// one changes, a review started from it lists all that it made stale.
test("a review started from any document reaches all it can change", () => {
  let seed = Number(process.env.WALK_SEED ?? 7);
  const rounds = Number(process.env.WALKS ?? 2500);
  const below = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % n;
  };
  const names = ["a", "b", "c", "d", "e", "f"].map((n) => `${n}.md`);
  const other = (me: string) => {
    const rest = names.filter((n) => n !== me);
    return `/${rest[below(rest.length)]}`;
  };
  const document = (me: string): Frontmatter => {
    const fm: Frontmatter = { type: "Decision", ...recorded(below(3)) };
    if (below(3) === 0) fm.type = "Task";
    else if (below(4) === 0) fm.snapshot = { version: me };
    if (below(6) === 0) fm.status = "deprecated";
    if (below(2) === 0) fm.depends_on = other(me);
    if (below(3) === 0) fm.supersedes = other(me);
    if (below(3) === 0) fm.amends = other(me);
    if (fm.type === "Decision" && below(4) > 0) fm.finalized = agreed(fm);
    if (fm.finalized && below(6) === 0)
      fm.finalized = { ...agreed(fm), revoked: stamp(1) };
    if (fm.finalized && below(8) === 0) fm.finalized = null;
    return fm;
  };
  const agreed = (fm: Frontmatter) => ({
    ...stamp(0),
    ...(fm.supersedes ? { supersedes: fm.supersedes } : {}),
    ...(fm.amends ? { amends: fm.amends } : {}),
  });
  const changes: ((fm: Frontmatter) => Frontmatter | string)[] = [
    () => "---\ntype: [\n---\n",
    (fm) => ({ ...fm, ...recorded(9) }),
    ({ status, ...fm }) => (status ? fm : { ...fm, status: "deprecated" }),
    (fm) => ({ ...fm, decision_state: "rejected" }),
    (fm) => ({ ...fm, finalized: null }),
    (fm) => ({ ...fm, finalized: agreed(fm) }),
    (fm) => ({ ...fm, finalized: { ...agreed(fm), revoked: stamp(2) } }),
  ];
  let told = 0;
  for (let i = 0; i < rounds; i++) {
    let docs: Docs = Object.fromEntries(names.map((n) => [n, document(n)]));
    // With the copies written: they show what one that does not read did.
    for (const n of names) {
      const copies = copiesOf(of(docs), n);
      if (!copies.ok) continue;
      const fm = { ...(docs[n] as Frontmatter) };
      for (const { key, should } of copies.differences) fm[key] = should;
      docs[n] = fm;
    }
    // What one was reviewed against is no part of how it looks.
    const before = of(docs);
    for (const n of names) docs = reviewed(docs, n, "", before);
    const start = names[below(names.length)] as string;
    const change = changes[below(changes.length)] as (typeof changes)[0];
    const next = change(docs[start] as Frontmatter);
    // Nothing tells what one that does not read did where no copy names it.
    const uncopied = names.some((n) => {
      const { superseded_by, amended_by } = docs[n] as Frontmatter;
      const copied = [superseded_by, amended_by].flat().includes(`/${start}`);
      const ever = [before.everReplacers.get(n), before.everAmenders.get(n)];
      return ever.flat().includes(start) && !copied;
    });
    if (typeof next === "string" && uncopied) continue;
    const now = of({ ...docs, [start]: next });
    // The dependencies that stand otherwise than they did, one by one.
    const was = of(docs);
    const listed = new Map(needsReview(now, start).map((x) => [x.path, x]));
    for (const { path, targets } of needsReview(now)) {
      if (path === start) continue;
      const old = reviewStateOf(was, path).map((x) => [x.target, x.state]);
      for (const { target, state } of targets) {
        // One that could not be told was not reviewed then: no news of start.
        if (
          old.some(([t, o]) => t === target && (o === state || o === "unknown"))
        )
          continue;
        told++;
        if (!listed.get(path)?.targets.some((x) => x.target === target))
          throw new Error(
            `${path} on ${target} not from ${start}: ${JSON.stringify(docs)}`,
          );
      }
    }
  }
  expect(told).toBeGreaterThan(800);
}, 60_000);

test("telling changes no document", () => {
  const docs = {
    "a.md": decision(),
    "b.md": decision({}, { supersedes: "/a.md" }),
    "t.md": task({ depends_on: "/a.md" }),
  };
  const lc = of(docs);
  const before = structuredClone([...lc.bundle.concepts]);
  for (const path of lc.bundle.concepts.keys()) {
    phaseOf(lc, path);
    copiesOf(lc, path);
    reviewStateOf(lc, path);
  }
  needsReview(lc);
  expect([...lc.bundle.concepts]).toEqual(before);
});

test("1000 documents are told within 2 seconds (SC-007)", () => {
  const docs: Docs = {};
  // Requirements, decisions with a chain of replacements and amendments, and
  // tasks that rest on them; one decision all of them rest on.
  for (let i = 0; i < 1000; i++) {
    const n = String(i).padStart(4, "0");
    const back = (k: number) => `/${String(i - k).padStart(4, "0")}.md`;
    if (i === 0) docs[`${n}.md`] = decision();
    else if (i < 100)
      docs[`${n}.md`] = decision(
        { amends: "/0000.md" },
        { amends: "/0000.md" },
      );
    else if (i < 300)
      docs[`${n}.md`] = decision(
        {},
        i === 100 ? {} : { [i % 2 ? "supersedes" : "amends"]: back(1) },
      );
    else
      docs[`${n}.md`] = task({
        depends_on: ["/0000.md", back(1), back(150), back(200)],
      });
  }
  const lc = of(docs);
  const start = performance.now();
  const fresh = lifecycleOf(
    lc.bundle,
    readRecordTypes(root),
    readDecisionStates(root),
  );
  const phases = [...lc.bundle.concepts.keys()].map((p) => phase(fresh, p));
  const found = needsReview(fresh);
  const took = performance.now() - start;
  expect(phases).toHaveLength(1000);
  expect(found.length).toBeGreaterThan(700);
  expect(took).toBeLessThan(2000);
});
