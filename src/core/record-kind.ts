// How each write records its change (ADR-088): the one table every command
// that writes a document goes through. A write names what the person did;
// the table decides what it records of the document's own dependencies
// (dependency_versions). What the documents that depend on it see is its
// version, which only a generated written moves (versionOf in version.ts).

import type { Bundle } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import { withBaseline } from "./hash";
import { type SeenMode, withRefreshedSeen, withSeen } from "./seen";

export type RecordKind =
  // The person reviewed the document against its dependencies, with no
  // change of meaning: review, link --reviewed, migrate --reviewed,
  // assess's verified proposal.
  | "reviewed"
  // Reviewed, and the meaning changed: review --meaning-changed, migrate
  // --reviewed --meaning-changed or with a title, dependency or sources
  // changed by hand.
  | "reviewed-changed"
  // A change of meaning recorded without a review of the dependencies:
  // stamp (generated), a draft's link, assess's generated proposal.
  | "changed"
  // A review request written: link without --reviewed, a sync import
  // that only adds dependencies (ADR-096), the documents supersede
  // relinks. No change of meaning, no review.
  | "requested"
  // Dependencies removed alone: a link that only removes (ADR-090), a
  // sync import that only removes them (ADR-096). No change of meaning.
  | "unlinked"
  // Another edit: set, the sync import, propose_update, supersede's new
  // document.
  | "edited"
  // A new document: new, extract, meeting, sync's new tasks,
  // propose_document.
  | "created";

interface Rule {
  // dependency_versions: "all", every dependency at its version now (the
  // check before a review, --ack, made sure each changed one was looked
  // at); "kept", the entries as they were, but for `also` and for a
  // document with no record before, which gets them all.
  dependencies: "all" | "kept";
  // generated, the version its dependents compare with: "always",
  // "never", or "content" when the write changes the content (the body,
  // the title, a dependency key or sources).
  generated: "always" | "never" | "content";
}

export const RECORD_RULES: Record<RecordKind, Rule> = {
  reviewed: { dependencies: "all", generated: "never" },
  "reviewed-changed": { dependencies: "all", generated: "always" },
  changed: { dependencies: "kept", generated: "always" },
  requested: { dependencies: "kept", generated: "never" },
  unlinked: { dependencies: "kept", generated: "never" },
  edited: { dependencies: "kept", generated: "content" },
  created: { dependencies: "all", generated: "always" },
};

// Whether the write records generated, from the table.
export function writesGenerated(
  kind: RecordKind,
  contentChanged: boolean,
): boolean {
  const rule = RECORD_RULES[kind].generated;
  return rule === "always" || (rule === "content" && contentChanged);
}

// How a change of the dependencies alone is recorded (ADR-090, ADR-093,
// ADR-096): link and the sync import both choose here. A draft is still
// being written: its change is a change of meaning. A new dependency gets
// a review request, unless the person reviewed against it; removing alone
// is no change of meaning, unless the person judged it one.
export function dependencyChangeKind(change: {
  draft: boolean;
  added: boolean;
  reviewed?: boolean;
  meaningChanged?: boolean;
}): RecordKind {
  if (change.draft) return "changed";
  if (change.meaningChanged) {
    return change.reviewed ? "reviewed-changed" : "changed";
  }
  if (!change.added) return "unlinked";
  return change.reviewed ? "reviewed" : "requested";
}

// Whether the write records a review of every dependency: the check
// before it (--ack) applies.
export function reviewsDependencies(kind: RecordKind): boolean {
  return RECORD_RULES[kind].dependencies === "all" && kind !== "created";
}

// The document with content_sha256 written, and the entries of
// dependency_versions written for the content before moved to it
// (ADR-092). Null when it cannot be written safely.
export function withRecordedContent(text: string, path: string): string | null {
  const out = withBaseline(text, path);
  return out === null ? null : withRefreshedSeen(text, out);
}

// What the write records in dependency_versions. `before` is the
// frontmatter before the write (null for a new document); `also`, the
// dependencies a "kept" write takes at their version now (those a draft
// is written against).
export function seenModeOf(
  kind: RecordKind,
  before: Frontmatter | null,
  also: string[] = [],
): SeenMode {
  // A new document is no review: what its check leaves out is written
  // too (ADR-094).
  return kind === "created"
    ? { kind: "created" }
    : RECORD_RULES[kind].dependencies === "all"
      ? { kind: "review", also }
      : { kind: "edit", before, also };
}

// The document with dependency_versions written as the write records it,
// from `bundle` as the write leaves it. Null when it cannot be written
// safely.
export function withRecordedDependencies(
  text: string,
  path: string,
  bundle: Bundle,
  kind: RecordKind,
  before: Frontmatter | null,
  also: string[] = [],
): string | null {
  return withSeen(text, path, bundle, seenModeOf(kind, before, also));
}

// Both, for a write of one document: content first (it reads the hash the
// text had), then the dependencies.
export function withRecord(
  text: string,
  path: string,
  bundle: Bundle,
  kind: RecordKind,
  before: Frontmatter | null,
  also: string[] = [],
): { text: string } | { error: "content" | "dependencies" } {
  const content = withRecordedContent(text, path);
  if (content === null) return { error: "content" };
  const recorded = withRecordedDependencies(
    content,
    path,
    bundle,
    kind,
    before,
    also,
  );
  if (recorded === null) return { error: "dependencies" };
  return { text: recorded };
}
