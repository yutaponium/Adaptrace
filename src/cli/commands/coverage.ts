import type { CoverageReport } from "../../analysis/coverage";
import { coverage, isWorkType } from "../../analysis/coverage";
import { buildGraph } from "../../core/graph";
import { findConcept } from "../../core/impact";
import { isRetired } from "../../core/lifecycle";
import type { States } from "../../core/state";
import { oneLine, safeWords } from "../../core/text";
import { docLink, plural, stateWords } from "../../output";
import {
  type Command,
  type Context,
  doneStates,
  openBundle,
  pickFormat,
  UsageError,
  warnUntold,
} from "../shared";

export async function runCoverage({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  const done = await doneStates(values.done, values.backlog);
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  let milestone: string | undefined;
  if (values.milestone !== undefined) {
    const found = findConcept(bundle, values.milestone);
    if (found === null) {
      throw new UsageError(
        `'${values.milestone}' is not a document in ${bundle.root}`,
      );
    }
    const fm = bundle.concepts.get(found)?.frontmatter;
    if (fm?.type !== "Milestone" || isRetired(bundle, found)) {
      throw new UsageError(
        `'${values.milestone}' is not a live Milestone (type: Milestone, not deprecated)`,
      );
    }
    milestone = found;
  }
  const type = values.type?.trim();
  if (type === "") throw new UsageError("--type needs a type");
  if (type !== undefined && isWorkType(type)) {
    throw new UsageError(
      `--type ${type}: Tasks and Milestones are work, not requirements`,
    );
  }
  const report = coverage(bundle, buildGraph(bundle), {
    milestone,
    types: type === undefined ? undefined : [type],
    done,
  });
  console.log(
    format === "json"
      ? JSON.stringify(report, null, 2)
      : formatCoverage(report, format === "markdown", values["link-base"]),
  );
  return 0;
}

const COVERAGE_LABEL = {
  uncovered: "uncovered",
  open: "open",
  covered: "covered",
} as const;

// Requirement coverage: each requirement with the documents that satisfy it,
// then, with a milestone, the work it waits for.
export function formatCoverage(
  report: CoverageReport,
  markdown: boolean,
  linkBase?: string,
): string {
  const lines: string[] = [];
  // In Markdown, a "|" left in a code span (a URL) would split a table cell.
  const w = (t: string) =>
    markdown
      ? safeWords(t, true).replace(/(?<!\\)\|/g, "\\|")
      : safeWords(t, false);
  const doc = (title: string, path: string, table = false) =>
    markdown
      ? oneLine(docLink(title, path, linkBase, table))
      : `${oneLine(title)}  ${oneLine(path)}`;
  const state = (s: States) =>
    stateWords(s) === "" ? "(no state)" : w(stateWords(s));
  // A satisfier's progress: draft when it is one (not approved), a
  // requirement's status, a Task's or a Milestone's state; nothing for the
  // others.
  const progress = (
    s: CoverageReport["requirements"][number]["satisfiers"][number],
  ) => {
    const own =
      s.coverage !== null
        ? s.coverage
        : s.draft
          ? w(stateWords(s))
          : s.done === null
            ? ""
            : state(s);
    return s.draft ? (own === "" ? "draft" : `draft, ${own}`) : own;
  };
  // A work item's state: a draft says so, without "(no state)".
  const scopeState = (i: NonNullable<CoverageReport["scope"]>[number]) =>
    !i.draft
      ? state(i)
      : stateWords(i) === ""
        ? "draft"
        : `draft, ${w(stateWords(i))}`;
  const m = report.milestone;
  const heading = m
    ? `Requirement coverage for ${markdown ? doc(m.title, m.path) : `${oneLine(m.title)} (${oneLine(m.path)})`}${m.due ? `, due ${w(m.due)}` : ""}`
    : "Requirement coverage";
  lines.push(markdown ? `## ${heading}` : heading, "");
  if (report.requirements.length === 0) {
    lines.push(
      `${markdown ? "" : "  "}No ${report.types.map(w).join(" or ")} documents${m ? " in its scope" : ""}.`,
    );
  } else if (markdown) {
    lines.push("| Status | Requirement | Satisfied by |", "|---|---|---|");
    for (const r of report.requirements) {
      const by =
        r.satisfiers.length === 0
          ? "-"
          : r.satisfiers
              .map(
                (s) =>
                  `${doc(s.title, s.path, true)}${s.type ? ` ${w(s.type)}` : ""}${progress(s) === "" ? "" : ` (${progress(s).replace(/^\((.*)\)$/, "$1")})`}${s.counted ? "" : " (outside the milestone)"}`,
              )
              .join("<br>");
      lines.push(
        `| ${COVERAGE_LABEL[r.coverage]} | ${doc(r.title, r.path, true)} | ${by} |`,
      );
    }
  } else {
    for (const r of report.requirements) {
      lines.push(
        `  ${COVERAGE_LABEL[r.coverage].padEnd(9)}  ${doc(r.title, r.path)}`,
      );
      for (const s of r.satisfiers) {
        lines.push(
          `               ${doc(s.title, s.path)}  ${s.type ? w(s.type) : "(no type)"}${progress(s) === "" ? "" : `  ${progress(s)}`}${s.counted ? "" : "  (outside the milestone)"}`,
        );
      }
    }
  }
  const b = report.counts;
  lines.push(
    "",
    `${plural(report.requirements.length, "requirement")}: ${b.uncovered} uncovered, ${b.open} open, ${b.covered} covered`,
  );
  if (report.scope !== null) {
    const work = report.scope.filter((i) => i.done !== null);
    const notDone = work.filter((i) => i.done === false);
    lines.push(
      "",
      markdown
        ? `## Work the milestone waits for (${notDone.length} not done of ${work.length})`
        : `Work the milestone waits for (${notDone.length} not done of ${work.length})`,
      "",
    );
    if (work.length === 0) {
      lines.push(`${markdown ? "" : "  "}No tasks or milestones.`);
    } else if (markdown) {
      lines.push("| Work | State | Owner | Due |", "|---|---|---|---|");
      for (const i of work) {
        lines.push(
          `| ${doc(i.title, i.path, true)} | ${scopeState(i)} | ${w(i.owner ?? "")} | ${w(i.due ?? "")}${i.late ? " (after the milestone)" : ""} |`,
        );
      }
    } else {
      for (const i of work) {
        lines.push(
          `  ${i.done ? "done    " : "not done"}  ${doc(i.title, i.path)}${i.done ? "" : `  ${scopeState(i)}`}${i.owner ? `  ${w(i.owner)}` : ""}${i.due ? `  due ${w(i.due)}` : ""}${i.late ? " (after the milestone)" : ""}`,
        );
      }
    }
  }
  return lines.join("\n");
}

export const coverageCommand: Command = {
  name: "coverage",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "backlog", "link-base", "type", "milestone", "done"],
  run: runCoverage,
};
