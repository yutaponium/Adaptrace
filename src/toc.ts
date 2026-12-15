// The lines of the index.md tables of contents (ADR-120): a link to a
// document added to the index.md of its directory, or the links to a
// path removed. A directory without index.md gets one, linked from the
// index.md of its parent. Pure: the CLI reads and writes the files.
import { posix } from "node:path";
import { FOLDERS } from "./init";
import { resolvePath } from "./links";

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

export type TocError = { error: string; code: "usage" | "no-parent-index" };

export function indexOf(dir: string): string {
  return dir === "" ? INDEX_FILE : `${dir}/${INDEX_FILE}`;
}

// The heading of a new directory index.md: given, or that of a directory
// init makes at the root.
function headingFor(dir: string, given: string | undefined): string | null {
  if (given !== undefined) return given;
  const folder = FOLDERS.find((f) => f.dir === dir);
  return folder === undefined ? null : folder.title;
}

// The link text, with what would end it escaped, and the target, with
// what would end it encoded.
export function tocLine(title: string, target: string): string {
  const text = title.replace(/([\\[\]])/g, "\\$1").replace(/[\r\n]+/g, " ");
  const href = target
    .replace(/%/g, "%25")
    .replace(/ /g, "%20")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E");
  return `* [${text}](${href})`;
}

const LINK = /\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)/g;

// The fenced code blocks of a file, as the indexes of their lines: a
// fence closes on a run of its character at least as long. A fence that
// never closes (an indented code example with ```, say) is not counted,
// so it does not hide the rest of the file.
function fencedLines(lines: readonly string[]): Set<number> {
  const inside = new Set<number>();
  let open: { at: number; mark: string } | null = null;
  lines.forEach((line, i) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark === undefined) return;
    if (open === null) {
      open = { at: i, mark };
    } else if (mark[0] === open.mark[0] && mark.length >= open.mark.length) {
      for (let k = open.at; k <= i; k++) inside.add(k);
      open = null;
    }
  });
  return inside;
}

// The bundle paths each line outside fenced code blocks links to.
function lineTargets(text: string, file: string): Map<number, Set<string>> {
  const targets = new Map<number, Set<string>>();
  const lines = text.split("\n");
  const fenced = fencedLines(lines);
  lines.forEach((line, i) => {
    if (fenced.has(i)) return;
    for (const m of line.matchAll(LINK)) {
      const resolved = resolvePath(m[1] ?? m[2] ?? "", file);
      if (resolved === null) continue;
      const set = targets.get(i) ?? new Set<string>();
      set.add(resolved);
      targets.set(i, set);
    }
  });
  return targets;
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
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const body = text.replace(/(\r?\n)*$/, "");
  if (body === "") return `${line}${eol}`;
  const last = body.split(/\r?\n/).at(-1) ?? "";
  const sep = /^\s*[*+-]\s/.test(last) ? eol : `${eol}${eol}`;
  return `${body}${sep}${line}${eol}`;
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
  const put = (path: string, text: string) => {
    const known = files.get(path);
    if (known !== undefined) known.text = text;
    else files.set(path, { path, before: read(path), text });
  };
  const present: string[] = [];
  const absent: string[] = [];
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
    // Split on LF alone: a CRLF line keeps its CR.
    const drop = new Set(at);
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
      if (links(parentText, parent, file).length === 0) {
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
    put(file, append(text, tocLine(add.title, posix.basename(add.path))));
  }
  return {
    files: [...files.values()].filter((f) => f.before !== f.text),
    present,
    absent,
  };
}
