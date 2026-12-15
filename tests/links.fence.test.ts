import { expect, test } from "bun:test";
import { unifiedDiff } from "../src/diff";
import { extractLinks, forEachProseLine } from "../src/links";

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
  expect(forEachProseLine("```\na", () => {})).toBe(true);
  expect(forEachProseLine("```\na\n```", () => {})).toBe(false);
});

test("a line of inline code that starts with three backticks opens no fence", () => {
  const body =
    "```npm test``` runs the tests\n[after](/a.md)\n````\n[in](/b.md)\n````";
  expect(extractLinks(body).map((l) => l.target)).toEqual(["/a.md"]);
  expect(forEachProseLine("```a```\nb", () => {})).toBe(false);
  expect(forEachProseLine("~~~ a`b\nc", () => {})).toBe(true);
});

test("a code span closes only with a run of backticks of the same length", () => {
  const body = [
    "```a `[x](/x.md)` b``` runs",
    "``c ` [y](/y.md)`` [z](/z.md)",
    "`d`` [w](/w.md)",
  ].join("\n");
  expect(extractLinks(body).map((l) => l.target)).toEqual(["/z.md", "/w.md"]);
});
