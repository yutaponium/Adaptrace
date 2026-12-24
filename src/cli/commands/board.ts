import { finishedStates } from "../../backlog/backlog-files";
import type { BoardColumn } from "../../backlog/board";
import { board } from "../../backlog/board";
import { buildGraph } from "../../core/graph";
import { code } from "../../core/text";
import { docLink } from "../../output";

import {
  backlogConfig,
  type Command,
  type Context,
  givenDone,
  openBundle,
  pickFormat,
  warnUntold,
} from "../shared";

export async function runBoard({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  const config = await backlogConfig(values.backlog);
  const columns = board(
    bundle,
    buildGraph(bundle),
    config,
    finishedStates(givenDone(values.done), config).tasks,
  );
  console.log(
    format === "json"
      ? JSON.stringify({ columns }, null, 2)
      : formatBoard(columns, format === "markdown", values["link-base"]),
  );
  return 0;
}

// Without `linkBase`, markdown shows each path as code, since a link
// relative to the bundle breaks once pasted elsewhere. With it, titles link
// to `linkBase` + path (for example a repository URL ending in .adaptrace/).
export function formatBoard(
  columns: BoardColumn[],
  markdown: boolean,
  linkBase?: string,
): string {
  const lines: string[] = [];
  for (const column of columns) {
    if (lines.length > 0) lines.push("");
    lines.push(
      markdown
        ? `## ${column.label} (${column.tasks.length})`
        : `${column.label} (${column.tasks.length})`,
    );
    if (markdown) lines.push("");
    for (const task of column.tasks) {
      if (!markdown) {
        const waiting =
          task.waitingFor.length > 0
            ? `  waiting for ${task.waitingFor.join(", ")}`
            : "";
        lines.push(`  - ${task.title}  ${task.path}${waiting}`);
        continue;
      }
      const item = docLink(task.title, task.path, linkBase);
      const waiting =
        task.waitingFor.length > 0
          ? ` — waiting for ${task.waitingFor.map(code).join(", ")}`
          : "";
      lines.push(`- ${item}${waiting}`);
    }
  }
  if (columns.length === 0) lines.push("No tasks.");
  return lines.join("\n");
}

export const boardCommand: Command = {
  name: "board",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "backlog", "link-base", "done"],
  run: runBoard,
};
