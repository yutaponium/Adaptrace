// The errors a sync would bring into the bundle (ADR-107): validate run
// on the Adaptrace side as the plan leaves it. The CLI and MCP show them
// with the plan; sync --write writes nothing with them, as the other
// commands that write refuse it (change-has-errors).

import type { Issue } from "../checks/validate";
import type { Bundle } from "../core/bundle";
import { proposeFiles } from "../records/propose";
import type { SyncPlan } from "./backlog";
import { serialize } from "./backlog-yaml";

// Adds each new error to plan.errors and returns them. The whole sync is
// refused: which task to leave out of an error such as a cycle is for a
// person to decide.
export function addSyncErrors(bundle: Bundle, plan: SyncPlan): Issue[] {
  const own = plan.writes
    .filter((w) => w.side === "adaptrace")
    .map((w) => ({
      path: w.path,
      before: bundle.texts.get(w.path) ?? "",
      text: serialize(w.frontmatter, w.body, w.side),
    }));
  const errors = proposeFiles(bundle, own).newIssues.filter(
    (i) => i.severity === "error",
  );
  for (const i of errors) {
    plan.errors.push({
      path: i.file,
      message: `the sync would bring this error, and nothing is written: ${i.message}`,
    });
  }
  return errors;
}
