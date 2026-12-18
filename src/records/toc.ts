// The lines of the index.md tables of contents (ADR-120): a link to a
// document added to the index.md of its directory, or the links to a
// path removed. A directory without index.md gets one, linked from the
// index.md of its parent. Pure: the CLI reads and writes the files.
import { posix } from "node:path";
import { DELIMITER } from "../core/frontmatter";
import {
  extractLinks,
  linkSpans,
  offsetShift,
  outline,
  parseMarkdown,
  resolvePath,
} from "../core/links";
import { FOLDERS } from "./init";

export const INDEX_FILE = "index.md";

export interface TocAdd {
  // The document, a bundle path, and the text of its link.
  path: string;
  title: string;
}

export interface TocFile {
  path: string;
  before: string | null;
  text: string;
}

export interface TocPlan {
  // The index.md files that change, in the order first changed.
  files: TocFile[];
  // The documents whose link was there already.
  present: string[];
  // The paths given to remove that no index.md links to.
  absent: string[];
}

export type TocError = {
  error: string;
  code: "usage" | "no-parent-index" | "unsafe-edit";
  path?: string;
};

export function indexOf(dir: string): string {
  return dir === "" ? INDEX_FILE : `${dir}/${INDEX_FILE}`;
}

// The heading of a new directory index.md: given, or that of a directory
// init makes at the root.
function headingFor(dir: string, given: string | undefined): string | null {
  const folder = FOLDERS.find((f) => f.dir === dir);
  return given ?? folder?.title ?? null;
}

// The link text, with what would end it escaped, and the target, with
// what would end it encoded.
export function tocLine(title: string, target: string): string {
  // A backtick or "<" could open a code span, an autolink or inline HTML
  // that runs over the "](".
  const text = title.replace(/([\\[\]`<])/g, "\\$1").replace(/[\r\n]+/g, " ");
  const href = target
    .replace(/%/g, "%25")
    .replace(/#/g, "%23")
    .replace(/\?/g, "%3F")
    .replace(/\\/g, "%5C")
    .replace(/&/g, "%26")
    .replace(/ /g, "%20")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/`/g, "%60");
  // A ":" before any "/" would read as a URL scheme.
  return `* [${text}](${/^[^/]*:/.test(href) ? `./${href}` : href})`;
}

// The frontmatter, as validate leaves it out of the body, and the body
// after it, from line `line` (0-based) of the text.
function splitFront(text: string): {
  front: string;
  body: string;
  line: number;
} {
  const lines = text.split("\n");
  const delimiter = (l: string | undefined) =>
    DELIMITER.test((l ?? "").replace(/^\uFEFF/, "").replace(/\r$/, ""));
  const end = delimiter(lines[0])
    ? lines.findIndex((l, i) => i > 0 && delimiter(l))
    : -1;
  if (end === -1) return { front: "", body: text, line: 0 };
  const front = lines.slice(0, end + 1).join("\n");
  // The newline after the closing "---" goes with the frontmatter.
  const cut = Math.min(front.length + 1, text.length);
  return { front: text.slice(0, cut), body: text.slice(cut), line: end + 1 };
}

// The bundle paths each line links to, as validate reads the links
// (extractLinks, CommonMark): code, images and autolinks are left out.
function lineTargets(text: string, file: string): Map<number, Set<string>> {
  const targets = new Map<number, Set<string>>();
  const { body, line } = splitFront(text);
  for (const link of extractLinks(body, line)) {
    const resolved = resolvePath(link.target, file);
    if (resolved === null) continue;
    const set = targets.get(link.line) ?? new Set<string>();
    set.add(resolved);
    targets.set(link.line, set);
  }
  return targets;
}

// The bundle paths a file links to, as many times as linked, sorted.
function allTargets(text: string | null, file: string): string[] {
  if (text === null) return [];
  const { body, line } = splitFront(text);
  return linkSpans(body, line)
    .flatMap((l) => {
      const resolved = resolvePath(l.target, file);
      return resolved === null ? [] : [resolved];
    })
    .sort();
}

export function linksTo(text: string, file: string, path: string): boolean {
  return links(text, file, path).length > 0;
}

function links(text: string, file: string, path: string): number[] {
  return [...lineTargets(text, file)]
    .filter(([, set]) => set.has(path))
    .map(([i]) => i);
}

// Adds a list line at the end: right after a list line, else after a
// blank line.
function append(text: string, line: string): string {
  const { front, body: rest } = splitFront(text);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  // After a closing "---" with no newline, one goes in first.
  const head = front === "" || /\n$/.test(front) ? front : `${front}${eol}`;
  return head + appendBody(rest, line, eol);
}

function appendBody(text: string, line: string, eol: string): string {
  // Blank lines at the end go, those with spaces too: one left before the
  // new item would make the list loose.
  const body = text.replace(/(?:\r?\n[ \t]*)*$/, "");
  if (body === "") return `${line}${eol}`;
  // The list goes on when the last block is a bullet list, with its bullet:
  // another bullet, or one of a nested list, starts a new list.
  const last = parseMarkdown(body).children.at(-1);
  const at =
    last?.type === "list" && !last.ordered
      ? last.children[0]?.position?.start.offset
      : undefined;
  const bullet =
    at === undefined
      ? undefined
      : /[*+-]/.exec(body.slice(at + offsetShift(body)))?.[0];
  if (bullet === undefined) return `${body}${eol}${eol}${line}${eol}`;
  return `${body}${eol}${line.replace(/^\*/, bullet)}${eol}`;
}

export function planToc(
  read: (path: string) => string | null,
  adds: readonly TocAdd[],
  removes: readonly string[],
  heading: string | undefined,
): TocPlan | TocError {
  const files = new Map<string, TocFile>();
  const current = (path: string) => {
    const known = files.get(path);
    return known === undefined ? read(path) : known.text;
  };
  // For each file, the links added and the paths whose links go.
  const added = new Map<string, string[]>();
  const gone = new Map<string, Set<string>>();
  const put = (path: string, text: string) => {
    const known = files.get(path);
    if (known !== undefined) known.text = text;
    else files.set(path, { path, before: read(path), text });
  };
  const present: string[] = [];
  const absent: string[] = [];
  // The directory whose new index.md takes --heading.
  let headed: string | null = null;
  for (const path of removes) {
    // The lines of the index.md of its directory that link to it.
    const dir = posix.dirname(path) === "." ? "" : posix.dirname(path);
    const file = indexOf(dir);
    const text = current(file);
    const at = text === null ? [] : links(text, file, path);
    if (text === null || at.length === 0) {
      absent.push(path);
      continue;
    }
    // Only a list item or a paragraph that is that one line is removed:
    // one that goes on to the next line would leave the rest of it behind,
    // and a heading the text of its section.
    const { body, line } = splitFront(text);
    const split = linkSpans(body, line).some(
      (l) =>
        resolvePath(l.target, file) === path &&
        (l.blockLine !== l.line ||
          l.blockEndLine !== l.line ||
          (l.blockType !== "listItem" && l.blockType !== "paragraph")),
    );
    if (split) {
      return {
        code: "unsafe-edit",
        path: file,
        error: `${file} links to ${path} in a heading, or in a list item or paragraph of more than one line; remove it by hand`,
      };
    }
    // Split on LF alone: a CRLF line keeps its CR.
    const drop = new Set(at);
    gone.set(file, (gone.get(file) ?? new Set()).add(path));
    put(
      file,
      text
        .split("\n")
        .filter((_, i) => !drop.has(i))
        .join("\n")
        // The last line gone, the CR before it ends the file.
        .replace(/\r$/, "\r\n"),
    );
  }
  for (const add of adds) {
    const dir = posix.dirname(add.path) === "." ? "" : posix.dirname(add.path);
    const file = indexOf(dir);
    let text = current(file);
    if (text === null && dir === "") {
      return {
        code: "no-parent-index",
        error: `${INDEX_FILE} is not there at the root of the bundle; create it first (adaptrace init makes it)`,
      };
    }
    if (text === null) {
      const title = headingFor(dir, heading);
      if (title === null) {
        return {
          code: "usage",
          error: `${file} is not there: give --heading <heading> for the new index.md of ${dir}/`,
        };
      }
      // --heading names one directory's index.md.
      if (heading !== undefined) {
        if (headed !== null && headed !== dir) {
          return {
            code: "usage",
            error: `--heading is for one new index.md, but ${headed}/ and ${dir}/ both need one: run index once for each`,
          };
        }
        headed = dir;
      }
      const parentDir = posix.dirname(dir) === "." ? "" : posix.dirname(dir);
      const parent = indexOf(parentDir);
      const parentText = current(parent);
      if (parentText === null) {
        return {
          code: "no-parent-index",
          error: `${parent} is not there, to link the new ${file} from; create it first`,
        };
      }
      text = `# ${title.replace(/[\r\n]+/g, " ")}\n`;
      // A link to the directory ("meetings/") links its index.md.
      const linked = [file, dir, `${dir}/`].some(
        (p) => links(parentText, parent, p).length > 0,
      );
      if (!linked) {
        added.set(parent, [...(added.get(parent) ?? []), file]);
        put(
          parent,
          append(
            parentText,
            tocLine(title, `${posix.basename(dir)}/${INDEX_FILE}`),
          ),
        );
      }
    }
    if (links(text, file, add.path).length > 0) {
      present.push(add.path);
      if (current(file) === null) put(file, text);
      continue;
    }
    added.set(file, [...(added.get(file) ?? []), add.path]);
    put(file, append(text, tocLine(add.title, posix.basename(add.path))));
  }
  const changed = [...files.values()].filter((f) => f.before !== f.text);
  // Read back as validate reads it, each file links to what it did, less
  // the removed paths, and to the added ones; and, leaving out the list
  // items of those, its blocks are as they were. Else a line went where it
  // is not read as a link (in a code block or an HTML block left open,
  // say), or the change touched other content (a list that became
  // paragraph text, a paragraph that became a heading): a person fixes the
  // file first.
  for (const f of changed) {
    const drop = gone.get(f.path) ?? new Set<string>();
    const add = added.get(f.path) ?? [];
    const want = [
      ...allTargets(f.before, f.path).filter((t) => !drop.has(t)),
      ...add,
    ].sort();
    const got = allTargets(f.text, f.path);
    const touched = (target: string) => {
      const p = resolvePath(target, f.path);
      return p !== null && (drop.has(p) || add.includes(p));
    };
    const same =
      f.before === null ||
      outline(splitFront(f.before).body, touched).join("\n") ===
        outline(splitFront(f.text).body, touched).join("\n");
    if (want.join("\n") !== got.join("\n") || !same) {
      return {
        code: "unsafe-edit",
        path: f.path,
        error: `${f.path} would not read back with the links as planned (a code block or an HTML block left open?); fix it first`,
      };
    }
  }
  return { files: changed, present, absent };
}
