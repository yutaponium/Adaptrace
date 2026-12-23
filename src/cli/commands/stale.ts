import { compareWarning } from "../../checks/conformance";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import { type StaleReason, type StaleReport, stale } from "../../core/impact";
import { resourceStates } from "../../core/resource";
import type { Version } from "../../core/version";
import { day, plural, staleToJson } from "../../output";
import {
  type Command,
  type Context,
  doneStates,
  openBundle,
  pickFormat,
  warn,
} from "../shared";

export async function runStale({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const done = await doneStates(values.done, values.backlog);
  const bundle = await openBundle(bundleDir);
  const report = stale(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    new Date(),
    resourceStates(bundle),
    done,
  );
  const warning = compareWarning(bundle.root);
  if (warning !== null) warn(warning);
  console.log(
    format === "json"
      ? JSON.stringify(staleToJson(report), null, 2)
      : formatStale(report),
  );
  return 0;
}

export function formatStale(report: StaleReport): string {
  const lines: string[] = [];
  // Open documents first, then finished ones (ADR-063): a change upstream
  // may mean reopening them, but they are not work in progress.
  const open = report.stale.filter((d) => !d.done);
  const done = report.stale.filter((d) => d.done);
  for (const doc of [...open, ...done]) {
    if (doc === done[0]) {
      lines.push(
        "Done (state is a done value): reopen only if the change needs it",
      );
    }
    lines.push(`${doc.path}  updated ${day(doc.updated)}`);
    for (const r of doc.reasons) {
      lines.push(
        r.kind === "expired"
          ? `  past stale_after (${r.staleAfterRaw})`
          : r.kind === "resource-changed"
            ? `  its file ${r.resource} changed (sha256 now ${r.current}, recorded ${r.recorded})`
            : r.kind === "resource-unrecorded"
              ? `  no sha256 recorded for its file ${r.resource} (now ${r.current})`
              : r.kind === "resource-missing"
                ? `  its file ${r.resource} is missing or not a readable file`
                : r.kind === "review-requested"
                  ? `  rewritten by ${r.requestedBy} at ${r.requestedAt}${r.because ? ` because of ${r.because}` : ""}, review requested`
                  : `  older than ${r.dependency} (${r.kinds?.join(", ")}, updated ${day(r.dependencyUpdated ?? null)})\n    ${sinceText(r)}`,
      );
    }
  }
  if (report.unknown.length > 0) {
    lines.push(
      `Update date unknown, not compared with dependencies: ${report.unknown.join(", ")}`,
    );
  }
  lines.push(
    `${plural(report.stale.length, "stale document")}${done.length > 0 ? ` (${done.length} done)` : ""}`,
  );
  return lines.join("\n");
}

// Why a dependency counts as changed (ADR-092), with the version the
// document was last reviewed against and the one now.
function sinceText(r: StaleReason): string {
  const v = (x: Version | null | undefined) =>
    x == null
      ? "-"
      : `${x.by} at ${x.at}${x.verified === true ? " (verified)" : ""}`;
  return r.since === "never"
    ? `never reviewed against it; its version now: ${v(r.version)}`
    : r.since === "content"
      ? `reviewed against its version now (${v(r.version)}), but for other content of this document: its content changed after that review, or the entry came from another branch`
      : `reviewed against ${v(r.reviewed)}; its version now: ${v(r.version)}`;
}

export const staleCommand: Command = {
  name: "stale",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "backlog", "done"],
  run: runStale,
};
