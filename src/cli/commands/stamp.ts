import pkg from "../../../package.json";
import { findConcept } from "../../impact";
import { ackedDocuments } from "../../link";
import { pushWriteTail, writeState } from "../../output";
import { proposeFiles } from "../../propose";
import type { StampPlan } from "../../stamp";
import { planBackfill, planStamp } from "../../stamp";
import type { Issue } from "../../validate";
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
  const backfill = values.backfill ?? false;
  const docs = dir === undefined ? [] : [dir, ...rest];
  // With --backfill, the one positional is the bundle, as validate's.
  if (
    backfill &&
    (docs.length > 1 || (docs.length === 1 && values.bundle !== undefined))
  ) {
    throw new UsageError(
      "stamp --backfill takes the bundle as [bundle] or --bundle, and no document",
    );
  }
  const stampRoot = backfill && docs.length === 1 ? dir : bundleDir;
  if (backfill && values.verified) {
    throw new UsageError("give --backfill or --verified, not both");
  }
  if (!backfill && docs.length === 0) {
    throw new UsageError("stamp needs a document, or --backfill");
  }
  // The person who changed or reviewed the content: not guessed.
  if (!backfill && (values.by === undefined || values.by.trim() === "")) {
    throw new UsageError(
      "stamp needs --by: who changed or reviewed the content, such as human:sato",
    );
  }
  const at = atOption(values.at);
  const bundle = await openBundle(stampRoot);
  const read = readerFor(bundle.root);
  if (values.by !== undefined && values.by.trim() === "") {
    throw new UsageError("--by must not be empty");
  }
  const by = values.by ?? `adaptrace/${pkg.version}`;
  const plan = backfill
    ? planBackfill(bundle, read, { by, at })
    : planStamp(
        bundle,
        docs.map((arg) => {
          const path = findConcept(bundle, arg);
          if (path === null) {
            throw new UsageError(
              `'${arg}' is not a document in ${bundle.root}`,
            );
          }
          return path;
        }),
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
    backfill,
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

export interface StampResult {
  plan: StampPlan;
  backfill: boolean;
  // One per change, in the same order.
  diffs: string[];
  newIssues: Issue[];
  errors: boolean;
  written: string[];
  writeError: string | null;
}

export function stampToJson(result: StampResult) {
  return {
    backfill: result.backfill,
    changes: result.plan.changes.map((c, n) => ({
      path: c.path,
      record: c.record,
      written: result.written.includes(c.path),
      diff: result.diffs[n] ?? "",
    })),
    skipped: result.plan.skipped,
    newIssues: result.newIssues,
    errors: result.errors,
    writeError: result.writeError,
  };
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
      ? [
          result.backfill
            ? "No document to add a hash to."
            : "Nothing to record.",
          "",
        ]
      : [
          result.backfill
            ? `The hash of the content added to the latest record of ${all} ${all === 1 ? "document" : "documents"}  (${state})`
            : `${all === 1 ? "1 document" : `${all} documents`} recorded with the hash of the content  (${state})`,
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
  options: ["format", "at", "write", "by", "verified", "backfill", "ack"],
  run: runStamp,
};
