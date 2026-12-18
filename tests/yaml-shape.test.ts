import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate } from "../src/checks/validate";
import { loadBundle } from "../src/core/bundle";
import { V1_KEYS } from "../src/core/hash";
import {
  contentShapeIssues,
  type ShapeIssue,
  yamlText,
} from "../src/core/yaml-shape";

// As validate reads it: each line ended with a break.
const issues = (yaml: string): ShapeIssue[] => {
  const text = yamlText(yaml.split("\n"));
  let fm: Record<string, unknown> | null = null;
  try {
    fm = Bun.YAML.parse(text) as Record<string, unknown>;
  } catch {}
  return contentShapeIssues(text, fm, V1_KEYS).sort();
};

test("the simple forms pass (ADR-091)", () => {
  for (const yaml of [
    "title: Hello !world & *x",
    "title: Don't stop",
    'title: "a: !b"\ndepends_on: [/a, /b]',
    "title: 'it''s' # a comment",
    "depends_on: /a.md",
    "depends_on:\n  - /a # &x\n  - '/b'",
    "depends_on:\n- /a\n- /b",
    "depends_on: []\nblocks:\nsupersedes: null",
    "sources:\n  - title: a\n    resource: b # c !d\n  - title: e\n    resource: f",
    "sources:\n- title: a\n  sha256: x",
    "sources: [{ title: a, resource: r.pdf }, rfp]",
    'sources: [{"title":"a","authors":["x"]}]',
    "state: &k x\n&n meta: 1\n!!str other: 2\ntitle: a",
    "? other\n: 1\ntitle: a",
    "sources:\n  - { title: a, authors: [x, y] }\n  - title: b\n    authors: [z]",
    "sources:\n  - rfp\n  - { title: b }",
    // As Adaptrace writes a list in an item of sources.
    'sources:\n  - title: a\n    authors:\n      - x\n      - "y"\n    empty: []\n  - rfp',
    "sources:\n- title: a\n  authors:\n  - x\n  note:",
    "title: 12",
    "title: 2026-12-01",
    // As Adaptrace writes values: one line, escaped.
    'title: "a\\nb"',
    'title: "\\x01 and \\U0001F600"',
    "title: Release 😀",
    "title: 'a 🚀'",
    'title: "Launch 🚀"',
    'title: "a\uFEFFb"',
    // A full-width space is text, not YAML whitespace.
    "title: タスク　#12",
    "title: 対応:　詳細",
    "title: 　先頭",
    "title: 仕様　",
    // A line separator is text in YAML 1.2, in a value or a comment.
    "title: a\u2028b",
    "title: 'a\u2029b'\n# c\u2028d\ndepends_on:\n  # e\u2028f\n  - /a",
    "depends_on: [/a.md,　/b.md]",
    // Outside the content keys, YAML is not checked.
    "title: x\nstate: !foo y\nmeta: &a 1\nother: *a\nnote: |\n  title: not a key\n  - z",
    "type: Task\nnotes:\n- &a k: v\n  k2: v2\ntitle: x",
    "{}",
  ]) {
    expect({ yaml, found: issues(yaml) }).toEqual({ yaml, found: [] });
  }
});

test("other forms in the content keys are reported (ADR-091)", () => {
  const cases: [string, ShapeIssue[]][] = [
    // Not a simple form.
    ['title: "multi\n  line"', ["form"]],
    ["title: Support\n  continued", ["form"]],
    ["title: |\n  text", ["form"]],
    ["title: >-\n  text", ["form"]],
    ["title: !!str 12", ["form"]],
    ["depends_on: &d [/a]", ["form"]],
    ["depends_on: [\n  /a,\n  /b\n]", ["form"]],
    ["depends_on:\n  - - /a", ["form"]],
    ["depends_on:\n  - /a\n   - /b", ["form"]],
    ["depends_on: [[/a]]", ["form"]],
    ["depends_on:\n  - [/a, /b]", ["form"]],
    ["sources:\n  - rfp\n  - [a, b]", ["form"]],
    ["sources:\n  - title: a\n    authors:\n      - [x]", ["form"]],
    ["sources:\n  - title: a\n    authors:\n      - x\n     - y", ["form"]],
    // A content key spelled otherwise, beside a simple line.
    ['"title": y\ntitle: x', ["form"]],
    ["'title': y\ntitle: x", ["form"]],
    ["title : y\ntitle: x", ["form"]],
    ["? title\n: y\ntitle: x", ["form"]],
    ["!!str title: y\ntitle: x", ["form"]],
    ["&a title: y\ntitle: x", ["form"]],
    ["!!str &a 'title': y\ntitle: x", ["form"]],
    ["state: &k title\n*k : y\ntitle: x", ["form"]],
    ["? !!str title\n: y\ntitle: x", ["form"]],
    ["? &a title\n: y\ntitle: x", ["form"]],
    ["? |-\n  title\n: y\ntitle: x", ["form"]],
    ["?\n  title\n: y\ntitle: x", ["form"]],
    ["? [a]\n: y\ntitle: x", ["form"]],
    ["sources:\n  - title: a\n    nested:\n      k: v", ["form"]],
    ["sources:\n  - <<: *s\n    title: a", ["form"]],
    ["sources:\n  - ? title\n    : a", ["form"]],
    ["base: &b { title: x }\n<<: *b", ["form"]],
    ["{title: x}", ["form"]],
    ["  title: a\n  type: Task", ["form"]],
    ['"title": a', ["form"]],
    ["x: 1\rtitle: !!str a", ["form"]],
    // Within the simple forms, otherwise reported.
    ["sources:\n  - title: a\n    title: b", ["duplicate-key"]],
    ["sources: [{ title: 1, title: 2 }]", ["duplicate-key"]],
    ["title: a\ntitle: b", ["duplicate-key"]],
    ["sources:\n  - 1: a", ["non-string-key"]],
    ["sources: [{ true: a }]", ["non-string-key"]],
    ["sources:\n  - size: .inf", ["non-finite-number"]],
    ["sources:\n  - size: -0x1f", ["parser-difference"]],
    ["sources:\n  - size: 0x10000000000000000", ["parser-difference"]],
    ['title: "\\ud83d\\ude00"', ["ambiguous-text"]],
    ["title: a\x01b", ["ambiguous-text"]],
    ["title: a\uFEFFb", ["ambiguous-text"]],
    ["title: 'a\uFEFFb'", ["ambiguous-text"]],
  ];
  for (const [yaml, want] of cases) {
    expect({ yaml, found: issues(yaml) }).toEqual({ yaml, found: want });
  }
});

test("validate reports a content key in another form as an error (ADR-091)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-shape-"));
  try {
    await mkdir(join(dir, "tasks"));
    await writeFile(
      join(dir, "tasks/t.md"),
      "---\ntype: Task\ntitle: !!str 12\n---\n\n# T\n",
    );
    await writeFile(
      join(dir, "tasks/u.md"),
      "---\ntype: Task\ntitle: U\nnote: |\n  free text\n---\n\n# U\n",
    );
    const found = validate(await loadBundle(dir)).filter(
      (i) => i.code === "non-json-content",
    );
    expect(found.map((i) => [i.severity, i.file])).toEqual([
      ["error", "tasks/t.md"],
    ]);
    expect(found[0]?.message).toContain("one-line scalar");
    // The short line, without how the simple forms are written.
    expect(found[0]?.summary).toBe(
      "the content keys are not in the simple forms",
    );
    expect(found[0]?.advice).toContain("fix it by hand: ");
    expect(found[0]?.advice).toContain("one-line scalar");
    // The kind of form is named when it is not the general one.
    await writeFile(
      join(dir, "tasks/t.md"),
      "---\ntype: Task\ntitle: T\ntitle: U\n---\n\n# T\n",
    );
    const twice = validate(await loadBundle(dir)).find(
      (i) => i.code === "non-json-content",
    );
    expect(twice?.summary).toBe(
      "the content keys are not in the simple forms (a key given twice)",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("what Adaptrace writes for content keys is in the simple forms (ADR-091)", async () => {
  const { serializeDocument, editFrontmatter } = await import(
    "../src/core/frontmatter"
  );
  const fm = {
    type: "Task",
    title: 'a: "b" #c\nd',
    depends_on: ["/a", "/b"],
    sources: [
      { title: "yes", authors: ["x", "y"], size: 12, empty: [] },
      "rfp",
    ],
  };
  for (const text of [
    serializeDocument(fm, ""),
    editFrontmatter("---\ntype: Task\ntitle: A\n---\n", fm),
  ]) {
    const lines = text.split("\n");
    const end = lines.indexOf("---", 1);
    const yaml = yamlText(lines.slice(1, end));
    const read = Bun.YAML.parse(yaml) as Record<string, unknown>;
    expect(contentShapeIssues(yaml, read, V1_KEYS)).toEqual([]);
  }
});

test("Adaptrace writes characters YAML does not allow as they are with escapes (ADR-091)", async () => {
  const { serializeDocument } = await import("../src/core/frontmatter");
  const fm = {
    type: "Task",
    title: "a\u0080b\uFFFF",
    sources: [{ title: "x\u009f", "k\u0080": "v", "\uFEFF": 1 }],
  };
  const text = serializeDocument(fm, "");
  expect(text).toContain('title: "a\\u0080b\\uffff"');
  const lines = text.split("\n");
  const yaml = yamlText(lines.slice(1, lines.indexOf("---", 1)));
  const read = Bun.YAML.parse(yaml) as Record<string, unknown>;
  expect(read.title).toBe(fm.title);
  expect(read.sources).toEqual(fm.sources);
  expect(contentShapeIssues(yaml, read, V1_KEYS)).toEqual([]);
});

test("escaped values stay whole and in the simple forms, however many (ADR-091)", async () => {
  const { serializeDocument } = await import("../src/core/frontmatter");
  const fm = {
    type: "Task",
    title: "a\u0081 b\u007f\u0085c \uFEFFd",
    depends_on: Array.from({ length: 12 }, (_, i) => `/t${i}\u0081.md`),
  };
  const text = serializeDocument(fm, "");
  const lines = text.split("\n");
  const yaml = yamlText(lines.slice(1, lines.indexOf("---", 1)));
  const read = Bun.YAML.parse(yaml) as Record<string, unknown>;
  expect(read.title).toBe(fm.title);
  expect(read.depends_on).toEqual(fm.depends_on);
  expect(contentShapeIssues(yaml, read, V1_KEYS)).toEqual([]);
});

test("a new document with content keys outside the simple forms is refused with what to change (ADR-091)", async () => {
  const { newDocument } = await import("../src/records/propose");
  const bundle = await loadBundle("tests/fixtures/edge");
  const r = newDocument(bundle, {
    path: "t/new.md",
    type: "Task",
    title: "New",
    frontmatter: { sources: [{ title: "RFP", meta: { page: 3 } }] },
  } as never);
  expect("error" in r && r.error).toContain("simple forms");
  expect("error" in r && r.error).toContain("change the values given");
});
