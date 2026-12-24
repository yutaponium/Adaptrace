// Whether a bundle migrated to format 3 means what it meant (ADR-135,
// ADR-149): which documents are retired, what replaced each, and what each
// is to be reviewed against. Told of the bundle before by the rules of
// format 2, and after by the shared ones; not by the rules to3.ts migrates
// by, so that one missing there does not change a meaning.
import type { Bundle, Concept } from "../../core/bundle";
import { type Lifecycle, lifecycle, phaseOf } from "../../core/lifecycle";
import { reviewStateOf } from "../../core/look";
import { dependencyState, propagatingTargets } from "./format2/seen";
import { isRetired, namedBy } from "./format2/standing";

export interface MeaningChange {
  path: string;
  message: string;
}

const list = (paths: readonly string[]) =>
  paths.length === 0 ? "none" : paths.join(", ");
const same = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(a) === JSON.stringify(b);

// The dependencies that changed since each document was last reviewed. A
// retired document is not reviewed, nor was one compared with those retired.
function toReview(before: Bundle, { path, frontmatter }: Concept): string[] {
  return propagatingTargets(before, frontmatter, path).filter(
    (t) =>
      !isRetired(before, t) &&
      (dependencyState(before, path, t)?.since ?? null) !== null,
  );
}

// What differs, by path; none for a migration that keeps the meaning. `only`
// are the documents that were migrated.
export function meaningChanges(
  before: Bundle,
  after: Lifecycle,
  only: ReadonlySet<string>,
): MeaningChange[] {
  const out: MeaningChange[] = [];
  const named = namedBy(before);
  for (const concept of before.concepts.values()) {
    const { path } = concept;
    const tell = (message: string) => out.push({ path, message });
    const phase = phaseOf(after, path);
    if (!phase.ok) {
      tell(`its phase could not be told: ${phase.problem.message}`);
      continue;
    }
    // One migrated before says itself what it is.
    const own = only.has(path) ? null : phaseOf(lifecycle(before), path);
    const was = own?.ok ? own.phase === "retired" : isRetired(before, path);
    const is = phase.phase === "retired";
    if (was !== is) {
      tell(
        was
          ? "it is retired, and would be in effect again"
          : "it is in effect, and would be retired",
      );
    }
    if (!only.has(path)) continue;
    const replaced = was ? (named.get(path) ?? []) : [];
    const replaces = [...(after.replacers.get(path) ?? [])].sort();
    if (!same(replaced, replaces)) {
      tell(
        `what replaced it would change from ${list(replaced)} to ${list(replaces)}`,
      );
    }
    if (was || is) continue;
    const states = reviewStateOf(after, path);
    for (const s of states) {
      if (s.state !== "unknown") continue;
      tell(
        `whether ${s.target} changed since its review could not be told: ${s.problem.message}`,
      );
    }
    const old = toReview(before, concept).sort();
    const now = states
      .filter((s) => s.state === "changed")
      .map((s) => s.target)
      .sort();
    if (!same(old, now)) {
      tell(
        `the dependencies to review it against would change from ${list(old)} to ${list(now)}`,
      );
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
