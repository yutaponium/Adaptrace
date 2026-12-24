import { findConcept } from "../../core/impact";
import { type Shown, showDocument } from "../../records/show";
import {
  type Command,
  type Context,
  openBundle,
  pickFormat,
  readerFor,
  UsageError,
} from "../shared";

export async function runShow({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("show needs a document");
  const bundle = await openBundle(bundleDir);
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const shown = showDocument(bundle, path, readerFor(bundle.root)(path));
  console.log(
    format === "json" ? JSON.stringify(shown, null, 2) : formatShow(shown),
  );
  return 0;
}

export function formatShow(shown: Shown): string {
  const { lifecycle: is } = shown;
  const lines = [shown.path, ""];
  if ("problem" in is) {
    lines.push(`  phase    unknown: ${is.problem.message}`);
  } else {
    lines.push(
      `  phase    ${is.phase}${is.reason === undefined ? "" : ` (${is.reason})`}`,
    );
    for (const p of is.replacedBy) lines.push(`  replaced by  ${p}`);
    for (const p of is.amendedBy) lines.push(`  amended by   ${p}`);
  }
  lines.push("", "Dependencies");
  for (const e of shown.outgoing) lines.push(`  ${e.kind} ${e.to}`);
  if (shown.outgoing.length === 0) lines.push("  none");
  lines.push("", "Depended on by");
  for (const e of shown.incoming) lines.push(`  ${e.from} ${e.kind}`);
  if (shown.incoming.length === 0) lines.push("  none");
  lines.push("", "Actions");
  for (const [name, a] of Object.entries(shown.actions)) {
    lines.push(`  ${name.padEnd(17)} ${a.verdict}`);
    for (const c of a.conditions) lines.push(`    if ${c}`);
    if (a.refusal !== undefined) lines.push(`    ${a.refusal.message}`);
  }
  return [...lines, "", shown.content.trimEnd()].join("\n");
}

export const showCommand: Command = {
  name: "show",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format"],
  run: runShow,
};
