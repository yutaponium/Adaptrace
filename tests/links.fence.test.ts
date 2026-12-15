import { expect, test } from "bun:test";
import { unifiedDiff } from "../src/diff";
import {
  extractLinks,
  forEachProseLine,
  MAX_NESTING,
  tooDeepLine,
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

test("a body nested too deep is not parsed; one within the limit is read", () => {
  const deep = `${">".repeat(50000)} [a](a.md)`;
  const started = performance.now();
  expect(extractLinks(deep)).toEqual([]);
  expect(tooDeepLine(`x\n${deep}`)).toBe(1);
  const list = Array.from(
    { length: 120 },
    (_, i) => `${"  ".repeat(i)}- x`,
  ).join("\n");
  expect(tooDeepLine(list)).toBe(100);
  expect(extractLinks(list)).toEqual([]);
  expect(performance.now() - started).toBeLessThan(1000);
  const within = `${">".repeat(MAX_NESTING - 1)} [a](a.md)`;
  expect(extractLinks(within).map((l) => l.target)).toEqual(["a.md"]);
  // A rule of dashes is not a list marker.
  expect(tooDeepLine("-".repeat(500))).toBe(-1);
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
