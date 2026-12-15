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

export interface Stamp {
  by: string;
  at: string;
}

// A time to the second, as records are written: in UTC
// (2026-11-10T01:00:00Z), or with the UTC offset of `like`, a datetime
// written before (2026-11-10T10:00:00+09:00), so that a time moved past a
// record keeps the offset the write began with (ADR-112).
export function isoSeconds(time: Date | number, like?: string): string {
  const offset = like?.match(/([+-])(\d{2}):?(\d{2})$/);
  if (offset === null || offset === undefined) {
    return `${new Date(time).toISOString().slice(0, 19)}Z`;
  }
  const [, sign, h, m] = offset;
  const minutes = (sign === "-" ? -1 : 1) * (Number(h) * 60 + Number(m));
  const local = new Date(new Date(time).getTime() + minutes * 60_000);
  return `${local.toISOString().slice(0, 19)}${sign}${h}:${m}`;
}

// The UTC offset of `timeZone` (an IANA name) at `time`, as +09:00, or
// null when the name is not one this runtime knows.
export function zoneOffset(
  timeZone: string,
  time: Date | number,
): string | null {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(time));
  } catch {
    return null;
  }
  const n = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? Number.NaN);
  const wall = Date.UTC(
    n("year"),
    n("month") - 1,
    n("day"),
    n("hour"),
    n("minute"),
    n("second"),
  );
  const seconds = Math.floor(new Date(time).getTime() / 1000) * 1000;
  const minutes = Math.round((wall - seconds) / 60_000);
  if (!Number.isFinite(minutes)) return null;
  const abs = Math.abs(minutes);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${minutes < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// Now, or `time`, to the second in the bundle's time zone (adaptrace.yml's
// timezone, ADR-112), or in UTC without one.
export function zonedSeconds(
  timeZone: string | undefined,
  time: Date | number = new Date(),
): string {
  const offset = timeZone === undefined ? null : zoneOffset(timeZone, time);
  // UTC itself is written with Z, as without a time zone.
  return offset === null || timeZone === "UTC"
    ? isoSeconds(time)
    : isoSeconds(time, offset);
}

// YYYY-MM-DD in the bundle's time zone, or the machine's without one: the
// log.md heading (ADR-112).
export function zonedDate(timeZone: string | undefined, now: Date): string {
  if (timeZone !== undefined && zoneOffset(timeZone, now) !== null) {
    return zonedSeconds(timeZone, now).slice(0, 10);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
    if ((DEPENDENCY_KEY_NAMES as readonly string[]).includes(key)) {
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
