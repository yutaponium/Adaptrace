import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { findConcept } from "../../impact";
import { ackedDocuments } from "../../link";
import { pushWriteTail } from "../../output";
import { proposeFiles } from "../../propose";
import { isNullText } from "../../schema";
import { planSet, refusedKey } from "../../set";
import {
  atOption,
  type Command,
  type Context,
  openBundle,
  parseSet,
  pickFormat,
  readerFor,
  UsageError,
} from "../shared";

export async function runSet({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("set needs a document");
  if (values.by === undefined || values.by.trim() === "") {
    throw new UsageError(
      "set needs --by: who changed the frontmatter, such as human:sato",
    );
  }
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
  // No source: the key goes (new's advice, derived_from=null, is a
  // dependency key, which set does not change).
  if (
    (values.set ?? []).some((p) => {
      const i = p.indexOf("=");
      return (
        p.slice(0, i).trim() === "sources" && isNullText(p.slice(i + 1).trim())
      );
    })
  ) {
    throw new UsageError(
      "--set sources=null names no source; to remove sources, give --unset sources (derived_from=null, which records that there is no basis, is a dependency key, which set does not change)",
    );
  }
  const set = parseSet(values.set ?? [], []);
  const at = atOption(values.at);
  const bundle = await openBundle(bundleDir);
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const change = planSet(
    bundle,
    path,
    readerFor(bundle.root),
    { by: values.by, at },
    {
      set,
      unset,
      given: values.at !== undefined,
      ack: (() => {
        const acked = ackedDocuments(bundle, values.ack ?? []);
        if ("error" in acked) throw new UsageError(acked.error);
        return acked;
      })(),
    },
  );
  if ("error" in change) throw new UsageError(change.error);
  const proposed = proposeFiles(bundle, [change]);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  let written = false;
  let writeError: string | null = null;
  if (values.write && errors) {
    writeError = "the change would have errors";
  } else if (values.write) {
    try {
      await writeFile(join(bundle.root, change.path), change.text);
      written = true;
    } catch (e) {
      writeError = `${change.path}: ${(e as Error).message}`;
    }
  }
  const diff = proposed.proposals[0]?.diff ?? "";
  if (format === "json") {
    console.log(
      JSON.stringify(
        {
          path: change.path,
          record: change.record,
          set: change.set,
          unset: change.unset,
          diff,
          newIssues: proposed.newIssues,
          errors,
          written,
          writeError,
        },
        null,
        2,
      ),
    );
  } else {
    const state = written
      ? "written"
      : values.write
        ? "not written"
        : errors
          ? "not written; fix the errors first"
          : "not written; --write applies it";
    const lines = [`${change.path}  ${change.record}  (${state})`, ""];
    for (const k of change.set) lines.push(`  set      ${k}`);
    for (const k of change.unset) lines.push(`  removed  ${k}`);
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
  options: ["format", "at", "write", "by", "set", "unset", "ack"],
  run: runSet,
};
