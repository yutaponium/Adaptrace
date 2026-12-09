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
