// v3.0.0: validate no longer reads git. A record without a hash is not
// checked, so validate always reports it, --strict fails on it, and the
// entry check of every command that writes refuses such a document
// (ADR-082): migrate brings it to the rules.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { hashRecords } from "./hashed";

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

// Each command that writes a record, run on tasks/setup.md.
const WRITES: [string, string[]][] = [
  ["stamp", ["stamp", "tasks/setup.md", "--verified"]],
  ["set", ["set", "tasks/setup.md", "--set", "title=New"]],
  ["link", ["link", "tasks/setup.md", "--add", "depends_on=/decisions/sns.md"]],
  [
    "link --reviewed",
    [
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--reviewed",
    ],
  ],
  ["settle", ["settle", "tasks/setup.md", "--changed"]],
  ["review", ["review", "tasks/setup.md"]],
];

// Every write command refuses tasks/setup.md with `reason`, and writes
// nothing.
async function refusedEverywhere(
  dir: string,
  reason: string,
  advice = "adaptrace migrate",
) {
  const path = join(dir, "tasks/setup.md");
  const before = await readFile(path, "utf8");
  for (const [name, args] of WRITES) {
    const r = await cli([
      ...args,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]);
    expect([name, r.code]).toEqual([name, 2]);
    const line = r.err.split("\n")[0] ?? "";
    expect(line).toContain(`tasks/setup.md: ${reason}`);
    expect(line).toContain(advice);
    expect(await readFile(path, "utf8")).toBe(before);
  }
}

test("the write commands refuse a document whose latest record has no hash, and go on once it has one", async () => {
  const dir = await copy();
  await hashRecords(dir, (p) => p !== "tasks/setup.md");
  await refusedEverywhere(dir, "it has no content_sha256");
  await hashRecords(dir, (p) => p === "tasks/setup.md");
  const r = await cli([
    "stamp",
    "tasks/setup.md",
    "--verified",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
});

test("the write commands refuse a review request without content_sha256, and a legacy timestamp", async () => {
  const dir = await copy();
  await hashRecords(dir);
  const path = join(dir, "tasks/setup.md");
  const hashed = await readFile(path, "utf8");
  // A request written by v2.x supersede, before content_sha256: a rewrite
  // nobody reviewed may be in the content, so the person reviews it.
  await writeFile(
    path,
    hashed
      .replace(/^content_sha256: .*\n/m, "")
      .replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T10:00:00+09:00, because: /decisions/sns.md }\ngenerated:",
      ),
  );
  await refusedEverywhere(
    dir,
    "it has no content_sha256",
    "adaptrace migrate <document> --reviewed --by <you>",
  );
  // A legacy timestamp: the person reviews it, and migrate --reviewed
  // makes the record anew (ADR-084).
  await writeFile(
    path,
    hashed.replace(/^generated: .*$/m, "timestamp: 2026-11-01T10:00:00+09:00"),
  );
  await refusedEverywhere(
    dir,
    "its latest record is the legacy timestamp, without by or a hash",
    "adaptrace migrate <document> --reviewed --by <you>",
  );
});

test("supersede refuses a new document whose latest record has no hash", async () => {
  const dir = await copy();
  await hashRecords(dir, (p) => p !== "decisions/sns.md");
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
  expect(r.err).toContain("decisions/sns.md: it has no content_sha256");
  expect(r.err).toContain("adaptrace migrate");
  // Nothing written.
  expect(await readFile(join(dir, "tasks/sender.md"), "utf8")).toBe(before);
  // With the hash, supersede goes on.
  await hashRecords(dir, (p) => p === "decisions/sns.md");
  expect((await cli(args)).code).toBe(0);
});

test("validate tells a body changed by hand after a review request (ADR-086)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  const p = join(dir, "a.md");
  await writeFile(
    p,
    "---\ntype: Note\ntitle: A\ncreated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# A\n",
  );
  await hashRecords(dir);
  // A request (no hash in it), then a body changed by hand: content_sha256
  // tells the change.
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
  expect(r.out).toContain("[stale-generated]");
  expect(r.out).not.toContain("[missing-content-hash]");
});

test("a content_sha256 of an unknown method is not checked, and fails --strict", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-unchecked-"));
  dirs.push(dir);
  const v2 = `"v2:${"0".repeat(64)}"`;
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Note\ntitle: A\ncreated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ncontent_sha256: { frontmatter: ${v2}, body: ${v2} }\n---\n\n# A\n`,
  );
  const r = await cli(["validate", dir, "--strict"]);
  expect(r.out).toContain("[unknown-hash-method]");
  expect(r.out).toContain("[missing-content-hash]");
  expect(r.out).toContain("update Adaptrace");
  expect(r.code).toBe(1);
});
