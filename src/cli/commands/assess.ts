import { bundleTimeZone } from "../../core/config";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import { findConcept } from "../../core/impact";
import { zonedSeconds } from "../../core/time";
import type { AssessContext } from "../../llm/assess";
import { assessContext } from "../../llm/assess";
import {
  type Assessment,
  assess,
  lookLines,
  relatedLine,
  withoutFrontmatter,
} from "../../llm/llm";
import { assessToJson, day, indent, plural } from "../../output";
import {
  type Command,
  type Context,
  llmCommand,
  openBundle,
  parseJobs,
  parseTimeout,
  pickFormat,
  UsageError,
} from "../shared";

export async function runAssess({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("assess needs a document");
  const timeout = parseTimeout(values.timeout);
  const jobs = parseJobs(values.jobs);
  const bundle = await openBundle(bundleDir);
  const target = findConcept(bundle, dir);
  if (target === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const ctx = await assessContext(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    target,
    { all: values.all ?? false },
  );
  const command = llmCommand(values.llm);
  // The proposals record a review or a change: by whom is not guessed, as
  // review and stamp take it.
  if (
    command !== undefined &&
    (values.by === undefined || values.by.trim() === "")
  ) {
    throw new UsageError(
      "assess --llm needs --by: who records the proposals it makes, such as human:sato",
    );
  }
  const assessments =
    command === undefined
      ? null
      : await assess(bundle, ctx, {
          command,
          by: values.by ?? "",
          now: zonedSeconds(bundleTimeZone(bundle.root)),
          timeoutMs: timeout,
          jobs,
        });
  console.log(
    format === "json"
      ? JSON.stringify(assessToJson(ctx, assessments), null, 2)
      : formatAssess(ctx, assessments),
  );
  return assessments?.some(failed) ? 1 : 0;
}

// Not judged, or judged with a proposal that could not be made. One left to a
// person did not fail.
const failed = (a: Assessment) =>
  a.askPerson === undefined &&
  (a.judgment === null || Boolean(a.error && a.proposal === null));

export function formatAssess(
  ctx: AssessContext,
  assessments: Assessment[] | null,
): string {
  const lines = [`${ctx.target} was updated ${day(ctx.updated)}`];
  if (ctx.items.length === 0) {
    lines.push("", "No direct dependents to assess.");
    return lines.join("\n");
  }
  for (const [i, item] of ctx.items.entries()) {
    const a = assessments?.[i];
    lines.push("");
    const head = `${item.path}  ${item.kinds.join(", ")}  updated ${day(item.updated)}`;
    if (a === undefined) {
      lines.push(
        `${head}${item.needsReview ? `  needs review${item.requested ? " (review requested)" : ""}` : ""}`,
      );
      if (item.change === null && item.baseline !== null) {
        // Both changes in one commit, for one (ADR-101).
        lines.push(
          `  ${ctx.target} changed since ${item.path} was last reviewed against it, and ${item.path}'s last commit (${item.baseline.commit.slice(0, 7)}) does not hold the version reviewed: the earlier version is unknown.`,
        );
      } else if (item.change === null) {
        lines.push(
          `  The earlier version of ${ctx.target} is unknown (${item.path} has no commit, or ${ctx.target} was not in it).`,
        );
      } else if (item.change === "") {
        lines.push(`  The text of ${ctx.target} has not changed since then.`);
      } else {
        lines.push(
          `  Changes since ${item.baseline?.commit.slice(0, 7)} (${item.baseline?.at}):`,
        );
        lines.push(...indent(item.change, "    "));
      }
      for (const line of lookLines(item)) lines.push(`  ${line}`);
      for (const r of item.related) lines.push(`  ${relatedLine(r)}`);
      if (item.askPerson !== null) {
        lines.push(`  For a person: ${item.askPerson}`);
      }
      continue;
    }
    if (a.askPerson !== undefined) {
      lines.push(`${head}  for a person`, `  ${a.askPerson}`);
      continue;
    }
    if (a.judgment === null) {
      lines.push(`${head}  error`, `  ${a.error}`);
      continue;
    }
    lines.push(`${head}  ${a.judgment.verdict}`);
    lines.push(...indent(a.judgment.reason, "  "));
    if (a.proposal !== null) {
      lines.push(
        a.judgment.verdict === "none"
          ? "  Proposal: record the review in verified"
          : "  Proposal:",
      );
      lines.push(...indent(a.proposal.diff, "    "));
      for (const issue of a.proposal.newIssues) {
        lines.push(`    ${issue.severity} ${issue.file}  ${issue.message}`);
      }
    } else if (a.unchanged) {
      lines.push("  No proposal: nothing to review");
    } else if (a.error) {
      lines.push(`  No proposal: ${a.error}`);
    } else if (a.withheld) {
      lines.push(`  No proposal: ${a.withheld}`);
      const body =
        a.judgment.verdict === "minor" && typeof a.judgment.body === "string"
          ? withoutFrontmatter(a.judgment.body)
          : "";
      if (body.trim() !== "") {
        lines.push("  The new body it suggested:", ...indent(body, "    "));
      }
    }
  }
  lines.push("");
  if (assessments === null) {
    lines.push(
      `${plural(ctx.items.length, "document")} to assess. Give --llm <command> (or set ADAPTRACE_LLM) and --by <you> to judge them.`,
    );
  } else {
    // A judged document whose proposal could not be made counts as an
    // error, not under its verdict, so each document is counted once.
    const count = (v: string) =>
      assessments.filter((a) => !failed(a) && a.judgment?.verdict === v).length;
    const errors = assessments.filter(failed).length;
    const left = assessments.filter((a) => a.askPerson !== undefined).length;
    lines.push(
      `${count("major")} major, ${count("minor")} minor, ${count("none")} none${left > 0 ? `, ${left} for a person` : ""}${errors > 0 ? `, ${plural(errors, "error")}` : ""}. Nothing was written.`,
    );
  }
  return lines.join("\n");
}

export const assessCommand: Command = {
  name: "assess",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "llm", "all", "by", "timeout", "jobs"],
  run: runAssess,
};
