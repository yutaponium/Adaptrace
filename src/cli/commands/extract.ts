import pkg from "../../../package.json";
import { entryCheck } from "../../checks/conformance";
import { refusalsOf, withRefused } from "../../checks/refusal";
import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import { zonedSeconds } from "../../core/time";
import type { ExtractResult, WriteOutcome } from "../../llm/extract";
import { extract, extractContext, writeDrafts } from "../../llm/extract";
import { indent, plural } from "../../output";
import {
  type Command,
  type Context,
  failure,
  llmCommand,
  openBundle,
  parseTimeout,
  pickFormat,
  UsageError,
} from "../shared";

export async function runExtract({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("extract needs a meeting");
  // The drafts' records name --by: a blank one is a usage error, before
  // any LLM call, not a draft refused for its records.
  if (values.by !== undefined && values.by.trim() === "") {
    throw new UsageError("--by must not be empty");
  }
  const timeout = parseTimeout(values.timeout);
  const llm = llmCommand(values.llm);
  if (llm === undefined) {
    throw new UsageError(
      "extract needs --llm <command> (or ADAPTRACE_LLM); agents can use the MCP tool extract_context",
    );
  }
  const bundle = await openBundle(bundleDir);
  const meeting = findConcept(bundle, dir);
  if (meeting === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  // The entry check (ADR-082) before any LLM call: a bundle that cannot
  // take the drafts is told first.
  if (values.write) {
    const refused = entryCheck(bundle, []);
    if (refused !== null) throw failure(refused);
  }
  const outcome = await extract(bundle, await extractContext(bundle, meeting), {
    command: llm,
    by: values.by ?? `adaptrace/${pkg.version}`,
    now: zonedSeconds(bundleTimeZone(bundle.root)),
    timeoutMs: timeout,
  });
  if (!outcome.ok) {
    console.error(`adaptrace: ${outcome.error}`);
    return 1;
  }
  // The drafts as they would be written follow the rules too: each is
  // told its own refusal, and the others why they were not written.
  const refusals = values.write
    ? outcome.result.proposals.map((p) =>
        entryCheck(
          bundle,
          [],
          [{ path: p.path, text: p.content, from: "draft" }],
        ),
      )
    : [];
  const refusedList = refusals.flatMap((r) =>
    r === null ? [] : refusalsOf(r),
  );
  const write: WriteOutcome | null =
    refusedList.length > 0
      ? {
          failed: outcome.result.proposals.map((p, n) => ({
            path: p.path,
            error:
              refusals[n]?.error ??
              "another draft was refused, and the drafts are written together",
          })),
          refused: refusedList,
        }
      : values.write
        ? await writeDrafts(bundle.root, outcome.result)
        : null;
  console.log(
    format === "json"
      ? JSON.stringify(
          withRefused(
            extractToJson(meeting, outcome.result, write),
            write?.refused ?? [],
          ),
          null,
          2,
        )
      : formatExtract(meeting, outcome.result, write),
  );
  // Like validate: errors the drafts would bring, links that had to be
  // removed, or files not written.
  const errors = outcome.result.newIssues.some((i) => i.severity === "error");
  const dropped = outcome.result.dropped.length > 0;
  return errors || dropped || (write?.failed.length ?? 0) > 0 ? 1 : 0;
}

export function formatExtract(
  meeting: string,
  result: ExtractResult,
  write: WriteOutcome | null,
): string {
  const lines = [`Drafts from ${meeting}`];
  if (result.proposals.length === 0) lines.push("", "Nothing to draft.");
  for (const p of result.proposals) {
    lines.push("", `${p.path}${p.written ? "  written" : ""}`);
    lines.push(...indent(p.diff, "  "));
    for (const issue of p.newIssues) {
      lines.push(`  ${issue.severity} ${issue.message}  [${issue.code}]`);
    }
  }
  const drafts = new Set(result.proposals.map((p) => p.path));
  const elsewhere = result.newIssues.filter((i) => !drafts.has(i.file));
  if (elsewhere.length > 0) {
    lines.push("", "New issues in existing documents");
    for (const i of elsewhere) {
      lines.push(`  ${i.severity} ${i.file}  ${i.message}  [${i.code}]`);
    }
  }
  if (result.dropped.length > 0) {
    lines.push("", "Links removed from drafts");
    for (const d of result.dropped) {
      lines.push(`  ${d.path}: ${d.reference} (${d.reason})`);
    }
  }
  if (result.skipped.length > 0) {
    lines.push("", "Skipped");
    for (const s of result.skipped) lines.push(`  ${s.title}: ${s.reason}`);
  }
  if (write !== null && write.failed.length > 0) {
    lines.push("", "Not written");
    for (const f of write.failed) lines.push(`  ${f.path}: ${f.error}`);
  }
  lines.push(
    "",
    write === null
      ? `${plural(result.proposals.length, "draft")}. Nothing was written; run with --write to create them.`
      : `${plural(result.proposals.filter((p) => p.written).length, "file")} written.`,
  );
  return lines.join("\n");
}

export function extractToJson(
  meeting: string,
  result: ExtractResult,
  write: WriteOutcome | null,
) {
  return {
    meeting,
    written: result.proposals.filter((p) => p.written).map((p) => p.path),
    failed: write?.failed ?? [],
    proposals: result.proposals,
    newIssues: result.newIssues,
    skipped: result.skipped,
    dropped: result.dropped,
  };
}

export const extractCommand: Command = {
  name: "extract",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "write", "llm", "by", "timeout"],
  run: runExtract,
};
