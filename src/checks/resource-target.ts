import type { Bundle, Concept } from "../core/bundle";
import { resourceDocument } from "../core/resource";
import { word } from "./next-command";
import { type Failure, why } from "./refusal";

// Why its resource cannot be a document of the bundle, and what to do instead
// (ADR-151), or null when it names none. `made` for one that has the value
// already: for one it is still to be given, no command changes the document.
export function resourceInBundle(
  bundle: Bundle,
  concept: Concept,
  made: boolean,
): Failure | null {
  const document = resourceDocument(bundle, concept);
  if (document === null) return null;
  const { path, frontmatter: fm } = concept;
  const unset = `adaptrace set ${word(path)} --unset resource --by <you> --bundle ${word(bundle.root)}`;
  return {
    ...why("resource-in-bundle", path, made ? unset : null),
    error: `${path}: its resource (${fm.resource}) names ${document} of the bundle, which Adaptrace writes records in, so its SHA-256 changes with no change of its content; resource names a file that is no document of the bundle: ${made ? `take it out with ${unset}` : "leave it out"}, and tell how the two are related with a dependency such as depends_on`,
  };
}
