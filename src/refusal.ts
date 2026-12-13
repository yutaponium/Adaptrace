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
  "nothing-to-do",
];

export interface Refusal {
  // The document refused, or null when no one document is.
  path: string | null;
  code: string;
  action: RefusalAction;
  message: string;
  // What to run next, when it is known; <you> and the like for what a
  // person decides.
  command: string | null;
}

// The code and the action of one refusal, given with its message.
export interface Why {
  code: string;
  action: RefusalAction;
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

// Spread into a planner's error: `{ ...why("fix-by-hand", "unsafe-edit",
// path), error: "..." }`.
export function why(
  action: RefusalAction,
  code: string,
  path: string | null = null,
  command: string | null = null,
): { why: Why } {
  return { why: { code, action, path, command } };
}

// The refusals of a failure, as --format json prints them.
export function refusalsOf(failure: Failure): Refusal[] {
  if ("refusals" in failure) return failure.refusals;
  if ("usage" in failure) {
    return [
      {
        path: null,
        code: "usage",
        action: "fix-command",
        message: failure.error,
        command: null,
      },
    ];
  }
  const w = failure.why;
  return [
    {
      path: w.path ?? null,
      code: w.code,
      action: w.action,
      message: failure.error,
      command: w.command ?? null,
    },
  ];
}

// The output of a command that shows its plan, with what refused it
// (ADR-107): `refused` only when something did.
export function withRefused<T extends object>(
  output: T,
  refused: readonly Refusal[],
): T | (T & { refused: Refusal[] }) {
  return refused.length === 0 ? output : { ...output, refused: [...refused] };
}
