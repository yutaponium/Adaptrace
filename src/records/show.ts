// What Adaptrace tells of one document (FR-027): its content, what it depends
// on and what depends on it, its phase, and what may be done to it. The CLI's
// show and the MCP tool read_document give the same.
import { actionsOf, type Judgement, type Operation } from "../checks/actions";
import type { Bundle } from "../core/bundle";
import type { Frontmatter } from "../core/frontmatter";
import { buildGraph, type EdgeKind } from "../core/graph";
import {
  amendedBy,
  lifecycle,
  type PhaseOf,
  type Problem,
  phaseOf,
} from "../core/lifecycle";

// Operations no command does yet. Each is told of with its command.
const NOT_YET: readonly Operation[] = [
  "finalize",
  "revoke",
  "snapshot-source",
  "move",
  "decide",
];

export interface Shown {
  path: string;
  frontmatter: Frontmatter;
  content: string;
  outgoing: { to: string; kind: EdgeKind }[];
  incoming: { from: string; kind: EdgeKind }[];
  lifecycle:
    | (PhaseOf & {
        replacedBy: readonly string[];
        amendedBy: readonly string[];
      })
    | { problem: Problem };
  actions: Partial<
    Record<Operation, Pick<Judgement, "verdict" | "conditions" | "refusal">>
  >;
}

export function showDocument(
  bundle: Bundle,
  path: string,
  content: string,
): Shown {
  const graph = buildGraph(bundle);
  const lc = lifecycle(bundle);
  const told = phaseOf(lc, path);
  const actions: Shown["actions"] = {};
  for (const [name, judgement] of Object.entries(actionsOf(lc, path))) {
    const operation = name as Operation;
    if (NOT_YET.includes(operation)) continue;
    const { verdict, conditions, refusal } = judgement;
    actions[operation] = {
      verdict,
      conditions,
      ...(refusal === undefined ? {} : { refusal }),
    };
  }
  let standing: Shown["lifecycle"];
  if (told.ok) {
    const { ok: _, ...phase } = told;
    standing = {
      ...phase,
      replacedBy: lc.replacers.get(path) ?? [],
      amendedBy: amendedBy(lc, path),
    };
  } else standing = { problem: told.problem };
  return {
    path,
    frontmatter: bundle.concepts.get(path)?.frontmatter ?? { type: "" },
    content,
    outgoing: graph.edges
      .filter((e) => e.from === path)
      .map(({ to, kind }) => ({ to, kind })),
    incoming: (graph.backlinks.get(path) ?? []).map(({ from, kind }) => ({
      from,
      kind,
    })),
    lifecycle: standing,
    actions,
  };
}
