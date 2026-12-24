// The hashes and versions of format 2: those of core/, by the method v1.
// The keys are pinned here, as nothing but migrate computes v1 once the
// commands write format 3 (specs/004).
import type { Concept } from "../../../core/bundle";
import type { Frontmatter } from "../../../core/frontmatter";
import * as hash from "../../../core/hash";
import * as version from "../../../core/version";

export const V1: hash.HashMethod = {
  name: "v1",
  keys: [
    "title",
    "depends_on",
    "derived_from",
    "satisfies",
    "blocks",
    "supersedes",
    "changes",
    "sources",
  ],
};

type Content = Pick<Concept, "frontmatter" | "body" | "path">;

export const baselineHash = (fm: Frontmatter | null | undefined) =>
  hash.baselineHash(fm, V1);
export const conceptHash = (concept: Content) => hash.conceptHash(concept, V1);
export const hashable = (text: string) => hash.hashable(text, V1);
export const safeBaseline = (text: string, path: string) =>
  hash.safeBaseline(text, path, V1);
// Of a document migrated already too, for one of v1 that a merge brought into
// a bundle of format 3 and that depends on it.
export const versionOf = (fm: Frontmatter | null | undefined) =>
  version.versionOf(fm, V1) ?? version.versionOf(fm);
export const ownOf = (fm: Frontmatter | null | undefined) =>
  version.ownOf(fm, V1);

// Whether the content is the one content_sha256 was written for; null when
// there is none of this method.
export function asRecorded(concept: Content): boolean | null {
  const base = baselineHash(concept.frontmatter);
  return base.kind === "hash"
    ? hash.sameHash(base.hash, conceptHash(concept))
    : null;
}
