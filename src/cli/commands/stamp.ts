import { statSync } from "node:fs";
import pkg from "../../../package.json";
import { findConcept } from "../../impact";
import { ackedDocuments } from "../../link";
import {
  pushWriteTail,
  type StampResult,
  stampToJson,
  writeState,
} from "../../output";
import { proposeFiles } from "../../propose";
import { planBackfill, planStamp } from "../../stamp";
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
  // With --backfill, one positional that is a directory is the bundle, as
  // validate's; otherwise the positionals are the documents the person
  // vouches for where git cannot tell (needs --by).
  const isDir = (p: string) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const backfillBundle =
    backfill && docs.length === 1 && dir !== undefined && isDir(dir);
  // Neither a directory nor a document: most likely a bundle mistyped.
  if (
    backfill &&
    !backfillBundle &&
    docs.length === 1 &&
    dir !== undefined &&
    !dir.endsWith(".md") &&
    values.bundle === undefined
  ) {
    throw new UsageError(
      `'${dir}' is not a directory: give the bundle as [bundle], or documents as <document>.md`,
    );
  }
  if (backfillBundle && values.bundle !== undefined) {
    throw new UsageError(
      "stamp --backfill takes the bundle as [bundle] or --bundle, not both",
    );
  }
  const named = backfill && !backfillBundle && docs.length > 0;
  if (named && (values.by === undefined || values.by.trim() === "")) {
    throw new UsageError(
      "stamp --backfill <document>... needs --by: who checked that each content is as its record records, such as human:sato",
    );
  }
  const stampRoot = backfillBundle ? dir : bundleDir;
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
  const paths = () =>
    docs.map((arg) => {
      const path = findConcept(bundle, arg);
      if (path === null) {
        throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
      }
      return path;
    });
  const plan = backfill
    ? planBackfill(bundle, read, { by, at }, named ? paths() : undefined)
    : planStamp(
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
