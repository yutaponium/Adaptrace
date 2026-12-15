import { expect, test } from "bun:test";
import { unifiedDiff } from "../src/diff";
import { extractLinks, forEachProseLine, tooDeep } from "../src/links";

test("a fence closes only with the same character and enough length", () => {
  const body = [
    "````markdown",
    "~~~",
    "```",
    "[inside](/a.md)",
    "````",
    "[outside](/b.md)",
  ].join("\n");
  expect(extractLinks(body).map((l) => l.target)).toEqual(["/b.md"]);
  const prose: string[] = [];
  forEachProseLine("~~~\n## x\n```\n~~~\n## y", (line) => prose.push(line));
  expect(prose).toEqual(["## y"]);
});

test("unifiedDiff shows a change to the final newline", () => {
  const diff = unifiedDiff("a\nb", "a\nb\n", "f.md");
  expect(diff).toContain("-b\n\\ No newline at end of file\n+b\n");
  expect(unifiedDiff("same\n", "same\n", "f.md")).toBe("");
});

test("link text may hold escaped brackets and backslashes", () => {
  const body = [
    "* [A \\[b\\]](a.md)",
    "* [c\\\\](c.md)",
    "* [d\\](e.md)",
    "* [x [y\\]] z](f.md)",
  ].join("\n");
  expect(extractLinks(body).map((l) => l.target)).toEqual([
    "a.md",
    "c.md",
    "f.md",
  ]);
});

test("a line of inline code that starts with three backticks opens no fence", () => {
  const body =
    "```npm test``` runs the tests\n[after](/a.md)\n````\n[in](/b.md)\n````";
  expect(extractLinks(body).map((l) => l.target)).toEqual(["/a.md"]);
  const prose: string[] = [];
  forEachProseLine("```a```\nb\n~~~ a`b\nc", (line) => prose.push(line));
  expect(prose).toEqual(["```a```", "b"]);
});

test("an escaped backtick opens no code span", () => {
  expect(extractLinks("\\``a [x](/missing.md)``").map((l) => l.target)).toEqual(
    ["/missing.md"],
  );
});

test("a code span closes only with a run of backticks of the same length", () => {
  const body = [
    "```a `[x](/x.md)` b``` runs",
    "``c ` [y](/y.md)`` [z](/z.md)",
    "`d`` [w](/w.md)",
  ].join("\n");
  expect(extractLinks(body).map((l) => l.target)).toEqual(["/z.md", "/w.md"]);
});

test("a body nested too deep is not parsed; ordinary ones are", () => {
  const started = performance.now();
  const quote = `${">".repeat(50000)} [a](a.md)`;
  expect(tooDeep(quote)).toBe(true);
  expect(extractLinks(quote)).toEqual([]);
  // Past the guard otherwise: a lone CR or a BOM before it.
  expect(tooDeep(`x\r${quote}`)).toBe(true);
  expect(tooDeep(`\uFEFF${quote}`)).toBe(true);
  // Many lines each under any per-line cap add up.
  const level = (i: number) => `${"  ".repeat(i)}- [a](a.md)`;
  const lines = [
    ...Array.from({ length: 100 }, (_, i) => level(i)),
    ...Array.from({ length: 5000 }, () => level(99)),
  ].join("\n");
  expect(tooDeep(lines)).toBe(true);
  expect(extractLinks(lines)).toEqual([]);
  expect(performance.now() - started).toBeLessThan(2000);
  // Markers in a row, mixed markers, and tabs count.
  expect(tooDeep(`${"- ".repeat(20000)}[a](a.md)`)).toBe(true);
  expect(tooDeep(`${"- > ".repeat(10000)}x`)).toBe(true);
  expect(
    tooDeep(
      Array.from({ length: 700 }, (_, i) => `${"\t".repeat(i)}- x`).join("\n"),
    ),
  ).toBe(true);
  // The guard reads each line once.
  const guard = performance.now();
  tooDeep(`>${" ".repeat(500000)}>x`);
  expect(performance.now() - guard).toBeLessThan(200);
  // A marker is one level, not two: 2800 lines of 30 quotes are read.
  const quotes = Array.from({ length: 2800 }, () => `${"> ".repeat(30)}x`).join(
    "\n",
  );
  expect(tooDeep(quotes)).toBe(false);
  // Too deep, the lines of fenced code are still left out.
  const prose: string[] = [];
  forEachProseLine(`${quote}\n\`\`\`\n## 2026/12/01\n\`\`\`\n## k`, (l) =>
    prose.push(l),
  );
  expect(prose).toEqual([quote, "## k"]);
  // Spaces alone, in a blank line or in a line of code, are not nesting.
  const body = `[a](a.md)\n${" ".repeat(300)}\n\`\`\`\n${" ".repeat(5000)}{}\n\`\`\``;
  expect(tooDeep(body)).toBe(false);
  expect(extractLinks(body).map((l) => l.target)).toEqual(["a.md"]);
  // A rule of dashes is not a list marker; ordinary nesting is read.
  expect(tooDeep("-".repeat(500))).toBe(false);
  const nested = Array.from({ length: 30 }, (_, i) => level(i)).join("\n");
  expect(extractLinks(nested)).toHaveLength(30);
});

test("lines are counted at LF only, as callers split them", () => {
  expect(extractLinks("a\r[b](b.md)\n[c](c.md)", 1)).toEqual([
    { target: "b.md", line: 1 },
    { target: "c.md", line: 2 },
  ]);
  const prose: string[] = [];
  forEachProseLine("a\r```\n# h\n```\n# k", (line) => prose.push(line));
  expect(prose).toEqual(["# k"]);
});

test("a byte order mark does not shift the lines", () => {
  expect(extractLinks("\uFEFF<https://x.com>\n[a](a.md)", 1)).toEqual([
    { target: "a.md", line: 2 },
  ]);
  const prose: string[] = [];
  forEachProseLine("\uFEFF# Log\n\n## 2026-12-16\n```\nx\n```", (l) =>
    prose.push(l),
  );
  expect(prose).toEqual(["\uFEFF# Log", "", "## 2026-12-16"]);
});
