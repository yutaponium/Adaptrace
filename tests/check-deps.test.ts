import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cyclesOf,
  importGraph,
  importsOf,
  layerOf,
  layerProblems,
} from "../scripts/check-deps";

test("importsOf reads the relative imports: type-only, re-exports, bare and dynamic", () => {
  const text = [
    'import { a } from "./a";',
    'import type { B } from "../b";',
    "import {",
    "  type C,",
    "  type D,",
    '} from "./c";',
    'import type * as NS from "./ns";',
    'export { e } from "./e";',
    'export type { F } from "./f";',
    "export type Alias = string;",
    'import "./side-effect";',
    'const { g } = await import("./dynamic");',
    'const h = await import("node:fs");',
    '// import { x } from "./commented";',
    '/* import { y } from "./block" */',
    'const url = "https://example.com/import";',
    // Places a hand-written tokenizer misreads (code review of ADR-132).
    "const re = /\\/*$/;",
    'const p = "a/*";',
    'import { late } from "./late";',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a template in the source text
    'const s = `${v.replace(/"/g, "")}`;',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a template in the source text
    "const n = x! / 2 + `/${y}`;",
    "if (x) /`/.test(y);",
    'import { last } from "./last";',
  ].join("\n");
  expect(importsOf(text).sort()).toEqual([
    "../b",
    "./a",
    "./c",
    "./dynamic",
    "./e",
    "./f",
    "./last",
    "./late",
    "./ns",
    "./side-effect",
  ]);
});

test("importsOf refuses an import() in a type, and a text it cannot parse", () => {
  expect(() => importsOf('let x: import("./t").T;')).toThrow(
    'import("./t") is no dynamic import',
  );
  expect(() => importsOf("const x = `unterminated")).toThrow();
  expect(importsOf('#!/usr/bin/env bun\nimport { a } from "./a";')).toEqual([
    "./a",
  ]);
});

test("cyclesOf finds each cycle once, and a file importing itself", () => {
  const graph = new Map([
    ["a.ts", ["b.ts"]],
    ["b.ts", ["c.ts"]],
    ["c.ts", ["a.ts"]],
    ["d.ts", ["a.ts"]],
    ["e.ts", ["e.ts"]],
  ]);
  expect(cyclesOf(graph)).toEqual([["a.ts", "b.ts", "c.ts"], ["e.ts"]]);
  expect(
    cyclesOf(
      new Map([
        ["a.ts", ["b.ts"]],
        ["b.ts", []],
      ]),
    ),
  ).toEqual([]);
});

test("importGraph resolves paths across directories", () => {
  const root = mkdtempSync(join(tmpdir(), "check-deps-"));
  mkdirSync(join(root, "cli"));
  writeFileSync(join(root, "core.ts"), 'import { x } from "./cli/run";\n');
  writeFileSync(join(root, "cli", "run.ts"), 'import { y } from "../core";\n');
  const graph = importGraph(root);
  expect(graph.get("core.ts")).toEqual(["cli/run.ts"]);
  expect(cyclesOf(graph)).toEqual([["cli/run.ts", "core.ts"]]);
});

test("layerOf places a file by its directory, or the files at the top", () => {
  expect(layerOf("core/bundle.ts")).toBe(0);
  expect(layerOf("checks/validate.ts")).toBe(1);
  expect(layerOf("records/stamp.ts")).toBe(2);
  expect(layerOf("llm/assess.ts")).toBe(2);
  expect(layerOf("output.ts")).toBe(3);
  expect(layerOf("cli/commands/stamp.ts")).toBe(4);
  expect(layerOf("mcp.ts")).toBe(4);
  expect(layerOf("stray.ts")).toBe(-1);
  expect(layerOf("corex/a.ts")).toBe(-1);
});

test("layerProblems tells an import of a higher layer, a file in no layer, and cli/ and mcp/", () => {
  const graph = new Map([
    ["core/a.ts", ["checks/b.ts"]],
    ["checks/b.ts", ["core/a.ts"]],
    ["records/c.ts", ["analysis/d.ts", "checks/b.ts"]],
    ["analysis/d.ts", ["records/c.ts"]],
    ["mcp/tools/e.ts", ["cli/shared.ts", "output.ts"]],
    ["cli/shared.ts", ["records/c.ts"]],
    ["cli.ts", ["mcp.ts"]],
    ["mcp.ts", []],
    ["stray.ts", []],
  ]);
  const problems = layerProblems(graph);
  expect(problems).toHaveLength(3);
  expect(problems[0]).toContain(
    "core/a.ts (core) imports checks/b.ts (checks)",
  );
  expect(problems[1]).toContain("mcp/tools/e.ts imports cli/shared.ts");
  expect(problems[2]).toContain("stray.ts: in no layer");
});

test("layerProblems tells an import of an older format from outside migrate", () => {
  const old = "records/migrate/format2/seen.ts";
  const graph = new Map([
    ["records/migrate/index.ts", [old]],
    ["records/migrate/format2/record.ts", [old]],
    ["records/review.ts", [old]],
    ["cli/commands/migrate.ts", ["records/migrate/index.ts", old]],
    [old, []],
  ]);
  const problems = layerProblems(graph);
  expect(problems).toHaveLength(2);
  expect(problems[0]).toContain(`records/review.ts imports ${old}`);
  expect(problems[1]).toContain(`cli/commands/migrate.ts imports ${old}`);
});

test("src/ has no import cycle, and the layers hold (ADR-132)", () => {
  const graph = importGraph("src");
  expect(cyclesOf(graph)).toEqual([]);
  expect(layerProblems(graph)).toEqual([]);
});
