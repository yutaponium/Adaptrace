import { expect, test } from "bun:test";
import { DEFAULT_DECISION_STATES } from "../src/core/config";
import { DONE_STATES } from "../src/core/schema";
import { isDone, outcomeOf } from "../src/core/state";

test("isDone reads work_state alone, without case or surrounding spaces", () => {
  for (const work_state of ["done", "Closed", " IMPLEMENTED "]) {
    expect(isDone({ type: "Task", work_state }, DONE_STATES)).toBe(true);
  }
  for (const fm of [
    { work_state: "in_progress" },
    { work_state: null },
    { work_state: true },
    { state: "done" },
    { decision_state: "done" },
    {},
    null,
    undefined,
  ]) {
    expect(isDone(fm, DONE_STATES)).toBe(false);
  }
});

test("isDone takes the finished values of a Task apart from the others", () => {
  const done = { tasks: ["shipped"], all: ["done"] };
  expect(isDone({ type: "Task", work_state: "shipped" }, done)).toBe(true);
  expect(isDone({ type: "Task", work_state: "done" }, done)).toBe(false);
  expect(isDone({ type: "Issue", work_state: "done" }, done)).toBe(true);
  expect(isDone({ type: "Issue", work_state: "shipped" }, done)).toBe(false);
});

test("outcomeOf tells what a decision_state means, undecided for any other", () => {
  const states = new Map(Object.entries(DEFAULT_DECISION_STATES));
  const outcomes = (values: unknown[]) =>
    values.map((v) => outcomeOf(v, states));
  expect(outcomes(["accepted", " Approved ", "REJECTED", "deferred"])).toEqual([
    "approved",
    "approved",
    "rejected",
    "deferred",
  ]);
  expect(
    new Set(
      outcomes(["", "done", "proposed", undefined, null, ["accepted"], {}]),
    ),
  ).toEqual(new Set(["undecided"]));
  // The values of decision_states, one YAML reads as a boolean or a number too.
  const own = new Map([
    ["true", "approved"],
    ["2", "rejected"],
  ] as const);
  expect([true, 2, "TRUE"].map((v) => outcomeOf(v, own))).toEqual([
    "approved",
    "rejected",
    "approved",
  ]);
});
