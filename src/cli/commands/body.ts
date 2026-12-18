import { writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { why } from "../../checks/refusal";
import { DELIMITER } from "../../core/frontmatter";
import { findConcept, findPath } from "../../core/impact";
import {
  type Command,
  type Context,
  failure,
  openBundle,
  pickFormat,
  UsageError,
} from "../shared";

// The body of a document as it is, for --body-file (ADR-119): the text
// after the closing '---', with LF, the blank line after the frontmatter
// left out. Given back unchanged with --body-file, it makes the same
// document as readBodyFile builds it.
export function documentBody(text: string): string | null {
  const lines = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  if (!DELIMITER.test(lines[0] ?? "")) return null;
  const end = lines.findIndex((line, i) => i > 0 && DELIMITER.test(line));
  if (end === -1) return null;
  return lines
    .slice(end + 1)
    .join("\n")
    .replace(/^\n/, "");
}

export async function runBody({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("body needs a document");
  const bundle = await openBundle(bundleDir);
  const path = findConcept(bundle, dir);
  // A file the bundle could not read as a document: the person fixes it.
  const invalid = new Map(bundle.invalid.map((e) => [e.path, e]));
  const badPath =
    path === null
      ? findPath(
          bundle,
          dir,
          (p) =>
            [p, `${p}.md`].find((candidate) => invalid.has(candidate)) ?? null,
        )
      : null;
  const bad = badPath === null ? undefined : invalid.get(badPath);
  if (bad !== undefined) {
    throw failure({
      ...why("unreadable-frontmatter", bad.path),
      error: `${bad.path} cannot be read: ${bad.message}; fix its frontmatter first`,
    });
  }
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const text = bundle.texts.get(path);
  const body = text === undefined ? null : documentBody(text);
  if (body === null) {
    // As set and stamp refuse it: the person fixes the frontmatter.
    throw failure({
      ...why("unreadable-frontmatter", path),
      error: `${path} cannot be read; fix its frontmatter first`,
    });
  }
  // Beside the document, as --body-file removes it once written (ADR-110).
  const file = join(bundle.root, `${path}.body`);
  const shown = relative(process.cwd(), file) || file;
  let written = false;
  if (values.write === true && body.startsWith("---")) {
    // --body-file reads a body starting with '---' as frontmatter and
    // refuses it: a .body it would refuse is not written.
    throw failure({
      ...why("unsafe-edit", path),
      error: `${path}: the body starts with '---', which --body-file refuses; change the body by hand`,
    });
  }
  if (values.write === true) {
    // Never over a .body already there: it may hold a body not yet given.
    await writeFile(file, body, { flag: "wx" }).catch((error: unknown) => {
      if ((error as { code?: string }).code === "EEXIST") {
        // It may hold a body not given yet: the person decides.
        throw failure({
          ...why("body-exists", path),
          error: `'${shown}' already exists: show it to the person, then give it with --body-file, or remove it and run body again`,
        });
      }
      throw new UsageError(`cannot write '${shown}'`);
    });
    written = true;
  }
  if (format === "json") {
    console.log(JSON.stringify({ path, file: shown, body, written }, null, 2));
  } else if (written) {
    console.log(`${shown}  (written)`);
  } else {
    process.stdout.write(body);
  }
  return 0;
}

export const bodyCommand: Command = {
  name: "body",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "write"],
  run: runBody,
};
