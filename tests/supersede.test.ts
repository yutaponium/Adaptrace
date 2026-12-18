import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { buildGraph } from "../src/core/graph";
import { lastUpdated } from "../src/core/history";
import { stale } from "../src/core/impact";
import { hashRecords } from "./hashed";

const FIXTURE = "tests/fixtures/supersede";

afterEach(() => {
  mock.restore();
});

async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  await cp(FIXTURE, dir, { recursive: true });
  // Every document gets a hash: the entry check (ADR-082) refuses a
  // record without one.
  await hashRecords(dir);
  return dir;
}

function capture() {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return {
    out: () => log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: () => error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
}

const read = (dir: string, path: string) => readFile(join(dir, path), "utf8");

test("supersede shows the changes and writes nothing", async () => {
  const dir = await copy();
  const before = await read(dir, "tasks/sender.md");
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(code).toBe(0);
  const out = io.out();
  expect(out).toContain(
    "decisions/sns.md supersedes decisions/mail.md  (not written; --write applies them)",
  );
  expect(out).toContain("  takes over satisfies /requirements/notify.md");
  expect(out).toContain(
    "  depends_on: ../decisions/mail.md -> /decisions/sns.md",
  );
  expect(out).toContain("  status: deprecated");
  expect(out).toContain("record the review with adaptrace review");
  expect(out).toMatch(
    /To review: [^\n]*\n {2}acceptance\/mail.md\n {2}tasks\/account.md\n {2}tasks\/sender.md\n/,
  );
  expect(out).toContain("Change requests that name decisions/mail.md");
  expect(out).toContain("  change-requests/cr-1.md");
  expect(await read(dir, "tasks/sender.md")).toBe(before);
});

test("supersede --write moves the links, takes over the old keys and deprecates the old one", async () => {
  const dir = await copy();
  const untouched = await Promise.all(
    ["tasks/old.md", "change-requests/cr-1.md", "decisions/sms.md"].map((p) =>
      read(dir, p),
    ),
  );
  capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "/decisions/mail.md",
    "decisions/sns",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(code).toBe(0);
  // The new one: supersedes, what the old one satisfied and depended on
  // (relative paths written as bundle paths), and no link to the old one
  // other than supersedes.
  const sns = await read(dir, "decisions/sns.md");
  // generated becomes the --by of the run, now (ADR-100).
  expect(sns).toMatch(
    /\ngenerated: \{ by: adaptrace\/test, at: 20\d\d-[^ ]+ \}\n(?:[^\n]*\n)*content_sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \}\n/,
  );
  expect(sns).not.toContain("2026-11-20T10:00:00+09:00");
  // modified is set too, with the by of the run (ADR-063).
  expect(sns).toMatch(
    /\nmodified: \{ by: adaptrace\/[^,]+, at: 20\d\d-[^}]+ \}\n/,
  );
  expect(
    sns
      .replace(/\ngenerated: [^\n]+/, "\ngenerated: X")
      .replace(/\nmodified: [^\n]+/, "\nmodified: X")
      .replace(/\ncontent_sha256: [^\n]+/, "\ncontent_sha256: X"),
  ).toBe(`---
type: Decision
title: Send all notices with Amazon SNS
state: accepted
depends_on: /requirements/notify.md
satisfies: /requirements/notify.md
supersedes: /decisions/mail.md
modified: X
# why it came about
generated: X
content_sha256: X
---

# Send all notices with Amazon SNS
`);
  // Lists keep their other entries and comments; scalars stay scalars.
  expect(await read(dir, "tasks/sender.md")).toContain(
    "# the decisions it follows\ndepends_on:\n  - /decisions/sns.md\n  - /decisions/sms.md\n",
  );
  expect(await read(dir, "tasks/account.md")).toContain(
    "depends_on: /decisions/sns.md\n",
  );
  expect(await read(dir, "acceptance/mail.md")).toContain(
    "derived_from: /decisions/sns.md\n",
  );
  const old = await read(dir, "decisions/mail.md");
  expect(old).toContain("status: deprecated\n");
  // Every document written gets modified; generated stays but in the new
  // one (ADR-063).
  for (const p of ["decisions/mail.md", "tasks/account.md"]) {
    expect(await read(dir, p)).toMatch(/\nmodified: \{ by: adaptrace\//);
  }
  expect(old).toContain("satisfies: /requirements/notify.md\n");
  // Deprecated documents, change requests and other documents stay.
  expect(
    await Promise.all(
      ["tasks/old.md", "change-requests/cr-1.md", "decisions/sms.md"].map((p) =>
        read(dir, p),
      ),
    ),
  ).toEqual(untouched);

  // The moved documents are older than the new one: stale lists them.
  mock.restore();
  const io = capture();
  await run(["stale", dir]);
  for (const p of [
    "acceptance/mail.md",
    "tasks/account.md",
    "tasks/sender.md",
  ]) {
    expect(io.out()).toContain(`${p}  updated`);
  }
  // And nothing is left pointing at the old one.
  mock.restore();
  const health = capture();
  await run(["health", dir]);
  expect(health.out()).not.toContain("deprecated-target");
});

test("supersede with one new document for two old ones writes it once", async () => {
  const dir = await copy();
  capture();
  for (const old of ["decisions/mail.md", "decisions/sms.md"]) {
    expect(
      await run([
        "supersede",
        "--by",
        "adaptrace/test",
        old,
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
  }
  // One review request: the second run asks for the same review.
  expect(await read(dir, "tasks/sender.md")).toMatch(
    /depends_on:\n {2}- \/decisions\/sns.md\nmodified: [^\n]+\nreview_requested:\n {2}- \{ by: adaptrace\/supersede, at: [^}]+, because: \/decisions\/sns.md \}\ngenerated:/,
  );
  expect(await read(dir, "decisions/sns.md")).toContain(
    "supersedes:\n  - /decisions/mail.md\n  - /decisions/sms.md\n",
  );
  // The second run reuses the request from the first.
  expect(await read(dir, "tasks/sender.md")).toMatch(
    /review_requested:\n {2}- [^\n]+\ngenerated:/,
  );
  // Run again: nothing left to do.
  mock.restore();
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/sms.md",
      "decisions/sns.md",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  expect(io.out()).toContain("Nothing to change.");
});

test("supersede takes over blocks and lists what now waits for the new one", async () => {
  const dir = await copy();
  // A task that blocks the old decision is moved and listed for review.
  await writeFile(
    join(dir, "tasks/survey.md"),
    "---\ntype: Task\ntitle: Survey\nblocks: /decisions/gate.md\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Survey\n",
  );
  await hashRecords(dir);
  const first = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/gate.md",
      "decisions/sms.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await read(dir, "decisions/sms.md")).toContain(
    "blocks: /tasks/setup.md\nsupersedes: /decisions/gate.md\n",
  );
  expect(first.out()).toMatch(/To review: [^\n]*\n {2}tasks\/survey.md\n/);
  expect(first.out()).toMatch(/Waiting for [^\n]*\n {2}tasks\/setup.md$/);
  expect(await read(dir, "tasks/survey.md")).toContain(
    "blocks: /decisions/sms.md\n",
  );
  mock.restore();
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/gate.md",
    "decisions/sms.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  const json = JSON.parse(io.out());
  expect(json.changes).toEqual([]);
  expect(json.review).toEqual([]);
  // Still listed on a second run.
  expect(json.waiting).toEqual(["tasks/setup.md"]);
});

test("supersede --format json lists the changes", async () => {
  const dir = await copy();
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(code).toBe(0);
  const json = JSON.parse(io.out());
  expect(json.old).toBe("decisions/mail.md");
  expect(json.new).toBe("decisions/sns.md");
  expect(json.changes.map((c: { path: string }) => c.path)).toEqual([
    "decisions/sns.md",
    "acceptance/mail.md",
    "tasks/account.md",
    "tasks/sender.md",
    "decisions/mail.md",
  ]);
  const sns = json.changes[0];
  expect(sns.addedSupersedes).toBe(true);
  expect(sns.dropped).toEqual([
    { key: "derived_from", from: "/decisions/mail.md" },
  ]);
  expect(json.changes[2].relinked).toEqual([
    {
      key: "depends_on",
      from: "../decisions/mail.md",
      to: "/decisions/sns.md",
    },
  ]);
  expect(json.changes.at(-1).deprecated).toBe(true);
  expect(json.requests).toEqual(["change-requests/cr-1.md"]);
  expect(json.errors).toBe(false);
  expect(json.writeError).toBeNull();
});

test("supersede --write refuses changes that would add errors", async () => {
  const dir = await copy();
  // Taking over depends_on /requirements/notify.md would close a cycle.
  await writeFile(
    join(dir, "requirements/notify.md"),
    `---
type: Requirement
title: Notify users
depends_on: /decisions/sns.md
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
---

# Notify users
`,
  );
  // Not derived from the old one: the cycle comes only with the change.
  const sns = join(dir, "decisions/sns.md");
  await writeFile(
    sns,
    (await readFile(sns, "utf8")).replace(
      "derived_from: /decisions/mail.md\n",
      "",
    ),
  );
  await hashRecords(dir, (p) => p === "decisions/sns.md", true);
  await hashRecords(dir);
  const before = await read(dir, "decisions/sns.md");
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(code).toBe(1);
  expect(io.out()).toContain("Not written: the changes would have errors");
  expect(io.out()).toContain("[dependency-cycle]");
  expect(await read(dir, "decisions/sns.md")).toBe(before);
});

test("supersede rejects the same document, a missing one and a deprecated new one", async () => {
  // A refusal by the bundle exits with 1, a usage error with 2 (ADR-095).
  const cases: [string[], string, number][] = [
    [["decisions/mail.md", "decisions/mail.md"], "are the same", 2],
    [
      ["decisions/mail.md", "decisions/none.md"],
      "'decisions/none.md' is not a document",
      2,
    ],
    [["decisions/sns.md", "tasks/old.md"], "tasks/old.md is deprecated", 1],
    [["decisions/mail.md"], "needs the old and the new document", 2],
    [
      ["decisions/mail.md", "decisions/sns.md", "x"],
      "unexpected argument 'x'",
      2,
    ],
  ];
  for (const [args, message, exit] of cases) {
    const io = capture();
    const code = await run([
      "supersede",
      "--by",
      "adaptrace/test",
      ...args,
      "--bundle",
      FIXTURE,
    ]);
    expect(code).toBe(exit);
    expect(io.err()).toContain(message);
    mock.restore();
  }
});

test("supersede by an older document still marks the moved ones for review", async () => {
  const dir = await copy();
  capture();
  // sms.md was last updated before the tasks that depend on mail.md.
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sms.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const io = capture();
  await run(["stale", dir]);
  for (const p of [
    "acceptance/mail.md",
    "tasks/account.md",
    "tasks/sender.md",
  ]) {
    expect(io.out()).toContain(`${p}  updated`);
  }
});

test("supersede leaves a broken link of the old document behind", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/mail.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "satisfies: /requirements/notify.md",
      "satisfies:\n  - /requirements/notify.md\n  - /requirements/gone.md",
    ),
  );
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(code).toBe(0);
  expect(io.out()).toContain(
    "does not take over satisfies /requirements/gone.md (not a document in the bundle)",
  );
  const sns = await read(dir, "decisions/sns.md");
  expect(sns).toContain("satisfies: /requirements/notify.md\n");
  expect(sns).not.toContain("gone");
});

test("supersede refuses a new document whose supersedes is not paths", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "state: accepted",
      "state: accepted\nsupersedes:\n  - /decisions/gate.md\n  - { note: x }",
    ),
  );
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(code).toBe(1);
  expect(io.err()).toContain("supersedes in decisions/sns.md is not a path");
});

test("supersede with nothing left to change still lists the change requests", async () => {
  const dir = await copy();
  capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ]);
  mock.restore();
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(io.out()).toContain("Nothing to change.");
  expect(io.out()).toContain("  change-requests/cr-1.md");
});

test("supersede dates the new document even when only others change", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace("2026-11-20T10:00:00+09:00", "2026-11-04T10:00:00+09:00")
      .replace(
        "# why it came about\nderived_from: /decisions/mail.md\n",
        "supersedes: /decisions/mail.md\nsatisfies: /requirements/notify.md\ndepends_on: /requirements/notify.md\n",
      ),
  );
  // The fixture as recorded: its hash follows the edit.
  await hashRecords(dir, (p) => p === "decisions/sns.md", true);
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await read(dir, "decisions/sns.md")).not.toContain("2026-11-04");
  mock.restore();
  const io = capture();
  await run(["stale", dir]);
  expect(io.out()).toContain("tasks/account.md  updated");
});

test("supersede refuses a list it cannot edit safely", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/sender.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on:\n  - /decisions/mail.md\n  - /decisions/sms.md\n",
      "depends_on:\n  - /decisions/sms.md\n# the old one\n  - /decisions/mail.md\n",
    ),
  );
  const before = await read(dir, "tasks/sender.md");
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(code).toBe(1);
  expect(io.err()).toContain(
    "cannot change the frontmatter of tasks/sender.md safely",
  );
  expect(await read(dir, "tasks/sender.md")).toBe(before);
  expect(await read(dir, "decisions/mail.md")).not.toContain("deprecated");
});

test("supersede keeps the other items of generated, and skips deprecated targets", async () => {
  const dir = await copy();
  const sns = join(dir, "decisions/sns.md");
  await writeFile(
    sns,
    (await readFile(sns, "utf8")).replace(
      "at: 2026-11-20T10:00:00+09:00 }",
      "at: 2026-11-20T10:00:00+09:00, model: x }",
    ),
  );
  const mail = join(dir, "decisions/mail.md");
  await writeFile(
    mail,
    (await readFile(mail, "utf8")).replace(
      "  - ../requirements/notify.md\n",
      "  - ../requirements/notify.md\n  - /tasks/old.md\n",
    ),
  );
  // The deprecated task no longer depends on it: no cycle through it.
  const old = join(dir, "tasks/old.md");
  await writeFile(
    old,
    (await readFile(old, "utf8")).replace(
      "depends_on: /decisions/mail.md\n",
      "",
    ),
  );
  // The fixture as recorded: the hashes follow the edits.
  await hashRecords(
    dir,
    (p) => p.startsWith("decisions/") || p === "tasks/old.md",
    true,
  );
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(io.out()).toContain(
    "does not take over depends_on /tasks/old.md (it is deprecated)",
  );
  const text = await read(dir, "decisions/sns.md");
  expect(text).toMatch(
    /generated: \{ by: adaptrace\/test, at: [^,]+, model: x \}/,
  );
  expect(text).toContain("depends_on: /requirements/notify.md\n");
});

test("supersede refuses a pointing document whose key it cannot read", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on: [../decisions/mail.md, 3]",
    ),
  );
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(code).toBe(1);
  expect(io.err()).toContain(
    "cannot change the frontmatter of tasks/account.md safely",
  );
});

test("supersede refuses a key written another way, and ignores unrelated bad keys", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      '"depends_on": ../decisions/mail.md',
    ),
  );
  await writeFile(
    join(dir, "tasks/bad.md"),
    "---\ntype: Task\ntitle: Bad\nblocks: 3\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Bad\n",
  );
  await writeFile(
    join(dir, "tasks/broken.md"),
    "---\ntype: [\n---\n\n# Broken\n",
  );
  let io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain(
    "cannot change the frontmatter of tasks/account.md safely",
  );
  expect(io.err()).not.toContain("tasks/bad.md");
  mock.restore();
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace('"depends_on"', "depends_on"),
  );
  io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(io.out()).toContain("Not checked: the frontmatter cannot be read");
  expect(io.out()).toContain("  tasks/broken.md");
});

test("supersede finds the old one in a value it cannot read by its path, not by its name", async () => {
  const dir = await copy();
  await writeFile(
    join(dir, "decisions/rel.md"),
    "---\ntype: Decision\ntitle: Rel\ndepends_on: [mail.md, 3]\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Rel\n",
  );
  await writeFile(
    join(dir, "decisions/mail-old.md"),
    "---\ntype: Decision\ntitle: Mail old\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Mail old\n",
  );
  await writeFile(
    join(dir, "change-requests/cr-2.md"),
    "---\ntype: Change Request\ntitle: Other\nchanges: [/decisions/mail-old.md, 1]\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Other\n",
  );
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain(
    "cannot change the frontmatter of decisions/rel.md safely",
  );
  expect(io.err()).not.toContain("cr-2");
});

test("supersede takes over the old keys when supersedes and deprecated were written by hand", async () => {
  const dir = await copy();
  for (const [p, from, to] of [
    [
      "decisions/mail.md",
      "state: accepted",
      "state: accepted\nstatus: deprecated",
    ],
    [
      "decisions/sns.md",
      "state: accepted",
      "state: accepted\nsupersedes: /decisions/mail.md",
    ],
  ] as const) {
    const path = join(dir, p);
    await writeFile(path, (await readFile(path, "utf8")).replace(from, to));
  }
  // Recorded since (a hand edit without a record is refused, v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"), true);
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(io.out()).toContain("takes over satisfies /requirements/notify.md");
});

test("supersede shows a deadlock it would make, as a warning", async () => {
  const dir = await copy();
  // setup waits for gate; make sms wait for setup, then take over gate's blocks.
  const path = join(dir, "tasks/setup.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "state: to_do",
      "state: to_do\nblocks: /decisions/sms.md",
    ),
  );
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/gate.md",
    "decisions/sms.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(code).toBe(0);
  const json = JSON.parse(io.out());
  expect(json.errors).toBe(false);
  expect(json.newIssues.map((i: { code: string }) => i.code)).toContain(
    "dependency-deadlock",
  );
});

test("supersede run again after a failed write lists what already blocks the new one", async () => {
  const dir = await copy();
  await writeFile(
    join(dir, "tasks/survey.md"),
    "---\ntype: Task\ntitle: Survey\nblocks: /decisions/mail.md\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# Survey\n",
  );
  // As if the first run wrote the new document and survey.md, then failed.
  for (const [p, from, to] of [
    [
      "decisions/sns.md",
      "state: accepted",
      "state: accepted\nsupersedes: /decisions/mail.md",
    ],
    [
      "tasks/survey.md",
      "blocks: /decisions/mail.md",
      "blocks: /decisions/sns.md",
    ],
  ] as const) {
    const path = join(dir, p);
    await writeFile(path, (await readFile(path, "utf8")).replace(from, to));
  }
  await hashRecords(dir, (p) => p.startsWith("decisions/"), true);
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  const json = JSON.parse(io.out());
  expect(json.blocking).toEqual(["tasks/survey.md"]);
  expect(json.review).toContain("tasks/sender.md");
  expect(json.review).not.toContain("tasks/survey.md");
});

test("supersede refuses an edit that would change another key", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "# why it came about\nderived_from: /decisions/mail.md\n",
      "tags:\n  - notice\nderived_from:\n  - /decisions/mail.md\n# comment\n  - ../decisions/mail.md\n",
    ),
  );
  const io = capture();
  const code = await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
  ]);
  expect(code).toBe(1);
  expect(io.err()).toContain(
    "cannot change the frontmatter of decisions/sns.md safely",
  );
});

test("supersede --at writes that time in the new document, the same in the preview", async () => {
  const dir = await copy();
  const at = "2026-11-29T10:00:00+09:00";
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    at,
    "--format",
    "json",
  ]);
  expect(JSON.parse(io.out()).changes[0].diff).toContain(`at: ${at}`);
  mock.restore();
  capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    at,
    "--write",
  ]);
  expect(await read(dir, "decisions/sns.md")).toContain(
    `generated: { by: adaptrace/test, at: ${at} }`,
  );
  mock.restore();
  const bad = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-30",
    ]),
  ).toBe(2);
  expect(bad.err()).toContain("--at must be a date and time");
  mock.restore();
  const impossible = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-13-45T10:00:00+09:00",
    ]),
  ).toBe(2);
  expect(impossible.err()).toContain("--at must be a date and time");
  mock.restore();
  const other = capture();
  expect(await run(["list", "--bundle", dir, "--at", at])).toBe(2);
  expect(other.err()).toContain(
    "--at is only for migrate, health, new, supersede, stamp, set, link and review",
  );
});

test("supersede refuses an --at before the new document's date, or not a real day", async () => {
  for (const [at, message, exit] of [
    [
      "2026-11-19T10:00:00+09:00",
      "is before decisions/sns.md's generated.at",
      1,
    ],
    ["2026-02-30T10:00:00+09:00", "--at must be a date and time", 2],
    ["2099-11-30T10:00:00+09:00", "is in the future", 2],
  ] as const) {
    const dir = await copy();
    const io = capture();
    expect(
      await run([
        "supersede",
        "--by",
        "adaptrace/test",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--at",
        at,
      ]),
    ).toBe(exit);
    expect(io.err()).toContain(message);
    mock.restore();
  }
});

test("supersede keeps a comment above generated with generated", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "generated:",
      "# who wrote it\ngenerated:",
    ),
  );
  capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(await read(dir, "decisions/sns.md")).toMatch(
    /supersedes: \/decisions\/mail.md\nmodified: [^\n]+\n(# [^\n]*\n)*# who wrote it\ngenerated:/,
  );
});

test("supersede requests a review of each moved document, at the time written", async () => {
  const dir = await copy();
  // account.md has a record after the time given: a request dated before
  // it would not be the newest entry, so the time is refused, as stamp
  // refuses one. A later time is the time written (ADR-067).
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "2026-11-05T11:00:00+09:00",
      "2026-11-25T11:00:00+09:00",
    ),
  );
  const refused = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00+09:00",
      "--write",
    ]),
  ).toBe(1);
  expect(refused.err()).toContain(
    "tasks/account.md has a record or request at 2026-11-25T02:00:00Z, later than the time to write (2026-11-21T10:00:00+09:00); give a later --at",
  );
  mock.restore();
  const io = capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    "2026-11-26T10:00:00+09:00",
    "--format",
    "json",
    "--write",
  ]);
  const out = JSON.parse(io.out());
  expect(out.newer).toBeUndefined();
  const requested = Object.fromEntries(
    out.changes.map((c: { path: string; requested: string | null }) => [
      c.path,
      c.requested,
    ]),
  );
  // At the time written in the new document (--at), not adjusted.
  expect(requested).toEqual({
    "decisions/sns.md": null,
    "acceptance/mail.md": "2026-11-26T10:00:00+09:00",
    "tasks/account.md": "2026-11-26T10:00:00+09:00",
    "tasks/sender.md": "2026-11-26T10:00:00+09:00",
    "decisions/mail.md": null,
  });
  expect(await read(dir, "tasks/account.md")).toContain(
    "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-26T10:00:00+09:00, because: /decisions/sns.md }",
  );
  // The new and the old documents get none.
  for (const p of ["decisions/sns.md", "decisions/mail.md"]) {
    expect(await read(dir, p)).not.toContain("review_requested");
  }
  // stale lists account.md for the request.
  mock.restore();
  const stale = capture();
  await run(["stale", dir, "--format", "json"]);
  const account = JSON.parse(stale.out()).stale.find(
    (d: { path: string }) => d.path === "tasks/account.md",
  );
  expect(account.reasons).toContainEqual({
    kind: "review-requested",
    by: "adaptrace/supersede",
    at: requested["tasks/account.md"],
    because: "/decisions/sns.md",
  });
});

test("supersede refuses 24:00, and keeps an indented # line with its key", async () => {
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      FIXTURE,
      "--at",
      "2026-11-30T24:00:00+09:00",
    ]),
  ).toBe(2);
  expect(io.err()).toContain("--at must be a date and time");
  mock.restore();
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "generated:",
      "note: |\n  first\n  # second line\ngenerated:",
    ),
  );
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await read(dir, "decisions/sns.md")).toContain(
    "note: |\n  first\n  # second line\ndepends_on:",
  );
});

test("supersede refuses a date-only generated.at at the entry check", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "at: 2026-11-20T10:00:00+09:00",
      "at: 2026-11-20",
    ),
  );
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(1);
  expect(io.err()).toContain(
    "decisions/sns.md: its generated has no by, or no at with a time and a UTC offset",
  );
});

test("supersede asks to fix a new document dated far ahead, with or without --at", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "2026-11-20T10:00:00+09:00",
      "2099-11-30T10:00:00+09:00",
    ),
  );
  for (const extra of [[], ["--at", "2026-11-29T10:00:00+09:00"]]) {
    const io = capture();
    expect(
      await run([
        "supersede",
        "--by",
        "adaptrace/test",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        ...extra,
      ]),
    ).toBe(1);
    expect(io.err()).toContain(
      "generated.at (2099-11-30T10:00:00+09:00) is in the future; fix it first",
    );
    mock.restore();
  }
});

test("supersede at the same instant as the new document's generated keeps it, with the hash of the new content", async () => {
  // Since v3.0.0 the hash tells the change (git's HEAD is not read): the
  // generated kept at that instant records the content it writes.
  const dir = await copy();
  capture();
  // The same instant as sns.md's generated.at (10:00+09:00), written in UTC.
  expect(
    await run([
      "supersede",
      "--by",
      "human:sato",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-20T01:00:00Z",
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const text = await read(dir, "decisions/sns.md");
  expect(text).toContain("supersedes: /decisions/mail.md");
  expect(text).toMatch(
    /\ngenerated: \{ by: human:sato, at: 2026-11-20T10:00:00\+09:00 \}\n/,
  );
  const issues = validateAll(await loadBundle(dir));
  expect(
    issues.filter(
      (i) => i.file === "decisions/sns.md" && i.code === "stale-generated",
    ),
  ).toEqual([]);
});

test("supersede at the same instant refuses a new document whose body changed by hand", async () => {
  // The keys supersede writes would join the change made by hand, and the
  // advice of stale-generated would undo them: the change is settled first.
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nChanged by hand.\n`);
  const before = await readFile(path, "utf8");
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-20T01:00:00Z",
      "--write",
    ]),
  ).toBe(1);
  expect(io.err()).toContain("decisions/sns.md: the content (body) changed");
  expect(io.err()).toContain(
    "then run again (moving its generated would hide it)",
  );
  mock.restore();
  expect(await readFile(path, "utf8")).toBe(before);
});

test("supersede leaves the new document out when nothing in it changes", async () => {
  const dir = await copy();
  const path = join(dir, "decisions/sns.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "# why it came about\nderived_from: /decisions/mail.md\n",
      "supersedes: /decisions/mail.md\nsatisfies: /requirements/notify.md\ndepends_on: /requirements/notify.md\n",
    ),
  );
  const io = capture();
  await run([
    "supersede",
    "--by",
    "human:sato",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    "2026-11-20T10:00:00+09:00",
    "--format",
    "json",
  ]);
  const paths = JSON.parse(io.out()).changes.map(
    (c: { path: string }) => c.path,
  );
  expect(paths).not.toContain("decisions/sns.md");
  expect(paths).toContain("decisions/mail.md");
  mock.restore();
  for (const at of ["2026-11-29T10:00:60Z", "2026-11-29T10:00:00+25:00"]) {
    const bad = capture();
    expect(
      await run([
        "supersede",
        "--by",
        "adaptrace/test",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--at",
        at,
      ]),
    ).toBe(2);
    expect(bad.err()).toContain("--at must be a date and time");
    mock.restore();
  }
});

test("supersede refuses to move generated over a content change made without a record (ADR-069)", async () => {
  const dir = await copy();
  const sns = await read(dir, "decisions/sns.md");
  // The body changed by hand, without a new generated: the hash tells it.
  await writeFile(join(dir, "decisions/sns.md"), `${sns}\nA new paragraph.\n`);
  const before = await read(dir, "tasks/sender.md");
  const io = capture();
  const args = [
    "supersede",
    "--by",
    "adaptrace/test",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--write",
  ];
  expect(await run(args)).toBe(1);
  expect(io.err()).toContain(
    "decisions/sns.md: the content (body) changed after Adaptrace last wrote or recorded it",
  );
  expect(io.err()).toContain("then run again");
  // Nothing written.
  expect(await read(dir, "tasks/sender.md")).toBe(before);
  // Recorded with stamp, supersede goes on.
  expect(
    await run([
      "stamp",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await run(args)).toBe(0);
});

test("two supersedes onto one document, run in the same second, leave no stale-generated", async () => {
  const dir = await copy();
  const git = (...args: string[]) =>
    Bun.spawnSync(
      [
        "git",
        "-C",
        dir,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
  git("init", "-q", "--template=");
  git("add", "-A");
  git("commit", "-q", "-m", "c");
  capture();
  // sender.md depends on both mail.md and sms.md; sns.md replaces both.
  // Each committed on its own, as a person would.
  for (const old of ["decisions/mail.md", "decisions/sms.md"]) {
    expect(
      await run([
        "supersede",
        "--by",
        "adaptrace/test",
        old,
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    git("add", "-A");
    git("commit", "-q", "-m", "c");
  }
  mock.restore();
  const io = capture();
  await run(["validate", dir, "--format", "json"]);
  const codes = JSON.parse(io.out()).map(
    (i: { code: string; file: string }) => `${i.code} ${i.file}`,
  );
  expect(codes.filter((c: string) => c.startsWith("stale-generated"))).toEqual(
    [],
  );
});

test("supersede does not stop on an unrelated deletion when the new document's generated stays", async () => {
  const dir = await copy();
  const git = (...args: string[]) =>
    Bun.spawnSync(
      [
        "git",
        "-C",
        dir,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
  const sns = await read(dir, "decisions/sns.md");
  await rm(join(dir, "decisions/sns.md"));
  git("init", "-q", "--template=");
  git("add", "-A");
  git("commit", "-q", "-m", "c");
  // A new decision not committed yet, dated as --at (as a skill writes
  // it), while another document is deleted without a commit.
  await writeFile(join(dir, "decisions/sns.md"), sns);
  await rm(join(dir, "tasks/old.md"));
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-20T10:00:00+09:00",
      "--format",
      "json",
    ]),
  ).toBe(0);
  expect(JSON.parse(io.out()).changes[0].stamped).toBeNull();
});

test("supersede writes no time before modified, as stamp chooses it (ADR-081)", async () => {
  const dir = await copy();
  // A modified later than the records of a document it rewrites.
  const account = join(dir, "tasks/account.md");
  await writeFile(
    account,
    (await readFile(account, "utf8")).replace(
      "\ngenerated:",
      "\nmodified: { by: human:sato, at: 2026-11-25T11:00:00+09:00 }\ngenerated:",
    ),
  );
  const refused = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00+09:00",
      "--write",
    ]),
  ).toBe(1);
  expect(refused.err()).toContain(
    "tasks/account.md has a record or request at 2026-11-25T02:00:00Z, later than the time to write (2026-11-21T10:00:00+09:00); give a later --at",
  );
  // One far in the future is fixed by hand first.
  await writeFile(
    account,
    (await readFile(account, "utf8")).replace(
      "2026-11-25T11:00:00+09:00",
      "2099-01-01T00:00:00Z",
    ),
  );
  mock.restore();
  const future = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(1);
  expect(future.err()).toContain(
    "tasks/account.md has a record or request in the future (2099-01-01T00:00:00Z); fix that date by hand first",
  );
});

test("supersede without --at writes the new document's time not before its modified (ADR-081)", async () => {
  const dir = await copy();
  // modified a minute ahead of the clock, within the allowance.
  const soon = new Date(Date.now() + 60_000)
    .toISOString()
    .replace(/\.\d+Z$/, "Z");
  const sns = join(dir, "decisions/sns.md");
  await writeFile(
    sns,
    (await readFile(sns, "utf8")).replace(
      "\ngenerated:",
      `\nmodified: { by: human:sato, at: ${soon} }\ngenerated:`,
    ),
  );
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  const text = await readFile(sns, "utf8");
  const at = /\ngenerated: \{ by: [^,]+, at: ([^,} ]+)/.exec(text)?.[1] ?? "";
  expect(new Date(at).getTime()).toBeGreaterThanOrEqual(
    new Date(soon).getTime(),
  );
});

test("a kept review request is no reason to refuse an --at before modified (ADR-081)", async () => {
  const dir = await copy();
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00Z",
      "--write",
    ]),
  ).toBe(0);
  // Something else moves modified later; the request stays the newest.
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    (await readFile(sender, "utf8")).replace(
      /^modified: .*$/m,
      "modified: { by: human:sato, at: 2026-11-23T10:00:00Z }",
    ),
  );
  // The second old document: the request is kept, nothing is written at --at.
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/sms.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-22T10:00:00Z",
      "--write",
    ]),
  ).toBe(0);
  const text = await readFile(sender, "utf8");
  expect(text).toContain(
    "modified: { by: human:sato, at: 2026-11-23T10:00:00Z }",
  );
  expect(text.match(/because: \/decisions\/sns.md/g)?.length).toBe(1);
});

test("supersede moving only the new document's generated.at writes it not before modified (ADR-081)", async () => {
  const dir = await copy();
  // The new document has taken over everything already: only its
  // generated.at moves, and its hash stays.
  const sns = join(dir, "decisions/sns.md");
  await writeFile(
    sns,
    "---\ntype: Decision\ntitle: Send all notices with Amazon SNS\nstate: accepted\nsupersedes: /decisions/mail.md\nsatisfies: /requirements/notify.md\ndepends_on:\n  - /requirements/notify.md\nderived_from: /requirements/notify.md\nmodified: { by: human:sato, at: 2026-11-25T10:00:00Z }\ngenerated: { by: human:sato, at: 2026-11-20T10:00:00Z }\n---\n\n# Send all notices with Amazon SNS\n",
  );
  await hashRecords(dir, (p) => p === "decisions/sns.md", true);
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00Z",
      "--write",
    ]),
  ).toBe(1);
  expect(io.err()).toContain(
    "decisions/sns.md has a record or request at 2026-11-25T10:00:00Z, later than the time to write (2026-11-21T10:00:00Z); give a later --at",
  );
});

test("supersede without --at passes a modified with a fraction of a second (ADR-081)", async () => {
  const dir = await copy();
  const ahead = new Date(Date.now() + 60_000);
  ahead.setUTCMilliseconds(500);
  const soon = ahead.toISOString();
  const account = join(dir, "tasks/account.md");
  await writeFile(
    account,
    (await readFile(account, "utf8")).replace(
      "\ngenerated:",
      `\nmodified: { by: human:sato, at: ${soon} }\ngenerated:`,
    ),
  );
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  const text = await readFile(join(dir, "decisions/sns.md"), "utf8");
  const at = /\ngenerated: \{ by: [^,]+, at: ([^,} ]+)/.exec(text)?.[1] ?? "";
  expect(new Date(at).getTime()).toBeGreaterThanOrEqual(ahead.getTime());
});

test("supersede writes no content_sha256 into a dependent whose content keys are not JSON-shaped (ADR-091)", async () => {
  const dir = await copy();
  const p = join(dir, "tasks/sender.md");
  const text = await readFile(p, "utf8");
  await writeFile(p, text.replace(/^title: (.*)$/m, "title: !!str $1"));
  const before = await read(dir, "tasks/sender.md");
  const io = capture();
  const code = await run([
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(code).not.toBe(0);
  expect(io.err()).toContain("not in the simple forms");
  expect(await read(dir, "tasks/sender.md")).toBe(before);
});

test("supersede needs --by, as stamp, link and review do", async () => {
  const io = capture();
  const code = await run([
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    FIXTURE,
  ]);
  expect(code).toBe(2);
  expect(io.err()).toContain("supersede needs --by");
});

test("supersede writes --by in the new document's generated, but not at the same instant (ADR-100)", async () => {
  // Who decided the replacement made the change: the by of who wrote the
  // document before is not kept with the new time.
  const later = await copy();
  capture();
  const args = (dir: string, at: string) => [
    "supersede",
    "--by",
    "human:tanaka",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    at,
    "--write",
  ];
  expect(await run(args(later, "2026-11-21T10:00:00+09:00"))).toBe(0);
  expect(await read(later, "decisions/sns.md")).toMatch(
    /\ngenerated: \{ by: human:tanaka, at: 2026-11-21T10:00:00\+09:00 \}\n/,
  );
  // At the same instant generated does not move: the documents made with
  // it at that time are not made older.
  const same = await copy();
  expect(await run(args(same, "2026-11-20T01:00:00Z"))).toBe(0);
  mock.restore();
  expect(await read(same, "decisions/sns.md")).toMatch(
    /\ngenerated: \{ by: human:sato, at: 2026-11-20T10:00:00\+09:00 \}\n/,
  );
});

test("supersede records a moved draft with generated, as link does, and no request (ADR-096)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  await cp(FIXTURE, dir, { recursive: true });
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    (await readFile(sender, "utf8")).replace(
      "state: in_progress\n",
      "state: in_progress\nstatus: draft\n",
    ),
  );
  await hashRecords(dir);
  capture();
  expect(
    await run([
      "supersede",
      "--by",
      "human:tanaka",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00+09:00",
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const text = await read(dir, "tasks/sender.md");
  expect(text).not.toContain("review_requested");
  expect(text).toContain(
    "generated: { by: human:tanaka, at: 2026-11-21T10:00:00+09:00 }",
  );
  // Written against the new document as this run leaves it, so the draft
  // is not listed; its own dependents are, as its generated moved.
  expect(text).toContain(
    "/decisions/sns.md: { by: human:tanaka, at: 2026-11-21T10:00:00+09:00",
  );
  const bundle = await loadBundle(dir);
  const listed = stale(bundle, buildGraph(bundle), lastUpdated(bundle)).stale;
  expect(listed.map((d) => d.path)).not.toContain("tasks/sender.md");
});

test("supersede leaves a moved draft's entry for the new document it already followed (ADR-096)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  await cp(FIXTURE, dir, { recursive: true });
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    (await readFile(sender, "utf8")).replace(
      "state: in_progress\n",
      "state: in_progress\nstatus: draft\n",
    ),
  );
  await hashRecords(dir);
  capture();
  const cli = (...args: string[]) => run([...args, "--bundle", dir, "--write"]);
  // The draft follows the new document at its version now.
  expect(
    await cli(
      "link",
      "tasks/sender.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--at",
      "2026-11-21T10:00:00+09:00",
    ),
  ).toBe(0);
  // Then the new document changes: the draft is not reviewed against it.
  const sns = join(dir, "decisions/sns.md");
  await writeFile(sns, `${await readFile(sns, "utf8")}\nA new paragraph.\n`);
  expect(
    await cli(
      "stamp",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--at",
      "2026-11-22T10:00:00+09:00",
    ),
  ).toBe(0);
  // The version in it (by and at; of follows the draft's own content).
  const entry = /\/decisions\/sns\.md: \{ by: [^,]+, at: [^,]+,/.exec(
    await readFile(sender, "utf8"),
  )?.[0];
  expect(entry).toBeDefined();
  expect(
    await cli(
      "supersede",
      "--by",
      "human:tanaka",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-23T10:00:00+09:00",
    ),
  ).toBe(0);
  mock.restore();
  // Its entry stays as last reviewed, so stale still lists it.
  expect(await readFile(sender, "utf8")).toContain(entry as string);
  const bundle = await loadBundle(dir);
  const listed = stale(bundle, buildGraph(bundle), lastUpdated(bundle)).stale;
  expect(listed.map((d) => d.path)).toContain("tasks/sender.md");
});

test("supersede writes a moved draft's generated after every request on it (ADR-096)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  await cp(FIXTURE, dir, { recursive: true });
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    (await readFile(sender, "utf8")).replace(
      "state: in_progress\n",
      "state: in_progress\nstatus: draft\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-22T10:00:00+09:00, because: /decisions/sns.md }\n",
    ),
  );
  await hashRecords(dir);
  const io = capture();
  expect(
    await run([
      "supersede",
      "--by",
      "human:tanaka",
      "decisions/mail.md",
      "decisions/sns.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-21T10:00:00+09:00",
      "--write",
    ]),
  ).toBe(1);
  expect(io.err()).toContain("give a later --at");
});

test("supersede refuses an --at at the instant of a moved draft's record, which would not move its version (ADR-096)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  await cp(FIXTURE, dir, { recursive: true });
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    (await readFile(sender, "utf8"))
      .replace("state: in_progress\n", "state: in_progress\nstatus: draft\n")
      .replace(
        "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }",
        "generated: { by: human:sato, at: 2026-11-25T10:00:00+09:00 }",
      ),
  );
  await hashRecords(dir);
  const io = capture();
  const args = (at: string) => [
    "supersede",
    "--by",
    "human:sato",
    "decisions/mail.md",
    "decisions/sns.md",
    "--bundle",
    dir,
    "--at",
    at,
    "--write",
  ];
  expect(await run(args("2026-11-25T10:00:00+09:00"))).toBe(1);
  expect(io.err()).toContain("or the same; give a later --at");
  expect(await run(args("2026-11-25T10:00:01+09:00"))).toBe(0);
  mock.restore();
  expect(await readFile(sender, "utf8")).toContain(
    "generated: { by: human:sato, at: 2026-11-25T10:00:01+09:00 }",
  );
});
