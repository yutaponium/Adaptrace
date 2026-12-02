// The dates a document records about itself (ADR-063): created, modified
// and generated, each { by, at }. generated is the content's last change,
// which impact, stale and progress compare; created and modified are
// records only.
import {
  editFrontmatter,
  type Frontmatter,
  parseDocument,
} from "./frontmatter";
import { dependencyTargets } from "./graph";
import { DEPENDENCY_KEY_NAMES } from "./schema";

export interface Stamp {
  by: string;
  at: string;
}

// Written as `{ by, at }` lines, together, in this order.
export const STAMP_KEYS = ["created", "modified", "generated"] as const;

// The keys whose change is a change of the content, with the body
// (ADR-063). A change of any other key (state, owner, due, status, tags,
// stale_after...) alone does not move generated.
export const CONTENT_KEYS: readonly string[] = [
  "title",
  ...DEPENDENCY_KEY_NAMES,
  "sources",
];

// The stamps of a new document: created, modified and generated alike.
export function newStamps(stamp: Stamp): Record<string, Stamp> {
  return {
    created: { ...stamp },
    modified: { ...stamp },
    generated: { ...stamp },
  };
}

// The document with modified set to `stamp`: any change moves it, of the
// content or not (ADR-063). A new modified goes above generated, as new
// documents have it.
export function withModified(text: string, stamp: Stamp): string {
  return editFrontmatter(
    text,
    { modified: { ...stamp } },
    [],
    undefined,
    "generated",
  );
}

// JSON with the keys of objects in order, so the order they were written
// in does not matter.
function canonical(value: unknown): string {
  return JSON.stringify(value ?? null, (_, v) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

// The content keys as compared: the SHA-256 recorded in sources is a
// record of a review (ADR-022), not content.
function contentOf(fm: Frontmatter | null): string {
  const out: Record<string, unknown> = {};
  for (const key of CONTENT_KEYS) {
    let value = fm?.[key];
    if (key === "sources" && Array.isArray(value)) {
      value = value.map((e) => {
        if (e === null || typeof e !== "object" || Array.isArray(e)) return e;
        const { sha256: _, ...rest } = e as Record<string, unknown>;
        return rest;
      });
    }
    // A path or a list of one path: the same dependency. A key left out,
    // one with no value and an empty list are all no dependency.
    if ((DEPENDENCY_KEY_NAMES as readonly string[]).includes(key)) {
      value = dependencyTargets(value) ?? value;
    }
    // A key left out and one with no value are both no value.
    out[key] = value === undefined ? null : value;
  }
  return canonical(out);
}

// Whether a content key differs between two frontmatters, as read.
export function contentKeysChanged(
  before: Frontmatter | null,
  after: Frontmatter | null,
): boolean {
  return contentOf(before) !== contentOf(after);
}

// Whether `after` changes the content of `before` (ADR-063): the body, the
// title, a dependency key or sources, as read, so the way a value or the
// body is written does not count, nor blank lines around the body. A
// version that cannot be read counts as changed.
export function contentChanged(before: string, after: string): boolean {
  const a = parseDocument(before);
  const b = parseDocument(after);
  if (!a.ok || !b.ok) return true;
  return (
    contentKeysChanged(a.frontmatter, b.frontmatter) ||
    a.body.trim() !== b.body.trim()
  );
}
