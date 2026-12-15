import { bundleTimeZone } from "../../config";
import { buildGraph } from "../../graph";
import type { HealthFinding } from "../../health";
import { health } from "../../health";
import { planKept } from "../../health-kept";
import { healthToJson, plural, pushWriteTail } from "../../output";
import { proposeFiles } from "../../propose";
import { withRefused } from "../../refusal";
import {
  atOption,
  type Command,
  type Context,
  failure,
  openBundle,
  pickFormat,
  readerFor,
  UsageError,
  writeChanges,
} from "../shared";

export async function runHealth(context: Context): Promise<number> {
  const { bundleDir, values } = context;
  const format = pickFormat(values.format, ["text", "json"]);
  const keep = values.keep ?? [];
  const unkeep = values.unkeep ?? [];
  if (keep.length > 0 || unkeep.length > 0) return runKept(context);
  // What only --keep and --unkeep take.
  const writing = (["reason", "by", "at", "write"] as const).find(
    (k) => values[k] !== undefined,
  );
  if (writing !== undefined) {
    throw new UsageError(`--${writing} needs --keep or --unkeep`);
  }
  const bundle = await openBundle(bundleDir);
  const findings = health(bundle, buildGraph(bundle));
  console.log(
    format === "json"
      ? JSON.stringify(healthToJson(findings), null, 2)
      : formatHealth(findings),
  );
  return 0;
}

// health --keep and --unkeep (ADR-106): records that a person keeps a
// suggestion, or removes the record. One at a time, so the reason goes
// with the suggestion it is for.
async function runKept({ bundleDir, values }: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const keep = values.keep ?? [];
  const unkeep = values.unkeep ?? [];
  if (keep.length + unkeep.length > 1) {
    throw new UsageError(
      "give one --keep or one --unkeep at a time, each with its own reason",
    );
  }
  const spec = keep[0] ?? unkeep[0] ?? "";
  const reason = values.reason?.trim();
  if (keep.length > 0 && (reason === undefined || reason === "")) {
    throw new UsageError(
      "--keep needs --reason: why the suggestion is kept, in the words of the person who decided",
    );
  }
  if (unkeep.length > 0 && values.reason !== undefined) {
    throw new UsageError("--unkeep takes no --reason");
  }
  if (values.by === undefined || values.by.trim() === "") {
    throw new UsageError(
      "--keep and --unkeep need --by: who decided, such as human:sato",
    );
  }
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const findings = health(bundle, buildGraph(bundle));
  const change = planKept(
    bundle,
    findings,
    readerFor(bundle.root),
    { by: values.by, at },
    {
      spec,
      reason: keep.length > 0 ? (reason ?? "") : null,
      given: values.at !== undefined,
    },
  );
  if ("error" in change) throw failure(change);
  const proposed = proposeFiles(bundle, [change]);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  const outcome = await writeChanges(
    bundle,
    [change],
    values.write ?? false,
    errors,
    "the change",
  );
  const written = outcome.written.length > 0;
  const { writeError, refused } = outcome;
  const diff = proposed.proposals[0]?.diff ?? "";
  if (format === "json") {
    console.log(
      JSON.stringify(
        withRefused(
          {
            path: change.path,
            record: change.record,
            action: change.action,
            kept: change.kept,
            diff,
            newIssues: proposed.newIssues,
            errors,
            written,
            writeError,
          },
          refused,
        ),
        null,
        2,
      ),
    );
  } else {
    const state = written
      ? "written"
      : values.write
        ? "not written"
        : errors
          ? "not written; fix the errors first"
          : "not written; --write applies it";
    const k = change.kept;
    const named = k.kind === undefined ? k.code : `${k.code} ${k.kind} ${k.to}`;
    const lines = [
      `${change.path}  ${change.record}  (${state})`,
      "",
      change.action === "keep"
        ? `  kept     ${named}: ${k.reason}`
        : `  removed  kept ${named}`,
      "",
    ];
    if (!written) lines.push(...diff.split("\n").map((l) => `    ${l}`), "");
    pushWriteTail(lines, proposed.newIssues, writeError);
    console.log(lines.join("\n").trimEnd());
  }
  return errors || writeError !== null ? 1 : 0;
}

// The suggestions to decide on first, then those a person kept, with the
// reason they gave (ADR-106).
export function formatHealth(findings: HealthFinding[]): string {
  const line = (f: HealthFinding) => {
    const location = f.line === undefined ? f.file : `${f.file}:${f.line}`;
    return `${location}  ${f.message}  [${f.code}]`;
  };
  const kept = findings.filter(
    (f) => f.kept !== undefined && f.code !== "unmatched-kept",
  );
  const open = findings.filter((f) => !kept.includes(f));
  const lines = open.map(line);
  if (kept.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("Kept:");
    for (const f of kept) {
      lines.push(
        line(f),
        `    kept by ${f.kept?.by} at ${f.kept?.at}: ${f.kept?.reason}`,
      );
    }
    lines.push("");
  }
  lines.push(
    kept.length === 0
      ? plural(open.length, "finding")
      : `${plural(open.length, "finding")}, ${kept.length} kept`,
  );
  return lines.join("\n");
}

export const healthCommand: Command = {
  name: "health",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "keep", "unkeep", "reason", "by", "at", "write"],
  run: runHealth,
};
