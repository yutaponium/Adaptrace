// v3.0.0: validate no longer reads git. A record without a hash is not
// checked, so validate always reports it, --strict fails on it, and the
// commands that would take the content as reviewed refuse such a document.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { hashRecords } from "./hashed";

const UNCHECKED =
  "has no hash, so a change made without a record cannot be told";

const dirs: string[] = [];
afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

// The supersede fixture as written before hashes: no record has one.
async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  return dir;
}

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = log.mock.calls.map((c) => String(c[0])).join("\n");
  const err = error.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, out, err };
}

test("validate reports a record without a hash, and --strict fails on it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  await writeFile(
    join(dir, "a.md"),
    "---\ntype: Note\ntitle: A\ncreated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# A\n",
  );
  const plain = await cli(["validate", dir]);
  expect(plain.code).toBe(0);
  expect(plain.out).toContain("a.md:1");
  expect(plain.out).toContain("[missing-content-hash]");
  expect(plain.out).toContain("0 errors, 1 warning in 1 file");
  expect((await cli(["validate", dir, "--strict"])).code).toBe(1);
  // With the hash, nothing is left to report.
  await hashRecords(dir);
  const strict = await cli(["validate", dir, "--strict"]);
  expect(strict.out).not.toContain("missing-content-hash");
  expect(strict.code).toBe(0);
});

test("link --reviewed refuses a document whose latest record has no hash", async () => {
  const dir = await copy();
  const before = await readFile(join(dir, "tasks/setup.md"), "utf8");
  const r = await cli([
    "link",
    "tasks/setup.md",
    "--add",
    "depends_on=/decisions/sns.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(r.code).toBe(2);
  expect(r.err).toContain(
    `tasks/setup.md: its latest record or a review request ${UNCHECKED}`,
  );
  expect(r.err).toContain("then run link again");
  expect(await readFile(join(dir, "tasks/setup.md"), "utf8")).toBe(before);
});

test("settle without --changed refuses a request without a hash; --changed is accepted", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/setup.md");
  // A request written by hand, without a hash, after the record.
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "\ngenerated:",
      "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T10:00:00+09:00, because: /decisions/sns.md }\ngenerated:",
    ),
  );
  const settle = (...more: string[]) =>
    cli([
      "settle",
      "tasks/setup.md",
      ...more,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]);
  const refused = await settle();
  expect(refused.code).toBe(2);
  expect(refused.err).toContain(UNCHECKED);
  expect(refused.err).toContain(
    "then run settle again (or give --changed when the review changed the meaning)",
  );
  // --changed records the content as it is now, with generated and its hash.
  const changed = await settle("--changed");
  expect(changed.err).toBe("");
  expect(changed.code).toBe(0);
  const text = await readFile(path, "utf8");
  expect(text).not.toContain("review_requested");
  expect(text).toMatch(/\ngenerated: \{ by: human:sato, at: [^,]+, sha256: /);
});

test("supersede refuses a new document whose latest record has no hash", async () => {
  const dir = await copy();
  const before = await readFile(join(dir, "tasks/sender.md"), "utf8");
  const args = [
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
  ];
  const r = await cli(args);
  expect(r.code).toBe(2);
  expect(r.err).toContain(
    `decisions/sns.md: its latest record or a review request ${UNCHECKED}`,
  );
  expect(r.err).toContain("then run supersede again");
  // Nothing written.
  expect(await readFile(join(dir, "tasks/sender.md"), "utf8")).toBe(before);
  // With the hash, supersede goes on.
  await hashRecords(dir, (p) => p === "decisions/sns.md");
  expect((await cli(args)).code).toBe(0);
});
