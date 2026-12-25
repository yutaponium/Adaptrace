// How a planner says no (ADR-095). An error the command line causes on its
// own (options that do not go together, a key a command does not take) is
// a usage error: the CLI exits with 2 and shows the usage. Any other error
// is a refusal by the state of the bundle or of a document: the CLI exits
// with 1 and shows only the message, whose advice the usage would bury.
//
// Each refusal also carries a code for its reason and the kind of action
// that deals with it (ADR-107), which --format json prints, so that a
// tool reading it need not read the message. The codes and the actions
// are part of the output: changing one is a change of the format.

// What deals with a refusal.
export type RefusalAction =
  // The command line is wrong: fix it and run again.
  | "fix-command"
  // A file changed after it was read (ADR-105): run the command again.
  | "retry"
  // A dependency changed after the document was last reviewed: review the
  // document against it, then name it in --ack.
  | "ack-dependency"
  // The content changed without a record: record it (review or stamp), or
  // undo the change.
  | "record-change-first"
  // The document has no record of its content: record it with stamp first.
  | "stamp-first"
  // Its records do not follow the rules: migrate <document> (ADR-084).
  | "migrate-document"
  // The bundle is not migrated: migrate the whole bundle.
  | "migrate-bundle"
  // A later version wrote it: update Adaptrace.
  | "update-adaptrace"
  // No command can fix it: a person edits the file.
  | "fix-by-hand"
  // The message gives ways of different kinds: a person chooses one by
  // what they know (whether the meaning changed, say). No command.
  | "ask-person"
  // There is nothing to change: check what was asked.
  | "nothing-to-do";

export const REFUSAL_ACTIONS: readonly RefusalAction[] = [
  "fix-command",
  "retry",
  "ack-dependency",
  "record-change-first",
  "stamp-first",
  "migrate-document",
  "migrate-bundle",
  "update-adaptrace",
  "fix-by-hand",
  "ask-person",
  "nothing-to-do",
];

// Each code of a refusal, and the one action that deals with it: the
// action follows from the code, so a code never has two. A reason dealt
// with in two ways is two codes.
export const REFUSAL_CODES = {
  "at-before-record": "fix-command",
  "bundle-outside-root": "fix-command",
  "change-has-errors": "fix-command",
  "decision-not-final": "fix-command",
  "dependency-cycle": "fix-command",
  "deprecated-target": "fix-command",
  "draft-not-reviewed": "fix-command",
  "errors-with-change": "fix-command",
  "invalid-record-given": "fix-command",
  "meaning-unchanged": "fix-command",
  "no-changes": "fix-command",
  "no-git-in-git": "fix-command",
  "no-git-in-migrated": "fix-command",
  "no-local-file": "fix-command",
  "no-such-dependency": "fix-command",
  "no-such-review-request": "fix-command",
  "no-such-suggestion": "fix-command",
  "not-git": "fix-command",
  "not-in-backlog": "fix-command",
  "not-in-bundle": "fix-command",
  "not-linked": "fix-command",
  "nothing-to-keep": "fix-command",
  "path-taken": "fix-command",
  "phase-not-allowed": "fix-command",
  "repeated-dependency": "fix-command",
  "resource-in-bundle": "fix-command",
  "root-too-wide": "fix-command",
  usage: "fix-command",
  "changed-after-read": "retry",
  "older-than-dependency": "ack-dependency",
  "unrecorded-change": "record-change-first",
  "no-content-record": "stamp-first",
  "record-to-review": "migrate-document",
  "record-without-hash": "migrate-document",
  "bundle-not-migrated": "migrate-bundle",
  "no-config": "migrate-bundle",
  "older-format": "migrate-bundle",
  "older-hash-method": "migrate-bundle",
  "newer-format": "update-adaptrace",
  "record-from-later-version": "update-adaptrace",
  "draft-exists": "fix-by-hand",
  "draft-record-invalid": "fix-by-hand",
  "draft-has-errors": "fix-by-hand",
  "future-date": "fix-by-hand",
  "git-failed": "fix-by-hand",
  "hash-not-checked": "fix-by-hand",
  "ignored-files": "fix-by-hand",
  "invalid-config": "fix-by-hand",
  "invalid-dependency-value": "fix-by-hand",
  "invalid-health-kept": "fix-by-hand",
  "invalid-review-requested": "fix-by-hand",
  "migration-changes-meaning": "fix-by-hand",
  "no-parent-index": "fix-by-hand",
  "no-commit": "fix-by-hand",
  "phase-fix-by-hand": "fix-by-hand",
  "record-has-errors": "fix-by-hand",
  "record-to-fix": "fix-by-hand",
  "shallow-clone": "fix-by-hand",
  "shared-backlog-id": "fix-by-hand",
  "uncommitted-changes": "fix-by-hand",
  "uncommitted-documents": "fix-by-hand",
  "unreadable-file": "fix-by-hand",
  "unreadable-frontmatter": "fix-by-hand",
  "unsafe-edit": "fix-by-hand",
  "validate-errors": "fix-by-hand",
  "not-reviewed": "ask-person",
  "phase-ask-person": "ask-person",
  "replacement-to-fix": "ask-person",
  "review-without-record": "ask-person",
  "no-timezone": "ask-person",
  "body-exists": "ask-person",
  "already-follows-rules": "nothing-to-do",
  "already-kept": "nothing-to-do",
  "archived-task": "nothing-to-do",
  "dependency-exists": "nothing-to-do",
  "no-duplicate-dependency": "nothing-to-do",
  "no-backlog": "nothing-to-do",
  "no-change-since-record": "nothing-to-do",
  "no-review-request": "nothing-to-do",
  "no-such-kept": "nothing-to-do",
  "no-such-key": "nothing-to-do",
  "nothing-to-change": "nothing-to-do",
  "nothing-to-record": "nothing-to-do",
  "phase-nothing-to-do": "nothing-to-do",
} as const satisfies Record<string, RefusalAction>;

export type RefusalCode = keyof typeof REFUSAL_CODES;

export interface Refusal {
  // The document refused, or null when no one document is.
  path: string | null;
  code: RefusalCode;
  action: RefusalAction;
  message: string;
  // What to run next, when it is known; <you> and the like for what a
  // person decides.
  command: string | null;
}

// One refusal, its action from its code.
export function refusal(
  code: RefusalCode,
  path: string | null,
  message: string,
  command: string | null = null,
): Refusal {
  return { path, code, action: REFUSAL_CODES[code], message, command };
}

// The code and the action of one refusal, given with its message.
export interface Why {
  code: RefusalCode;
  path?: string | null;
  command?: string | null;
}

// A planner's no: a usage error, or a refusal with its code and action,
// or the refusals of several documents at once (the entry check). The
// type asks for the code and action, so that none is left out.
export type Failure =
  | { error: string; usage: true }
  | { error: string; why: Why }
  | { error: string; refusals: Refusal[] };

export function usageError(message: string): { error: string; usage: true } {
  return { error: message, usage: true };
}

export function isUsageError(failure: Failure): boolean {
  return "usage" in failure;
}

// Spread into a planner's error: `{ ...why("unsafe-edit", path),
// error: "..." }`.
export function why(
  code: RefusalCode,
  path: string | null = null,
  command: string | null = null,
): { why: Why } {
  return { why: { code, path, command } };
}

// The refusals of a failure, as --format json prints them.
export function refusalsOf(failure: Failure): Refusal[] {
  if ("refusals" in failure) return failure.refusals;
  if ("usage" in failure) {
    return [refusal("usage", null, failure.error)];
  }
  const w = failure.why;
  return [refusal(w.code, w.path ?? null, failure.error, w.command ?? null)];
}

// The output of a command that shows its plan, with what refused it
// (ADR-107): `refused` only when something did.
export function withRefused<T extends object>(
  output: T,
  refused: readonly Refusal[],
): T | (T & { refused: Refusal[] }) {
  return refused.length === 0 ? output : { ...output, refused: [...refused] };
}
