import { expect, spyOn, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { driftIssues, missingDateIssues } from "../src/drift";
import { migrateDates } from "../src/migrate";

const DOC = (fm: string, body: string) =>
  `---\ntype: Requirement\ntitle: A\n${fm}---\n\n# A\n\n${body}\n`;
const GENERATED =
  "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n";

// A git repository with a bundle, and helpers to change and commit it.
async function repo() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-dates-"));
  const bundle = join(dir, ".adaptrace");
  await mkdir(join(bundle, "req"), { recursive: true });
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
  git("init", "-q", "--template=");
  const write = (path: string, text: string) =>
    writeFile(join(bundle, path), text);
  const commit = (date = "2026-10-05T09:00:00+09:00") => {
    git("add", "-A");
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
        "commit",
        "-q",
        "-m",
        "c",
      ],
      {
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: date,
          GIT_COMMITTER_DATE: date,
        },
      },
    );
  };
  const drift = async () =>
    driftIssues(await loadBundle(bundle)).map((i) => i.file);
  return { dir, bundle, write, commit, drift };
}

test("a body changed without a new generated or verified is reported", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    expect(await r.drift()).toEqual([]);
    // Uncommitted, then committed: both reported.
    await r.write("req/a.md", DOC(GENERATED, "two"));
    expect(await r.drift()).toEqual(["req/a.md"]);
    r.commit();
    expect(await r.drift()).toEqual(["req/a.md"]);
    // With a new generated, or a new verified, it is not.
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\n",
        "three",
      ),
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\nverified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n",
        "four",
      ),
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
    // A change of a key outside the content (state) is no content change.
    const DATES =
      "generated: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\nverified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n";
    await r.write("req/a.md", DOC(`state: done\n${DATES}`, "four"));
    r.commit();
    expect(await r.drift()).toEqual([]);
    // A dependency added is a content change (ADR-063).
    await r.write(
      "req/a.md",
      DOC(`state: done\ndepends_on: /req/b.md\n${DATES}`, "four"),
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the review found cases: a deleted first line, a YAML line, a frontmatter-only edit", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      `---\ntype: Requirement\ntitle: A\n${GENERATED}---\nfirst\nsecond\n`,
    );
    r.commit();
    // Deleting the body's first line, right after "---".
    await r.write(
      "req/a.md",
      `---\ntype: Requirement\ntitle: A\n${GENERATED}---\nsecond\n`,
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
    r.commit();
    // A body line that looks like a record (in a YAML example) is still body.
    await r.write("req/b.md", DOC(GENERATED, "```yaml\n  at: 2026-01-01\n```"));
    r.commit();
    await r.write("req/b.md", DOC(GENERATED, "```yaml\n  at: 2026-02-02\n```"));
    r.commit();
    // An uncommitted frontmatter-only edit does not hide the last commit.
    await r.write(
      "req/b.md",
      DOC(`state: done\n${GENERATED}`, "```yaml\n  at: 2026-02-02\n```"),
    );
    expect(await r.drift()).toEqual(["req/a.md", "req/b.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("signature lines in git log do not stop the check", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    await r.write("req/a.md", DOC(GENERATED, "two"));
    r.commit();
    Bun.spawnSync(["git", "-C", r.dir, "config", "log.showSignature", "true"]);
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("git's diff settings and an empty repository do not change the result", async () => {
  const r = await repo();
  try {
    // No commit yet: nothing to compare, and no warning.
    await r.write("req/a.md", DOC(GENERATED, "one"));
    expect(driftIssues(await loadBundle(r.bundle))).toEqual([]);
    r.commit();
    await r.write("req/a.md", DOC(`state: done\n${GENERATED}`, "two"));
    r.commit();
    Bun.spawnSync(["git", "-C", r.dir, "config", "diff.interHunkContext", "3"]);
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a newer generated.at counts even below a newer verified.at", async () => {
  const r = await repo();
  try {
    const fm = (generated: string) =>
      `generated: { by: human:a, at: ${generated} }\nverified: { by: human:a, at: 2026-11-20T10:00:00+09:00 }\n`;
    await r.write("req/a.md", DOC(fm("2026-11-01T10:00:00+09:00"), "one"));
    r.commit();
    await r.write("req/a.md", DOC(fm("2026-11-15T10:00:00+09:00"), "two"));
    r.commit();
    expect(await r.drift()).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a rename keeps the history, and an old verified is no record", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    // Renamed and changed in one commit, without a new date.
    Bun.spawnSync([
      "git",
      "-C",
      r.dir,
      "mv",
      ".adaptrace/req/a.md",
      ".adaptrace/req/b.md",
    ]);
    await r.write("req/b.md", DOC(GENERATED, "two"));
    r.commit();
    expect(await r.drift()).toEqual(["req/b.md"]);
    // A verified older than the content does not settle it.
    await r.write(
      "req/b.md",
      DOC(
        `${GENERATED}verified: { by: human:x, at: 2020-01-01T00:00:00Z }\n`,
        "three",
      ),
    );
    r.commit();
    expect(await r.drift()).toEqual(["req/b.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a shallow clone says the check was not made", async () => {
  const r = await repo();
  const clone = await mkdtemp(join(tmpdir(), "adaptrace-shallow-"));
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    await r.write("req/a.md", DOC(GENERATED, "two"));
    r.commit();
    await rm(clone, { recursive: true, force: true });
    Bun.spawnSync([
      "git",
      "clone",
      "-q",
      "--depth",
      "1",
      `file://${r.dir}`,
      clone,
    ]);
    const issues = driftIssues(await loadBundle(join(clone, ".adaptrace")));
    expect(issues.map((i) => i.code)).toEqual(["stale-generated-skipped"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
    await rm(clone, { recursive: true, force: true });
  }
});

test("a record is a newer date, not any change to its lines", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC("generated: { by: human:a, at: 2026-11-01T10:00:00+09:00 }\n", "one"),
    );
    r.commit();
    // A new by with the same at, and a body change: not dated.
    await r.write(
      "req/a.md",
      DOC("generated: { by: human:b, at: 2026-11-01T10:00:00+09:00 }\n", "two"),
    );
    r.commit();
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates keeps the other fields of generated", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC("generated:\n  by: agent:x\n  model: m1\n", "one"),
    );
    r.commit("2026-10-05T09:00:00+09:00");
    const plan = migrateDates(await loadBundle(r.bundle));
    expect(plan.changes[0]?.text).toContain("model: m1");
    expect(plan.changes[0]?.text).toContain("2026-10-05T09:00:00+09:00");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a Japanese key's change is not taken for a record", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(`${GENERATED}担当: 佐藤\n`, "one"));
    r.commit();
    await r.write("req/a.md", DOC(`${GENERATED}担当: 田中\n`, "two"));
    r.commit();
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a fix in the working tree, and a later frontmatter-only commit", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    await r.write("req/a.md", DOC(GENERATED, "two"));
    r.commit();
    expect(await r.drift()).toEqual(["req/a.md"]);
    // A frontmatter-only commit after it does not hide it.
    await r.write("req/a.md", DOC(`state: done\n${GENERATED}`, "two"));
    r.commit();
    expect(await r.drift()).toEqual(["req/a.md"]);
    // A new generated in the working tree settles it, before the commit.
    await r.write(
      "req/a.md",
      DOC(
        "state: done\ngenerated: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\n",
        "two",
      ),
    );
    expect(await r.drift()).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates refuses outside git and in a shallow clone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC("", "one"));
    expect(migrateDates(await loadBundle(dir)).refused).toContain(
      "not a git repository",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const r = await repo();
  const clone = await mkdtemp(join(tmpdir(), "adaptrace-shallow-"));
  try {
    await r.write("req/a.md", DOC("", "one"));
    r.commit();
    await r.write("req/b.md", DOC("", "one"));
    r.commit();
    await rm(clone, { recursive: true, force: true });
    Bun.spawnSync([
      "git",
      "clone",
      "-q",
      "--depth",
      "1",
      `file://${r.dir}`,
      clone,
    ]);
    expect(
      migrateDates(await loadBundle(join(clone, ".adaptrace"))).refused,
    ).toContain("shallow clone");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
    await rm(clone, { recursive: true, force: true });
  }
});

test("outside git, nothing is reported", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC(GENERATED, "one"));
    expect(driftIssues(await loadBundle(dir))).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate-dates writes the last commit date into undated documents", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("", "one"));
    await r.write("req/b.md", DOC(GENERATED, "one"));
    r.commit("2026-10-05T09:00:00+09:00");
    // generated without at: no date either. verified only: has a date.
    await r.write("req/d.md", DOC("generated: { by: human:sato }\n", "one"));
    await r.write(
      "req/e.md",
      DOC(
        "verified: { by: human:sato, at: 2026-10-01T10:00:00+09:00 }\n",
        "one",
      ),
    );
    await r.write("req/f.md", DOC("", "one"));
    r.commit("2026-10-05T09:00:00+09:00");
    await r.write("req/c.md", DOC("", "new"));
    // Committed, then changed: the last commit's date would be too old.
    await r.write("req/f.md", DOC("", "changed"));
    const before = await loadBundle(r.bundle);
    // Only verified: no date for the content either (ADR-029).
    expect(missingDateIssues(before).map((i) => i.file)).toEqual([
      "req/a.md",
      "req/c.md",
      "req/d.md",
      "req/e.md",
      "req/f.md",
    ]);
    const plan = migrateDates(before);
    // d keeps its by; e takes its last commit, as the last update did. b
    // has generated, and gets created and modified only.
    expect(plan.changes.map((c) => [c.path, c.at])).toEqual([
      ["req/a.md", "2026-10-05T09:00:00+09:00"],
      ["req/b.md", null],
      ["req/d.md", "2026-10-05T09:00:00+09:00"],
      ["req/e.md", "2026-10-05T09:00:00+09:00"],
    ]);
    expect(plan.changes[2]?.text).toContain(
      "generated: { by: human:sato, at: 2026-10-05T09:00:00+09:00 }",
    );
    expect(plan.uncommitted).toEqual(["req/c.md", "req/f.md"]);
    expect(plan.unreadable).toEqual([]);
    const log = spyOn(console, "log").mockImplementation(() => {});
    expect(await run(["migrate-dates", r.bundle])).toBe(0);
    expect(String(log.mock.calls[0]?.[0])).toContain("not written");
    expect(await readFile(join(r.bundle, "req/a.md"), "utf8")).not.toContain(
      "generated",
    );
    expect(await run(["migrate-dates", r.bundle, "--write"])).toBe(0);
    log.mockRestore();
    expect(await readFile(join(r.bundle, "req/a.md"), "utf8")).toContain(
      "created: { by: process:git, at: 2026-10-05T09:00:00+09:00 }\nmodified: { by: process:git, at: 2026-10-05T09:00:00+09:00 }\ngenerated: { by: process:git, at: 2026-10-05T09:00:00+09:00 }\n",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates writes created from the first commit and modified as generated", async () => {
  const r = await repo();
  try {
    // Committed before its generated: created is the first commit.
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\n",
        "one",
      ),
    );
    // Written before it was committed: created is not after generated.
    await r.write(
      "req/b.md",
      DOC(
        "generated: { by: human:sato, at: 2026-09-01T09:00:00+09:00 }\n",
        "one",
      ),
    );
    // created there: kept; modified added.
    await r.write(
      "req/c.md",
      DOC(
        "created: { by: human:ito, at: 2026-08-01T09:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\n",
        "one",
      ),
    );
    // Reviewed after its content changed: modified is the review.
    await r.write(
      "req/f.md",
      DOC(
        "generated: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\nverified:\n  - { by: human:ito, at: 2026-10-11T09:00:00+09:00 }\n  - { by: human:kato, at: 2026-10-01T09:00:00+09:00 }\n",
        "one",
      ),
    );
    // Only the legacy timestamp: no by to copy, fixed by hand.
    await r.write(
      "req/d.md",
      DOC("timestamp: 2026-10-10T09:00:00+09:00\n", "one"),
    );
    r.commit("2026-10-05T09:00:00+09:00");
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\n",
        "two",
      ),
    );
    r.commit("2026-10-10T09:00:00+09:00");
    // Never committed: created is its generated.
    await r.write(
      "req/e.md",
      DOC(
        "generated: { by: human:sato, at: 2026-10-12T09:00:00+09:00 }\n",
        "one",
      ),
    );
    const plan = migrateDates(await loadBundle(r.bundle));
    expect(
      plan.changes.map((c) => [c.path, c.at, c.created, c.modified]),
    ).toEqual([
      [
        "req/a.md",
        null,
        "2026-10-05T09:00:00+09:00",
        "2026-10-10T09:00:00+09:00",
      ],
      [
        "req/b.md",
        null,
        "2026-09-01T09:00:00+09:00",
        "2026-09-01T09:00:00+09:00",
      ],
      ["req/c.md", null, null, "2026-10-10T09:00:00+09:00"],
      [
        "req/e.md",
        null,
        "2026-10-12T09:00:00+09:00",
        "2026-10-12T09:00:00+09:00",
      ],
      [
        "req/f.md",
        null,
        "2026-10-05T09:00:00+09:00",
        "2026-10-11T09:00:00+09:00",
      ],
    ]);
    expect(plan.changes[4]?.text).toContain(
      "modified: { by: human:ito, at: 2026-10-11T09:00:00+09:00 }",
    );
    expect(plan.timestampOnly).toEqual(["req/d.md"]);
    expect(plan.unreadable).toEqual([]);
    expect(plan.changes[0]?.text).toContain(
      "created: { by: process:git, at: 2026-10-05T09:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\n",
    );
    expect(plan.changes[1]?.text).toContain(
      "created: { by: human:sato, at: 2026-09-01T09:00:00+09:00 }",
    );
    expect(plan.changes[2]?.text).toContain(
      "created: { by: human:ito, at: 2026-08-01T09:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-10-10T09:00:00+09:00 }\ngenerated:",
    );
    // Once written, nothing is left to do.
    for (const c of plan.changes) {
      await writeFile(join(r.bundle, c.path), c.text);
    }
    await rm(join(r.bundle, "req/d.md"));
    expect(migrateDates(await loadBundle(r.bundle)).nothingMissing).toBe(true);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates dates a renamed document from the rename, and needs no git for created and modified", async () => {
  const r = await repo();
  try {
    const gen =
      "generated: { by: human:sato, at: 2026-10-20T09:00:00+09:00 }\n";
    await r.write("req/old.md", DOC(gen, "one"));
    r.commit("2026-10-01T09:00:00+09:00");
    await rename(join(r.bundle, "req/old.md"), join(r.bundle, "req/new.md"));
    r.commit("2026-10-05T09:00:00+09:00");
    const plan = migrateDates(await loadBundle(r.bundle));
    expect(plan.changes.map((c) => [c.path, c.created])).toEqual([
      ["req/new.md", "2026-10-05T09:00:00+09:00"],
    ]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC(GENERATED, "one"));
    // An empty by is no by to copy.
    await writeFile(
      join(dir, "req/b.md"),
      DOC("generated: { by: '', at: 2026-11-01T10:00:00+09:00 }\n", "one"),
    );
    const plan = migrateDates(await loadBundle(dir));
    expect(plan.refused).toBeNull();
    expect(plan.changes.map((c) => [c.path, c.created, c.modified])).toEqual([
      ["req/a.md", "2026-11-01T10:00:00+09:00", "2026-11-01T10:00:00+09:00"],
    ]);
    expect(plan.unreadable).toEqual(["req/b.md"]);
    // Without generated, there is no date to take outside git.
    await writeFile(join(dir, "req/c.md"), DOC("", "one"));
    expect(migrateDates(await loadBundle(dir)).refused).toContain(
      "not a git repository",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("blank lines around the body are no body change for stale-generated", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      `---\ntype: Requirement\ntitle: A\n${GENERATED}---\n# A\n\n    code\n`,
    );
    r.commit();
    // Blank lines before and spaces after: the same body.
    await r.write(
      "req/a.md",
      `---\ntype: Requirement\ntitle: A\n${GENERATED}---\n\n\n# A\n\n    code   \n\n`,
    );
    expect(await r.drift()).toEqual([]);
    r.commit();
    // The indent of a line is content.
    await r.write(
      "req/a.md",
      `---\ntype: Requirement\ntitle: A\n${GENERATED}---\n# A\n\ncode\n`,
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated counts the title, dependency keys and sources, but not a dependency moved with a review request", async () => {
  const r = await repo();
  const A = (fm: string, title = "A") =>
    `---\ntype: Requirement\ntitle: ${title}\n${fm}${GENERATED}---\n\n# A\n\none\n`;
  const message = async () =>
    driftIssues(await loadBundle(r.bundle)).map((i) => i.message);
  try {
    await r.write(
      "req/a.md",
      A(
        "depends_on: [/req/b.md, /req/c.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n",
      ),
    );
    r.commit();
    // The same documents in another order and another way of writing, and
    // a new SHA-256 (a record of a review, ADR-022): no content change.
    await r.write(
      "req/a.md",
      A(
        "depends_on:\n  - c.md\n  - /req/b.md\nsources:\n  - { resource: /spec.pdf, sha256: bb }\n",
      ),
    );
    expect(await r.drift()).toEqual([]);
    // The title, a source and a dependency: each named in the message.
    await r.write(
      "req/a.md",
      A(
        "depends_on: [/req/b.md]\nsources:\n  - { resource: /other.pdf }\n",
        "A2",
      ),
    );
    expect(await message()).toEqual([
      "the content (title, depends_on, sources) changed in uncommitted changes without a new generated or verified: the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources), adaptrace link (dependency keys) or adaptrace supersede (supersedes), or record it with adaptrace stamp (generated)",
    ]);
    // A dependency moved with a new review request (supersede): not counted
    // (ADR-066). The title changed with it still is.
    // req/d.md supersedes req/c.md.
    await r.write(
      "req/d.md",
      `---\ntype: Requirement\ntitle: D\nsupersedes: c.md\n${GENERATED}---\n`,
    );
    const REQUEST =
      "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/d.md }\n";
    const BASE =
      "depends_on: [/req/b.md, /req/c.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n";
    await r.write(
      "req/a.md",
      A(
        `depends_on: [/req/b.md, /req/d.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n${REQUEST}`,
      ),
    );
    expect(await r.drift()).toEqual([]);
    await r.write(
      "req/a.md",
      A(
        `depends_on: [/req/b.md, /req/d.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n${REQUEST}`,
        "A2",
      ),
    );
    expect(await message()).toEqual([
      "the content (title) changed in uncommitted changes without a new generated or verified: the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources), adaptrace link (dependency keys) or adaptrace supersede (supersedes), or record it with adaptrace stamp (generated)",
    ]);
    // A dependency changed by hand later, with the request already there,
    // is counted.
    await r.write(
      "req/a.md",
      A(
        `depends_on: [/req/b.md, /req/d.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n${REQUEST}`,
      ),
    );
    r.commit();
    await r.write("req/a.md", A(`${BASE}${REQUEST}`));
    expect(await r.drift()).toEqual(["req/a.md"]);
    // A person's request does not excuse a dependency changed with it, even
    // shaped like a relinking (c -> d), where supersede's request does.
    const SEEN =
      "verified: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }\n";
    await r.write("req/a.md", A(`${BASE}${SEEN}`));
    r.commit();
    const RELINKED =
      "depends_on: [/req/b.md, /req/d.md]\nsources:\n  - { resource: /spec.pdf, sha256: aa }\n";
    await r.write(
      "req/a.md",
      A(
        `${RELINKED}${SEEN}review_requested:\n  - { by: human:sato, at: 2026-11-05T10:00:00+09:00, because: /req/d.md }\n`,
      ),
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
    await r.write("req/a.md", A(`${RELINKED}${SEEN}${REQUEST}`));
    expect(await r.drift()).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated: a second supersede onto the same document, and a moved document's relative dependencies", async () => {
  const r = await repo();
  try {
    // req/new.md supersedes req/old1.md and req/old2.md.
    await r.write(
      "req/new.md",
      `---\ntype: Requirement\ntitle: N\nsupersedes: [old1.md, old2.md]\n${GENERATED}---\n`,
    );
    await r.write("req/b.md", DOC(GENERATED, "b"));
    await r.write(
      "req/a.md",
      DOC(`depends_on: [/req/old1.md, /req/old2.md]\n${GENERATED}`, "one"),
    );
    r.commit();
    const REQUEST =
      "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/new.md }\n";
    // The first supersede: old1 -> new, with a request.
    await r.write(
      "req/a.md",
      DOC(
        `depends_on: [/req/new.md, /req/old2.md]\n${GENERATED}${REQUEST}`,
        "one",
      ),
    );
    r.commit();
    // The second: old2 dropped, new already there, no request added.
    await r.write(
      "req/a.md",
      DOC(`depends_on: [/req/new.md]\n${GENERATED}${REQUEST}`, "one"),
    );
    expect(await r.drift()).toEqual([]);
    r.commit();
    expect(await r.drift()).toEqual([]);
    // Two supersedes onto two documents in one change: each request
    // explains its own relinking.
    await r.write(
      "req/n1.md",
      `---\ntype: Requirement\ntitle: N1\nsupersedes: o1.md\n${GENERATED}---\n`,
    );
    await r.write(
      "req/n2.md",
      `---\ntype: Requirement\ntitle: N2\nsupersedes: o2.md\n${GENERATED}---\n`,
    );
    await r.write(
      "req/e.md",
      DOC(`depends_on: [/req/o1.md, /req/o2.md]\n${GENERATED}`, "e"),
    );
    r.commit();
    await r.write(
      "req/e.md",
      DOC(
        `depends_on: [/req/n1.md, /req/n2.md]\n${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/n1.md }\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/n2.md }\n`,
        "e",
      ),
    );
    expect(await r.drift()).toEqual([]);
    r.commit();
    // Moved, with its relative dependency written from the new place: the
    // same document, so no change.
    await r.write("req/b2.md", DOC(`depends_on: b.md\n${GENERATED}`, "x"));
    r.commit();
    await mkdir(join(r.bundle, "req/sub"), { recursive: true });
    await rm(join(r.bundle, "req/b2.md"));
    await r.write(
      "req/sub/b2.md",
      DOC(`depends_on: ../b.md\n${GENERATED}`, "x"),
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated: a dependency only added with a request, and a move not committed yet", async () => {
  const r = await repo();
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", "-C", r.dir, ...args], {
      stdout: "ignore",
      stderr: "ignore",
    });
  try {
    await r.write(
      "req/new.md",
      `---\ntype: Requirement\ntitle: N\nsupersedes: old.md\n${GENERATED}---\n`,
    );
    const REQUEST =
      "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/new.md }\n";
    await r.write(
      "req/a.md",
      DOC(`depends_on: /req/new.md\n${GENERATED}${REQUEST}`, "one"),
    );
    r.commit();
    // The request's document added by hand to another key: removes nothing,
    // so it is no relinking.
    await r.write(
      "req/a.md",
      DOC(
        `depends_on: /req/new.md\nderived_from: /req/new.md\n${GENERATED}${REQUEST}`,
        "one",
      ),
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
    // changes is not a key supersede relinks: a hand change of it, shaped
    // like a relinking, is reported.
    // Added with a record first, so only the change below can be reported.
    const SEEN =
      "verified: { by: human:sato, at: 2026-11-08T10:00:00+09:00 }\n";
    await r.write(
      "req/a.md",
      DOC(
        `depends_on: /req/new.md\nchanges: /req/old.md\n${GENERATED}${SEEN}${REQUEST}`,
        "one",
      ),
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
    await r.write(
      "req/a.md",
      DOC(
        `depends_on: /req/new.md\nchanges: /req/new.md\n${GENERATED}${SEEN}${REQUEST}`,
        "one",
      ),
    );
    expect(await r.drift()).toEqual(["req/a.md"]);
    // Settled with a new generated, so a.md has nothing left to report.
    await r.write(
      "req/a.md",
      DOC(
        `depends_on: /req/new.md\ngenerated: { by: human:sato, at: 2026-11-09T10:00:00+09:00 }\n${REQUEST}`,
        "one",
      ),
    );
    // A body changed without a record, committed, then moved with git mv
    // and not committed: still reported at the new path.
    await r.write("req/b.md", DOC(GENERATED, "one"));
    r.commit();
    await r.write("req/b.md", DOC(GENERATED, "two"));
    r.commit();
    await mkdir(join(r.bundle, "req/sub"), { recursive: true });
    git("mv", ".adaptrace/req/b.md", ".adaptrace/req/sub/b.md");
    expect(await r.drift()).toEqual(["req/sub/b.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated: a superseded document moved after the relinking", async () => {
  const r = await repo();
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", "-C", r.dir, ...args], {
      stdout: "ignore",
      stderr: "ignore",
    });
  try {
    await r.write("req/a.md", DOC(GENERATED, "a"));
    await r.write(
      "req/b.md",
      `---\ntype: Requirement\ntitle: B\nsupersedes: /req/a.md\n${GENERATED}---\n`,
    );
    await r.write("req/d.md", DOC(`depends_on: /req/a.md\n${GENERATED}`, "d"));
    r.commit();
    // supersede a -> b, committed.
    await r.write(
      "req/d.md",
      DOC(
        `depends_on: /req/b.md\n${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-05T10:00:00+09:00, because: /req/b.md }\n`,
        "d",
      ),
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
    // a.md moved later, and b's supersedes follows it: the past relinking
    // is still one.
    git("mv", ".adaptrace/req/a.md", ".adaptrace/req/a-old.md");
    await r.write(
      "req/b.md",
      `---\ntype: Requirement\ntitle: B\nsupersedes: /req/a-old.md\n${GENERATED}verified: { by: human:sato, at: 2026-11-06T10:00:00+09:00 }\n---\n`,
    );
    r.commit();
    expect(await r.drift()).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated with diff.relative set in git", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "one"));
    r.commit();
    await r.write("req/a.md", DOC(GENERATED, "two"));
    r.commit();
    Bun.spawnSync(["git", "-C", r.dir, "config", "diff.relative", "true"]);
    expect(await r.drift()).toEqual(["req/a.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates dates a path used again from its last add, and takes modified from a later request", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED, "first"));
    r.commit("2026-03-01T09:00:00+09:00");
    await rm(join(r.bundle, "req/a.md"));
    r.commit("2026-04-01T09:00:00+09:00");
    await r.write(
      "req/a.md",
      DOC(
        `${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-20T09:00:00+09:00, because: /decisions/new.md }\n`,
        "second",
      ),
    );
    r.commit("2026-10-15T09:00:00+09:00");
    const plan = migrateDates(await loadBundle(r.bundle));
    expect(plan.changes.map((c) => [c.path, c.created, c.modified])).toEqual([
      ["req/a.md", "2026-10-15T09:00:00+09:00", "2026-11-20T09:00:00+09:00"],
    ]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate-dates moves an older modified up to the generated it writes", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC(
        "created: { by: human:sato, at: 2026-01-01T09:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-01-01T09:00:00+09:00 }\n",
        "one",
      ),
    );
    r.commit("2026-03-01T09:00:00+09:00");
    const plan = migrateDates(await loadBundle(r.bundle));
    expect(
      plan.changes.map((c) => [c.path, c.at, c.created, c.modified]),
    ).toEqual([
      [
        "req/a.md",
        "2026-03-01T09:00:00+09:00",
        null,
        "2026-03-01T09:00:00+09:00",
      ],
    ]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});
