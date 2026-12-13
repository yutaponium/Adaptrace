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
  atOption,
  type Command,
  type Context,
  failure,
  openBundle,
  pickFormat,
  readerFor,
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
  if (values.by === undefined || values.by.trim() === "") {
    throw new UsageError(
      "stamp needs --by: who changed the content, such as human:sato",
    );
  }
  const at = atOption(values.at);
  const bundle = await openBundle(bundleDir);
  const read = readerFor(bundle.root);
  const by = values.by;
  const paths = () =>
    docs.map((arg) => {
      const path = findConcept(bundle, arg);
      if (path === null) {
        throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
      }
      return path;
    });
  const plan = planStamp(
    bundle,
    paths(),
    read,
    { by, at },
    // A review is recorded with review (ADR-089): stamp records a change
    // of the content, with generated.
    // A first record of the content as it is gives the dependents its
    // version (ADR-103).
    { verified: false, given: values.at !== undefined, firstVersion: true },
  );
  if ("error" in plan) throw failure(plan);
  const set = proposeFiles(bundle, plan.changes);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const { written, writeError, refused } = await writeChanges(
    bundle,
    plan.changes,
    values.write ?? false,
    errors,
    undefined,
    "record-has-errors",
  );
  const result = {
    plan,
    diffs: set.proposals.map((p) => p.diff),
    newIssues: set.newIssues,
    errors,
    written,
    writeError,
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
  options: ["format", "at", "write", "by"],
  run: runStamp,
};
