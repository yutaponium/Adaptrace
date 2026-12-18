// Checks the imports between the files of src/ (ADR-132): no import
// cycle, and each file imports only files of its own layer or a lower one.
// `import type` counts too, as it says where a file belongs all the same.
// Exits 1 with each problem when there is one.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";

// The relative imports of a source text, as written ("./bundle", "../x"):
// a string after `from` (`import ... from`, `export ... from`), after a
// bare `import`, or in `import(...)`, dynamic or in a type. Comments,
// templates and regular expressions are skipped, so that an import written
// in one is not read.
export function importsOf(text: string): string[] {
  const found = new Set<string>();
  const tokens = tokensOf(text);
  tokens.forEach((t, i) => {
    if (t.kind !== "string" || !/^\.{1,2}\//.test(t.value)) return;
    const before = tokens[i - 1];
    const two = tokens[i - 2];
    if (
      (before?.kind === "word" &&
        (before.value === "from" || before.value === "import")) ||
      (before?.value === "(" &&
        two?.kind === "word" &&
        two.value === "import" &&
        tokens[i + 1]?.value === ")")
    ) {
      found.add(t.value);
    }
  });
  return [...found];
}

interface Token {
  kind: "word" | "string" | "punct";
  value: string;
}

// Words that a regular expression can follow, unlike a value.
const BEFORE_REGEX = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "yield",
  "await",
]);

// The tokens of a source text that the imports are read from: words,
// strings (their value) and punctuation. Comments, templates and regular
// expressions are passed over; numbers and other words are words.
export function tokensOf(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  // Whether a "/" here starts a regular expression: not after a value.
  const regexAllowed = () => {
    const last = tokens[tokens.length - 1];
    if (last === undefined) return true;
    if (last.kind === "string") return false;
    if (last.kind === "word") return BEFORE_REGEX.has(last.value);
    return !(last.value === ")" || last.value === "]" || last.value === "}");
  };
  // The end of a template that starts at `start` (the backtick), past its
  // ${...} parts, strings and nested templates.
  const skipTemplate = (start: number): number => {
    let j = start + 1;
    while (j < text.length && text[j] !== "`") {
      if (text[j] === "\\") j += 2;
      else if (text[j] === "$" && text[j + 1] === "{") {
        let depth = 1;
        j += 2;
        while (j < text.length && depth > 0) {
          const c = text[j];
          if (c === "{") depth++;
          else if (c === "}") depth--;
          else if (c === "`") j = skipTemplate(j) - 1;
          else if (c === '"' || c === "'") j = skipString(j) - 1;
          j++;
        }
      } else j++;
    }
    return j + 1;
  };
  const skipString = (start: number): number => {
    const quote = text[start];
    let j = start + 1;
    while (j < text.length && text[j] !== quote && text[j] !== "\n") {
      j += text[j] === "\\" ? 2 : 1;
    }
    return j + 1;
  };
  while (i < text.length) {
    const c = text[i] ?? "";
    const next = text[i + 1];
    if (/\s/.test(c)) i++;
    else if (c === "/" && next === "/") {
      const end = text.indexOf("\n", i);
      i = end < 0 ? text.length : end;
    } else if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 2;
    } else if (c === '"' || c === "'") {
      const end = skipString(i);
      tokens.push({ kind: "string", value: text.slice(i + 1, end - 1) });
      i = end;
    } else if (c === "`") {
      i = skipTemplate(i);
      tokens.push({ kind: "string", value: "" });
    } else if (c === "/" && regexAllowed()) {
      let j = i + 1;
      let inClass = false;
      while (j < text.length && text[j] !== "\n") {
        const d = text[j];
        if (d === "\\") j++;
        else if (d === "[") inClass = true;
        else if (d === "]") inClass = false;
        else if (d === "/" && !inClass) break;
        j++;
      }
      i = j + 1;
      while (i < text.length && /[a-z]/i.test(text[i] ?? "")) i++;
      tokens.push({ kind: "string", value: "" });
    } else if (/[\w$]/.test(c)) {
      let j = i;
      while (j < text.length && /[\w$]/.test(text[j] ?? "")) j++;
      tokens.push({ kind: "word", value: text.slice(i, j) });
      i = j;
    } else {
      tokens.push({ kind: "punct", value: c });
      i++;
    }
  }
  return tokens;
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
    const targets = importsOf(text).flatMap((spec) => {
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

// The problems with the layers: a file in no layer, an import of a higher
// layer, and an import between cli/ and mcp/.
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
  const graph = importGraph("src");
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
