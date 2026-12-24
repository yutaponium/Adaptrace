import { expect, test } from "bun:test";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  failsStrict,
  recommendedIssues,
  validateAll,
} from "../src/checks/drift";
import { missingRecommended } from "../src/checks/recommended";
import { validate } from "../src/checks/validate";
import { loadBundle } from "../src/core/bundle";
import { writtenNullKeys } from "../src/records/propose";

// The dates every type recommends (ADR-063), so the tests below look at
// the other keys.
const DATES = {
  created: { by: "human:sato", at: "2026-11-30T10:00:00+09:00" },
  modified: { by: "human:sato", at: "2026-11-30T10:00:00+09:00" },
};

const codes = (fm: Record<string, unknown>) =>
  missingRecommended("x.md", { ...DATES, ...fm }).map((i) => i.message);

test("every type recommends created and modified; null says they are not known", () => {
  for (const type of ["Requirement", "Task", "Meeting", "Change Request"]) {
    const messages = missingRecommended("x.md", { type }).map((i) => i.message);
    expect(messages).toContain(`no 'created': recommended for a new ${type}`);
    expect(messages).toContain(`no 'modified': recommended for a new ${type}`);
  }
  expect(
    missingRecommended(
      "x.md",
      { type: "Milestone", due: "2026-12-01", created: null, modified: null },
      false,
      new Set(["created", "modified"]),
    ),
  ).toEqual([]);
});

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
  expect(codes({ type: "Decision", decision_state: "accepted" })).toEqual([
    "no 'derived_from' or 'depends_on' or 'sources': recommended for a new Decision; 'derived_from: null' if it has none",
  ]);
  expect(
    codes({
      type: "Decision",
      decision_state: "accepted",
      depends_on: "/r.md",
    }),
  ).toEqual([]);
  expect(codes({ type: "Task", work_state: "x", owner: [""] })).toEqual([
    "no 'owner': recommended for a new Task",
  ]);
  expect(codes({ type: "Task", work_state: "", owner: [] })).toEqual([
    "no 'work_state': recommended for a new Task",
    "no 'owner': recommended for a new Task",
  ]);
});

test("a type written in another case still gets its keys", () => {
  expect(codes({ type: "change-request", decision_state: "proposed" })).toEqual(
    [
      "no 'received_at': recommended for a new Change Request",
      "no 'requested_by': recommended for a new Change Request",
      "no 'changes': recommended for a new Change Request",
    ],
  );
});

test("a type not listed still gets created and modified (ADR-063)", () => {
  expect(
    missingRecommended("x.md", { type: "Note" }).map((i) => i.message),
  ).toEqual([
    "no 'created': recommended for a new Note",
    "no 'modified': recommended for a new Note",
  ]);
  expect(missingRecommended("x.md", { type: " " })).toEqual([]);
});

test("types without recommended keys, and odd types, pass", () => {
  expect(codes({ type: "Stakeholder" })).toEqual([]);
  expect(codes({ type: "constructor" })).toEqual([]);
  expect(codes({})).toEqual([]);
});

test("validate --strict lets a meeting's day without its time pass, but not other bad times", async () => {
  // communications/2026-11-28-mail.md has occurred_at: 2026-11-28.
  const issues = validate(await loadBundle("tests/fixtures/communication"));
  const day = issues.find((i) => i.code === "invalid-datetime");
  expect(day?.message).toContain("has a date but no time");
  expect(day && failsStrict(day)).toBe(false);
  expect(
    failsStrict({
      severity: "warning",
      code: "invalid-datetime",
      file: "x.md",
      message: "'received_at' must be an ISO 8601 datetime with a UTC offset",
    }),
  ).toBe(true);
  // A day that does not exist is not "a date without a time".
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-day-"));
  try {
    await cp("tests/fixtures/strict", dir, { recursive: true });
    await writeFile(
      join(dir, "tasks", "m.md"),
      "---\ntype: Meeting\ntitle: M\noccurred_at: 2026-02-30\nparticipants: [a]\n---\n\n# M\n",
    );
    const bad = validate(await loadBundle(dir)).find(
      (i) => i.code === "invalid-datetime",
    );
    expect(bad?.message).toContain("must be an ISO 8601 datetime");
    expect(bad && failsStrict(bad)).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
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

test("validate --strict fails on warnings about documents, with its exemptions", () => {
  const issue = (code: string) => ({
    severity: "warning" as const,
    code,
    file: "x.md",
    message: "",
  });
  expect(failsStrict(issue("missing-recommended"))).toBe(true);
  expect(failsStrict(issue("key-spelling"))).toBe(true);
  const missing = (message: string) => ({
    ...issue("missing-recommended"),
    message,
  });
  expect(
    failsStrict(missing("no 'occurred_at': recommended for a Meeting")),
  ).toBe(false);
  // The messages missingRecommended writes: a change of their wording or of
  // the Meeting and Communication keys must keep the exemption (ADR-059).
  for (const type of ["Meeting", "Communication"]) {
    const issues = missingRecommended("x.md", { type }, false);
    expect(issues.filter((i) => !failsStrict(i))).toHaveLength(1);
  }
  expect(
    failsStrict(missing("no 'participants': recommended for a Meeting")),
  ).toBe(true);
  // A record without a hash is no longer checked by git, so it fails
  // (v3.0.0); a method of a later version does not: no edit clears it.
  expect(failsStrict(issue("missing-content-hash"))).toBe(true);
  expect(failsStrict(issue("unknown-hash-method"))).toBe(false);
  expect(failsStrict(issue("broken-link"))).toBe(true);
  expect(failsStrict({ ...issue("broken-link"), file: "log.md" })).toBe(false);
  expect(
    failsStrict({ ...issue("broken-link"), file: "meetings/log.md" }),
  ).toBe(false);
});

test("sources, or a recommended key written as null, is enough", () => {
  expect(
    codes({
      type: "Requirement",
      sources: [{ resource: "https://example.com/rfp" }],
    }),
  ).toEqual([]);
  for (const sources of [{}, [{}], [""], [], false, [{ resource: {} }]]) {
    expect(codes({ type: "Requirement", sources })).toHaveLength(1);
  }
  expect(codes({ type: "Requirement", sources: ["RFP v2"] })).toHaveLength(1);
  // A list that mixes a mapping and a string is not a list of mappings:
  // validate warns about it, and it does not count.
  expect(
    codes({ type: "Requirement", sources: [{ title: "RFP" }, "memo"] }),
  ).toHaveLength(1);
  expect(
    codes({ type: "Requirement", sources: { resource: "../rfp.pdf" } }),
  ).toHaveLength(1);
  expect(codes({ type: "Requirement", sources: [{ title: "RFP" }] })).toEqual(
    [],
  );
  expect(codes({ type: "Requirement", derived_from: null })).toEqual([]);
  expect(codes({ type: "Requirement", depends_on: null })).toEqual([]);
  // Any recommended key written as null says there is none (ADR-063): a
  // request for something new changes no document, a Task may have no
  // owner yet.
  expect(
    codes({
      type: "Change Request",
      received_at: null,
      requested_by: "a",
      decision_state: "proposed",
      changes: null,
    }),
  ).toEqual([]);
  expect(codes({ type: "Task", work_state: "to_do", owner: null })).toEqual([]);
  // But not sources: no basis is derived_from: null.
  expect(codes({ type: "Requirement", sources: null })).toEqual([
    "no 'derived_from' or 'depends_on' or 'sources': recommended for a new Requirement; 'derived_from: null' if it has none",
  ]);
  // In a file, only a null written as such counts, not an empty value.
  expect(
    missingRecommended(
      "x.md",
      { type: "Task", work_state: "to_do", owner: null, ...DATES },
      false,
      writtenNullKeys(["type: Task", "work_state: to_do", "owner:"]),
    ).map((i) => i.message),
  ).toEqual(["no 'owner': recommended for a Task"]);
});

test("null is told from a key left with no value", () => {
  expect(
    [
      ...writtenNullKeys([
        "type: Decision",
        "derived_from: null",
        "depends_on:",
        '"sources": ~  # none',
        "owner: NULL",
        "  nested: null",
        "satisfies: !!null",
        "blocks: !!null ''",
        "title: nullable",
        "tags: null#x",
        "owner_note: null # comment",
      ]),
    ].sort(),
  ).toEqual([
    "blocks",
    "derived_from",
    "owner",
    "owner_note",
    "satisfies",
    "sources",
  ]);
  // A line inside a quoted string is not a key: the value must be null too.
  expect(
    missingRecommended(
      "x.md",
      {
        type: "Decision",
        decision_state: "accepted",
        title: "a\nderived_from: null",
        ...DATES,
      },
      false,
      new Set(["derived_from"]),
    ).map((i) => i.code),
  ).toEqual(["missing-recommended"]);
  const blank = missingRecommended(
    "x.md",
    {
      type: "Decision",
      decision_state: "accepted",
      depends_on: null,
      ...DATES,
    },
    false,
    writtenNullKeys([
      "type: Decision",
      "decision_state: accepted",
      "depends_on:",
    ]),
  );
  expect(blank.map((i) => i.code)).toEqual(["missing-recommended"]);
});

test("validate warns about sources that are not a list of mappings", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-sources-"));
  try {
    await cp("tests/fixtures/strict", dir, { recursive: true });
    const doc = (name: string, sources: string) =>
      writeFile(
        join(dir, "tasks", `${name}.md`),
        `---\ntype: Decision\ntitle: ${name}\ndecision_state: accepted\nsources: ${sources}\n---\n\n# ${name}\n`,
      );
    await doc("string", '["RFP v2"]');
    await doc("mapping", "{ resource: ../rfp.pdf }");
    await doc("good", "[{ title: RFP v2 }]");
    const issues = validate(await loadBundle(dir));
    expect(
      issues
        .filter((i) => i.code === "invalid-sources")
        .map((i) => i.file)
        .sort(),
    ).toEqual(["tasks/mapping.md", "tasks/string.md"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a datetime key written as null gets no invalid-datetime warning", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-null-date-"));
  try {
    await cp("tests/fixtures/strict", dir, { recursive: true });
    await writeFile(
      join(dir, "tasks", "cr.md"),
      "---\ntype: Change Request\ntitle: CR\ndecision_state: proposed\nrequested_by: sato\nreceived_at: null\nchanges: ~\ncreated: null\nmodified: null\n---\n\n# CR\n",
    );
    await writeFile(
      join(dir, "tasks", "m.md"),
      "---\ntype: Meeting\ntitle: M\noccurred_at: null\nparticipants: [a]\nstale_after: null\ncreated: ~\nmodified: ~\n---\n\n# M\n",
    );
    const bundle = await loadBundle(dir);
    // generated is left out here: only the keys null stands for.
    const issues = validateAll(bundle, { strict: true }).filter(
      (i) =>
        ["tasks/cr.md", "tasks/m.md"].includes(i.file) &&
        i.code !== "missing-generated",
    );
    expect(issues).toEqual([]);
    // A key left with no value is a mistake, still warned about.
    await writeFile(
      join(dir, "tasks", "blank.md"),
      "---\ntype: Task\ntitle: B\nwork_state: to_do\nowner: a\nstale_after:\n---\n\n# B\n",
    );
    const blank = validate(await loadBundle(dir)).filter(
      (i) => i.file === "tasks/blank.md" && i.code === "invalid-datetime",
    );
    expect(blank).toHaveLength(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
