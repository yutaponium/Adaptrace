import { withRefused } from "../../checks/refusal";
import { refusedKey } from "../../checks/set-keys";
import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import { pushWriteTail, writeState } from "../../output";
import { proposeFiles } from "../../records/propose";
import { planSet } from "../../records/set";
import {
  atOption,
  type Command,
  type Context,
  failure,
  openBundle,
  parseSet,
  pickFormat,
  readerFor,
  requiredBy,
  UsageError,
  writeChanges,
} from "../shared";

export async function runSet({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("set needs a document");
  const by = requiredBy(
    values.by,
    "set needs --by: who changed the frontmatter",
  );
  // The keys set refuses, named before the values are read.
  for (const pair of values.set ?? []) {
    const i = pair.indexOf("=");
    const refused = i > 0 ? refusedKey(pair.slice(0, i).trim()) : null;
    if (refused !== null) throw new UsageError(refused);
  }
  const unset = (values.unset ?? []).map((k) => k.trim());
  if (unset.some((k) => k === "")) {
    throw new UsageError("--unset needs a key");
  }
  const set = parseSet(values.set ?? [], [], { keepNullSources: true });
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const change = planSet(
    bundle,
    path,
    readerFor(bundle.root),
    { by, at },
    {
      set,
      unset,
      given: values.at !== undefined,
    },
  );
  if ("error" in change) throw failure(change);
  const proposed = proposeFiles(bundle, [change]);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  const outcome = await writeChanges(
    bundle,
    [change],
    values.write ?? false,
    errors,
    "the change",
  );
  const written = outcome.written.length > 0;
  const { writeError, refused } = outcome;
  const diff = proposed.proposals[0]?.diff ?? "";
  if (format === "json") {
    console.log(
      JSON.stringify(
        withRefused(
          {
            path: change.path,
            record: change.record,
            set: change.set,
            unset: change.unset,
            confirm: change.confirm,
            diff,
            newIssues: proposed.newIssues,
            errors,
            written,
            writeError,
          },
          refused,
        ),
        null,
        2,
      ),
    );
  } else {
    const state = writeState(written ? 1 : 0, 1, values.write ?? false, errors);
    const lines = [`${change.path}  ${change.record}  (${state})`, ""];
    for (const k of change.set) lines.push(`  set      ${k}`);
    for (const k of change.unset) lines.push(`  removed  ${k}`);
    for (const what of change.confirm) lines.push(`  confirm  ${what}`);
    if (change.record === "generated") {
      lines.push(
        "",
        "The content changed (title or sources): generated is written, and the documents that depend on it are to be reviewed.",
      );
    }
    lines.push("");
    if (!written) lines.push(...diff.split("\n").map((l) => `    ${l}`), "");
    pushWriteTail(lines, proposed.newIssues, writeError);
    console.log(lines.join("\n").trimEnd());
  }
  return errors || writeError !== null ? 1 : 0;
}

export const setCommand: Command = {
  name: "set",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "at", "write", "by", "set", "unset"],
  run: runSet,
};
