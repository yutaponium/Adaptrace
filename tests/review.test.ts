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
import { hashRecords } from "./hashed";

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

test("a title changed without a record is recorded with stamp first, not by review", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "title: Set up the mail server",
      "title: Set up the SNS topic",
    ),
  );
  // A person edits only the body by hand: with --meaning-changed too.
  for (const more of [[], ["--meaning-changed"]]) {
    const r = await review(dir, ...more);
    expect(r.code).toBe(2);
    expect(r.err).toContain("record that change with adaptrace stamp first");
  }
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  expect((await review(dir)).code).toBe(0);
});

test("supersede refuses to relink a dependency whose body was edited by hand, until it is recorded", async () => {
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
  const before = await readFile(join(dir, sender), "utf8");
  const supersede = async () =>
    await cli(dir, [
      "supersede",
      "decisions/mail.md",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--write",
    ]);
  // A review request written over the edit would hide it from validate
  // (v3.0.0 has no git check to fall back on).
  const refused = await supersede();
  expect(refused.code).toBe(2);
  expect(refused.err).toContain(`${sender}: the content (body) changed`);
  expect(refused.err).toContain("then run supersede again");
  expect(await readFile(join(dir, sender), "utf8")).toBe(before);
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
  expect((await supersede()).code).toBe(0);
  // The request now records the content after the rewrite.
  const requests = (await fm(dir, sender)).review_requested as Record<
    string,
    unknown
  >[];
  expect(requests[0]?.sha256).toBeDefined();
  const after = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(after.code).toBe(0);
  expect(after.out).toContain("verified");
});

test("without a hash, a change is recorded with stamp first, with --meaning-changed too", async () => {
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
  expect(r.err).toContain("has no hash");
  // --meaning-changed does not take a change git cannot tell apart either:
  // it is recorded with stamp first.
  const m = await review(dir, "--meaning-changed");
  expect(m.code).toBe(2);
  expect(m.err).toContain("has no hash");
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  expect((await review(dir)).code).toBe(0);
});

test("without a hash, review asks for stamp --backfill or stamp first", async () => {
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
  // Nothing changed, as git confirms: stamp --backfill adds the hash, and
  // review records the review.
  expect((await review(dir)).code).toBe(2);
  expect(
    (await cli(dir, ["stamp", "--backfill", "--by", "human:sato", "--write"]))
      .code,
  ).toBe(0);
  expect((await cli(dir, ["review", TASK, "--by", "human:sato"])).code).toBe(0);
  // A document without a hash again: a body edited by hand after a record
  // written without one.
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8"))
      .replace(/^verified: .*\n/m, "")
      .replace(
        /^generated: .*\n/m,
        "generated: { by: human:sato, at: 2026-12-01T10:00:00+09:00 }\n",
      ),
  );
  await editBody(dir);
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("add the hash with adaptrace stamp --backfill");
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
  for (const more of [[], ["--meaning-changed"]]) {
    const r = await review(dir, ...more);
    expect(r.code).toBe(2);
    expect(r.err).toContain("its title, dependency keys or sources changed");
  }
});

test("sources changed by hand are recorded with stamp first, with --meaning-changed too", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do\n",
      "state: to_do\nsources:\n  - title: Mail from the customer\n",
    ),
  );
  for (const more of [[], ["--meaning-changed"]]) {
    const r = await review(dir, ...more);
    expect(r.code).toBe(2);
    expect(r.err).toContain("record that change with adaptrace stamp first");
  }
});

test("content taken back by hand to an older request is not a review of nothing", async () => {
  const dir = await bundle(true);
  // link writes modified with its request, so a record written later is
  // dated after the request: the newest entry is the last write.
  const first = await fm(dir);
  expect((first.review_requested as { at: string }[])[0]?.at).toBe(
    (first.modified as { at: string }).at,
  );
  expect(
    (
      await cli(dir, [
        "link",
        TASK,
        "--add",
        "depends_on=/decisions/sms.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(
    (
      await cli(dir, [
        "settle",
        TASK,
        "--because",
        "/decisions/sms.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  // The first request is kept; the second dependency is removed by hand,
  // so the content matches that request again.
  const p = join(dir, TASK);
  const text = await readFile(p, "utf8");
  const back = text.replace(/\n {2}- \/decisions\/sms\.md/, "");
  expect(back).not.toBe(text);
  await writeFile(p, back);
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("its title, dependency keys or sources changed");
});

test("a legacy timestamp newer than a hashed request is a record without a hash", async () => {
  const dir = await bundle(true);
  const p = join(dir, TASK);
  const text = await readFile(p, "utf8");
  // A timestamp after the request, as an older version wrote it.
  await writeFile(
    p,
    text
      .replace("title: Set up the mail server", "title: Set up the SNS topic")
      .replace(/^generated: .*\n/m, "timestamp: 2099-01-01T00:00:00+09:00\n"),
  );
  const r = await review(dir, "--meaning-changed");
  expect(r.code).toBe(2);
  expect(r.err).toContain(
    "its newest record or review request has no hash this version reads",
  );
});

test("a dependency taken back by hand past a request without a hash is refused", async () => {
  const dir = await bundle(false);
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
  const p = join(dir, TASK);
  // An older version rewrote it with a request without a hash.
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do\n",
      "state: to_do\ndepends_on: /decisions/sns.md\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-12-01T10:00:00+09:00, because: /decisions/sns.md }\n",
    ),
  );
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "init");
  // Back to the hashed record's content by hand.
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace("depends_on: /decisions/sns.md\n", ""),
  );
  const r = await review(dir);
  expect(r.code).toBe(2);
  expect(r.err).toContain("has no hash this version reads");
});

test("stamp records a hand edit beside a dependency whose document is gone, and link removes it after", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do\n",
      "state: to_do\ndepends_on: /decisions/gone.md\n",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const r = await cli(dir, [
    "link",
    TASK,
    "--remove",
    "depends_on=/decisions/gone.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(r.code).toBe(0);
  expect((await fm(dir)).depends_on).toBeUndefined();
});

test("stamp still refuses a dependency on a URL", async () => {
  const dir = await bundle(false);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "state: to_do\n",
      "state: to_do\ndepends_on: https://example.com/spec\n",
    ),
  );
  const r = await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"]);
  expect(r.code).toBe(2);
  expect(r.err).toContain("validate reports errors");
});

test("supersede refuses an --at before a record of a document it rewrites", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const sender = "tasks/sender.md";
  const run = async (...args: string[]) =>
    (await cli(dir, [...args, "--by", "human:sato", "--write"])).code;
  expect(
    await run(
      "stamp",
      sender,
      "decisions/sns.md",
      "--at",
      "2026-11-30T10:00:00+09:00",
    ),
  ).toBe(0);
  expect(
    await run(
      "stamp",
      sender,
      "--verified",
      "--at",
      "2026-11-30T12:00:00+09:00",
    ),
  ).toBe(0);
  const r = await cli(dir, [
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-30T11:00:00+09:00",
    "--write",
  ]);
  expect(r.code).toBe(2);
  expect(r.err).toContain("give a later --at");
});
test("two supersedes at the same --at rewrite one document, and review takes it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  // The decisions supersede writes need a hash (v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"));
  const sender = "tasks/sender.md";
  const at = new Date(Date.now() + 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect((await run("stamp", sender)).code).toBe(0);
  // The second one meets the request the first wrote at the same time.
  for (const [from, to] of [
    ["decisions/mail.md", "decisions/sns.md"],
    ["decisions/sms.md", "decisions/gate.md"],
  ] as const) {
    const r = await run("supersede", from, to, "--at", at);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  }
  const requests = (await fm(dir, sender)).review_requested as unknown[];
  expect(requests).toHaveLength(2);
  const r = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
});
test("a second supersede over a body edited by hand refuses, with a comment by the request too", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  // The decisions supersede writes need a hash (v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"));
  const sender = "tasks/sender.md";
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect((await run("stamp", sender)).code).toBe(0);
  expect(
    (await run("supersede", "decisions/mail.md", "decisions/sns.md")).code,
  ).toBe(0);
  await editBody(dir, sender);
  const p = join(dir, sender);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "review_requested:\n",
      "review_requested:\n  # kept by hand\n",
    ),
  );
  const before = await readFile(p, "utf8");
  const r = await run("supersede", "decisions/sms.md", "decisions/sns.md");
  expect(r.code).toBe(2);
  // The body edited by hand is refused first: the request would hide it.
  expect(r.err).toContain(`${sender}: the content (body) changed`);
  expect(await readFile(p, "utf8")).toBe(before);
});
test("supersede keeps one newest request per new document, and review takes the content it left", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  // The decisions supersede writes need a hash (v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"));
  const sender = "tasks/sender.md";
  const p = join(dir, sender);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "  - /decisions/sms.md\n",
      "  - /decisions/sms.md\n  - /decisions/gate.md\n",
    ),
  );
  const run = async (...args: string[]) =>
    (await cli(dir, [...args, "--by", "human:sato", "--write"])).code;
  expect(await run("stamp", sender)).toBe(0);
  expect(await run("supersede", "decisions/mail.md", "decisions/sns.md")).toBe(
    0,
  );
  // A record after the first request: the next supersede adds one.
  expect(await run("stamp", sender)).toBe(0);
  expect(await run("supersede", "decisions/sms.md", "decisions/sns.md")).toBe(
    0,
  );
  // The second request is the newest: the third supersede keeps it.
  expect(await run("supersede", "decisions/gate.md", "decisions/sns.md")).toBe(
    0,
  );
  const requests = (await fm(dir, sender)).review_requested as unknown[];
  expect(requests).toHaveLength(2);
  const r = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
});
test("supersede refuses an --at before a link request of a document it rewrites", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const sender = "tasks/sender.md";
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect(
    (await run("stamp", sender, "--at", "2026-11-30T10:00:00+09:00")).code,
  ).toBe(0);
  expect(
    (
      await run(
        "link",
        sender,
        "--add",
        "depends_on=/requirements/notify.md",
        "--at",
        "2026-11-30T12:00:00+09:00",
      )
    ).code,
  ).toBe(0);
  const r = await run(
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--at",
    "2026-11-30T11:00:00+09:00",
  );
  expect(r.code).toBe(2);
  expect(r.err).toContain(
    "tasks/sender.md has a record or request at 2026-11-30T03:00:00Z, later than",
  );
});
test("supersede dates the new document after its own review request", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const sns = "decisions/sns.md";
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect((await run("stamp", sns, "--at", "2026-11-21T00:00:00Z")).code).toBe(
    0,
  );
  expect(
    (
      await run(
        "link",
        sns,
        "--add",
        "depends_on=/requirements/notify.md",
        "--at",
        "2026-11-25T00:00:00Z",
      )
    ).code,
  ).toBe(0);
  const r = await run(
    "supersede",
    "decisions/mail.md",
    sns,
    "--at",
    "2026-11-23T00:00:00Z",
  );
  expect(r.code).toBe(2);
  expect(r.err).toContain(
    "decisions/sns.md has a record or request at 2026-11-25T00:00:00Z, later than",
  );
  // Without --at, it is written after the request, and review takes it.
  expect((await run("supersede", "decisions/mail.md", sns)).code).toBe(0);
  const review = await cli(dir, ["review", sns, "--by", "human:sato"]);
  expect(review.err).toBe("");
  expect(review.code).toBe(0);
});
test("supersede dates the new document after a request of its own a little ahead, and skips a date it cannot read", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  // The decisions supersede writes need a hash (v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"));
  const sns = "decisions/sns.md";
  const p = join(dir, sns);
  const ahead = new Date(Date.now() + 3 * 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated: /m,
      `review_requested:\n  - { by: human:kato, at: ${ahead}, because: /requirements/notify.md }\n  - { by: human:kato, at: 2099-12-31, because: /requirements/notify.md }\ngenerated: `,
    ),
  );
  expect(
    (
      await cli(dir, [
        "supersede",
        "decisions/mail.md",
        sns,
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const generated = (await fm(dir, sns)).generated as { at: string };
  expect(Date.parse(generated.at)).toBeGreaterThan(Date.parse(ahead));
  expect(generated.at).not.toBe("2099-12-31");
  // review reads every request: the one without a time is fixed by hand.
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /\n {2}- \{ by: human:kato, at: 2099-12-31, [^\n]*/,
      "",
    ),
  );
  const r = await cli(dir, ["review", sns, "--by", "human:sato"]);
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
});
test("a second supersede over a body edited by hand refuses and keeps the hash of the open request", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  // The decisions supersede writes need a hash (v3.0.0).
  await hashRecords(dir, (p) => p.startsWith("decisions/"));
  const sender = "tasks/sender.md";
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect((await run("stamp", sender)).code).toBe(0);
  expect(
    (await run("supersede", "decisions/mail.md", "decisions/sns.md")).code,
  ).toBe(0);
  await editBody(dir, sender);
  const before = await readFile(join(dir, sender), "utf8");
  const r = await run("supersede", "decisions/sms.md", "decisions/sns.md");
  expect(r.code).toBe(2);
  expect(r.err).toContain(`${sender}: the content (body) changed`);
  expect(await readFile(join(dir, sender), "utf8")).toBe(before);
  // The open request keeps its hash, so validate still shows the edit.
  const requests = (await fm(dir, sender)).review_requested as Record<
    string,
    unknown
  >[];
  expect(requests).toHaveLength(1);
  expect(requests[0]?.sha256).toBeDefined();
});
