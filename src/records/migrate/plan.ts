// What migrate plans, for every format: the changes, what it leaves and why,
// and what a person decides.
import type { FormIssue, Remedy } from "../../checks/conformance";
import type { Refusal } from "../../checks/refusal";

export type Read = (path: string) => string;

// A document a step left as it is, with why, and what brings it to the rules
// (ADR-084): migrate tells it in place of the entry check's remedy.
export interface Skipped {
  path: string;
  reason: string;
  remedy?: Remedy;
}

export type MigrateStep =
  // To format 2, and the records of documents named in it.
  | "dates"
  | "baseline"
  | "hash"
  | "reviewed"
  | "stamped"
  | "dependencies"
  // To format 3.
  | "state"
  | "finalized"
  | "copies";

export interface MigrateChange {
  path: string;
  before: string;
  text: string;
  steps: MigrateStep[];
}

// A key to look at, with its value now, for a refusal of the migration to
// format 3. The document is not always the one refused.
export interface KeyNow {
  path: string;
  key: string;
  value: unknown;
}

// A way to deal with a refusal: what a person changes, and the command that
// records it, null when the change is not one of the content. The person
// takes one of them.
export interface Choice {
  fix: string;
  command: string | null;
}

export interface MigrateRefusal extends Refusal {
  keys: KeyNow[];
  choices: Choice[];
}

// What a person looks at after the migration to format 3 (FR-013).
export interface Confirm {
  kind:
    | "decision-unknown"
    | "state-left"
    | "not-finalized"
    | "retired-dependency";
  path: string;
  message: string;
  // The documents it is about, for a dependency on retired ones.
  about?: string[];
}

export interface MigratePlan {
  // The format of the bundle (null: no adaptrace.yml), and the one it has
  // after this plan is written.
  from: number | null;
  to: number;
  changes: MigrateChange[];
  // adaptrace.yml to create (or whose format to raise), or null when the
  // bundle has it.
  config: { path: string; text: string; raised?: boolean } | null;
  // Documents a step left as they are, with why.
  notes: Skipped[];
  // What still does not follow the rules after these changes, with why a
  // step left it, if one did.
  remaining: (FormIssue & { note?: string })[];
  // To format 3 alone: why it is refused, all reasons at once, and then no
  // change is planned; and what a person confirms afterwards.
  refused: MigrateRefusal[];
  confirm: Confirm[];
  // The command that goes on with the migration, when this plan does not
  // bring the bundle to the last format.
  next: string | null;
}

export interface MigrateOptions {
  // The documents the person named: their word is taken where git cannot
  // tell that the content is as recorded (ADR-079).
  named?: string[];
  // The person reviewed the named documents whole: their review requests
  // go, and the content is recorded with the hash (verified, or generated
  // when the meaning changed).
  reviewed?: boolean;
  meaningChanged?: boolean;
  ack?: string[];
  given?: boolean;
  // With reviewed: its review requests stay.
  keepRequests?: boolean;
  // The content of the named documents is recorded as a change that is no
  // review (generated).
  stamp?: boolean;
  // Outside git: migrate without dates and hashes from git (ADR-085).
  noGit?: boolean;
  // The last format to migrate to: this version's, but for a test.
  latest?: number;
}

// Merges `next` into `changes`: a later step's text includes the earlier
// one's, as it read it.
export function merge(
  changes: Map<string, MigrateChange>,
  next: { path: string; before: string; text: string }[],
  step: MigrateStep,
): void {
  for (const c of next) {
    const earlier = changes.get(c.path);
    changes.set(c.path, {
      path: c.path,
      before: earlier?.before ?? c.before,
      text: c.text,
      steps: [...(earlier?.steps ?? []), step],
    });
  }
}
