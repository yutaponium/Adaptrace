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
}

interface ReadLink {
  target: string;
  node: Nodes;
  // The list item that holds the link, or else the outermost block.
  holder: Nodes;
}

// The syntax tree and its links, as extractLinks reads them.
function readLinks(body: string): { root: Root; links: ReadLink[] } {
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
    if (target) links.push({ target, node, holder: holder(node) });
  });
  return { root, links };
}

// The links of extractLinks, each with the lines of what holds it.
export function linkSpans(body: string, firstLine = 1): LinkSpan[] {
  const spans: LinkSpan[] = [];
  for (const { target, node, holder } of readLinks(body).links) {
    const line = node.position?.start.line;
    const block = holder.position;
    if (line === undefined || block === undefined) continue;
    spans.push({
      target,
      line: firstLine + line - 1,
      blockLine: firstLine + block.start.line - 1,
      blockEndLine: firstLine + block.end.line - 1,
    });
  }
  return spans;
}

function text(node: Nodes): string {
  if ("value" in node) return node.value;
  if ("children" in node)
    return node.children.map((c) => text(c as Nodes)).join("");
  return "";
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
  const out: string[] = [];
  const go = (node: Nodes, path: string) => {
    if (left.has(node)) return;
    if (node.type === "list") {
      for (const c of node.children)
        go(c, `${path}>${node.ordered ? "ol" : "ul"}`);
    } else if (node.type === "listItem" || node.type === "blockquote") {
      for (const c of node.children) go(c as Nodes, `${path}>${node.type}`);
    } else if (node.type === "root") {
      for (const c of node.children) go(c as Nodes, path);
    } else if (node.type === "heading") {
      out.push(`${path}>h${node.depth}:${text(node)}`);
    } else if (node.type === "definition") {
      out.push(`${path}>definition:${node.identifier}:${node.url}`);
    } else {
      out.push(`${path}>${node.type}:${text(node)}`);
    }
  };
  go(root, "");
  return out;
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
