import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { V1_KEYS } from "../src/hash";
import { validate } from "../src/validate";
import { contentShapeIssues, type ShapeIssue } from "../src/yaml-shape";

const issues = (yaml: string): ShapeIssue[] => {
  let fm: Record<string, unknown> | null = null;
  try {
    fm = Bun.YAML.parse(yaml) as Record<string, unknown>;
  } catch {}
  return contentShapeIssues(yaml, fm, V1_KEYS).sort();
};

test("content keys in the shape JSON has pass, however they are written (ADR-091)", () => {
  for (const yaml of [
    "title: Hello !world & *x",
    "title: Don't stop",
    'title: "a: !b"\ndepends_on: [/a, /b]',
    "title: |\n  a !b &c *d\n  - e\nstate: x",
    "sources:\n  - title: a\n    resource: b # c !d\n  - title: e\n    resource: f",
    "sources:\n- title: a\n  sha256: x",
    'title: "multi\n  line !x"\nstate: y',
    "sources:\n  - title: a\n  - title: a",
    "depends_on:\n  - /a # &x\n  - '/b'",
    "\"title\": a\n'depends_on': /b",
    "title: >-\n  folded\n  text\n\n  para\nstate: x",
    "title: Support\n  *starred* item",
    "title: ?foo !bar",
    "sources:\n  - title: x\n    tags: [title: 1]",
    "url:x: y\ntitle: a",
    'title: x\n"a\\x41": b',
    "type: Task\nmeta: {\n  a: 1\n}",
    "depends_on: [\n  /a,\n  /b\n]",
    "{}",
    "  title: a\n  type: Task",
    "title: 'it''s'\nsources: [{title: \"a\\tb\", url: 'x'}]",
    "title: a\ndescription: |\n  \tindented with tab",
    "title: a\nnote: x\n  \tcontinued",
    'title: "a\\t\n  b"',
    "title: |\n  a\n    \nstate: x",
    "title: |-\n  foo",
    // A full-width space is text, not YAML whitespace.
    "title: タスク\u3000#12",
    "title: 対応:\u3000詳細",
    "title: \u3000先頭",
    "title: 仕様\u3000",
    "depends_on: [/a.md,\u3000/b.md]",
    "title: a\u00a0#b",
    "title: |\n  foo",
    'title: "Release \u{1F600}"',
    "title: 'a \u{1F680}'",
    "title: |\n  foo\n",
    'title: "\\x01 and \\U0001F600"',
    "title: |\n  a\n \t \nstate: x",
    "{title: a, state: !foo x}",
    "{type: Task, title: a, 2024: note, true: b, null: c}",
    "type: Task\nnotes:\n- &a k: v\n  k2: v2\n- b\ntitle: x",
    "notes:\n- !t k: v\n  k2: v2\ntitle: x",
    // A value on its own line: measured from its key.
    "title:\n  |\n a\n",
    "title:\n  |1\n   a\n",
    "title:\n  foo\n bar\n",
    "depends_on:\n  -\n    foo\n   bar",
    "type: Task\ntitle: |+\n  a\n",
    "sources:\n  - { title: a, __proto__: b }",
    "sources:\n  - title: a\n    __proto__: b",
    'title: "a\\\n\n  b"',
    "type: Task\ntitle: x\n...",
    "{title: a, meta: &x 1, other: *x}",
    // Outside the content keys, YAML is not checked.
    "title: x\nstate: !foo y\nmeta: &a 1\nother: *a",
  ]) {
    expect({ yaml, found: issues(yaml) }).toEqual({ yaml, found: [] });
  }
});

test("the YAML features whose result differs between parsers are found in the content keys (ADR-091)", () => {
  const cases: [string, ShapeIssue[]][] = [
    ["title: !!str 12", ["tag"]],
    ["\ufefftitle: !!float 1", ["tag"]],
    ["type: Task\nx: &a [1]\rtitle: *a\n", ["anchor"]],
    ["x: 1\r<<: {title: a}", ["merge-key"]],
    ["x: 1\rdepends_on: .inf", ["non-finite-number"]],
    ["\ufeff{title: !foo 1}", ["tag"]],
    ["depends_on: &d [/a]", ["anchor"]],
    ["sources:\n  - &s { title: a }\n  - *s", ["anchor"]],
    ["base: &b { title: x }\n<<: *b", ["merge-key"]],
    ['base: &b {depends_on: [/x]}\ntype: Task\n"<<": *b', ["merge-key"]],
    ['{base: &b {title: x}, "<<": *b}', ["merge-key"]],
    ["sources:\n  - title: a\n    title: b", ["duplicate-key"]],
    ["title: a\ntitle: b", ["duplicate-key"]],
    ["sources:\n  - 1: a", ["non-string-key"]],
    ["sources:\n  - {true: a}", ["non-string-key"]],
    ["sources:\n  - ? title\n    : a", ["explicit-key"]],
    ["sources:\n  - size: -0x1f", ["parser-difference"]],
    ["sources:\n  - size: 0x10000000000000000", ["parser-difference"]],
    ["sources:\n  - size: .inf", ["non-finite-number"]],
    ["? title\n: x", ["explicit-key"]],
    ["{title: !!str x}", ["tag"]],
    ["{<<: {title: x}, type: Task}", ["merge-key"]],
    ["{title: .inf}", ["non-finite-number"]],
    ["{x: &k title, *k : y, depends_on: [/a]}", ["unreadable"]],
    ["{[title]: y, depends_on: [/a]}", ["non-string-key", "unreadable"]],
    ['title: "\\ud83d\\ude00"', ["ambiguous-text"]],
    ["title: a\x01b", ["ambiguous-text"]],
    ['title: "a\x7fb"', ["ambiguous-text"]],
    ["sources:\n  - { {a: 1}: x }", ["non-string-key"]],
    ["{sources: [{size: .nan}]}", ["non-finite-number"]],
    ["&k title: x", ["unreadable"]],
    ["sources:\n  - title: |\n      text\n    resource: !!binary x", ["tag"]],
    [
      "sources:\n  - title: |\n      text\n    resource: a\n    resource: b",
      ["duplicate-key"],
    ],
    ["  title: !!str 12\n  type: Task", ["tag"]],
    ['sources: [{"title":!!str 12}]', ["tag"]],
    ['sources: [{"title":1,"title":2}]', ["duplicate-key"]],
    ['sources: [{"\\u0061": 1, a: 2}]', ["duplicate-key"]],
  ];
  for (const [yaml, want] of cases) {
    expect({ yaml, found: issues(yaml) }).toEqual({ yaml, found: want });
  }
});

test("validate reports a content key written with a tag as an error (ADR-091)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-shape-"));
  try {
    await mkdir(join(dir, "tasks"));
    await writeFile(
      join(dir, "tasks/t.md"),
      "---\ntype: Task\ntitle: !!str 12\n---\n\n# T\n",
    );
    const found = validate(await loadBundle(dir)).filter(
      (i) => i.code === "non-json-content",
    );
    expect(found.map((i) => [i.severity, i.file])).toEqual([
      ["error", "tasks/t.md"],
    ]);
    expect(found[0]?.message).toContain("a tag (!)");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a block scalar last in the frontmatter is read as the spec reads the text, each line ended with a break (ADR-091)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-shape-"));
  try {
    await mkdir(join(dir, "tasks"));
    // Keep: the blank line before the delimiter is a break of the value
    // to a parser that reads the text so; Bun does not keep it.
    await writeFile(
      join(dir, "tasks/k.md"),
      "---\ntype: Task\ntitle: |+\n  a\n\n---\n\n# K\n",
    );
    // Clip: the same for every parser.
    await writeFile(
      join(dir, "tasks/c.md"),
      "---\ntype: Task\ntitle: |\n  a\n\n---\n\n# C\n",
    );
    const found = validate(await loadBundle(dir))
      .filter((i) => i.code === "non-json-content")
      .map((i) => i.file);
    expect(found).toEqual(["tasks/k.md"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
