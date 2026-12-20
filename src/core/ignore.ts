// Patterns written as .gitignore writes them (gitignore(5)), read without
// git: the list of unrecorded files leaves out what a .gitignore names and
// what unrecorded_exclude in adaptrace.yml names (specs/002-unrecorded-
// files, research.md R4, R5). Only the file is read: not git's history,
// .git/info/exclude nor core.excludesFile, so the same files give the same
// result everywhere.

// One line, parsed (data-model.md, ExcludeRule).
export interface ExcludeRule {
  // Where it was written: a .gitignore and its line, or adaptrace.yml and
  // the item.
  source: string;
  // The directory it is matched from, relative to the root of the scope
  // with "/" between names; "" for the root itself.
  base: string;
  // Written with "!": it takes a path back in.
  negate: boolean;
  // Written with a trailing "/": it matches directories only.
  directoryOnly: boolean;
  // Written with a "/" at the start or in the middle: matched against the
  // path from base; otherwise against the name, at any depth.
  anchored: boolean;
  pattern: RegExp;
}

export type ParsedLine =
  { ok: true; rule: ExcludeRule | null } | { ok: false; error: string };

// A line of a .gitignore, or an item of unrecorded_exclude. A blank line
// and a comment give no rule.
// Trailing spaces go, as git's trim_trailing_spaces does: a backslash
// and the character after it are skipped (so "\\ " keeps its space and
// "\\\\  " loses both), a tab stays, and a line that ends in a lone
// backslash is kept whole.
function trimTrailingSpaces(text: string): string {
  let lastSpace = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === " ") {
      if (lastSpace === -1) lastSpace = i;
    } else if (c === "\\") {
      i++;
      if (i >= text.length) return text;
      lastSpace = -1;
    } else {
      lastSpace = -1;
    }
  }
  return lastSpace === -1 ? text : text.slice(0, lastSpace);
}

export function parseIgnoreLine(
  line: string,
  base: string,
  source: string,
): ParsedLine {
  let text = line.replace(/\r$/, "");
  text = trimTrailingSpaces(text);
  if (text === "" || text.startsWith("#")) return { ok: true, rule: null };
  let negate = false;
  if (text.startsWith("!")) {
    negate = true;
    text = text.slice(1);
  } else if (text.startsWith("\\!") || text.startsWith("\\#")) {
    text = text.slice(1);
  }
  let directoryOnly = false;
  if (text.endsWith("/") && !text.endsWith("\\/")) {
    directoryOnly = true;
    text = text.replace(/\/+$/, "");
  }
  if (text === "") return { ok: true, rule: null };
  const anchored = text.includes("/");
  if (text.startsWith("/")) text = text.slice(1);
  const pattern = globToRegExp(text);
  if (typeof pattern === "string") return { ok: false, error: pattern };
  return {
    ok: true,
    rule: { source, base, negate, directoryOnly, anchored, pattern },
  };
}

// A glob as a regular expression over a path with "/" between names: "*"
// and "?" stop at "/", "[...]" is a class of one character (not "/"), and
// "**" is any number of directories when it stands for a whole name (at
// the start "**/", at the end "/**", in the middle "/**/"); anywhere else
// it is "*". A string is returned for a pattern that cannot be read.
function globToRegExp(glob: string): RegExp | string {
  let out = "";
  let i = 0;
  const atNameStart = () => i === 0 || glob[i - 1] === "/";
  while (i < glob.length) {
    const c = glob[i] as string;
    if (c === "*" && glob[i + 1] === "*" && atNameStart()) {
      const after = glob[i + 2];
      if (after === undefined) {
        // "**" at the end: everything below ("a/**"), or everything ("**").
        out += ".*";
        i += 2;
        continue;
      }
      if (after === "/") {
        // "**/": no directory or any number of them.
        out += "(?:.*/)?";
        i += 3;
        continue;
      }
    }
    if (c === "*") {
      out += "[^/]*";
      // Any run of stars that is not "**" standing for a name is one star.
      while (glob[i + 1] === "*") i++;
      i++;
      continue;
    }
    if (c === "?") {
      out += "[^/]";
      i++;
      continue;
    }
    if (c === "\\") {
      const next = glob[i + 1];
      if (next === undefined) return `'${glob}' ends with a backslash`;
      out += escapeChar(next);
      i += 2;
      continue;
    }
    if (c === "[") {
      const parsed = bracket(glob, i);
      if (parsed === null) return `'${glob}' has a [ with no closing ]`;
      if (typeof parsed === "string") return `'${glob}' ${parsed}`;
      out += parsed.source;
      i = parsed.end;
      continue;
    }
    out += escapeChar(c);
    i++;
  }
  try {
    return new RegExp(`^${out}$`, "s");
  } catch {
    // A class JavaScript cannot build, such as a range out of order
    // ([z-a]): git matches nothing with it either.
    return `'${glob}' has a [...] that cannot be read`;
  }
}

function escapeChar(c: string): string {
  return /[\\^$.*+?()[\]{}|/-]/.test(c) ? `\\${c}` : c;
}

// The POSIX classes git's wildmatch reads in a bracket expression, as the
// characters of a JavaScript class (ASCII, as in git).
const POSIX_CLASSES: Record<string, string> = {
  alnum: "a-zA-Z0-9",
  alpha: "a-zA-Z",
  blank: " \\t",
  cntrl: "\\x00-\\x1f\\x7f",
  digit: "0-9",
  graph: "\\x21-\\x7e",
  lower: "a-z",
  print: "\\x20-\\x7e",
  punct: "!-\\/:-@\\[-`{-~",
  space: " \\t\\n\\r\\f\\v",
  upper: "A-Z",
  xdigit: "0-9a-fA-F",
};

// A bracket expression from `start` (the "["), as a class that never
// matches "/", and the index after its "]"; null when it is not closed,
// a message when it names a class git does not know.
function bracket(
  glob: string,
  start: number,
): { source: string; end: number } | string | null {
  let i = start + 1;
  let negate = false;
  if (glob[i] === "!" || glob[i] === "^") {
    negate = true;
    i++;
  }
  let body = "";
  let first = true;
  // The last single character added, the start of a possible range.
  let prev: string | null = null;
  const literal = (ch: string) => (/[\\\]^-]/.test(ch) ? `\\${ch}` : ch);
  while (i < glob.length) {
    const c = glob[i] as string;
    // A "]" first in the class is a character of it.
    if (c === "]" && !first) {
      return {
        source: negate ? `(?!/)[^${body}]` : `(?!/)[${body}]`,
        end: i + 1,
      };
    }
    first = false;
    // A POSIX class, such as [:digit:]: as in git, up to the first "]",
    // and only when ":" is right before it; else "[" is a character.
    if (c === "[" && glob[i + 1] === ":") {
      const close = glob.indexOf("]", i + 2);
      if (close !== -1 && glob[close - 1] === ":" && close - 1 >= i + 2) {
        const name = glob.slice(i + 2, close - 1);
        // Own names only: constructor and the like are no class.
        const chars = Object.hasOwn(POSIX_CLASSES, name)
          ? POSIX_CLASSES[name]
          : undefined;
        if (chars === undefined) return `has an unknown class [:${name}:]`;
        body += chars;
        prev = null;
        i = close + 1;
        continue;
      }
    }
    // A range from the character before to the next one, whatever it is
    // ("[" included), as in git; one out of order matches nothing.
    if (c === "-" && prev !== null && glob[i + 1] !== "]") {
      let hi = glob[i + 1];
      let step = 2;
      if (hi === "\\") {
        hi = glob[i + 2];
        step = 3;
      }
      if (hi === undefined) return null;
      if (prev <= hi) body += `-${literal(hi)}`;
      prev = null;
      i += step;
      continue;
    }
    if (c === "\\") {
      const next = glob[i + 1];
      if (next === undefined) return null;
      // The escaped character is literal: \d must not become a class.
      body += literal(next);
      prev = next;
      i += 2;
      continue;
    }
    body += literal(c);
    prev = c;
    i++;
  }
  return null;
}

// What the rules say of a path: the last rule that matches decides, as in
// git. `path` is relative to the root of the scope, with "/" between
// names; rules from a deeper .gitignore come after those of its parents.
export function ruleVerdict(
  rules: readonly ExcludeRule[],
  path: string,
  isDirectory: boolean,
): "exclude" | "include" | "none" {
  let verdict: "exclude" | "include" | "none" = "none";
  for (const rule of rules) {
    if (rule.directoryOnly && !isDirectory) continue;
    let rel: string;
    if (rule.base === "") rel = path;
    else if (path.startsWith(`${rule.base}/`))
      rel = path.slice(rule.base.length + 1);
    else continue;
    const subject = rule.anchored ? rel : rel.slice(rel.lastIndexOf("/") + 1);
    if (rule.pattern.test(subject))
      verdict = rule.negate ? "include" : "exclude";
  }
  return verdict;
}
