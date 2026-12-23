// ADR-088: dependency_versions holds the version of each dependency a
// document was last reviewed against. stale, impact and progress compare
// it, not dates; reviews write it, edits keep it.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate } from "../src/checks/validate";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { parseDocument } from "../src/core/frontmatter";
import { buildGraph } from "../src/core/graph";
import { documentHash } from "../src/core/hash";
import { lastUpdated } from "../src/core/history";
import { impact, stale } from "../src/core/impact";
import { entryOf, nextSeen, type SeenEntry } from "../src/core/seen";
import { ownOf, SEEN_KEY, versionOf } from "../src/core/version";
import { planMigrate } from "../src/records/migration";
import { baselined, withEntries } from "./hashed";

const dirs: string[] = [];
afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

function capture() {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return {
    out: () => log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: () => error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
}

const gen = (at: string) => `generated: { by: human:sato, at: ${at} }\n`;
const doc = (type: string, title: string, extra: string) =>
  `---\ntype: ${type}\ntitle: ${title}\n${extra}---\n\n# ${title}\n`;

// A migrated bundle of format 2: a requirement and a task on it, both
// recorded with their hashes; the task written against the requirement.
async function bundle(format = 2): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-dephash-"));
  dirs.push(dir);
  await mkdir(join(dir, "requirements"));
  await mkdir(join(dir, "tasks"));
  await writeFile(join(dir, "adaptrace.yml"), `format: ${format}\n`);
  const req = baselined(
    doc("Requirement", "Login", gen("2026-11-01T10:00:00+09:00")),
    "requirements/r.md",
  );
  await writeFile(join(dir, "requirements/r.md"), req);
  const parsed = parseDocument(req);
  if (!parsed.ok) throw new Error("r.md");
  const version = versionOf(parsed.frontmatter);
  await writeFile(
    join(dir, "tasks/t.md"),
    withEntries(
      baselined(
        doc(
          "Task",
          "Build login",
          `depends_on: /requirements/r.md\n${gen("2026-11-02T10:00:00+09:00")}`,
        ),
        "tasks/t.md",
      ),
      { "/requirements/r.md": version },
    ),
  );
  return dir;
}

async function staleKinds(dir: string, path: string): Promise<string[]> {
  const b = await loadBundle(dir);
  return (
    stale(b, buildGraph(b), lastUpdated(b))
      .stale.find((d) => d.path === path)
      ?.reasons.map((r) => r.kind) ?? []
  );
}

const cli = async (dir: string, args: string[]) => {
  const io = capture();
  const code = await run([...args, "--bundle", dir]);
  const result = { code, out: io.out(), err: io.err() };
  mock.restore();
  return result;
};

const fmOf = async (dir: string, path: string) => {
  const parsed = parseDocument(await readFile(join(dir, path), "utf8"));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed.frontmatter;
};

// The entry a review of `holder` writes for `target` as they are now
// (ADR-092): the target's version, and the holder's content.
const entryNow = async (dir: string, holder: string, target: string) => {
  const version = versionOf(await fmOf(dir, target));
  if (version === null) throw new Error(target);
  return entryOf(version, ownOf(await fmOf(dir, holder)));
};

const seen = async (dir: string, path: string) => {
  const parsed = parseDocument(await readFile(join(dir, path), "utf8"));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed.frontmatter[SEEN_KEY] as Record<string, SeenEntry> | undefined;
};

test("a change of a dependency makes the document stale whatever the dates, until a review records it", async () => {
  const dir = await bundle();
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  // The requirement changes, recorded with a date older than the task's
  // (a merge of an older branch, or a clock behind): still a change.
  expect(
    (
      await cli(dir, [
        "set",
        "requirements/r.md",
        "--set",
        "title=Login with MFA",
        "--by",
        "human:sato",
        "--at",
        "2026-11-01T12:00:00+09:00",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
  const b = await loadBundle(dir);
  expect(
    impact(b, buildGraph(b), lastUpdated(b), "requirements/r.md").affected.map(
      (a) => [a.path, a.needsReview],
    ),
  ).toEqual([["tasks/t.md", true]]);
  // An edit of the task is no review of that change: it stays stale.
  expect(
    (
      await cli(dir, [
        "set",
        "tasks/t.md",
        "--set",
        "title=Build the login",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
  // A review names the change it looked at, and records its version.
  const refused = await cli(dir, [
    "review",
    "tasks/t.md",
    "--by",
    "human:sato",
  ]);
  expect(refused.code).toBe(1);
  expect(refused.err).toContain("--ack");
  const reviewed = await cli(dir, [
    "review",
    "tasks/t.md",
    "--ack",
    "requirements/r.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(reviewed.err).toBe("");
  expect(reviewed.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  expect(await seen(dir, "tasks/t.md")).toEqual({
    "/requirements/r.md": await entryNow(
      dir,
      "tasks/t.md",
      "requirements/r.md",
    ),
  });
});

test("a dependency removed loses its entry; one added is not reviewed by the link", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/s.md"),
    baselined(
      doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
      "requirements/s.md",
    ),
  );
  expect(
    (
      await cli(dir, [
        "link",
        "tasks/t.md",
        "--add",
        "depends_on=/requirements/s.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {})).toEqual([
    "/requirements/r.md",
  ]);
  expect(await staleKinds(dir, "tasks/t.md")).toContain(
    "older-than-dependency",
  );
  expect(
    (
      await cli(dir, [
        "link",
        "tasks/t.md",
        "--remove",
        "depends_on=/requirements/r.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  // r.md's entry goes. Removing alone is an edit (ADR-090): no review of
  // s.md is recorded, and the request about it stays.
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {})).toEqual([]);
  expect((await staleKinds(dir, "tasks/t.md")).sort()).toEqual([
    "older-than-dependency",
    "review-requested",
  ]);
});

test("a new document is written against its dependencies as they are", async () => {
  const dir = await bundle();
  expect(
    (
      await cli(dir, [
        "new",
        "tasks/u.md",
        "--type",
        "Task",
        "--title",
        "Test login",
        "--set",
        "depends_on=/requirements/r.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/u.md")) ?? {})).toEqual([
    "/requirements/r.md",
  ]);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([]);
});

test("migrate raises format 1 to 2 and takes dependency_versions from the dates, once", async () => {
  const dir = await bundle(1);
  // Written before ADR-088: no entries. The task is newer than r.md; a
  // second task is older than it.
  const t = await readFile(join(dir, "tasks/t.md"), "utf8");
  await writeFile(
    join(dir, "tasks/t.md"),
    t.replace(/^dependency_versions:\n( {2}.*\n)+/m, ""),
  );
  await writeFile(
    join(dir, "tasks/old.md"),
    baselined(
      doc(
        "Task",
        "Old",
        `depends_on: /requirements/r.md\n${gen("2026-10-01T10:00:00+09:00")}`,
      ),
      "tasks/old.md",
    ),
  );
  // Read commands tell that the bundle is not migrated.
  const before = await cli(dir, ["stale"]);
  expect(before.err).toContain("not migrated to data format 2");
  // It tells that a dependency without content_sha256 is not compared.
  expect(before.err).toContain("a dependency without it is not compared");
  const plan = await cli(dir, ["migrate", "--write"]);
  expect(plan.err).toBe("");
  expect(plan.code).toBe(0);
  expect(plan.out).toContain("tasks/t.md  dependency versions");
  expect(await readFile(join(dir, "adaptrace.yml"), "utf8")).toBe(
    "format: 2\n",
  );
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {})).toEqual([
    "/requirements/r.md",
  ]);
  expect(await seen(dir, "tasks/old.md")).toBeUndefined();
  // What the dates showed stays.
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  expect(await staleKinds(dir, "tasks/old.md")).toEqual([
    "older-than-dependency",
  ]);
  const after = await cli(dir, ["stale"]);
  expect(after.err).not.toContain("not migrated");
});

test("validate warns about a dependency_versions it cannot read", async () => {
  const dir = await bundle();
  const t = await readFile(join(dir, "tasks/t.md"), "utf8");
  for (const bad of [
    `${SEEN_KEY}: v1:abc\n`,
    `${SEEN_KEY}:\n  requirements/r.md: "v1:${"0".repeat(64)}"\n`,
    `${SEEN_KEY}:\n  /requirements/r.md: v2:abc\n`,
    `${SEEN_KEY}:\n  /requirements/r.md: { by: a, at: b, of: zz }\n`,
    `${SEEN_KEY}:\n  /requirements/r.md: { by: a, at: b, verified: false }\n`,
    `${SEEN_KEY}:\n  /requirements/r.md: { by: a, at: b, other: c }\n`,
  ]) {
    await writeFile(
      join(dir, "tasks/t.md"),
      t.replace(/^dependency_versions:\n( {2}.*\n)+/m, bad),
    );
    expect(
      validate(await loadBundle(dir)).map((i) => [i.code, i.file]),
    ).toContainEqual(["invalid-dependency-versions", "tasks/t.md"]);
  }
});

test("migrate <document> --by compares the documents it hashes from then on, with entries from the dates", async () => {
  const dir = await bundle();
  // Written by hand, as adaptrace-adopt does: records, no hashes.
  await writeFile(
    join(dir, "requirements/q.md"),
    doc("Requirement", "Export", gen("2026-11-03T10:00:00+09:00")),
  );
  await writeFile(
    join(dir, "tasks/q.md"),
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/q.md",
    "tasks/q.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/q.md")) ?? {})).toEqual([
    "/requirements/q.md",
  ]);
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
  // A document outside the ones named keeps what it had.
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
});

test("migrate <document> --reviewed gives the dependents an entry for the document it hashes", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/q.md"),
    doc("Requirement", "Export", gen("2026-11-03T10:00:00+09:00")),
  );
  await put(
    dir,
    "tasks/q.md",
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
  const r = await cli(dir, [
    "migrate",
    "requirements/q.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/q.md")) ?? {})).toEqual([
    "/requirements/q.md",
  ]);
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
});

test("migrate <document> --reviewed also gives dependents an entry for a document whose content_sha256 it could not read", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/q.md"),
    doc(
      "Requirement",
      "Export",
      `${gen("2026-11-03T10:00:00+09:00")}content_sha256: { frontmatter: bad, body: bad }\n`,
    ),
  );
  await put(
    dir,
    "tasks/q.md",
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/q.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/q.md")) ?? {})).toEqual([
    "/requirements/q.md",
  ]);
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
});

// Writes a document with its hash, as Adaptrace leaves it.
async function put(dir: string, path: string, text: string) {
  await mkdir(join(dir, path, ".."), { recursive: true });
  await writeFile(join(dir, path), baselined(text, path));
}

// A document written by hand, which Adaptrace never wrote: no
// content_sha256.
async function hand(dir: string, path: string, text: string) {
  await mkdir(join(dir, path, ".."), { recursive: true });
  await writeFile(join(dir, path), text);
}

const needsOf = async (dir: string, target: string) => {
  const b = await loadBundle(dir);
  return Object.fromEntries(
    impact(b, buildGraph(b), lastUpdated(b), target).affected.map((a) => [
      a.path,
      a.needsReview,
    ]),
  );
};

const review = (dir: string, path: string, ...ack: string[]) =>
  cli(dir, [
    "review",
    path,
    ...ack.flatMap((a) => ["--ack", a]),
    "--by",
    "human:sato",
    "--write",
  ]);

const retitle = (dir: string, path: string, title: string) =>
  cli(dir, [
    "set",
    path,
    "--set",
    `title=${title}`,
    "--by",
    "human:sato",
    "--write",
  ]);

test("impact: a dependency toward the target that waits for a review counts, whichever is reached first", async () => {
  const dir = await bundle();
  // x depends on r and on t; t depends on r.
  await put(
    dir,
    "tasks/x.md",
    doc(
      "Task",
      "Check login",
      `depends_on:\n  - /requirements/r.md\n  - /tasks/t.md\n${gen("2026-11-03T10:00:00+09:00")}`,
    ),
  );
  expect(
    (await review(dir, "tasks/x.md", "requirements/r.md", "tasks/t.md")).code,
  ).toBe(0);
  expect(await needsOf(dir, "requirements/r.md")).toEqual({
    "tasks/t.md": false,
    "tasks/x.md": false,
  });
  // r changes; x reviews it, but t, which x also depends on, does not.
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  expect((await review(dir, "tasks/x.md", "requirements/r.md")).code).toBe(0);
  expect(await needsOf(dir, "requirements/r.md")).toEqual({
    "tasks/t.md": true,
    "tasks/x.md": true,
  });
});

test("a deprecated dependency passes no change on: impact and stale compare with neither it nor what is behind it", async () => {
  const dir = await bundle();
  await put(
    dir,
    "tasks/old.md",
    doc(
      "Task",
      "Old",
      `status: deprecated\ndepends_on: /requirements/r.md\n${gen("2026-11-02T10:00:00+09:00")}`,
    ),
  );
  await put(
    dir,
    "tasks/x.md",
    doc(
      "Task",
      "After old",
      `depends_on: /tasks/old.md\n${gen("2026-11-03T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/x.md")).code).toBe(0);
  // Nobody compares with a deprecated one, so a review records none for
  // it (ADR-094).
  expect(Object.keys((await seen(dir, "tasks/x.md")) ?? {})).toEqual([]);
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  // Listed, as reached, but its own dependency did not change; stale
  // agrees.
  expect((await needsOf(dir, "requirements/r.md"))["tasks/x.md"]).toBe(false);
  expect(await staleKinds(dir, "tasks/x.md")).toEqual([]);
  // Nor when the deprecated document itself changes, even as the target.
  expect((await retitle(dir, "tasks/old.md", "Old v2")).code).toBe(0);
  expect((await needsOf(dir, "requirements/r.md"))["tasks/x.md"]).toBe(false);
  expect((await needsOf(dir, "tasks/old.md"))["tasks/x.md"]).toBe(false);
  // impact says so, and points to health.
  const out = await cli(dir, ["impact", "tasks/old.md"]);
  expect(out.code).toBe(0);
  expect(out.err).toContain(
    "tasks/old.md is deprecated: no dependent is compared with it",
  );
  expect(await staleKinds(dir, "tasks/x.md")).toEqual([]);
});

test("a draft's link is an edit: it records the dependency it adds, and no review of a changed one", async () => {
  const dir = await bundle();
  const t = await readFile(join(dir, "tasks/t.md"), "utf8");
  await writeFile(
    join(dir, "tasks/t.md"),
    baselined(
      t.replace("type: Task\n", "type: Task\nstatus: draft\n"),
      "tasks/t.md",
    ),
  );
  await put(
    dir,
    "requirements/s.md",
    doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
  );
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  const before = await seen(dir, "tasks/t.md");
  expect(
    (
      await cli(dir, [
        "link",
        "tasks/t.md",
        "--add",
        "depends_on=/requirements/s.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const after = (await seen(dir, "tasks/t.md")) ?? {};
  // The version kept; `of` moved with the content the link changed.
  expect(after["/requirements/r.md"]).toEqual({
    ...(before?.["/requirements/r.md"] as SeenEntry),
    of: ownOf(await fmOf(dir, "tasks/t.md")) ?? undefined,
  });
  expect(Object.keys(after)).toEqual([
    "/requirements/r.md",
    "/requirements/s.md",
  ]);
  const b = await loadBundle(dir);
  expect(
    stale(b, buildGraph(b), lastUpdated(b))
      .stale.find((d) => d.path === "tasks/t.md")
      ?.reasons.map((r) => [r.kind, r.dependency]),
  ).toEqual([["older-than-dependency", "requirements/r.md"]]);
});

test("a dependency added again under another key is not taken as reviewed", async () => {
  const dir = await bundle();
  const t = await readFile(join(dir, "tasks/t.md"), "utf8");
  await writeFile(
    join(dir, "tasks/t.md"),
    baselined(
      t.replace("type: Task\n", "type: Task\nstatus: draft\n"),
      "tasks/t.md",
    ),
  );
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  const before = await seen(dir, "tasks/t.md");
  for (const key of ["derived_from", "blocks"]) {
    expect(
      (
        await cli(dir, [
          "link",
          "tasks/t.md",
          "--add",
          `${key}=/requirements/r.md`,
          "--by",
          "human:sato",
        ])
      ).code,
    ).toBe(0);
  }
  expect(
    (
      await cli(dir, [
        "link",
        "tasks/t.md",
        "--add",
        "derived_from=/requirements/r.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  // The version kept: only `of` moved, with the content the link changed.
  expect(await seen(dir, "tasks/t.md")).toEqual({
    "/requirements/r.md": {
      ...(before?.["/requirements/r.md"] as SeenEntry),
      of: ownOf(await fmOf(dir, "tasks/t.md")) ?? undefined,
    },
  });
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("link --reviewed asks about a dependency added again under another key", async () => {
  const dir = await bundle();
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  const r = await cli(dir, [
    "link",
    "tasks/t.md",
    "--add",
    "blocks=/requirements/r.md",
    "--reviewed",
    "--by",
    "human:sato",
  ]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("requirements/r.md");
});

test("set refuses dependency_versions, a record", async () => {
  const dir = await bundle();
  for (const args of [
    ["--set", `${SEEN_KEY}=x`],
    ["--unset", SEEN_KEY],
  ]) {
    const r = await cli(dir, [
      "set",
      "tasks/t.md",
      ...args,
      "--by",
      "human:sato",
    ]);
    expect(r.code).toBe(2);
    expect(r.err).toContain(`'${SEEN_KEY}' is a record`);
  }
});

test("stamp of several documents takes a dependency recorded in the same write at its new version", async () => {
  const dir = await bundle();
  // u has no record yet; it depends on r, whose body is changed by hand.
  await writeFile(
    join(dir, "tasks/u.md"),
    doc("Task", "Test login", "depends_on: /requirements/r.md\n"),
  );
  const r = await readFile(join(dir, "requirements/r.md"), "utf8");
  await writeFile(join(dir, "requirements/r.md"), `${r}\nMore.\n`);
  for (const order of [
    ["tasks/u.md", "requirements/r.md"],
    ["requirements/r.md", "tasks/u.md"],
  ]) {
    const plan = await cli(dir, [
      "stamp",
      ...order,
      "--by",
      "human:sato",
      "--format",
      "json",
    ]);
    expect(plan.code).toBe(0);
  }
  expect(
    (
      await cli(dir, [
        "stamp",
        "tasks/u.md",
        "requirements/r.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([]);
});

test("a review without a change of meaning keeps the version dependents compare with; an edit or --meaning-changed gives them the new one", async () => {
  const dir = await bundle();
  const typo = async () => {
    const r = await readFile(join(dir, "requirements/r.md"), "utf8");
    await writeFile(join(dir, "requirements/r.md"), `${r}\nTypo fixed.\n`);
  };
  // A wording fix, reviewed: t stays as it was.
  await typo();
  expect((await review(dir, "requirements/r.md")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  // Another, still: the version is the one before both.
  await typo();
  expect((await review(dir, "requirements/r.md")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  // A change of meaning: t is to review.
  await typo();
  expect(
    (
      await cli(dir, [
        "review",
        "requirements/r.md",
        "--meaning-changed",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("an edit after a review without a change of meaning gives dependents the new version", async () => {
  const dir = await bundle();
  const r = await readFile(join(dir, "requirements/r.md"), "utf8");
  await writeFile(join(dir, "requirements/r.md"), `${r}\nTypo fixed.\n`);
  expect((await review(dir, "requirements/r.md")).code).toBe(0);
  // set of a key out of the content: nothing changes for t.
  expect(
    (
      await cli(dir, [
        "set",
        "requirements/r.md",
        "--set",
        "owner=sato",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("stamp of a change of meaning after a review gives dependents the new version", async () => {
  const dir = await bundle();
  const r = await readFile(join(dir, "requirements/r.md"), "utf8");
  await writeFile(join(dir, "requirements/r.md"), `${r}\nMore.\n`);
  const stamp = (...extra: string[]) =>
    cli(dir, [
      "stamp",
      "requirements/r.md",
      ...extra,
      "--by",
      "human:sato",
      "--write",
    ]);
  expect((await review(dir, "requirements/r.md")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  const second = await stamp();
  expect(second.err).toBe("");
  expect(second.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("impact in a cycle does not depend on the order of the dependencies", async () => {
  const results: Record<string, boolean>[] = [];
  for (const order of [
    ["/tasks/a.md", "/requirements/r.md"],
    ["/requirements/r.md", "/tasks/a.md"],
  ]) {
    const dir = await bundle();
    await put(
      dir,
      "tasks/b.md",
      doc(
        "Task",
        "B",
        `depends_on: /requirements/r.md\n${gen("2026-11-03T10:00:00+09:00")}`,
      ),
    );
    await put(
      dir,
      "tasks/a.md",
      doc(
        "Task",
        "A",
        `depends_on: /tasks/b.md\n${gen("2026-11-03T10:00:00+09:00")}`,
      ),
    );
    expect((await review(dir, "tasks/b.md", "requirements/r.md")).code).toBe(0);
    expect((await review(dir, "tasks/a.md", "tasks/b.md")).code).toBe(0);
    // A merge closes the cycle: b depends on a too, reviewed against it.
    const a = versionOf(
      (await loadBundle(dir)).concepts.get("tasks/a.md")?.frontmatter,
    );
    const path = join(dir, "tasks/b.md");
    await writeFile(
      path,
      (await readFile(path, "utf8"))
        .replace(
          "depends_on: /requirements/r.md\n",
          `depends_on:\n${order.map((o) => `  - ${o}\n`).join("")}`,
        )
        .replace(`${SEEN_KEY}:\n`, `${SEEN_KEY}:\n  /tasks/a.md: ${a}\n`),
    );
    expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
    const n = await needsOf(dir, "requirements/r.md");
    results.push({ a: n["tasks/a.md"] ?? false, b: n["tasks/b.md"] ?? false });
  }
  expect(results).toEqual([
    { a: true, b: true },
    { a: true, b: true },
  ]);
});

test("a review request written by link or supersede keeps the version the dependents compare with", async () => {
  const dir = await bundle();
  // u depends on t, and is reviewed against it.
  await put(
    dir,
    "tasks/u.md",
    doc(
      "Task",
      "Test login",
      `depends_on: /tasks/t.md\n${gen("2026-11-03T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/u.md", "tasks/t.md")).code).toBe(0);
  await put(
    dir,
    "requirements/s.md",
    doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
  );
  expect(
    (
      await cli(dir, [
        "link",
        "tasks/t.md",
        "--add",
        "depends_on=/requirements/s.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([]);
});

test("migrate --reviewed that only makes generated anew keeps the version dependents compare with", async () => {
  const dir = await bundle();
  const path = join(dir, "requirements/r.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nTypo fixed.\n`);
  expect((await review(dir, "requirements/r.md")).code).toBe(0);
  // generated loses its by by hand: migrate --reviewed makes it anew.
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "generated: { by: human:sato, at:",
      "generated: { at:",
    ),
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/r.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
});

test("migrate --reviewed of a wording fix by hand, with generated made anew, keeps the version dependents compare with", async () => {
  const dir = await bundle();
  const path = join(dir, "requirements/r.md");
  await writeFile(
    path,
    `${(await readFile(path, "utf8")).replace(
      "generated: { by: human:sato, at:",
      "generated: { at:",
    )}\nTypo fixed.\n`,
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/r.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
});

test("migrate --reviewed that hashes a document first and makes its generated anew compares its dependents with the date before", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/q.md"),
    doc(
      "Requirement",
      "Export",
      "generated: { at: 2026-11-03T10:00:00+09:00 }\n",
    ),
  );
  await put(
    dir,
    "tasks/q.md",
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
  const r = await cli(dir, [
    "migrate",
    "requirements/q.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/q.md")) ?? {})).toEqual([
    "/requirements/q.md",
  ]);
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
});

test("migrate --reviewed --meaning-changed that hashes a document first leaves its dependents to review", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/q.md"),
    doc("Requirement", "Export", gen("2026-11-03T10:00:00+09:00")),
  );
  await put(
    dir,
    "tasks/q.md",
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  const path = join(dir, "requirements/q.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nCSV too.\n`);
  const r = await cli(dir, [
    "migrate",
    "requirements/q.md",
    "--reviewed",
    "--meaning-changed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await seen(dir, "tasks/q.md")).toBeUndefined();
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("planMigrate takes one document for --reviewed, whoever calls it", async () => {
  const dir = await bundle();
  const b = await loadBundle(dir);
  const plan = planMigrate(
    b,
    () => "",
    { by: "human:sato", at: "2026-12-01T00:00:00Z" },
    { named: ["requirements/r.md", "tasks/t.md"], reviewed: true },
  );
  expect(plan as unknown).toEqual({
    error:
      "migrate --reviewed takes the one document you reviewed, as review does",
    usage: true,
  });
});

test("migrate in a migrated bundle gives dependents an entry for a document it hashes from an earlier version's sha256", async () => {
  const dir = await bundle();
  // q.md came from a v2.x branch: the hash in its record, no content_sha256.
  const plain = doc("Requirement", "Export", "");
  const h = documentHash(plain, "requirements/q.md");
  await writeFile(
    join(dir, "requirements/q.md"),
    doc(
      "Requirement",
      "Export",
      `generated: { by: human:sato, at: 2026-11-03T10:00:00+09:00, sha256: { frontmatter: "${h?.frontmatter}", body: "${h?.body}" } }\n`,
    ),
  );
  await put(
    dir,
    "tasks/q.md",
    doc(
      "Task",
      "Build export",
      `satisfies: /requirements/q.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  const r = await cli(dir, ["migrate", "--write"]);
  expect(r.code).toBe(0);
  expect(
    (await loadBundle(dir)).concepts.get("requirements/q.md")?.frontmatter
      .content_sha256,
  ).toBeDefined();
  expect(Object.keys((await seen(dir, "tasks/q.md")) ?? {})).toEqual([
    "/requirements/q.md",
  ]);
  expect(await staleKinds(dir, "tasks/q.md")).toEqual([]);
});

test("impact marks a document it cannot compare with a dependency, but does not pass it on", async () => {
  const dir = await bundle();
  // b has no content_sha256: a depends on it, c on a.
  await writeFile(
    join(dir, "tasks/b.md"),
    doc("Task", "B", gen("2026-11-03T10:00:00+09:00")),
  );
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on: /tasks/b.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  await put(
    dir,
    "tasks/c.md",
    doc(
      "Task",
      "C",
      `depends_on: /tasks/a.md\n${gen("2026-11-05T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/c.md", "tasks/a.md")).code).toBe(0);
  // r, which b depends on, changes: a cannot be compared with b, and is
  // marked; c is not, as a's mark is not passed on.
  const bPath = join(dir, "tasks/b.md");
  await writeFile(
    bPath,
    (await readFile(bPath, "utf8")).replace(
      "type: Task\n",
      "type: Task\ndepends_on: /requirements/r.md\n",
    ),
  );
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  // b was reviewed against r as it is now.
  const r = versionOf(
    (await loadBundle(dir)).concepts.get("requirements/r.md")?.frontmatter,
  );
  await writeFile(
    bPath,
    withEntries(await readFile(bPath, "utf8"), { "/requirements/r.md": r }),
  );
  const n = await needsOf(dir, "requirements/r.md");
  expect([n["tasks/a.md"], n["tasks/c.md"]]).toEqual([true, false]);
});

test("impact of a document without content_sha256 marks every document it reaches", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "tasks/b.md"),
    doc("Task", "B", gen("2026-11-03T10:00:00+09:00")),
  );
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on: /tasks/b.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  await put(
    dir,
    "tasks/c.md",
    doc(
      "Task",
      "C",
      `depends_on: /tasks/a.md\n${gen("2026-11-05T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/c.md", "tasks/a.md")).code).toBe(0);
  // b is the target: c is marked through a.
  expect(await needsOf(dir, "tasks/b.md")).toEqual({
    "tasks/a.md": true,
    "tasks/c.md": true,
  });
});

test("the migration to format 2 records no entry for a dependency without generated, which has no version and is not compared", async () => {
  const dir = await bundle(1);
  // x has a hash but no date; d depends on it.
  await writeFile(
    join(dir, "tasks/x.md"),
    baselined(doc("Task", "X", ""), "tasks/x.md"),
  );
  await writeFile(
    join(dir, "tasks/d.md"),
    doc(
      "Task",
      "D",
      `depends_on: /tasks/x.md\n${gen("2026-11-05T10:00:00+09:00")}`,
    ),
  );
  const r = await cli(dir, ["migrate", "--write"]);
  expect(r.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/d.md")) ?? {})).toEqual([]);
  expect(await staleKinds(dir, "tasks/d.md")).toEqual([]);
});

test("stamp gives a document with content_sha256 and no generated its content date", async () => {
  const dir = await bundle();
  await put(dir, "tasks/n.md", doc("Task", "N", ""));
  const r = await cli(dir, [
    "stamp",
    "tasks/n.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
});

test("migrate --reviewed makes anew a generated without by, though the content is as recorded", async () => {
  const dir = await bundle();
  const path = join(dir, "requirements/r.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "generated: { by: human:sato, at:",
      "generated: { at:",
    ),
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/r.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
});

test("migrate --reviewed of a generated with a date only gives the document its first version, and its dependents compare from the dates", async () => {
  const dir = await bundle();
  const path = join(dir, "requirements/r.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "at: 2026-11-01T10:00:00+09:00",
      "at: 2026-11-01",
    ),
  );
  const r = await cli(dir, [
    "migrate",
    "requirements/r.md",
    "--reviewed",
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
});

test("a record with the by and at generated has is refused: the version would not move", async () => {
  const dir = await bundle();
  const path = join(dir, "requirements/r.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nChanged.\n`);
  const r = await cli(dir, [
    "stamp",
    "requirements/r.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-01T10:00:00+09:00",
    "--write",
  ]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("has a generated with this by and at");
  // A record that writes no generated is not refused.
  const same = ["--by", "human:sato", "--at", "2026-11-01T10:00:00+09:00"];
  const verified = await cli(dir, [
    "review",
    "tasks/t.md",
    ...same.slice(0, 2),
    "--at",
    "2026-11-02T10:00:00+09:00",
    "--write",
  ]);
  expect(verified.err).toBe("");
  const own = await cli(dir, [
    "review",
    "requirements/r.md",
    ...same,
    "--write",
  ]);
  expect(own.err).not.toContain("has a generated with this by and at");
});

test("a dependency with only verified has the version of its earliest verified; a generated written moves it", async () => {
  const dir = await bundle(1);
  await writeFile(
    join(dir, "requirements/v.md"),
    baselined(
      doc(
        "Requirement",
        "V",
        "verified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n",
      ),
      "requirements/v.md",
    ),
  );
  await writeFile(
    join(dir, "tasks/w.md"),
    baselined(
      doc(
        "Task",
        "W",
        `depends_on: /requirements/v.md\n${gen("2026-11-01T10:00:00+09:00")}`,
      ),
      "tasks/w.md",
    ),
  );
  // Older than v before the migration, and after it.
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([
    "older-than-dependency",
  ]);
  expect((await cli(dir, ["migrate", "--write"])).code).toBe(0);
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([
    "older-than-dependency",
  ]);
  // Reviewed against v, then v changes its meaning.
  expect((await review(dir, "tasks/w.md", "requirements/v.md")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([]);
  const path = join(dir, "requirements/v.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nChanged.\n`);
  const r = await cli(dir, [
    "stamp",
    "requirements/v.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("migrate --reviewed that writes generated beside verified alone keeps the dependents as they were", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/v.md"),
    baselined(
      doc(
        "Requirement",
        "V",
        "verified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n",
      ),
      "requirements/v.md",
    ),
  );
  await put(
    dir,
    "tasks/w.md",
    doc(
      "Task",
      "W",
      `depends_on: /requirements/v.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/w.md", "requirements/v.md")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([]);
  const r = await cli(dir, [
    "migrate",
    "requirements/v.md",
    "--reviewed",
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleKinds(dir, "tasks/w.md")).toEqual([]);
});

test("the version of the earliest verified does not depend on the order of the entries", () => {
  const fm = (order: number[]) => {
    const entries = [
      { by: "human:b", at: "2026-11-03T10:00:00+09:00" },
      { by: "human:a", at: "2026-11-03T01:00:00Z" },
    ];
    return {
      content_sha256: {
        frontmatter: `v1:${"a".repeat(64)}`,
        body: `v1:${"b".repeat(64)}`,
      },
      verified: order.map((i) => entries[i]),
    };
  };
  expect(versionOf(fm([0, 1]))).toEqual(versionOf(fm([1, 0])));
  expect(versionOf(fm([0, 1]))).not.toBeNull();
});

test("migrate --reviewed that moves a verified-based version carries only the entries that held it", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/v.md"),
    baselined(
      doc(
        "Requirement",
        "V",
        "verified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n",
      ),
      "requirements/v.md",
    ),
  );
  // w was never reviewed against v; x was, though dated before v.
  await put(
    dir,
    "tasks/w.md",
    doc(
      "Task",
      "W",
      `depends_on: /requirements/v.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  await put(
    dir,
    "tasks/x.md",
    doc(
      "Task",
      "X",
      `depends_on: /requirements/v.md\n${gen("2026-11-04T10:00:00+09:00")}`,
    ),
  );
  expect((await review(dir, "tasks/x.md", "requirements/v.md")).code).toBe(0);
  const w = join(dir, "tasks/w.md");
  await writeFile(
    w,
    (await readFile(w, "utf8")).replace(
      /\n {2}\/requirements\/v\.md: [^\n]+/,
      "",
    ),
  );
  const x = join(dir, "tasks/x.md");
  await writeFile(
    x,
    (await readFile(x, "utf8")).replaceAll(
      "2026-11-04T10:00:00+09:00",
      "2026-11-02T10:00:00+09:00",
    ),
  );
  const staleOf = async () => ({
    w: await staleKinds(dir, "tasks/w.md"),
    x: await staleKinds(dir, "tasks/x.md"),
  });
  expect(await staleOf()).toEqual({ w: ["older-than-dependency"], x: [] });
  const r = await cli(dir, [
    "migrate",
    "requirements/v.md",
    "--reviewed",
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await staleOf()).toEqual({ w: ["older-than-dependency"], x: [] });
});

test("removing alone asks no --ack and hides no change of another dependency (ADR-090)", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/s.md"),
    baselined(
      doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
      "requirements/s.md",
    ),
  );
  const add = await cli(dir, [
    "link",
    "tasks/t.md",
    "--add",
    "depends_on=/requirements/s.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(add.code).toBe(0);
  // r.md changes its meaning after the task was reviewed against it.
  const r = join(dir, "requirements/r.md");
  await writeFile(r, `${await readFile(r, "utf8")}\nChanged.\n`);
  expect(
    (
      await cli(dir, [
        "stamp",
        "requirements/r.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
  // --ack is for a review: removing alone is none.
  const acked = await cli(dir, [
    "link",
    "tasks/t.md",
    "--remove",
    "depends_on=/requirements/s.md",
    "--ack",
    "requirements/r.md",
    "--by",
    "human:sato",
  ]);
  expect(acked.code).toBe(2);
  expect(acked.err).toContain("removing alone is no review");
  const removed = await cli(dir, [
    "link",
    "tasks/t.md",
    "--remove",
    "depends_on=/requirements/s.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(removed.code).toBe(0);
  // The change of r.md is still to review.
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("removing alone from a document with no record is refused, as set refuses it (ADR-090)", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/s.md"),
    baselined(
      doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
      "requirements/s.md",
    ),
  );
  await writeFile(
    join(dir, "tasks/u.md"),
    doc(
      "Task",
      "Unrecorded",
      "depends_on:\n  - /requirements/r.md\n  - /requirements/s.md\n",
    ),
  );
  const r = await cli(dir, [
    "link",
    "tasks/u.md",
    "--remove",
    "depends_on=/requirements/s.md",
    "--by",
    "human:sato",
  ]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("has no record of its content");
});

test("removing alone from a document whose generated was deleted by hand is refused, and takes no version (ADR-090)", async () => {
  const dir = await bundle();
  const t = join(dir, "tasks/t.md");
  // content_sha256 stays; generated is no content, so no drift is told.
  await writeFile(
    t,
    (await readFile(t, "utf8")).replace(/^generated: [^\n]*\n/m, ""),
  );
  const before = await readFile(t, "utf8");
  const r = await cli(dir, [
    "link",
    "tasks/t.md",
    "--remove",
    "depends_on=/requirements/r.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("has no record of its content");
  expect(await readFile(t, "utf8")).toBe(before);
});

test("an edit or a request on a document whose generated was deleted by hand takes no dependency as reviewed (ADR-090)", async () => {
  for (const args of [
    ["link", "tasks/t.md", "--add", "depends_on=/requirements/s.md"],
    // A key outside the content: no generated, so still no record.
    ["set", "tasks/t.md", "--set", "state=done"],
    // The first record: the entry it has stays.
    ["set", "tasks/t.md", "--set", "title=Build the login"],
  ]) {
    const dir = await bundle();
    await writeFile(
      join(dir, "requirements/s.md"),
      baselined(
        doc("Requirement", "Signup", gen("2026-11-01T10:00:00+09:00")),
        "requirements/s.md",
      ),
    );
    // r.md changes its meaning after the task was written against it.
    const r = join(dir, "requirements/r.md");
    await writeFile(r, `${await readFile(r, "utf8")}\nChanged.\n`);
    expect(
      (
        await cli(dir, [
          "stamp",
          "requirements/r.md",
          "--by",
          "human:sato",
          "--write",
        ])
      ).code,
    ).toBe(0);
    const t = join(dir, "tasks/t.md");
    const seenBefore = await seen(dir, "tasks/t.md");
    await writeFile(
      t,
      (await readFile(t, "utf8")).replace(/^generated: [^\n]*\n/m, ""),
    );
    const w = await cli(dir, [...args, "--by", "human:sato", "--write"]);
    expect(w.err).toBe("");
    expect(w.code).toBe(0);
    // r.md's entry is still the version the task was written against
    // (its `of` moves with the content an edit changes).
    const { of: _after, ...kept } =
      (await seen(dir, "tasks/t.md"))?.["/requirements/r.md"] ??
      ({} as SeenEntry);
    const { of: _before, ...was } =
      seenBefore?.["/requirements/r.md"] ?? ({} as SeenEntry);
    expect(kept).toEqual(was);
  }
});

test("a write that gives a document its first record takes every dependency at its version now (ADR-090)", async () => {
  const dir = await bundle();
  // content_sha256 and no record, as supersede leaves a document it
  // relinks: no dependency_versions either.
  await writeFile(
    join(dir, "tasks/u.md"),
    baselined(
      doc("Task", "Unrecorded", "depends_on: /requirements/r.md\n"),
      "tasks/u.md",
    ),
  );
  const w = await cli(dir, [
    "set",
    "tasks/u.md",
    "--set",
    "title=Recorded now",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(w.err).toBe("");
  expect(w.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/u.md")) ?? {})).toEqual([
    "/requirements/r.md",
  ]);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([]);
});

// ADR-092: an entry tells which content of the holder was reviewed, so a
// merge cannot put one branch's review on the other branch's content.
test("a merge of a content change and a review of the old content conflicts on the entry, and stays stale either way (ADR-092)", async () => {
  const dir = await bundle();
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  const edit = async (path: string, line: string) => {
    const file = join(dir, path);
    await writeFile(file, `${await readFile(file, "utf8")}\n${line}\n`);
  };
  const stamp = (path: string) =>
    cli(dir, ["stamp", path, "--by", "human:sato", "--write"]);
  // Alice changes the task and records it: its entry keeps r's version,
  // and moves with the content.
  git("checkout", "-q", "-b", "alice");
  await edit("tasks/t.md", "Alice's change.");
  expect((await stamp("tasks/t.md")).code).toBe(0);
  git("commit", "-q", "-am", "alice");
  // Bob changes r, and reviews the task as it was against it.
  git("checkout", "-q", "main");
  git("checkout", "-q", "-b", "bob");
  await edit("requirements/r.md", "Bob's change.");
  expect((await stamp("requirements/r.md")).code).toBe(0);
  expect((await review(dir, "tasks/t.md", "requirements/r.md")).code).toBe(0);
  git("commit", "-q", "-am", "bob");
  const line = (text: string) =>
    text.split("\n").find((l) => l.startsWith("  /requirements/r.md:")) ?? "";
  const show = (ref: string) =>
    git("show", `${ref}:tasks/t.md`).stdout.toString();
  const ours = show("alice");
  const theirs = show("bob");
  expect(line(ours)).not.toBe(line(theirs));
  // The merge: both changed the entry's line, so git shows it.
  git("checkout", "-q", "alice");
  expect(git("merge", "-q", "bob").exitCode).not.toBe(0);
  const conflicted = await readFile(join(dir, "tasks/t.md"), "utf8");
  expect(conflicted).toContain("<<<<<<<");
  expect(conflicted).toContain(line(ours));
  expect(conflicted).toContain(line(theirs));
  // Resolved with Alice's content, and either side's entry: stale lists
  // the task against r, as nobody reviewed Alice's change against it.
  for (const entry of [line(ours), line(theirs)]) {
    await writeFile(join(dir, "tasks/t.md"), ours.replace(line(ours), entry));
    expect(await staleKinds(dir, "tasks/t.md")).toEqual([
      "older-than-dependency",
    ]);
  }
});

test("each entry is one line, whatever its path (ADR-092)", async () => {
  const { serializeDocument } = await import("../src/core/frontmatter");
  const entry = {
    by: "human:sato",
    at: "2026-12-10T10:00:00+09:00",
    of: "d8b9602e/906c2271",
  };
  const value = {
    "/tasks/a #1.md": entry,
    "/tasks/b: c.md": { ...entry, verified: true },
    "/tasks/plain.md": entry,
  };
  const text = serializeDocument(
    { type: "Task", title: "T", [SEEN_KEY]: value },
    "",
  );
  const lines = text.split("\n");
  const at = lines.indexOf(`${SEEN_KEY}:`);
  expect(
    lines
      .slice(at + 1, at + 4)
      .every((l) => /^ {2}\S.*: \{ by: .* \}$/.test(l)),
  ).toBe(true);
  expect(lines[at + 4]).toBe("---");
  const parsed = parseDocument(text);
  expect(parsed.ok && parsed.frontmatter?.[SEEN_KEY]).toEqual(value);
});

// ADR-092: stale and impact tell the version a document was reviewed
// against, the one now, and why it counts as changed.
test("stale and impact show the version reviewed against, the one now, and why (ADR-092)", async () => {
  const dir = await bundle();
  const t = join(dir, "tasks/t.md");
  const r = versionOf(await fmOf(dir, "requirements/r.md"));
  const reasonOf = async () => {
    const out = await cli(dir, ["stale", "--format", "json"]);
    const doc = JSON.parse(out.out).stale.find(
      (d: { path: string }) => d.path === "tasks/t.md",
    );
    return doc?.reasons[0];
  };
  // Content: the entry holds r's version now, written for other content.
  const text = await readFile(t, "utf8");
  await writeFile(t, text.replace(/of: [0-9a-f/]+/, "of: 00000000/00000000"));
  expect(await reasonOf()).toMatchObject({
    kind: "older-than-dependency",
    dependency: "requirements/r.md",
    version: r,
    reviewedVersion: r,
    since: "content",
  });
  expect((await cli(dir, ["stale"])).out).toContain(
    "but for other content of this document",
  );
  // Never: no entry.
  await writeFile(t, text.replace(/^dependency_versions:\n( {2}.*\n)+/m, ""));
  expect(await reasonOf()).toMatchObject({
    reviewedVersion: null,
    since: "never",
  });
  // Dependency: r has another version now.
  await writeFile(t, text);
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  const now = versionOf(await fmOf(dir, "requirements/r.md"));
  expect(await reasonOf()).toMatchObject({
    version: now,
    reviewedVersion: r,
    since: "dependency",
  });
  expect((await cli(dir, ["stale"])).out).toContain(
    `reviewed against ${r?.by} at ${r?.at}; its version now: ${now?.by} at ${now?.at}`,
  );
  const imp = JSON.parse(
    (await cli(dir, ["impact", "requirements/r.md", "--format", "json"])).out,
  );
  expect(imp.affected[0]).toMatchObject({
    path: "tasks/t.md",
    needsReview: true,
    version: now,
    reviewedVersion: r,
    since: "dependency",
  });
  expect((await cli(dir, ["impact", "requirements/r.md"])).out).toContain(
    "needs review (requirements/r.md changed since its review)",
  );
  // Reviewed: no reason, and impact tells none.
  expect((await review(dir, "tasks/t.md", "requirements/r.md")).code).toBe(0);
  expect(await reasonOf()).toBeUndefined();
  const after = JSON.parse(
    (await cli(dir, ["impact", "requirements/r.md", "--format", "json"])).out,
  );
  expect(after.affected[0]).toMatchObject({
    reviewedVersion: now,
    since: null,
  });
});

test("impact tells no comparison with a deprecated dependency (ADR-092)", async () => {
  const dir = await bundle();
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  expect(
    (
      await cli(dir, [
        "set",
        "requirements/r.md",
        "--set",
        "status=deprecated",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const imp = JSON.parse(
    (await cli(dir, ["impact", "requirements/r.md", "--format", "json"])).out,
  );
  expect(imp.affected[0]).toMatchObject({
    path: "tasks/t.md",
    needsReview: false,
    version: null,
    reviewedVersion: null,
    since: null,
  });
});

// ADR-093: removing alone is an edit; with --meaning-changed, the person
// tells the change changed the meaning, so generated moves and the
// dependents are to be reviewed.
test("link --meaning-changed records removing alone as a change of meaning (ADR-093)", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/r2.md"),
    baselined(
      doc("Requirement", "Logout", gen("2026-11-01T11:00:00+09:00")),
      "requirements/r2.md",
    ),
  );
  await writeFile(
    join(dir, "tasks/u.md"),
    withEntries(
      baselined(
        doc(
          "Task",
          "Use login",
          `depends_on: /tasks/t.md\n${gen("2026-11-03T10:00:00+09:00")}`,
        ),
        "tasks/u.md",
      ),
      { "/tasks/t.md": versionOf(await fmOf(dir, "tasks/t.md")) },
    ),
  );
  const add = await cli(dir, [
    "link",
    "tasks/t.md",
    "--add",
    "depends_on=/requirements/r2.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(add.code).toBe(0);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([]);
  const linkArgs = (extra: string[]) => [
    "link",
    "tasks/t.md",
    "--remove",
    "depends_on=/requirements/r2.md",
    "--by",
    "human:sato",
    ...extra,
  ];
  // Without it: modified only, and the dependent keeps its version.
  const plain = JSON.parse(
    (await cli(dir, linkArgs(["--format", "json"]))).out,
  );
  expect(plain.record).toBe("modified");
  // With it: generated, and the dependent is to be reviewed.
  const out = await cli(dir, linkArgs(["--meaning-changed", "--write"]));
  expect(out.code).toBe(0);
  const t = await fmOf(dir, "tasks/t.md");
  expect((t.generated as { by: string }).by).toBe("human:sato");
  // The entry of the dependency it still has stays as it was.
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {})).toEqual([
    "/requirements/r.md",
  ]);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  expect(await staleKinds(dir, "tasks/u.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("link --meaning-changed is refused with --add alone, with --ack alone, and for a draft (ADR-093)", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/r2.md"),
    baselined(
      doc("Requirement", "Logout", gen("2026-11-01T11:00:00+09:00")),
      "requirements/r2.md",
    ),
  );
  const run1 = (extra: string[]) =>
    cli(dir, ["link", "tasks/t.md", "--by", "human:sato", ...extra]);
  const added = await run1([
    "--add",
    "depends_on=/requirements/r2.md",
    "--meaning-changed",
  ]);
  expect(added.code).not.toBe(0);
  expect(added.err).toContain("--meaning-changed with --add needs --reviewed");
  // With --reviewed: a review that changed the meaning.
  const reviewed = JSON.parse(
    (
      await run1([
        "--add",
        "depends_on=/requirements/r2.md",
        "--reviewed",
        "--meaning-changed",
        "--format",
        "json",
      ])
    ).out,
  );
  expect(reviewed.record).toBe("generated");
  const acked = await run1([
    "--remove",
    "depends_on=/requirements/r.md",
    "--meaning-changed",
    "--ack",
    "requirements/r.md",
  ]);
  expect(acked.code).not.toBe(0);
  expect(acked.err).toContain("--ack is for a record of a review");
  const t = join(dir, "tasks/t.md");
  await writeFile(
    t,
    (await readFile(t, "utf8")).replace(
      "type: Task\n",
      "type: Task\nstatus: draft\n",
    ),
  );
  const draft = await run1([
    "--remove",
    "depends_on=/requirements/r.md",
    "--meaning-changed",
  ]);
  expect(draft.code).not.toBe(0);
  expect(draft.err).toContain("leave out --meaning-changed");
});

// A document's first record takes the dependencies it had before the write
// as written against (ADR-090); not one the write carries over to it.
test("supersede to a new document without a record does not take the dependencies it carries over as reviewed", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "requirements/r2.md"),
    baselined(
      doc("Requirement", "Logout", gen("2026-11-01T11:00:00+09:00")),
      "requirements/r2.md",
    ),
  );
  // Written by hand, against r2 only: no record.
  await writeFile(
    join(dir, "tasks/t2.md"),
    doc("Task", "Build login v2", "depends_on: /requirements/r2.md\n"),
  );
  const out = await cli(dir, [
    "supersede",
    "tasks/t.md",
    "tasks/t2.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(out.code).toBe(0);
  const entries = await seen(dir, "tasks/t2.md");
  // r2: written against; r: carried over, not reviewed.
  expect(Object.keys(entries ?? {})).toEqual(["/requirements/r2.md"]);
  const reasons = JSON.parse(
    (await cli(dir, ["stale", "--format", "json"])).out,
  ).stale.find((d: { path: string }) => d.path === "tasks/t2.md")?.reasons;
  expect(reasons).toContainEqual(
    expect.objectContaining({
      kind: "older-than-dependency",
      dependency: "requirements/r.md",
      since: "never",
    }),
  );
});

// ADR-094: a review records only the dependencies its check covers.
test("a review records no version for a dependency a request left is about, nor for a deprecated one (ADR-094)", async () => {
  const dir = await bundle();
  for (const name of ["r2", "r3"]) {
    await put(
      dir,
      `requirements/${name}.md`,
      baselined(
        doc("Requirement", name, gen("2026-11-01T11:00:00+09:00")),
        `requirements/${name}.md`,
      ),
    );
  }
  for (const name of ["r2", "r3"]) {
    const out = await cli(dir, [
      "link",
      "tasks/t.md",
      "--add",
      `depends_on=/requirements/${name}.md`,
      "--by",
      "human:sato",
      "--write",
    ]);
    expect(out.code).toBe(0);
  }
  // Settles the request about r2 only: r3's is left, so is r3 unreviewed.
  const settled = await cli(dir, [
    "review",
    "tasks/t.md",
    "--because",
    "requirements/r2.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(settled.code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {}).sort()).toEqual([
    "/requirements/r.md",
    "/requirements/r2.md",
  ]);
  // Settling it records r3 then.
  expect((await review(dir, "tasks/t.md")).code).toBe(0);
  expect(Object.keys((await seen(dir, "tasks/t.md")) ?? {}).sort()).toEqual([
    "/requirements/r.md",
    "/requirements/r2.md",
    "/requirements/r3.md",
  ]);

  // r is deprecated and changes; a review of t looks at none of it.
  const reviewed = await entryNow(dir, "tasks/t.md", "requirements/r.md");
  const setStatus = (status: string) =>
    cli(dir, [
      "set",
      "requirements/r.md",
      "--set",
      `status=${status}`,
      "--by",
      "human:sato",
      "--write",
    ]);
  expect((await setStatus("deprecated")).code).toBe(0);
  expect((await retitle(dir, "requirements/r.md", "Login v2")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([]);
  // Edited by hand, so the review records new content (content_sha256).
  await writeFile(
    join(dir, "tasks/t.md"),
    `${await readFile(join(dir, "tasks/t.md"), "utf8")}\nMore.\n`,
  );
  expect(
    (
      await review(
        dir,
        "tasks/t.md",
        "requirements/r2.md",
        "requirements/r3.md",
      )
    ).code,
  ).toBe(0);
  // Its entry is kept as an edit keeps it: the version it was reviewed
  // against stays, and its of follows the content.
  const kept = (await seen(dir, "tasks/t.md"))?.["/requirements/r.md"];
  expect(kept).toMatchObject({ by: reviewed?.by, at: reviewed?.at });
  expect(kept?.of).toBe(ownOf(await fmOf(dir, "tasks/t.md")) ?? undefined);
  // Brought back, its change shows.
  expect((await setStatus("stable")).code).toBe(0);
  expect(await staleKinds(dir, "tasks/t.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("a new document is written against a deprecated dependency too (ADR-094)", async () => {
  const dir = await bundle();
  const out = await cli(dir, [
    "set",
    "requirements/r.md",
    "--set",
    "status=deprecated",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(out.code).toBe(0);
  const made = await cli(dir, [
    "new",
    "tasks/n.md",
    "--type",
    "Task",
    "--title",
    "N",
    "--set",
    "depends_on=/requirements/r.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(made.code).toBe(0);
  expect((await seen(dir, "tasks/n.md"))?.["/requirements/r.md"]).toEqual(
    await entryNow(dir, "tasks/n.md", "requirements/r.md"),
  );
});

test("a review records a dependency it reviewed itself, though a request about it is left (ADR-094)", async () => {
  const dir = await bundle();
  const t = join(dir, "tasks/t.md");
  // No entry for r, and a request about it left.
  await writeFile(
    t,
    (await readFile(t, "utf8"))
      .replace(/^dependency_versions:\n( {2}.*\n)+/m, "")
      .replace(
        "\n---\n",
        "\nreview_requested:\n  - { by: adaptrace/link, at: 2026-11-05T10:00:00Z, because: /requirements/r.md }\n---\n",
      ),
  );
  const b = await loadBundle(dir);
  const fm = b.concepts.get("tasks/t.md")?.frontmatter ?? {};
  // A review leaves it out; assess's, which judged it, records it.
  expect(nextSeen(fm, "tasks/t.md", b, { kind: "review" })).toEqual({});
  expect(
    Object.keys(
      nextSeen(fm, "tasks/t.md", b, {
        kind: "review",
        also: ["requirements/r.md"],
      }),
    ),
  ).toEqual(["/requirements/r.md"]);
});

// ADR-102: a document getting its first version gives the documents that
// depend on it, recorded and with no entry for it, that version.
test("stamp gives a recorded dependent with no entry the first version of its dependency, whatever the order (ADR-103)", async () => {
  const dir = await bundle();
  await hand(dir, "decisions/h.md", doc("Decision", "H", ""));
  await put(
    dir,
    "tasks/a.md",
    doc("Task", "A", "depends_on: /decisions/h.md\n"),
  );
  // Not recorded: it takes its dependencies when it is first recorded.
  await put(
    dir,
    "tasks/b.md",
    doc("Task", "B", "depends_on: /decisions/h.md\n"),
  );
  const first = await cli(dir, [
    "stamp",
    "tasks/a.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-10T10:00:00+09:00",
    "--write",
  ]);
  expect(first.code).toBe(0);
  expect(await seen(dir, "tasks/a.md")).toBeUndefined();
  const generated = (await fmOf(dir, "tasks/a.md")).generated;
  const r = await cli(dir, [
    "stamp",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-11T10:00:00+09:00",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(r.out).toContain(
    "1 document recorded with the hash of the content; 1 dependent takes its first version",
  );
  expect(r.out).toContain(
    "tasks/a.md  dependency_versions: takes the first version of decisions/h.md  (written)",
  );
  expect(await seen(dir, "tasks/a.md")).toEqual({
    "/decisions/h.md": await entryNow(dir, "tasks/a.md", "decisions/h.md"),
  });
  const a = await fmOf(dir, "tasks/a.md");
  // Only the entry and modified: no change of meaning.
  expect(a.generated).toEqual(generated);
  expect(a.modified).toEqual({
    by: "human:sato",
    at: "2026-11-11T10:00:00+09:00",
  });
  expect(await seen(dir, "tasks/b.md")).toBeUndefined();
  expect(await staleKinds(dir, "tasks/a.md")).toEqual([]);
  expect(validate(await loadBundle(dir))).toEqual([]);
});

test("stamp leaves an entry a dependent has for a document getting its first version (ADR-103)", async () => {
  const dir = await bundle();
  await hand(dir, "decisions/h.md", doc("Decision", "H", ""));
  const kept = { by: "human:kato", at: "2026-11-01T10:00:00+09:00" };
  await put(
    dir,
    "tasks/a.md",
    withEntries(
      doc(
        "Task",
        "A",
        `depends_on: /decisions/h.md\n${gen("2026-11-02T10:00:00+09:00")}`,
      ),
      { "/decisions/h.md": kept },
    ),
  );
  const before = await readFile(join(dir, "tasks/a.md"), "utf8");
  const r = await cli(dir, [
    "stamp",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--format",
    "json",
    "--write",
  ]);
  expect(r.code).toBe(0);
  expect(
    (JSON.parse(r.out) as { changes: { path: string }[] }).changes.map(
      (c) => c.path,
    ),
  ).toEqual(["decisions/h.md"]);
  expect(await readFile(join(dir, "tasks/a.md"), "utf8")).toBe(before);
});

test("a dependent recorded in the same stamp as its dependency's first version takes it (ADR-103)", async () => {
  const dir = await bundle();
  await hand(dir, "decisions/h.md", doc("Decision", "H", ""));
  await put(
    dir,
    "tasks/a.md",
    doc("Task", "A", "depends_on: /decisions/h.md\n"),
  );
  expect(
    (
      await cli(dir, [
        "stamp",
        "tasks/a.md",
        "--by",
        "human:sato",
        "--at",
        "2026-11-10T10:00:00+09:00",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const path = join(dir, "tasks/a.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nMore.\n`);
  const r = await cli(dir, [
    "stamp",
    "tasks/a.md",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-11T10:00:00+09:00",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await seen(dir, "tasks/a.md")).toEqual({
    "/decisions/h.md": await entryNow(dir, "tasks/a.md", "decisions/h.md"),
  });
  expect(await staleKinds(dir, "tasks/a.md")).toEqual([]);
});

test("a first version is not given for a dependency with a request open, nor over an entry not read (ADR-103)", async () => {
  const dir = await bundle();
  // x: a request open on a because x; z: no record.
  await hand(dir, "decisions/x.md", doc("Decision", "X", ""));
  await hand(dir, "decisions/z.md", doc("Decision", "Z", ""));
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on:\n  - /decisions/x.md\n  - /decisions/z.md\n${gen("2026-11-02T10:00:00+09:00")}review_requested:\n  - { by: human:sato, at: 2026-11-03T10:00:00+09:00, because: /decisions/x.md }\n`,
    ),
  );
  // An entry this version does not read (an extra key) stays.
  const path = join(dir, "tasks/a.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "\ngenerated:",
      "\ndependency_versions:\n  /requirements/r.md: { by: human:sato, at: 2026-11-01T10:00:00+09:00, note: checked }\ngenerated:",
    ),
  );
  for (const d of ["decisions/x.md", "decisions/z.md"]) {
    const r = await cli(dir, [
      "stamp",
      d,
      "--by",
      "human:sato",
      "--at",
      "2026-11-10T10:00:00+09:00",
      "--write",
    ]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  }
  const entries = (await fmOf(dir, "tasks/a.md"))[SEEN_KEY] as Record<
    string,
    unknown
  >;
  expect(Object.keys(entries).sort()).toEqual([
    "/decisions/z.md",
    "/requirements/r.md",
  ]);
  expect(entries["/requirements/r.md"]).toEqual({
    by: "human:sato",
    at: "2026-11-01T10:00:00+09:00",
    note: "checked",
  });
});

test("a first version leaves an entry not read for it, and a dependent that does not follow the rules (ADR-103)", async () => {
  const dir = await bundle();
  await hand(dir, "decisions/h.md", doc("Decision", "H", ""));
  const kept =
    "dependency_versions:\n  /decisions/h.md: { by: human:kato, at: 2026-11-01T10:00:00+09:00, note: kept }\n";
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on: /decisions/h.md\n${gen("2026-11-02T10:00:00+09:00")}`,
    ),
  );
  const a = join(dir, "tasks/a.md");
  await writeFile(
    a,
    (await readFile(a, "utf8")).replace("\ngenerated:", `\n${kept}generated:`),
  );
  // A verified with a date only: the entry check leaves it to migrate.
  await put(
    dir,
    "tasks/b.md",
    doc(
      "Task",
      "B",
      `depends_on: /decisions/h.md\n${gen("2026-11-02T10:00:00+09:00")}`,
    ),
  );
  const b = join(dir, "tasks/b.md");
  await writeFile(
    b,
    (await readFile(b, "utf8")).replace(
      "\ngenerated:",
      "\nverified: [{ by: human:kato, at: 2026-11-03 }]\ngenerated:",
    ),
  );
  const before = {
    a: await readFile(a, "utf8"),
    b: await readFile(b, "utf8"),
  };
  const r = await cli(dir, [
    "stamp",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await readFile(a, "utf8")).toBe(before.a);
  expect(await readFile(b, "utf8")).toBe(before.b);
});

test("a write that changes the content or tells a change of meaning gives no first version: the dependents stay to be reviewed (ADR-103)", async () => {
  const dir = await bundle();
  const recorded = gen("2026-11-02T10:00:00+09:00");
  await put(
    dir,
    "decisions/old.md",
    doc("Decision", "Old", gen("2026-11-01T10:00:00+09:00")),
  );
  // supersede: the new one, written by hand, gets supersedes and a
  // generated, a change its dependent did not see.
  await put(dir, "decisions/new.md", doc("Decision", "New", ""));
  await put(
    dir,
    "tasks/w.md",
    doc("Task", "W", `depends_on: /decisions/new.md\n${recorded}`),
  );
  // review --meaning-changed: a change of meaning, told.
  // Written by hand with no content_sha256: as it was, but told changed.
  await writeFile(join(dir, "decisions/m.md"), doc("Decision", "M", ""));
  await put(
    dir,
    "tasks/u.md",
    doc("Task", "U", `depends_on: /decisions/m.md\n${recorded}`),
  );
  // set: a new title.
  await put(dir, "decisions/s.md", doc("Decision", "S", ""));
  await put(
    dir,
    "tasks/v.md",
    doc("Task", "V", `depends_on: /decisions/s.md\n${recorded}`),
  );
  for (const args of [
    ["supersede", "decisions/old.md", "decisions/new.md"],
    ["review", "decisions/m.md", "--meaning-changed"],
    ["set", "decisions/s.md", "--set", "title=S2"],
  ]) {
    const r = await cli(dir, [...args, "--by", "human:sato", "--write"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  }
  for (const t of ["tasks/w.md", "tasks/u.md", "tasks/v.md"]) {
    expect(await seen(dir, t)).toBeUndefined();
    expect(await staleKinds(dir, t)).toEqual(["older-than-dependency"]);
  }
});

test("stamp of a content changed since its content_sha256 gives no first version (ADR-103)", async () => {
  const dir = await bundle();
  await put(dir, "decisions/h.md", doc("Decision", "H", ""));
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on: /decisions/h.md\n${gen("2026-11-02T10:00:00+09:00")}`,
    ),
  );
  // h has content_sha256 (put writes it) and no record; then it is edited.
  const h = join(dir, "decisions/h.md");
  await writeFile(h, `${await readFile(h, "utf8")}\nChanged.\n`);
  const r = await cli(dir, [
    "stamp",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.code).toBe(0);
  expect(await seen(dir, "tasks/a.md")).toBeUndefined();
  expect(await staleKinds(dir, "tasks/a.md")).toEqual([
    "older-than-dependency",
  ]);
});

test("stamp after link wrote a request in a document with no record gives no first version (ADR-103)", async () => {
  const dir = await bundle();
  // h has content_sha256 and no record, as link takes it.
  await put(dir, "decisions/h.md", doc("Decision", "H", ""));
  await put(dir, "decisions/x.md", doc("Decision", "X", ""));
  await put(
    dir,
    "tasks/a.md",
    doc(
      "Task",
      "A",
      `depends_on: /decisions/h.md\n${gen("2026-11-02T10:00:00+09:00")}`,
    ),
  );
  // link writes a review request in h and its content_sha256: a change of
  // h that a did not see.
  const l = await cli(dir, [
    "link",
    "decisions/h.md",
    "--add",
    "depends_on=/decisions/x.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(l.code).toBe(0);
  const r = await cli(dir, [
    "stamp",
    "decisions/h.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(await seen(dir, "tasks/a.md")).toBeUndefined();
  expect(await staleKinds(dir, "tasks/a.md")).toEqual([
    "older-than-dependency",
  ]);
});
