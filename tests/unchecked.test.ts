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

test("validate reports a document with a hashed record but a request without a hash, and stamp then settle is advised", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  const p = join(dir, "a.md");
  await writeFile(
    p,
    "---\ntype: Note\ntitle: A\ncreated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# A\n",
  );
  await hashRecords(dir);
  // A request written by hand (or by v2.x supersede) without a hash, then
  // a body changed by hand: the hash cannot tell which of the two it is.
  const text = await readFile(p, "utf8");
  await writeFile(
    p,
    `${text.replace(
      "---\n\n# A",
      "review_requested:\n  - { by: human:sato, at: 2026-11-06T10:00:00+09:00, because: /b.md }\n---\n\n# A",
    )}\nChanged by hand.\n`,
  );
  const r = await cli(["validate", dir, "--strict"]);
  expect(r.code).toBe(1);
  expect(r.out).toContain("[missing-content-hash]");
  expect(r.out).toContain("adaptrace settle");
  expect(r.out).not.toContain("stamp --backfill");
  await writeFile(join(dir, "b.md"), "---\ntype: Note\ntitle: B\n---\n\n# B\n");
  const link = await cli([
    "link",
    "a.md",
    "--add",
    "depends_on=/b.md",
    "--reviewed",
    "--by",
    "human:sato",
    "--bundle",
    dir,
  ]);
  expect(link.code).toBe(2);
  expect(link.err).toContain("a.md");
  expect(link.err).toContain("settle");
  // The help text after the error names stamp --backfill too.
  expect(link.err.split("\n")[0]).not.toContain("stamp --backfill");
  // settle without --changed cannot tell the change either; recorded with
  // stamp --verified first, the requests are settled.
  const settle = async () =>
    await cli([
      "settle",
      "a.md",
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
    "adaptrace stamp (--verified for a wording fix)",
  );
  expect(
    (
      await cli([
        "stamp",
        "a.md",
        "--verified",
        "--by",
        "human:sato",
        "--bundle",
        dir,
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect((await settle()).code).toBe(0);
  expect((await cli(["validate", dir, "--strict"])).out).not.toContain(
    "a.md:1",
  );
});

test("a record whose sha256 uses an unknown method is not checked, and fails --strict", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  const v2 = `"v2:${"0".repeat(64)}"`;
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Note\ntitle: A\ncreated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00, sha256: { frontmatter: ${v2}, body: ${v2} } }\n---\n\n# A\n`,
  );
  const r = await cli(["validate", dir, "--strict"]);
  expect(r.out).toContain("[unknown-hash-method]");
  expect(r.out).toContain("[missing-content-hash]");
  expect(r.out).toContain("update Adaptrace");
  expect(r.code).toBe(1);
});

test("link without --reviewed and review advise stamp --backfill for a record without a hash, and stamp for a legacy timestamp", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/setup.md");
  const link = () =>
    cli([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]);
  const review = () =>
    cli(["review", "tasks/setup.md", "--by", "human:sato", "--bundle", dir]);
  // A record without a hash: backfill adds one.
  const linked = await link();
  expect(linked.code).toBe(2);
  expect(linked.err).toContain("add one first with adaptrace stamp --backfill");
  const reviewed = await review();
  expect(reviewed.code).toBe(2);
  expect(reviewed.err).toContain(
    "then add the hash with adaptrace stamp --backfill",
  );
  // A legacy timestamp: backfill skips it, so stamp records it.
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(/^generated: .*$/m, "timestamp: 2026-11-01T10:00:00+09:00"),
  );
  const legacyLink = await link();
  expect(legacyLink.code).toBe(2);
  expect(legacyLink.err).toContain("record it first with adaptrace stamp");
  // The error line only: the help follows it.
  expect(legacyLink.err.split("\n")[0]).not.toContain("--backfill");
  const legacyReview = await review();
  expect(legacyReview.code).toBe(2);
  expect(legacyReview.err).toContain(
    "then record the content with adaptrace stamp",
  );
  // The error line only: the help follows it.
  expect(legacyReview.err.split("\n")[0]).not.toContain("--backfill");
});

test("set advises review, not settle, to settle the requests of a draft", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/setup.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "\ngenerated:",
      "\nstatus: draft\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T10:00:00+09:00, because: /decisions/sns.md }\ngenerated:",
    ),
  );
  const r = await cli([
    "set",
    "tasks/setup.md",
    "--set",
    "title=New",
    "--by",
    "human:sato",
    "--bundle",
    dir,
  ]);
  expect(r.code).toBe(2);
  const line = r.err.split("\n")[0] ?? "";
  expect(line).toContain(
    "record it with adaptrace stamp, then settle its requests with adaptrace review",
  );
  expect(line).not.toContain("adaptrace settle");
});
