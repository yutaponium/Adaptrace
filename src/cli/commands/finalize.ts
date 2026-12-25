import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import { resolvePath } from "../../core/links";
import { resourceRecord } from "../../core/resource";
import {
  effectLines,
  type FinalizeResult,
  finalizeToJson,
  settledTail,
  writeState,
} from "../../output";
import { type FinalizeChange, planFinalize } from "../../records/finalize";
import {
  atOption,
  type Command,
  type Context,
  expectedSha256,
  failure,
  openBundle,
  pickFormat,
  printSettled,
  readerFor,
  requiredBy,
  settle,
  UsageError,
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
  const write = values.write ?? false;
  const basis = resolvePath(change.finalized.basis ?? "", path);
  const { file } = resourceRecord(bundle, concept);
  const settled = await settle(bundle, change, {
    write,
    expected,
    shown: basis === null ? [] : [basis],
    files: file === null ? [] : [file],
  });
  const result = { change, ...settled.result };
  return printSettled(
    settled,
    format === "json" ? finalizeToJson(result) : formatFinalize(result, write),
  );
}

function formatFinalize(result: FinalizeResult, write: boolean): string {
  const { change, written, errors } = result;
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
  return [...lines, ...settledTail(result, "finalized")].join("\n").trimEnd();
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
