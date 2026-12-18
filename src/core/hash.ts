// The content hash (ADR-064, ADR-070): what a record (generated, an entry
// of verified or of review_requested) saw of the content, as two SHA-256
// values, one for the frontmatter's content keys and one for the body. A
// change of the content after the last record shows as a hash that
// differs, without git. The hash is computed by the same rule as whether a
// change moves generated (contentChanged), so the two never disagree.
import { createHash } from "node:crypto";
import type { Concept } from "./bundle";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  frontmatterLines,
  parseDocument,
} from "./frontmatter";
import { bodyText, contentOf } from "./stamps";
import {
  contentShapeIssues,
  shapeLabel,
  shapeMessage,
  yamlText,
} from "./yaml-shape";

// The keys v1 covers, pinned: a key added to the content later goes into
// a new method, so the v1 values recorded stay valid. Their rule is
// contentOf's, and the body's is bodyText's; a golden test keeps both.
export const V1_KEYS = [
  "title",
  "depends_on",
  "derived_from",
  "satisfies",
  "blocks",
  "supersedes",
  "changes",
  "sources",
] as const;

// The normalization written before each value. Another one is added as v2,
// and a record is checked by the method it names, so changing the rule
// does not invalidate the records written before.
export const HASH_METHOD = "v1";

export interface ContentHash {
  frontmatter: string;
  body: string;
}

const VALUE = /^v1:[0-9a-f]{64}$/;
const ANY_METHOD = /^v[0-9]+:/;

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// The hash of a content: `frontmatter` and `body` as parsed, `path` the
// document's bundle path (relative dependencies are resolved from it).
// v1: the frontmatter side is the content keys as JSON with sorted keys
// (contentOf); the body side is the body as compared (bodyText: no BOM,
// LF line ends, no blank lines before it, no whitespace after it; spaces at
// the end of a line kept; no Unicode normalization). Both in UTF-8.
export function contentHash(
  frontmatter: Frontmatter | null,
  body: string,
  path: string,
): ContentHash {
  return {
    frontmatter: `${HASH_METHOD}:${sha256(contentOf(frontmatter, path, V1_KEYS))}`,
    body: `${HASH_METHOD}:${sha256(bodyText(body))}`,
  };
}

// Whether a document's content keys are in the simple forms, which v1 is
// defined for (ADR-091). A hash is not written for another: validate
// reports it, and it is fixed by hand first.
export function hashable(text: string): boolean {
  const parsed = parseDocument(text);
  if (!parsed.ok) return false;
  return (
    contentShapeIssues(
      yamlText(frontmatterLines(text)),
      parsed.frontmatter,
      V1_KEYS,
    ).length === 0
  );
}

// What is wrong with the content keys, as validate tells it (ADR-091);
// null when they are in the simple forms.
export function contentShapeProblem(
  lines: readonly string[],
  frontmatter: Record<string, unknown> | null,
): string | null {
  return contentShape(lines, frontmatter)?.problem ?? null;
}

// contentShapeProblem, with a short line of it (summary): what kinds of
// form are wrong, without how the simple forms are written.
export function contentShape(
  lines: readonly string[],
  frontmatter: Record<string, unknown> | null,
): { problem: string; summary: string } | null {
  const shape = contentShapeIssues(yamlText(lines), frontmatter, V1_KEYS);
  if (shape.length === 0) return null;
  const labels = shape.flatMap((s) => shapeLabel(s) ?? []);
  return {
    problem: `the content keys (${V1_KEYS.join(", ")}) must be written in the simple forms, without ${shape.map(shapeMessage).join("; ")}`,
    summary: `the content keys are not in the simple forms${labels.length > 0 ? ` (${labels.join("; ")})` : ""}`,
  };
}

// The hash of a document's text; null when it cannot be read.
export function documentHash(text: string, path: string): ContentHash | null {
  const parsed = parseDocument(text);
  if (!parsed.ok) return null;
  return contentHash(parsed.frontmatter, parsed.body, path);
}

export function conceptHash(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): ContentHash {
  return contentHash(concept.frontmatter, concept.body, concept.path);
}

// The key that holds the hash of the content Adaptrace last wrote or
// recorded (ADR-086). A change of the content without a record shows as a
// hash that differs from it; no date tells which entry is the latest.
export const BASELINE_KEY = "content_sha256";

// What a hash value is: none, a hash this version reads, one of a method it
// does not know, or malformed.
export type RecordHash =
  | { kind: "none" }
  | { kind: "hash"; hash: ContentHash }
  | { kind: "unknown-method" }
  | { kind: "invalid" };

// The hash in content_sha256 of a frontmatter.
export function baselineHash(fm: Frontmatter | null | undefined): RecordHash {
  if (fm === null || fm === undefined) return { kind: "none" };
  return hashValue(fm[BASELINE_KEY]);
}

// The sha256 of a record or review request entry. Written by versions
// before ADR-086, and read only by migrate, which takes the hash in
// content_sha256 from them.
export function recordHash(entry: unknown): RecordHash {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return { kind: "none" };
  }
  return hashValue((entry as Record<string, unknown>).sha256);
}

function hashValue(value: unknown): RecordHash {
  if (value === undefined) return { kind: "none" };
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { kind: "invalid" };
  }
  const v = value as Record<string, unknown>;
  // A method named on every side, not v1: a later version's hash, read by
  // its method, whatever sides it has.
  const named = Object.values(v);
  if (
    named.length > 0 &&
    named.every((s) => typeof s === "string" && ANY_METHOD.test(s)) &&
    named.some((s) => !(s as string).startsWith("v1:"))
  ) {
    // A v1 value among them is still checked.
    const v1 = named.filter((s) => (s as string).startsWith("v1:"));
    if (v1.some((s) => !VALUE.test(s as string))) return { kind: "invalid" };
    return { kind: "unknown-method" };
  }
  const keys = Object.keys(v).sort();
  if (keys.join(",") !== "body,frontmatter") return { kind: "invalid" };
  const sides = [v.frontmatter, v.body];
  if (sides.some((s) => typeof s !== "string" || !ANY_METHOD.test(s))) {
    return { kind: "invalid" };
  }
  if (sides.every((s) => VALUE.test(s as string))) {
    return {
      kind: "hash",
      hash: { frontmatter: v.frontmatter as string, body: v.body as string },
    };
  }
  return { kind: "invalid" };
}

// The sides of `now` that differ from `recorded`.
export function changedSides(
  recorded: ContentHash,
  now: ContentHash,
): ("frontmatter" | "body")[] {
  const out: ("frontmatter" | "body")[] = [];
  if (recorded.frontmatter !== now.frontmatter) out.push("frontmatter");
  if (recorded.body !== now.body) out.push("body");
  return out;
}

export function sameHash(a: ContentHash, b: ContentHash): boolean {
  return a.frontmatter === b.frontmatter && a.body === b.body;
}

// The document with content_sha256 set to the hash of its content: every
// command that writes the content, or records it, writes it so (ADR-086).
// null when it cannot be written safely: the command refuses, as writing
// the content without it would leave the hash of an older one.
export function withBaseline(text: string, path: string): string | null {
  return safeBaseline(text, path);
}

export const UNSAFE_BASELINE =
  "content_sha256 cannot be written safely (a comment on it or a quoted key, for example), or the content keys are not in the simple forms (validate reports non-json-content); edit it by hand";

// The document with content_sha256 set to the hash of its content, at the
// end of the frontmatter when it is new; null when it cannot be read, or
// the edit would not read back as that alone (a quoted key) or would
// remove a comment.
export function safeBaseline(text: string, path: string): string | null {
  // No v1 hash for content keys outside the simple forms (ADR-091).
  if (!hashable(text)) return null;
  const hash = documentHash(text, path);
  if (hash === null) return null;
  const out = editFrontmatter(text, { [BASELINE_KEY]: hash });
  const back = parseDocument(out);
  if (
    !back.ok ||
    back.frontmatter === null ||
    JSON.stringify(back.frontmatter[BASELINE_KEY]) !== JSON.stringify(hash) ||
    comments(out) < comments(text) ||
    frontmatterLines(out).filter((l) => /^["']?content_sha256["']?\s*:/.test(l))
      .length !== 1
  ) {
    return null;
  }
  return out;
}
