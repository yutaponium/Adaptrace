// Whether the content keys of a frontmatter are written in the shape JSON
// has (ADR-091): the v1 content hash is defined for that shape only, read
// by the YAML 1.2 core schema. YAML features whose result differs between
// parsers, or which JSON has no form for, are found in the text, as the
// parsed value no longer shows them: tags, anchors and aliases, merge
// keys, explicit keys, keys that are not strings, keys given twice, hex and
// octal numbers with a sign; and, in the value, numbers that are not finite.

// What is found, in the order it is first seen, at most once each.
export type ShapeIssue =
  | "tag"
  | "anchor"
  | "merge-key"
  | "explicit-key"
  | "non-string-key"
  | "duplicate-key"
  | "signed-hex-octal"
  | "non-finite-number"
  | "unreadable-root-key";

const SHAPE_MESSAGES: Record<ShapeIssue, string> = {
  tag: "a tag (!)",
  anchor: "an anchor or an alias (& or *)",
  "merge-key": "a merge key (<<)",
  "explicit-key": "an explicit key (?)",
  "non-string-key": "a key that is not a string (a number, true, null)",
  "duplicate-key": "a key given twice",
  "signed-hex-octal":
    "a hexadecimal or octal number with a sign, which YAML parsers read differently",
  "non-finite-number": "a number that is not finite (.inf, .nan)",
  "unreadable-root-key":
    "a top-level key this check cannot read, which may set a content key",
};

export function shapeMessage(issue: ShapeIssue): string {
  return SHAPE_MESSAGES[issue];
}

// The YAML 1.2 core schema's scalars that are not strings, as plain text.
const NON_STRING_PLAIN =
  /^(?:null|Null|NULL|~|true|True|TRUE|false|False|FALSE|[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+|[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?|[-+]?(?:\.inf|\.Inf|\.INF)|\.nan|\.NaN|\.NAN)$/;
const SIGNED_HEX_OCTAL = /^[-+]0(?:x[0-9a-fA-F]+|o[0-7]+)$/;

// The issues in the content keys `keys` of a frontmatter: `yaml` its text
// between the delimiters, `fm` its parsed value.
export function contentShapeIssues(
  yaml: string,
  fm: Record<string, unknown> | null,
  keys: readonly string[],
): ShapeIssue[] {
  const found = new Set<ShapeIssue>();
  const lines = yaml.split(/\r?\n/);
  const rootKeys = new Set<string>();
  let entry: string[] | null = null;
  const flush = () => {
    if (entry !== null) scanValue(entry.join("\n"), found);
    entry = null;
  };
  for (const line of lines) {
    // A line at column 0 starts a top-level key, but for a comment, a blank
    // line and a block sequence item of the key before.
    if (/^(?:[ \t]|#|$|-(?:[ \t]|$))/.test(line)) {
      entry?.push(line);
      continue;
    }
    flush();
    const key = rootKey(line);
    if (key === null) {
      found.add("unreadable-root-key");
      continue;
    }
    if (key === "<<") {
      found.add("merge-key");
      continue;
    }
    const isContent = keys.includes(key);
    if (isContent && rootKeys.has(key)) found.add("duplicate-key");
    rootKeys.add(key);
    if (isContent) entry = [line.slice(line.indexOf(":") + 1)];
  }
  flush();
  for (const key of keys) {
    if (fm !== null && hasNonFinite(fm[key])) found.add("non-finite-number");
  }
  return [...found];
}

// The key of a top-level line, unquoted, or null when it is not a plain or
// quoted key followed by ':' (an explicit key, a tag or anchor on the key,
// a flow mapping).
function rootKey(line: string): string | null {
  const m =
    /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s"'!&*?{[\]},|>%@`#][^:#]*?))[ \t]*:(?:[ \t]|$)/.exec(
      line,
    );
  if (m === null) return null;
  if (m[1] !== undefined) {
    try {
      return JSON.parse(`"${m[1]}"`) as string;
    } catch {
      return null;
    }
  }
  if (m[2] !== undefined) return m[2].replace(/''/g, "'");
  return m[3] ?? null;
}

function hasNonFinite(value: unknown): boolean {
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasNonFinite);
  if (value !== null && typeof value === "object") {
    return Object.values(value).some(hasNonFinite);
  }
  return false;
}

// The keys of a mapping open at a block column or in a flow.
interface Mapping {
  col: number;
  flow: boolean;
  keys: Set<string>;
}

// Scans the value of a top-level content key: `text` starts after its ':'.
function scanValue(text: string, found: Set<ShapeIssue>): void {
  let i = 0;
  let expect = true;
  let flow = 0;
  let col = 0;
  let lineIndent = 0;
  let blockScalar: number | null = null;
  const maps: Mapping[] = [];
  const key = (name: string, at: number, quoted: boolean) => {
    if (!quoted && name === "<<") found.add("merge-key");
    else if (!quoted && NON_STRING_PLAIN.test(name)) {
      found.add("non-string-key");
    }
    let top = maps.at(-1);
    if (flow === 0) {
      while (top !== undefined && !top.flow && top.col > at) {
        maps.pop();
        top = maps.at(-1);
      }
      if (top === undefined || top.flow || top.col !== at) {
        top = { col: at, flow: false, keys: new Set() };
        maps.push(top);
      }
    }
    if (top === undefined) return;
    if (top.keys.has(name)) found.add("duplicate-key");
    top.keys.add(name);
  };
  // The first line is the rest of the top-level line, at column 1 or more.
  col = 1;
  while (i < text.length) {
    const c = text[i] as string;
    if (c === "\n") {
      i++;
      col = 0;
      const end = text.indexOf("\n", i);
      const line = text.slice(i, end === -1 ? text.length : end);
      const indent = /^[ \t]*/.exec(line)?.[0].length ?? 0;
      if (blockScalar !== null) {
        if (line.trim() === "" || indent > blockScalar) {
          i = end === -1 ? text.length : end;
          continue;
        }
        blockScalar = null;
      }
      lineIndent = indent;
      if (flow === 0) expect = true;
      continue;
    }
    if (c === " " || c === "\t") {
      i++;
      col++;
      continue;
    }
    const prev = i === 0 ? " " : (text[i - 1] as string);
    if (c === "#" && /\s/.test(prev)) {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    const next = text[i + 1] ?? "\n";
    const blank = next === " " || next === "\t" || next === "\n";
    if (!expect) {
      if (c === ":" && (blank || (flow > 0 && ",]}".includes(next)))) {
        expect = true;
      } else if (flow > 0 && c === ",") {
        expect = true;
      } else if (flow > 0 && (c === "]" || c === "}")) {
        flow--;
        if (c === "}") maps.pop();
      }
      i++;
      col++;
      continue;
    }
    // At the start of a node.
    if (c === "!") found.add("tag");
    if (c === "&" || c === "*") found.add("anchor");
    if (c === "?" && blank) found.add("explicit-key");
    if ("!&*?".includes(c) || (c === ":" && blank)) {
      // Past the property or indicator; the node follows.
      while (i < text.length && !/\s/.test(text[i] as string)) {
        i++;
        col++;
      }
      continue;
    }
    if (c === "-" && blank && flow === 0) {
      // A sequence item: the mappings opened after it are new.
      while (maps.length > 0 && !maps.at(-1)?.flow) {
        if ((maps.at(-1)?.col ?? 0) <= col) break;
        maps.pop();
      }
      i++;
      col++;
      continue;
    }
    if (c === "[" || c === "{") {
      flow++;
      if (c === "{") maps.push({ col, flow: true, keys: new Set() });
      i++;
      col++;
      continue;
    }
    if (flow > 0 && (c === "]" || c === "}")) {
      flow--;
      if (c === "}") maps.pop();
      expect = false;
      i++;
      col++;
      continue;
    }
    if ((c === "|" || c === ">") && flow === 0) {
      blockScalar = lineIndent;
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    const start = col;
    let name: string;
    let quoted = false;
    if (c === '"' || c === "'") {
      quoted = true;
      let j = i + 1;
      while (j < text.length) {
        if (c === '"' && text[j] === "\\") j += 2;
        else if (text[j] === c && c === "'" && text[j + 1] === "'") j += 2;
        else if (text[j] === c) break;
        else j++;
      }
      name = text.slice(i + 1, j);
      const skipped = text.slice(i, j + 1);
      const nl = skipped.lastIndexOf("\n");
      col = nl === -1 ? col + skipped.length : skipped.length - nl - 1;
      i = j + 1;
    } else {
      let j = i;
      while (j < text.length) {
        const d = text[j] as string;
        const e = text[j + 1] ?? "\n";
        if (d === "\n") break;
        if (d === ":" && (/\s/.test(e) || (flow > 0 && ",]}".includes(e)))) {
          break;
        }
        if (d === "#" && /\s/.test(text[j - 1] ?? " ")) break;
        if (flow > 0 && ",[]{}".includes(d)) break;
        j++;
      }
      name = text.slice(i, j).trimEnd();
      if (SIGNED_HEX_OCTAL.test(name)) found.add("signed-hex-octal");
      col += j - i;
      i = j;
    }
    // A key when ':' follows on the same line.
    let k = i;
    while (text[k] === " " || text[k] === "\t") k++;
    const after = text[k + 1] ?? "\n";
    if (
      text[k] === ":" &&
      (/\s/.test(after) || (flow > 0 && ",]}".includes(after)))
    ) {
      key(name, start, quoted);
      col += k + 1 - i;
      i = k + 1;
      expect = true;
      continue;
    }
    expect = false;
  }
}
