import pkg from "../../../package.json";
import { entryCheck } from "../../conformance";
import type { ExtractResult, WriteOutcome } from "../../extract";
import { extract, extractContext, writeDrafts } from "../../extract";
import { findConcept } from "../../impact";
import { indent, plural } from "../../output";
import { refusalsOf } from "../../refusal";
import { isoSeconds } from "../../stamps";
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
    now: isoSeconds(new Date()),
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
        entryCheck(bundle, [], [{ path: p.path, text: p.content }]),
      )
    : [];
  const refused = refusals.some((r) => r !== null);
  const write: WriteOutcome | null = refused
    ? {
        failed: outcome.result.proposals.map((p, n) => ({
          path: p.path,
          error:
            refusals[n]?.error ??
            "another draft was refused, and the drafts are written together",
        })),
      }
    : values.write
      ? await writeDrafts(bundle.root, outcome.result)
      : null;
  // The refusals of the drafts' records, with their code and action
  // (ADR-107).
  const refusedList = [
    ...refusals.flatMap((r) => (r === null ? [] : refusalsOf(r))),
    ...(write?.failed ?? []).flatMap((f) =>
      f.why === undefined ? [] : refusalsOf(f),
    ),
  ];
  console.log(
    format === "json"
      ? JSON.stringify(
          refusedList.length === 0
            ? extractToJson(meeting, outcome.result, write)
            : {
                ...extractToJson(meeting, outcome.result, write),
                refused: refusedList,
              },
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
    failed: (write?.failed ?? []).map(({ path, error }) => ({ path, error })),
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
