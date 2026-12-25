import { withRefused } from "../../checks/refusal";
import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import { resolvePath } from "../../core/links";
import { resourceRecord } from "../../core/resource";
import {
  copiesLeft,
  effectLines,
  finalizeToJson,
  pushWriteTail,
  writeState,
} from "../../output";
import { type FinalizeChange, planFinalize } from "../../records/finalize";
import { proposeFiles } from "../../records/propose";
import {
  atOption,
  type Command,
  type Context,
  expectedSha256,
  expectRefusal,
  failure,
  openBundle,
  pickFormat,
  readerFor,
  readSha256,
  requiredBy,
  UsageError,
  writeChanges,
} from "../shared";

export async function runFinalize({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("finalize needs a document");
  const by = requiredBy(values.by, "finalize needs --by: who records it");
  // What was approved is what the preview showed (ADR-130).
  const expected = expectedSha256(values);
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const path = findConcept(bundle, dir);
  const concept = path === null ? undefined : bundle.concepts.get(path);
  if (path === null || concept === undefined) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const change = planFinalize(
    bundle,
    path,
    readerFor(bundle.root),
    { by, at },
    {
      state: values["decision-state"],
      agreedBy: values["agreed-by"],
      agreedAt: values["agreed-at"],
      basis: values.basis,
      given: values.at !== undefined,
    },
  );
  if ("error" in change) throw failure(change);
  // The document itself first: what it does is in effect with that write, and
  // the copies decide nothing (ADR-134).
  const files = [change, ...change.copies];
  const proposed = proposeFiles(bundle, files);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  const write = values.write ?? false;
  const basis = resolvePath(change.finalized.basis ?? "", path);
  const shown = [
    ...(basis === null ? [] : [basis]),
    ...change.copies.map((c) => c.path),
  ];
  const { file } = resourceRecord(bundle, concept);
  const planRead = readSha256(
    bundle,
    [path],
    shown,
    file === null ? [] : [file],
  );
  const notExpected =
    write && !errors
      ? expectRefusal(planRead, expected, [path, ...shown])
      : null;
  const outcome =
    notExpected === null
      ? await writeChanges(bundle, files, write, errors, "the change")
      : {
          written: [],
          writeError: notExpected.message,
          refused: notExpected.refusals,
        };
  const { written, writeError, refused } = outcome;
  const result = {
    change,
    diffs: proposed.proposals.map((p) => p.diff),
    newIssues: proposed.newIssues,
    errors,
    written,
    writeError,
    readSha256: planRead,
  };
  console.log(
    format === "json"
      ? JSON.stringify(withRefused(finalizeToJson(result), refused), null, 2)
      : formatFinalize(result, write),
  );
  return errors || writeError !== null ? 1 : 0;
}

function formatFinalize(
  result: Parameters<typeof finalizeToJson>[0],
  write: boolean,
): string {
  const { change, diffs, written, writeError, errors, newIssues } = result;
  const { finalized, path } = change;
  const done = written.includes(path);
  const state =
    change.decisionState === null ? "" : `  ${change.decisionState}`;
  const lines = [
    `${path}  finalized${state}  (${writeState(done ? 1 : 0, 1, write, errors)})`,
    "",
  ];
  for (const key of ["agreed_by", "agreed_at", "basis"] as const) {
    if (finalized[key] !== undefined) {
      lines.push(`  ${key.padEnd(12)} ${finalized[key]}`);
    }
  }
  lines.push(...effectLines(change.effects), ...notesOf(change), "");
  if (!done) {
    for (const diff of diffs) {
      lines.push(...diff.split("\n").map((l) => `    ${l}`), "");
    }
  }
  const left = copiesLeft(change, written);
  pushWriteTail(lines, newIssues, left.length > 0 ? null : writeError);
  if (left.length > 0) {
    // Not to be run again: it is finalized.
    lines.push(
      `${path} is finalized, and what it does is in effect. Only the copies in ${left.join(", ")} were not written (${writeError}): the next command that writes each puts them right`,
    );
  }
  return lines.join("\n").trimEnd();
}

function notesOf(change: FinalizeChange): string[] {
  return [
    ...change.leftOut.map(
      (l) =>
        `  left out     ${l.path} ${l.key} ${l.dependency}: this document has no such dependency`,
    ),
    ...change.proposals.map(
      (p) => `  also a draft ${p.path} ${p.key} ${p.target}`,
    ),
    ...change.confirm.map((what) => `  confirm      ${what}`),
  ];
}

export const finalizeCommand: Command = {
  name: "finalize",
  takesDocument: true,
  extraPositionals: 0,
  options: [
    "format",
    "at",
    "write",
    "by",
    "decision-state",
    "agreed-by",
    "agreed-at",
    "basis",
    "expect-sha256",
  ],
  run: runFinalize,
};
