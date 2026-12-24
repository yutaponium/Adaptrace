// The entry check of the write commands (ADR-082): the bundle's
// adaptrace.yml first, then the documents written.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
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
      ["format: 4\n", "adaptrace.yml has format 4, newer than 3"],
      ["format: 1\n", "adaptrace.yml has format 1, older than 3"],
      ["format: 2\n", "adaptrace.yml has format 2, older than 3"],
      ["format: [\n", "fix it by hand"],
    ];
    for (const [config, message] of cases) {
      if (config === null) await rm(join(dir, "adaptrace.yml"));
      else await writeFile(join(dir, "adaptrace.yml"), config);
      const err = capture();
      expect(await run(args)).toBe(1);
      expect(err()).toContain(message);
      if (config === null || /[12]/.test(config)) {
        expect(err()).toContain("adaptrace migrate");
      }
      mock.restore();
    }
    await expect(readFile(join(dir, "tasks/entry.md"))).rejects.toThrow();
    // With format 3, the same command writes the document.
    await writeFile(join(dir, "adaptrace.yml"), "format: 3\n");
    capture();
    expect(await run(args)).toBe(0);
    expect(await readFile(join(dir, "tasks/entry.md"), "utf8")).toContain(
      "sha256:",
    );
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
      /generated: \{ by: human:sato, at: 2026-11-01T10:00:00\+09:00 \}\n(?:[^\n]*\n)*content_sha256: \{/,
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
