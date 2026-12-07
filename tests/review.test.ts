// adaptrace review (ADR-077): the person says whether the meaning changed
// and whether the files were reviewed; how the review is recorded follows
// from the document.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { validateAll } from "../src/drift";
import { parseDocument } from "../src/frontmatter";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

function capture() {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return {
    out: () => log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: () => error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
}

async function cli(dir: string, args: string[]) {
  const io = capture();
  const code = await run([...args, "--bundle", dir]);
  const out = { code, out: io.out(), err: io.err() };
  mock.restore();
  return out;
}

const TASK = "tasks/setup.md";

async function fm(dir: string, path = TASK) {
  const parsed = parseDocument(await readFile(join(dir, path), "utf8"));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed.frontmatter;
}

// The supersede fixture with a hash in the latest records, and, with
// `request`, a review request on the task because of decisions/sns.md.
async function bundle(request: boolean): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const at = "2026-11-30T10:00:00+09:00";
  expect(
    (
      await cli(dir, [
        "stamp",
        "decisions/sns.md",
        TASK,
        "--by",
        "human:sato",
        "--at",
        at,
        "--write",
      ])
    ).code,
  ).toBe(0);
  if (request) {
    const r = await cli(dir, [
      "link",
      TASK,
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--write",
    ]);
    expect(r.code).toBe(0);
  }
  return dir;
}

async function editBody(dir: string, path = TASK) {
  const p = join(dir, path);
  await writeFile(p, `${await readFile(p, "utf8")}\nEdited by hand.\n`);
}

async function staleKinds(dir: string, path = TASK): Promise<string[]> {
  const r = await cli(dir, ["stale", "--format", "json"]);
  const doc = (
    JSON.parse(r.out) as {
      stale: { path: string; reasons: { kind: string }[] }[];
    }
  ).stale.find((d) => d.path === path);
  return doc?.reasons.map((x) => x.kind) ?? [];
}

async function errorsOf(dir: string) {
  return validateAll(await loadBundle(dir)).filter(
    (i) => i.severity === "error",
  );
}

const review = (dir: string, ...more: string[]) =>
  cli(dir, ["review", TASK, "--by", "human:sato", "--write", ...more]);

test("review settles the requests with verified, as settle does", async () => {
  const dir = await bundle(true);
  expect(await staleKinds(dir)).toContain("review-requested");
  const r = await review(dir);
  expect(r.code).toBe(0);
  const after = await fm(dir);
  expect(after.review_requested).toBeUndefined();
  expect(after.verified).toBeDefined();
  expect(await staleKinds(dir)).toEqual([]);
  expect(await errorsOf(dir)).toEqual([]);
});

test("review records a document with no request, as stamp --verified does", async () => {
  const dir = await bundle(false);
  const r = await review(dir, "--format", "json");
  expect(r.code).toBe(0);
  const json = JSON.parse(r.out);
  expect(json.record).toBe("verified");
  expect(json.settled).toEqual([]);
  expect(json.recorded).toEqual([]);
  // --because names a request, and there is none.
  const none = await review(dir, "--because", "/decisions/sns.md");
  expect(none.code).toBe(2);
  expect(none.err).toContain("has no review request");
});

test("a wording fix by hand: verified with the new hash, the requests settled in one write", async () => {
  const dir = await bundle(true);
  await editBody(dir);
  // settle asks for stamp --verified first.
  const settle = await cli(dir, ["settle", TASK, "--by", "human:sato"]);
  expect(settle.code).toBe(2);
  expect(settle.err).toContain("stale-generated");
  const generatedBefore = (await fm(dir)).generated;
  expect((await review(dir)).code).toBe(0);
  const after = await fm(dir);
  expect(after.review_requested).toBeUndefined();
  expect(after.generated).toEqual(generatedBefore);
  expect(await staleKinds(dir)).toEqual([]);
  expect(await errorsOf(dir)).toEqual([]);
});

test("--meaning-changed: generated, and refused when nothing changed", async () => {
  const dir = await bundle(true);
  const nothing = await review(dir, "--meaning-changed");
  expect(nothing.code).toBe(2);
  expect(nothing.err).toContain("leave out --meaning-changed");
  await editBody(dir);
  const r = await review(dir, "--meaning-changed", "--format", "json");
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).record).toBe("generated");
  expect((await fm(dir)).review_requested).toBeUndefined();
  expect(await errorsOf(dir)).toEqual([]);
});

test("a draft is recorded, and its status is left", async () => {
  const dir = await bundle(true);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do",
      "state: to_do\nstatus: draft",
    ),
  );
  // The status line is not content: no record is missed.
  const settle = await cli(dir, ["settle", TASK, "--by", "human:sato"]);
  expect(settle.err).toContain("is a draft");
  expect((await review(dir)).code).toBe(0);
  const after = await fm(dir);
  expect(after.status).toBe("draft");
  expect(after.review_requested).toBeUndefined();
});

test("--files records the SHA-256 of the files the document names", async () => {
  const dir = await bundle(false);
  await writeFile(join(dir, "spec.txt"), "the mail server spec\n");
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do",
      "state: to_do\nresource: ../spec.txt",
    ),
  );
  expect(await staleKinds(dir)).toContain("resource-unrecorded");
  // Without --files, the files stay as they were.
  const plain = await review(dir, "--format", "json");
  expect(JSON.parse(plain.out).recorded).toEqual([]);
  expect(await staleKinds(dir)).toContain("resource-unrecorded");
  const r = await review(dir, "--files", "--format", "json");
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).recorded).toEqual(["resource_sha256"]);
  expect(await staleKinds(dir)).toEqual([]);
  expect(await errorsOf(dir)).toEqual([]);
  // A document that names no local file.
  const other = await cli(dir, [
    "review",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--files",
  ]);
  expect(other.code).toBe(2);
  expect(other.err).toContain("names no local file");
  // A file it names that cannot be read.
  await rm(join(dir, "spec.txt"));
  const gone = await review(dir, "--files");
  expect(gone.code).toBe(2);
  expect(gone.err).toContain("../spec.txt cannot be read");
});

test("a dependency whose document is gone does not stop a wording fix", async () => {
  const dir = await bundle(true);
  await rm(join(dir, "decisions/sns.md"));
  await editBody(dir);
  const r = await review(dir);
  expect(r.code).toBe(0);
  expect((await fm(dir)).review_requested).toBeUndefined();
});

test("a title or dependency changed by hand is not recorded as a wording fix", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "title: Set up the mail server",
      "title: Set up the SNS topic",
    ),
  );
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("give --meaning-changed");
  expect((await review(dir, "--meaning-changed")).code).toBe(0);
});

test("a request supersede wrote without a hash: a hand edit is recorded with stamp --verified first", async () => {
  const dir = await bundle(false);
  const sender = "tasks/sender.md";
  expect(
    (
      await cli(dir, [
        "stamp",
        sender,
        "--by",
        "human:sato",
        "--at",
        "2026-11-30T10:00:00+09:00",
        "--write",
      ])
    ).code,
  ).toBe(0);
  await editBody(dir, sender);
  expect(
    (
      await cli(dir, [
        "supersede",
        "decisions/mail.md",
        "decisions/sns.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  // The request has no hash, and outside git nothing confirms that only
  // the wording changed: the person records it with stamp --verified
  // first, not with --meaning-changed (which would move generated).
  const r = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(r.code).toBe(2);
  expect(r.err).toContain("adaptrace stamp --verified first");
  expect(
    (
      await cli(dir, [
        "stamp",
        sender,
        "--verified",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const after = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(after.code).toBe(0);
  expect(after.out).toContain("verified");
});

test("without a hash, a change git sees is not taken as a wording fix", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-git-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", "-C", dir, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
      },
    });
    if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  };
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "init");
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "title: Set up the mail server",
      "title: Set up the SNS topic",
    ),
  );
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("git finds its content changed");
  expect((await review(dir, "--meaning-changed")).code).toBe(0);
});

test("without a hash, a body changed by hand is left to the person; nothing changed, as git confirms, is a review", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-git-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", "-C", dir, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
      },
    });
    if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  };
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "init");
  // Nothing changed, as git confirms: a review with verified.
  expect((await cli(dir, ["review", TASK, "--by", "human:sato"])).code).toBe(0);
  await editBody(dir);
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("adaptrace stamp --verified first");
  // stamp --verified records the wording fix with a hash; review then
  // settles the rest.
  expect(
    (
      await cli(dir, [
        "stamp",
        TASK,
        "--verified",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect((await review(dir)).code).toBe(0);
});

test("an empty review_requested goes with the review", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do",
      "state: to_do\nreview_requested: []",
    ),
  );
  expect((await review(dir)).code).toBe(0);
  expect("review_requested" in (await fm(dir))).toBe(false);
  // An empty key, too.
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do",
      "state: to_do\nreview_requested:",
    ),
  );
  expect((await review(dir)).code).toBe(0);
  expect("review_requested" in (await fm(dir))).toBe(false);
});

test("a document never recorded needs --meaning-changed", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(/^generated: .*\n/m, ""),
  );
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("has no record of its content");
  const m = await review(dir, "--meaning-changed", "--format", "json");
  expect(m.code).toBe(0);
  expect(JSON.parse(m.out).record).toBe("generated");
});

test("a title changed after the latest record is caught past an older request", async () => {
  const dir = await bundle(true);
  const p = join(dir, TASK);
  const retitle = async (from: string, to: string) =>
    writeFile(
      p,
      (await readFile(p, "utf8")).replace(`title: ${from}`, `title: ${to}`),
    );
  await retitle("Set up the mail server", "Set up the SNS topic");
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  // Back to the title the old request recorded, and the body edited.
  await retitle("Set up the SNS topic", "Set up the mail server");
  await editBody(dir);
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("its title, dependency keys or sources changed");
});

test("a dependency link added, taken back by hand, is not a wording fix", async () => {
  const dir = await bundle(true);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace("depends_on: /decisions/sns.md\n", ""),
  );
  await editBody(dir);
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("its title, dependency keys or sources changed");
});
