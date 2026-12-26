import type { ProgressReport } from "./analysis/progress";
import type { UnrecordedReport } from "./analysis/unrecorded";
import type { SyncPlan } from "./backlog/backlog";
import type { HealthFinding } from "./checks/health-shape";
import type { Issue } from "./checks/validate";
import type { Bundle } from "./core/bundle";
import type { Graph } from "./core/graph";
import type { Updated } from "./core/history";
import type { ImpactReport, StaleReport } from "./core/impact";
import { untold } from "./core/lifecycle";
import type { Against, CompetingFor } from "./core/look";
import { type States, statesIn } from "./core/state";
import { code, escapeMarkdown } from "./core/text";
import type { AssessContext } from "./llm/assess";
import type { Assessment } from "./llm/llm";
import type { DecideChange } from "./records/decide";
import type { Effects } from "./records/effects";
import type { FinalizeChange } from "./records/finalize";
import type { LinkChange } from "./records/link";
import type { MigratePlan } from "./records/migrate";
import type { ReviewChange } from "./records/review";
import type { RevokeChange } from "./records/revoke";
import type { StampPlan } from "./records/stamp";

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function title(bundle: Bundle, path: string): string {
  const t = bundle.concepts.get(path)?.frontmatter.title;
  return typeof t === "string" && t !== "" ? t : path;
}

export function graphToJson(bundle: Bundle, graph: Graph, references: boolean) {
  const edges = graph.edges.filter(
    (e) => references || e.kind !== "references",
  );
  return {
    nodes: [...bundle.concepts.values()].map((c) => ({
      path: c.path,
      id: c.id,
      type: c.frontmatter.type ?? null,
      title: title(bundle, c.path),
      status: c.frontmatter.status ?? "stable",
      ...statesIn(c.frontmatter),
    })),
    edges: edges.map(({ from, to, kind }) => ({ from, to, kind })),
    backlinks: Object.fromEntries(
      [...graph.backlinks]
        .map(
          ([to, incoming]) =>
            [
              to,
              incoming
                .filter((e) => references || e.kind !== "references")
                .map(({ from, kind }) => ({ from, kind })),
            ] as const,
        )
        .filter(([, incoming]) => incoming.length > 0),
    ),
  };
}

export function day(updated: Updated | null): string {
  if (updated === null) return "unknown";
  const reviewed = updated.reviewed
    ? `, reviewed ${updated.reviewed.raw} (verified.at)`
    : "";
  return `${updated.raw} (${updated.source})${reviewed}`;
}

function updatedJson(updated: Updated | null | undefined) {
  return updated
    ? {
        at: updated.raw,
        utc: updated.at.toISOString(),
        source: updated.source,
        // A later review that needed no change (verified.at), or none.
        reviewed: updated.reviewed
          ? {
              at: updated.reviewed.raw,
              utc: updated.reviewed.at.toISOString(),
            }
          : null,
      }
    : null;
}

// The states of a document in words: one, or both when it has both.
export function stateWords(s: States): string {
  const { work_state: work, decision_state: decision } = s;
  return work && decision
    ? `${work}, decision ${decision}`
    : (work ?? decision ?? "");
}

// How a dependency stands (againstOf), in the outputs of impact, stale and
// assess alike; null for what is not compared or cannot be told.
function againstJson(a: Against | null) {
  return {
    to: a?.to ?? null,
    version: a?.version ?? null,
    reviewedVersion: a?.reviewed ?? null,
    since: a?.since ?? null,
    ...(a?.provisional ? { provisional: true } : {}),
  };
}

export function impactToJson(report: ImpactReport) {
  return {
    target: report.target,
    updated: updatedJson(report.updated),
    affected: report.affected.map((a) => ({
      path: a.path,
      kind: a.edge.kind,
      via: a.edge.to,
      depth: a.depth,
      step: a.step,
      updated: updatedJson(a.updated),
      needsReview: a.needsReview,
      requested: a.requested,
      ...againstJson(a.against),
    })),
    unknown: report.unknown,
    competing: report.competing,
  };
}

// What differs in a dependency since the last review of a document, in words.
export function sinceWords(
  a: Pick<Against, "target" | "to" | "since" | "provisional">,
): string {
  const words = a.since
    .map(
      (s) =>
        ({
          never: "never reviewed against it",
          content:
            "its own content changed after that review, or the entry came from another branch",
          version: "its meaning changed",
          standing: "it was retired, rejected or put in effect again",
          amended: "what amends it changed",
          target:
            a.to === a.target
              ? "it is itself in effect again"
              : a.provisional
                ? "it was replaced"
                : `it leads to ${a.to} now`,
        })[s],
    )
    .join("; ");
  return a.provisional
    ? `${words}; decisions compete about it, so where it leads is not settled (compared with ${a.to} until then)`
    : words;
}

// The decisions that compete about where a dependency leads, for the text of
// stale, impact and progress: all of them, and none as the right one.
export function competingLines(
  competing: readonly CompetingFor[],
  c: (text: string) => string = (t) => t,
): string[] {
  if (competing.length === 0) return [];
  return [
    "Decisions compete, so where these lead is not settled (compare them with adaptrace show):",
    ...competing
      .map(
        (x) =>
          `${x.kind === "replaced-twice" ? `${c(x.of)} is replaced by ${x.candidates.map(c).join(" and ")}` : `${c(x.of)} was revoked, and is replaced by ${x.candidates.map(c).join(" and ")} all the same`}${x.dependents.length === 0 ? "" : `; what rests on it: ${x.dependents.map(c).join(", ")}`}`,
      )
      .map((l) => `  ${l}`),
  ];
}

export function healthToJson(findings: HealthFinding[]) {
  return findings.map((f) => ({
    code: f.code,
    file: f.file,
    ...(f.line === undefined ? {} : { line: f.line }),
    message: f.message,
    ...(f.edge === undefined ? {} : { kind: f.edge.kind, to: f.edge.to }),
    ...(f.leadsTo === undefined ? {} : { leadsTo: f.leadsTo }),
    ...(f.via === undefined
      ? {}
      : { via: f.via.map(({ from, to, kind }) => ({ from, to, kind })) }),
    ...(f.kept === undefined ? {} : { kept: f.kept }),
  }));
}

export function staleToJson(report: StaleReport) {
  return {
    stale: report.stale.map((d) => ({
      path: d.path,
      updated: updatedJson(d.updated),
      done: d.done,
      reasons: d.reasons.map((r) =>
        r.kind === "expired"
          ? { kind: r.kind, staleAfter: r.staleAfterRaw }
          : r.kind === "resource-changed" ||
              r.kind === "resource-unrecorded" ||
              r.kind === "resource-missing"
            ? {
                kind: r.kind,
                resource: r.resource,
                ...(r.recorded === undefined ? {} : { recorded: r.recorded }),
                ...(r.current === undefined ? {} : { current: r.current }),
              }
            : r.kind === "review-requested"
              ? {
                  kind: r.kind,
                  by: r.requestedBy,
                  at: r.requestedAt,
                  because: r.because ?? null,
                }
              : {
                  kind: r.kind,
                  dependency: r.dependency,
                  via: r.kinds,
                  dependencyUpdated: updatedJson(r.dependencyUpdated),
                  to: r.to ?? null,
                  version: r.version ?? null,
                  reviewedVersion: r.reviewed ?? null,
                  since: r.since ?? null,
                  ...(r.provisional ? { provisional: true } : {}),
                },
      ),
    })),
    unknown: report.unknown,
    competing: report.competing,
  };
}

export function syncToJson(plan: SyncPlan, written: boolean) {
  return {
    written,
    inSync: plan.inSync,
    statuses: plan.statuses,
    actions: plan.actions,
    errors: plan.errors,
  };
}

// A document in Markdown that is pasted elsewhere: its title with the path as
// code, since a link relative to the bundle would break; or, with
// `linkBase`, a link to `linkBase` + path.
// In a table cell (`table`), a "|" in the path is escaped too: GFM splits
// cells on it even inside code.
export function docLink(
  title: string,
  path: string,
  linkBase?: string,
  table = false,
): string {
  if (linkBase === undefined) {
    const shown = code(path);
    return `${escapeMarkdown(title)} (${table ? shown.replace(/\|/g, "\\|") : shown})`;
  }
  const url = `${linkBase.replace(/\/*$/, "/")}${path.split("/").map(encodeURIComponent).join("/")}`;
  return `[${escapeMarkdown(title)}](${url})`;
}

export function indent(text: string, prefix: string): string[] {
  return text
    .replace(/\n$/, "")
    .split("\n")
    .map((l) => `${prefix}${l}`);
}

// The documents whose phase cannot be told (ADR-145), beside a result that
// may take them for ones in use: a line for each reason.
export function untoldLines(bundle: Bundle): string[] {
  const by = new Map<string, string[]>();
  for (const { path, reason } of untold(bundle)) {
    by.set(reason, [...(by.get(reason) ?? []), path]);
  }
  return [...by].map(([reason, paths]) => {
    const some =
      paths.length > 3
        ? `${paths.slice(0, 3).join(", ")} and ${paths.length - 3} more`
        : paths.join(", ");
    return `whether these are retired cannot be told, so this result may be wrong for them: ${some}: ${reason}`;
  });
}

export function assessToJson(
  ctx: AssessContext,
  assessments: Assessment[] | null,
) {
  return {
    target: ctx.target,
    updated: updatedJson(ctx.updated),
    items: ctx.items.map((item, i) => ({
      path: item.path,
      kinds: item.kinds,
      updated: updatedJson(item.updated),
      needsReview: item.needsReview,
      requested: item.requested,
      ...againstJson(item.against),
      baseline: item.baseline,
      change: item.change,
      // What it names, where that leads, whether that is in effect, and what
      // replaced or amends it.
      shown: item.shown,
      related: item.related.map(({ path, relation, of, standing }) => ({
        path,
        relation,
        of,
        standing,
      })),
      // Why a person decides, and no LLM is asked; null when one can judge.
      askPerson: item.askPerson,
      // True when the target had not changed, by its version and in git,
      // with no review request: nothing to review, so no LLM is asked and
      // nothing is proposed (ADR-101).
      unchanged: item.unchanged,
      ...(assessments === null
        ? {}
        : {
            judgment: assessments[i]?.judgment ?? null,
            ...(assessments[i]?.error ? { error: assessments[i]?.error } : {}),
            ...(assessments[i]?.withheld
              ? { withheld: assessments[i]?.withheld }
              : {}),
            proposal: assessments[i]?.proposal ?? null,
          }),
    })),
  };
}

export function counts(record: Record<string, number>): string {
  const entries = Object.entries(record);
  return entries.length === 0
    ? "none"
    : entries.map(([k, n]) => `${k} ${n}`).join(", ");
}

export function progressToJson(report: ProgressReport) {
  const { baseline } = report;
  return {
    ...report,
    baseline: baseline
      ? {
          at: baseline.raw,
          utc: baseline.at.toISOString(),
          source: baseline.source,
        }
      : null,
    items: report.items.map((i) => ({ ...i, updated: updatedJson(i.updated) })),
  };
}

// Columns as wide as a terminal shows them: East Asian wide and fullwidth
// characters take two cells.
export function cells(text: string): number {
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    // Combining marks and zero-width characters take no cell.
    if (/\p{M}/u.test(ch) || c === 0x200b || c === 0x200d || c === 0xfe0f) {
      continue;
    }
    n +=
      (c >= 0x1100 && c <= 0x115f) ||
      (c >= 0x2e80 && c <= 0xa4cf) ||
      (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xfe30 && c <= 0xfe4f) ||
      (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6) ||
      (c >= 0x20000 && c <= 0x3fffd) ||
      // Emoji shown as emoji (✅, ⚡); text symbols such as ✓ stay narrow.
      /\p{Emoji_Presentation}/u.test(ch)
        ? 2
        : 1;
  }
  return n;
}

// The state of a planned write of `all` files, `written` of them written.
export function writeState(
  written: number,
  all: number,
  write: boolean,
  errors: boolean,
): string {
  if (written === all) return "written";
  if (written > 0) return `${written} of ${all} written`;
  if (write) return "not written";
  return errors
    ? "not written; fix the errors first"
    : `not written; --write applies ${all === 1 ? "it" : "them"}`;
}

// The issues a planned write would cause, and why it was not written.
export function pushWriteTail(
  lines: string[],
  newIssues: Issue[],
  writeError: string | null,
): void {
  if (newIssues.length > 0) {
    lines.push(
      "New issues",
      ...newIssues.map(
        (i) => `  ${i.severity.padEnd(7)} ${i.file}  ${i.message}  [${i.code}]`,
      ),
      "",
    );
  }
  if (writeError !== null) lines.push(`Not written: ${writeError}`);
}

// The JSON of stamp, link and review: shared by the CLI and the
// MCP propose_* tools (ADR-076), so that both report the same.
export interface StampResult {
  plan: StampPlan;
  // One per change, in the same order.
  diffs: string[];
  newIssues: Issue[];
  errors: boolean;
  written: string[];
  writeError: string | null;
  // The SHA-256 of what the record was planned from (ADR-130). The CLI's
  // stamp tells it; MCP has no write to give it back to.
  readSha256?: string;
}

export function stampToJson(result: StampResult) {
  return {
    changes: result.plan.changes.map((c, n) => ({
      path: c.path,
      record: c.record,
      written: result.written.includes(c.path),
      diff: result.diffs[n] ?? "",
      ...(c.confirm === undefined ? {} : { confirm: c.confirm }),
    })),
    skipped: result.plan.skipped,
    ...(result.readSha256 === undefined
      ? {}
      : { readSha256: result.readSha256 }),
    newIssues: result.newIssues,
    errors: result.errors,
    writeError: result.writeError,
  };
}

export interface LinkChangeResult {
  command: "link" | "review";
  change: LinkChange | ReviewChange;
  diff: string;
  newIssues: Issue[];
  errors: boolean;
  written: boolean;
  writeError: string | null;
}

export function linkChangeToJson(result: LinkChangeResult) {
  const c = result.change;
  return {
    path: c.path,
    record: c.record,
    ...("added" in c
      ? {
          added: c.added,
          removed: c.removed,
          deduped: c.deduped,
          dropped: c.dropped,
          unreviewed: c.unreviewed,
          confirm: c.confirm,
        }
      : { settled: c.settled, kept: c.kept }),
    ...("recorded" in c ? { recorded: c.recorded, unread: c.unread } : {}),
    written: result.written,
    diff: result.diff,
    newIssues: result.newIssues,
    errors: result.errors,
    writeError: result.writeError,
  };
}

// decide's result, for the CLI and the MCP tool alike.
export interface DecideResult {
  change: DecideChange;
  diff: string;
  newIssues: Issue[];
  errors: boolean;
  written: boolean;
  writeError: string | null;
  // Not from the tools, which write nothing.
  readSha256?: string;
}

export function decideToJson({ change, ...result }: DecideResult) {
  return {
    path: change.path,
    decision_state: change.decision.state,
    decision: change.decision,
    confirm: change.confirm,
    ...result,
  };
}

// What finalize and revoke have in common in their results, for the CLI and
// the MCP tools alike.
export interface SettledResult {
  // Of the document itself, then of each copy.
  diffs: string[];
  newIssues: Issue[];
  errors: boolean;
  written: readonly string[];
  writeError: string | null;
  // Not from the tools, which write nothing.
  readSha256?: string;
}
export interface FinalizeResult extends SettledResult {
  change: FinalizeChange;
}
export interface RevokeResult extends SettledResult {
  change: RevokeChange;
}
type Settled = Pick<RevokeChange, "path" | "copies" | "confirm">;

// The copies a write did not get to: what was written holds without them.
function copiesLeft(
  { path, copies }: Settled,
  written: readonly string[],
): string[] {
  return written.includes(path)
    ? copies.map((c) => c.path).filter((p) => !written.includes(p))
    : [];
}

function settledJson({
  change,
  diffs,
  ...result
}: SettledResult & { change: Settled }) {
  const { path, copies, confirm } = change;
  const { newIssues, errors, readSha256, written, writeError } = result;
  return {
    copies: copies.map((c, i) => ({ path: c.path, diff: diffs[i + 1] ?? "" })),
    confirm,
    diff: diffs[0] ?? "",
    newIssues,
    errors,
    ...(readSha256 === undefined ? {} : { readSha256 }),
    written: written.includes(path),
    writeError,
    copiesLeft: copiesLeft(change, written),
  };
}

export function finalizeToJson(result: FinalizeResult) {
  const { change } = result;
  return {
    path: change.path,
    finalized: change.finalized,
    ...(change.decisionState === null
      ? {}
      : { decision_state: change.decisionState }),
    effects: change.effects,
    leftOut: change.leftOut,
    proposals: change.proposals,
    ...settledJson(result),
  };
}

export function revokeToJson(result: RevokeResult) {
  const { path, revoked, effects, named } = result.change;
  return { path, revoked, effects, named, ...settledJson(result) };
}

// The end of the text of finalize and revoke: the changes until they are
// written, and what came of the write. `is` is what the document is by it.
export function settledTail(
  { change, diffs, ...result }: SettledResult & { change: Settled },
  is: "finalized" | "revoked",
): string[] {
  const { newIssues, written, writeError } = result;
  const lines = written.includes(change.path)
    ? []
    : diffs.flatMap((diff) => [...indent(diff, "    "), ""]);
  const left = copiesLeft(change, written);
  pushWriteTail(lines, newIssues, left.length > 0 ? null : writeError);
  if (left.length > 0) {
    // Not to be run again: it is done.
    lines.push(
      `${change.path} is ${is}, and what that does is in effect. Only the copies in ${left.join(", ")} were not written (${writeError}): the next command that writes each puts them right`,
    );
  }
  return lines;
}

// What a write does to the other documents, a line for each.
export function effectLines(effects: Effects): string[] {
  const line = (what: string, rest: string) => `  ${what.padEnd(12)} ${rest}`;
  return [
    ...effects.retired.map((r) => line("retires", `${r.path}  (${r.reason})`)),
    ...effects.restored.map((r) => line("restores", `${r.path}  (${r.phase})`)),
    ...effects.cancelledAgain.map((p) => line("cancelled", p)),
    ...effects.amended.map((p) => line("amends", p)),
    ...effects.noLongerAmended.map((p) => line("amends no more", p)),
    ...effects.toReview.map((r) =>
      line("to review", `${r.path}  (${r.dependencies.join(", ")})`),
    ),
  ];
}

// migrate's result, for the CLI and the MCP tool alike.
export interface MigrateResult {
  plan: MigratePlan;
  diffs: string[];
  newIssues: Issue[];
  written: string[];
  writeError: string | null;
}

export function migrateToJson(result: MigrateResult): Record<string, unknown> {
  const { plan } = result;
  return {
    from: plan.from,
    to: plan.to,
    documents: plan.changes.map((c) => ({
      path: c.path,
      steps: c.steps,
      written: result.written.includes(c.path),
    })),
    config:
      plan.config === null
        ? null
        : {
            path: plan.config.path,
            raised: plan.config.raised ?? false,
            written: result.written.includes(plan.config.path),
          },
    notes: plan.notes,
    remaining: plan.remaining,
    // As the other commands: only when it is refused (ADR-107).
    ...(plan.refused.length > 0 ? { refused: plan.refused } : {}),
    confirm: plan.confirm,
    next: plan.next,
    newIssues: result.newIssues,
    writeError: result.writeError,
  };
}

// The list of unrecorded files as --format json and the MCP tool give it
// (specs/002-unrecorded-files, contracts/cli.md).
export function unrecordedToJson(report: UnrecordedReport) {
  return {
    root: report.root,
    bundle: report.bundle,
    files: report.files,
    unreadable: report.unreadable,
    excluded: report.excluded,
    bundleOnly: report.bundleOnly,
  };
}

// From this many files on, without unrecorded_exclude, the text output
// tells how to leave files out (research.md R6).
export const UNRECORDED_HINT_FROM = 20;

export function formatUnrecorded(report: UnrecordedReport): string {
  const lines = [...report.files];
  if (report.unreadable.length > 0) {
    lines.push(
      `Could not read, the list may be incomplete: ${report.unreadable.map((u) => u.path).join(", ")}`,
    );
  }
  lines.push(plural(report.files.length, "unrecorded file"));
  if (report.bundleOnly) {
    lines.push(
      "Only the bundle was looked in, as neither it nor its parent holds .git: give --root to list the files around it.",
    );
  }
  if (!report.excludeWritten && report.files.length >= UNRECORDED_HINT_FROM) {
    lines.push(
      "To leave files out of this list, add patterns to unrecorded_exclude in adaptrace.yml.",
    );
  }
  return lines.join("\n");
}
