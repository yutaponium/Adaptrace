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
import { resolvePath } from "./links";
import { DATETIME, DEPENDENCY_KEY_NAMES } from "./schema";
import { realDay } from "./time";

export interface Stamp {
  by: string;
  at: string;
}

// The time of a datetime with an offset, in milliseconds; NaN for anything
// else, a value that only looks like one (month 13) too.
export function timeOf(value: unknown): number {
  return typeof value === "string" && DATETIME.test(value)
    ? Date.parse(value)
    : Number.NaN;
}

// The time of a record or request entry ({ by, at, ... }), or of a legacy
// timestamp (a datetime string).
export function recordTime(entry: unknown): number {
  return timeOf(
    entry !== null && typeof entry === "object"
      ? (entry as Record<string, unknown>).at
      : entry,
  );
}

// How far ahead of the clock a date may be: another machine's clock.
export const CLOCK_AHEAD_MS = 10 * 60 * 1000;

// Why `at`, given as `name`, is not a time to record, or null.
export function wrongTime(at: string, name: string): string | null {
  if (
    !DATETIME.test(at) ||
    !realDay(at) ||
    // No 24:00 or 60 minutes: written as given, it would read as another time.
    !/T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):?[0-5]\d)$/.test(
      at,
    ) ||
    Number.isNaN(new Date(at).getTime())
  ) {
    return `${name} must be a date and time with a UTC offset, such as 2026-11-30T10:00:00+09:00`;
  }
  // Not in the future: a typo there would keep documents stale until that
  // day. A few minutes of clock difference are allowed.
  return new Date(at).getTime() > Date.now() + CLOCK_AHEAD_MS
    ? `${name} ${at} is in the future`
    : null;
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

// The same, but that a later modified (an --at in the past) does not go back.
export function withModifiedForward(text: string, stamp: Stamp): string {
  const parsed = parseDocument(text);
  const now = parsed.ok ? recordTime(parsed.frontmatter?.modified) : Number.NaN;
  return now > Date.parse(stamp.at) ? text : withModified(text, stamp);
}

// JSON with the keys of objects in order, so the order they were written
// in does not matter. Undefined reads as null.
export function canonical(value: unknown): string {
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

// The documents a dependency value names, as compared: each resolved from
// the document at `path` (a relative path, a concept ID without .md), as a
// sorted set. A value that is not a path or a list of paths stays as is.
function targetsOf(value: unknown, path: string): unknown {
  return targetNames(value, path) ?? value;
}

// The documents a dependency value names, each as `/path` without .md,
// resolved from the document at `path`, sorted and without repeats. Null
// for a value that is not a path or a list of paths.
function targetNames(value: unknown, path: string): string[] | null {
  const written = dependencyTargets(value);
  if (written === null) return null;
  const names = written.map((v) => {
    const resolved = resolvePath(v, path);
    return resolved === null ? v : `/${resolved.replace(/\.md$/, "")}`;
  });
  return [...new Set(names)].sort();
}

// The content keys as compared: the SHA-256 recorded in sources is a
// record of a review (ADR-022), not content.
export function contentOf(
  fm: Frontmatter | null,
  path: string,
  keys: readonly string[],
): string {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    let value = fm?.[key];
    if (key === "sources" && Array.isArray(value)) {
      value = value.map((e) => {
        if (e === null || typeof e !== "object" || Array.isArray(e)) return e;
        const { sha256: _, ...rest } = e as Record<string, unknown>;
        return rest;
      });
    }
    // The same documents, however written or ordered: the same
    // dependency. A key left out, one with no value and an empty list are
    // all no dependency.
    if (
      (DEPENDENCY_KEY_NAMES as readonly string[]).includes(key) ||
      key === "amends"
    ) {
      value = targetsOf(value, path);
    }
    // A key left out and one with no value are both no value.
    out[key] = value === undefined ? null : value;
  }
  return canonical(out);
}

// A body as compared: without the blank lines before it and the
// whitespace after it, which editors and sync add or drop. The first line
// keeps its indent (an indented code block is content). The same rule for
// generated (here), stale-generated (drift.ts) and whether a sync import
// moves generated (backlog.ts). The sync hash keeps its own rule, so the
// hashes recorded before stay valid.
export function bodyText(body: string): string {
  return body.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/\s+$/, "");
}

// Whether a content key differs between two frontmatters of the document
// at `path` (bundle path), as read. `keys` narrows the keys compared to
// some of CONTENT_KEYS. `beforePath` is where `before` was, for a document
// moved since: its relative dependencies are resolved from there.
export function contentKeysChanged(
  before: Frontmatter | null,
  after: Frontmatter | null,
  path: string,
  keys: readonly string[] = CONTENT_KEYS,
  beforePath: string = path,
): boolean {
  return contentOf(before, beforePath, keys) !== contentOf(after, path, keys);
}

// Whether `after` changes the content of `before` (ADR-063): the body, the
// title, a dependency key or sources, as read, so the way a value or the
// body is written does not count, nor blank lines around the body, nor the
// order of a dependency's documents. `path` is the document's bundle path,
// which relative dependencies are resolved from. A
// version that cannot be read counts as changed.
export function contentChanged(
  before: string,
  after: string,
  path: string,
): boolean {
  const a = parseDocument(before);
  const b = parseDocument(after);
  if (!a.ok || !b.ok) return true;
  return (
    contentKeysChanged(a.frontmatter, b.frontmatter, path) ||
    bodyText(a.body) !== bodyText(b.body)
  );
}
