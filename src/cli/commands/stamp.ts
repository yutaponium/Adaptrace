import { bundleTimeZone } from "../../config";
import { findConcept } from "../../impact";
import {
  pushWriteTail,
  type StampResult,
  stampToJson,
  writeState,
} from "../../output";
import { proposeFiles } from "../../propose";
import { withRefused } from "../../refusal";
import { planStamp } from "../../stamp";
import {
  againstDisk,
  bodyFileRefusal,
  readBodyFile,
  removeBodyFile,
  sameBody,
  withBody,
} from "../body-file";
import {
  atOption,
  type Command,
  type Context,
  expectedSha256,
  expectRefusal,
  failure,
  fileSha256,
  openBundle,
  pickFormat,
  readerFor,
  requiredBy,
  UsageError,
  writeChanges,
} from "../shared";

export async function runStamp({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const docs = dir === undefined ? [] : [dir, ...rest];
  if (docs.length === 0) throw new UsageError("stamp needs a document");
  // The person who changed the content: not guessed.
  const by = requiredBy(values.by, "stamp needs --by: who changed the content");
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const read = readerFor(bundle.root);
  const paths = () =>
    docs.map((arg) => {
      const path = findConcept(bundle, arg);
      if (path === null) {
        throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
      }
      return path;
    });
  const targets = paths();
  // The new body with --body-file (ADR-111), of one document.
  const given = values["body-file"];
  if (given !== undefined && targets.length !== 1) {
    throw new UsageError("--body-file takes one document");
  }
  // A preview's write gives back what the preview read (ADR-130): of one
  // document, as the preview of several tells one hash each.
  const expected = expectedSha256(values["expect-sha256"]);
  if (expected !== undefined && targets.length !== 1) {
    throw new UsageError("--expect-sha256 takes one document");
  }
  const [target] = targets;
  // As read, before anything is planned or written (ADR-130).
  const sha256 = new Map(targets.map((t) => [t, fileSha256(bundle, t)]));
  const file =
    given === undefined || target === undefined
      ? null
      : await readBodyFile(bundle, target, given);
  const planned =
    file === null ? { bundle, read } : withBody(bundle, read, file);
  const plan = planStamp(
    planned.bundle,
    targets,
    planned.read,
    { by, at },
    // A review is recorded with review (ADR-089): stamp records a change
    // of the content, with generated.
    // A first record of the content as it is gives the dependents its
    // version (ADR-103).
    // Not with a new body from --body-file: the dependents have not seen
    // it, so it is no first version as the author wrote it. The body is
    // compared as the content hash takes it (ADR-111).
    {
      verified: false,
      given: values.at !== undefined,
      firstVersion: file === null || sameBody(file),
    },
  );
  if ("error" in plan) throw failure(plan);
  const set = proposeFiles(bundle, againstDisk(plan.changes, file));
  const errors = set.newIssues.some((i) => i.severity === "error");
  const notExpected =
    values.write && !errors && target !== undefined
      ? expectRefusal(bundle, target, expected)
      : null;
  const bodyChanged =
    notExpected !== null
      ? { message: notExpected.message, refused: notExpected.refusals }
      : values.write && !errors
        ? await bodyFileRefusal(file)
        : null;
  const { written, writeError, refused } =
    bodyChanged === null
      ? await writeChanges(
          bundle,
          plan.changes,
          values.write ?? false,
          errors,
          undefined,
          "record-has-errors",
        )
      : {
          written: [],
          writeError: bodyChanged.message,
          refused: bodyChanged.refused,
        };
  if (file !== null && written.includes(file.path)) {
    await removeBodyFile(bundle.root, file);
  }
  const result = {
    plan,
    diffs: set.proposals.map((p) => p.diff),
    newIssues: set.newIssues,
    errors,
    written,
    writeError,
    fileSha256: sha256,
  };
  console.log(
    format === "json"
      ? JSON.stringify(withRefused(stampToJson(result), refused), null, 2)
      : formatStamp(result, values.write ?? false, errors),
  );
  return errors || writeError !== null ? 1 : 0;
}

export function formatStamp(
  result: StampResult,
  write: boolean,
  errors: boolean,
): string {
  const { plan } = result;
  const all = plan.changes.length;
  // The dependents that take a first version are not records (ADR-102).
  const recorded = plan.changes.filter(
    (c) => c.record !== "dependency_versions",
  ).length;
  const state = writeState(result.written.length, all, write, errors);
  const lines: string[] =
    all === 0
      ? ["Nothing to record.", ""]
      : [
          `${recorded === 1 ? "1 document" : `${recorded} documents`} recorded with the hash of the content${all > recorded ? `; ${all - recorded === 1 ? "1 dependent takes" : `${all - recorded} dependents take`} its first version` : ""}  (${state})`,
          "",
        ];
  plan.changes.forEach((c, n) => {
    const done = result.written.includes(c.path) ? "  (written)" : "";
    lines.push(
      c.record === "dependency_versions"
        ? `${c.path}  dependency_versions: takes the first version of ${c.of ?? "a document it depends on"}${done}`
        : `${c.path}  ${c.record}${done}`,
    );
    if (!result.written.includes(c.path)) {
      lines.push(...(result.diffs[n] ?? "").split("\n").map((l) => `    ${l}`));
    }
    lines.push("");
  });
  if (plan.skipped.length > 0) {
    lines.push(
      "Left as they are",
      ...plan.skipped.map((s) => `  ${s.path}  ${s.reason}`),
      "",
    );
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const stampCommand: Command = {
  name: "stamp",
  takesDocument: true,
  extraPositionals: "any",
  options: ["format", "at", "write", "by", "body-file", "expect-sha256"],
  run: runStamp,
};
