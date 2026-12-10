import { findConcept } from "../../impact";
import { ackedDocuments } from "../../link";
import {
  pushWriteTail,
  type StampResult,
  stampToJson,
  writeState,
} from "../../output";
import { proposeFiles } from "../../propose";
import { planStamp } from "../../stamp";
import {
  atOption,
  type Command,
  type Context,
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
  if (values.ack !== undefined && !values.verified) {
    throw new UsageError("--ack is for stamp --verified");
  }
  const format = pickFormat(values.format, ["text", "json"]);
  const docs = dir === undefined ? [] : [dir, ...rest];
  if (docs.length === 0) throw new UsageError("stamp needs a document");
  // The person who changed or reviewed the content: not guessed.
  if (values.by === undefined || values.by.trim() === "") {
    throw new UsageError(
      "stamp needs --by: who changed or reviewed the content, such as human:sato",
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
    {
      verified: values.verified ?? false,
      given: values.at !== undefined,
      ack: (() => {
        const acked = ackedDocuments(bundle, values.ack ?? []);
        if ("error" in acked) throw new UsageError(acked.error);
        return acked;
      })(),
    },
  );
  if ("error" in plan) throw new UsageError(plan.error);
  const set = proposeFiles(bundle, plan.changes);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const { written, writeError } = await writeChanges(
    bundle.root,
    plan.changes,
    values.write ?? false,
    errors,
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
      ? JSON.stringify(stampToJson(result), null, 2)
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
  const state = writeState(result.written.length, all, write, errors);
  const lines: string[] =
    all === 0
      ? ["Nothing to record.", ""]
      : [
          `${all === 1 ? "1 document" : `${all} documents`} recorded with the hash of the content  (${state})`,
          "",
        ];
  plan.changes.forEach((c, n) => {
    const done = result.written.includes(c.path) ? "  (written)" : "";
    lines.push(`${c.path}  ${c.record}${done}`);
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
  options: ["format", "at", "write", "by", "verified", "ack"],
  run: runStamp,
};
