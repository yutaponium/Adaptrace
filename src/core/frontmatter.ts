export type Frontmatter = Record<string, unknown>;

export type ParsedDocument =
  | {
      ok: true;
      frontmatter: Frontmatter | null;
      body: string;
      bodyLine: number;
    }
  | { ok: false; error: string };

export const DELIMITER = /^---[ \t]*$/;

// Characters Bun writes as they are, which YAML does not allow written so
// (C1 controls but NEL, a byte order mark inside, U+FFFE, U+FFFF): an
// escape keeps them (ADR-091).
const UNWRITABLE = /[\x80-\x84\x86-\x9F\uFEFF\uFFFE\uFFFF]/;

// Characters escaped in such a scalar beyond what JSON escapes: those, and
// DEL, NEL and the line separators, which parsers may read as line breaks.
const ESCAPED = /[\x7F-\x9F\u2028\u2029\uFEFF\uFFFE\uFFFF]/g;

// A string as a double-quoted scalar, with those characters escaped.
function quoted(value: string): string {
  return JSON.stringify(value).replace(
    ESCAPED,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

// The YAML lines of one top-level key, as Bun writes them, but with the
// strings that have such characters in double quotes with escapes.
function yamlLines(key: string, value: unknown): string[] {
  const nonce = Math.random().toString(36).slice(2);
  const tokens = new Map<string, string>();
  // Keys of mappings too, as Bun writes them as they are as well.
  const token = (v: string): string => {
    const t = `adaptrace${nonce}q${tokens.size}z`;
    tokens.set(t, quoted(v));
    return t;
  };
  const mark = (v: unknown): unknown => {
    if (typeof v === "string" && UNWRITABLE.test(v)) return token(v);
    if (Array.isArray(v)) return v.map(mark);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [
          UNWRITABLE.test(k) ? token(k) : k,
          mark(x),
        ]),
      );
    }
    return v;
  };
  let yaml = Bun.YAML.stringify({ [key]: mark(value) }, null, 2).replace(
    /\n+$/,
    "",
  );
  for (const [token, text] of tokens) yaml = yaml.split(token).join(text);
  return yaml.split("\n");
}

// Splits a markdown file into YAML frontmatter and body. `frontmatter` is
// null when the file has no frontmatter block. `bodyLine` is the 1-based line
// number where the body starts, for error locations.
export function parseDocument(text: string): ParsedDocument {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  if (!DELIMITER.test(lines[0] ?? "")) {
    return { ok: true, frontmatter: null, body: lines.join("\n"), bodyLine: 1 };
  }
  const end = lines.findIndex((line, i) => i > 0 && DELIMITER.test(line));
  if (end === -1) {
    return { ok: false, error: "frontmatter is not closed with '---'" };
  }
  const yaml = lines.slice(1, end).join("\n");
  let value: unknown;
  try {
    value = yaml.trim() === "" ? {} : Bun.YAML.parse(yaml);
  } catch (e) {
    return {
      ok: false,
      error: `frontmatter is not valid YAML: ${(e as Error).message}`,
    };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "frontmatter must be a YAML mapping" };
  }
  return {
    ok: true,
    frontmatter: value as Frontmatter,
    body: lines.slice(end + 1).join("\n"),
    bodyLine: end + 2,
  };
}

// Keys written as `{ by, at }` lines: the dates (ADR-063), the reviews and
// the review requests (ADR-065).
const FLOW_KEYS = [
  "created",
  "modified",
  "generated",
  "verified",
  "review_requested",
  "decisions",
  // The hash of the content (ADR-086), on one line as the records are.
  "content_sha256",
  "finalized",
];

// Keys whose value is a mapping of records: one `name: { ... }` line per
// entry, so a change of one entry changes its line alone, and two
// branches changing the same entry change the same line (ADR-092).
const ENTRY_KEYS = ["dependency_versions"];

// A key's lines: the records on one line each, others as Bun writes them.
function keyLines(key: string, value: unknown): string[] {
  if (FLOW_KEYS.includes(key)) {
    return renderFlow(key, value) ?? yamlLines(key, value);
  }
  if (ENTRY_KEYS.includes(key)) {
    return renderEntries(key, value) ?? yamlLines(key, value);
  }
  return yamlLines(key, value);
}

// A mapping of records, one `  name: { ... }` line each; a record may hold a
// mapping of scalars (amended). Null when it would not read back as the same
// value.
function renderEntries(key: string, value: unknown): string[] | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const lines = [`${key}:`];
  for (const [k, v] of Object.entries(value)) {
    // The name as YAML writes it (quoted when it must be), then the record.
    const inner = Array.isArray(v)
      ? undefined
      : renderFlow("x", v)?.[0]?.slice(3);
    if (inner === undefined) return null;
    const name = Bun.YAML.stringify({ [k]: null }, null, 2)
      .replace(/\n+$/, "")
      .replace(/\s*null$/, "");
    if (name.includes("\n")) return null;
    lines.push(`  ${name} ${inner}`);
  }
  if (lines.length === 1) return null;
  try {
    const back = Bun.YAML.parse(lines.join("\n")) as Record<string, unknown>;
    if (JSON.stringify(back[key]) !== JSON.stringify(value)) return null;
  } catch {
    return null;
  }
  return lines;
}

// A whole document: YAML frontmatter, then the body. The dates are written
// as `{ by, at }` lines, as everywhere else.
export function serializeDocument(
  frontmatter: Frontmatter,
  body: string,
): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined) continue;
    lines.push(...keyLines(key, value));
  }
  const yaml = lines.length > 0 ? `${lines.join("\n")}\n` : "{}\n";
  const text = body.startsWith("\n") ? body : `\n${body}`;
  return `---\n${yaml}---\n${text.replace(/\n*$/, "\n")}`;
}

// Sets and removes top-level frontmatter keys in a document's text, leaving
// every other line as it was (comments, blank lines, line endings, a BOM),
// so a proposed change shows a small diff. `body`, when given, replaces the
// body after the frontmatter. New keys go at the end, or, when `before`
// names a key the frontmatter has, just above it.
export function editFrontmatter(
  text: string,
  set: Record<string, unknown>,
  unset: string[] = [],
  body?: string,
  before?: string,
): string {
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const raw = text.slice(bom.length);
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  const withBody = (head: string[], rest: string[]) => {
    const tail =
      body === undefined
        ? rest
        : ["", ...body.replace(/^\n+/, "").replace(/\n*$/, "").split("\n"), ""];
    return bom + [...head, ...tail].join(eol);
  };
  if (!DELIMITER.test(lines[0] ?? "")) {
    const doc = serializeDocument(set, body ?? raw).replace(/\n/g, eol);
    return bom + doc;
  }
  const end = lines.findIndex((line, i) => i > 0 && DELIMITER.test(line));
  if (end === -1) return text;
  // A top-level key owns its line and the indented or "- " list lines below
  // it. Comments and blank lines are their own blocks, so they are kept.
  const blocks: { key: string | null; lines: string[] }[] = [];
  for (const line of lines.slice(1, end)) {
    if (/^(\s+\S|-(\s|$))/.test(line)) {
      // A continuation line belongs to the last key, together with any blank
      // lines since it (blank lines inside a block scalar).
      let k = blocks.length - 1;
      while (
        k >= 0 &&
        blocks[k]?.key === null &&
        blocks[k]?.lines.every((l) => l.trim() === "")
      ) {
        k--;
      }
      const owner = blocks[k];
      if (owner !== undefined && owner.key !== null) {
        for (const b of blocks.splice(k + 1)) owner.lines.push(...b.lines);
        owner.lines.push(line);
      } else {
        blocks.push({ key: null, lines: [line] });
      }
      continue;
    }
    const key = /^([^\s#'"-][^:]*):/.exec(line)?.[1]?.trim() ?? null;
    blocks.push({ key, lines: [line] });
  }
  const render = (key: string, value: unknown) => yamlLines(key, value);
  const remaining = new Map(Object.entries(set));
  const out: string[] = [];
  let insertAt: number | null = null;
  for (const block of blocks) {
    if (insertAt === null && before !== undefined && block.key === before) {
      insertAt = out.length;
    }
    if (block.key !== null && unset.includes(block.key)) continue;
    if (block.key !== null && remaining.has(block.key)) {
      const value = remaining.get(block.key);
      // The dates, verified and review_requested are always written as
      // `{ by, at }` lines.
      const flow =
        !ENTRY_KEYS.includes(block.key) &&
        (FLOW_KEYS.includes(block.key) ||
          (block.lines.length === 1 &&
            new RegExp(`^${escapeRegExp(block.key)}:\\s*\\{`).test(
              block.lines[0] ?? "",
            )));
      out.push(
        ...(flow
          ? (renderFlow(block.key, value) ?? render(block.key, value))
          : keyLines(block.key, value)),
      );
      remaining.delete(block.key);
    } else {
      out.push(...block.lines);
    }
  }
  // A new date, verified or review_requested is written as `{ by, at }`
  // lines, as the spec and the guides write them.
  const added: string[] = [];
  for (const [key, value] of remaining) {
    added.push(...keyLines(key, value));
  }
  // Above the comments written just above that key, which belong to it.
  if (insertAt !== null) {
    // Column 0 only: an indented "#" line belongs to the key above. Not
    // above a comment at the top, which is about the whole frontmatter.
    let i = insertAt;
    while (i > 0 && /^#/.test(out[i - 1] ?? "")) i--;
    if (i > 0) insertAt = i;
    // The first key (only comments and blank lines above it): not above
    // type and title, at the end instead.
    if (out.slice(0, insertAt).every((l) => /^(#|\s*$)/.test(l))) {
      insertAt = null;
    }
  }
  out.splice(insertAt ?? out.length, 0, ...added);
  return withBody(
    [lines[0] ?? "---", ...out, lines[end] ?? "---"],
    lines.slice(end + 1),
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// `key: { a: 1, b: x }` on one line, for a mapping of scalars that was
// written that way, so the diff stays one line. A value may itself be a
// mapping of scalars (sha256, ADR-070), written inline as well. Null for
// anything else.
function renderFlow(
  key: string,
  value: unknown,
  nested = false,
): string[] | null {
  // A list of flat mappings, one `- { ... }` line each.
  if (Array.isArray(value)) {
    const items = value.map((v) => renderFlow("x", v)?.[0]?.slice(3));
    if (items.length === 0 || items.some((i) => i === undefined)) return null;
    const lines = [`${key}:`, ...items.map((i) => `  - ${i}`)];
    try {
      const back = Bun.YAML.parse(lines.join("\n")) as Record<string, unknown>;
      if (JSON.stringify(back[key]) !== JSON.stringify(value)) return null;
    } catch {
      return null;
    }
    return lines;
  }
  if (value === null || typeof value !== "object") return null;
  const parts: string[] = [];
  for (const [k, v] of Object.entries(value)) {
    if (v !== null && typeof v === "object") {
      if (nested || Array.isArray(v)) return null;
      const inner = renderFlow("x", v, true)?.[0]?.slice(3);
      if (inner === undefined) return null;
      const name = Bun.YAML.stringify({ [k]: null }, null, 2)
        .replace(/\n+$/, "")
        .replace(/\s*null$/, "");
      parts.push(`${name} ${inner}`);
      continue;
    }
    // A content hash ("v1:...") in double quotes, as the spec writes it:
    // a colon in a plain value inside { } is not read by every parser.
    const pair =
      typeof v === "string" && /^v[0-9]+:/.test(v)
        ? `${Bun.YAML.stringify({ [k]: null }, null, 2)
            .replace(/\n+$/, "")
            .replace(/\s*null$/, "")} ${JSON.stringify(v)}`
        : Bun.YAML.stringify({ [k]: v }, null, 2).replace(/\n+$/, "");
    if (pair.includes("\n")) return null;
    parts.push(pair);
  }
  const line = `${key}: { ${parts.join(", ")} }`;
  // Only if it reads back as the same value.
  try {
    const back = Bun.YAML.parse(line) as Record<string, unknown>;
    if (JSON.stringify(back[key]) !== JSON.stringify(value)) return null;
  } catch {
    return null;
  }
  return [line];
}

// Records a review that needed no change (ADR-020): adds `stamp` to
// verified, after any earlier entries, without touching the other lines, so
// comments stay. A `verified: { ... }` line becomes a list of it and the new
// entry; an indented block list gets one more `- { by, at }` line; other
// layouts are rewritten. Null when the result would not read back as the
// earlier entries and the new one (a quoted key, for instance), so nothing
// is lost silently.
export function addVerified(
  text: string,
  stamp: { by: string; at: string; sha256?: unknown },
): string | null {
  return addEntry(text, "verified", stamp, false);
}

// Adds a review request (ADR-065) to review_requested, after any earlier
// entries, as addVerified does for verified. Always a list.
export function addReviewRequest(
  text: string,
  request: { by: string; at: string; because: string; sha256?: unknown },
  // A new key goes above this one, as editFrontmatter's `before`.
  before?: string,
): string | null {
  return addEntry(text, "review_requested", request, true, before);
}

// Adds a decision (ADR-136) to decisions, after any earlier ones. Always a
// list.
export function addDecision(
  text: string,
  decision: Record<string, unknown>,
  before?: string,
): string | null {
  return addEntry(text, "decisions", decision, true, before);
}

// Adds `stamp` to the list in `key` (verified, review_requested, decisions), keeping
// the other lines. A first entry is written alone, or as a list of one.
function addEntry(
  text: string,
  key: string,
  stamp: Record<string, unknown>,
  list: boolean,
  before?: string,
): string | null {
  const entry = renderFlow("x", stamp)?.[0]?.slice(3);
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const raw = text.slice(bom.length);
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  const keyLine = new RegExp(`^${escapeRegExp(key)}\\s*:`);
  const at = lines.findIndex((l, i) => i > 0 && i < end && keyLine.test(l));
  const parsed = parseDocument(text);
  // Frontmatter that cannot be read: what is in the key is not known, so
  // nothing can be added without risking it.
  if (!parsed.ok) return null;
  const earlier =
    parsed.frontmatter !== null ? parsed.frontmatter[key] : undefined;
  const want =
    earlier === undefined || earlier === null
      ? list
        ? [stamp]
        : stamp
      : [...(Array.isArray(earlier) ? earlier : [earlier]), stamp];
  const checked = (result: string): string | null => {
    // One such key only, however it is quoted, in the frontmatter (the
    // body may show one as an example).
    const all = result.replace(/^\uFEFF/, "").split(/\r?\n/);
    const close = all.findIndex((l, i) => i > 0 && DELIMITER.test(l));
    const keys = all
      .slice(1, close === -1 ? all.length : close)
      .filter((l) =>
        new RegExp(`^(["']?)${escapeRegExp(key)}\\1\\s*:`).test(l),
      ).length;
    if (keys !== 1) return null;
    const back = parseDocument(result);
    return back.ok &&
      JSON.stringify(back.frontmatter?.[key]) === JSON.stringify(want)
      ? result
      : null;
  };
  const rewrite = () =>
    checked(editFrontmatter(text, { [key]: want }, [], undefined, before));
  if (entry === undefined || !DELIMITER.test(lines[0] ?? "") || end === -1) {
    return rewrite();
  }
  // Not found as a plain key: new, or written some other way (rewrite and
  // check that nothing was lost).
  if (at === -1) return rewrite();
  const line = lines[at] ?? "";
  const rest = line.replace(new RegExp(`^${escapeRegExp(key)}\\s*:\\s*`), "");
  let next: string[] | null = null;
  if (rest.startsWith("{") && earlier !== null && !Array.isArray(earlier)) {
    // One mapping on the line (perhaps with a comment): make it a list.
    next = [
      ...lines.slice(0, at),
      `${key}:`,
      `  - ${rest}`,
      `  - ${entry}`,
      ...lines.slice(at + 1),
    ];
  } else if (/^(#.*)?$/.test(rest) && Array.isArray(earlier)) {
    // A block list: add after its last line. A comment at column 0 belongs
    // to what follows, not to the list.
    let last = at;
    // Items may start at column 0 ("- "), or be indented.
    while (last + 1 < end && /^(\s+\S|\s*$|-\s)/.test(lines[last + 1] ?? "")) {
      last++;
    }
    while (last > at && /^\s*$/.test(lines[last] ?? "")) last--;
    // As far in as the list's first item.
    const indent =
      lines
        .slice(at + 1, last + 1)
        .find((l) => /^\s*-\s/.test(l))
        ?.match(/^\s*/)?.[0] ?? "  ";
    next = [
      ...lines.slice(0, last + 1),
      `${indent}- ${entry}`,
      ...lines.slice(last + 1),
    ];
  }
  return (next === null ? null : checked(bom + next.join(eol))) ?? rewrite();
}

// The lines of a document's frontmatter, without the delimiters.
export function frontmatterLines(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && /^---[ \t]*$/.test(l));
  return lines.slice(1, end === -1 ? lines.length : end);
}

// The YAML comments in a document's frontmatter: a "#" at the start of a
// line or after a space, outside quotes. A rewrite that removes one shows
// as fewer.
export function comments(text: string): number {
  return frontmatterLines(text)
    .map((l) => l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, '""'))
    .filter((l) => /(^|\s)#/.test(l)).length;
}

// editFrontmatter, checked: the keys read back as set and unset, or null.
// A list broken by a comment at column 0, for one, is not edited safely.
export function safeEdit(
  before: string,
  set: Record<string, unknown>,
  unset: string[] = [],
): string | null {
  // New keys above generated, as the skills write them.
  const text = editFrontmatter(before, set, unset, undefined, "generated");
  // A key written another way ("depends_on": ...) is not edited but added
  // again; the YAML parser keeps the last, so count the lines.
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  const head = lines.slice(1, end === -1 ? lines.length : end);
  for (const k of [...Object.keys(set), ...unset]) {
    const key = new RegExp(`^(["']?)${k}\\1\\s*:`);
    if (head.filter((l) => key.test(l)).length > (k in set ? 1 : 0)) {
      return null;
    }
  }
  const back = parseDocument(text);
  if (!back.ok || back.frontmatter === null) return null;
  const fm = back.frontmatter;
  for (const [k, v] of Object.entries(set)) {
    if (JSON.stringify(fm[k]) !== JSON.stringify(v)) return null;
  }
  // The other keys read back as before: lines left behind by a removed key
  // must not join the key above them.
  const was = parseDocument(before);
  if (!was.ok || was.frontmatter === null) return null;
  const changed = new Set([...Object.keys(set), ...unset]);
  for (const k of new Set([
    ...Object.keys(was.frontmatter),
    ...Object.keys(fm),
  ])) {
    if (changed.has(k)) continue;
    if (JSON.stringify(fm[k]) !== JSON.stringify(was.frontmatter[k])) {
      return null;
    }
  }
  return unset.every((k) => fm[k] === undefined) ? text : null;
}
