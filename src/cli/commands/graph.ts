import type { Bundle } from "../../core/bundle";
import type { Graph } from "../../core/graph";
import { buildGraph } from "../../core/graph";
import { graphToJson, title } from "../../output";
import { type Command, type Context, openBundle, pickFormat } from "../shared";

export async function runGraph({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["mermaid", "json"]);
  const bundle = await openBundle(bundleDir);
  const graph = buildGraph(bundle);
  const references = values.references ?? false;
  console.log(
    format === "json"
      ? JSON.stringify(graphToJson(bundle, graph, references), null, 2)
      : graphToMermaid(bundle, graph, references),
  );
  return 0;
}

export function graphToMermaid(
  bundle: Bundle,
  graph: Graph,
  references: boolean,
): string {
  const ids = new Map<string, string>();
  const lines = ["graph LR"];
  for (const path of bundle.concepts.keys()) {
    const id = `n${ids.size}`;
    ids.set(path, id);
    const label = title(bundle, path)
      .replace(/\s+/g, " ")
      .replace(/"/g, "#quot;");
    lines.push(`  ${id}["${label}"]`);
  }
  for (const edge of graph.edges) {
    if (edge.kind === "references" && !references) continue;
    const arrow = edge.kind === "references" ? "-.->" : "-->";
    lines.push(
      `  ${ids.get(edge.from)} ${arrow}|${edge.kind}| ${ids.get(edge.to)}`,
    );
  }
  return lines.join("\n");
}

export const graphCommand: Command = {
  name: "graph",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "references"],
  run: runGraph,
};
