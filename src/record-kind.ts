// How each write records its change (ADR-088): the one table every command
// that writes a document goes through. A write names what the person did;
// the table decides what it records of the document's own dependencies
// (dependency_sha256). What the documents that depend on it see is its
// version, which only a generated written moves (versionOf in seen.ts).

import type { Bundle } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import { withBaseline } from "./hash";
import { type SeenMode, withSeen } from "./seen";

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
  // A review request written: link without --reviewed, the documents
  // supersede relinks. No change of meaning, no review.
  | "requested"
  // Another edit: set, the sync import, propose_update, a link that only
  // removes (ADR-090).
  | "edited"
  // A new document: new, extract, meeting, sync's new tasks,
  // propose_document, supersede's new document.
  | "created";

interface Rule {
  // dependency_sha256: "all", every dependency at its version now (the
  // check before a review, --ack, made sure each changed one was looked
  // at); "kept", the entries as they were, but for `also` and for a
  // document with no record before, which gets them all.
  dependencies: "all" | "kept";
}

export const RECORD_RULES: Record<RecordKind, Rule> = {
  reviewed: { dependencies: "all" },
  "reviewed-changed": { dependencies: "all" },
  changed: { dependencies: "kept" },
  requested: { dependencies: "kept" },
  edited: { dependencies: "kept" },
  created: { dependencies: "all" },
};

// Whether the write records a review of every dependency: the check
// before it (--ack) applies.
export function reviewsDependencies(kind: RecordKind): boolean {
  return RECORD_RULES[kind].dependencies === "all" && kind !== "created";
}

// The document with content_sha256 written. Null when it cannot be
// written safely.
export function withRecordedContent(text: string, path: string): string | null {
  return withBaseline(text, path);
}

// What the write records in dependency_sha256. `before` is the
// frontmatter before the write (null for a new document); `also`, the
// dependencies a "kept" write takes at their version now (those a draft
// is written against).
export function seenModeOf(
  kind: RecordKind,
  before: Frontmatter | null,
  also: string[] = [],
): SeenMode {
  return RECORD_RULES[kind].dependencies === "all"
    ? { kind: "review" }
    : // Only a change of meaning is written against the dependencies as
      // they are: an edit or a request is no claim about them (ADR-090).
      { kind: "edit", before, also, fresh: kind === "changed" };
}

// The document with dependency_sha256 written as the write records it,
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
