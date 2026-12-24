// supersede (ADR-053) wrote a replacement by itself. In format 3 a document
// replaces another when its supersedes is finalized (ADR-134), so the command
// is refused, with what to do instead.
import { judge } from "../checks/actions";
import { type Failure, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { lifecycle, phaseOf } from "../core/lifecycle";

export function refuseSupersede(bundle: Bundle, oldPath: string): Failure {
  const lc = lifecycle(bundle);
  const is = phaseOf(lc, oldPath);
  const refused = judge(lc, oldPath, "supersede-target").refusal;
  const instead =
    refused !== undefined
      ? refused.message
      : `${oldPath}: supersede no longer replaces a document; a finalized one is replaced when a new document with supersedes is finalized, which a later version of Adaptrace adds`;
  // What cannot be told of a document is to be fixed first.
  return {
    ...why(
      is.ok ? "phase-not-allowed" : is.problem.code,
      oldPath,
      refused?.command ?? null,
    ),
    error: instead,
  };
}
