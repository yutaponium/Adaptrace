// What every command that writes a document does before its own checks: asks
// judge() whether the phase of the document allows it (ADR-134), and starts
// from the text with its copies put right (ADR-145).
import {
  type Details,
  type Judgement,
  judgeNow,
  type Operation,
} from "../checks/actions";
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { type Lifecycle, lifecycle, withCopies } from "../core/lifecycle";

// The judgement when the operation may be done, or its refusal as it is.
export function permitted<O extends Operation>(
  bundle: Bundle,
  path: string,
  operation: O,
  details: Details[O],
): Judgement | Failure {
  const judgement = judgeNow(lifecycle(bundle), path, operation, details);
  const { refusal } = judgement;
  if (refusal === undefined) return judgement;
  return refusal.code === "usage"
    ? usageError(refusal.message)
    : { error: refusal.message, refusals: [refusal] };
}

// `text`, the document `path` as it is, with its copies put right.
export function copied(
  bundle: Bundle,
  path: string,
  text: string,
): string | Failure {
  const out = withCopies(lifecycle(bundle), path, text);
  return out.ok
    ? out.text
    : { ...why(out.code, path, null), error: out.message };
}

export interface Written {
  path: string;
  before: string;
  text: string;
}
// The documents of `paths` whose copies a finalize or a revoke changes, in the
// bundle as it leaves it. One that cannot be written is no reason to refuse:
// the copies decide nothing.
export function copiesIn(
  lc: Lifecycle,
  paths: readonly string[],
  read: (path: string) => string,
  // What holds though a copy cannot be written.
  holds: string,
): { copies: Written[]; confirm: string[] } {
  const confirm: string[] = [];
  const copies = paths.flatMap((path): Written[] => {
    const before = read(path);
    const out = withCopies(lc, path, before);
    if (!out.ok) {
      confirm.push(`${out.message}. ${holds}`);
    }
    return out.ok && out.text !== before
      ? [{ path, before, text: out.text }]
      : [];
  });
  return { copies, confirm };
}

// What a person is told of a write that was allowed, in one list.
export function toldOf(judgements: readonly Judgement[]): string[] {
  return [...new Set(judgements.flatMap((j) => j.conditions))];
}
