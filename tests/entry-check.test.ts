// The entry check of the write commands (ADR-082): the bundle's
// adaptrace.yml first, then the documents written.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { validateAll } from "../src/drift";
import { hashRecords } from "./hashed";

afterEach(() => {
  mock.restore();
});

async function copy(fixture: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-entry-"));
  await cp(fixture, dir, { recursive: true });
  await hashRecords(dir);
  return dir;
}

function capture() {
  spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return () => error.mock.calls.map((c) => String(c[0])).join("\n");
}

test("a bundle without adaptrace.yml, or with one newer or unreadable, is refused", async () => {
  const dir = await copy("tests/fixtures/valid");
  const args = [
    "new",
    "tasks/entry.md",
    "--type",
    "Task",
    "--title",
    "Entry",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
  ];
  try {
    const cases: [string | null, string][] = [
      [null, "the bundle has no adaptrace.yml"],
      ["format: 2\n", "adaptrace.yml has format 2, newer than 1"],
      ["format: [\n", "fix it by hand"],
    ];
    for (const [config, message] of cases) {
      if (config === null) await rm(join(dir, "adaptrace.yml"));
      else await writeFile(join(dir, "adaptrace.yml"), config);
      const err = capture();
      expect(await run(args)).toBe(2);
      expect(err()).toContain(message);
      if (config === null) expect(err()).toContain("adaptrace migrate");
      mock.restore();
    }
    await expect(readFile(join(dir, "tasks/entry.md"))).rejects.toThrow();
    // With format 1, the same command writes the document.
    await writeFile(join(dir, "adaptrace.yml"), "format: 1\n");
    capture();
    expect(await run(args)).toBe(0);
    expect(await readFile(join(dir, "tasks/entry.md"), "utf8")).toContain(
      "sha256:",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede writes a hashed request on a relinked document never recorded", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    // tasks/sender.md has no record at all: it follows the rules, and
    // nothing it hides can be taken as recorded.
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(/^generated: .*\n/m, ""),
    );
    capture();
    expect(
      await run([
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    const text = await readFile(sender, "utf8");
    expect(text).toMatch(
      /review_requested:\n {2}- \{ by: adaptrace\/supersede, at: [^,]+, because: \/decisions\/sns.md, sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \} \}\n/,
    );
    // The hash is of the content after the rewrite: no stale-generated.
    expect(
      validateAll(await loadBundle(dir)).filter(
        (i) => i.file === "tasks/sender.md" && i.code === "stale-generated",
      ),
    ).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a new document is checked for its records, and validate's errors in it are shown with the diff", async () => {
  const dir = await copy("tests/fixtures/valid");
  try {
    const log = spyOn(console, "log").mockImplementation(() => {});
    spyOn(console, "error").mockImplementation(() => {});
    expect(
      await run([
        "new",
        "tasks/zz.md",
        "--type",
        "Task",
        "--title",
        "X",
        "--set",
        "depends_on=/tasks/zz.md",
        "--by",
        "human:sato",
        "--bundle",
        dir,
      ]),
    ).toBe(1);
    const out = log.mock.calls.map((c) => String(c[0])).join("\n");
    expect(out).toContain("[dependency-cycle]");
    expect(out).not.toContain("adaptrace migrate");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede refuses a document never recorded whose content changed after its request", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(/^generated: .*\n/m, ""),
    );
    capture();
    expect(
      await run([
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    // Changed by hand after the hashed request, then relinked again.
    await writeFile(sender, `${await readFile(sender, "utf8")}\nBy hand.\n`);
    const text = await readFile(sender, "utf8");
    await writeFile(
      sender,
      text.replace(
        "  - /decisions/sns.md\n",
        "  - /decisions/sns.md\n  - /decisions/sms.md\n",
      ),
    );
    mock.restore();
    const err = capture();
    expect(
      await run([
        "supersede",
        "decisions/sms.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(2);
    expect(err()).toContain(
      "tasks/sender.md: its content changed after its review request, with no record",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede refuses a new document never recorded whose content changed after its request", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(/^generated: .*\n/m, ""),
    );
    capture();
    expect(
      await run([
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    // Changed by hand after the hashed request: supersede would record
    // that edit in the generated it writes on the new document.
    await writeFile(sender, `${await readFile(sender, "utf8")}\nBy hand.\n`);
    mock.restore();
    const err = capture();
    expect(
      await run([
        "supersede",
        "tasks/old.md",
        "tasks/sender.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(2);
    expect(err()).toContain(
      "tasks/sender.md: its content changed after its review request, with no record",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("in a bundle made by init, a document written by hand gets its hash on the word of migrate --by", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-entry-"));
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
  try {
    git("init", "-q", "--template=");
    capture();
    expect(await run(["init", dir])).toBe(0);
    await writeFile(
      join(dir, "requirements/r.md"),
      "---\ntype: Requirement\ntitle: R\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# R\n",
    );
    git("add", "-A");
    git("commit", "-q", "-m", "adopt");
    // A migrated bundle: git adds no hash; the person's word does
    // (ADR-085).
    expect(await run(["migrate", dir, "--write"])).toBe(0);
    expect(
      await readFile(join(dir, "requirements/r.md"), "utf8"),
    ).not.toContain("sha256");
    expect(
      await run([
        "migrate",
        "requirements/r.md",
        "--bundle",
        dir,
        "--by",
        "human:sato",
        "--write",
      ]),
    ).toBe(0);
    expect(await readFile(join(dir, "requirements/r.md"), "utf8")).toMatch(
      /generated: \{ by: human:sato, at: 2026-11-01T10:00:00\+09:00, sha256: /,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("link removes a dependency that closes a cycle: validate's errors are checked after the change", async () => {
  const dir = await copy("tests/fixtures/valid");
  try {
    const doc = (name: string, other: string) =>
      `---\ntype: Task\ntitle: ${name}\ndepends_on: /tasks/${other}.md\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# ${name}\n`;
    await writeFile(join(dir, "tasks/ca.md"), doc("CA", "cb"));
    await writeFile(join(dir, "tasks/cb.md"), doc("CB", "ca"));
    await hashRecords(dir);
    capture();
    expect(
      await run([
        "link",
        "tasks/ca.md",
        "--remove",
        "depends_on=/tasks/cb.md",
        "--by",
        "human:sato",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    expect(await readFile(join(dir, "tasks/ca.md"), "utf8")).not.toContain(
      "depends_on",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new shows its preview in a bundle without adaptrace.yml, and refuses to write there", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    await rm(join(dir, "adaptrace.yml"));
    const args = [
      "new",
      "tasks/x.md",
      "--type",
      "Task",
      "--title",
      "X",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ];
    capture();
    expect(await run(args)).toBe(0);
    mock.restore();
    const err = capture();
    expect(await run([...args, "--write"])).toBe(2);
    expect(err()).toContain("the bundle has no adaptrace.yml");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede compares every request of the latest time, not only the first", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(/^generated: .*\n/m, ""),
    );
    capture();
    expect(
      await run([
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    // Another request of the same time, with another hash, listed first.
    const text = await readFile(sender, "utf8");
    const entry = text.match(/^ {2}- \{ by: [^\n]*sha256[^\n]*\}\n/m)?.[0];
    expect(entry).toBeDefined();
    const other = (entry ?? "").replace(
      /v1:[0-9a-f]{64}/g,
      `v1:${"0".repeat(64)}`,
    );
    await writeFile(
      sender,
      text.replace("review_requested:\n", `review_requested:\n${other}`),
    );
    mock.restore();
    capture();
    expect(
      await run([
        "supersede",
        "tasks/old.md",
        "tasks/sender.md",
        "--bundle",
        dir,
      ]),
    ).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede refuses a content taken back by hand to an earlier request of the same time", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(/^generated: .*\n/m, ""),
    );
    capture();
    expect(
      await run([
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    // A later request of the same time, with another hash, listed last:
    // the content matches only the earlier one.
    const text = await readFile(sender, "utf8");
    const entry = text.match(/^ {2}- \{ by: [^\n]*sha256[^\n]*\}\n/m)?.[0];
    expect(entry).toBeDefined();
    const other = (entry ?? "").replace(
      /v1:[0-9a-f]{64}/g,
      `v1:${"0".repeat(64)}`,
    );
    await writeFile(sender, text.replace(entry ?? "", `${entry}${other}`));
    mock.restore();
    const err = capture();
    expect(
      await run([
        "supersede",
        "tasks/old.md",
        "tasks/sender.md",
        "--bundle",
        dir,
      ]),
    ).toBe(2);
    expect(err()).toContain("its content changed after its review request");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede tells the entry check's remedy for a request without a hash, not stamp", async () => {
  const dir = await copy("tests/fixtures/supersede");
  try {
    await writeFile(join(dir, "adaptrace.yml"), "format: 1\n");
    const sender = join(dir, "tasks/sender.md");
    await writeFile(
      sender,
      (await readFile(sender, "utf8")).replace(
        /^generated: .*\n/m,
        "review_requested:\n  - { by: human:a, at: 2026-01-01T00:00:00Z }\n",
      ),
    );
    const err = capture();
    expect(
      await run([
        "supersede",
        "tasks/old.md",
        "tasks/sender.md",
        "--bundle",
        dir,
      ]),
    ).toBe(2);
    expect(err()).toContain("--reviewed");
    expect(err()).not.toContain("record it with adaptrace stamp");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
