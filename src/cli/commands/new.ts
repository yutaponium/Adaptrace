import { readFile, rmdir, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import pkg from "../../../package.json";
import {
  type Failure,
  type Refusal,
  refusal,
  withRefused,
} from "../../checks/refusal";
import type { Issue } from "../../checks/validate";
import { changedMessage, createNew } from "../../checks/write-check";
import { bundleTimeZone } from "../../core/config";
import { timeOf } from "../../core/stamps";
import { newFinalized } from "../../records/finalize";
import type { NewDocument, Proposal } from "../../records/propose";
import { conceptPath, newDocument } from "../../records/propose";
import {
  atOption,
  type Command,
  type Context,
  checkBundlePath,
  failure,
  isDirectory,
  openBundle,
  parseSet,
  pickFormat,
  requiredBy,
  UsageError,
} from "../shared";

// What finalize records, and new only with --finalize.
const FINALIZE_OPTIONS = [
  "decision-state",
  "agreed-by",
  "agreed-at",
  "basis",
] as const;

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
  for (const name of FINALIZE_OPTIONS) {
    if (values.finalize !== true && values[name] !== undefined) {
      throw new UsageError(`new takes --${name} only with --finalize`);
    }
  }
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
  const opened = await openBundle(bundleDir);
  // --body-file may be <document>.body beside the new document (ADR-110):
  // a body written there, in the bundle, which new removes once the
  // document is written. So a skill needs no other place for the body.
  // Not a .md file, so validate does not read it meanwhile.
  const file = conceptPath(dir);
  const aside =
    typeof file === "string" &&
    bodyFile !== undefined &&
    bodyFile !== "-" &&
    resolve(bodyFile) === resolve(opened.root, `${file}.body`);
  await checkBundlePath(opened.root, dir);
  if (aside && body?.startsWith("---")) {
    throw new UsageError(
      `'${file}.body' starts with '---': it takes the body alone, and new writes the frontmatter`,
    );
  }
  const bundle = opened;
  const timeZone = bundleTimeZone(bundle.root);
  const at = atOption(values.at, timeZone);
  const createdBy = values["created-by"];
  if (createdBy !== undefined && createdBy.trim() === "") {
    throw new UsageError("--created-by must not be empty");
  }
  const createdAt =
    values["created-at"] === undefined
      ? undefined
      : atOption(values["created-at"], timeZone, "--created-at");
  if (createdAt !== undefined && timeOf(createdAt) > timeOf(at)) {
    throw new UsageError(
      `--created-at ${createdAt} is later than ${values.at === undefined ? "now" : `--at ${at}`}`,
    );
  }
  const finalize = values.finalize === true;
  const by = finalize
    ? requiredBy(values.by, "new --finalize needs --by: who records it")
    : (values.by ?? `adaptrace/${pkg.version}`);
  const input = {
    path: dir,
    type,
    title,
    frontmatter,
    body,
    by,
    // created, modified and generated at --at (ADR-110), or now.
    at,
    ...(createdBy === undefined && createdAt === undefined
      ? {}
      : { created: { by: createdBy ?? by, at: createdAt ?? at } }),
    preview: values.write !== true,
    files: values.files === true,
  };
  const drafted: NewDocument | Failure = finalize
    ? newFinalized(bundle, input, {
        state: values["decision-state"],
        agreedBy: values["agreed-by"],
        agreedAt: values["agreed-at"],
        basis: values.basis,
        given: values.at !== undefined,
      })
    : newDocument(bundle, input);
  if ("error" in drafted) throw failure(drafted);
  const { proposal } = drafted;
  // Errors anywhere the new document causes them: a cycle it closes is
  // reported on another document.
  const errors = proposal.newIssues.some((i) => i.severity === "error");
  let writeError: string | null = null;
  // What refused the write, with code and action (ADR-107).
  const refused: Refusal[] = [];
  const refuse = (code: "change-has-errors" | "path-taken", message: string) =>
    refused.push(refusal(code, proposal.path, message));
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
      // The body beside must still hold what was read (ADR-105): a change
      // made since would be left out of the document, then removed.
      const bodyNow = async () =>
        await readFile(`${full}.body`, "utf8").catch(() => null);
      if (aside && (await bodyNow()) !== raw) {
        writeError = changedMessage([`${proposal.path}.body`]);
        // The file that changed, as changedRefusal names it.
        refused.push(
          refusal("changed-after-read", `${proposal.path}.body`, writeError),
        );
      } else if ((await createNew(full, proposal.content)) === "created") {
        proposal.written = true;
        // The body is in the document now: its file beside goes, unless it
        // changed meanwhile. One kept is told; the document stays written.
        if (aside) {
          const kept =
            (await bodyNow()) !== raw
              ? "it changed after it was read"
              : await unlink(`${full}.body`).then(
                  () => null,
                  (e: Error) => e.message,
                );
          if (kept !== null) {
            console.error(
              `adaptrace: ${proposal.path}.body was not removed: ${kept}`,
            );
          }
        }
      } else {
        // Made after the bundle was read: refused as one there before.
        writeError = `'${proposal.path}' already exists`;
        refuse("path-taken", writeError);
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
    ...(drafted.confirm === undefined ? {} : { confirm: drafted.confirm }),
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
  // With --finalize alone.
  confirm?: string[];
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
  if (result.confirm !== undefined && result.confirm.length > 0) {
    lines.push("", "Confirm", ...result.confirm.map((what) => `  ${what}`));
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
  options: [
    "format",
    "at",
    "created-at",
    "created-by",
    "write",
    "by",
    "title",
    "type",
    "set",
    "body-file",
    "files",
    "finalize",
    "decision-state",
    "agreed-by",
    "agreed-at",
    "basis",
  ],
  run: runNew,
};
