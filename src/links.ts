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

export function parseMarkdown(text: string): Root {
  return fromMarkdown(text);
}

function walk(node: Nodes, visit: (node: Nodes, parent?: Parent) => void) {
  const go = (n: Nodes, parent?: Parent) => {
    visit(n, parent);
    if ("children" in n) for (const c of n.children) go(c as Nodes, n);
  };
  go(node);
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
  // Whether that is a list item.
  inList: boolean;
}

// The links of extractLinks, each with the lines of what holds it.
export function linkSpans(body: string, firstLine = 1): LinkSpan[] {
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
  const links: LinkSpan[] = [];
  const holder = (node: Nodes): Nodes => {
    let n = node;
    for (let p = parents.get(n); p !== undefined; p = parents.get(n)) {
      if (p.type === "listItem" || p.type === "root") {
        return p.type === "listItem" ? (p as Nodes) : n;
      }
      n = p as Nodes;
    }
    return n;
  };
  walk(root, (node) => {
    let target: string | undefined;
    if (node.type === "link") {
      // An autolink, "<https://...>", is a URL written out, not link text.
      const at = node.position?.start.offset;
      if (at !== undefined && body[at] === "<") return;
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
    const line = node.position?.start.line;
    const held = holder(node);
    const block = held.position;
    if (target && line !== undefined && block !== undefined) {
      links.push({
        target,
        line: firstLine + line - 1,
        blockLine: firstLine + block.start.line - 1,
        blockEndLine: firstLine + block.end.line - 1,
        inList: held.type === "listItem",
      });
    }
  });
  return links;
}

// Calls `visit` for each body line outside code blocks (fenced or
// indented), with its index from 0.
export function forEachProseLine(
  body: string,
  visit: (line: string, index: number) => void,
) {
  const code = new Set<number>();
  walk(parseMarkdown(body), (node) => {
    if (node.type !== "code" || node.position === undefined) return;
    const { start, end } = node.position;
    for (let l = start.line; l <= end.line; l++) code.add(l - 1);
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
