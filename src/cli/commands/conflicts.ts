import type { ConflictReport, JudgedPair } from "../../analysis/conflicts";
import {
  conflicts,
  conflictsContext,
  judgePairs,
} from "../../analysis/conflicts";
import type { Bundle } from "../../core/bundle";
import { buildGraph } from "../../core/graph";
import { code, safeWords } from "../../core/text";
import { docLink, plural, title } from "../../output";

import {
  type Command,
  type Context,
  llmCommand,
  openBundle,
  parseJobs,
  parseTimeout,
  pickFormat,
  UsageError,
  warnUntold,
} from "../shared";

export async function runConflicts({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  const settled =
    values.settled === undefined
      ? undefined
      : values.settled
          .split(",")
          .map((v) => v.trim())
          .filter((v) => v !== "");
  if (settled?.length === 0) {
    throw new UsageError("--settled needs at least one decision_state value");
  }
  const timeout = parseTimeout(values.timeout);
  const jobs = parseJobs(values.jobs);
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  const report = conflicts(bundle, buildGraph(bundle), settled);
  const llm = llmCommand(values.llm);
  const judged =
    llm === undefined || report.pairs.length === 0
      ? llm === undefined
        ? null
        : []
      : await judgePairs(await conflictsContext(bundle, report), {
          command: llm,
          timeoutMs: timeout,
          jobs,
        });
  console.log(
    format === "json"
      ? JSON.stringify(
          {
            ...report,
            pairs: report.pairs.map((p) => {
              const j = judged?.find((x) => x.a === p.a && x.b === p.b);
              return j === undefined
                ? p
                : {
                    ...p,
                    judgment: j.judgment,
                    ...(j.error ? { error: j.error } : {}),
                  };
            }),
          },
          null,
          2,
        )
      : formatConflicts(
          bundle,
          report,
          format === "markdown",
          values["link-base"],
          judged,
        ),
  );
  return judged?.some((j) => j.judgment === null) ? 1 : 0;
}

export function formatConflicts(
  bundle: Bundle,
  report: ConflictReport,
  markdown: boolean,
  linkBase?: string,
  judged: JudgedPair[] | null = null,
): string {
  const c = (t: string) => (markdown ? code(t) : t);
  const name = (p: string) =>
    markdown
      ? docLink(title(bundle, p), p, linkBase).replace(/\s*\n\s*/g, " ")
      : p;
  const judgmentOf = (a: string, b: string) =>
    judged?.find((j) => j.a === a && j.b === b);
  const lines: string[] = [
    markdown ? "# Overlapping change requests" : "Overlapping change requests",
    "",
    `${plural(report.requests.length, "change request")} not yet decided name what they change.`,
  ];
  if (report.unlinked.length > 0) {
    lines.push(
      `Not compared, no live documents in changes: ${report.unlinked.map(c).join(", ")}.`,
    );
  }
  if (report.noChanges.length > 0) {
    lines.push(
      `Not compared, changing no existing document (changes: null): ${report.noChanges.map(c).join(", ")}.`,
    );
  }
  if (report.pairs.length === 0) {
    lines.push("", "No two of them reach the same documents.");
    return lines.join("\n");
  }
  for (const pair of report.pairs) {
    const types = Object.entries(pair.byType)
      .map(([t, n]) => `${t} ${n}`)
      .join(", ");
    lines.push(
      "",
      markdown
        ? `## ${name(pair.a)} and ${name(pair.b)}`
        : `${pair.a}  and  ${pair.b}`,
    );
    if (markdown) lines.push("");
    const bullet = markdown ? "- " : "  ";
    if (pair.sharedTargets.length > 0) {
      lines.push(
        `${bullet}Both change: ${pair.sharedTargets.map(c).join(", ")}`,
      );
    }
    lines.push(
      `${bullet}Both reach ${plural(pair.overlap.length, "document")} (${types}): ${pair.overlap.map(c).join(", ")}`,
    );
    const j = judgmentOf(pair.a, pair.b);
    // The LLM's words, on one line, and escaped in Markdown: they may have
    // been steered by a request's text.
    // URLs as code, so they are not live links.
    const llmText = (t: string) => safeWords(t, markdown);
    if (j?.judgment) {
      lines.push(
        `${bullet}LLM: ${j.judgment.verdict}: ${llmText(j.judgment.reason)}`,
      );
      for (const d of j.judgment.decide ?? []) {
        lines.push(`${markdown ? "  - " : "    "}To decide: ${llmText(d)}`);
      }
    } else if (j) {
      lines.push(`${bullet}LLM: error: ${llmText(j.error ?? "")}`);
    }
  }
  lines.push(
    "",
    "Overlapping requests may contradict each other. Settle them together before deciding either.",
  );
  if (judged === null) {
    lines.push(
      "Give --llm <command> (or set ADAPTRACE_LLM) to judge whether each pair can both be done.",
    );
  } else {
    const count = (v: string) =>
      judged.filter((j) => j.judgment?.verdict === v).length;
    const errors = judged.filter((j) => j.judgment === null).length;
    lines.push(
      `LLM: conflict: ${count("conflict")}, duplicate: ${count("duplicate")}, compatible: ${count("compatible")}, unclear: ${count("unclear")}${errors > 0 ? `, error: ${errors}` : ""}.`,
      "An LLM's judgment to prepare the meeting that settles them, not a decision. Nothing was written.",
    );
  }
  return lines.join("\n");
}

export const conflictsCommand: Command = {
  name: "conflicts",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "link-base", "llm", "timeout", "settled", "jobs"],
  run: runConflicts,
};
