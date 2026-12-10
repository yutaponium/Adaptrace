// How each write records its change (ADR-088): the one table every command
// that writes a document goes through. A write names what the person did;
// the table decides both what it records of the document's own
// dependencies (dependency_sha256) and what it gives the documents that
// depend on it (meaning_sha256, through content_sha256). No command
// decides either alone.

import type { Bundle } from "./bundle";
import type { Frontmatter } from "./frontmatter";
import { type BaselineKind, withBaseline } from "./hash";
import { type SeenMode, withSeen } from "./seen";

export type RecordKind =
  // The person reviewed the document against its dependencies, with no
  // change of meaning: review, stamp --verified, link --reviewed, a link
  // that only removes, migrate --reviewed, assess's verified proposal.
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
  // Another edit: set, the sync import, propose_update.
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
  // meaning_sha256: what the dependents compare with (see withBaseline).
  dependents: BaselineKind;
}

export const RECORD_RULES: Record<RecordKind, Rule> = {
  reviewed: { dependencies: "all", dependents: "keep" },
  "reviewed-changed": { dependencies: "all", dependents: "changed" },
  changed: { dependencies: "kept", dependents: "changed" },
  requested: { dependencies: "kept", dependents: "keep" },
  edited: { dependencies: "kept", dependents: "edit" },
  created: { dependencies: "all", dependents: "edit" },
};

// Whether the write records a review of every dependency: the check
// before it (--ack) applies.
export function reviewsDependencies(kind: RecordKind): boolean {
  return RECORD_RULES[kind].dependencies === "all" && kind !== "created";
}

// The document with content_sha256 written, and meaning_sha256 as the
// write gives the dependents. `text` still holds the content_sha256 from
// before the write. Null when it cannot be written safely.
export function withRecordedContent(
  text: string,
  path: string,
  kind: RecordKind,
): string | null {
  return withBaseline(text, path, RECORD_RULES[kind].dependents);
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
    : { kind: "edit", before, also };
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
  const content = withRecordedContent(text, path, kind);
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
