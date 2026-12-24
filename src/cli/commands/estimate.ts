import { changedBy } from "../../analysis/conflicts";
import type { EstimateReport, Sizes } from "../../analysis/estimate";
import { estimate, estimateContext, size } from "../../analysis/estimate";
import { finishedStates } from "../../backlog/backlog-files";
import { why } from "../../checks/refusal";
import { buildGraph } from "../../core/graph";
import { byReviewOrder, findConcept, type Order } from "../../core/impact";
import { leadingGraph } from "../../core/lifecycle";
import { code, safeWords } from "../../core/text";
import { counts, docLink, plural, stateWords } from "../../output";

import {
  backlogConfig,
  type Command,
  type Context,
  failure,
  givenDone,
  llmCommand,
  openBundle,
  parseJobs,
  parseTimeout,
  pickFormat,
  pickOrder,
  UsageError,
  warnUntold,
} from "../shared";

export async function runEstimate({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  const order = pickOrder(values.order);
  if (dir === undefined && values.request === undefined) {
    throw new UsageError(
      "estimate needs the documents the change starts from, or --request with a change request that names them in changes",
    );
  }
  const timeout = parseTimeout(values.timeout);
  const jobs = parseJobs(values.jobs);
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  const find = (arg: string) => {
    const found = findConcept(bundle, arg);
    if (found === null) {
      throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
    }
    return found;
  };
  const request = values.request === undefined ? null : find(values.request);
  // Without starting documents, the request's changes (ADR-023).
  const targets =
    dir === undefined && request !== null
      ? changedBy(leadingGraph(bundle, buildGraph(bundle)), request)
      : [...new Set([dir ?? "", ...rest].map(find))];
  if (targets.length === 0) {
    throw failure({
      ...why("no-changes", request),
      error: `${request} names no documents in changes; give the documents the change starts from`,
    });
  }
  const report = estimate(bundle, buildGraph(bundle), targets, {
    request,
    done: finishedStates(
      givenDone(values.done),
      await backlogConfig(values.backlog),
    ),
  });
  if (order === "review") report.items = byReviewOrder(report.items);
  const llm = llmCommand(values.llm);
  const sizes =
    llm === undefined
      ? null
      : await size(await estimateContext(bundle, report), {
          command: llm,
          timeoutMs: timeout,
          jobs,
        });
  console.log(
    format === "json"
      ? JSON.stringify(estimateToJson(report, sizes), null, 2)
      : formatEstimate(
          report,
          sizes,
          format === "markdown",
          values["link-base"],
          order,
        ),
  );
  return sizes?.items.some((i) => i.sizing === null) ? 1 : 0;
}

export function formatEstimate(
  report: EstimateReport,
  sizes: Sizes | null,
  markdown: boolean,
  linkBase?: string,
  order: Order = "depth",
): string {
  const stepped = order === "review";
  // Steps right-aligned, so the paths line up past step 9.
  const stepWidth = String(
    report.items.reduce((m, i) => Math.max(m, i.step), 0),
  ).length;
  const sized = new Map(sizes?.items.map((i) => [i.path, i]) ?? []);
  const c = (t: string) => (markdown ? code(t) : t);
  const lines: string[] = [];
  const heading = (t: string) => {
    if (lines.length > 0) lines.push("");
    lines.push(markdown ? `## ${t}` : t);
    if (markdown) lines.push("");
  };
  lines.push(
    markdown
      ? `# Change estimate${report.request ? `: ${c(report.request)}` : ""}`
      : `Change estimate${report.request ? ` for ${report.request}` : ""}`,
    "",
    `Starts from ${report.targets.map(c).join(", ") || "no live document"} and reaches ${plural(report.items.filter((i) => i.depth > 0).length, "more document")}. ${plural(report.items.length, "document")} in all: ${counts(report.byType)}.`,
  );
  if (report.ignored.length > 0) {
    lines.push(`Left out as deprecated: ${report.ignored.map(c).join(", ")}.`);
  }
  heading(stepped ? "Documents, in review order" : "Documents");
  if (markdown) {
    lines.push(
      `|${stepped ? " Step |" : ""} Document | Type | State | Owner | Due | Via |${sizes ? " Size | Hours | Work |" : ""}`,
      `|${stepped ? " --- |" : ""} --- | --- | --- | --- | --- | --- |${sizes ? " --- | --- | --- |" : ""}`,
    );
  }
  const cell = (t: string | null | undefined) =>
    (t ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
  // Words from the LLM (or its errors), made safe as in conflicts and
  // meeting: one line, no control characters, no live links in Markdown.
  const llmText = (t: string | null | undefined) =>
    markdown
      ? safeWords(t ?? "", true).replace(/(?<!\\)\|/g, "\\|")
      : safeWords(t ?? "", false);
  for (const i of stepped ? byReviewOrder(report.items) : report.items) {
    const via = i.via === null ? "(changed)" : `${i.via.kind} -> ${i.via.to}`;
    const s = sized.get(i.path);
    const sizeText = s?.sizing
      ? s.sizing.size
      : s?.error
        ? `error: ${llmText(s.error)}`
        : "";
    const hours =
      typeof s?.sizing?.hours === "number" ? String(s.sizing.hours) : "";
    const state = `${stateWords(i)}${i.reopens ? " (reopens)" : ""}`;
    if (markdown) {
      lines.push(
        // docLink already escapes the title for Markdown.
        `|${stepped ? ` ${i.step} |` : ""} ${docLink(i.title, i.path, linkBase, true).replace(/\s*\n\s*/g, " ")} | ${cell(i.type)} | ${cell(state)} | ${cell(i.owners.join(", "))} | ${cell(i.due)} | ${cell(via)} |${sizes ? ` ${sizeText} | ${hours} | ${llmText(s?.sizing?.work)} |` : ""}`,
      );
    } else {
      const facts = [
        i.type,
        state,
        i.owners.length > 0 && `owner ${i.owners.join(", ")}`,
        i.due && `due ${i.due}`,
      ]
        .filter((f) => f)
        .join(", ");
      lines.push(
        `  ${stepped ? `${String(i.step).padStart(stepWidth)}  ` : ""}${i.path}  ${via}${facts ? `  (${facts})` : ""}`,
      );
      // Under the path: two spaces further in than it.
      const under = " ".repeat(stepped ? stepWidth + 6 : 4);
      if (s?.sizing) {
        lines.push(
          `${under}${s.sizing.size}${hours ? `, ${hours}h` : ""}: ${llmText(s.sizing.work)}`,
        );
      } else if (s?.error) lines.push(`${under}error: ${llmText(s.error)}`);
    }
  }
  heading("Tasks");
  const tasks = report.items.filter((i) => i.type === "Task");
  lines.push(
    `${markdown ? "- " : "  "}By state: ${counts(report.tasksByState)}`,
  );
  const reopen = tasks.filter((t) => t.reopens);
  if (reopen.length > 0) {
    lines.push(
      `${markdown ? "- " : "  "}Finished tasks to reopen: ${reopen.map((t) => c(t.path)).join(", ")}`,
    );
  }
  lines.push(
    `${markdown ? "- " : "  "}Owners: ${report.owners.length > 0 ? report.owners.join(", ") : "none recorded"}`,
  );
  heading("Milestones at risk");
  if (report.milestones.length === 0) {
    lines.push(
      `${markdown ? "" : "  "}No milestone waits for the affected tasks.`,
    );
  }
  for (const m of report.milestones) {
    lines.push(
      `${markdown ? `- ${docLink(m.title, m.path, linkBase)}` : `  ${m.title} (${m.path})`}${m.due ? `, due ${m.due}` : ""}: blocked by ${m.blockedBy.map(c).join(", ")}`,
    );
  }
  if (sizes !== null) {
    heading("Estimate (LLM)");
    lines.push(
      `${markdown ? "- " : "  "}Sizes: ${counts(sizes.bySize)}`,
      `${markdown ? "- " : "  "}Effort: ${sizes.hours} hours${sizes.unknown > 0 ? ` plus ${plural(sizes.unknown, "document")} without an estimate` : ""}`,
    );
    lines.push(
      "",
      "An LLM's rough guess to support the decision, not a quote. Nothing was written.",
    );
  } else {
    lines.push(
      "",
      "Give --llm <command> (or set ADAPTRACE_LLM) for a size and effort per document.",
    );
  }
  return lines.join("\n");
}

export function estimateToJson(report: EstimateReport, sizes: Sizes | null) {
  return { ...report, ...(sizes === null ? {} : { estimate: sizes }) };
}

export const estimateCommand: Command = {
  name: "estimate",
  takesDocument: true,
  extraPositionals: "any",
  options: [
    "format",
    "backlog",
    "link-base",
    "llm",
    "timeout",
    "request",
    "order",
    "done",
    "jobs",
  ],
  run: runEstimate,
};
