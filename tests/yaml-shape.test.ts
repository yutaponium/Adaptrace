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
    // Outside the content keys, YAML is not checked.
    "title: x\nstate: !foo y\nmeta: &a 1\nother: *a",
  ]) {
    expect({ yaml, found: issues(yaml) }).toEqual({ yaml, found: [] });
  }
});

test("the YAML features whose result differs between parsers are found in the content keys (ADR-091)", () => {
  const cases: [string, ShapeIssue[]][] = [
    ["title: !!str 12", ["tag"]],
    ["depends_on: &d [/a]", ["anchor"]],
    ["sources:\n  - &s { title: a }\n  - *s", ["anchor"]],
    ["base: &b { title: x }\n<<: *b", ["merge-key"]],
    ["sources:\n  - title: a\n    title: b", ["duplicate-key"]],
    ["title: a\ntitle: b", ["duplicate-key"]],
    ["sources:\n  - 1: a", ["non-string-key"]],
    ["sources:\n  - {true: a}", ["non-string-key"]],
    ["sources:\n  - ? title\n    : a", ["explicit-key"]],
    ["sources:\n  - size: -0x1f", ["signed-hex-octal"]],
    ["sources:\n  - size: .inf", ["non-finite-number"]],
    ["? title\n: x", ["unreadable-root-key"]],
    ["{title: x}", ["unreadable-root-key"]],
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
