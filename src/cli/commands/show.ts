import { findConcept } from "../../core/impact";
import { effectLines } from "../../output";
import type {
  Candidate,
  CompetingShown,
  Settling,
} from "../../records/competing";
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
    if (is.alsoCancelled) {
      lines.push("  cancelled    by a person too: both hold");
    }
  }
  for (const c of shown.competing ?? []) lines.push("", ...competingText(c));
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

const standing = (d: Candidate): string => {
  if (d.phase !== "retired") return d.phase ?? "unknown";
  const by = d.replacedBy.join(" and ");
  return `${d.phase}: ${d.reason}${by === "" ? "" : ` by ${by}`}`;
};

// Each decision with the same items in the same order.
function competingText(c: CompetingShown): string[] {
  const none = "not recorded";
  const settling = (what: string, s: Settling, now = "") => [
    s.problem === null
      ? `    ${what}, run in this order:`
      : `    ${what}: not as it is now: ${s.problem}`,
    ...s.commands.map((command) => `      ${command}`),
    ...(s.effects === null
      ? []
      : [
          "    once the revokes are done, that leaves:",
          ...[
            ...s.kept.map(
              (p) =>
                `  ${"keeps".padEnd(12)} ${p}${s.inEffect ? "" : s.inEffect === null ? ", and whether it is in effect cannot be told (validate tells why)" : `, which is not in effect (${now})`}`,
            ),
            ...s.revoked.map((p) => `  ${"revokes".padEnd(12)} ${p}`),
            ...effectLines(s.effects),
            ...s.reopens.map(
              (r) =>
                `  ${"reopens".padEnd(12)} ${r.of}, ${r.kind === "replaces-revoked" ? `which was revoked, and is replaced by ${r.candidates.join(" and ")} all the same: validate fails until that is settled` : `about which ${r.candidates.join(" and ")} compete again: validate fails until one is chosen`}`,
            ),
          ].map((l) => `    ${l}`),
        ]),
  ];
  return [
    "Competing decisions",
    c.kind === "replaced-twice"
      ? `  ${c.of} is replaced by more than one document.`
      : `  ${c.of} was revoked, and is replaced all the same.`,
    "  Which one holds is for whoever decides to say; they are listed by path.",
    ...c.candidates.flatMap((d) => [
      "",
      `  ${d.path}`,
      `    now        ${standing(d)}`,
      `    title      ${d.title ?? none}`,
      `    decision   ${d.decision_state ?? none}`,
      `    recorded   ${d.by ?? none}, ${d.at ?? none}`,
      `    agreed by  ${d.agreed_by ?? none}`,
      `    agreed at  ${d.agreed_at ?? none}`,
      `    basis      ${d.basis ?? none}`,
      ...settling(
        c.kind === "replaced-twice"
          ? "to keep it"
          : "to decide the same in a new document",
        d.toKeep,
        standing(d),
      ),
    ]),
    ...(c.toKeepNone === undefined
      ? []
      : ["", "  None of them", ...settling("to keep none", c.toKeepNone)]),
  ];
}

export const showCommand: Command = {
  name: "show",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format"],
  run: runShow,
};
