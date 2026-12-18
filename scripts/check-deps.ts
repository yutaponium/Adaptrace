// Checks the imports between the files of src/ (ADR-132): no import
// cycle. `import type` counts too, as it says where a file belongs all the
// same. Exits 1 with each cycle when there is one.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";

// The relative imports of a source text, as written ("./bundle", "../x").
export function importsOf(text: string): string[] {
  const found = new Set<string>();
  const pattern =
    /^\s*(?:import|export)\b[^;'"]*?\bfrom\s*["'](\.{1,2}\/[^"']+)["']/gm;
  for (const m of text.matchAll(pattern)) {
    if (m[1] !== undefined) found.add(m[1]);
  }
  return [...found];
}

// The import graph of the .ts files under `root`, by path relative to it.
export function importGraph(root: string): Map<string, string[]> {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".ts")) files.push(relative(root, path));
    }
  };
  walk(root);
  const known = new Set(files);
  const graph = new Map<string, string[]>();
  for (const file of files.sort()) {
    const text = readFileSync(join(root, file), "utf8");
    const targets = importsOf(text).flatMap((spec) => {
      const base = normalize(join(dirname(file), spec));
      const target = [base, `${base}.ts`, join(base, "index.ts")].find((p) =>
        known.has(p),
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

if (import.meta.main) {
  const cycles = cyclesOf(importGraph("src"));
  if (cycles.length > 0) {
    console.error(
      `check-deps: ${cycles.length} import cycle(s) in src/ (ADR-132):`,
    );
    for (const c of cycles) console.error(`  ${c.join(", ")}`);
    process.exit(1);
  }
  console.log("check-deps: no import cycle in src/");
}
