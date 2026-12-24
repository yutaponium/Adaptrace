import type { Bundle } from "../core/bundle";
import type { Graph } from "../core/graph";
import { isDraft, isRetired, leadingGraph } from "../core/lifecycle";
import type { FinishedStates } from "../core/schema";
import { isDone, stateText } from "../core/state";
import { type BacklogConfig, finishedStates, slug } from "./backlog-files";

export interface BoardTask {
  path: string;
  title: string;
  // Unfinished tasks this one waits for (depends_on, or blocks pointing at it).
  // A stopped task (status: deprecated) is not waited for.
  waitingFor: string[];
}

export interface BoardColumn {
  work_state: string | null;
  label: string;
  tasks: BoardTask[];
}

// Finished work: a finished state (finishedStates), and not a draft,
// which is not approved whatever its state (ADR-063, ADR-073).
export function isFinished(
  bundle: Bundle,
  path: string,
  done: readonly string[] | FinishedStates,
): boolean {
  return (
    !isDraft(bundle, path) &&
    isDone(bundle.concepts.get(path)?.frontmatter, done)
  );
}

// Who waits for whom: `A depends_on B` means A waits for B, and `A blocks B`
// means B waits for A.
export function waitPairs(graph: Graph): { waiter: string; waitee: string }[] {
  const pairs: { waiter: string; waitee: string }[] = [];
  for (const e of graph.edges) {
    if (e.kind === "depends_on") pairs.push({ waiter: e.from, waitee: e.to });
    else if (e.kind === "blocks") pairs.push({ waiter: e.to, waitee: e.from });
  }
  return pairs;
}

const DEFAULT_ORDER = ["to_do", "todo", "in_progress", "done"];

// Tasks grouped by work_state. Column order follows the Backlog.md statuses when a
// config is given, otherwise to_do / in_progress / done, then other states
// alphabetically, then tasks without a state.
export function board(
  bundle: Bundle,
  graph: Graph,
  config?: BacklogConfig,
  done: readonly string[] = finishedStates(undefined, config).tasks,
): BoardColumn[] {
  const order = config ? config.statuses.map(slug) : DEFAULT_ORDER;
  const labels = new Map(config?.statuses.map((s) => [slug(s), s]) ?? []);
  const tasks = [...bundle.concepts.values()].filter(
    (c) => c.frontmatter.type === "Task" && !isRetired(bundle, c.path),
  );
  const stateOf = (path: string) =>
    stateText(bundle.concepts.get(path)?.frontmatter.work_state);
  // A live Task: a deprecated one is stopped, and nothing waits for it.
  const isLiveTask = (path: string) => {
    const fm = bundle.concepts.get(path)?.frontmatter;
    return fm?.type === "Task" && !isRetired(bundle, path);
  };
  // What each task waits for: its depends_on targets and its blockers.
  const waits = new Map<string, string[]>();
  for (const { waiter, waitee } of waitPairs(leadingGraph(bundle, graph))) {
    waits.set(waiter, [...(waits.get(waiter) ?? []), waitee]);
  }
  const columns = new Map<string | null, BoardTask[]>();
  for (const concept of tasks) {
    const waitingFor = (waits.get(concept.path) ?? []).filter(
      (p) => isLiveTask(p) && !isFinished(bundle, p, done),
    );
    const state = stateOf(concept.path);
    const list = columns.get(state) ?? [];
    const title = concept.frontmatter.title;
    list.push({
      path: concept.path,
      title: typeof title === "string" && title !== "" ? title : concept.path,
      waitingFor: [...new Set(waitingFor)].sort(),
    });
    columns.set(state, list);
  }
  const states = [...columns.keys()];
  const known = order.filter((s) => columns.has(s));
  const others = states
    .filter((s): s is string => s !== null && !order.includes(s))
    .sort();
  const ordered: (string | null)[] = [...known, ...others];
  if (columns.has(null)) ordered.push(null);
  return ordered.map((state) => ({
    work_state: state,
    label: state === null ? "(no state)" : (labels.get(state) ?? state),
    tasks: columns.get(state) ?? [],
  }));
}
