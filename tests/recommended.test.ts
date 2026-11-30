import { expect, test } from "bun:test";
import { loadBundle } from "../src/bundle";
import { failsStrict, recommendedIssues, validateAll } from "../src/drift";
import { missingRecommended } from "../src/propose";
import { validate } from "../src/validate";

const codes = (fm: Record<string, unknown>) =>
  missingRecommended("x.md", fm).map((i) => i.message);

test("a new Communication needs when, how and with whom", () => {
  expect(codes({ type: "Communication", title: "Call" })).toEqual([
    "no 'occurred_at': recommended for a new Communication",
    "no 'channel': recommended for a new Communication",
    "no 'participants': recommended for a new Communication",
  ]);
  expect(
    codes({
      type: "Communication",
      occurred_at: "2026-11-28T10:00:00+09:00",
      channel: "phone",
      participants: ["/stakeholders/customer.md", "sato"],
    }),
  ).toEqual([]);
});

test("one of the alternatives is enough; empty values do not count", () => {
  expect(codes({ type: "Decision", state: "accepted" })).toEqual([
    "no 'derived_from' or 'depends_on': recommended for a new Decision",
  ]);
  expect(
    codes({ type: "Decision", state: "accepted", depends_on: "/r.md" }),
  ).toEqual([]);
  expect(codes({ type: "Task", state: "x", owner: [""] })).toEqual([
    "no 'owner': recommended for a new Task",
  ]);
  expect(codes({ type: "Task", state: "", owner: [] })).toEqual([
    "no 'state': recommended for a new Task",
    "no 'owner': recommended for a new Task",
  ]);
});

test("a type written in another case still gets its keys", () => {
  expect(codes({ type: "change-request", state: "proposed" })).toEqual([
    "no 'received_at': recommended for a new Change Request",
    "no 'requested_by': recommended for a new Change Request",
    "no 'changes': recommended for a new Change Request",
  ]);
});

test("types without recommended keys, and odd types, pass", () => {
  expect(codes({ type: "Stakeholder" })).toEqual([]);
  expect(codes({ type: "constructor" })).toEqual([]);
  expect(codes({})).toEqual([]);
});

test("validate: Communication is a listed type and occurred_at is a datetime", async () => {
  const issues = validate(await loadBundle("tests/fixtures/communication"));
  expect(issues.map((i) => `${i.code} ${i.file}:${i.line}`)).toEqual([
    "invalid-datetime communications/2026-11-28-mail.md:5",
  ]);
});

test("validate --strict: live documents lacking recommended keys, not drafts or deprecated ones", async () => {
  const bundle = await loadBundle("tests/fixtures/strict");
  expect(
    recommendedIssues(bundle).map(
      (i) => `${i.severity} ${i.code} ${i.file}:${i.line} ${i.message}`,
    ),
  ).toEqual([
    "warning missing-recommended tasks/no-owner.md:2 no 'owner': recommended for a Task",
    "warning missing-recommended tasks/quoted.md:2 no 'owner': recommended for a Task",
  ]);
  expect(validateAll(bundle).map((i) => i.code)).not.toContain(
    "missing-recommended",
  );
  expect(validateAll(bundle, { strict: true }).map((i) => i.code)).toContain(
    "missing-recommended",
  );
});

test("validate --strict does not fail on warnings about the clone", () => {
  const issue = (code: string) => ({
    severity: "warning" as const,
    code,
    file: "x.md",
    message: "",
  });
  expect(failsStrict(issue("missing-recommended"))).toBe(true);
  expect(failsStrict(issue("key-spelling"))).toBe(true);
  expect(failsStrict(issue("stale-generated-skipped"))).toBe(false);
  expect(failsStrict(issue("broken-link"))).toBe(true);
  expect(failsStrict({ ...issue("broken-link"), file: "log.md" })).toBe(false);
});
