import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { validateAll } from "../src/drift";
import { parseDocument } from "../src/frontmatter";
import { buildGraph } from "../src/graph";
import { recordHash } from "../src/hash";
import { lastUpdated } from "../src/history";
import { stale } from "../src/impact";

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
  capture();
  expect(
    await run([
      "stamp",
      path,
      "--by",
      "human:sato",
      "--at",
      at,
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
}

async function staleOf(dir: string, path: string) {
  const bundle = await loadBundle(dir);
  return (
    stale(bundle, buildGraph(bundle), lastUpdated(bundle)).stale.find(
      (d) => d.path === path,
    )?.reasons ?? []
  );
}

async function issues(dir: string) {
  return validateAll(await loadBundle(dir)).filter(
    (i) => i.code !== "stale-generated-skipped",
  );
}

test("link: a new dependency gets a review request with the hash, settle removes it with verified", async () => {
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
  ).toBe(2);
  expect(io.err()).toContain("its latest record has no hash");
  mock.restore();
  await stamped(dir, "tasks/setup.md", "2026-11-06T10:00:00+09:00");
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
  expect(recordHash(request).kind).toBe("hash");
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
  expect((await staleOf(dir, "tasks/setup.md")).map((r) => r.kind)).toEqual([
    "review-requested",
  ]);
  // settle: the new dependency is the one reviewed, so no --ack.
  io = capture();
  expect(
    await run([
      "settle",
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
  expect(recordHash(verified).kind).toBe("hash");
  expect(await staleOf(dir, "tasks/setup.md")).toEqual([]);
  expect(await issues(dir)).toEqual([]);
});

test("link --reviewed writes verified, not a request; removing alone writes verified", async () => {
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
  expect(recordHash(after.verified).kind).toBe("hash");
  expect(await staleOf(dir, "tasks/account.md")).toEqual([]);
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
  expect(Array.isArray(after.verified)).toBe(true);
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
    ["stamp", "tasks/account.md", "--verified"],
    [
      "link",
      "tasks/account.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--reviewed",
    ],
  ]) {
    const io = capture();
    expect(await run([...args, "--by", "human:sato", "--bundle", dir])).toBe(2);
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
      "settle",
      "tasks/account.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("give --ack for each");
  mock.restore();
  io = capture();
  expect(
    await run([
      "settle",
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
  // --ack only for stamp --verified.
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
  expect(io.err()).toContain("--ack is for stamp --verified");
});

test("settle: --because picks requests, --changed records generated, drafts are refused", async () => {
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
  let io = capture();
  expect(
    await run([
      "settle",
      "tasks/setup.md",
      "--because",
      "/decisions/gate.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("no review request because of /decisions/gate.md");
  mock.restore();
  capture();
  expect(
    await run([
      "settle",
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
  // The body changed in the review: verified would record it as no change.
  const path = join(dir, "tasks/setup.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nFor SMS too.\n`);
  io = capture();
  expect(
    await run([
      "settle",
      "tasks/setup.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("give --changed");
  expect(io.err()).toContain(
    "if only the wording changed, record that first with adaptrace stamp --verified",
  );
  mock.restore();
  capture();
  expect(
    await run([
      "settle",
      "tasks/setup.md",
      "--changed",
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
  // A draft is settled when it is approved.
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "state: to_do",
      "status: draft\nstate: to_do",
    ),
  );
  io = capture();
  expect(
    await run([
      "settle",
      "tasks/setup.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("is a draft");
});

test("link on a draft records generated; bad keys and targets are refused", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/setup.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "state: to_do",
      "status: draft\nstate: to_do",
    ),
  );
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
  expect(recordHash(after.generated).kind).toBe("hash");
  for (const [args, message] of [
    [["--add", "supersedes=/decisions/sns.md"], "use supersede"],
    [["--add", "depends_on=/decisions/sns.md"], "already has depends_on"],
    [["--add", "depends_on=/decisions/none.md"], "is not a document"],
    [["--add", "depends_on=/tasks/setup.md"], "cannot depend on itself"],
    [["--remove", "depends_on=/decisions/mail.md"], "has no depends_on"],
    [["--add", "depends_on"], "takes key=/path"],
    [[], "nothing to change"],
    [
      ["--remove", "depends_on=/decisions/sns.md", "--reviewed"],
      "--reviewed is for",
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
    ).toBe(2);
    expect(io.err()).toContain(message);
    mock.restore();
  }
});

test("propose_update with review is refused while another dependency changed, unless ack names it", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const review = async (args: Record<string, unknown>) =>
    (await client.callTool({
      name: "propose_update",
      arguments: { path: "tasks/account.md", review: true, ...args },
    })) as { content: { text: string }[]; isError?: boolean };
  const refused = await review({});
  expect(refused.isError).toBe(true);
  expect(refused.content[0]?.text).toContain("give ack for each");
  const acked = await review({ ack: ["/decisions/mail.md"] });
  expect(acked.isError).not.toBe(true);
  await client.close();
});

test("round 1: --ack is resolved as a path, unreadable requests and duplicates are handled", async () => {
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  // stamp --ack takes /path as link and settle do, and refuses a typo.
  let io = capture();
  expect(
    await run([
      "stamp",
      "tasks/account.md",
      "--verified",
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
      "stamp",
      "tasks/account.md",
      "--verified",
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
    await run(["settle", "tasks/account.md", "--by", "h", "--bundle", dir]),
  ).toBe(2);
  expect(io.err()).toContain("stale cannot read");
  mock.restore();
  // A because that no longer exists is matched as written.
  await writeFile(
    path,
    text.replace(
      "\ngenerated:",
      "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T10:00:00+09:00, because: /decisions/gone.md }\ngenerated:",
    ),
  );
  io = capture();
  await run([
    "settle",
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

test("round 1: propose_update settling requests with an edit is checked too", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const edit = async (args: Record<string, unknown>) =>
    (await client.callTool({
      name: "propose_update",
      arguments: {
        path: "tasks/account.md",
        body: "# Open it\n",
        unset: ["review_requested"],
        ...args,
      },
    })) as { content: { text: string }[]; isError?: boolean };
  expect((await edit({})).content[0]?.text).toContain("give ack for each");
  expect((await edit({ ack: ["/decisions/mail.md"] })).isError).not.toBe(true);
  const plain = (await client.callTool({
    name: "propose_update",
    arguments: {
      path: "tasks/account.md",
      set: { owner: "x" },
      ack: ["/decisions/mail.md"],
    },
  })) as { content: { text: string }[]; isError?: boolean };
  expect(plain.content[0]?.text).toContain("ack is for a review");
  await client.close();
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
  const { assess } = await import("../src/llm");
  const { assessContext } = await import("../src/assess");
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
      'depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md\nderived_from: /decisions/gate.md\nreview_requested:\n  - { by: adaptrace/link, at: 2026-11-05T12:00:00+09:00, because: /decisions/gate.md, sha256: { frontmatter: "v1:0000000000000000000000000000000000000000000000000000000000000000", body: "v1:0000000000000000000000000000000000000000000000000000000000000000" } }',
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
  // decisions/mail.md -> tasks/account.md would close a cycle.
  const io = capture();
  expect(
    await run([
      "link",
      "decisions/gate.md",
      "--add",
      "depends_on=/tasks/account.md",
      "--reviewed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("validate reports errors");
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
      "state: to_do",
      "status: draft\nstate: to_do",
    ),
  );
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
  ).toBe(2);
  expect(io.err()).toContain("leave out --reviewed");
});

test("round 4: propose_update skips dependencies its edit removes", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await copy();
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
      "--add",
      "satisfies=/requirements/notify.md",
      "--by",
      "h",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const mail = join(dir, "decisions/mail.md");
  await writeFile(mail, `${await readFile(mail, "utf8")}\nChanged.\n`);
  await stamped(dir, "decisions/mail.md", "2026-11-07T10:00:00+09:00");
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const r = (await client.callTool({
    name: "propose_update",
    arguments: {
      path: "tasks/account.md",
      set: { depends_on: "/decisions/sns.md" },
      unset: ["review_requested"],
      body: "# Open an account\n",
    },
  })) as { content: { text: string }[]; isError?: boolean };
  expect(r.isError).not.toBe(true);
  await client.close();
});

test("round 6: settling one request leaves the other's dependency to its own request; --changed needs a change", async () => {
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
  let io = capture();
  expect(
    await run([
      "settle",
      "tasks/setup.md",
      "--because",
      "/decisions/sns.md",
      "--changed",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("leave out --changed");
  mock.restore();
  io = capture();
  expect(
    await run([
      "settle",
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

test("round 6: a document with no date is older than every dated dependency", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(/generated: .*\n/, ""),
  );
  const io = capture();
  expect(
    await run([
      "stamp",
      "tasks/account.md",
      "--verified",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("older than decisions/mail.md");
});

test("round 8: a dependency with an open request is left out for stamp --verified; link's advice fits the document", async () => {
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
    await run([
      "stamp",
      "tasks/account.md",
      "--verified",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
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
  ).toBe(2);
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
  ).toBe(2);
  expect(io.err()).toContain("stale-generated");
});

test("round 9: re-pointing after link is accepted; link waits for settle beside an unhashed request", async () => {
  let dir = await copy();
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

  dir = await copy();
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "depends_on: ../decisions/mail.md",
      "depends_on:\n  - ../decisions/mail.md\n  - /decisions/gate.md",
    ),
  );
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\ngenerated:",
      )
      .concat("\nChanged without a record.\n"),
  );
  // link waits for settle; settle is the review of the whole document,
  // where the person decides on --changed.
  const io = capture();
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
    ]),
  ).toBe(2);
  expect(io.err().split("\n")[0]).toContain("adaptrace settle");
  mock.restore();
});

test("round 10: a frontmatter edit beside an unhashed request: link waits for settle", async () => {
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
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace(/^title: .*$/m, "title: Open a Mailgun account")
      .replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\ngenerated:",
      ),
  );
  for (const add of [[], ["--add", "depends_on=/requirements/notify.md"]]) {
    const io = capture();
    expect(
      await run([
        "link",
        "tasks/account.md",
        "--remove",
        "depends_on=/decisions/gate.md",
        ...add,
        "--by",
        "h",
        "--bundle",
        dir,
      ]),
    ).toBe(2);
    expect(io.err().split("\n")[0]).toContain("adaptrace settle");
    mock.restore();
  }
});

test("round 11: settle a request for a gone dependency, then remove it; a partial settle leaves no unhashed request behind", async () => {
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
  capture();
  expect(
    await run([
      "link",
      "tasks/account.md",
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
  await writeFile(
    path,
    (await readFile(path, "utf8"))
      .replace(/^title: .*$/m, "title: Open a Mailgun account")
      .replace(
        "\nreview_requested:\n",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\n",
      ),
  );
  let io = capture();
  expect(
    await run([
      "settle",
      "tasks/account.md",
      "--because",
      "/requirements/notify.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("settle every request together");
  mock.restore();
  await rm(join(dir, "decisions/gate.md"));
  io = capture();
  expect(
    await run([
      "settle",
      "tasks/account.md",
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
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  mock.restore();
});

test("simple rule: a request without a hash is settled with every other one, in the CLI and in MCP", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/account.md");
  await stamped(dir, "tasks/account.md", "2026-11-06T10:00:00+09:00");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      "\ngenerated:",
      "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/gate.md }\n  - { by: adaptrace/supersede, at: 2026-11-06T11:00:00+09:00, because: /decisions/mail.md }\ngenerated:",
    ),
  );
  const io = capture();
  expect(
    await run([
      "settle",
      "tasks/account.md",
      "--because",
      "/decisions/mail.md",
      "--by",
      "h",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("settle every request together");
  mock.restore();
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
    name: "propose_update",
    arguments: {
      path: "tasks/account.md",
      review: true,
      set: {
        review_requested: [
          {
            by: "adaptrace/supersede",
            at: "2026-11-06T11:00:00+09:00",
            because: "/decisions/gate.md",
          },
        ],
      },
    },
  })) as { content: { text: string }[]; isError?: boolean };
  expect(kept.isError).toBe(true);
  expect(kept.content[0]?.text).toContain("settle every request together");
  capture();
  expect(
    await run(["settle", "tasks/account.md", "--by", "h", "--bundle", dir]),
  ).toBe(0);
  mock.restore();
});
