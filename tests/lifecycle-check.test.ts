// The checks of validate on the records of the lifecycle (FR-031, FR-032).
// fixtures/lifecycle-check holds nothing wrong: each test breaks one thing in
// it, as an edit by hand or a merge would, and one issue tells it.
import { expect, test } from "bun:test";
import {
  agreementIssues,
  lifecycleIssues,
} from "../src/checks/lifecycle-check";
import { validate } from "../src/checks/validate";
import { loadBundle, withFiles } from "../src/core/bundle";
import { type Frontmatter, serializeDocument } from "../src/core/frontmatter";

const base = await loadBundle("tests/fixtures/lifecycle-check");
const raw = (path: string) =>
  Bun.file(`tests/fixtures/lifecycle-check/${path}`).text();

// The fixture with `path` rewritten, and what validate tells of it.
async function told(path: string, ...edits: [string, string][]) {
  let text = await raw(path);
  for (const [from, to] of edits) {
    if (!text.includes(from)) throw new Error(`no ${from} in ${path}`);
    text = text.replace(from, to);
  }
  return lifecycleIssues(withFiles(base, [{ path, text }])).map((i) => [
    i.severity,
    i.code,
    i.file,
  ]);
}

const OLD = "decisions/old.md";
const NEW = "decisions/new.md";
const PART = "decisions/part.md";
const DRAFT = "decisions/draft.md";
const TASK = "tasks/build.md";

test("nothing is told of a bundle whose records agree", () => {
  expect(
    validate(base).filter((i) => i.code !== "missing-content-hash"),
  ).toEqual([]);
});

test.each<[string, string, string, ...[string, string][]]>([
  // Its supersedes named old.md: that nothing is told of it is not told twice.
  [
    "error",
    "invalid-finalized",
    NEW,
    ["at: 2026-11-10T10:00:00+09:00, s", "s"],
  ],
  [
    "error",
    "invalid-finalized",
    PART,
    ["amends: /decisions/new.md }", "amends: [] }"],
  ],
  [
    "error",
    "phase-unknown",
    TASK,
    ["\nwork_state", "\nsuperseded_by: /decisions/new.md\nwork_state"],
  ],
  [
    "error",
    "phase-unknown",
    DRAFT,
    ["\ngenerated", "\namended_by: [/decisions/part.md]\ngenerated"],
  ],
  [
    "error",
    "invalid-replacement",
    TASK,
    ["\nwork_state", "\nsupersedes: /decisions/old.md\nwork_state"],
  ],
  [
    "error",
    "invalid-replacement",
    DRAFT,
    ["\ngenerated", "\nsupersedes: /tasks/build.md\ngenerated"],
  ],
  ["error", "finalized-mismatch", NEW, ["\nsupersedes: /decisions/old.md", ""]],
  [
    "error",
    "finalized-mismatch",
    OLD,
    ["\nfinalized", "\namends: /decisions/part.md\nfinalized"],
  ],
  [
    "warning",
    "copy-mismatch",
    OLD,
    [
      "\nsuperseded_by: /decisions/new.md",
      "\nsuperseded_by: /decisions/part.md",
    ],
  ],
  ["warning", "copy-mismatch", NEW, ["\namended_by: [/decisions/part.md]", ""]],
  ["warning", "legacy-state", TASK, ["work_state", "state"]],
  [
    "warning",
    "older-hash-method",
    TASK,
    [
      "\ngenerated",
      `\ncontent_sha256: { frontmatter: "v1:${"a".repeat(64)}", body: "v1:${"b".repeat(64)}" }\ngenerated`,
    ],
  ],
  ["warning", "decision-state-mismatch", DRAFT, ["proposed", "accepted"]],
  ["warning", "decision-state-mismatch", DRAFT, ["proposed", "rejected"]],
  ["warning", "decision-state-mismatch", NEW, ["accepted", "proposed"]],
])("%s %s of %s", async (severity, code, path, ...edits) => {
  expect(await told(path, ...edits)).toEqual([[severity, code, path]]);
});

test("a target that lost its finalized in a merge is told where it is named", async () => {
  // part.md, which nothing amends, replaces nothing: draft.md is named here.
  expect(
    await told(
      PART,
      ["amends: /decisions/new.md\n", "amends: /decisions/draft.md\n"],
      ["amends: /decisions/new.md }", "amends: /decisions/draft.md }"],
    ),
  ).toEqual([
    // new.md keeps the copy of an amendment that is no more.
    ["warning", "copy-mismatch", NEW],
    ["error", "target-not-finalized", PART],
  ]);
});

test("one that was rejected keeps the keys it was proposed with (ADR-136)", async () => {
  const text = (await raw(NEW))
    .replace("accepted", "rejected")
    .replace(", supersedes: /decisions/old.md", "");
  const codes = lifecycleIssues(withFiles(base, [{ path: NEW, text }])).map(
    (i) => i.code,
  );
  expect(codes).not.toContain("finalized-mismatch");
});

test("a path written another way is the same", async () => {
  expect(
    await told(NEW, [
      "\nsupersedes: /decisions/old.md",
      "\nsupersedes: old.md",
    ]),
  ).toEqual([]);
});

test("each issue names the line, what is wrong and what to do", async () => {
  const text = (await raw(TASK)).replace("work_state", "state");
  const [issue] = lifecycleIssues(withFiles(base, [{ path: TASK, text }]));
  expect(issue).toMatchObject({
    line: 4,
    summary: "'state' is no longer read",
    advice: "rename it by hand to work_state",
  });
  expect(issue?.message).toBe(`${issue?.summary}: ${issue?.advice}`);
});

// A cycle is made by the documents still worked on alone (ADR-134): what
// validate tells is what link refuses.
test.each<[string, string, string[]]>([
  ["being edited", "", ["dependency-cycle"]],
  ["cancelled", "status: deprecated\n", []],
  [
    "finalized",
    "finalized: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n",
    [],
  ],
])("a cycle through a document that is %s", (_, more, codes) => {
  const text = (key: string, to: string, extra = "") =>
    `---\ntype: Decision\ntitle: x\n${key}: ${to}\n${extra}---\n\nx\n`;
  const files = [
    { path: "decisions/a.md", text: text("depends_on", "/decisions/b.md") },
    { path: "decisions/b.md", text: text("amends", "/decisions/a.md", more) },
  ];
  const errors = validate(withFiles(base, files)).filter(
    (i) => i.code === "dependency-cycle",
  );
  expect(errors.map((i) => i.code)).toEqual(codes);
});

test("--strict asks who agreed to what is finalized, of the kinds that tell it", () => {
  const generated = { by: "human:sato", at: "2026-11-20T10:00:00+09:00" };
  const told = { agreed_by: "x", agreed_at: "2026-11-20", basis: "/d/m.md" };
  const of = (fm: Frontmatter) =>
    agreementIssues(
      withFiles(base, [
        {
          path: "d/t.md",
          text: serializeDocument({ generated, ...fm }, "\nText.\n"),
        },
      ]),
    )
      .filter((i) => i.file === "d/t.md")
      .map((i) => i.summary);
  const finalized = { ...generated };
  for (const type of ["Decision", "Approval", "Agreement"]) {
    expect(of({ type, finalized })).toEqual([
      "finalized has no agreed_by, agreed_at, basis",
    ]);
    expect(of({ type, finalized: { ...finalized, ...told } })).toEqual([]);
    expect(
      of({ type, finalized: { ...finalized, ...told, basis: undefined } }),
    ).toEqual(["finalized has no basis"]);
    // Never asked for, or taken back; and a draft has none yet.
    expect(of({ type, finalized: { ...finalized, migrated: true } })).toEqual(
      [],
    );
    const revoked = { ...generated, reason: "x" };
    expect(of({ type, finalized: { ...finalized, revoked } })).toEqual([]);
    expect(of({ type })).toEqual([]);
  }
  for (const type of ["Meeting", "Communication", "Evidence"]) {
    expect(of({ type, finalized })).toEqual([]);
  }
});
