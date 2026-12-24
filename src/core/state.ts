// What the two states of a document mean (ADR-136): how far its work is
// (work_state), and what was decided about it (decision_state). Neither tells
// of the other, nor of the phase.
import { type DecisionOutcome, decisionStateKey } from "./config";
import type { Frontmatter } from "./frontmatter";
import {
  type FinishedStates,
  isDoneState,
  type StateKey,
  stateKeysOf,
  statesFor,
} from "./schema";
import { recordTime } from "./stamps";

// The states of a document as the outputs give them: the keys its type has,
// null for one without a value.
export type States = { [key in StateKey]?: string | null };
export function statesIn(fm: Frontmatter | null | undefined): States {
  return Object.fromEntries(
    stateKeysOf(fm?.type).map((key) => [key, stateText(fm?.[key])]),
  );
}
// A state as text, or null: YAML may read one as a number.
export function stateText(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

// Whether the work of a document is finished: by work_state alone.
export function isDone(
  fm: Frontmatter | null | undefined,
  done: readonly string[] | FinishedStates,
): boolean {
  return isDoneState(fm?.work_state, statesFor(fm?.type, done));
}

// What a decision_state means, by the values readDecisionStates gives:
// undecided for any other value, and for none.
export type Outcome = DecisionOutcome | "undecided";
export function outcomeOf(
  value: unknown,
  states: ReadonlyMap<string, DecisionOutcome>,
): Outcome {
  // YAML reads some values as numbers or booleans, the keys of a setting
  // never.
  if (!["string", "number", "boolean"].includes(typeof value)) {
    return "undecided";
  }
  return states.get(decisionStateKey(String(value))) ?? "undecided";
}

// One decision about a change request, as decide writes it (ADR-136).
export interface Decided {
  state: string;
  agreed_by?: string;
  agreed_at?: string;
  basis?: string;
  by: string;
  at: string;
  // The short form of content_sha256 when it was decided (ownOf).
  content: string;
  // What the request stood for then (ADR-150): resource as written and, of a
  // local file, resource_sha256.
  resource?: string;
  resource_sha256?: string;
}

// The decisions recorded in a document, in order; null when they cannot be
// read: each needs what decide always writes.
export function decisionsOf(
  fm: Frontmatter | null | undefined,
): Decided[] | null {
  const list = fm?.decisions ?? [];
  if (!Array.isArray(list)) return null;
  const read = list.every(
    (d) =>
      d !== null &&
      typeof d === "object" &&
      stateText(d.state) !== null &&
      [d.by, d.content].every((v) => typeof v === "string" && v !== "") &&
      !Number.isNaN(recordTime(d)),
  );
  return read ? (list as Decided[]) : null;
}

// The last decision: the latest one, as a merge may leave the entries in
// another order. Of two at the same time, the one written after.
export function lastDecided(
  decisions: readonly Decided[] | null,
): Decided | undefined {
  return decisions?.reduce<Decided | undefined>(
    (last, d) =>
      last === undefined || recordTime(d) >= recordTime(last) ? d : last,
    undefined,
  );
}
