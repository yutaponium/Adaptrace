import { describe, expect, test } from "bun:test";
import {
  type ExcludeRule,
  parseIgnoreLine,
  ruleVerdict,
} from "../src/core/ignore";

// The rules of a .gitignore at `base`, line by line, as the list of
// unrecorded files reads them (research.md R4).
function rules(text: string, base = ""): ExcludeRule[] {
  return text.split("\n").flatMap((line, i) => {
    const parsed = parseIgnoreLine(line, base, `.gitignore:${i + 1}`);
    return parsed.ok && parsed.rule !== null ? [parsed.rule] : [];
  });
}

const excluded = (r: ExcludeRule[], path: string, dir = false) =>
  ruleVerdict(r, path, dir) === "exclude";

describe("lines that give no rule", () => {
  test("blank lines, comments and trailing spaces", () => {
    expect(rules("\n# a comment\n   \n")).toEqual([]);
    expect(excluded(rules("a.txt   "), "a.txt")).toBe(true);
    // An escaped space stays.
    expect(excluded(rules("a\\ "), "a ")).toBe(true);
    expect(excluded(rules("a\\ "), "a")).toBe(false);
  });

  test("\\# and \\! start a name", () => {
    expect(excluded(rules("\\#a"), "#a")).toBe(true);
    expect(excluded(rules("\\!a"), "!a")).toBe(true);
  });

  test("a [ with no closing ] cannot be read", () => {
    const parsed = parseIgnoreLine("[abc", "", "x");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain("no closing ]");
  });
});

describe("wildcards", () => {
  test("* and ? stop at /", () => {
    const r = rules("*.log\na?c");
    expect(excluded(r, "x.log")).toBe(true);
    expect(excluded(r, "dir/x.log")).toBe(true);
    expect(excluded(r, "abc")).toBe(true);
    expect(excluded(r, "abbc")).toBe(false);
    expect(excluded(rules("/a*"), "ab/c")).toBe(false);
    expect(excluded(rules("/a*"), "ab", true)).toBe(true);
  });

  test("POSIX classes in [...], as git's wildmatch reads them", () => {
    const r = rules("[[:digit:]]*.txt");
    expect(excluded(r, "1a.txt")).toBe(true);
    expect(excluded(r, "d].txt")).toBe(false);
    expect(excluded(rules("[![:alpha:]]x"), "1x")).toBe(true);
    expect(excluded(rules("[![:alpha:]]x"), "ax")).toBe(false);
    expect(excluded(rules("[[:upper:][:digit:]]"), "Q")).toBe(true);
    expect(excluded(rules("[[:punct:]]"), "/")).toBe(false);
    expect(parseIgnoreLine("[[:nope:]]", "", "x").ok).toBe(false);
    for (const name of ["constructor", "__proto__", "toString"])
      expect(parseIgnoreLine(`[[:${name}:]]`, "", "x").ok).toBe(false);
  });

  test("POSIX classes end at the first ], and a range may end at [, as in git", () => {
    // [[:x] is a class of "[", ":" and "x"; then "y:]" follows.
    const r = rules("[[:x]y:]");
    expect(excluded(r, "xy:]")).toBe(true);
    expect(excluded(r, "[y:]")).toBe(true);
    // a-[ is out of order and matches nothing; ":digt" are characters.
    const range = rules("[a-[:digt]x");
    expect(excluded(range, "dx")).toBe(true);
    expect(excluded(range, "bx")).toBe(false);
    expect(excluded(rules("[0-9]"), "5")).toBe(true);
    expect(excluded(rules("[z-a]x"), "zx")).toBe(true);
    expect(excluded(rules("[z-a]x"), "mx")).toBe(false);
  });

  test("trailing spaces are trimmed, a trailing tab is not, as in git", () => {
    expect(excluded(rules("build  "), "build")).toBe(true);
    expect(excluded(rules("build\t"), "build")).toBe(false);
    expect(excluded(rules("build\t"), "build\t")).toBe(true);
    // An escaped backslash does not keep the spaces after it, as in git.
    expect(excluded(rules("foo\\\\  "), "foo\\")).toBe(true);
    expect(excluded(rules("foo\\ "), "foo ")).toBe(true);
  });

  test("an escaped character in [...] is literal, not a class escape", () => {
    expect(excluded(rules("[\\d]x"), "dx")).toBe(true);
    expect(excluded(rules("[\\d]x"), "5x")).toBe(false);
    expect(excluded(rules("[\\]]x"), "]x")).toBe(true);
  });

  test("[...] is a class of one character, with ranges and !", () => {
    expect(excluded(rules("file[0-9].txt"), "file3.txt")).toBe(true);
    expect(excluded(rules("file[0-9].txt"), "filea.txt")).toBe(false);
    expect(excluded(rules("file[!0-9].txt"), "filea.txt")).toBe(true);
    expect(excluded(rules("file[!0-9].txt"), "file3.txt")).toBe(false);
    expect(excluded(rules("a[]]b"), "a]b")).toBe(true);
    expect(excluded(rules("/a[!x]b"), "a/b")).toBe(false);
  });

  test("**/ at the start, /** at the end and /**/ in the middle", () => {
    expect(excluded(rules("**/logs"), "logs", true)).toBe(true);
    expect(excluded(rules("**/logs"), "a/b/logs", true)).toBe(true);
    expect(excluded(rules("logs/**"), "logs/a/b.txt")).toBe(true);
    expect(excluded(rules("logs/**"), "logs", true)).toBe(false);
    expect(excluded(rules("a/**/b"), "a/b")).toBe(true);
    expect(excluded(rules("a/**/b"), "a/x/y/b")).toBe(true);
    expect(excluded(rules("a/**/b"), "c/a/x/b")).toBe(false);
    // "**" that does not stand for a whole name is "*".
    expect(excluded(rules("/a**b"), "axyb")).toBe(true);
    expect(excluded(rules("/a**b"), "ax/yb")).toBe(false);
  });
});

describe("where a pattern matches", () => {
  test("without a / it matches a name at any depth", () => {
    expect(excluded(rules("build"), "build", true)).toBe(true);
    expect(excluded(rules("build"), "src/build", true)).toBe(true);
    expect(excluded(rules("build"), "src/build")).toBe(true);
  });

  test("a / at the start or in the middle fixes it to the base", () => {
    expect(excluded(rules("/build"), "build", true)).toBe(true);
    expect(excluded(rules("/build"), "src/build", true)).toBe(false);
    expect(excluded(rules("doc/a.txt"), "doc/a.txt")).toBe(true);
    expect(excluded(rules("doc/a.txt"), "x/doc/a.txt")).toBe(false);
  });

  test("a trailing / matches directories only", () => {
    expect(excluded(rules("out/"), "out", true)).toBe(true);
    expect(excluded(rules("out/"), "out")).toBe(false);
  });

  test("a .gitignore below matches from its own directory", () => {
    const r = rules("/x.txt\n*.tmp", "sub");
    expect(excluded(r, "sub/x.txt")).toBe(true);
    expect(excluded(r, "x.txt")).toBe(false);
    expect(excluded(r, "sub/deep/a.tmp")).toBe(true);
    expect(excluded(r, "a.tmp")).toBe(false);
  });
});

describe("negation", () => {
  test("the last rule that matches decides", () => {
    const r = rules("*.log\n!keep.log");
    expect(ruleVerdict(r, "a.log", false)).toBe("exclude");
    expect(ruleVerdict(r, "keep.log", false)).toBe("include");
    expect(ruleVerdict(rules("!keep.log\n*.log"), "keep.log", false)).toBe(
      "exclude",
    );
  });

  test("a deeper .gitignore comes after its parents", () => {
    const r = [...rules("*.log"), ...rules("!keep.log", "sub")];
    expect(ruleVerdict(r, "sub/keep.log", false)).toBe("include");
    expect(ruleVerdict(r, "keep.log", false)).toBe("exclude");
  });

  test("no rule matching is none", () => {
    expect(ruleVerdict(rules("*.log"), "a.txt", false)).toBe("none");
  });
});
