// The content hash (ADR-064, ADR-070): what a record (generated, an entry
// of verified or of review_requested) saw of the content, as two SHA-256
// values, one for the frontmatter's content keys and one for the body. A
// change of the content after the last record shows as a hash that
// differs, without git. The hash is computed by the same rule as whether a
// change moves generated (contentChanged), so the two never disagree.
import { createHash } from "node:crypto";
import type { Concept } from "./bundle";
import {
  editFrontmatter,
  type Frontmatter,
  parseDocument,
} from "./frontmatter";
import { bodyText, contentOf } from "./stamps";

// The keys v1 covers, pinned: a key added to the content later goes into
// a new method, so the v1 values recorded stay valid. Their rule is
// contentOf's, and the body's is bodyText's; a golden test keeps both.
const V1_KEYS = [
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

// What a record's sha256 is: none, a hash this version reads, one of a
// method it does not know, or malformed.
export type RecordHash =
  | { kind: "none" }
  | { kind: "hash"; hash: ContentHash }
  | { kind: "unknown-method" }
  | { kind: "invalid" };

export function recordHash(entry: unknown): RecordHash {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return { kind: "none" };
  }
  const value = (entry as Record<string, unknown>).sha256;
  if (value === undefined) return { kind: "none" };
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { kind: "invalid" };
  }
  const v = value as Record<string, unknown>;
  // A method named on every side, not v1: a later version's record, read
  // by its method, whatever sides it has.
  const named = Object.values(v);
  if (
    named.length > 0 &&
    named.every((s) => typeof s === "string" && ANY_METHOD.test(s)) &&
    named.some((s) => !(s as string).startsWith("v1:"))
  ) {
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
  // Each side names a method and has its value: one this version does not
  // know (v2 written by a later version), or a v1 value of the wrong form.
  if (sides.some((s) => (s as string).startsWith("v1:"))) {
    const v1 = sides.filter((s) => (s as string).startsWith("v1:"));
    if (v1.some((s) => !VALUE.test(s as string))) return { kind: "invalid" };
  }
  return { kind: "unknown-method" };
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

// `stamp` with the hash of the content it records: for generated or an
// entry of verified written together with that content.
export function hashedStamp<T extends object>(
  stamp: T,
  frontmatter: Frontmatter | null,
  body: string,
  path: string,
): T & { sha256: ContentHash } {
  return { ...stamp, sha256: contentHash(frontmatter, body, path) };
}

// The document with the hash of its content added to generated, which the
// caller has just written. The text as it was when it cannot be read or
// has no generated mapping.
export function withGeneratedHash(text: string, path: string): string {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return text;
  const g = parsed.frontmatter.generated;
  if (g === null || typeof g !== "object" || Array.isArray(g)) return text;
  return editFrontmatter(text, {
    generated: hashedStamp(g, parsed.frontmatter, parsed.body, path),
  });
}

// `stamp` with the hash of the content of `text` (the document as it will
// be written); `stamp` as it is when the text cannot be read.
export function textHashedStamp<T extends object>(
  stamp: T,
  text: string,
  path: string,
): T | (T & { sha256: ContentHash }) {
  const hash = documentHash(text, path);
  return hash === null ? stamp : { ...stamp, sha256: hash };
}
