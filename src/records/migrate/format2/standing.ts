// What format 2 tells of a document by its frontmatter alone: whether it is
// retired, and what replaced it.
import type { Bundle } from "../../../core/bundle";
import { lifecycle, phaseOf, targetsOf } from "../../../core/lifecycle";

// By its status alone, whoever wrote it: a person, or supersede.
export function isRetired(bundle: Bundle, path: string): boolean {
  return bundle.concepts.get(path)?.frontmatter.status === "deprecated";
}

// Whether a document is retired before the migration: one of those to migrate by
// format 2, and one migrated before by what it says itself.
export function retiredBefore(
  bundle: Bundle,
  only: ReadonlySet<string>,
): (path: string) => boolean {
  return (path) => {
    const own = only.has(path) ? null : phaseOf(lifecycle(bundle), path);
    return own?.ok ? own.phase === "retired" : isRetired(bundle, path);
  };
}

// The documents that name one in supersedes, whether or not it is retired,
// by the path of the one named.
export function namedBy(bundle: Bundle): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const concept of bundle.concepts.values()) {
    for (const old of targetsOf(bundle, concept, "supersedes")) {
      out.set(old, [...(out.get(old) ?? []), concept.path].sort());
    }
  }
  return out;
}
