// Checks the imports between the files of src/ (ADR-132): no import
// cycle, and each file imports only files of its own layer or a lower one.
// `import type` counts too, as it says where a file belongs all the same.
// Exits 1 with each problem when there is one.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";

const transpiler = new Bun.Transpiler({ loader: "ts" });

// `text` with its type-only imports written as value imports, so that the
// transpiler, which drops types, reports them too: `import type`,
// `export type { ... } from`, and `type` before a name in braces.
export function withTypeImports(text: string): string {
  return (
    text
      // A shebang line, which the transpiler does not take.
      .replace(/^#!.*/, "")
      .replace(/^(\s*import)\s+type(?=\s+[\w${*])/gm, "$1")
      .replace(/^(\s*export)\s+type(?=\s*[{*])/gm, "$1")
      .replace(
        /^(\s*(?:import|export)\s*\{)([^}]*)(\})/gm,
        (_, open: string, names: string, close: string) =>
          open + names.replace(/\btype\s+/g, "") + close,
      )
  );
}

// The relative imports of a source text, as written ("./bundle", "../x"):
// static and dynamic, type-only too. Bun's transpiler reads them, past
// comments, strings, templates and regular expressions; it throws on a text
// it cannot parse. An `import("./x")` it does not report as a dynamic import
// is one in a type (or in a comment or a string): it throws for one, as it
// cannot be told from the others; write `import type` instead.
export function importsOf(text: string): string[] {
  const relative = (path: string) => /^\.{1,2}\//.test(path);
  const found = transpiler
    .scanImports(withTypeImports(text))
    .map((i) => i.path)
    .filter(relative);
  const calls = [
    ...text.matchAll(/\bimport\s*\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g),
  ].flatMap((m) => (m[1] === undefined ? [] : [m[1]]));
  const unread = calls.filter((c) => !found.includes(c));
  if (unread.length > 0) {
    throw new Error(
      `import(${unread.map((u) => JSON.stringify(u)).join(", ")}) is no dynamic import: in a type, write import type instead (or reword the comment or string)`,
    );
  }
  return [...new Set(found)];
}

// The import graph of the .ts files under `root`, by path relative to it,
// with "/" on every platform.
export function importGraph(root: string): Map<string, string[]> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".ts")) {
        files.push(relative(root, path).split(sep).join("/"));
      }
    }
  };
  walk(root);
  const known = new Set(files);
  const graph = new Map<string, string[]>();
  for (const file of files.sort()) {
    const text = readFileSync(join(root, file), "utf8");
    let specs: string[];
    try {
      specs = importsOf(text);
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const targets = specs.flatMap((spec) => {
      const base = posix.normalize(posix.join(posix.dirname(file), spec));
      const target = [base, `${base}.ts`, posix.join(base, "index.ts")].find(
        (p) => known.has(p),
      );
      return target === undefined ? [] : [target];
    });
    graph.set(file, [...new Set(targets)].sort());
  }
  return graph;
}

// The cycles of a graph: each strongly connected component of more than
// one file, or a file that imports itself, sorted.
export function cyclesOf(graph: ReadonlyMap<string, string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const cycles: string[][] = [];
  let next = 0;
  const visit = (v: string) => {
    index.set(v, next);
    low.set(v, next);
    next++;
    stack.push(v);
    onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!graph.has(w)) continue;
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0));
      }
    }
    if (low.get(v) !== index.get(v)) return;
    const component: string[] = [];
    for (;;) {
      const w = stack.pop();
      if (w === undefined) break;
      onStack.delete(w);
      component.push(w);
      if (w === v) break;
    }
    if (component.length > 1 || (graph.get(v) ?? []).includes(v)) {
      cycles.push(component.sort());
    }
  };
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return cycles.sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));
}

// The layers of src/ (ADR-132), lowest first. A file imports files of its
// own layer or a lower one; cli/ and mcp/ do not import each other.
export const LAYERS: readonly { name: string; paths: readonly string[] }[] = [
  { name: "core", paths: ["core/"] },
  { name: "checks", paths: ["checks/"] },
  {
    name: "features",
    paths: ["records/", "analysis/", "backlog/", "llm/"],
  },
  { name: "output", paths: ["output.ts", "features.ts"] },
  { name: "entry", paths: ["cli.ts", "mcp.ts", "cli/", "mcp/"] },
];

// The index of the layer of a file (a path relative to src/), or -1 for a
// file in no layer.
export function layerOf(file: string): number {
  return LAYERS.findIndex((l) =>
    l.paths.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p)),
  );
}

// What reads and writes format 2 (specs/004): only migrate may, or a command
// would go on by the rules of an older format.
const OLD_FORMAT = "records/migrate/format2/";
const MIGRATE = "records/migrate/";

// The problems with the layers: a file in no layer, an import of a higher
// layer, an import between cli/ and mcp/, and one of an older format from
// outside migrate.
export function layerProblems(graph: ReadonlyMap<string, string[]>): string[] {
  const problems: string[] = [];
  const entry = (f: string) =>
    f.startsWith("cli/") ? "cli/" : f.startsWith("mcp/") ? "mcp/" : null;
  for (const [file, targets] of graph) {
    const layer = layerOf(file);
    if (layer < 0) {
      problems.push(
        `${file}: in no layer; put it in one of ${LAYERS.flatMap((l) => l.paths).join(", ")}`,
      );
      continue;
    }
    for (const target of targets) {
      const to = layerOf(target);
      if (to > layer) {
        problems.push(
          `${file} (${LAYERS[layer]?.name}) imports ${target} (${LAYERS[to]?.name}), a higher layer`,
        );
      }
      if (target.startsWith(OLD_FORMAT) && !file.startsWith(MIGRATE)) {
        problems.push(
          `${file} imports ${target}: only ${MIGRATE} reads an older format`,
        );
      }
      const [a, b] = [entry(file), entry(target)];
      if (a !== null && b !== null && a !== b) {
        problems.push(
          `${file} imports ${target}: ${a} and ${b} do not import each other`,
        );
      }
    }
  }
  return problems;
}

if (import.meta.main) {
  let graph: Map<string, string[]>;
  try {
    graph = importGraph("src");
  } catch (e) {
    console.error(`check-deps: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
  const cycles = cyclesOf(graph);
  const problems = layerProblems(graph);
  for (const c of cycles) problems.push(`import cycle: ${c.join(", ")}`);
  if (problems.length > 0) {
    console.error(
      `check-deps: ${problems.length} problem(s) in src/ (ADR-132):`,
    );
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log("check-deps: no import cycle, and the layers hold in src/");
}
