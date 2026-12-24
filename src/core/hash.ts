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

// A way to hash a content: the name written before each value, and the
// frontmatter keys it covers. The body's side is the same in all. A record is
// checked by the method it names, so a new one does not invalidate the
// records written before.
export interface HashMethod {
  name: string;
  keys: readonly string[];
}
export const V1: HashMethod = { name: "v1", keys: V1_KEYS };
// Format 3 (ADR-135): what a document amends is content too.
export const V2: HashMethod = { name: "v2", keys: [...V1_KEYS, "amends"] };

// The method of the documents this version writes.
export const HASH_METHOD = V2;

export interface ContentHash {
  frontmatter: string;
  body: string;
}

const DIGEST = /^[0-9a-f]{64}$/;
const ANY_METHOD = /^v[0-9]+:/;

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// The hash of a content: `frontmatter` and `body` as parsed, `path` the
// document's bundle path (relative dependencies are resolved from it).
// The frontmatter side is the content keys of the method as JSON with sorted keys
// (contentOf); the body side is the body as compared (bodyText: no BOM,
// LF line ends, no blank lines before it, no whitespace after it; spaces at
// the end of a line kept; no Unicode normalization). Both in UTF-8.
export function contentHash(
  frontmatter: Frontmatter | null,
  body: string,
  path: string,
  method = HASH_METHOD,
): ContentHash {
  return {
    frontmatter: `${method.name}:${sha256(contentOf(frontmatter, path, method.keys))}`,
    body: `${method.name}:${sha256(bodyText(body))}`,
  };
}

// Whether a document's content keys are in the simple forms, which the
// methods are defined for (ADR-091). A hash is not written for another: validate
// reports it, and it is fixed by hand first.
export function hashable(text: string, method = HASH_METHOD): boolean {
  const parsed = parseDocument(text);
  if (!parsed.ok) return false;
  return (
    contentShapeIssues(
      yamlText(frontmatterLines(text)),
      parsed.frontmatter,
      method.keys,
    ).length === 0
  );
}

// What is wrong with the content keys, as validate tells it (ADR-091);
// null when they are in the simple forms.
export function contentShapeProblem(
  lines: readonly string[],
  frontmatter: Record<string, unknown> | null,
  method = HASH_METHOD,
): string | null {
  return contentShape(lines, frontmatter, method)?.problem ?? null;
}

// contentShapeProblem, with a short line of it (summary): what kinds of
// form are wrong, without how the simple forms are written.
export function contentShape(
  lines: readonly string[],
  frontmatter: Record<string, unknown> | null,
  method = HASH_METHOD,
): { problem: string; summary: string } | null {
  const shape = contentShapeIssues(yamlText(lines), frontmatter, method.keys);
  if (shape.length === 0) return null;
  const labels = shape.flatMap((s) => shapeLabel(s) ?? []);
  return {
    problem: `the content keys (${method.keys.join(", ")}) must be written in the simple forms, without ${shape.map(shapeMessage).join("; ")}`,
    summary: `the content keys are not in the simple forms${labels.length > 0 ? ` (${labels.join("; ")})` : ""}`,
  };
}

// The hash of a document's text; null when it cannot be read.
export function documentHash(
  text: string,
  path: string,
  method = HASH_METHOD,
): ContentHash | null {
  const parsed = parseDocument(text);
  if (!parsed.ok) return null;
  return contentHash(parsed.frontmatter, parsed.body, path, method);
}

export function conceptHash(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
  method = HASH_METHOD,
): ContentHash {
  return contentHash(concept.frontmatter, concept.body, concept.path, method);
}

// The key that holds the hash of the content Adaptrace last wrote or
// recorded (ADR-086). A change of the content without a record shows as a
// hash that differs from it; no date tells which entry is the latest.
export const BASELINE_KEY = "content_sha256";

// What a hash value is: none, a hash of the method asked for, one of another
// method, or malformed. One of another method is not computed here.
export type RecordHash =
  | { kind: "none" }
  | { kind: "hash"; hash: ContentHash }
  // Written by an earlier version: a merge brings one into a migrated bundle.
  | { kind: "older-method" }
  // Written by a later one.
  | { kind: "unknown-method" }
  | { kind: "invalid" };

export const OLDER_METHOD =
  "its content_sha256 is of a method an earlier version of Adaptrace wrote";

// The hash in content_sha256 of a frontmatter.
export function baselineHash(
  fm: Frontmatter | null | undefined,
  method = HASH_METHOD,
): RecordHash {
  if (fm === null || fm === undefined) return { kind: "none" };
  return hashValue(fm[BASELINE_KEY], method);
}

// The sha256 of a record or review request entry. Written by versions
// before ADR-086, and read only by migrate, which takes the hash in
// content_sha256 from them, so they are always v1.
export function recordHash(entry: unknown): RecordHash {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return { kind: "none" };
  }
  return hashValue((entry as Record<string, unknown>).sha256, V1);
}

function hashValue(value: unknown, { name }: HashMethod): RecordHash {
  if (value === undefined) return { kind: "none" };
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { kind: "invalid" };
  }
  const v = value as Record<string, unknown>;
  const ofMethod = (s: unknown) => (s as string).startsWith(`${name}:`);
  const valid = (s: unknown) =>
    ofMethod(s) && DIGEST.test((s as string).slice(name.length + 1));
  // Another method named on every side: read by that method, whatever sides
  // it has.
  const named = Object.values(v);
  if (
    named.length > 0 &&
    named.every((s) => typeof s === "string" && ANY_METHOD.test(s)) &&
    !named.every(ofMethod)
  ) {
    // A value of this method among them is still checked.
    if (named.filter(ofMethod).some((s) => !valid(s))) {
      return { kind: "invalid" };
    }
    const number = (method: string) => Number.parseInt(method.slice(1), 10);
    return named.every((s) => number(s as string) <= number(name))
      ? { kind: "older-method" }
      : { kind: "unknown-method" };
  }
  const keys = Object.keys(v).sort();
  if (keys.join(",") !== "body,frontmatter") return { kind: "invalid" };
  const sides = [v.frontmatter, v.body];
  if (sides.some((s) => typeof s !== "string" || !ANY_METHOD.test(s))) {
    return { kind: "invalid" };
  }
  if (sides.every(valid)) {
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
export function withBaseline(
  text: string,
  path: string,
  method = HASH_METHOD,
): string | null {
  return safeBaseline(text, path, method);
}

export const UNSAFE_BASELINE =
  "content_sha256 cannot be written safely (a comment on it or a quoted key, for example), or the content keys are not in the simple forms (validate reports non-json-content); edit it by hand";

// The document with content_sha256 set to the hash of its content, at the
// end of the frontmatter when it is new; null when it cannot be read, or
// the edit would not read back as that alone (a quoted key) or would
// remove a comment.
export function safeBaseline(
  text: string,
  path: string,
  method = HASH_METHOD,
): string | null {
  // No hash for content keys outside the simple forms (ADR-091).
  if (!hashable(text, method)) return null;
  const hash = documentHash(text, path, method);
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
