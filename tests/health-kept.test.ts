// health --keep and --unkeep (ADR-106): a person records that a suggestion
// of health is kept, in the document it is about, and health shows it
// apart with the reason.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { parseDocument } from "../src/core/frontmatter";
import { contentHash } from "../src/core/hash";
import { stampFixture } from "./hashed";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = {
    code,
    out: log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
  mock.restore();
  return out;
}

const AT = "2026-11-30T10:00:00+09:00";
const LATER = "2026-12-01T10:00:00+09:00";
const REDUNDANT = "tasks/a.md:redundant-dependency=depends_on:/tasks/c.md";

// The health fixture, with the documents written to recorded with a hash.
async function bundle(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-health-kept-"));
  dirs.push(dir);
  await cp("tests/fixtures/health", dir, { recursive: true });
  await stampFixture(dir, ["tasks/a.md", "risks/lonely.md"], {
    by: "human:sato",
    at: AT,
  });
  return dir;
}

async function fm(dir: string, path: string) {
  const parsed = parseDocument(await readFile(join(dir, path), "utf8"));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed;
}

const keep = (dir: string, spec: string, ...args: string[]) =>
  cli([
    "health",
    dir,
    "--keep",
    spec,
    "--reason",
    "C is named directly on purpose",
    "--by",
    "human:kato",
    "--at",
    LATER,
    ...args,
  ]);

const healthJson = async (dir: string) =>
  JSON.parse((await cli(["health", dir, "--format", "json"])).out) as {
    code: string;
    file: string;
    to?: string;
    kept?: Record<string, unknown>;
  }[];

test("--keep shows the change and writes nothing without --write", async () => {
  const dir = await bundle();
  const before = await readFile(join(dir, "tasks/a.md"), "utf8");
  const out = await keep(dir, REDUNDANT);
  expect(out.code).toBe(0);
  expect(out.out).toContain("not written; --write applies it");
  expect(out.out).toContain("+health_kept:");
  expect(await readFile(join(dir, "tasks/a.md"), "utf8")).toBe(before);
});

test("--keep writes the record and modified, and leaves the content and its hash", async () => {
  const dir = await bundle();
  const was = await fm(dir, "tasks/a.md");
  const out = await keep(dir, REDUNDANT, "--write");
  expect(out.code).toBe(0);
  const now = await fm(dir, "tasks/a.md");
  expect(now.frontmatter?.health_kept).toEqual([
    {
      code: "redundant-dependency",
      kind: "depends_on",
      to: "/tasks/c.md",
      reason: "C is named directly on purpose",
      by: "human:kato",
      at: LATER,
    },
  ]);
  expect(now.frontmatter?.modified).toEqual({ by: "human:kato", at: LATER });
  // No record of the content: generated and content_sha256 stay.
  expect(now.frontmatter?.generated).toEqual(was.frontmatter?.generated);
  expect(now.frontmatter?.content_sha256).toEqual(
    was.frontmatter?.content_sha256,
  );
  expect(contentHash(now.frontmatter, now.body, "tasks/a.md")).toEqual(
    contentHash(was.frontmatter, was.body, "tasks/a.md"),
  );
  const issues = (await validateAll(await loadBundle(dir))).filter(
    (i) => i.file === "tasks/a.md",
  );
  expect(issues.map((i) => i.code)).not.toContain("stale-generated");
  expect(issues.map((i) => i.code)).not.toContain("invalid-health-kept");
});

test("health shows a kept suggestion apart, with the reason", async () => {
  const dir = await bundle();
  await keep(dir, REDUNDANT, "--write");
  const json = await healthJson(dir);
  const kept = json.filter((f) => f.kept !== undefined);
  expect(kept.map((f) => [f.code, f.file, f.to])).toEqual([
    ["redundant-dependency", "tasks/a.md", "tasks/c.md"],
  ]);
  expect(kept[0]?.kept?.reason).toBe("C is named directly on purpose");
  // The same suggestion in another document is not kept.
  expect(
    json.some(
      (f) =>
        f.file === "tasks/b.md" &&
        f.code === "redundant-dependency" &&
        f.kept === undefined,
    ),
  ).toBe(true);
  const text = (await cli(["health", dir])).out;
  expect(text).toContain("Kept:");
  expect(text).toContain(
    "    kept by human:kato at 2026-12-01T10:00:00+09:00: C is named directly on purpose",
  );
  expect(text).toMatch(/4 findings, 1 kept$/);
  // Kept suggestions come after the ones to decide on.
  expect(text.indexOf("Kept:")).toBeGreaterThan(text.indexOf("tasks/b.md"));
});

test("orphan is kept with no dependency named", async () => {
  const dir = await bundle();
  const out = await keep(dir, "risks/lonely.md:orphan", "--write");
  expect(out.code).toBe(0);
  const now = await fm(dir, "risks/lonely.md");
  expect(now.frontmatter?.health_kept).toEqual([
    {
      code: "orphan",
      reason: "C is named directly on purpose",
      by: "human:kato",
      at: LATER,
    },
  ]);
  const json = await healthJson(dir);
  expect(
    json.find((f) => f.file === "risks/lonely.md" && f.code === "orphan")?.kept,
  ).toBeDefined();
  // The same suggestion about another document is not kept by it.
  const other = json.find((f) => f.file === "stakeholders/nobody.md");
  expect(other).toMatchObject({ code: "orphan" });
  expect(other?.kept).toBeUndefined();
});

test("--keep refuses a suggestion health does not make, and one kept already", async () => {
  const dir = await bundle();
  const none = await keep(
    dir,
    "tasks/a.md:redundant-dependency=depends_on:/tasks/b.md",
    "--write",
  );
  expect(none.code).toBe(1);
  expect(none.err).toContain("health makes no suggestion");
  await keep(dir, REDUNDANT, "--write");
  const again = await keep(dir, REDUNDANT, "--write");
  expect(again.code).toBe(1);
  expect(again.err).toContain("is kept already");
});

test("a record whose suggestion is gone is listed, and --unkeep removes it", async () => {
  const dir = await bundle();
  await keep(dir, REDUNDANT, "--write");
  const link = await cli([
    "link",
    "tasks/a.md",
    "--remove",
    "depends_on=/tasks/c.md",
    "--by",
    "human:kato",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(link.code).toBe(0);
  const json = await healthJson(dir);
  const unmatched = json.filter((f) => f.code === "unmatched-kept");
  expect(unmatched.map((f) => [f.file, f.kept?.to])).toEqual([
    ["tasks/a.md", "/tasks/c.md"],
  ]);
  expect((await cli(["health", dir])).out).toContain(`--unkeep '${REDUNDANT}'`);
  const out = await cli([
    "health",
    dir,
    "--unkeep",
    REDUNDANT,
    "--by",
    "human:kato",
    "--write",
  ]);
  expect(out.code).toBe(0);
  const now = await fm(dir, "tasks/a.md");
  expect(now.frontmatter?.health_kept).toBeUndefined();
  expect((await healthJson(dir)).some((f) => f.code === "unmatched-kept")).toBe(
    false,
  );
  // Nothing more to remove.
  const again = await cli([
    "health",
    dir,
    "--unkeep",
    REDUNDANT,
    "--by",
    "human:kato",
  ]);
  expect(again.code).toBe(1);
  expect(again.err).toContain("has no record");
});

test("usage errors of --keep and --unkeep", async () => {
  const dir = await bundle();
  const cases: [string[], string][] = [
    [["--keep", REDUNDANT, "--by", "human:kato"], "--keep needs --reason"],
    [["--keep", REDUNDANT, "--reason", "r"], "need --by"],
    [
      ["--unkeep", REDUNDANT, "--reason", "r", "--by", "human:kato"],
      "--unkeep takes no --reason",
    ],
    [
      [
        "--keep",
        REDUNDANT,
        "--keep",
        "tasks/g.md:orphan",
        "--reason",
        "r",
        "--by",
        "human:kato",
      ],
      "one --keep or one --unkeep",
    ],
    [
      ["--keep", "tasks/a.md:nope", "--reason", "r", "--by", "human:kato"],
      "'nope' is no suggestion to keep",
    ],
    [
      [
        "--keep",
        "tasks/a.md:redundant-dependency",
        "--reason",
        "r",
        "--by",
        "human:kato",
      ],
      "needs the dependency",
    ],
    [
      [
        "--keep",
        "tasks/g.md:orphan=depends_on:/tasks/c.md",
        "--reason",
        "r",
        "--by",
        "human:kato",
      ],
      "orphan names no dependency",
    ],
    [["--reason", "r"], "--reason needs --keep or --unkeep"],
    [["--write"], "--write needs --keep or --unkeep"],
  ];
  for (const [args, message] of cases) {
    const out = await cli(["health", dir, ...args]);
    expect(out.code).toBe(2);
    expect(out.err).toContain(message);
  }
});

test("set refuses health_kept, and validate warns about one not in its shape", async () => {
  const dir = await bundle();
  const set = await cli([
    "set",
    "tasks/a.md",
    "--set",
    "health_kept=x",
    "--by",
    "human:kato",
    "--bundle",
    dir,
  ]);
  expect(set.code).toBe(2);
  expect(set.err).toContain("use adaptrace health --keep or --unkeep");
  const path = join(dir, "tasks/c.md");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      /^title: .*$/m,
      (m) => `${m}\nhealth_kept:\n  - code: orphan\n    reason: ""`,
    ),
  );
  const issues = (await validateAll(await loadBundle(dir))).filter(
    (i) => i.file === "tasks/c.md",
  );
  expect(issues.map((i) => i.code)).toContain("invalid-health-kept");
  // A record not in its shape is not read: the suggestion is not kept.
  expect(
    (await healthJson(dir)).some(
      (f) => f.file === "tasks/c.md" && f.kept !== undefined,
    ),
  ).toBe(false);
});

test("a dependency listed twice is not kept, nor hidden by a record of the longer path", async () => {
  const dir = await bundle();
  await stampFixture(dir, ["tasks/b.md"], { by: "human:sato", at: AT });
  // tasks/b.md lists depends_on tasks/c.md twice.
  const twice = await keep(
    dir,
    "tasks/b.md:redundant-dependency=depends_on:/tasks/c.md",
    "--write",
  );
  expect(twice.code).toBe(1);
  expect(twice.err).toContain("listed more than once is not kept");
  // A dependency both listed twice and reached through another path.
  const path = join(dir, "tasks/a.md");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace("  - /tasks/c.md\n", "  - /tasks/c.md\n  - /tasks/c.md\n"),
  );
  // A target listed again is no change of the content: no new record.
  expect((await keep(dir, REDUNDANT, "--write")).code).toBe(0);
  const json = await healthJson(dir);
  const onEdge = json.filter(
    (f) => f.file === "tasks/a.md" && f.code === "redundant-dependency",
  );
  expect(onEdge.map((f) => f.kept !== undefined).sort()).toEqual([false, true]);
});
