import { expect, test } from "bun:test";
import { unifiedDiff } from "../src/diff";
import {
  extractLinks,
  forEachProseLine,
  MAX_MARKERS,
  tooDeep,
} from "../src/links";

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

test("a body past the marker limit is not parsed; ordinary ones are", () => {
  const started = performance.now();
  const quote = `${">".repeat(50000)} [a](a.md)`;
  expect(tooDeep(quote)).toBe(true);
  expect(extractLinks(quote)).toEqual([]);
  // A lone CR or a BOM before it does not hide it.
  expect(tooDeep(`x\r${quote}`)).toBe(true);
  expect(tooDeep(`\uFEFF${quote}`)).toBe(true);
  // Markers in a row or mixed count, one each.
  expect(tooDeep(`${"- ".repeat(MAX_MARKERS + 1)}x`)).toBe(true);
  expect(tooDeep(`${"- > ".repeat(40)}x`)).toBe(true);
  expect(tooDeep(`${"> ".repeat(MAX_MARKERS)}[a](a.md)`)).toBe(false);
  // The size alone is no limit.
  expect(tooDeep(`${"x".repeat(2 * 1024 * 1024)}\n[a](a.md)`)).toBe(false);
  expect(performance.now() - started).toBeLessThan(2000);
  // The guard reads each line once.
  const guard = performance.now();
  tooDeep(`>${" ".repeat(500000)}>x`);
  expect(performance.now() - guard).toBeLessThan(200);
  // Past the limit, no line is read (validate warns instead).
  const prose: string[] = [];
  forEachProseLine(`${quote}\n## 2026/12/01\n## k`, (l) => prose.push(l));
  expect(prose).toEqual([]);
  // Lines of code count too: a fence in a list item ends with the item,
  // which a scan line by line would not see.
  expect(tooDeep(`- a\n  \`\`\`\n${"> ".repeat(5000)}x`)).toBe(true);
  expect(tooDeep(`\`\`\`\n${">".repeat(70)}\n\`\`\``)).toBe(true);
  // Nested images on one line or over a paragraph; a blank line ends it.
  const images = `${"![".repeat(4000)}a${"](b.md)".repeat(4000)}`;
  expect(tooDeep(images)).toBe(true);
  expect(tooDeep(`${"![\n".repeat(100)}a`)).toBe(true);
  expect(tooDeep(`${"[a\n\n".repeat(100)}x`)).toBe(false);
  // A tight list or headings: each item starts over.
  expect(tooDeep(`${"- [0, 1) [a](a.md)\n".repeat(100)}`)).toBe(false);
  expect(tooDeep(`${"## [WIP\n".repeat(100)}`)).toBe(false);
  expect(tooDeep(`${"1. [0, 1) [a](a.md)\n".repeat(100)}`)).toBe(false);
  expect(tooDeep(`${"> [0, 1)\n>\n".repeat(100)}`)).toBe(false);
  // A line of an ideographic space is not blank to the parser.
  expect(tooDeep(`${"![\n\u3000\n".repeat(100)}a`)).toBe(true);
  expect(tooDeep(`${"[a](b.md) ".repeat(1000)}`)).toBe(false);
  // Spaces, a rule of dashes and ordinary nesting are read.
  const body = `[a](a.md)\n${" ".repeat(300)}\n\`\`\`\n${" ".repeat(5000)}{}\n\`\`\``;
  expect(tooDeep(body)).toBe(false);
  expect(extractLinks(body).map((l) => l.target)).toEqual(["a.md"]);
  expect(tooDeep("-".repeat(500))).toBe(false);
  const level = (i: number) => `${"  ".repeat(i)}- [a](a.md)`;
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
