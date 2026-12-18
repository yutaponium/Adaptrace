// The shapes of health's findings and of health_kept, the records of the
// suggestions a person kept (ADR-033, ADR-106). Apart from health and
// health-kept, so that validate reads the shape of health_kept without
// what writes it (ADR-132).
import type { Frontmatter } from "../core/frontmatter";
import type { Edge } from "../core/graph";
import { DATETIME, DEPENDENCY_KEYS } from "../core/schema";

export type HealthCode =
  | "deprecated-target"
  | "redundant-dependency"
  | "orphan"
  // A record in health_kept that matches no suggestion now (ADR-106).
  | "unmatched-kept";

export interface HealthFinding {
  code: HealthCode;
  file: string;
  line?: number;
  message: string;
  // deprecated-target and redundant-dependency: the edge in question.
  edge?: Edge;
  // deprecated-target: the live documents that supersede the target,
  // directly or through other deprecated ones.
  replacedBy?: string[];
  // redundant-dependency: the longer path that reaches the same document.
  via?: Edge[];
  // The record of keeping this suggestion (ADR-106); for unmatched-kept,
  // the record that matches none.
  kept?: Kept;
}

export const KEPT_KEY = "health_kept";

// The suggestions a person can keep.
export const KEPT_CODES = [
  "deprecated-target",
  "redundant-dependency",
  "orphan",
] as const satisfies readonly HealthCode[];

export type KeptCode = (typeof KEPT_CODES)[number];

export interface Kept {
  code: KeptCode;
  // The dependency key and its target as a bundle absolute path; none for
  // orphan.
  kind?: string;
  to?: string;
  reason: string;
  by: string;
  at: string;
}

const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

function isKept(entry: unknown): entry is Kept {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return false;
  }
  const e = entry as Record<string, unknown>;
  if (!KEPT_CODES.includes(e.code as KeptCode)) return false;
  if (!isText(e.reason) || !isText(e.by)) return false;
  if (typeof e.at !== "string" || !DATETIME.test(e.at)) return false;
  if (e.code === "orphan") return e.kind === undefined && e.to === undefined;
  return (
    typeof e.kind === "string" &&
    Object.hasOwn(DEPENDENCY_KEYS, e.kind) &&
    typeof e.to === "string" &&
    e.to.startsWith("/")
  );
}

// Whether `value` is a list of records in the shape health_kept takes.
export function isKeptList(value: unknown): value is Kept[] {
  return Array.isArray(value) && value.every(isKept);
}

// The records of a document; none when the key is missing or not in its
// shape (validate warns about that).
export function keptOf(fm: Frontmatter | null | undefined): Kept[] {
  const value = fm?.[KEPT_KEY];
  return isKeptList(value) ? value : [];
}
