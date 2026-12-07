import { buildGraph } from "../../graph";
import type { HealthFinding } from "../../health";
import { health } from "../../health";
import { healthToJson, plural } from "../../output";
import { type Command, type Context, openBundle, pickFormat } from "../shared";

export async function runHealth({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const bundle = await openBundle(bundleDir);
  const findings = health(bundle, buildGraph(bundle));
  console.log(
    format === "json"
      ? JSON.stringify(healthToJson(findings), null, 2)
      : formatHealth(findings),
  );
  return 0;
}

export function formatHealth(findings: HealthFinding[]): string {
  const lines = findings.map((f) => {
    const location = f.line === undefined ? f.file : `${f.file}:${f.line}`;
    return `${location}  ${f.message}  [${f.code}]`;
  });
  lines.push(plural(findings.length, "finding"));
  return lines.join("\n");
}

export const healthCommand: Command = {
  name: "health",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format"],
  run: runHealth,
};
