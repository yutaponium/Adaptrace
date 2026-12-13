import { readFile, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import pkg from "../../../package.json";
import type { Proposal } from "../../propose";
import { newDocument } from "../../propose";
import { type Refusal, withRefused } from "../../refusal";
import { isoSeconds } from "../../stamps";
import type { Issue } from "../../validate";
import { createNew } from "../../write-check";
import {
  type Command,
  type Context,
  checkBundlePath,
  failure,
  isDirectory,
  openBundle,
  parseSet,
  pickFormat,
  UsageError,
} from "../shared";

export async function runNew({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("new needs a path");
  const type = values.type;
  if (type === undefined) throw new UsageError("new needs --type");
  const title = values.title;
  if (title === undefined) throw new UsageError("new needs --title");
  const frontmatter = parseSet(values.set ?? []);
  const bodyFile = values["body-file"];
  const raw =
    bodyFile === undefined
      ? undefined
      : bodyFile === "-"
        ? await Bun.stdin.text()
        : await readFile(bodyFile, "utf8").catch(() => {
            throw new UsageError(`cannot read --body-file '${bodyFile}'`);
          });
  // The frontmatter is written with LF and no BOM; so is the body.
  const body = raw?.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const bundle = await openBundle(bundleDir);
  await checkBundlePath(bundle.root, dir);
  const drafted = newDocument(bundle, {
    path: dir,
    type,
    title,
    frontmatter,
    body,
    by: values.by ?? `adaptrace/${pkg.version}`,
    at: isoSeconds(new Date()),
    preview: values.write !== true,
  });
  if ("error" in drafted) throw failure(drafted);
  const { proposal } = drafted;
  // Errors anywhere the new document causes them: a cycle it closes is
  // reported on another document.
  const errors = proposal.newIssues.some((i) => i.severity === "error");
  let writeError: string | null = null;
  // What refused the write, with code and action (ADR-107).
  const refused: Refusal[] = [];
  const refuse = (code: string, message: string) =>
    refused.push({
      path: proposal.path,
      code,
      action: "fix-command",
      message,
      command: null,
    });
  if (values.write && errors) {
    writeError = "the document would have errors";
    refuse("change-has-errors", writeError);
  } else if (values.write) {
    const full = join(bundle.root, proposal.path);
    // The directories this write would make, deepest first.
    const missing: string[] = [];
    for (let d = dirname(full); !(await isDirectory(d)); d = dirname(d)) {
      missing.push(d);
    }
    try {
      if ((await createNew(full, proposal.content)) === "created") {
        proposal.written = true;
      } else {
        // Made after the bundle was read: refused as one there before.
        writeError = `'${proposal.path}' already exists`;
        refuse("draft-exists", writeError);
      }
    } catch (e) {
      writeError = (e as Error).message;
    }
    // Leave no empty directory behind; rmdir keeps one that is not.
    if (!proposal.written) {
      for (const d of missing) await rmdir(d).catch(() => {});
    }
  }
  const result = {
    ...proposal,
    missingRecommended: drafted.missingRecommended,
    writeError,
  };
  console.log(
    format === "json"
      ? JSON.stringify(withRefused(result, refused), null, 2)
      : formatNew(result, values.write ?? false, errors),
  );
  return errors || writeError !== null ? 1 : 0;
}

export interface NewResult extends Proposal {
  missingRecommended: Issue[];
  writeError: string | null;
}

// The new document as it would be written, then what to fix in it: its
// validate issues, the recommended keys it lacks, and issues it would
// cause in other documents.
export function formatNew(
  result: NewResult,
  write: boolean,
  errors: boolean,
): string {
  const state = result.written
    ? "written"
    : write
      ? "not written"
      : errors
        ? "not written; fix the errors first"
        : "not written; --write creates it";
  const lines = [`${result.path}  (${state})`, "", result.content.trimEnd()];
  const issue = (i: Issue) => {
    const at = i.line === undefined ? "" : `line ${i.line}: `;
    return `  ${i.severity.padEnd(7)} ${at}${i.message}  [${i.code}]`;
  };
  if (result.issues.length > 0) {
    lines.push("", "Issues", ...result.issues.map(issue));
  }
  if (result.missingRecommended.length > 0) {
    lines.push(
      "",
      "Recommended keys missing",
      ...result.missingRecommended.map(issue),
    );
  }
  const elsewhere = result.newIssues.filter((i) => i.file !== result.path);
  if (elsewhere.length > 0) {
    lines.push(
      "",
      "New issues in other documents",
      ...elsewhere.map(
        (i) => `  ${i.severity.padEnd(7)} ${i.file}  ${i.message}  [${i.code}]`,
      ),
    );
  }
  if (result.writeError !== null) {
    lines.push("", `Not written: ${result.writeError}`);
  }
  return lines.join("\n");
}

export const newCommand: Command = {
  name: "new",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "write", "by", "title", "type", "set", "body-file"],
  run: runNew,
};
