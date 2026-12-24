// Requirement coverage (ADR-040): for each requirement, the live documents
// that satisfy it and whether their work is done. With a milestone, only the
// requirements in its scope: what it waits for through depends_on and blocks,
// followed on through Tasks and Milestones and through the work that
// satisfies a requirement in it, and the requirements that work (and the
// milestone itself) satisfies. A requirement it waits for counts all its
// work; another shown one counts only the work in the scope. It is computed from the
// dependencies, not kept as a separate table (docs/guide/pmbok.md), and
// writes nothing.
import { waitPairs } from "../backlog/board";
import type { Bundle } from "../core/bundle";
import type { Graph } from "../core/graph";
import {
  isDraft as isDraftIn,
  isRejected,
  isRetired,
  isTold,
  leadingGraph,
} from "../core/lifecycle";
import { DONE_STATES, type FinishedStates, statesFor } from "../core/schema";
import { isDone as isDoneIn, type States, statesIn } from "../core/state";

// work_state values that mean a Task or a Milestone is done: the common default
// (ADR-063), changed with --done; for Tasks, the Backlog.md statuses change
// it too (finishedStates and statesFor, ADR-073).
export { DONE_STATES };
export const REQUIREMENT_TYPES = ["Requirement"];
// Work, not requirements: they cannot be given as requirement types.
export const WORK_TYPES = ["Task", "Milestone"];
export function isWorkType(type: string): boolean {
  return WORK_TYPES.includes(type);
}

export type CoverageStatus = "uncovered" | "open" | "covered";

export interface Satisfier extends States {
  path: string;
  type: string | null;
  title: string;
  // A requirement (one of the requirement types): its own coverage.
  // Others: null. Not named status, which is the lifecycle (ADR-008).
  coverage: CoverageStatus | null;
  // A Task or a Milestone: whether the state is a done one. A requirement:
  // whether it is covered. Other types track no work: null.
  done: boolean | null;
  // A draft, not approved yet (ADR-063): it does not satisfy the
  // requirement, which stays open until it is approved or dropped.
  draft: boolean;
  // Whether it counts toward this requirement's status: with a milestone, a
  // Task or a Milestone outside its scope does not, unless the milestone
  // waits for the requirement. Without a milestone: true.
  counted: boolean;
}

export interface RequirementCoverage extends States {
  path: string;
  title: string;
  // uncovered: no live document that counts satisfies it. open: one of them
  // is a draft or not done (a Task not done, a requirement not covered, a
  // Milestone with work left). covered: the others. Not named status,
  // which is the lifecycle (ADR-008).
  coverage: CoverageStatus;
  satisfiers: Satisfier[];
}

export interface ScopeItem extends States {
  path: string;
  type: string | null;
  title: string;
  owner: string | null;
  due: string | null;
  done: boolean | null;
  // A draft: not approved, so not done whatever its work_state (ADR-063).
  draft: boolean;
  // A Task or a Milestone not done yet, due after the milestone (both
  // dates readable).
  late: boolean;
}

export interface CoverageReport {
  milestone:
    | (States & { path: string; title: string; due: string | null })
    | null;
  types: string[];
  // The finished states of Milestones, and of Tasks, which the Backlog.md
  // statuses may change (ADR-073).
  done: string[];
  doneTasks: string[];
  requirements: RequirementCoverage[];
  // With a milestone: the live documents in its scope (see scopeOf), nearest
  // first. done is set for Tasks and Milestones. Without one: null.
  scope: ScopeItem[] | null;
  counts: Record<CoverageStatus, number>;
}

function text(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

// owner as text: a name, or a list of names joined.
function people(value: unknown): string | null {
  if (Array.isArray(value)) {
    const names = value.map(text).filter((n) => n !== null);
    return names.length === 0 ? null : names.join(", ");
  }
  return text(value);
}

// A date's day, for comparing due dates: "2026-12-15" or an ISO 8601 date
// and time (its own date, not converted to UTC). null when not readable.
function day(value: string | null): string | null {
  const m = value === null ? null : /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return m?.[1] ?? null;
}

export function coverage(
  bundle: Bundle,
  graph: Graph,
  options: {
    milestone?: string;
    types?: string[];
    done?: readonly string[] | FinishedStates;
  } = {},
): CoverageReport {
  const types = options.types ?? REQUIREMENT_TYPES;
  const done = options.done ?? DONE_STATES;
  const fm = (path: string) => bundle.concepts.get(path)?.frontmatter;
  const live = (path: string) =>
    fm(path) !== undefined && !isRetired(bundle, path);
  const isDraft = (path: string) => isDraftIn(bundle, path);
  const typeOf = (path: string) => text(fm(path)?.type);
  const titleOf = (path: string) => text(fm(path)?.title) ?? path;
  const statesOf = (path: string) => statesIn(fm(path));
  // By the document each dependency leads to now.
  const led = leadingGraph(bundle, graph);
  // Tasks and Milestones track their progress in work_state. A draft is not
  // approved, so not done whatever its work_state (ADR-063).
  const isDone = (path: string): boolean | null => {
    const t = typeOf(path);
    if (t !== "Task" && t !== "Milestone") return null;
    if (isDraft(path) || !isTold(bundle, path)) return false;
    return isDoneIn(fm(path), done);
  };
  const isRequirement = (path: string) => {
    const t = typeOf(path);
    return t !== null && types.includes(t);
  };

  const satisfiersOf = (path: string) =>
    [
      ...new Set(
        (led.backlinks.get(path) ?? [])
          // A decision that was rejected satisfies nothing (ADR-136).
          .filter(
            (e) =>
              e.kind === "satisfies" &&
              live(e.from) &&
              !isRejected(bundle, e.from),
          )
          .map((e) => e.from),
      ),
    ].sort();
  const waits = new Map<string, string[]>();
  for (const { waiter, waitee } of waitPairs(led)) {
    const list = waits.get(waiter) ?? [];
    list.push(waitee);
    waits.set(waiter, list);
  }
  // A milestone's scope, nearest first: the live documents it waits for.
  // From a Task or a Milestone, what it waits for in turn; from a requirement,
  // the Tasks and requirements that satisfy it (the work it needs), except
  // Tasks another Milestone waits for directly (another release's work). Other
  // documents, such as a Decision the work depends on, are in the scope, but
  // the walk does not go past them.
  // Milestones that wait for each document directly.
  const waitedBy = new Map<string, string[]>();
  for (const { waiter, waitee } of waitPairs(led)) {
    if (typeOf(waiter) !== "Milestone" || !live(waiter)) continue;
    const list = waitedBy.get(waitee) ?? [];
    list.push(waiter);
    waitedBy.set(waitee, list);
  }
  // A Task another Milestone waits for directly is that release's work.
  const othersWork = (root: string, task: string) =>
    (waitedBy.get(task) ?? []).some((m) => m !== root);
  const scopeOf = (root: string): string[] => {
    const seen = new Set([root]);
    const order: string[] = [];
    let level = [root];
    while (level.length > 0) {
      const next: string[] = [];
      for (const path of level) {
        const t = typeOf(path);
        const onward =
          t === "Task" || t === "Milestone"
            ? [...(waits.get(path) ?? [])].sort()
            : isRequirement(path)
              ? satisfiersOf(path).filter(
                  (p) =>
                    isRequirement(p) ||
                    (typeOf(p) === "Task" && !othersWork(root, p)),
                )
              : [];
        for (const p of onward) {
          if (seen.has(p) || !live(p)) continue;
          seen.add(p);
          order.push(p);
          next.push(p);
        }
      }
      level = next;
    }
    return order;
  };

  let milestone: CoverageReport["milestone"] = null;
  let scope: string[] | null = null;
  if (options.milestone !== undefined) {
    const root = options.milestone;
    milestone = {
      path: root,
      title: titleOf(root),
      ...statesOf(root),
      due: text(fm(root)?.due),
    };
    scope = scopeOf(root);
  }
  const scopeSet =
    scope === null ? null : new Set([...scope, options.milestone ?? ""]);
  // Requirements: all live ones, or those in the scope and those its work
  // (Tasks and Milestones, the milestone itself included) satisfies.
  let paths: string[];
  if (scope === null) {
    paths = [...bundle.concepts.keys()].filter(
      (p) => live(p) && isRequirement(p),
    );
  } else {
    const work = new Set([
      ...scope.filter((p) => {
        const t = typeOf(p);
        return t === "Task" || t === "Milestone";
      }),
      options.milestone ?? "",
    ]);
    const found = new Set(scope.filter(isRequirement));
    for (const e of led.edges) {
      if (e.kind !== "satisfies" || !work.has(e.from)) continue;
      if (live(e.to) && isRequirement(e.to)) found.add(e.to);
    }
    paths = [...found];
  }
  paths.sort();

  // Counts toward a requirement's progress, with a milestone: for a
  // requirement it waits for (in its scope), everything that satisfies it
  // (it needs the requirement done in full, whichever release does the
  // work); for one shown because the scope's work satisfies it, only the
  // Tasks and Milestones in the scope. Documents that track no work always
  // count. Without a milestone: everything.
  const waited = new Set((scope ?? []).filter(isRequirement));
  const countedFor = (requirement: string, path: string) => {
    const t = typeOf(path);
    if (scopeSet === null || (t !== "Task" && t !== "Milestone")) return true;
    return waited.has(requirement) || scopeSet.has(path);
  };

  // Whether a satisfier is done: a Task or a Milestone by its state; a
  // requirement by being covered; others track no work (null). A draft is
  // not done, whatever its type: it is not approved (ADR-063). Nor is one whose
  // phase cannot be told: it may be retired (ADR-145). A cycle of
  // requirements counts as not done.
  // With a milestone, a requirement that is shown counts only the work in the
  // scope ("scoped"); a requirement that satisfies one of them and is not
  // shown counts all its work.
  const shown = scopeSet === null ? null : new Set(paths);
  const statuses = new Map<string, CoverageStatus>();
  const visiting = new Set<string>();
  // A shown requirement has one status: scoped, wherever it is reached.
  const satisfied = (path: string): boolean | null =>
    isDraft(path) || !isTold(bundle, path)
      ? false
      : isRequirement(path)
        ? statusOf(path, shown?.has(path) === true) === "covered"
        : isDone(path);
  const statusOf = (path: string, scoped: boolean): CoverageStatus => {
    const key = `${scoped ? "s" : "a"}:${path}`;
    const known = statuses.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) return "open";
    visiting.add(key);
    const list = satisfiersOf(path).filter(
      (p) => !scoped || countedFor(path, p),
    );
    const status: CoverageStatus =
      list.length === 0
        ? "uncovered"
        : list.some((p) => satisfied(p) === false)
          ? "open"
          : "covered";
    visiting.delete(key);
    statuses.set(key, status);
    return status;
  };
  const scoped = scopeSet !== null;

  const requirements = paths.map((path): RequirementCoverage => {
    const satisfiers = satisfiersOf(path).map(
      (p): Satisfier => ({
        path: p,
        type: typeOf(p),
        title: titleOf(p),
        ...statesOf(p),
        coverage: isRequirement(p)
          ? statusOf(p, scoped && shown?.has(p) === true)
          : null,
        done: satisfied(p),
        draft: isDraft(p),
        counted: countedFor(path, p),
      }),
    );
    return {
      path,
      title: titleOf(path),
      ...statesOf(path),
      coverage: statusOf(path, scoped),
      satisfiers,
    };
  });

  const milestoneDay = day(milestone?.due ?? null);
  const scopeItems =
    scope === null
      ? null
      : scope.map((path): ScopeItem => {
          const due = text(fm(path)?.due);
          const dueDay = day(due);
          return {
            path,
            type: typeOf(path),
            title: titleOf(path),
            ...statesOf(path),
            owner: people(fm(path)?.owner),
            due,
            done: isDone(path),
            draft: isDraft(path),
            // Only work (a Task or a Milestone) not done yet can be late.
            late:
              isDone(path) === false &&
              milestoneDay !== null &&
              dueDay !== null &&
              dueDay > milestoneDay,
          };
        });

  const counts: Record<CoverageStatus, number> = {
    uncovered: 0,
    open: 0,
    covered: 0,
  };
  for (const r of requirements) counts[r.coverage]++;
  return {
    milestone,
    types,
    done: [...statesFor("Milestone", done)],
    doneTasks: [...statesFor("Task", done)],
    requirements,
    scope: scopeItems,
    counts,
  };
}
