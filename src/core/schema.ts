// Adaptrace's vocabulary on top of OKF v0.2. See docs/spec/schema.md.

export const OKF_VERSION = "0.2";

// ISO 8601 datetime with an explicit UTC offset (OKF §5).
export const DATETIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

export const RESERVED_FILENAMES = ["index.md", "log.md"] as const;

export const KNOWN_TYPES = [
  "Requirement",
  "Acceptance",
  "Decision",
  "Task",
  "Risk",
  "Milestone",
  "Change Request",
  "Meeting",
  // An exchange outside a meeting: email, phone, chat, visit (ADR-048).
  "Communication",
] as const;

export const LIFECYCLE_STATUSES = ["draft", "stable", "deprecated"] as const;

// Typed dependency keys. Every key points from the concept that holds it to
// the target. `propagates` says whether a change to the target should mark
// the holder for review (used by impact analysis from v0.2 on).
export const DEPENDENCY_KEYS = {
  depends_on: { label: "depends on", propagates: true },
  derived_from: { label: "derived from", propagates: true },
  satisfies: { label: "satisfies", propagates: true },
  blocks: { label: "blocks", propagates: false },
  supersedes: { label: "supersedes", propagates: false },
  // A change request names the documents it would change (ADR-023). Not a
  // review chain: a request not yet decided makes nothing out of date.
  changes: { label: "changes", propagates: false },
  // The one document a finalized one changes a part of (ADR-134). It is
  // reviewed against that document, and what depends on that document
  // against this one, by how they look (look.ts), not along this key.
  amends: { label: "amends", propagates: false },
} as const;

export type DependencyKey = keyof typeof DEPENDENCY_KEYS;

// Frontmatter keys other than the dependency keys that OKF or Adaptrace
// reads: the frontmatter table in docs/spec/schema.md, and the keys that
// commands read (owner, due, backlog). A key close to one of these is
// likely a misspelling (ADR-047).
export const KNOWN_KEYS = [
  "type",
  "title",
  "description",
  "tags",
  "status",
  "generated",
  // Who created the document and who changed anything last, and when
  // (ADR-063): records only, not compared.
  "created",
  "modified",
  "verified",
  // Rewrites by Adaptrace waiting for a review (ADR-065).
  "review_requested",
  // The hash of the content Adaptrace last wrote or recorded (ADR-086).
  "content_sha256",
  // The version of each dependency last reviewed (ADR-088).
  "dependency_versions",
  // Suggestions of health a person decided to keep (ADR-106).
  "health_kept",
  "stale_after",
  "resource",
  "resource_sha256",
  "sources",
  // How far the work is, and what was decided (ADR-136).
  "work_state",
  "decision_state",
  "decisions",
  // When its content was settled, and what it did to others (ADR-135).
  "finalized",
  // Copies of what others did to it (ADR-134).
  "superseded_by",
  "amended_by",
  "received_at",
  "requested_by",
  "side",
  "role",
  "okf_version",
  "timestamp",
  "owner",
  "due",
  "backlog",
  // Meeting and Communication (ADR-048).
  "occurred_at",
  "participants",
  "channel",
] as const;

// Keys a new document of a type should have (ADR-049). Each entry is a list
// of alternatives: one of them is enough. Checked when a document is
// proposed, and by validate --strict (ADR-057), not by the default
// validate, so existing bundles see no new warnings.
// created and modified are recommended for every type (ADR-063), also
// for a type not listed below.
export const DATED_KEYS: readonly (readonly string[])[] = [
  ["created"],
  ["modified"],
];
const DATED = DATED_KEYS;

export const RECOMMENDED_KEYS: Record<string, readonly (readonly string[])[]> =
  {
    // sources: the basis may be outside the bundle (an RFP, a proposal).
    // An explicit null dependency means it has none (ADR-058).
    Requirement: [["derived_from", "depends_on", "sources"], ...DATED],
    Acceptance: [
      ["satisfies", "derived_from", "depends_on", "sources"],
      ...DATED,
    ],
    Decision: [
      ["decision_state"],
      ["derived_from", "depends_on", "sources"],
      ...DATED,
    ],
    Task: [["work_state"], ["owner"], ...DATED],
    Risk: [["work_state"], ["owner"], ...DATED],
    "Change Request": [
      ["received_at"],
      ["requested_by"],
      ["changes"],
      ["decision_state"],
      ...DATED,
    ],
    Milestone: [["due"], ...DATED],
    Meeting: [["occurred_at"], ["participants"], ...DATED],
    Communication: [["occurred_at"], ["channel"], ["participants"], ...DATED],
  };

export const DEPENDENCY_KEY_NAMES = Object.keys(
  DEPENDENCY_KEYS,
) as DependencyKey[];

// YAML's ways to write null on purpose: "null", "Null", "NULL", "~", or
// the tag "!!null" alone or before one of them or an empty string. An empty
// value also reads as null, but is not one of these.
const NULL_TEXT =
  /^(?:!!null(?:\s+(?:null|Null|NULL|~|""|''))?|null|Null|NULL|~)$/;

export function isNullText(text: string): boolean {
  return NULL_TEXT.test(text.trim());
}

// Top-level keys written as null in the frontmatter lines, not those left
// with no value.
export function writtenNullKeys(lines: readonly string[]): Set<string> {
  const keys = new Set<string>();
  for (const line of lines) {
    const m = /^["']?([^\s"':#][^"':]*)["']?\s*:\s*(\S.*?)(?:\s+#.*)?\s*$/.exec(
      line,
    );
    if (m?.[1] !== undefined && m[2] !== undefined && isNullText(m[2])) {
      keys.add(m[1].trim());
    }
  }
  return keys;
}

// The keys the state of a document of a type is in (ADR-136); none for a type
// that has none.
export type StateKey = "work_state" | "decision_state";
const STATE_KEYS: Readonly<Record<string, readonly StateKey[]>> = {
  Task: ["work_state"],
  Issue: ["work_state"],
  Risk: ["work_state"],
  Milestone: ["work_state"],
  Decision: ["decision_state"],
  Approval: ["decision_state"],
  "Change Request": ["work_state", "decision_state"],
};
export function stateKeysOf(type: unknown): readonly StateKey[] {
  return typeof type === "string" && Object.hasOwn(STATE_KEYS, type)
    ? (STATE_KEYS[type] ?? [])
    : [];
}

// work_state values that mean the work is finished, while the document stays
// valid (ADR-063): a Task done, a Risk closed, a change request
// implemented. Stopped documents are status: deprecated instead. Compared
// without case or surrounding spaces. The full list of values is not settled
// (docs/STATUS.md), so commands take another list with --done.
export const DONE_STATES = ["done", "closed", "implemented"];

// The finished work_state values, for Tasks and for other types: the Backlog.md
// statuses are Task statuses, so they change the Task list only (ADR-073).
export interface FinishedStates {
  all: readonly string[];
  tasks: readonly string[];
}

// The finished values for a document of the given type.
export function statesFor(
  type: unknown,
  done: readonly string[] | FinishedStates,
): readonly string[] {
  if (Array.isArray(done)) return done;
  const f = done as FinishedStates;
  return type === "Task" ? f.tasks : f.all;
}

export function isDoneState(
  value: unknown,
  done: readonly string[] = DONE_STATES,
): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim().toLowerCase();
  return done.some((d) => d.trim().toLowerCase() === v);
}
