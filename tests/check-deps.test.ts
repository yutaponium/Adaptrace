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

test("importsOf reads the relative imports: type-only, re-exports, bare and import()", () => {
  const text = [
    'import { a } from "./a";',
    'import type { B } from "../b";',
    "import {",
    "  c,",
    "  d,",
    '} from "./c";',
    'export { e } from "./e";',
    'import "./side-effect";',
    'const { f } = await import("./dynamic");',
    '  draft: import("../records/propose").Proposal | null;',
    'const g = await import("node:fs");',
    'import { readFileSync } from "node:fs";',
    '// import { x } from "./commented";',
    '// moved from import("../cli/shared")',
    'const h = 1; // lazy: import("./trailing")',
    '/* import("./block") */',
    "/**",
    ' * @see import("./doc")',
    " */",
    'const url = "https://example.com/import";',
    "const re = /\\/*$/;",
    'const p = "a/*";',
    'import { late } from "./late";',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a template in the source text
    'const q = `import("./in-template") ${"}"} ${`import("./nested")`}`;',
    "const r = 'import(\"./in-string\")';",
    'const div = a / b; import { afterDivision } from "./after-division";',
    "/* closes */",
  ].join("\n");
  expect(importsOf(text).sort()).toEqual([
    "../b",
    "../records/propose",
    "./a",
    "./after-division",
    "./c",
    "./dynamic",
    "./e",
    "./late",
    "./side-effect",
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

test("src/ has no import cycle, and the layers hold (ADR-132)", () => {
  const graph = importGraph("src");
  expect(cyclesOf(graph)).toEqual([]);
  expect(layerProblems(graph)).toEqual([]);
});
