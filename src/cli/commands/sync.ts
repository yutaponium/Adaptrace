import { posix, sep } from "node:path";
import pkg from "../../../package.json";
import type { SyncAction, SyncPlan } from "../../backlog";
import {
  applySync,
  type Direction,
  planSync,
  resolveTaskSides,
} from "../../backlog";
import { loadBacklog } from "../../backlog-files";
import { serialize } from "../../backlog-yaml";
import { entryCheck } from "../../conformance";
import { plural, syncToJson } from "../../output";
import { proposeFiles } from "../../propose";
import { type Refusal, refusal, withRefused } from "../../refusal";
import { changedSince } from "../../write-check";
import {
  type Command,
  type Context,
  changedRefusal,
  DEFAULT_BACKLOG,
  failure,
  isDirectory,
  openBundle,
  pickFormat,
  pickOption,
  UsageError,
} from "../shared";

export async function runSync({ bundleDir, values }: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const direction = pickOption("--direction", values.direction, [
    "both",
    "import",
    "export",
  ]);
  // --resolve <side> for every conflict, or <task>=<side> for one task
  // (a bundle path or a Backlog.md id); it may be given several times.
  type Side = "adaptrace" | "backlog";
  let resolveAll: Side | undefined;
  const entries: [string, Side][] = [];
  for (const raw of values.resolve ?? []) {
    const value = raw.trim();
    const eq = value.lastIndexOf("=");
    if (eq === -1) {
      const side = pickOption("--resolve", value, [
        "adaptrace",
        "backlog",
      ]) as Side;
      if (resolveAll !== undefined && resolveAll !== side) {
        throw new UsageError("--resolve <side> is given both ways");
      }
      resolveAll = side;
      continue;
    }
    const task = value.slice(0, eq).trim();
    const side = pickOption("--resolve", value.slice(eq + 1).trim(), [
      "adaptrace",
      "backlog",
    ]) as Side;
    if (task === "") throw new UsageError(`--resolve ${value}: no task`);
    entries.push([task, side]);
  }
  const bundle = await openBundle(bundleDir);
  const backlogDir = values.backlog ?? DEFAULT_BACKLOG;
  if (!(await isDirectory(backlogDir))) {
    throw new UsageError(`Backlog.md directory '${backlogDir}' not found`);
  }
  const backlog = await loadBacklog(backlogDir);
  // Each named task must be linked on both sides, with one side only:
  // a typo or a contradiction would otherwise go unnoticed.
  // A path may be written as ./tasks/a.md, /tasks/a.md or with the
  // bundle directory in front (.adaptrace/tasks/a.md).
  const bundlePrefix = `${posix.normalize(bundle.root.split(sep).join("/")).replace(/\/+$/, "")}/`;
  const keyOf = (task: string) => {
    const path = posix.normalize(task.split(sep).join("/"));
    const inBundle = path.startsWith(bundlePrefix)
      ? path.slice(bundlePrefix.length)
      : path;
    return inBundle.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
  };
  const resolveTasks = resolveTaskSides(
    bundle,
    backlog,
    entries.map(([task, side]) => [keyOf(task), side]),
  );
  if (!(resolveTasks instanceof Map)) {
    throw failure(resolveTasks);
  }
  // The entry check (ADR-082) on the bundle; each task that does not
  // follow the rules is left out of the plan.
  if (values.write) {
    const refused = entryCheck(bundle, []);
    if (refused !== null) throw failure(refused);
  }
  const plan = planSync(bundle, backlog, {
    direction: direction as Direction,
    resolve: resolveAll,
    resolveTasks,
    generatedBy: `adaptrace/${pkg.version}`,
  });
  // The errors the Adaptrace side would have after the sync, shown in the
  // preview too. Nothing is written with them, as the other commands that
  // write refuse it (change-has-errors). The whole sync is refused: the
  // tasks it leaves out are the ones that do not follow the rules, and
  // which task to leave out of an error such as a cycle is for a person.
  const own = plan.writes
    .filter((w) => w.side === "adaptrace")
    .map((w) => ({
      path: w.path,
      before: bundle.texts.get(w.path) ?? "",
      text: serialize(w.frontmatter, w.body, w.side),
    }));
  const errors = proposeFiles(bundle, own).newIssues.filter(
    (i) => i.severity === "error",
  );
  for (const i of errors) {
    plan.errors.push({
      path: i.file,
      message: `the sync would bring this error, and nothing is written: ${i.message}`,
    });
  }
  const write = values.write ?? false;
  // What refused the write (ADR-107): shown with the plan, as the other
  // commands show it.
  let refused: Refusal[] = [];
  if (write) {
    // Nothing is written if a file changed after it was read (ADR-105).
    const changed = [
      ...(await changedSince(
        bundle.root,
        plan.writes.filter((w) => w.side === "adaptrace").map((w) => w.path),
        bundle.texts,
      )),
      ...(
        await changedSince(
          backlogDir,
          plan.writes.filter((w) => w.side === "backlog").map((w) => w.path),
          backlog.texts,
        )
      ).map((p) => posix.join(backlogDir, p)),
    ];
    if (changed.length > 0) refused = changedRefusal(changed).refusals;
    else if (errors.length > 0) {
      const message = `the sync would have errors: ${errors
        .map((i) => `${i.file}: ${i.message}`)
        .join("; ")}`;
      refused = [refusal("change-has-errors", null, message)];
    } else await applySync(plan, bundle.root, backlogDir);
  }
  // Nothing was written: shown as a plan, with the refusal after it.
  const applied = write && refused.length === 0;
  console.log(
    format === "json"
      ? JSON.stringify(withRefused(syncToJson(plan, applied), refused), null, 2)
      : formatSync(plan, applied),
  );
  if (refused.length > 0) {
    console.error(`adaptrace: ${refused[0]?.message}`);
    return 1;
  }
  const problems = plan.actions.some((a) =>
    ["conflict", "missing", "unmapped-state", "duplicate-link"].includes(
      a.kind,
    ),
  );
  return problems || plan.errors.length > 0 ? 1 : 0;
}

const ACTION_LABELS: Record<SyncAction["kind"], string> = {
  "export-new": "create in Backlog.md",
  export: "update Backlog.md",
  "import-new": "create in Adaptrace",
  import: "update Adaptrace",
  link: "record as in sync",
  conflict: "CONFLICT (changed on both sides)",
  missing: "MISSING in Backlog.md",
  archived: "ARCHIVED in Backlog.md",
  "duplicate-link": "SKIPPED (backlog.id used twice)",
  pending: "PENDING (excluded by --direction)",
  "unmapped-state": "SKIPPED (state has no Backlog.md status)",
};

const CHANGE_KINDS: SyncAction["kind"][] = [
  "export-new",
  "export",
  "import-new",
  "import",
  "link",
];

export function formatSync(plan: SyncPlan, written: boolean): string {
  const lines: string[] = [];
  for (const a of plan.actions) {
    const label = ACTION_LABELS[a.kind].padEnd(22);
    if (a.kind === "missing") {
      lines.push(`${label} ${a.adaptrace}  (${a.id})`);
    } else if (a.kind === "unmapped-state") {
      lines.push(`${label} ${a.adaptrace}  state '${a.state}'`);
    } else if (a.kind === "archived") {
      lines.push(
        `${label} ${a.adaptrace} <-> ${a.backlogPath} (${a.id})${a.changed ? "  [changed in Adaptrace; not exported]" : ""}`,
      );
    } else if (a.kind === "duplicate-link") {
      lines.push(
        `${label} ${a.adaptrace}  (${a.id}, also ${a.others.join(", ")})`,
      );
    } else {
      const fields =
        "fields" in a && a.fields.length > 0
          ? `  [${a.fields.join(", ")}]`
          : "";
      lines.push(
        `${label} ${a.adaptrace} <-> ${a.backlogPath} (${a.id})${fields}`,
      );
    }
  }
  for (const e of plan.errors)
    lines.push(`error                  ${e.path}  ${e.message}`);
  const changes = plan.actions.filter((a) =>
    CHANGE_KINDS.includes(a.kind),
  ).length;
  const pending = plan.actions.filter((a) => a.kind === "pending").length;
  const archived = plan.actions.filter((a) => a.kind === "archived").length;
  const problems = plan.actions.length - changes - pending - archived;
  lines.push(
    `${plural(changes, "change")}, ${plural(problems, "problem")}, ${pending} pending, ${plan.inSync} in sync` +
      (archived > 0 ? `, ${archived} archived` : "") +
      (changes > 0 && !written
        ? ". Run again with --write to apply"
        : written
          ? ". Written"
          : ""),
  );
  return lines.join("\n");
}

export const syncCommand: Command = {
  name: "sync",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "backlog", "direction", "write", "resolve"],
  run: runSync,
};
