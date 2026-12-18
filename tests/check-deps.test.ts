import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cyclesOf, importGraph, importsOf } from "../scripts/check-deps";

test("importsOf reads the relative imports, type-only and re-exports too", () => {
  const text = [
    'import { a } from "./a";',
    'import type { B } from "../b";',
    "import {",
    "  c,",
    "  d,",
    '} from "./c";',
    'export { e } from "./e";',
    'import { readFileSync } from "node:fs";',
    '// import { x } from "./commented";',
  ].join("\n");
  expect(importsOf(text).sort()).toEqual(["../b", "./a", "./c", "./e"]);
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

test("src/ has no import cycle (ADR-132)", () => {
  expect(cyclesOf(importGraph("src"))).toEqual([]);
});
