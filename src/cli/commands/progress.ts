import type { ProgressReport, ProgressStatus } from "../../analysis/progress";
import { progress } from "../../analysis/progress";
import { lastUpdated } from "../../core/history";
import { findConcept } from "../../core/impact";
import { code } from "../../core/text";
import { competingLines, docLink, plural, progressToJson } from "../../output";
import {
  type Command,
  type Context,
  openBundle,
  pickFormat,
  UsageError,
  warnUnknown,
} from "../shared";

export async function runProgress({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  if (dir === undefined) {
    throw new UsageError("progress needs the change request");
  }
  const bundle = await openBundle(bundleDir);
  const request = findConcept(bundle, dir);
  if (request === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const report = progress(bundle, lastUpdated(bundle), request);
  warnUnknown(report.unknown);
  console.log(
    format === "json"
      ? JSON.stringify(progressToJson(report), null, 2)
      : formatProgress(report, format === "markdown", values["link-base"]),
  );
  return report.done ? 0 : 1;
}

const STATUS_LABEL: Record<ProgressStatus, string> = {
  reviewed: "reviewed",
  "to-review": "to review",
  waiting: "waiting",
};

export function formatProgress(
  report: ProgressReport,
  markdown: boolean,
  linkBase?: string,
): string {
  const c = (t: string) => (markdown ? code(t) : t);
  const { counts, items } = report;
  const competing = competingLines(report.competing, c);
  const lines = [
    markdown
      ? `# Review progress: ${c(report.request)}`
      : `Review progress for ${report.request}`,
    "",
  ];
  if (report.badReceivedAt !== null) {
    lines.push(
      `Warning: received_at ${c(report.badReceivedAt)} is not a datetime with a UTC offset, so it is not used.`,
    );
  }
  lines.push(
    report.baseline === null
      ? "The request's date is unknown, so the documents it starts from are not compared with it."
      : `The documents it starts from count as updated when they are not older than ${report.baseline.raw} (${report.baseline.source}).`,
    "",
    // As a list in Markdown, for the lines to stay apart.
    ...(markdown
      ? competing.flatMap((l, i) => (i === 0 ? [l, ""] : [`- ${l.trim()}`]))
      : competing),
    ...(competing.length === 0 ? [] : [""]),
  );
  if (items.length === 0) {
    lines.push(
      report.deprecated.length > 0
        ? `Every document it reaches is retired: ${report.deprecated.map(c).join(", ")}.`
        : "No documents depend on it yet. Link the documents the change starts from to it (for example with derived_from).",
    );
    return lines.join("\n");
  }
  const detail = (i: ProgressReport["items"][number]) =>
    [
      reasonOf(i),
      i.provisional
        ? "decisions compete about a dependency of it, so where that leads is not settled"
        : "",
    ]
      .filter((x) => x !== "")
      .join("; ");
  const reasonOf = (i: ProgressReport["items"][number]) => {
    if (i.review === "waiting") {
      return `after ${i.waitingFor.map(c).join(", ")}${i.draft ? "; a draft" : i.waitsForDraft ? "; waits for a draft" : ""}`;
    }
    if (i.review === "to-review") {
      const why = [
        i.draft ? "a draft" : null,
        i.requested ? "a review request left (review_requested)" : null,
        i.updated === null
          ? "update date unknown"
          : i.changed.length > 0
            ? `changed since its review: ${i.changed.map(c).join(", ")}`
            : null,
      ].filter((x) => x !== null);
      return why.join("; ");
    }
    return i.origin ? "starts the change" : "";
  };
  if (markdown) {
    lines.push(
      "| Step | Status | Document | Detail |",
      "| --- | --- | --- | --- |",
    );
    for (const i of items) {
      lines.push(
        `| ${i.step} | ${STATUS_LABEL[i.review]} | ${docLink(i.title, i.path, linkBase, true).replace(/\s*\n\s*/g, " ")} | ${detail(i).replace(/\|/g, "\\|")} |`,
      );
    }
  } else {
    const width = Math.max(...Object.values(STATUS_LABEL).map((l) => l.length));
    const stepWidth = String(
      items.reduce((m, i) => Math.max(m, i.step), 0),
    ).length;
    for (const i of items) {
      const d = detail(i);
      lines.push(
        `  ${String(i.step).padStart(stepWidth)}  ${STATUS_LABEL[i.review].padEnd(width)}  ${i.path}${d ? `  ${d}` : ""}`,
      );
    }
  }
  lines.push(
    "",
    `${counts.reviewed} of ${plural(items.length, "document")} reviewed: ${counts["to-review"]} to review now, ${counts.waiting} waiting for documents upstream.`,
    ...(report.drafts + report.waitingForDrafts > 0
      ? [
          `Left until the drafts are approved or retired: ${plural(report.drafts, "draft")}, ${report.waitingForDrafts} waiting for a draft.`,
        ]
      : []),
  );
  return lines.join("\n");
}

export const progressCommand: Command = {
  name: "progress",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "link-base"],
  run: runProgress,
};
