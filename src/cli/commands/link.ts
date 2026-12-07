import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { findConcept } from "../../impact";
import type { LinkChange, SettleChange } from "../../link";
import { type LinkOption, planLink, planSettle } from "../../link";
import { pushWriteTail } from "../../output";
import { proposeFiles } from "../../propose";
import type { Issue } from "../../validate";
import {
  atOption,
  type Command,
  type Context,
  openBundle,
  pickFormat,
  readerFor,
  UsageError,
} from "../shared";

export async function runLinkSettle({
  command: name,
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  // Only link and settle are sent here.
  const command = name as "link" | "settle";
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
          { reviewed: values.reviewed ?? false, ack: values.ack, given },
        )
      : planSettle(bundle, path, values.because ?? [], read, stamp, {
          changed: values.changed ?? false,
          ack: values.ack,
          given,
        });
  if ("error" in change) throw new UsageError(change.error);
  const set = proposeFiles(bundle, [change]);
  const errors = set.newIssues.some((i) => i.severity === "error");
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
  const result = {
    command,
    change,
    diff: set.proposals[0]?.diff ?? "",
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

export interface LinkChangeResult {
  command: "link" | "settle";
  change: LinkChange | SettleChange;
  diff: string;
  newIssues: Issue[];
  errors: boolean;
  written: boolean;
  writeError: string | null;
}

export function linkChangeToJson(result: LinkChangeResult) {
  const c = result.change;
  return {
    path: c.path,
    record: c.record,
    ...("added" in c
      ? { added: c.added, removed: c.removed, dropped: c.dropped }
      : { settled: c.settled, kept: c.kept }),
    written: result.written,
    diff: result.diff,
    newIssues: result.newIssues,
    errors: result.errors,
    writeError: result.writeError,
  };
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
        "Review requests were added: stale lists the document until it is reviewed and the requests are settled (adaptrace settle).",
      );
    }
  } else {
    for (const s of c.settled) {
      lines.push(
        `  settled  ${s === null ? "(a request with no because)" : s}`,
      );
    }
    if (c.kept > 0) lines.push(`  kept     ${c.kept} other request(s)`);
  }
  lines.push("");
  if (!result.written) {
    lines.push(...result.diff.split("\n").map((l) => `    ${l}`), "");
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const linkCommand: Command = {
  name: "link",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "at", "write", "by", "add", "remove", "reviewed", "ack"],
  run: runLinkSettle,
};

export const settleCommand: Command = {
  name: "settle",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "at", "write", "by", "because", "changed", "ack"],
  run: runLinkSettle,
};
