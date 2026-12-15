// Reads Markdown links as CommonMark does, with mdast-util-from-markdown
// (ADR-121): code blocks, code spans, escapes, HTML and nesting are the
// parser's.
import { posix } from "node:path";
import type { Definition, Nodes, Parent, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

export interface BodyLink {
  target: string;
  line: number;
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// A task list box, "[ ]" or "[x]", which GitHub reads as a checkbox.
const TASK_BOX = /^[ xX]$/;

// What to add to an offset of parseMarkdown to index the text: the parser
// leaves out a byte order mark at the start.
export function offsetShift(text: string): number {
  return text.startsWith("\uFEFF") ? 1 : 0;
}

// The parser's time grows faster than the size of the body with deep
// nesting, so a body with a line that starts with more than MAX_MARKERS
// quote and list markers is not parsed: its links are not read (validate
// warns nesting-too-deep), and index and log refuse to change it. Deep
// lists over thousands of lines may still take seconds (ADR-121, a known
// limit). The size alone is no limit: a log.md only grows.
export const MAX_MARKERS = 64;

// The quote and list markers a line starts with, read once from the start.
function markers(line: string): number {
  const gap = (c: string | undefined) => c === " " || c === "\t";
  let count = 0;
  let i = 0;
  while (i < line.length) {
    const c = line[i] as string;
    if (c === " " || c === "\t") i++;
    else if (c === ">") {
      count++;
      i++;
    } else if ((c === "-" || c === "*" || c === "+") && gap(line[i + 1])) {
      count++;
      i += 2;
    } else if (c >= "0" && c <= "9") {
      let k = i;
      while (
        k < line.length &&
        k - i < 9 &&
        (line[k] as string) >= "0" &&
        (line[k] as string) <= "9"
      )
        k++;
      if (!((line[k] === "." || line[k] === ")") && gap(line[k + 1]))) break;
      count++;
      i = k + 2;
    } else break;
  }
  return count;
}

// Calls `visit` for each line outside fenced code blocks, found line by
// line (a fence closes with the same character, at least as long), without
// the parser. A run of backticks is matched whole, and is a fence only with
// no backtick after it on the line.
function forEachUnfencedLine(
  lines: string[],
  visit: (line: string, index: number) => void,
) {
  let open: string | null = null;
  lines.forEach((line, i) => {
    let fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (
      fence?.startsWith("`") &&
      line.slice(line.indexOf(fence) + fence.length).includes("`")
    ) {
      fence = undefined;
    }
    if (open === null) {
      if (fence !== undefined) open = fence;
      else visit(line, i);
    } else if (
      fence !== undefined &&
      fence[0] === open[0] &&
      fence.length >= open.length &&
      line.trim() === fence
    ) {
      open = null;
    }
  });
}

// Whether a line starts with more than MAX_MARKERS markers. Every line
// counts, lines of code too: where code ends is the parser's to say (a
// fence in a list item ends with the item), and a scan that guessed it
// could be led to pass a deep line. Lines end at CRLF, CR or LF, as the
// parser reads them.
export function tooDeep(body: string): boolean {
  return body
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\r|\n/)
    .some((line) => markers(line) > MAX_MARKERS);
}

export function parseMarkdown(text: string): Root {
  return fromMarkdown(text);
}

// Visits the nodes in document order, without recursion: a body may nest
// quotes or lists deeper than the call stack.
function walk(node: Nodes, visit: (node: Nodes, parent?: Parent) => void) {
  const stack: [Nodes, Parent | undefined][] = [[node, undefined]];
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    const [n, parent] = top;
    visit(n, parent);
    if ("children" in n) {
      for (let i = n.children.length - 1; i >= 0; i--) {
        stack.push([n.children[i] as Nodes, n]);
      }
    }
  }
}

// Whether a node is the box that starts a list item: the first child of the
// first paragraph of a list item.
function startsListItem(node: Nodes, parents: Map<Nodes, Parent>): boolean {
  const paragraph = parents.get(node);
  if (paragraph?.type !== "paragraph" || paragraph.children[0] !== node) {
    return false;
  }
  const item = parents.get(paragraph as Nodes);
  return item?.type === "listItem" && item.children[0] === paragraph;
}

// Markdown links in the body, as CommonMark reads them: inline links and
// reference-style links ([text][label], [label][] and [label]), not images.
// A reference link is reported on the line where it is used, with the target
// of its first definition. Footnotes ("[^1]") and task list boxes are not
// links. Lines count from `firstLine`.
export function extractLinks(body: string, firstLine = 1): BodyLink[] {
  return linkSpans(body, firstLine).map(({ target, line }) => ({
    target,
    line,
  }));
}

export interface LinkSpan extends BodyLink {
  // The lines of the list item that holds the link, or else of the
  // outermost block that holds it (a paragraph, a quote; a table, which
  // CommonMark reads as one paragraph).
  blockLine: number;
  blockEndLine: number;
}

interface ReadLink {
  target: string;
  node: Nodes;
  // The list item that holds the link, or else the outermost block.
  holder: Nodes;
}

// The syntax tree and its links, as extractLinks reads them.
function readLinks(body: string): { root: Root; links: ReadLink[] } {
  if (tooDeep(body)) {
    return { root: { type: "root", children: [] }, links: [] };
  }
  const root = parseMarkdown(body);
  const definitions = new Map<string, string>();
  const parents = new Map<Nodes, Parent>();
  walk(root, (node, parent) => {
    if (parent !== undefined) parents.set(node, parent);
    if (node.type === "definition") {
      const d = node as Definition;
      if (!definitions.has(d.identifier)) definitions.set(d.identifier, d.url);
    }
  });
  const holder = (node: Nodes): Nodes => {
    let n = node;
    for (let p = parents.get(n); p !== undefined; p = parents.get(n)) {
      if (p.type === "listItem") return p as Nodes;
      if (p.type === "root") return n;
      n = p as Nodes;
    }
    return n;
  };
  const links: ReadLink[] = [];
  walk(root, (node) => {
    let target: string | undefined;
    if (node.type === "link") {
      // An autolink, "<https://...>", is a URL written out, not link text.
      const at = node.position?.start.offset;
      if (at !== undefined && body[at + offsetShift(body)] === "<") return;
      target = node.url;
    } else if (node.type === "linkReference") {
      if (node.identifier.startsWith("^")) return;
      if (
        node.referenceType === "shortcut" &&
        TASK_BOX.test(node.label ?? "") &&
        startsListItem(node, parents)
      ) {
        return;
      }
      target = definitions.get(node.identifier);
    }
    if (target) links.push({ target, node, holder: holder(node) });
  });
  return { root, links };
}

// The index (from 0) of the line an offset of parseMarkdown is on, counting
// LF only, as the callers split lines: the parser also ends a line at a lone
// CR.
function lineIndex(body: string): (offset: number) => number {
  const breaks: number[] = [];
  for (let i = body.indexOf("\n"); i >= 0; i = body.indexOf("\n", i + 1)) {
    breaks.push(i);
  }
  const shift = offsetShift(body);
  return (parsed) => {
    const offset = parsed + shift;
    let lo = 0;
    let hi = breaks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((breaks[mid] ?? 0) < offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
}

// The links of extractLinks, each with the lines of what holds it.
export function linkSpans(body: string, firstLine = 1): LinkSpan[] {
  const spans: LinkSpan[] = [];
  const lineOf = lineIndex(body);
  for (const { target, node, holder } of readLinks(body).links) {
    const at = node.position?.start.offset;
    const block = holder.position;
    const from = block?.start.offset;
    const to = block?.end.offset;
    if (at === undefined || from === undefined || to === undefined) continue;
    spans.push({
      target,
      line: firstLine + lineOf(at),
      blockLine: firstLine + lineOf(from),
      blockEndLine: firstLine + lineOf(to),
    });
  }
  return spans;
}

function text(node: Nodes): string {
  const parts: string[] = [];
  walk(node, (n) => {
    if ("value" in n) parts.push(n.value);
  });
  return parts.join("");
}

// The blocks of the body in order (paragraphs, headings, code, HTML,
// breaks, definitions), each as the containers it is in, its type and its
// text, leaving out the list items (or outermost blocks) that hold a link
// for which `skip` is true. Two bodies with the same outline differ only
// in what was left out.
export function outline(
  body: string,
  skip: (target: string) => boolean,
): string[] {
  const { root, links } = readLinks(body);
  const left = new Set(
    links.filter((l) => skip(l.target)).map((l) => l.holder),
  );
  // The containers of a node, as a chain of segments (not a string per
  // node, which would grow with the depth).
  const segs: { seg: string; up: number }[] = [];
  const pathOf = (at: number) => {
    const parts: string[] = [];
    for (let k = at; k >= 0; k = segs[k]?.up ?? -1) {
      parts.push(segs[k]?.seg ?? "");
    }
    return parts.reverse().join(">");
  };
  const out: string[] = [];
  // Lists are numbered in order, leaving out those whose items are all left
  // out (one made or emptied by the change): two lists that become one, or
  // one split in two, change the numbers.
  let lists = 0;
  const stack: [Nodes, number][] = [[root, -1]];
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    const [node, up] = top;
    if (left.has(node)) continue;
    const into = (seg: string | null, children: Nodes[]) => {
      let at = up;
      if (seg !== null) {
        segs.push({ seg, up });
        at = segs.length - 1;
      }
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push([children[i] as Nodes, at]);
      }
    };
    if (node.type === "list") {
      const kept = node.children.filter((c) => !left.has(c));
      if (kept.length === 0) continue;
      lists++;
      // Loose or tight, where two or more items stay to be either: loose
      // with a blank line between items or within one, as it is rendered.
      const spread =
        node.spread === true || kept.some((c) => c.spread === true);
      const loose = kept.length > 1 && spread ? "+loose" : "";
      into(`${node.ordered ? "ol" : "ul"}${lists}${loose}`, node.children);
    } else if (node.type === "listItem" || node.type === "blockquote") {
      into(node.type, node.children as Nodes[]);
    } else if (node.type === "root") {
      into(null, node.children as Nodes[]);
    } else if (node.type === "heading") {
      out.push(`${pathOf(up)}>h${node.depth}:${text(node)}`);
    } else if (node.type === "definition") {
      out.push(`${pathOf(up)}>definition:${node.identifier}:${node.url}`);
    } else {
      out.push(`${pathOf(up)}>${node.type}:${text(node)}`);
    }
  }
  return out;
}

// Calls `visit` for each body line outside code blocks (fenced or
// indented), with its index from 0.
export function forEachProseLine(
  body: string,
  visit: (line: string, index: number) => void,
) {
  const code = new Set<number>();
  const lineOf = lineIndex(body);
  // Too deep to parse: fenced code blocks are found line by line, as
  // before the parser (validate warns; log refuses to write).
  if (tooDeep(body)) {
    forEachUnfencedLine(body.split("\n"), visit);
    return;
  }
  walk(parseMarkdown(body), (node) => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (node.type !== "code" || from === undefined || to === undefined) return;
    for (let l = lineOf(from); l <= lineOf(to); l++) code.add(l);
  });
  body.split("\n").forEach((line, i) => {
    if (!code.has(i)) visit(line, i);
  });
}

// Resolves a path-valued reference (OKF §6.2) to a bundle-relative file path
// without a leading slash, e.g. "requirements/mfa.md". Returns null for URLs,
// fragments, and paths that escape the bundle.
export function resolvePath(target: string, fromFile: string): string | null {
  const path = target.split("#")[0]?.split("?")[0] ?? "";
  if (path === "" || SCHEME.test(path)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    decoded = path;
  }
  const resolved = decoded.startsWith("/")
    ? posix.normalize(decoded.replace(/^\/+/, ""))
    : posix.normalize(posix.join(posix.dirname(fromFile), decoded));
  if (resolved === ".." || resolved.startsWith("../")) return null;
  return resolved === "." ? "" : resolved;
}
