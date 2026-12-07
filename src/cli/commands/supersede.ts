import pkg from "../../../package.json";
import { findConcept } from "../../impact";

import { pushWriteTail, writeState } from "../../output";
import { proposeFiles } from "../../propose";
import type { SupersedePlan } from "../../supersede";
import { planSupersede } from "../../supersede";
import type { Issue } from "../../validate";
import {
  atOption,
  type Command,
  type Context,
  openBundle,
  pickFormat,
  readerFor,
  UsageError,
  writeChanges,
} from "../shared";

export async function runSupersede({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const newArg = rest[0];
  if (dir === undefined || newArg === undefined) {
    throw new UsageError("supersede needs the old and the new document");
  }
  const bundle = await openBundle(bundleDir);
  const found = (arg: string) => {
    const path = findConcept(bundle, arg);
    if (path === null) {
      throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
    }
    return path;
  };
  // The time written in the new document: --at, so that the preview and
  // the write agree, in the time zone the caller uses; or now in UTC.
  const at = atOption(values.at);
  const oldPath = found(dir);
  const newPath = found(newArg);
  // Only the documents it changes are read.
  const plan = planSupersede(bundle, oldPath, newPath, readerFor(bundle.root), {
    by: values.by ?? `adaptrace/${pkg.version}`,
    at,
    given: values.at !== undefined,
  });
  if ("error" in plan) throw new UsageError(plan.error);
  const set = proposeFiles(bundle, plan.changes);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const { written, writeError } = await writeChanges(
    bundle.root,
    plan.changes,
    values.write ?? false,
    errors,
  );
  const result = {
    plan,
    diffs: set.proposals.map((p) => p.diff),
    newIssues: set.newIssues,
    errors,
    written,
    writeError,
  };
  console.log(
    format === "json"
      ? JSON.stringify(supersedeToJson(result), null, 2)
      : formatSupersede(result, values.write ?? false, errors),
  );
  return errors || writeError !== null ? 1 : 0;
}

export interface SupersedeResult {
  plan: SupersedePlan;
  // One per change, in the same order.
  diffs: string[];
  newIssues: Issue[];
  // Whether the new issues include errors: then nothing is written.
  errors: boolean;
  written: string[];
  writeError: string | null;
}

export function supersedeToJson(result: SupersedeResult) {
  const { plan } = result;
  return {
    old: plan.old,
    new: plan.new,
    changes: plan.changes.map((c, n) => ({
      path: c.path,
      written: result.written.includes(c.path),
      relinked: c.relinked,
      inherited: c.inherited,
      notInherited: c.notInherited,
      dropped: c.dropped,
      addedSupersedes: c.addedSupersedes,
      deprecated: c.deprecated,
      stamped: c.stamped,
      requested: c.requested,
      requestAdded: c.requestAdded,
      diff: result.diffs[n] ?? "",
    })),
    review: plan.review,
    blocking: plan.blocking,
    waiting: plan.waiting,
    requests: plan.requests,
    unreadable: plan.unreadable,
    newIssues: result.newIssues,
    errors: result.errors,
    writeError: result.writeError,
  };
}

export function formatSupersede(
  result: SupersedeResult,
  write: boolean,
  errors: boolean,
): string {
  const { plan } = result;
  const all = plan.changes.length;
  const state = writeState(result.written.length, all, write, errors);
  const lines =
    all === 0
      ? [
          `${plan.new} already supersedes ${plan.old}, and no live document depends on, is derived from, satisfies or blocks ${plan.old}. Nothing to change.`,
          "",
        ]
      : [`${plan.new} supersedes ${plan.old}  (${state})`, ""];
  plan.changes.forEach((c, n) => {
    const done = result.written.includes(c.path) ? "  (written)" : "";
    lines.push(`${c.path}${done}`);
    if (c.addedSupersedes) lines.push(`  supersedes /${plan.old}`);
    if (c.stamped !== null) {
      lines.push(`  generated.at: ${c.stamped}, as it takes over the role`);
    }
    for (const i of c.inherited) {
      lines.push(`  takes over ${i.key} ${i.to}`);
    }
    for (const m of c.notInherited) {
      const why =
        m.reason === "deprecated"
          ? "it is deprecated"
          : m.reason === "invalid"
            ? "not a path or a list of paths"
            : "not a document in the bundle";
      lines.push(`  does not take over ${m.key} ${m.from} (${why})`);
    }
    for (const d of c.dropped) {
      lines.push(
        `  drops ${d.key} ${d.from} (supersedes records the link now)`,
      );
    }
    if (c.deprecated) lines.push("  status: deprecated");
    for (const r of c.relinked) {
      lines.push(`  ${r.key}: ${r.from} -> ${r.to}`);
    }
    if (c.requested !== null) {
      lines.push(
        `  review_requested: ${c.requested}${c.requestAdded ? "" : " (requested already)"}`,
      );
    }
    // The diffs not written yet: also when a write was refused or failed.
    if (!result.written.includes(c.path)) {
      lines.push(...(result.diffs[n] ?? "").split("\n").map((l) => `    ${l}`));
    }
    lines.push("");
  });
  if (plan.review.length > 0) {
    lines.push(
      `To review: written for ${plan.old}, now pointing at ${plan.new}. Each gets review_requested, so stale lists it until the request is settled. Review each, then settle it with adaptrace settle (--changed when the body changed; a status: draft document after it is approved), or mark the work no longer needed as deprecated`,
      ...plan.review.map((p) => `  ${p}`),
      "",
    );
  }
  if (plan.blocking.length > 0) {
    lines.push(
      `Already blocking ${plan.new}: moved by an earlier run (stale lists them by their review request), or written for it`,
      ...plan.blocking.map((p) => `  ${p}`),
      "",
    );
  }
  if (plan.waiting.length > 0) {
    lines.push(
      `Waiting for ${plan.new}: what ${plan.old} blocked (stale does not list them). Check that they are still needed`,
      ...plan.waiting.map((p) => `  ${p}`),
      "",
    );
  }
  if (plan.requests.length > 0) {
    lines.push(
      `Change requests that name ${plan.old} in changes (left as they are; decide them by hand)`,
      ...plan.requests.map((p) => `  ${p}`),
      "",
    );
  }
  if (plan.unreadable.length > 0) {
    lines.push(
      `Not checked: the frontmatter cannot be read. Check by hand whether they point at ${plan.old}`,
      ...plan.unreadable.map((p) => `  ${p}`),
      "",
    );
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const supersedeCommand: Command = {
  name: "supersede",
  takesDocument: true,
  extraPositionals: 1,
  options: ["format", "at", "write", "by"],
  run: runSupersede,
};
