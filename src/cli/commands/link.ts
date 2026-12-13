import { findConcept } from "../../impact";
import { type LinkOption, planLink } from "../../link";
import {
  type LinkChangeResult,
  linkChangeToJson,
  pushWriteTail,
} from "../../output";
import { proposeFiles } from "../../propose";
import { planReview } from "../../review";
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

// link and review: one runner, as they share their options and output (a
// change of one document).
export async function runRecordCommand({
  command: name,
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  // Only link and review are sent here.
  const command = name as "link" | "review";
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) {
    throw new UsageError(`${command} needs a document`);
  }
  if (values.by === undefined || values.by.trim() === "") {
    throw new UsageError(
      `${command} needs --by: who changed or reviewed it, such as human:sato`,
    );
  }
  const at = atOption(values.at);
  const bundle = await openBundle(bundleDir);
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const read = readerFor(bundle.root);
  const pairs = (name: string, list: string[] = []): LinkOption[] =>
    list.map((v) => {
      const i = v.indexOf("=");
      if (i <= 0 || i === v.length - 1) {
        throw new UsageError(`--${name} takes key=/path, not '${v}'`);
      }
      return { key: v.slice(0, i).trim(), value: v.slice(i + 1).trim() };
    });
  const stamp = { by: values.by, at };
  const given = values.at !== undefined;
  const change =
    command === "link"
      ? planLink(
          bundle,
          path,
          pairs("add", values.add),
          pairs("remove", values.remove),
          read,
          stamp,
          {
            reviewed: values.reviewed ?? false,
            meaningChanged: values["meaning-changed"] ?? false,
            ack: values.ack,
            given,
          },
        )
      : planReview(bundle, path, values.because ?? [], read, stamp, {
          changed: values["meaning-changed"] ?? false,
          files: values.files ?? false,
          ack: values.ack,
          given,
          keepRequests: values["keep-requests"] ?? false,
        });
  if ("error" in change) throw failure(change);
  // With the dependents that take its first version (ADR-102).
  const files = [change, ...(change.dependents ?? [])];
  const set = proposeFiles(bundle, files);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const outcome = await writeChanges(
    bundle.root,
    files,
    values.write ?? false,
    errors,
    "the change",
  );
  const written = outcome.written.includes(change.path);
  const { writeError } = outcome;
  const result = {
    command,
    change,
    diff: set.proposals[0]?.diff ?? "",
    dependents: (change.dependents ?? []).map((d, n) => ({
      path: d.path,
      written: outcome.written.includes(d.path),
      diff: set.proposals[n + 1]?.diff ?? "",
    })),
    newIssues: set.newIssues,
    errors,
    written,
    writeError,
  } as const;
  console.log(
    format === "json"
      ? JSON.stringify(linkChangeToJson(result), null, 2)
      : formatLinkChange(result, values.write ?? false),
  );
  return errors || writeError !== null ? 1 : 0;
}

export function formatLinkChange(
  result: LinkChangeResult,
  write: boolean,
): string {
  const c = result.change;
  const state = result.written
    ? "written"
    : write
      ? "not written"
      : result.errors
        ? "not written; fix the errors first"
        : "not written; --write applies it";
  const lines: string[] = [`${c.path}  ${c.record}  (${state})`, ""];
  if ("added" in c) {
    for (const a of c.added) lines.push(`  added    ${a.key}: ${a.to}`);
    for (const r of c.removed) lines.push(`  removed  ${r.key}: ${r.from}`);
    for (const d of c.dropped) {
      lines.push(
        `  settled  the review request because of ${d} (removed with it)`,
      );
    }
    if (c.record === "review_requested") {
      lines.push(
        "",
        "Review requests were added: stale lists the document until it is reviewed: record the review with adaptrace review, which settles the requests.",
      );
    }
  } else {
    for (const s of c.settled) {
      lines.push(
        `  settled  ${s === null ? "(a request with no because)" : s}`,
      );
    }
    if (c.kept > 0) lines.push(`  kept     ${c.kept} other request(s)`);
    if ("recorded" in c) {
      for (const k of c.recorded) {
        lines.push(`  recorded ${k}: the SHA-256 of the files as they are now`);
      }
    }
  }
  lines.push("");
  if (!result.written) {
    lines.push(...result.diff.split("\n").map((l) => `    ${l}`), "");
  }
  // The documents that take its first version (ADR-102).
  for (const d of result.dependents) {
    lines.push(
      `${d.path}  dependency_versions: takes the first version of ${c.path}${d.written ? "  (written)" : ""}`,
      "",
    );
    if (!d.written) {
      lines.push(...d.diff.split("\n").map((l) => `    ${l}`), "");
    }
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const linkCommand: Command = {
  name: "link",
  takesDocument: true,
  extraPositionals: 0,
  options: [
    "format",
    "at",
    "write",
    "by",
    "add",
    "remove",
    "reviewed",
    "meaning-changed",
    "ack",
  ],
  run: runRecordCommand,
};
