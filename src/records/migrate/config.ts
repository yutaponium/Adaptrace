// The step of migrate on adaptrace.yml, which is written last (ADR-135).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Failure, why } from "../../checks/refusal";
import type { Bundle } from "../../core/bundle";
import { CONFIG_FILE, parseConfig } from "../../core/config";

// adaptrace.yml with its format raised to `to` and the other settings as they
// are, or why it cannot be.
export function raisedConfig(
  bundle: Bundle,
  to: number,
  from: number,
): { path: string; text: string; raised: true } | Failure {
  const before = readFileSync(join(bundle.root, CONFIG_FILE), "utf8");
  const text = before.replace(
    // A byte order mark some editors write stays.
    /^(\uFEFF?)format:.*$/m,
    `$1format: ${to}`,
  );
  const raised = parseConfig(text);
  // A format this version does not write yet reads as newer.
  if (
    (raised.state !== "ok" && raised.state !== "newer") ||
    raised.format !== to
  ) {
    return {
      ...why("unsafe-edit", null, null),
      error: `${CONFIG_FILE}: format cannot be raised to ${to} safely; write its line as format: ${from}, with no quotes, and leave the number to migrate`,
    };
  }
  return { path: CONFIG_FILE, text, raised: true };
}
