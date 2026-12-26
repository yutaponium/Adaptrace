// What Adaptrace tells of one document (FR-027): its content, what it depends
// on and what depends on it, its phase, and what may be done to it. The CLI's
// show and the MCP tool read_document give the same.
import {
  type Judgement,
  judgeNow,
  OPERATIONS,
  type Operation,
} from "../checks/actions";
import type { Bundle } from "../core/bundle";
import type { Frontmatter } from "../core/frontmatter";
import { buildGraph, type EdgeKind } from "../core/graph";
import {
  amendedBy,
  isAlsoCancelled,
  lifecycle,
  type PhaseOf,
  type Problem,
  phaseOf,
} from "../core/lifecycle";
import { type CompetingShown, competingShown } from "./competing";

// Operations no command does yet. Each is told of with its command.
const NOT_YET: readonly Operation[] = ["snapshot-source", "move"];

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
        // A person cancelled it, besides that it was replaced.
        alsoCancelled?: true;
      })
    | { problem: Problem };
  actions: Partial<
    Record<Operation, Pick<Judgement, "verdict" | "conditions" | "refusal">>
  >;
  // Where decisions compete about it, or it is one of them.
  competing?: CompetingShown[];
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
  for (const operation of OPERATIONS) {
    if (NOT_YET.includes(operation)) continue;
    const { verdict, conditions, refusal } = judgeNow(lc, path, operation);
    actions[operation] = {
      verdict,
      conditions,
      ...(refusal === undefined ? {} : { refusal }),
    };
  }
  const competing = competingShown(bundle, path);
  let standing: Shown["lifecycle"];
  if (told.ok) {
    const { ok: _, ...phase } = told;
    standing = {
      ...phase,
      replacedBy: lc.replacers.get(path) ?? [],
      amendedBy: amendedBy(lc, path),
      ...(isAlsoCancelled(lc, path) ? { alsoCancelled: true as const } : {}),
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
    ...(competing.length === 0 ? {} : { competing }),
  };
}
