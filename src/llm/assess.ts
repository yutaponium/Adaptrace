// Material for judging whether the documents that depend on a changed
// document need an update (v0.5, ADR-013): for each direct dependent, what
// changed in the target since the dependent was last committed. The judging
// itself is done by an LLM through llm.ts, or by an agent over MCP.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Bundle } from "../core/bundle";
import { unifiedDiff } from "../core/diff";
import { parseDocument } from "../core/frontmatter";
import type { EdgeKind, Graph } from "../core/graph";
import { git, type Updated } from "../core/history";
import { impact, propagates } from "../core/impact";
import { lifecycle, phaseOf } from "../core/lifecycle";
import {
  type Against,
  type Beside,
  type Shown,
  shownThrough,
} from "../core/look";
import { sameVersion, versionOf } from "../core/version";

export interface Baseline {
  commit: string;
  // Author date of that commit.
  at: string;
}

export interface AssessItem {
  path: string;
  kinds: EdgeKind[];
  updated: Updated | null;
  needsReview: boolean;
  // A review request about the target is left on it (ADR-067).
  requested: boolean;
  // The commit that last changed this document, where the target is taken
  // from. Null when that is unknown (no git history, or the target did not
  // exist in it).
  baseline: Baseline | null;
  // How it stands against the target (ADR-092), as impact tells it: the
  // version now, the one it was last reviewed against, and why it counts as
  // changed. Null when they are not compared.
  against: Against | null;
  // The target unchanged by its version since the dependent was last
  // reviewed against it, with no review request left, and no diff in git
  // (ADR-101): nothing to review, no LLM asked.
  unchanged: boolean;
  // Unified diff of the target from the baseline to the working tree; ""
  // when git shows no change. Null when the earlier text is not known: no
  // baseline, or, when the version changed since the review, a baseline
  // that is not the version reviewed (both changes in one commit, for one:
  // the diff would show only a part of the change, or none; ADR-101).
  change: string | null;
  // How each dependency through which it sees the target looks to it now, as
  // stale and impact compare it.
  shown: Omit<Shown, "beside">[];
  // What replaced or amends those. The diff of the target shows none of these.
  related: Related[];
  // Why a person decides about it, and no LLM is asked: a dependency that is
  // not in effect, or that nothing is told of. Its text does not tell what
  // holds in its place. Null for one an LLM can judge.
  askPerson: string | null;
  content: string;
}

function askPersonOf(
  path: string,
  problems: readonly string[],
  shown: readonly Omit<Shown, "beside">[],
  beside: readonly Beside[],
): string | null {
  const untold = (at: string) => `whether ${at} is in effect cannot be told`;
  const why =
    problems.length > 0
      ? problems
      : [
          // The text of one of them would pass for what was decided.
          ...shown.flatMap((s) =>
            (s.competing ?? []).map(
              (c) =>
                `${c.of} ${c.kind === "replaced-twice" ? "is" : "was revoked, and is"} replaced by ${c.candidates.join(" and ")}, which compete, and which one holds is not settled`,
            ),
          ),
          ...shown.flatMap(({ to, standing }) =>
            standing === "live"
              ? []
              : [standing === null ? untold(to) : `${to} is ${standing}`],
          ),
          ...beside
            .filter((b) => b.standing === null)
            .map((b) => untold(b.path)),
        ];
  return why.length === 0
    ? null
    : `${[...new Set(why)].join("; ")}: a person decides what that means for ${path}`;
}

export interface Related extends Beside {
  // Null for one that is not in effect: it does not tell what holds.
  content: string | null;
}

export interface AssessContext {
  target: string;
  updated: Updated | null;
  content: string;
  items: AssessItem[];
}

// The target as it was in the last commit that changed `dependent`: what
// the dependent's author saw when they last wrote it. Commit dates are not
// compared with generated.at, since a document is usually written before it
// is committed.
function textAt(
  root: string,
  target: string,
  dependent: string,
): { baseline: Baseline; text: string } | null {
  const log = git(root, [
    "log",
    "-1",
    "--format=%H%x00%aI",
    "--",
    `./${dependent}`,
  ])?.trim();
  if (!log) return null;
  const [commit, date] = log.split("\0");
  if (!commit || !date) return null;
  const text = git(root, ["show", `${commit}:./${target}`]);
  return text === null ? null : { baseline: { commit, at: date }, text };
}

// The version of a document in its text, as versionOf reads it.
function versionIn(text: string) {
  const parsed = parseDocument(text);
  return parsed.ok ? versionOf(parsed.frontmatter) : null;
}

function lf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

// Direct dependents of `target`: through depends_on, derived_from and
// satisfies, what amends it, and what named a document it replaced. Only
// those marked needs review, unless `all` is set. Indirect dependents are
// assessed once the direct ones have been updated.
export async function assessContext(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  target: string,
  options: { all?: boolean } = {},
): Promise<AssessContext> {
  const report = impact(bundle, graph, updated, target);
  const current = await readFile(join(bundle.root, target), "utf8");
  const items: AssessItem[] = [];
  const lc = lifecycle(bundle);
  for (const a of report.affected) {
    if (a.depth !== 1) continue;
    const shown = shownThrough(lc, a.path, target);
    // What keeps it from being told whether it is to be reviewed against the
    // target. Such a one is not left out unseen.
    const phase = phaseOf(lc, a.path);
    const problems = [
      ...(phase.ok ? [] : [phase.problem.message]),
      ...shown.flatMap((s) => s.problem ?? []),
    ];
    // Nor is one without a record, which cannot be compared either, or one
    // that rests on decisions that compete, whichever it was reviewed against.
    const told =
      problems.length === 0 &&
      shown.every((s) => s.since !== null && !s.competing);
    if (!a.needsReview && told && !options.all) continue;
    const kinds = graph.edges
      .filter((e) => e.from === a.path && e.to === target && propagates(e))
      .map((e) => e.kind);
    const before = textAt(bundle.root, target, a.path);
    // Compared without line endings: the blob in git may have LF where the
    // working tree has CRLF (core.autocrlf, eol attributes).
    const diff =
      before === null
        ? null
        : unifiedDiff(lf(before.text), lf(current), target);
    // Whether it changed is told by the version, as stale tells it; the git
    // diff only shows what changed (ADR-101).
    const since = a.against?.since ?? null;
    const changed =
      since?.includes("never") === true || since?.includes("version") === true;
    // The diff tells the whole change only from the version reviewed.
    const reviewed = a.against?.reviewed ?? null;
    const from = before === null ? null : versionIn(before.text);
    const whole =
      !changed ||
      (reviewed !== null && from !== null && sameVersion(from, reviewed));
    const beside = new Map(
      shown.flatMap((s) =>
        s.beside.map((b) => [`${b.path}\n${b.relation}\n${b.of}`, b] as const),
      ),
    );
    const unchanged =
      since?.length === 0 &&
      // It may look at the target through more than one dependency.
      shown.every((s) => s.since?.length === 0 && !s.competing) &&
      !a.requested &&
      diff === "" &&
      problems.length === 0;
    items.push({
      path: a.path,
      // None of its own: it named a document the target replaced.
      kinds: kinds.length > 0 ? [...new Set(kinds)] : [a.edge.kind],
      updated: a.updated,
      needsReview: a.needsReview,
      requested: a.requested,
      baseline: before?.baseline ?? null,
      against: a.against,
      unchanged,
      change: whole ? diff : null,
      askPerson: unchanged
        ? null
        : askPersonOf(a.path, problems, shown, [...beside.values()]),
      shown: shown.map(({ beside: _, ...s }) => s),
      related: await Promise.all(
        [...beside.values()].map(async (r) => ({
          ...r,
          content:
            r.standing === "live"
              ? await readFile(join(bundle.root, r.path), "utf8")
              : null,
        })),
      ),
      content: await readFile(join(bundle.root, a.path), "utf8"),
    });
  }
  return { target, updated: report.updated, content: current, items };
}
