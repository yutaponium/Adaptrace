// Whether the content keys of a frontmatter are written in the simple
// forms (ADR-091): the v1 content hash is defined for them only, as every
// YAML 1.2 parser reads them alike. A content key is a top-level line at
// column 0 whose value is
// - a one-line scalar (plain, "double-quoted" or 'single-quoted'),
// - a one-line flow list of such scalars ([a, b]),
// - or a block list (- item) of such scalars;
// and an item of sources may also be a mapping, one line ({ k: v }) or a
// block (k: v lines), whose values are scalars, one-line lists or block
// lists of scalars. No list is an item of a list. Keys are strings, given
// once, and a content key is spelled `key:` only. The value read here by the YAML 1.2 core schema is
// compared with what Bun read, so a mistake shows as a difference.

export type ShapeIssue =
  | "form"
  | "non-string-key"
  | "duplicate-key"
  | "non-finite-number"
  | "ambiguous-text"
  | "parser-difference";

const SHAPE_MESSAGES: Record<ShapeIssue, string> = {
  form: "a form other than the simple ones: a top-level line with a one-line scalar, a one-line [list] or a block list of those, and for sources mappings of them (no multi-line or block scalars, tags, anchors, aliases or merge keys)",
  "non-string-key": "a key that is not a string (a number, true, null)",
  "duplicate-key": "a key given twice",
  "non-finite-number": "a number that is not finite (.inf, .nan)",
  "ambiguous-text":
    "text YAML parsers read differently (a character YAML does not allow, or an escaped surrogate such as \\ud83d)",
  "parser-difference":
    "a value read otherwise by the YAML 1.2 core schema (such as -0x1f, or a hexadecimal number above 2^64)",
};

// A few words for each issue, for the short line of validate's issue
// (summary). The form other than the simple ones needs none: the line
// says the keys are not in the simple forms.
const SHAPE_LABELS: Record<ShapeIssue, string | null> = {
  form: null,
  "non-string-key": "a key that is not a string",
  "duplicate-key": "a key given twice",
  "non-finite-number": "a number that is not finite",
  "ambiguous-text": "text YAML parsers read differently",
  "parser-difference": "a value YAML parsers read differently",
};

export function shapeLabel(issue: ShapeIssue): string | null {
  return SHAPE_LABELS[issue];
}

// The YAML text of a frontmatter, as the spec reads it: the lines between
// the delimiters, each ended with a line break.
export function yamlText(lines: readonly string[]): string {
  return lines.map((l) => `${l}\n`).join("");
}

export function shapeMessage(issue: ShapeIssue): string {
  return SHAPE_MESSAGES[issue];
}

class Form extends Error {}

const form = (): never => {
  throw new Form();
};

// Characters outside YAML's c-printable set, written as they are (an
// escape may give them): parsers reject them or read them otherwise.
const NOT_PRINTABLE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters YAML does not allow are what it finds
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// A byte order mark: YAML allows it in double quotes only.
const BOM = /\uFEFF/;

// The YAML 1.2 core schema's reading of a plain scalar.
export function resolvePlain(text: string): unknown {
  if (/^(?:null|Null|NULL|~|)$/.test(text)) return null;
  if (/^(?:true|True|TRUE)$/.test(text)) return true;
  if (/^(?:false|False|FALSE)$/.test(text)) return false;
  if (/^[-+]?[0-9]+$/.test(text)) return Number(text);
  if (/^0o[0-7]+$/.test(text)) return Number.parseInt(text.slice(2), 8);
  if (/^0x[0-9a-fA-F]+$/.test(text)) return Number.parseInt(text.slice(2), 16);
  if (
    /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?$/.test(text)
  ) {
    return Number(text);
  }
  if (/^[-+]?(?:\.inf|\.Inf|\.INF)$/.test(text)) {
    return text.startsWith("-")
      ? Number.NEGATIVE_INFINITY
      : Number.POSITIVE_INFINITY;
  }
  if (/^(?:\.nan|\.NaN|\.NAN)$/.test(text)) return Number.NaN;
  return text;
}

const ESCAPES: Record<string, string> = {
  "0": "\0",
  a: "\x07",
  b: "\b",
  t: "\t",
  "\t": "\t",
  n: "\n",
  v: "\v",
  f: "\f",
  r: "\r",
  e: "\x1b",
  " ": " ",
  '"': '"',
  "/": "/",
  "\\": "\\",
  N: "\x85",
  _: "\xa0",
  L: " ",
  P: " ",
};

const FLOW = ",[]{}";
const blank = (c: string | undefined): boolean => c === " " || c === "\t";

// A reader of one line. Issues other than the form go to `issues`.
class Line {
  i = 0;
  constructor(
    readonly text: string,
    readonly issues: Set<ShapeIssue>,
  ) {}

  get ch(): string | undefined {
    return this.text[this.i];
  }
  // The character now, read anew (not narrowed by an earlier test).
  peek(): string | undefined {
    return this.text[this.i];
  }
  spaces(): void {
    while (blank(this.ch)) this.i++;
  }
  // At the end, or at a comment.
  atEnd(): boolean {
    return (
      this.ch === undefined ||
      (this.ch === "#" && (this.i === 0 || blank(this.text[this.i - 1])))
    );
  }
  end(): void {
    this.spaces();
    if (!this.atEnd()) form();
  }

  // A one-line scalar: its value, and whether it was plain (for keys).
  scalar(flow: boolean): { value: unknown; plain: boolean } {
    const c = this.ch;
    if (c === '"') return { value: this.doubleQuoted(), plain: false };
    if (c === "'") return { value: this.singleQuoted(), plain: false };
    return { value: this.plain(flow), plain: true };
  }

  doubleQuoted(): string {
    this.i++;
    let out = "";
    for (;;) {
      const c = this.ch;
      if (c === undefined) form();
      if (c === '"') {
        this.i++;
        return out;
      }
      if (c === "\\") {
        const e = this.text[this.i + 1] ?? "";
        const hex = { x: 2, u: 4, U: 8 }[e];
        if (hex !== undefined) {
          const digits = this.text.slice(this.i + 2, this.i + 2 + hex);
          if (!new RegExp(`^[0-9a-fA-F]{${hex}}$`).test(digits)) form();
          const code = Number.parseInt(digits, 16);
          // A surrogate escaped: Bun joins a pair, YAML 1.2 does not.
          if (code >= 0xd800 && code <= 0xdfff)
            this.issues.add("ambiguous-text");
          if (code > 0x10ffff) form();
          out += String.fromCodePoint(code);
          this.i += 2 + hex;
          continue;
        }
        const s = ESCAPES[e];
        if (s === undefined) form();
        out += s;
        this.i += 2;
        continue;
      }
      // Characters written as they are, checked by code point.
      const cp = this.text.codePointAt(this.i) as number;
      const ch = String.fromCodePoint(cp);
      if (NOT_PRINTABLE.test(ch)) this.issues.add("ambiguous-text");
      out += ch;
      this.i += ch.length;
    }
  }

  singleQuoted(): string {
    this.i++;
    let out = "";
    for (;;) {
      const c = this.ch;
      if (c === undefined) form();
      if (c === "'") {
        if (this.text[this.i + 1] === "'") {
          out += "'";
          this.i += 2;
          continue;
        }
        this.i++;
        if (NOT_PRINTABLE.test(out) || BOM.test(out)) {
          this.issues.add("ambiguous-text");
        }
        return out;
      }
      out += c;
      this.i++;
    }
  }

  // A plain scalar on this line, read by the core schema.
  plain(flow: boolean): unknown {
    const c = this.ch;
    const next = this.text[this.i + 1];
    const indicator = c !== undefined && "-?:".includes(c);
    if (
      c === undefined ||
      blank(c) ||
      (!indicator && ",[]{}#&*!|>'\"%@`".includes(c)) ||
      (indicator &&
        (next === undefined || blank(next) || (flow && FLOW.includes(next))))
    ) {
      form();
    }
    const start = this.i;
    for (;;) {
      const d = this.ch;
      if (d === undefined) break;
      const e = this.text[this.i + 1];
      if (
        d === ":" &&
        (e === undefined || blank(e) || (flow && FLOW.includes(e)))
      ) {
        break;
      }
      if (d === "#" && blank(this.text[this.i - 1])) break;
      if (flow && FLOW.includes(d)) break;
      this.i++;
    }
    const text = this.text.slice(start, this.i).replace(/[ \t]+$/, "");
    this.i = start + text.length;
    if (NOT_PRINTABLE.test(text) || BOM.test(text)) {
      this.issues.add("ambiguous-text");
    }
    return resolvePlain(text);
  }

  // A one-line flow list; `maps`: its items may be one-line mappings.
  list(maps: boolean): unknown[] {
    this.i++;
    const out: unknown[] = [];
    this.spaces();
    if (this.ch === "]") {
      this.i++;
      return out;
    }
    for (;;) {
      this.spaces();
      if (maps && this.ch === "{") out.push(this.map());
      else out.push(this.scalar(true).value);
      this.spaces();
      if (this.ch === ",") {
        this.i++;
        this.spaces();
        if (this.peek() === "]") {
          this.i++;
          return out;
        }
        continue;
      }
      if (this.ch === "]") {
        this.i++;
        return out;
      }
      form();
    }
  }

  // A key and its ':' (then a space or the end), or null when none is here.
  key(flow: boolean): string | null {
    const start = this.i;
    try {
      const k = this.scalar(flow);
      this.spaces();
      const after = this.text[this.i + 1];
      // In a flow, ':' may follow a quoted key directly ({"a":"b"}).
      if (
        this.ch === ":" &&
        (after === undefined || blank(after) || (flow && !k.plain))
      ) {
        this.i++;
        // A merge key is no simple form; another key that is not a string
        // is reported as such.
        if (k.plain && k.value === "<<") form();
        if (typeof k.value !== "string") {
          this.issues.add("non-string-key");
          return String(k.value);
        }
        return k.value;
      }
    } catch (e) {
      if (!(e instanceof Form)) throw e;
    }
    this.i = start;
    return null;
  }

  // A mapping's value: a scalar or a one-line list of scalars, or none.
  mapValue(flow: boolean): unknown {
    this.spaces();
    if (this.atEnd() || (flow && (this.ch === "," || this.ch === "}"))) {
      return null;
    }
    if (this.ch === "[") return this.list(false);
    return this.scalar(flow).value;
  }

  // A one-line flow mapping.
  map(): Record<string, unknown> {
    this.i++;
    const out: Record<string, unknown> = Object.create(null);
    this.spaces();
    if (this.ch === "}") {
      this.i++;
      return out;
    }
    for (;;) {
      this.spaces();
      const k = this.key(true);
      if (k === null) form();
      const name = k as string;
      if (Object.hasOwn(out, name)) this.issues.add("duplicate-key");
      out[name] = this.mapValue(true);
      this.spaces();
      if (this.ch === ",") {
        this.i++;
        this.spaces();
        if (this.peek() === "}") {
          this.i++;
          return out;
        }
        continue;
      }
      if (this.ch === "}") {
        this.i++;
        return out;
      }
      form();
    }
  }

  // An inline value: a scalar or a one-line list (with mappings in it for
  // sources), or a one-line mapping where `mapItem` allows it.
  value(maps: boolean, mapItem: boolean): unknown {
    this.spaces();
    if (this.ch === "[") return this.list(maps);
    if (mapItem && this.ch === "{") return this.map();
    return this.scalar(false).value;
  }
}

// The s flag: a line separator (U+2028, U+2029) is text in YAML 1.2.
const isComment = (l: string): boolean => /^[ \t]*(?:#.*)?$/s.test(l);
const indentOf = (l: string): number => /^ */.exec(l)?.[0].length ?? 0;

// The value of a content key: `first` the rest of its line, `more` the
// lines under it.
function entryValue(
  key: string,
  first: string,
  more: string[],
  issues: Set<ShapeIssue>,
): unknown {
  const sources = key === "sources";
  const head = new Line(first, issues);
  head.spaces();
  const lines = more.filter((l) => !isComment(l));
  if (!head.atEnd()) {
    const v = head.value(sources, false);
    head.end();
    if (lines.length > 0) form();
    return v;
  }
  if (lines.length === 0) return null;
  // A block list, its items at one indent. An item is a scalar, or for
  // sources a mapping; a list is no item, so no list nests in another.
  const out: unknown[] = [];
  const indent = indentOf(lines[0] as string);
  let map: { col: number; value: Record<string, unknown> } | null = null;
  // A key of that mapping without a value on its line: a block list of
  // scalars may follow, at its indent or more (as Adaptrace writes lists).
  let open: { col: number; name: string; at: number } | null = null;
  // A key and its value, the rest of `line`.
  const pair = (line: Line, col: number, value: Record<string, unknown>) => {
    const k = line.key(false);
    if (k === null) form();
    const name = k as string;
    if (Object.hasOwn(value, name)) issues.add("duplicate-key");
    line.spaces();
    open = null;
    if (line.atEnd()) {
      value[name] = null;
      open = { col, name, at: -1 };
    } else {
      value[name] = line.mapValue(false);
      line.end();
    }
  };
  for (const l of lines) {
    if (/^ *\t/.test(l)) form();
    const at = indentOf(l);
    const dash = /^-(?:[ \t]|$)/.test(l.slice(at));
    if (at === indent && dash) {
      map = null;
      open = null;
      const item = new Line(l, issues);
      item.i = at + 1;
      item.spaces();
      if (item.atEnd()) {
        out.push(null);
        continue;
      }
      const col = item.i;
      if (sources && item.peek() !== "{" && item.peek() !== "[") {
        const start = item.i;
        if (item.key(false) !== null) {
          item.i = start;
          const value: Record<string, unknown> = Object.create(null);
          pair(item, col, value);
          map = { col, value };
          out.push(value);
          continue;
        }
      }
      if (item.peek() === "[") form();
      out.push(item.value(false, sources));
      item.end();
      continue;
    }
    // An item of the block list under a key of that mapping.
    const o = open as { col: number; name: string; at: number } | null;
    if (map !== null && o !== null && at >= o.col && dash) {
      if (o.at === -1) {
        o.at = at;
        map.value[o.name] = [];
      }
      if (at !== o.at) form();
      const item = new Line(l, issues);
      item.i = at + 1;
      item.spaces();
      const list = map.value[o.name] as unknown[];
      if (item.atEnd()) {
        list.push(null);
        continue;
      }
      if (item.peek() === "[" || item.peek() === "{") form();
      list.push(item.scalar(false).value);
      item.end();
      continue;
    }
    // A key of the block mapping an item started.
    if (map !== null && at === map.col) {
      const line = new Line(l, issues);
      line.i = at;
      pair(line, at, map.value);
      continue;
    }
    form();
  }
  return out;
}

function hasNonFinite(value: unknown): boolean {
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasNonFinite);
  if (value !== null && typeof value === "object") {
    return Object.values(value).some(hasNonFinite);
  }
  return false;
}

// The same value, as JSON with sorted keys; numbers as JSON writes them.
function same(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm);
    if (v !== null && typeof v === "object") {
      return Object.keys(v)
        .sort()
        .map((k) => [k, norm((v as Record<string, unknown>)[k])]);
    }
    if (typeof v === "number" && !Number.isFinite(v)) return String(v);
    return v === undefined ? "<undefined>" : v;
  };
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

// Whether a top-level line gives a content key in a spelling other than
// `key:` at column 0.
function otherSpelling(text: string, keys: readonly string[]): boolean {
  const line = new Line(text, new Set());
  // An explicit key: its key follows "?". One not read here as a string
  // (a block scalar, a flow, on the next lines) may be a content key.
  const explicit =
    text.startsWith("?") && (text.length === 1 || blank(text[1]));
  if (explicit) {
    line.i = 1;
    line.spaces();
  }
  // Tags and anchors before a key: the key after them counts. An alias as
  // a key may stand for any of them.
  while (line.peek() === "!" || line.peek() === "&") {
    while (line.peek() !== undefined && !blank(line.peek())) line.i++;
    line.spaces();
  }
  if (line.peek() === "*") return true;
  try {
    if (explicit) {
      if (line.atEnd()) return true;
      const k = line.scalar(false).value;
      line.end();
      return typeof k === "string" && keys.includes(k);
    }
    const rest = text.slice(line.i);
    if (rest !== text) {
      const m = /^([^\s#"'][^:]*?):(?=[ \t]|$)/.exec(rest);
      if (m !== null && keys.includes(m[1] as string)) return true;
    }
    const k = line.key(false);
    return k !== null && keys.includes(k);
  } catch (e) {
    if (e instanceof Form) return explicit;
    throw e;
  }
}

// The issues in the content keys `keys` of a frontmatter: `yaml` its text
// between the delimiters, `fm` what Bun read.
export function contentShapeIssues(
  yaml: string,
  fm: Record<string, unknown> | null,
  keys: readonly string[],
): ShapeIssue[] {
  const found = new Set<ShapeIssue>();
  // A byte order mark at the start is not text; a lone CR breaks a line,
  // to YAML and Bun alike.
  const lines = yaml.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  const values = new Map<string, { v: unknown } | null>();
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s#"'][^:]*?):(?=[ \t]|$)(.*)$/s.exec(lines[i] as string);
    if (m === null || !keys.includes(m[1] as string)) {
      // A content key spelled otherwise (quoted, explicit, or with a space
      // before ':'): not a simple form, even beside a simple line.
      if (otherSpelling(lines[i] as string, keys)) found.add("form");
      continue;
    }
    const key = m[1] as string;
    // Its lines: indented ones, block list items at column 0, comments
    // and blank lines, up to the next top-level line.
    const more: string[] = [];
    let j = i + 1;
    while (
      j < lines.length &&
      /^(?:[ \t]|-(?:[ \t]|$)|#|$)/.test(lines[j] as string)
    ) {
      more.push(lines[j] as string);
      j++;
    }
    if (values.has(key)) found.add("duplicate-key");
    const issues = new Set<ShapeIssue>();
    try {
      const v = entryValue(key, m[2] as string, more, issues);
      for (const x of issues) found.add(x);
      if (hasNonFinite(v)) found.add("non-finite-number");
      values.set(key, issues.size === 0 ? { v } : null);
    } catch (e) {
      if (!(e instanceof Form)) throw e;
      found.add("form");
      values.set(key, null);
    }
  }
  // Compared at the end: Bun keeps the last of a key given twice.
  for (const [k, read] of values) {
    if (read !== null && !same(read.v, fm?.[k])) found.add("parser-difference");
  }
  // A content key Bun read that is not such a line (a flow mapping, an
  // indented one, a merge key, a quoted key): not in the simple forms.
  for (const k of keys) {
    if (fm !== null && Object.hasOwn(fm, k) && !values.has(k))
      found.add("form");
  }
  return [...found];
}
