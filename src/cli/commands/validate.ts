import { failsStrict, validateAll } from "../../checks/drift";
import type { Issue } from "../../checks/validate";
import type { Bundle } from "../../core/bundle";
import { plural } from "../../output";

import { type Command, type Context, openBundle, pickFormat } from "../shared";

export async function runValidate({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const bundle = await openBundle(bundleDir);
  // The structure, then the dates (missing, or not updated with the
  // content, by the hashes in the records: ADR-064). With --strict, the
  // recommended keys too, and a warning fails (ADR-057).
  const strict = values.strict ?? false;
  const issues = validateAll(bundle, { strict });
  console.log(
    format === "json"
      ? JSON.stringify(issues, null, 2)
      : formatIssues(issues, bundle),
  );
  return issues.some(
    (i) => i.severity === "error" || (strict && failsStrict(i)),
  )
    ? 1
    : 0;
}

export function formatIssues(issues: Issue[], bundle: Bundle): string {
  const lines = issues.map((i) => {
    const location = i.line === undefined ? i.file : `${i.file}:${i.line}`;
    return `${i.severity.padEnd(7)} ${location}  ${i.message}  [${i.code}]`;
  });
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  const files =
    bundle.concepts.size + bundle.reserved.length + bundle.invalid.length;
  lines.push(
    `${plural(errors, "error")}, ${plural(warnings, "warning")} in ${plural(files, "file")}`,
  );
  return lines.join("\n");
}

export const validateCommand: Command = {
  name: "validate",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "strict"],
  run: runValidate,
};
