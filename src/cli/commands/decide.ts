import { withRefused } from "../../checks/refusal";
import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import { resolvePath } from "../../core/links";
import { decideToJson, pushWriteTail, writeState } from "../../output";
import { planDecide } from "../../records/decide";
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

export async function runDecide({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("decide needs a document");
  const by = requiredBy(values.by, "decide needs --by: who records it");
  const state = values["decision-state"];
  if (state === undefined) {
    throw new UsageError(
      "decide needs --decision-state: what was decided, such as approved, rejected or deferred",
    );
  }
  // What was approved is what the preview showed (ADR-130).
  const expected = expectedSha256(values);
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const change = planDecide(
    bundle,
    path,
    readerFor(bundle.root),
    { by, at },
    {
      state,
      agreedBy: values["agreed-by"],
      agreedAt: values["agreed-at"],
      basis: values.basis,
      given: values.at !== undefined,
    },
  );
  if ("error" in change) throw failure(change);
  const proposed = proposeFiles(bundle, [change]);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  const write = values.write ?? false;
  // The document that shows the decision was read too.
  const basis = resolvePath(change.decision.basis ?? "", path);
  const shown = basis === null ? [] : [basis];
  const planRead = readSha256(bundle, [path], shown);
  const notExpected =
    write && !errors
      ? expectRefusal(planRead, expected, [path, ...shown])
      : null;
  const outcome =
    notExpected === null
      ? await writeChanges(bundle, [change], write, errors, "the change")
      : {
          written: [],
          writeError: notExpected.message,
          refused: notExpected.refusals,
        };
  const written = outcome.written.length > 0;
  const { writeError, refused } = outcome;
  const diff = proposed.proposals[0]?.diff ?? "";
  if (format === "json") {
    const result = {
      change,
      diff,
      newIssues: proposed.newIssues,
      errors,
      written,
      writeError,
      readSha256: planRead,
    };
    console.log(
      JSON.stringify(withRefused(decideToJson(result), refused), null, 2),
    );
  } else {
    const { decision } = change;
    const lines = [
      `${path}  ${decision.state}  (${writeState(written ? 1 : 0, 1, write, errors)})`,
      "",
    ];
    for (const key of ["agreed_by", "agreed_at", "basis"] as const) {
      if (decision[key] !== undefined) {
        lines.push(`  ${key.padEnd(9)}  ${decision[key]}`);
      }
    }
    for (const what of change.confirm) lines.push(`  confirm    ${what}`);
    lines.push("");
    if (!written) lines.push(...diff.split("\n").map((l) => `    ${l}`), "");
    pushWriteTail(lines, proposed.newIssues, writeError);
    console.log(lines.join("\n").trimEnd());
  }
  return errors || writeError !== null ? 1 : 0;
}

export const decideCommand: Command = {
  name: "decide",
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
  run: runDecide,
};
