// adaptrace body: the body of a document, printed or written to its .body
// for --body-file (ADR-119).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { documentBody } from "../src/cli/commands/body";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function cli(args: string[]) {
  const out = spyOn(console, "log").mockImplementation(() => {});
  const err = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const text = out.mock.calls.map((c) => String(c[0])).join("\n");
  const error = err.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, text, error };
}

// A migrated bundle with one task made by new.
async function bundle() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-body-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  await writeFile(join(dir, "index.md"), "# Index\n");
  await writeFile(join(dir, "a.body"), "# A\n\nFirst.\n\n## Notes\n\n- one\n");
  const made = await cli([
    "new",
    "tasks/a.md",
    "--bundle",
    dir,
    "--type",
    "Task",
    "--title",
    "A",
    "--body-file",
    join(dir, "a.body"),
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(made.code).toBe(0);
  return dir;
}

test("documentBody is the text after the frontmatter, the blank line after it left out", () => {
  expect(documentBody("---\ntype: Task\n---\n\n# A\n\nText\n")).toBe(
    "# A\n\nText\n",
  );
  expect(documentBody("﻿---\r\ntype: Task\r\n---\r\n\r\n# A\r\n")).toBe("# A\n");
  expect(documentBody("---\ntype: Task\n---\n")).toBe("");
  expect(documentBody("# no frontmatter\n")).toBeNull();
  expect(documentBody("---\ntype: Task\n")).toBeNull();
});

test("body --write writes the .body, never over one there, and it goes back unchanged", async () => {
  const dir = await bundle();
  const json = await cli([
    "body",
    "tasks/a.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(json.code).toBe(0);
  expect(JSON.parse(json.text)).toMatchObject({
    path: "tasks/a.md",
    body: "# A\n\nFirst.\n\n## Notes\n\n- one\n",
    written: false,
  });
  const file = join(dir, "tasks/a.md.body");
  expect(await stat(file).catch(() => null)).toBeNull();

  const wrote = await cli(["body", "tasks/a", "--bundle", dir, "--write"]);
  expect(wrote.code).toBe(0);
  expect(wrote.text).toContain("tasks/a.md.body  (written)");
  expect(await readFile(file, "utf8")).toBe(
    "# A\n\nFirst.\n\n## Notes\n\n- one\n",
  );

  // Not over the one there: it may hold a body not given yet.
  await writeFile(file, "# A\n\nEdited.\n");
  const again = await cli([
    "body",
    "tasks/a.md",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(again.code).toBe(1);
  expect(JSON.parse(again.text).refused[0]).toMatchObject({
    code: "body-exists",
    action: "ask-person",
    path: "tasks/a.md",
  });
  expect(await readFile(file, "utf8")).toBe("# A\n\nEdited.\n");

  // Given back unchanged, the document stays as it is.
  await rm(file);
  await cli(["body", "tasks/a.md", "--bundle", dir, "--write"]);
  const before = await readFile(join(dir, "tasks/a.md"), "utf8");
  const back = await cli([
    "stamp",
    "tasks/a.md",
    "--bundle",
    dir,
    "--body-file",
    file,
    "--by",
    "human:sato",
    "--format",
    "json",
  ]);
  expect(back.code).toBe(1);
  expect(JSON.parse(back.text).refused[0].code).toBe("no-change-since-record");
  expect(await readFile(join(dir, "tasks/a.md"), "utf8")).toBe(before);

  // A line added under a heading is the only change.
  await writeFile(file, "# A\n\nFirst.\n\n## Notes\n\n- one\n- two\n");
  const added = await cli([
    "stamp",
    "tasks/a.md",
    "--bundle",
    dir,
    "--body-file",
    file,
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(added.code).toBe(0);
  expect(await readFile(join(dir, "tasks/a.md"), "utf8")).toContain(
    "- one\n- two\n",
  );
  expect(await stat(file).catch(() => null)).toBeNull();
});

test("body --write refuses a body --body-file would refuse", async () => {
  const dir = await bundle();
  const path = join(dir, "tasks/a.md");
  const text = await readFile(path, "utf8");
  await writeFile(path, text.replace("# A\n", "---\n\n# A\n"));
  const refused = await cli([
    "body",
    "tasks/a.md",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(refused.code).toBe(1);
  expect(JSON.parse(refused.text).refused[0].code).toBe("unsafe-edit");
  expect(await stat(`${path}.body`).catch(() => null)).toBeNull();
});

test("body refuses a document it cannot read as unreadable-frontmatter", async () => {
  const dir = await bundle();
  await writeFile(
    join(dir, "tasks/b.md"),
    "---\ntype: Task\ntitle: B\n\n# B\n",
  );
  for (const arg of [
    "tasks/b.md",
    "tasks/b",
    "/tasks/b.md",
    "./tasks/b.md",
    join(dir, "tasks/b.md"),
  ]) {
    const refused = await cli([
      "body",
      arg,
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    expect(refused.code).toBe(1);
    expect(JSON.parse(refused.text).refused[0]).toMatchObject({
      code: "unreadable-frontmatter",
      path: "tasks/b.md",
    });
  }
});

test("body: usage errors", async () => {
  const dir = await bundle();
  expect((await cli(["body", "--bundle", dir])).code).toBe(2);
  const missing = await cli(["body", "tasks/none.md", "--bundle", dir]);
  expect(missing.code).toBe(2);
  expect(missing.error).toContain("is not a document");
});
