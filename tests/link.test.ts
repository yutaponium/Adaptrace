import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { addReviewRequest, parseDocument } from "../src/core/frontmatter";
import { buildGraph } from "../src/core/graph";
import { baselineHash, documentHash } from "../src/core/hash";
import { lastUpdated } from "../src/core/history";
import { stale } from "../src/core/impact";
import { asked, putDocs } from "./ask";
import { hashRecords, stampFixture } from "./hashed";

afterEach(() => {
  mock.restore();
});

function capture() {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return {
    out: () => log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: () => error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
}

const read = (dir: string, path: string) => readFile(join(dir, path), "utf8");

const fm = async (dir: string, path: string) => {
  const parsed = parseDocument(await read(dir, path));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed.frontmatter;
};

// A bundle outside git: the hash is checked without it.
async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-link-"));
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  return dir;
}

// The latest record of the document gets a hash, as after stamp --backfill.
async function stamped(dir: string, path: string, at: string) {
  await stampFixture(dir, [path], { by: "human:sato", at });
}

async function staleOf(dir: string, path: string) {
  const bundle = await loadBundle(dir);
  return (
    stale(bundle, buildGraph(bundle), lastUpdated(bundle)).stale.find(
      (d) => d.path === path,
    )?.reasons ?? []
  );
}

// The issues validate reports, but the fixture's records without a hash
// (missing-content-hash): only the documents a test stamps have one.
async function issues(dir: string) {
  return validateAll(await loadBundle(dir)).filter(
    (i) => i.code !== "missing-content-hash",
  );
}

test("link: a new dependency gets a review request with the hash, review removes it with verified", async () => {
  const dir = await copy();
  // Without a hash in the latest record, the request could not tell a
  // change made before from the rewrite.
  let io = capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("it has no content_sha256");
  mock.restore();
  await stamped(dir, "tasks/setup.md", "2026-11-06T10:00:00+09:00");
  // The new dependency has a hash, so it is compared (ADR-088).
  await hashRecords(dir, (p) => p === "decisions/sns.md");
  io = capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(io.out()).toContain("review_requested  (written)");
  expect(io.out()).toContain("record the review with adaptrace review");
  mock.restore();
  const after = await fm(dir, "tasks/setup.md");
  expect(after.depends_on).toBe("/decisions/sns.md");
  const [request] = after.review_requested as Record<string, unknown>[];
  expect(request?.by).toBe("adaptrace/link");
  expect(request?.because).toBe("/decisions/sns.md");
  expect(request?.sha256).toBeUndefined();
  expect(baselineHash(after).kind).toBe("hash");
  expect((after.modified as Record<string, unknown>).by).toBe("human:sato");
  // generated stays; the rewrite is not a missed record.
  expect((after.generated as Record<string, unknown>).at).toBe(
    "2026-11-06T10:00:00+09:00",
  );
  expect(await issues(dir)).toEqual([]);
  expect((await staleOf(dir, "tasks/setup.md")).map((r) => r.kind)).toEqual([
    "older-than-dependency",
    "review-requested",
  ]);
  // A later record does not settle it (ADR-067).
  capture();
  expect(
    await run([
      "stamp",
      "tasks/setup.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  // Nor does it review the new dependency: a generated records an edit
  // (ADR-088).
  expect((await staleOf(dir, "tasks/setup.md")).map((r) => r.kind)).toEqual([
    "older-than-dependency",
    "review-requested",
  ]);
  // settle: the new dependency is the one reviewed, so no --ack.
  io = capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--by",
      "human:kato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const settled = await fm(dir, "tasks/setup.md");
  expect(settled.review_requested).toBeUndefined();
  const verified = settled.verified as Record<string, unknown>;
  expect(verified.by).toBe("human:kato");
  expect(baselineHash(settled).kind).toBe("hash");
  expect(await staleOf(dir, "tasks/setup.md")).toEqual([]);
  expect(await issues(dir)).toEqual([]);
});

test("link --reviewed writes verified, not a request; removing alone writes only modified (ADR-090)", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--reviewed",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  let after = await fm(dir, "tasks/account.md");
  expect(after.review_requested).toBeUndefined();
  expect(after.depends_on).toEqual([
    "../decisions/mail.md",
    "/decisions/sns.md",
  ]);
  expect(baselineHash(after).kind).toBe("hash");
  expect(await staleOf(dir, "tasks/account.md")).toEqual([]);
  const reviewed = after.verified;
  const generated = after.generated;
  const modified = after.modified;
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/mail.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  after = await fm(dir, "tasks/account.md");
  expect(after.depends_on).toEqual(["/decisions/sns.md"]);
  // An edit: no review and no change of meaning.
  expect(after.verified).toEqual(reviewed);
  expect(after.generated).toEqual(generated);
  expect(after.modified).not.toEqual(modified);
  expect(await staleOf(dir, "tasks/account.md")).toEqual([]);
  expect(await issues(dir)).toEqual([]);
});

test("a record that would cover a change of another dependency is refused without --ack", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  // The decision it depends on changes after it.
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  for (const args of [
    ["review", "tasks/account.md"],
    [
      "link",
      "tasks/account.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--reviewed",
    ],
  ]) {
    const io = capture();
    expect(await run([...args, "--by", "human:sato", "--bundle", dir])).toBe(1);
    expect(io.err()).toContain(
      "tasks/account.md is older than decisions/mail.md",
    );
    mock.restore();
  }
  // A review request does not settle anything, so it is not checked.
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  let io = capture();
  expect(
    await run([
      "review",
      "tasks/account.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("give --ack for each");
  mock.restore();
  io = capture();
  expect(
    await run([
      "review",
      "tasks/account.md",
      "--ack",
      "/decisions/mail.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  expect(await staleOf(dir, "tasks/account.md")).toEqual([]);
  // stamp records no review, so it takes no --ack (ADR-089).
  io = capture();
  expect(
    await run([
      "stamp",
      "tasks/account.md",
      "--ack",
      "/decisions/mail.md",
      "--by",
      "x",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("--ack is only for migrate, link and review");
});

test("review: --because picks requests, --meaning-changed records generated", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/setup.md", "2026-11-21T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  expect(
    ((await fm(dir, "tasks/setup.md")).review_requested as unknown[]).length,
  ).toBe(2);
  const io = capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--because",
      "/decisions/gate.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("no review request because of /decisions/gate.md");
  mock.restore();
  capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--because",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const left = (await fm(dir, "tasks/setup.md")).review_requested as Record<
    string,
    unknown
  >[];
  expect(left.map((r) => r.because)).toEqual(["/requirements/notify.md"]);
  // The body changed in the review, with its meaning.
  const path = join(dir, "tasks/setup.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nFor SMS too.\n`);
  capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--meaning-changed",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const done = await fm(dir, "tasks/setup.md");
  expect(done.review_requested).toBeUndefined();
  expect((done.generated as Record<string, unknown>).by).toBe("human:sato");
  expect(await issues(dir)).toEqual([]);
});

test("link on a draft records generated; bad keys and targets are refused", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/setup.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "work_state: to_do",
      "status: draft\nwork_state: to_do",
    ),
  );
  // The draft follows the rules (ADR-082): its record has the hash.
  await hashRecords(dir, (p) => p === "tasks/setup.md");
  capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const after = await fm(dir, "tasks/setup.md");
  expect(after.review_requested).toBeUndefined();
  expect((after.generated as Record<string, unknown>).by).toBe("human:sato");
  expect(baselineHash(after).kind).toBe("hash");
  // A refusal by the bundle exits with 1, a usage error with 2 (ADR-095).
  for (const [args, message, exit] of [
    [
      ["--add", "supersedes=/decisions/sns.md"],
      "a Task cannot have supersedes",
      1,
    ],
    [["--add", "depends_on=/decisions/sns.md"], "already has depends_on", 1],
    [["--add", "depends_on=/decisions/none.md"], "is not a document", 2],
    [["--add", "depends_on=/tasks/setup.md"], "cannot depend on itself", 2],
    [["--remove", "depends_on=/decisions/mail.md"], "has no depends_on", 1],
    [["--add", "depends_on"], "takes key=/path", 2],
    [[], "nothing to change", 2],
    [
      ["--remove", "depends_on=/decisions/sns.md", "--reviewed"],
      "--reviewed is for",
      2,
    ],
  ] as const) {
    const io = capture();
    expect(
      await run([
        "link",
        "tasks/setup.md",
        ...args,
        "--by",
        "human:sato",
        "--bundle",
        dir,
      ]),
    ).toBe(exit);
    expect(io.err()).toContain(message);
    mock.restore();
  }
});

test("round 1: --ack is resolved as a path, unreadable requests and duplicates are handled", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  // review --ack takes /path as link does, and refuses a typo.
  let io = capture();
  expect(
    await run([
      "review",
      "tasks/account.md",
      "--ack",
      "nope.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("--ack 'nope.md' is not a document");
  mock.restore();
  capture();
  expect(
    await run([
      "review",
      "tasks/account.md",
      "--ack",
      "/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  mock.restore();
  // --ack with a review request: not a review, so refused.
  io = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--ack",
      "/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("--ack is for a record of a review");
  mock.restore();
  // Removed and added back: nothing changes.
  io = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/mail.md",
      "--add",
      "depends_on=/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("changes nothing");
  mock.restore();
  // A request stale cannot read is not removed silently.
  const path = join(dir, "tasks/account.md");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      "\ngenerated:",
      "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01, because: /decisions/gone.md }\ngenerated:",
    ),
  );
  io = capture();
  expect(
    await run(["review", "tasks/account.md", "--by", "h", "--bundle", dir]),
  ).toBe(1);
  // The entry check refuses it (ADR-082).
  expect(io.err()).toContain("a review request that cannot be read");
  expect(io.err()).toContain(
    "adaptrace migrate <document> --reviewed --by <you>",
  );
  mock.restore();
  // A because that no longer exists is matched as written.
  await writeFile(
    path,
    addReviewRequest(
      text,
      {
        by: "adaptrace/supersede",
        at: "2026-11-01T10:00:00+09:00",
        because: "/decisions/gone.md",
        sha256: documentHash(text, "tasks/account.md"),
      },
      "generated",
    ) ?? text,
  );
  io = capture();
  await run([
    "review",
    "tasks/account.md",
    "--because",
    "/decisions/gone.md",
    "--by",
    "h",
    "--bundle",
    dir,
  ]);
  expect(io.err()).not.toContain("is not a document");
  expect(io.err()).not.toContain("no review request");
  expect(io.err()).not.toContain("adaptrace migrate");
});

test("round 1: a dependency written twice is removed whole", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - /decisions/mail.md\n  - ../decisions/mail\n  - /decisions/gate.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  expect((await fm(dir, "tasks/account.md")).depends_on).toEqual([
    "/decisions/gate.md",
  ]);
});

test("round 1 (Gemini): a dependency on a document that no longer exists can be removed", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  const gone = join(dir, "decisions/gone.md");
  await writeFile(
    gone,
    "---\ntype: Decision\ntitle: Gone\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# Gone\n",
  );
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/gone.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  await rm(gone);
  const io = capture();
  const code = await run([
    "link",
    "tasks/account.md",
    "--remove",
    "depends_on=/decisions/gone.md",
    "--by",
    "h",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(io.err()).toBe("");
  expect(code).toBe(0);
  mock.restore();
  expect((await fm(dir, "tasks/account.md")).depends_on).toEqual([
    "../decisions/mail.md",
  ]);
});

test("round 2: re-pointing with another removal, requests of a removed dependency, ID forms", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md\nsatisfies: /requirements/notify.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/gate.md",
      "--remove",
      "satisfies=/requirements/notify.md",
      "--add",
      "depends_on=/requirements/notify.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  let after = await fm(dir, "tasks/account.md");
  expect(after.depends_on).toEqual([
    "../decisions/mail.md",
    "/requirements/notify.md",
  ]);
  expect((after.review_requested as unknown[]).length).toBe(1);
  // Changing one's mind: the request for it goes with the dependency.
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=requirements/notify",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  after = await fm(dir, "tasks/account.md");
  expect(after.review_requested).toBeUndefined();
  expect(after.depends_on).toEqual(["../decisions/mail.md"]);
  expect(await staleOf(dir, "tasks/account.md")).toEqual([]);
});

test("round 2: assess proposes no verified while another dependency changed", async () => {
  const { assess } = await import("../src/llm/llm");
  const { assessContext } = await import("../src/llm/assess");
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  for (const d of ["decisions/mail.md", "decisions/gate.md"]) {
    const p = join(dir, d);
    await writeFile(p, `${await readFile(p, "utf8")}\nChanged.\n`);
    await stamped(dir, d, "2026-11-07T10:00:00+09:00");
  }
  const bundle = await loadBundle(dir);
  const ctx = await assessContext(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    "decisions/mail.md",
  );
  const results = await assess(bundle, ctx, {
    command: `echo '{"verdict":"none","reason":"still holds","body":null}'`,
    by: "llm:x",
    now: "2026-12-01T00:00:00Z",
    timeoutMs: 10000,
  });
  const result = results.find((r) => r.path === "tasks/account.md");
  expect(result?.proposal).toBeNull();
  expect(result?.error).toBeUndefined();
  expect(result?.withheld).toContain("also older than decisions/gate.md");
});

test("round 3: a request stays while another key still names the dependency; cycles are refused", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      'depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md\nderived_from: /decisions/gate.md\nsatisfies: /tasks/setup.md\nreview_requested:\n  - { by: adaptrace/link, at: 2026-11-05T12:00:00+09:00, because: /decisions/gate.md, sha256: { frontmatter: "v1:0000000000000000000000000000000000000000000000000000000000000000", body: "v1:0000000000000000000000000000000000000000000000000000000000000000" } }',
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/gate.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  expect(
    ((await fm(dir, "tasks/account.md")).review_requested as unknown[]).length,
  ).toBe(1);
  // Of two documents still worked on: what a finalized decision depends on is
  // a record of its time, and makes no cycle (ADR-134).
  await stamped(dir, "tasks/setup.md", "2026-11-06T10:00:00+09:00");
  await hashRecords(dir);
  const io = capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/tasks/account.md",
      "--reviewed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("would be in a cycle");
});

test("round 4: blocks does not keep a removed dependency checked; --reviewed on a draft is refused", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on: ../decisions/mail.md\nblocks: /decisions/mail.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  mock.restore();
  const setup = join(dir, "tasks/setup.md");
  await writeFile(
    setup,
    (await readFile(setup, "utf8")).replace(
      "work_state: to_do",
      "status: draft\nwork_state: to_do",
    ),
  );
  await hashRecords(dir, (p) => p === "tasks/setup.md");
  const io = capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--reviewed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("leave out --reviewed");
});

test("round 6: reviewing one request leaves the other's dependency to its own request; --meaning-changed needs a change", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/setup.md", "2026-11-06T10:00:00+09:00");
  for (const d of ["/decisions/sns.md", "/requirements/notify.md"]) {
    capture();
    expect(
      await run([
        "link",
        "tasks/setup.md",
        "--add",
        `depends_on=${d}`,
        "--by",
        "h",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    mock.restore();
  }
  // notify is older than setup; make it newer.
  const notify = join(dir, "requirements/notify.md");
  await writeFile(notify, `${await readFile(notify, "utf8")}\nChanged.\n`);
  await stamped(dir, "requirements/notify.md", "2026-11-21T10:00:00+09:00");
  // The request tells the meaning may have changed with the body as it
  // is (ADR-098): --meaning-changed is planned.
  capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--because",
      "/decisions/sns.md",
      "--meaning-changed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  mock.restore();
  capture();
  expect(
    await run([
      "review",
      "tasks/setup.md",
      "--because",
      "/decisions/sns.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  expect((await staleOf(dir, "tasks/setup.md")).map((r) => r.kind)).toContain(
    "review-requested",
  );
});

test("round 6: a document with no record takes its first record without --ack (ADR-097)", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(/generated: .*\n/, ""),
  );
  const io = capture();
  expect(
    await run([
      "review",
      "tasks/account.md",
      "--meaning-changed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  expect(io.err()).not.toContain("older than");
});

test("round 8: a dependency with an open request is left out for review; link's advice fits the document", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  // sns is newer than the document, but its request keeps it listed.
  capture();
  expect(
    await run(["review", "tasks/account.md", "--by", "h", "--bundle", dir]),
  ).toBe(0);
  mock.restore();
  // No record at all: backfill cannot help, so it is not advised.
  const setup = join(dir, "tasks/setup.md");
  await writeFile(
    setup,
    (await readFile(setup, "utf8")).replace(/generated: .*\n/, ""),
  );
  const io = capture();
  expect(
    await run([
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  const first = io.err().split("\n")[0] ?? "";
  expect(first).not.toContain("--backfill");
  expect(first).toContain("adaptrace stamp");
});

test("final Gemini: a change without a record is refused when an unhashed request is dropped", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  // An old request without a hash, and a body changed without a record.
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\ngenerated:",
      )
      .concat("\nChanged without a record.\n"),
  );
  const io = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/gate.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  // content_sha256 tells the change made without a record, whatever the
  // requests hold (ADR-086).
  expect(io.err()).toContain("(stale-generated)");
});

test("round 9: re-pointing after link is accepted", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "depends_on=/decisions/gate.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--remove",
      "depends_on=/decisions/gate.md",
      "--add",
      "depends_on=/requirements/notify.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  mock.restore();
});

test("requests on a document without content_sha256 are refused at the entry check, in the CLI and in MCP (ADR-082, ADR-086)", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  // Requests an earlier version wrote, and no content_sha256.
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace(/^content_sha256: .*\n/m, "")
      .replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/mail.md }\ngenerated:",
      ),
  );
  for (const args of [
    ["review", "tasks/account.md", "--because", "/decisions/mail.md"],
    ["link", "tasks/account.md", "--remove", "depends_on=/decisions/mail.md"],
  ]) {
    const io = capture();
    expect(await run([...args, "--by", "h", "--bundle", dir])).toBe(1);
    expect(io.err()).toContain("it has no content_sha256");
    expect(io.err()).toContain("adaptrace migrate");
    mock.restore();
  }
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const kept = (await client.callTool({
    name: "propose_review",
    arguments: {
      path: "tasks/account.md",
      because: ["/decisions/mail.md"],
      by: "h",
    },
  })) as { content: { text: string }[]; isError?: boolean };
  expect(kept.isError).toBe(true);
  expect(kept.content[0]?.text).toContain("it has no content_sha256");
  expect(kept.content[0]?.text).toContain(
    "call propose_migrate with reviewed: true and by",
  );
});

test("link writes supersedes in a draft to be finalized, and takes it off as an edit; a finalized one keeps it (ADR-134)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-link-"));
  await cp("tests/fixtures/health", dir, { recursive: true });
  await writeFile(
    join(dir, "decisions/next.md"),
    "---\ntype: Decision\ntitle: Next\ngenerated: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\n---\n\n# Next\n",
  );
  await hashRecords(dir);
  const link = async (path: string, ...args: string[]) => {
    const io = capture();
    const code = await run([
      "link",
      path,
      ...args,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--format",
      "json",
      "--write",
    ]);
    const [out, err] = [io.out(), io.err()];
    mock.restore();
    return { code, out, err };
  };
  const NEXT = "decisions/next.md";
  const added = await link(NEXT, "--add", "supersedes=/decisions/new.md");
  expect(added.err).toBe("");
  expect(added.code).toBe(0);
  // Nothing is replaced until it is finalized.
  expect((await fm(dir, NEXT)).supersedes).toBe("/decisions/new.md");
  expect((await fm(dir, "decisions/new.md")).status).toBeUndefined();
  const removed = await link(NEXT, "--remove", "supersedes=/decisions/new.md");
  expect(removed.err).toBe("");
  expect(removed.code).toBe(0);
  const after = await fm(dir, NEXT);
  expect(after.supersedes).toBeUndefined();
  expect(after.verified).toBeUndefined();
  // A finalized one is a record of what it replaced.
  const fixed = await link(
    "decisions/new.md",
    "--remove",
    "supersedes=/decisions/old.md",
  );
  expect(fixed.code).toBe(1);
  expect(fixed.err).toContain("is finalized and its supersedes cannot be");
  const other = await link(
    "decisions/old.md",
    "--add",
    "depends_on=/requirements/r.md",
  );
  expect(other.code).toBe(1);
  // What replaced it is linked instead (ADR-148).
  expect(JSON.parse(other.out).refused).toMatchObject([
    { code: "phase-not-allowed", action: "fix-command" },
  ]);
});

test("link --reviewed refuses a document never recorded, as review does (ADR-097)", async () => {
  const dir = await copy();
  // Written by hand, never recorded: no generated, nor content_sha256.
  await writeFile(
    join(dir, "tasks/hand.md"),
    "---\ntype: Task\ntitle: Hand\n---\n\n# Hand\n",
  );
  const args = [
    "link",
    "tasks/hand.md",
    "--add",
    "depends_on=/requirements/notify.md",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
  ];
  const io = capture();
  expect(await run([...args, "--reviewed"])).toBe(1);
  expect(io.err()).toContain(
    "tasks/hand.md has no record of its content (generated); record its content as it is with adaptrace stamp first",
  );
  // verified alone is not written.
  expect("verified" in (await fm(dir, "tasks/hand.md"))).toBe(false);
  expect(await run([...args, "--reviewed", "--meaning-changed"])).toBe(0);
  mock.restore();
  expect("generated" in (await fm(dir, "tasks/hand.md"))).toBe(true);
});

test("link --dedupe leaves a target written twice once, writing only modified (ADR-113)", async () => {
  const dir = await copy();
  const file = join(dir, "tasks/account.md");
  await writeFile(
    file,
    (await readFile(file, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/sns.md\n  - /decisions/mail.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  const before = await fm(dir, "tasks/account.md");
  const out = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--dedupe",
      "depends_on=/decisions/mail.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
      "--format",
      "json",
    ]),
  ).toBe(0);
  const result = JSON.parse(out.out());
  mock.restore();
  expect(result.record).toBe("modified");
  expect(result.deduped).toEqual([
    { key: "depends_on", to: "/decisions/mail.md" },
  ]);
  expect(result.removed).toEqual([]);
  const after = await fm(dir, "tasks/account.md");
  // The first entry stays, as it is written.
  expect(after.depends_on).toEqual([
    "../decisions/mail.md",
    "/decisions/sns.md",
  ]);
  expect(after.generated).toEqual(before.generated);
  expect(after.verified).toEqual(before.verified);
  expect(after.modified).not.toEqual(before.modified);
  expect(after.dependency_versions).toEqual(before.dependency_versions);
  expect(await issues(dir)).toEqual([]);

  // Once now: nothing to dedupe.
  const again = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--dedupe",
      "depends_on=/decisions/mail.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).not.toBe(0);
  expect(again.err()).toContain("only once");
  mock.restore();

  // A target whose document is gone: a usage error (--remove takes it off).
  const gone = capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--dedupe",
      "depends_on=/decisions/none.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(gone.err()).toContain("--remove");
  mock.restore();

  // With --meaning-changed alone, or given to --remove too: a usage error.
  for (const extra of [
    ["--meaning-changed"],
    ["--remove", "depends_on=/decisions/sns.md"],
  ]) {
    const refused = capture();
    expect(
      await run([
        "link",
        "tasks/account.md",
        "--dedupe",
        "depends_on=/decisions/sns.md",
        ...extra,
        "--by",
        "human:sato",
        "--bundle",
        dir,
      ]),
    ).toBe(2);
    expect(refused.err()).not.toBe("");
    mock.restore();
  }
});

const dated = { generated: { by: "human:a", at: "2026-01-02T10:00:00+09:00" } };
const settled = {
  type: "Decision",
  ...dated,
  decision_state: "accepted",
  finalized: dated.generated,
};

test("link judges each --add with those before it: amends names one document", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-link-"));
  putDocs(dir, {
    "d/a.md": settled,
    "d/b.md": settled,
    "d/n.md": { type: "Decision", ...dated },
    "d/two.md": { type: "Decision", ...dated, amends: ["/d/a.md", "/d/b.md"] },
    "d/one.md": { type: "Decision", ...dated, amends: "/d/a.md" },
  });
  const link = (path: string, ...args: string[]) =>
    asked(["link", path, ...args, "--by", "human:a", "--bundle", dir]);
  const both = await link(
    "d/n.md",
    "--add",
    "amends=/d/a.md",
    "--add",
    "amends=/d/b.md",
  );
  expect(both.code).toBe(1);
  expect(both.json.refused).toMatchObject([{ code: "phase-not-allowed" }]);
  expect(both.err).toContain("amends only one");
  // Changed for another in one command.
  const other = await link(
    "d/one.md",
    "--remove",
    "amends=/d/a.md",
    "--add",
    "amends=/d/b.md",
  );
  expect(other).toMatchObject({
    code: 0,
    json: { added: [{ to: "/d/b.md" }] },
  });
  const { json } = await asked(["validate", dir]);
  expect(json).toContainEqual(
    expect.objectContaining({ code: "invalid-replacement", file: "d/two.md" }),
  );
  await rm(dir, { recursive: true, force: true });
});

test("link judges --add without what the same command removes: it breaks a cycle", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-link-"));
  const task = { type: "Task", ...dated };
  putDocs(dir, {
    "t/x.md": { ...task, depends_on: "/t/y.md" },
    "t/y.md": { ...task, depends_on: "/t/x.md" },
    "t/z.md": task,
  });
  const args = ["link", "t/x.md", "--by", "human:a", "--bundle", dir];
  const add = ["--add", "depends_on=/t/z.md"];
  const swapped = await asked([
    ...args,
    "--remove",
    "depends_on=/t/y.md",
    ...add,
  ]);
  expect(swapped).toMatchObject({ code: 0, json: { written: false } });
  await rm(dir, { recursive: true, force: true });
});
