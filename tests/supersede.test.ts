// supersede is refused in format 3 (FR-029): a document replaces another when
// its supersedes is finalized, which a later version adds (ADR-134).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";

const dirs: string[] = [];
afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function supersede(dir: string, ...args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(["supersede", ...args, "--bundle", dir]);
  const text = (m: typeof log) =>
    m.mock.calls.map((c) => String(c[0])).join("\n");
  const result = { code, out: text(log), err: text(error) };
  mock.restore();
  return result;
}

async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  return dir;
}

async function texts(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of (await readdir(dir, { recursive: true })).sort()) {
    if (f.endsWith(".md")) out[f] = await readFile(join(dir, f), "utf8");
  }
  return out;
}

test("supersede is refused, with --write too, and writes nothing", async () => {
  const dir = await copy();
  const before = await texts(dir);
  for (const extra of [[], ["--write"]]) {
    const r = await supersede(
      dir,
      "decisions/mail.md",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--format",
      "json",
      ...extra,
    );
    expect(r.code).toBe(1);
    expect(JSON.parse(r.out).refused).toMatchObject([
      { path: "decisions/mail.md", code: "phase-not-allowed", command: null },
    ]);
    expect(r.err).toContain("supersede no longer replaces a document");
  }
  expect(await texts(dir)).toEqual(before);
});

test("supersede tells what to do with a document that is edited as it is", async () => {
  const r = await supersede(
    await copy(),
    "tasks/setup.md",
    "tasks/account.md",
    "--by",
    "human:sato",
  );
  expect(r.code).toBe(1);
  expect(r.err).toStartWith("adaptrace: tasks/setup.md: ");
  expect(r.err).not.toContain("supersede no longer replaces");
});

test("a document that is not there is a usage error", async () => {
  const dir = await copy();
  for (const args of [
    ["decisions/mail.md"],
    ["decisions/mail.md", "nope.md"],
  ]) {
    expect((await supersede(dir, ...args, "--by", "human:sato")).code).toBe(2);
  }
});
