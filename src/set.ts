// set (ADR-078): changes frontmatter keys of a document, so that a person
// edits only the body by hand. A change of the content (title, sources)
// is recorded with generated, any other key with modified only (ADR-063).
// Dependency keys are changed with link and supersede, and the records
// with stamp, settle and review.
import type { Bundle } from "./bundle";
import { driftIssues } from "./drift";
import { comments, editFrontmatter, parseDocument } from "./frontmatter";
import { textHashedStamp } from "./hash";
import { DEPENDENCY_KEYS } from "./schema";
import { recordStamp } from "./stamp";
import { contentChanged, type Stamp, withModified } from "./stamps";

export interface SetChange {
  path: string;
  before: string;
  text: string;
  // The record written: generated when the content changed.
  record: "generated" | "modified";
  set: string[];
  unset: string[];
}

// Keys set does not change, with the command that does.
const RECORD_KEYS: Record<string, string> = {
  created: "it is the creation record, which no change rewrites",
  generated: "use adaptrace stamp",
  verified: "use adaptrace stamp --verified or adaptrace review",
  modified: "set writes it",
  timestamp: "use adaptrace stamp, which replaces it with generated",
  review_requested: "use adaptrace settle or adaptrace review",
};

// Why `key` cannot be given to set, or null.
export function refusedKey(key: string): string | null {
  if (key === "supersedes") {
    return `'supersedes' is a dependency key: use adaptrace supersede`;
  }
  if (key in DEPENDENCY_KEYS) {
    return `'${key}' is a dependency key: use adaptrace link`;
  }
  const why = RECORD_KEYS[key];
  return why === undefined ? null : `'${key}' is a record: ${why}`;
}

export function planSet(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    set: Record<string, unknown>;
    unset: string[];
    given: boolean;
  },
): SetChange | { error: string } {
  const { set, unset } = options;
  for (const key of [...Object.keys(set), ...unset]) {
    const refused = refusedKey(key);
    if (refused !== null) return { error: refused };
  }
  const both = unset.find((k) => k in set);
  if (both !== undefined) {
    return { error: `'${both}' is given to both --set and --unset` };
  }
  if (unset.includes("type")) {
    return { error: "'type' is required by OKF and cannot be removed" };
  }
  if (Object.keys(set).length === 0 && unset.length === 0) {
    return { error: "set needs --set key=value or --unset key" };
  }
  const before = read(path);
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return { error: `${path} cannot be read; fix its frontmatter first` };
  }
  const fm = parsed.frontmatter;
  const missing = unset.find((k) => !(k in fm));
  if (missing !== undefined) {
    return { error: `${path} has no '${missing}' to remove` };
  }
  // A new key goes above modified and generated, as the skills write
  // one (modified stays just above generated).
  const rewritten = editFrontmatter(
    before,
    set,
    unset,
    undefined,
    "modified" in fm ? "modified" : "generated",
  );
  if (comments(rewritten) < comments(before)) {
    return {
      error: `${path}: the change would remove a comment in the frontmatter; edit it by hand`,
    };
  }
  // What was asked, read back (a quoted key is not edited but added).
  const back = parseDocument(rewritten);
  if (
    !back.ok ||
    back.frontmatter === null ||
    Object.entries(set).some(
      ([k, v]) => JSON.stringify(back.frontmatter?.[k]) !== JSON.stringify(v),
    ) ||
    unset.some((k) => back.frontmatter !== null && k in back.frontmatter)
  ) {
    return {
      error: `${path}: the frontmatter cannot be changed safely (a quoted key, for example); edit it by hand`,
    };
  }
  if (JSON.stringify(back.frontmatter) === JSON.stringify(fm)) {
    return {
      error: `${path}: nothing to change: it already has these values`,
    };
  }
  const changed = contentChanged(before, rewritten, path);
  // generated would record a content changed earlier without a record as
  // part of this change.
  if (changed) {
    const concept = bundle.concepts.get(path);
    if (
      concept !== undefined &&
      driftIssues(bundle, [concept]).some((i) => i.code === "stale-generated")
    ) {
      return {
        error: `${path}: its content changed after its latest record without a record; record that first (adaptrace stamp, or adaptrace review), then run set`,
      };
    }
  }
  const timed = recordStamp(path, fm, stamp, options.given);
  if ("error" in timed) return timed;
  let text = rewritten;
  if (changed) {
    // A new generated takes the place of the one there, keeping its other
    // items, as stamp writes it, and of the legacy timestamp.
    const g = fm.generated;
    const kept =
      g !== null && typeof g === "object" && !Array.isArray(g)
        ? (g as Record<string, unknown>)
        : {};
    text = editFrontmatter(
      rewritten,
      {
        generated: {
          ...kept,
          ...textHashedStamp({ ...timed }, rewritten, path),
        },
      },
      ["timestamp"],
    );
  }
  return {
    path,
    before,
    text: withModified(text, timed),
    record: changed ? "generated" : "modified",
    set: Object.keys(set),
    unset,
  };
}
