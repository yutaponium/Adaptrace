// What a write does to the other documents (FR-008, FR-015): how each stands
// in the bundle before it and after it, compared. Nothing is worked out here
// but the difference, so what a preview shows is what the write leaves.
import type { Bundle } from "../core/bundle";
import {
  amendedBy,
  type Lifecycle,
  lifecycle,
  type Phase,
  phaseOf,
  type RetiredReason,
} from "../core/lifecycle";
import { viewedAll } from "../core/look";

export interface Effects {
  // Retired now, and back again, with the phase they are back in.
  retired: { path: string; reason: RetiredReason }[];
  restored: { path: string; phase: Phase }[];
  // Replaced no more, and still cancelled by a person (ADR-143).
  cancelledAgain: string[];
  // Those a document amends now, and those it amends no more.
  amended: string[];
  noLongerAmended: string[];
  // To be reviewed now and not before, each with the dependencies that are
  // why.
  toReview: { path: string; dependencies: string[] }[];
}

// Each list by path, without `path`, the document that is written.
export function effectsOf(
  before: Bundle,
  after: Bundle,
  path: string,
): Effects {
  const [was, is] = [lifecycle(before), lifecycle(after)];
  const out: Effects = {
    retired: [],
    restored: [],
    cancelledAgain: [],
    amended: [],
    noLongerAmended: [],
    toReview: [],
  };
  for (const at of [...after.concepts.keys()].sort()) {
    if (at === path || !before.concepts.has(at)) continue;
    const [then, now] = [phaseOf(was, at), phaseOf(is, at)];
    if (then.ok && now.ok) {
      if (then.phase !== "retired" && now.reason !== undefined) {
        out.retired.push({ path: at, reason: now.reason });
      } else if (then.phase === "retired" && now.phase !== "retired") {
        out.restored.push({ path: at, phase: now.phase });
      } else if (
        then.reason === "superseded" &&
        now.reason?.startsWith("cancelled")
      ) {
        out.cancelledAgain.push(at);
      }
    }
    const [had, has] = [amendedBy(was, at), amendedBy(is, at)];
    if (has.some((a) => !had.includes(a))) out.amended.push(at);
    if (had.some((a) => !has.includes(a))) out.noLongerAmended.push(at);
    const dependencies = changedIn(is, at);
    if (dependencies.length > 0 && changedIn(was, at).length === 0) {
      out.toReview.push({ path: at, dependencies });
    }
  }
  return out;
}

// The dependencies stale tells `path` to be reviewed against.
function changedIn(lc: Lifecycle, path: string): string[] {
  const is = phaseOf(lc, path);
  if (is.ok && is.phase === "retired") return [];
  return (viewedAll(lc).states.get(path) ?? [])
    .filter((s) => s.state === "changed")
    .map((s) => s.target);
}
