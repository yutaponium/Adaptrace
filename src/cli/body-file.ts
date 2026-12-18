import { readFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type Refusal, refusal } from "../checks/refusal";
import { changedMessage } from "../checks/write-check";
import type { Bundle } from "../core/bundle";
import { withFiles } from "../core/bundle";
import { DELIMITER } from "../core/frontmatter";
import { documentHash } from "../core/hash";
import { UsageError } from "./shared";

// The new body of an existing document, for review and stamp (ADR-111):
// the command plans its record over the document with this body, and
// writes the body and the record at once. So what the preview shows is
// what is written, and no body is written by hand before the approval.
export interface BodyFile {
  // The document and the file the body was read from, as given.
  path: string;
  given: string;
  // The file as read, to check it did not change before the write.
  raw: string;
  // <document>.body beside the document, in the bundle (ADR-110): removed
  // once the document is written.
  aside: boolean;
  // The document as it is on disk, and with the new body.
  before: string;
  text: string;
}

export async function readBodyFile(
  bundle: Bundle,
  path: string,
  given: string,
): Promise<BodyFile> {
  const raw =
    given === "-"
      ? await Bun.stdin.text()
      : await readFile(given, "utf8").catch(() => {
          throw new UsageError(`cannot read --body-file '${given}'`);
        });
  // The frontmatter is written with LF and no BOM; so is the body.
  const body = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // An empty body would erase the text and, by review, be recorded as a
  // change that keeps the meaning; MCP refuses it too.
  if (body.trim() === "") {
    throw new UsageError(
      `--body-file '${given}' is empty: it takes the whole new body; leave it out to record without changing the body`,
    );
  }
  if (body.startsWith("---")) {
    throw new UsageError(
      `--body-file '${given}' starts with '---': it takes the body alone, and the frontmatter stays as it is`,
    );
  }
  const before = bundle.texts.get(path);
  if (before === undefined) {
    throw new UsageError(`cannot read ${path}`);
  }
  // The frontmatter lines as they are, up to the closing '---'. The
  // document is a concept, so its frontmatter is closed.
  const bom = before.startsWith("\uFEFF") ? "\uFEFF" : "";
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  const lines = before.slice(bom.length).split(/\r?\n/);
  const end = lines.findIndex((line, i) => i > 0 && DELIMITER.test(line));
  if (end === -1) throw new UsageError(`${path} has no closed frontmatter`);
  return {
    path,
    given,
    raw,
    aside:
      given !== "-" && resolve(given) === resolve(bundle.root, `${path}.body`),
    before,
    // As new writes it: a blank line after the frontmatter, one newline at
    // the end. The document keeps its BOM and line ends, as every edit of
    // the frontmatter does (editFrontmatter).
    text:
      bom +
      `${lines.slice(0, end + 1).join("\n")}\n${
        body.startsWith("\n") ? body : `\n${body}`
      }`
        .replace(/\n*$/, "\n")
        .replace(/\n/g, eol),
  };
}

// Whether the new body is the body the document has, as the content hash
// takes it: line ends, blank lines around it and a BOM do not count.
export function sameBody(file: BodyFile): boolean {
  const now = documentHash(file.before, file.path);
  const next = documentHash(file.text, file.path);
  return now !== null && next !== null && now.body === next.body;
}

// The bundle and the reader with the document's new body, for planning.
// The texts the bundle was read with stay, so the write still checks the
// document on disk against what was read (ADR-105).
export function withBody(
  bundle: Bundle,
  read: (path: string) => string,
  file: BodyFile,
): { bundle: Bundle; read: (path: string) => string } {
  return {
    bundle: withFiles(bundle, [{ path: file.path, text: file.text }]),
    read: (p) => (p === file.path ? file.text : read(p)),
  };
}

// The change of the document shown against the document on disk, so the
// diff has the new body too.
export function againstDisk<T extends { path: string; before: string }>(
  changes: T[],
  file: BodyFile | null,
): T[] {
  if (file === null) return changes;
  return changes.map((c) =>
    c.path === file.path ? { ...c, before: file.before } : c,
  );
}

// The body file beside the document must still hold what was read
// (ADR-105): a change made since would be left out of the document, then
// removed. Only that one, as new checks it: another file is not removed,
// and one read from a pipe (/dev/stdin, <(...)) cannot be read again.
export async function bodyFileRefusal(
  file: BodyFile | null,
): Promise<{ message: string; refused: Refusal[] } | null> {
  if (file === null || !file.aside) return null;
  const now = await readFile(file.given, "utf8").catch(() => null);
  if (now === file.raw) return null;
  const shown = `${file.path}.body`;
  const message = changedMessage([shown]);
  return { message, refused: [refusal("changed-after-read", shown, message)] };
}

// Once the document is written, the body file beside it goes, unless it
// changed meanwhile. One kept is told; the document stays written.
export async function removeBodyFile(
  root: string,
  file: BodyFile | null,
): Promise<void> {
  if (file === null || !file.aside) return;
  const full = join(root, `${file.path}.body`);
  const now = await readFile(full, "utf8").catch(() => null);
  const kept =
    now !== file.raw
      ? "it changed after it was read"
      : await unlink(full).then(
          () => null,
          (e: Error) => e.message,
        );
  if (kept !== null) {
    console.error(`adaptrace: ${file.path}.body was not removed: ${kept}`);
  }
}
