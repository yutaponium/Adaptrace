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
