// adaptrace review (ADR-077): the person says whether the meaning changed
// and whether the files were reviewed; how the review is recorded follows
// from the document.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { editFrontmatter, parseDocument } from "../src/core/frontmatter";
import { baselined, hashRecords, stampFixture } from "./hashed";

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

// The supersede fixture with a hash in every latest record, and, with
// `request`, a review request on the task because of decisions/sns.md.
async function bundle(request: boolean): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  const at = "2026-11-30T10:00:00+09:00";
  await stampFixture(dir, ["decisions/sns.md", TASK], {
    by: "human:sato",
    at,
  });
  // The other documents follow the rules too (ADR-082), as migrate leaves
  // them: their latest records get the hash.
  await hashRecords(dir);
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

// The supersede fixture as migrate leaves it, with `stamped` recorded by
// a person at `at` (generated, or verified) first.
async function recorded(
  stamped: [string, string, boolean?][] = [],
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  for (const [path, at, verified] of stamped) {
    await stampFixture(dir, [path], { by: "human:sato", at }, { verified });
  }
  await hashRecords(dir);
  return dir;
}

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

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

test("review settles the requests with verified", async () => {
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

test("review records a document with no request", async () => {
  const dir = await bundle(false);
  const r = await review(dir, "--format", "json");
  expect(r.code).toBe(0);
  const json = JSON.parse(r.out);
  expect(json.record).toBe("verified");
  expect(json.settled).toEqual([]);
  expect(json.recorded).toEqual([]);
  // --because names a request, and there is none.
  const none = await review(dir, "--because", "/decisions/sns.md");
  expect(none.code).toBe(1);
  expect(none.err).toContain("has no review request");
});

test("a wording fix by hand: verified with the new hash, the requests settled in one write", async () => {
  const dir = await bundle(true);
  await editBody(dir);
  const generatedBefore = (await fm(dir)).generated;
  expect((await review(dir)).code).toBe(0);
  const after = await fm(dir);
  expect(after.review_requested).toBeUndefined();
  expect(after.generated).toEqual(generatedBefore);
  expect(await staleKinds(dir)).toEqual([]);
  expect(await errorsOf(dir)).toEqual([]);
});

test("--meaning-changed: generated, and refused when nothing changed", async () => {
  // No request and no dependency changed: nothing tells a change.
  const quiet = await bundle(false);
  const nothing = await review(quiet, "--meaning-changed");
  expect(nothing.code).toBe(1);
  expect(nothing.err).toContain("leave out --meaning-changed");
  const dir = await bundle(true);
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
  expect(other.code).toBe(1);
  expect(other.err).toContain("names no local file");
  // A file it names that cannot be read.
  await rm(join(dir, "spec.txt"));
  const gone = await review(dir, "--files");
  expect(gone.code).toBe(1);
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
    expect(r.code).toBe(1);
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
  expect(refused.code).toBe(1);
  expect(refused.err).toContain(`${sender}: the content (body) changed`);
  expect(refused.err).toContain("then run supersede again");
  expect(await readFile(join(dir, sender), "utf8")).toBe(before);
  expect(
    (await cli(dir, ["review", sender, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  expect((await supersede()).code).toBe(0);
  // The request now records the content after the rewrite.
  const requests = (await fm(dir, sender)).review_requested as Record<
    string,
    unknown
  >[];
  expect(requests[0]?.sha256).toBeUndefined();
  expect((await fm(dir, sender)).content_sha256).toBeDefined();
  const after = await cli(dir, ["review", sender, "--by", "human:sato"]);
  expect(after.code).toBe(0);
  expect(after.out).toContain("verified");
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
  // Written by hand, never recorded: no generated, nor content_sha256.
  await writeFile(
    p,
    (await readFile(p, "utf8"))
      .replace(/^generated: .*\n/m, "")
      .replace(/^content_sha256: .*\n/m, ""),
  );
  const r = await review(dir);
  expect(r.code).toBe(1);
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
  expect(r.code).toBe(1);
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
    expect(r.code).toBe(1);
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
    expect(r.code).toBe(1);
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
        "review",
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
  expect(r.code).toBe(1);
  expect(r.err).toContain("its title, dependency keys or sources changed");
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
  expect(r.code).toBe(1);
  expect(r.err).toContain("validate reports errors");
});

test("supersede refuses an --at before a record of a document it rewrites", async () => {
  const sender = "tasks/sender.md";
  const dir = await recorded([
    [sender, "2026-11-30T10:00:00+09:00"],
    ["decisions/sns.md", "2026-11-30T10:00:00+09:00"],
    [sender, "2026-11-30T12:00:00+09:00", true],
  ]);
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
  expect(r.code).toBe(1);
  expect(r.err).toContain("give a later --at");
});
test("two supersedes at the same --at rewrite one document, and review takes it", async () => {
  const sender = "tasks/sender.md";
  const dir = await recorded([[sender, now()]]);
  const at = new Date(Date.now() + 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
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
  const sender = "tasks/sender.md";
  const dir = await recorded([[sender, now()]]);
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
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
  expect(r.code).toBe(1);
  // The body edited by hand is refused first: the request would hide it.
  expect(r.err).toContain(`${sender}: the content (body) changed`);
  expect(await readFile(p, "utf8")).toBe(before);
});
test("supersede keeps one newest request per new document, and review takes the content it left", async () => {
  const sender = "tasks/sender.md";
  const dir = await recorded([[sender, now()]]);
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
  const sender = "tasks/sender.md";
  const dir = await recorded([[sender, "2026-11-30T10:00:00+09:00"]]);
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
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
  expect(r.code).toBe(1);
  expect(r.err).toContain(
    "tasks/sender.md has a record or request at 2026-11-30T03:00:00Z, later than",
  );
});
test("supersede dates the new document after its own review request", async () => {
  const sns = "decisions/sns.md";
  const dir = await recorded([[sns, "2026-11-21T00:00:00Z"]]);
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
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
  expect(r.code).toBe(1);
  expect(r.err).toContain(
    "decisions/sns.md has a record or request at 2026-11-25T00:00:00Z, later than",
  );
  // Without --at, it is written after the request, and review takes it.
  expect((await run("supersede", "decisions/mail.md", sns)).code).toBe(0);
  const review = await cli(dir, ["review", sns, "--by", "human:sato"]);
  expect(review.err).toBe("");
  expect(review.code).toBe(0);
});
test("supersede dates the new document after a request of its own a little ahead, and refuses a request it cannot read", async () => {
  const dir = await recorded();
  const sns = "decisions/sns.md";
  const p = join(dir, sns);
  const ahead = new Date(Date.now() + 3 * 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const text = await readFile(p, "utf8");
  const supersede = () =>
    cli(dir, [
      "supersede",
      "decisions/mail.md",
      sns,
      "--by",
      "human:sato",
      "--write",
    ]);
  // A request without a time is refused at the entry (ADR-082).
  await writeFile(
    p,
    text.replace(
      /^generated: /m,
      `review_requested:\n  - { by: human:kato, at: 2099-12-31, because: /requirements/notify.md }\ngenerated: `,
    ),
  );
  const refused = await supersede();
  expect(refused.code).toBe(1);
  expect(refused.err).toContain(
    "decisions/sns.md: it has a review request that cannot be read",
  );
  // A request a little ahead, with the hash of the content.
  await writeFile(
    p,
    baselined(
      editFrontmatter(text, {
        review_requested: [
          { by: "human:kato", at: ahead, because: "/requirements/notify.md" },
        ],
      }),
      sns,
    ),
  );
  const r = await supersede();
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  const generated = (await fm(dir, sns)).generated as { at: string };
  expect(Date.parse(generated.at)).toBeGreaterThan(Date.parse(ahead));
  const review = await cli(dir, ["review", sns, "--by", "human:sato"]);
  expect(review.err).toBe("");
  expect(review.code).toBe(0);
});
test("a second supersede over a body edited by hand refuses and keeps content_sha256", async () => {
  const sender = "tasks/sender.md";
  const dir = await recorded([[sender, now()]]);
  const run = async (...args: string[]) =>
    await cli(dir, [...args, "--by", "human:sato", "--write"]);
  expect(
    (await run("supersede", "decisions/mail.md", "decisions/sns.md")).code,
  ).toBe(0);
  await editBody(dir, sender);
  const before = await readFile(join(dir, sender), "utf8");
  const r = await run("supersede", "decisions/sms.md", "decisions/sns.md");
  expect(r.code).toBe(1);
  expect(r.err).toContain(`${sender}: the content (body) changed`);
  expect(await readFile(join(dir, sender), "utf8")).toBe(before);
  // content_sha256 stays as it was, so validate still shows the edit.
  const requests = (await fm(dir, sender)).review_requested as Record<
    string,
    unknown
  >[];
  expect(requests).toHaveLength(1);
  expect(requests[0]?.sha256).toBeUndefined();
  expect((await fm(dir, sender)).content_sha256).toBeDefined();
});

test("--keep-requests records a wording fix with verified and settles no request (ADR-089)", async () => {
  const dir = await bundle(true);
  await editBody(dir);
  const generatedBefore = (await fm(dir)).generated;
  const requestsBefore = (await fm(dir)).review_requested;
  const r = await review(dir, "--keep-requests", "--format", "json");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).settled).toEqual([]);
  const after = await fm(dir);
  expect(after.review_requested).toEqual(requestsBefore);
  expect(after.generated).toEqual(generatedBefore);
  expect(after.verified).toBeDefined();
  // The edit is recorded; the request is left, and the dependency it is
  // about stays not reviewed against (ADR-094).
  expect(await staleKinds(dir)).toEqual([
    "older-than-dependency",
    "review-requested",
  ]);
  // Not with a change of meaning (stamp records it), nor with --because,
  // nor on a document with no request.
  const meaning = await review(dir, "--keep-requests", "--meaning-changed");
  expect(meaning.code).toBe(2);
  expect(meaning.err).toContain(
    "record a change of meaning with adaptrace stamp",
  );
  const because = await review(
    dir,
    "--keep-requests",
    "--because",
    "/decisions/sns.md",
  );
  expect(because.code).toBe(2);
  expect(because.err).toContain("leave out --because");
  const plain = await bundle(false);
  const none = await review(plain, "--keep-requests");
  expect(none.code).toBe(1);
  expect(none.err).toContain("has no review request");
});

test("--keep-requests leaves review_requested as written, a comment in it too", async () => {
  const dir = await bundle(true);
  const p = join(dir, TASK);
  // A comment on the key: the list is never rewritten, so it stays.
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^review_requested:/m,
      "review_requested: # pending",
    ),
  );
  await editBody(dir);
  const block = (text: string) =>
    /^review_requested:[^\n]*\n(?:[ -][^\n]*\n)*/m.exec(text)?.[0];
  const before = block(await readFile(p, "utf8"));
  expect(before).toContain("# pending");
  const r = await review(dir, "--keep-requests", "--write");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(block(await readFile(p, "utf8"))).toBe(before);
});

test("validate advises --keep-requests for a body edited by hand with requests left", async () => {
  const dir = await bundle(true);
  await editBody(dir);
  const advice = validateAll(await loadBundle(dir))
    .filter((i) => i.file === TASK && i.code === "stale-generated")
    .map((i) => i.message);
  expect(advice.join("\n")).toContain("--keep-requests");
  expect(advice.join("\n")).toContain("keepRequests");
  const plain = await bundle(false);
  await editBody(plain);
  const none = validateAll(await loadBundle(plain))
    .filter((i) => i.file === TASK && i.code === "stale-generated")
    .map((i) => i.message);
  expect(none.length).toBe(1);
  expect(none.join("\n")).not.toContain("keep-requests");
});

test("--meaning-changed with the body unchanged: recorded when a request tells the meaning may have changed (ADR-098)", async () => {
  const dir = await bundle(true);
  const generatedBefore = (await fm(dir)).generated;
  const r = await review(dir, "--meaning-changed", "--format", "json");
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).record).toBe("generated");
  const after = await fm(dir);
  expect(after.generated).not.toEqual(generatedBefore);
  expect(after.review_requested).toBeUndefined();
  expect(await errorsOf(dir)).toEqual([]);
  // Afterwards nothing tells a change: refused.
  const again = await review(dir, "--meaning-changed");
  expect(again.code).toBe(1);
  expect(again.err).toContain("no dependency changed since its review");
});

test("--meaning-changed with the body unchanged: a change of a dependency told to the dependents, after --ack (ADR-098)", async () => {
  const dir = await bundle(false);
  // Reviewed against sns as it is now.
  expect(
    (
      await cli(dir, [
        "link",
        TASK,
        "--add",
        "depends_on=/decisions/sns.md",
        "--reviewed",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  // sns changes its meaning: setup is older than it.
  await editBody(dir, "decisions/sns.md");
  expect(
    (
      await cli(dir, [
        "stamp",
        "decisions/sns.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(await staleKinds(dir)).toEqual(["older-than-dependency"]);
  const generatedBefore = (await fm(dir)).generated;
  // The check before a review still applies.
  const unacked = await review(dir, "--meaning-changed");
  expect(unacked.code).toBe(1);
  expect(unacked.err).toContain("older than decisions/sns.md");
  const r = await review(
    dir,
    "--meaning-changed",
    "--ack",
    "decisions/sns.md",
    "--format",
    "json",
  );
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).record).toBe("generated");
  expect((await fm(dir)).generated).not.toEqual(generatedBefore);
  expect(await staleKinds(dir)).toEqual([]);
  expect(await errorsOf(dir)).toEqual([]);
  // stamp, with the content unchanged, names review --meaning-changed.
  const s = await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"]);
  expect(s.code).toBe(1);
  expect(s.err).toContain("--meaning-changed");
});

// The VS Code extension previews, then writes in another run: what the
// preview planned from (readSha256) is given back with --expect-sha256, and
// a change in between, of the document or of a dependency, is refused
// (ADR-130).
const json = (out: string) => JSON.parse(out) as Record<string, unknown>;
const refusedCode = (out: string) =>
  (json(out).refused as { code: string }[] | undefined)?.[0]?.code;

test("review tells what it planned from, and --expect-sha256 refuses a change since", async () => {
  const dir = await bundle(false);
  await editBody(dir);
  const preview = () =>
    cli(dir, ["review", TASK, "--by", "human:sato", "--format", "json"]);
  const first = await preview();
  expect(first.code).toBe(0);
  const hash = json(first.out).readSha256 as string;
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  // The same files: the same value.
  expect(json((await preview()).out).readSha256).toBe(hash);
  // The document changed after the preview: nothing is written.
  await writeFile(
    join(dir, TASK),
    `${await readFile(join(dir, TASK), "utf8")}More.\n`,
  );
  const before = await readFile(join(dir, TASK), "utf8");
  const refused = await review(
    dir,
    "--expect-sha256",
    hash,
    "--format",
    "json",
  );
  expect(refused.code).toBe(1);
  expect(refusedCode(refused.out)).toBe("changed-after-read");
  expect(await readFile(join(dir, TASK), "utf8")).toBe(before);
  // As previewed: written.
  const again = json((await preview()).out).readSha256 as string;
  const ok = await review(dir, "--expect-sha256", again, "--format", "json");
  expect(ok.code).toBe(0);
  expect(json(ok.out).written).toBe(true);
  // Not a SHA-256: a usage error. Nor with what readSha256 does not
  // cover: the body file, and the files --files records.
  expect((await review(dir, "--expect-sha256", "abc")).code).toBe(2);
  for (const more of [["--files"], ["--body-file", "x.body"]]) {
    const r = await review(dir, "--expect-sha256", again, ...more);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--expect-sha256 does not cover");
  }
});

test("--expect-sha256 refuses a dependency recorded anew after the preview", async () => {
  const dir = await bundle(false);
  // tasks/sender.md depends on decisions/mail.md.
  const SENDER = "tasks/sender.md";
  await editBody(dir, SENDER);
  const run = (...more: string[]) =>
    cli(dir, [
      "review",
      SENDER,
      "--by",
      "human:sato",
      "--format",
      "json",
      ...more,
    ]);
  const hash = json((await run()).out).readSha256 as string;
  // Recorded anew meanwhile: the review would be of a version not seen.
  await editBody(dir, "decisions/mail.md");
  const stamped = await cli(dir, [
    "stamp",
    "decisions/mail.md",
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(stamped.code).toBe(0);
  const refused = await run(
    "--ack",
    "/decisions/mail.md",
    "--expect-sha256",
    hash,
    "--write",
  );
  expect(refused.code).toBe(1);
  expect(refusedCode(refused.out)).toBe("changed-after-read");
});

test("--expect-sha256 refuses a dependency made after the preview", async () => {
  const dir = await bundle(false);
  // A dependency not there yet: review leaves it as it is. Made after the
  // preview, it joins what the record is planned from.
  const path = join(dir, TASK);
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      /^title: (.*)$/m,
      "title: $1\ndepends_on: /decisions/later.md",
    ),
  );
  const fix = await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"]);
  expect(fix.code).toBe(0);
  await editBody(dir);
  const run = (...more: string[]) =>
    cli(dir, [
      "review",
      TASK,
      "--by",
      "human:sato",
      "--format",
      "json",
      ...more,
    ]);
  const hash = json((await run()).out).readSha256 as string;
  await writeFile(
    join(dir, "decisions/later.md"),
    "---\ntype: Decision\ntitle: Later\n---\n\nText.\n",
  );
  const refused = await run("--expect-sha256", hash, "--write");
  expect(refused.code).toBe(1);
  expect(refusedCode(refused.out)).toBe("changed-after-read");
});

test("stamp tells what it planned from, the dependents a first record writes included", async () => {
  const dir = await bundle(false);
  await editBody(dir);
  const stamp = (...more: string[]) =>
    cli(dir, [
      "stamp",
      TASK,
      "--by",
      "human:sato",
      "--format",
      "json",
      ...more,
    ]);
  const preview = await stamp();
  expect(preview.code).toBe(0);
  const hash = json(preview.out).readSha256 as string;
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  const wrong = await stamp("--expect-sha256", "0".repeat(64), "--write");
  expect(wrong.code).toBe(1);
  expect(refusedCode(wrong.out)).toBe("changed-after-read");
  const ok = await stamp("--expect-sha256", hash, "--write");
  expect(ok.code).toBe(0);
  expect(
    (json(ok.out).changes as { written: boolean }[]).every((c) => c.written),
  ).toBe(true);
});
