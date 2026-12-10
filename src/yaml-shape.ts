// Whether the content keys of a frontmatter are written in the shape JSON
// has (ADR-091): the v1 content hash is defined for that shape only, read
// by the YAML 1.2 core schema. The frontmatter is read again here by the
// core schema, without tags, anchors, aliases, merge keys or keys that are
// not strings; a content key whose value differs from what Bun read, or
// that uses one of these, is reported. A mistake here shows as a
// difference, not as a document that passes.

// What is found, at most once each.
export type ShapeIssue =
  | "tag"
  | "anchor"
  | "merge-key"
  | "explicit-key"
  | "non-string-key"
  | "duplicate-key"
  | "non-finite-number"
  | "ambiguous-text"
  | "parser-difference"
  | "unreadable";

const SHAPE_MESSAGES: Record<ShapeIssue, string> = {
  tag: "a tag (!)",
  anchor: "an anchor or an alias (& or *)",
  "merge-key": "a merge key (<<)",
  "explicit-key": "an explicit key (?)",
  "non-string-key": "a key that is not a string (a number, true, null)",
  "duplicate-key": "a key given twice",
  "non-finite-number": "a number that is not finite (.inf, .nan)",
  "ambiguous-text":
    "text YAML parsers read differently (a character YAML does not allow, or an escaped surrogate such as \\ud83d)",
  "parser-difference":
    "a value read otherwise by the YAML 1.2 core schema (such as -0x1f, or a hexadecimal number above 2^64)",
  unreadable:
    "a form this check cannot read (write the content keys more simply)",
};

// The YAML text of a frontmatter, as the spec reads it: the lines between
// the delimiters, each ended with a line break.
export function yamlText(lines: readonly string[]): string {
  return lines.map((l) => `${l}\n`).join("");
}

export function shapeMessage(issue: ShapeIssue): string {
  return SHAPE_MESSAGES[issue];
}

class Unreadable extends Error {}

// Characters outside YAML's c-printable set, written as they are (an
// escape may give them): parsers reject them or read them otherwise.
const NOT_PRINTABLE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters YAML does not allow are what it finds
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

// The indent of a line: its leading spaces (a tab is not indentation).
const lead = (t: string): number => /^ */.exec(t)?.[0].length ?? 0;
// Whether a line has content: not blank, not only a comment.
const hasContent = (t: string): boolean => {
  const rest = t.replace(/^[ \t]+/, "");
  return rest !== "" && !rest.startsWith("#");
};

const fail = (why: string): never => {
  throw new Unreadable(why);
};

const FLOW_INDICATORS = ",[]{}";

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

// A reader of one frontmatter. Issues go to `sink`, set per top-level key.
class Reader {
  readonly lines: string[];
  line = 0;
  col = 0;
  sink = new Set<ShapeIssue>();

  constructor(text: string) {
    // A lone CR is a line break too, to YAML and Bun.
    this.lines = text.split(/\r\n|\r|\n/);
    // A text ending in a break has no empty line after it.
    if (this.lines.length > 1 && this.lines.at(-1) === "") this.lines.pop();
  }

  get text(): string {
    return this.lines[this.line] ?? "";
  }
  get ch(): string {
    return this.text[this.col] ?? "\n";
  }
  at(offset: number): string {
    return this.text[this.col + offset] ?? "\n";
  }
  get eof(): boolean {
    return this.line >= this.lines.length;
  }

  skipSpaces(): void {
    while (this.ch === " " || this.ch === "\t") this.col++;
  }
  // At the end of the line, or before a comment.
  atLineEnd(): boolean {
    return (
      this.ch === "\n" ||
      (this.ch === "#" && (this.col === 0 || /[ \t\n]/.test(this.at(-1))))
    );
  }
  // To the next line with content (not blank, not only a comment);
  // returns its indent, or -1 at the end.
  nextContentLine(): number {
    this.line++;
    this.col = 0;
    while (!this.eof) {
      const t = this.text;
      if (hasContent(t)) {
        this.col = lead(t);
        return this.col;
      }
      this.line++;
    }
    return -1;
  }
  // The indent of the next line with content, without moving.
  peekIndent(): number {
    for (let l = this.line + 1; l < this.lines.length; l++) {
      const t = this.lines[l] as string;
      if (hasContent(t)) return lead(t);
    }
    return -1;
  }
  peekLine(): string {
    for (let l = this.line + 1; l < this.lines.length; l++) {
      const t = (this.lines[l] as string).replace(/^[ \t]+/, "");
      if (t !== "" && !t.startsWith("#")) return t;
    }
    return "";
  }
  endLine(): void {
    this.skipSpaces();
    if (!this.atLineEnd()) fail(`unexpected '${this.ch}'`);
  }

  // Tags and anchors before a node: recorded, and skipped.
  properties(flow: boolean): void {
    for (;;) {
      if (this.ch === "!") this.sink.add("tag");
      else if (this.ch === "&") this.sink.add("anchor");
      else return;
      while (
        !/[ \t\n]/.test(this.at(0)) &&
        this.at(0) !== "\n" &&
        !(flow && FLOW_INDICATORS.includes(this.at(0)))
      ) {
        this.col++;
      }
      this.skipSpaces();
    }
  }

  // A key at the current place: its text and whether it was plain, or
  // null. Moves past the ':' when it is one.
  tryKey(flow: boolean): { name: string; plain: boolean } | null {
    const line = this.line;
    const col = this.col;
    let name: string;
    let plain = false;
    if (this.ch === '"' || this.ch === "'") {
      name = this.quoted();
      if (this.line !== line) {
        this.line = line;
        this.col = col;
        return null;
      }
      this.skipSpaces();
      if (
        this.at(0) === ":" &&
        (flow || /[ \t\n]/.test(this.at(1)) || this.at(1) === "\n")
      ) {
        this.col++;
        return { name, plain };
      }
    } else if (this.plainStarts(flow)) {
      plain = true;
      name = this.plainLine(flow);
      this.skipSpaces();
      if (this.ch === ":" && this.valueIndicator(flow)) {
        this.col++;
        return { name, plain };
      }
    }
    this.line = line;
    this.col = col;
    return null;
  }

  valueIndicator(flow: boolean): boolean {
    const n = this.at(1);
    return (
      n === "\n" || /[ \t\n]/.test(n) || (flow && FLOW_INDICATORS.includes(n))
    );
  }

  plainStarts(flow: boolean): boolean {
    const c = this.ch;
    if (c === "\n") return false;
    if ("-?:".includes(c)) {
      const n = this.at(1);
      return !(
        n === "\n" ||
        /[ \t\n]/.test(n) ||
        (flow && FLOW_INDICATORS.includes(n))
      );
    }
    return !",[]{}#&*!|>'\"%@`".includes(c) && !/[ \t\n]/.test(c);
  }

  // A plain scalar's text on the current line.
  plainLine(flow: boolean): string {
    const start = this.col;
    for (;;) {
      const c = this.ch;
      if (c === "\n") break;
      if (c === ":" && this.valueIndicator(flow)) break;
      if (c === "#" && /[ \t\n]/.test(this.at(-1))) break;
      if (flow && FLOW_INDICATORS.includes(c)) break;
      this.col++;
    }
    const text = this.text.slice(start, this.col).replace(/[ \t]+$/, "");
    if (NOT_PRINTABLE.test(text)) this.sink.add("ambiguous-text");
    return text;
  }

  // A plain scalar, over lines more indented than `n`.
  plain(n: number, flow: boolean): string {
    let out = this.plainLine(flow);
    for (;;) {
      this.skipSpaces();
      if (this.ch !== "\n") return out;
      // Lines after it, more indented, not a comment, continue it.
      let l = this.line + 1;
      let empty = 0;
      while (
        l < this.lines.length &&
        /^[ \t]*$/.test(this.lines[l] as string)
      ) {
        l++;
        empty++;
      }
      if (l >= this.lines.length) return out;
      const t = this.lines[l] as string;
      const indent = lead(t);
      const rest = t.replace(/^[ \t]+/, "");
      if ((!flow && indent <= n) || rest.startsWith("#")) return out;
      if (flow && FLOW_INDICATORS.includes(rest[0] as string)) return out;
      this.line = l;
      this.col = indent;
      this.skipSpaces();
      const more = this.plainLine(flow);
      if (more === "") return out;
      out += empty === 0 ? ` ${more}` : "\n".repeat(empty) + more;
    }
  }

  // A quoted scalar from its opening quote, over lines as YAML folds them.
  quoted(): string {
    const q = this.ch;
    this.col++;
    let out = "";
    // What an escape wrote stays when a break folds (YAML keeps it).
    let kept = 0;
    // The characters written as they are, checked whole: a pair of
    // surrogates is one character.
    let raw = "";
    const done = (): string => {
      if (NOT_PRINTABLE.test(raw)) this.sink.add("ambiguous-text");
      return out;
    };
    for (;;) {
      if (this.eof) fail("a quoted scalar is not closed");
      const c = this.ch;
      if (c === "\n") {
        // Folding: trailing spaces go; one break is a space, more are
        // breaks; the next line's leading spaces go.
        out = out.slice(0, kept) + out.slice(kept).replace(/[ \t]+$/, "");
        let empty = 0;
        this.line++;
        this.col = 0;
        while (!this.eof && /^[ \t]*$/.test(this.text)) {
          empty++;
          this.line++;
        }
        if (this.eof) fail("a quoted scalar is not closed");
        this.skipSpaces();
        out += empty === 0 ? " " : "\n".repeat(empty);
        continue;
      }
      if (q === "'" && c === "'") {
        if (this.at(1) === "'") {
          out += "'";
          this.col += 2;
          continue;
        }
        this.col++;
        return done();
      }
      if (q === '"' && c === '"') {
        this.col++;
        return done();
      }
      if (q === '"' && c === "\\") {
        const e = this.at(1);
        if (e === "\n") {
          // An escaped break: joined without a space; the empty lines
          // after it are breaks.
          this.line++;
          this.col = 0;
          while (!this.eof && /^[ \t]*$/.test(this.text)) {
            out += "\n";
            this.line++;
          }
          if (this.eof) fail("a quoted scalar is not closed");
          this.skipSpaces();
          kept = out.length;
          continue;
        }
        const hex = { x: 2, u: 4, U: 8 }[e];
        if (hex !== undefined) {
          const digits = this.text.slice(this.col + 2, this.col + 2 + hex);
          if (!new RegExp(`^[0-9a-fA-F]{${hex}}$`).test(digits)) {
            fail("a bad escape");
          }
          const code = Number.parseInt(digits, 16);
          // A surrogate escaped: Bun joins a pair, YAML 1.2 does not.
          if (code >= 0xd800 && code <= 0xdfff) this.sink.add("ambiguous-text");
          out += String.fromCodePoint(code);
          kept = out.length;
          this.col += 2 + hex;
          continue;
        }
        const s = ESCAPES[e];
        if (s === undefined) fail("a bad escape");
        out += s;
        kept = out.length;
        this.col += 2;
        continue;
      }
      raw += c;
      out += c;
      this.col++;
    }
  }

  // A block scalar from its indicator; `n` is the indent of its parent.
  blockScalar(n: number): string {
    const folded = this.ch === ">";
    this.col++;
    let chomp: "clip" | "strip" | "keep" = "clip";
    let explicit = 0;
    for (let k = 0; k < 2; k++) {
      if (this.ch === "-") chomp = "strip";
      else if (this.ch === "+") chomp = "keep";
      else if (/[1-9]/.test(this.ch)) explicit = Number(this.ch);
      else break;
      this.col++;
    }
    this.endLine();
    // The content's indent: given, or the first line with text.
    let indent = explicit > 0 ? Math.max(n, 0) + explicit : -1;
    const body: string[] = [];
    let l = this.line + 1;
    for (; l < this.lines.length; l++) {
      const t = this.lines[l] as string;
      const first = lead(t);
      if (/^[ \t]*$/.test(t)) {
        body.push(t);
        continue;
      }
      if (indent === -1) {
        if (first <= n) break;
        indent = first;
      }
      if (first < indent) break;
      body.push(t);
    }
    if (body.some((t) => NOT_PRINTABLE.test(t)))
      this.sink.add("ambiguous-text");
    this.line = l - 1;
    this.col = (this.lines[this.line] as string).length;
    if (indent === -1) indent = Math.max(n + 1, 0);
    // A line of spaces up to the indent is empty; one past it is content.
    const texts = body.map((t) =>
      /^[ \t]*$/.test(t) && lead(t) < indent ? "" : t.slice(indent),
    );
    let last = texts.length;
    while (last > 0 && texts[last - 1] === "") last--;
    const content = texts.slice(0, last);
    const trailing = texts.length - last;
    let out: string;
    if (!folded) {
      out = content.join("\n");
    } else {
      out = "";
      let empty = 0;
      let started = false;
      let prevMore = false;
      for (const t of content) {
        if (t === "") {
          empty++;
          continue;
        }
        const more = /^[ \t]/.test(t);
        if (!started) out += "\n".repeat(empty);
        else if (prevMore || more) out += "\n".repeat(empty + 1);
        else out += empty > 0 ? "\n".repeat(empty) : " ";
        out += t;
        started = true;
        prevMore = more;
        empty = 0;
      }
    }
    if (content.length === 0) {
      return chomp === "keep" ? "\n".repeat(trailing) : "";
    }
    if (chomp === "strip") return out;
    if (chomp === "clip") return `${out}\n`;
    return `${out}\n${"\n".repeat(trailing)}`;
  }

  // A key read and checked; returns its string.
  key(k: { name: string; plain: boolean }, seen: Set<string>): string {
    // Bun merges a quoted '<<' too.
    if (k.name === "<<") this.sink.add("merge-key");
    else if (k.plain && typeof resolvePlain(k.name) !== "string") {
      this.sink.add("non-string-key");
    }
    if (seen.has(k.name)) this.sink.add("duplicate-key");
    seen.add(k.name);
    return k.name;
  }

  // The value after a key's ':' or a sequence's '-' at indent `n`.
  // `compact`: after '-', where a mapping or a sequence may start on the
  // same line, at its column.
  value(n: number, compact: boolean): unknown {
    this.skipSpaces();
    // A compact mapping's keys line up with its properties, if any.
    const start = this.col;
    this.properties(false);
    if (this.atLineEnd()) {
      const indent = this.peekIndent();
      const next = this.peekLine();
      if (
        indent > n ||
        (indent === n && !compact && /^-([ \t]|$)/.test(next))
      ) {
        this.nextContentLine();
        return this.blockNode(indent, n, indent === n);
      }
      return null;
    }
    if (compact) {
      if (this.ch === "-" && /[ \t\n]/.test(this.at(1))) {
        return this.sequence(this.col);
      }
      const save = this.col;
      if (this.tryKey(false) !== null) {
        this.col = save;
        return this.mapping(start);
      }
      if (this.ch === "?" && /[ \t\n]/.test(this.at(1))) {
        return this.mapping(start);
      }
    }
    return this.inline(n);
  }

  // A node starting on a new line at `indent`.
  // `n` is the parent's indent: a scalar's lines are measured from it.
  blockNode(indent: number, n: number, seqOnly: boolean): unknown {
    const start = this.col;
    this.properties(false);
    if (this.ch === "-" && /[ \t\n]/.test(this.at(1))) {
      return this.sequence(indent);
    }
    if (seqOnly) fail("a node at the indent of its parent");
    const save = this.col;
    if (
      (this.ch === "?" && /[ \t\n]/.test(this.at(1))) ||
      this.tryKey(false) !== null
    ) {
      this.col = save;
      return this.mapping(start);
    }
    return this.inline(n);
  }

  // A scalar, a flow collection or an alias, on the current line.
  inline(n: number): unknown {
    const c = this.ch;
    if (c === "*") {
      this.sink.add("anchor");
      while (!/[ \t\n]/.test(this.ch) && this.ch !== "\n") this.col++;
      this.endLine();
      return undefined;
    }
    let v: unknown;
    if (c === "[" || c === "{") v = this.flow();
    else if (c === '"' || c === "'") v = this.quoted();
    else if (c === "|" || c === ">") return this.blockScalar(n);
    else if (this.plainStarts(false)) {
      v = resolvePlain(this.plain(n, false));
      this.endLine();
      return v;
    } else fail(`unexpected '${c}'`);
    this.endLine();
    return v;
  }

  sequence(indent: number): unknown[] {
    const out: unknown[] = [];
    for (;;) {
      if (this.ch !== "-" || !/[ \t\n]/.test(this.at(1))) fail("not an item");
      this.col++;
      out.push(this.value(indent, true));
      const next = this.peekIndent();
      if (next !== indent || !/^-([ \t]|$)/.test(this.peekLine())) {
        if (next > indent) fail("a line more indented than its item");
        return out;
      }
      this.nextContentLine();
    }
  }

  mapping(indent: number): Record<string, unknown> {
    // No prototype: a key '__proto__' is an own key, as Bun makes it.
    const out: Record<string, unknown> = Object.create(null);
    const seen = new Set<string>();
    for (;;) {
      let name: string;
      if (this.ch === "?" && /[ \t\n]/.test(this.at(1))) {
        this.sink.add("explicit-key");
        this.col++;
        const k = this.value(indent, true);
        name = nameOf(k);
        if (this.peekIndent() === indent && this.peekLine().startsWith(":")) {
          this.nextContentLine();
          this.col++;
        } else {
          out[name] = null;
          if (!this.more(indent)) return out;
          continue;
        }
      } else {
        const k = this.tryKey(false);
        if (k === null) fail("not a key");
        name = this.key(k as { name: string; plain: boolean }, seen);
      }
      out[name] = this.value(indent, false);
      if (!this.more(indent)) return out;
    }
  }

  // Whether the mapping at `indent` goes on; moves to its next key.
  more(indent: number): boolean {
    const next = this.peekIndent();
    if (next === indent && !/^-([ \t]|$)/.test(this.peekLine())) {
      this.nextContentLine();
      return true;
    }
    if (next > indent) fail("a line more indented than its key");
    return false;
  }

  // Skips spaces, breaks and comments inside a flow collection.
  flowSpace(): void {
    for (;;) {
      this.skipSpaces();
      if (this.atLineEnd()) {
        if (this.line + 1 >= this.lines.length) fail("a flow is not closed");
        this.line++;
        this.col = 0;
        continue;
      }
      return;
    }
  }

  flowNode(): unknown {
    this.flowSpace();
    this.properties(true);
    this.flowSpace();
    const c = this.ch;
    if (c === "*") {
      this.sink.add("anchor");
      while (!/[ \t\n]/.test(this.ch) && !FLOW_INDICATORS.includes(this.ch)) {
        this.col++;
      }
      return undefined;
    }
    if (c === "[" || c === "{") return this.flow();
    if (c === '"' || c === "'") return this.quoted();
    if (this.plainStarts(true)) return resolvePlain(this.plain(-1, true));
    if (c === "," || c === "]" || c === "}" || c === ":") return null;
    return fail(`unexpected '${c}' in a flow`);
  }

  // A flow key: the node, and whether a ':' follows (moved past it).
  flowEntry(): {
    key: unknown;
    plain: boolean;
    isPair: boolean;
    hidden: boolean;
  } {
    this.flowSpace();
    if (this.ch === "?" && /[ \t\n]/.test(this.at(1))) {
      this.sink.add("explicit-key");
      this.col++;
    }
    this.flowSpace();
    const c = this.ch;
    const quoted = c === '"' || c === "'";
    const plain = this.plainStarts(true);
    const alias = c === "*";
    const key = this.flowNode();
    // An alias or a collection as a key: its name, as Bun makes it a
    // string, may be a content key.
    const hidden = alias || (key !== null && typeof key === "object");
    this.flowSpace();
    if (
      this.ch === ":" &&
      (quoted || !plain || this.valueIndicator(true) || this.at(1) === "\n")
    ) {
      this.col++;
      return { key, plain, isPair: true, hidden };
    }
    return { key, plain, isPair: false, hidden };
  }

  // The entries of a top-level flow mapping, each with its own issues.
  entries: {
    name: string;
    plain: boolean;
    hidden: boolean;
    value: unknown;
    issues: Set<ShapeIssue>;
  }[] = [];

  flow(root = false): unknown {
    const open = this.ch;
    const close = open === "[" ? "]" : "}";
    this.col++;
    const list: unknown[] = [];
    const map: Record<string, unknown> = Object.create(null);
    const seen = new Set<string>();
    for (;;) {
      this.flowSpace();
      if (this.ch === close) {
        this.col++;
        return open === "[" ? list : map;
      }
      if (root) this.sink = new Set();
      const e = this.flowEntry();
      let value: unknown = null;
      if (e.isPair) {
        this.flowSpace();
        value = this.ch === "," || this.ch === close ? null : this.flowNode();
      }
      if (open === "{" || e.isPair) {
        let name: string;
        if (typeof e.key === "string") {
          name = this.key(
            { name: e.key, plain: false },
            open === "{" ? seen : new Set(),
          );
        } else {
          this.sink.add("non-string-key");
          name = nameOf(e.key);
        }
        if (typeof e.key === "string" && e.key === "<<") {
          this.sink.add("merge-key");
        }
        if (open === "{") map[name] = value;
        else list.push({ [name]: value });
        if (root) {
          this.entries.push({
            name,
            plain: e.plain,
            hidden: e.hidden,
            value,
            issues: this.sink,
          });
        }
      } else {
        list.push(e.key);
      }
      this.flowSpace();
      if (this.ch === ",") {
        this.col++;
        continue;
      }
      if (this.ch !== close) fail(`expected '${close}'`);
    }
  }
}

// A key that is not a string, as a name: as ECMAScript makes one of it.
// The objects read here have no prototype, so String() cannot be used.
function nameOf(value: unknown): string {
  if (Array.isArray(value)) return value.map(nameOf).join(",");
  if (value !== null && typeof value === "object") return "[object Object]";
  return String(value);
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

// The issues in the content keys `keys` of a frontmatter: `yaml` its text
// between the delimiters, `fm` what Bun read.
export function contentShapeIssues(
  yaml: string,
  fm: Record<string, unknown> | null,
  keys: readonly string[],
): ShapeIssue[] {
  // A mistake here must not stop validate: what it cannot read is reported.
  try {
    return shapeIssues(yaml, fm, keys);
  } catch {
    return ["unreadable"];
  }
}

function shapeIssues(
  yaml: string,
  fm: Record<string, unknown> | null,
  keys: readonly string[],
): ShapeIssue[] {
  const found = new Set<ShapeIssue>();
  let r: Reader;
  try {
    // A byte order mark at the start of the stream is not text: YAML and
    // Bun drop it.
    r = new Reader(yaml.replace(/^\uFEFF/, ""));
  } catch {
    return ["unreadable"];
  }
  r.line = -1;
  const indent = r.nextContentLine();
  if (indent === -1) return [];
  const isContent = (k: string) => keys.includes(k);
  // A frontmatter that is a flow mapping, or whose top level this reader
  // cannot follow: its content keys are compared whole.
  if (r.ch === "{") {
    try {
      r.flow(true);
    } catch {
      return ["unreadable"];
    }
    const last = new Map<string, { v: unknown } | null>();
    for (const e of r.entries) {
      if (e.name === "<<") found.add("merge-key");
      if (e.hidden) found.add("unreadable");
      if (!isContent(e.name)) continue;
      if (last.has(e.name)) found.add("duplicate-key");
      for (const i of e.issues) found.add(i);
      if (hasNonFinite(e.value)) found.add("non-finite-number");
      last.set(e.name, e.issues.size === 0 ? { v: e.value } : null);
    }
    for (const [k, read] of last) {
      if (read !== null && !same(read.v, fm?.[k])) {
        found.add("parser-difference");
      }
    }
    for (const k of keys) {
      if (
        fm !== null &&
        Object.hasOwn(fm, k) &&
        !last.has(k) &&
        !found.has("merge-key")
      ) {
        found.add("unreadable");
      }
    }
    return [...found];
  }
  const seen = new Set<string>();
  const values = new Map<string, { v: unknown } | null>();
  for (;;) {
    // The document end marker: Bun reads no more.
    if (/^\.\.\.(?:[ \t]|$)/.test(r.text)) break;
    if (r.ch === "?" && /[ \t\n]/.test(r.at(1))) {
      // A top-level explicit key may set a content key.
      return [...found, "explicit-key"];
    }
    let k: { name: string; plain: boolean } | null;
    try {
      r.sink = new Set();
      k = r.tryKey(false);
    } catch {
      k = null;
    }
    if (k === null) {
      // Not a key (a tag or an anchor on it, an alias): it may set a
      // content key.
      return [...found, "unreadable"];
    }
    if (k.name === "<<") found.add("merge-key");
    const content = isContent(k.name);
    if (content && seen.has(k.name)) found.add("duplicate-key");
    seen.add(k.name);
    const start = r.line;
    try {
      const v = r.value(indent, false);
      if (content) {
        for (const i of r.sink) found.add(i);
        if (hasNonFinite(v)) found.add("non-finite-number");
        // Compared at the end: Bun keeps the last of a key given twice.
        values.set(k.name, r.sink.size === 0 ? { v } : null);
      }
    } catch (e) {
      if (!(e instanceof Unreadable)) throw e;
      if (content) found.add("unreadable");
      // Outside the content keys: on to the next line at the top level.
      r.line = start;
      let l = start + 1;
      while (l < r.lines.length) {
        const t = r.lines[l] as string;
        // A sequence item at the top indent is the failed key's value.
        if (
          hasContent(t) &&
          lead(t) <= indent &&
          !(lead(t) === indent && /^-([ \t]|$)/.test(t.slice(indent)))
        ) {
          break;
        }
        l++;
      }
      r.line = l - 1;
    }
    const next = r.peekIndent();
    if (next === -1) break;
    if (next < indent) return [...found, "unreadable"];
    if (next > indent) {
      if (content) found.add("unreadable");
      // Skip to the top level again.
      r.nextContentLine();
      while (!r.eof) {
        const t = r.text;
        if (lead(t) <= indent) break;
        r.nextContentLine();
      }
      if (r.eof) break;
      continue;
    }
    r.nextContentLine();
    if (/^-([ \t]|$)/.test(r.text.slice(indent))) {
      // A sequence at the top level's indent belongs to the key before,
      // read above; a stray one is not ours to follow.
      return [...found, "unreadable"];
    }
  }
  for (const [k, read] of values) {
    if (read !== null && !same(read.v, fm?.[k])) found.add("parser-difference");
  }
  // A content key Bun read that this reader did not: not checked (but
  // for one a merge key, reported, gave).
  for (const k of keys) {
    if (
      fm !== null &&
      Object.hasOwn(fm, k) &&
      !values.has(k) &&
      !found.has("merge-key")
    ) {
      found.add("unreadable");
    }
  }
  return [...found];
}
