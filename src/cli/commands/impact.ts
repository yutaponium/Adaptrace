import { compareWarning } from "../../checks/conformance";
import { buildGraph } from "../../core/graph";
import { lastUpdated } from "../../core/history";
import {
  type Affected,
  byReviewOrder,
  deprecatedNote,
  findConcept,
  type ImpactReport,
  impact,
  type Order,
} from "../../core/impact";
import { day, impactToJson, plural } from "../../output";
import {
  type Command,
  type Context,
  openBundle,
  pickFormat,
  pickOrder,
  UsageError,
  warn,
} from "../shared";

export async function runImpact({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const order = pickOrder(values.order);
  if (dir === undefined) throw new UsageError("impact needs a document");
  const bundle = await openBundle(bundleDir);
  const target = findConcept(bundle, dir);
  if (target === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const report = impact(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    target,
  );
  if (order === "review") report.affected = byReviewOrder(report.affected);
  for (const warning of [
    compareWarning(bundle.root),
    deprecatedNote(bundle, target),
  ]) {
    if (warning !== null) warn(warning);
  }
  console.log(
    format === "json"
      ? JSON.stringify(impactToJson(report), null, 2)
      : formatImpact(report, order),
  );
  return 0;
}

// Why it counts as changed against the document one step closer
// (ADR-092), in a few words.
function sinceNote(a: Affected): string {
  const since = a.against?.since;
  return since === "never"
    ? ` (never reviewed against ${a.edge.to})`
    : since === "dependency"
      ? ` (${a.edge.to} changed since its review)`
      : since === "content"
        ? ` (its content changed after its review against ${a.edge.to})`
        : "";
}

export function formatImpact(
  report: ImpactReport,
  order: Order = "depth",
): string {
  const lines = [`${report.target} was updated ${day(report.updated)}`];
  if (report.updated === null) {
    lines.push("Its update date is unknown, so every dependent needs review.");
  }
  const review = report.affected.filter((a) => a.needsReview).length;
  if (order === "review" && report.affected.length > 0) {
    const steps = report.affected.reduce((m, a) => Math.max(m, a.step), 0);
    lines.push("", `Review order, upstream first (${plural(steps, "step")})`);
    for (const a of byReviewOrder(report.affected)) {
      lines.push(
        `  ${String(a.step).padStart(String(steps).length)}  ${a.path}  ${a.depth === 1 ? a.edge.kind : `${a.edge.kind} -> ${a.edge.to}`}  updated ${day(a.updated)}${a.needsReview ? `  needs review${a.requested ? " (review requested)" : ""}${sinceNote(a)}` : ""}`,
      );
    }
    lines.push("", `${plural(review, "document")} to review`);
    return lines.join("\n");
  }
  const direct = report.affected.filter((a) => a.depth === 1);
  const indirect = report.affected.filter((a) => a.depth > 1);
  const row = (a: Affected, via: string) =>
    `  ${a.path}  ${via}  updated ${day(a.updated)}${a.needsReview ? `  needs review${a.requested ? " (review requested)" : ""}${sinceNote(a)}` : ""}`;
  if (report.affected.length === 0) {
    lines.push("", "No documents depend on it.");
  }
  if (direct.length > 0) {
    lines.push("", `Direct (${direct.length})`);
    for (const a of direct) lines.push(row(a, a.edge.kind));
  }
  if (indirect.length > 0) {
    lines.push("", `Indirect (${indirect.length})`);
    for (const a of indirect)
      lines.push(row(a, `${a.edge.kind} -> ${a.edge.to}`));
  }
  lines.push("", `${plural(review, "document")} to review`);
  return lines.join("\n");
}

export const impactCommand: Command = {
  name: "impact",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "order"],
  run: runImpact,
};
