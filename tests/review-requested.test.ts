import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { driftIssues } from "../src/drift";
import { addReviewRequest } from "../src/frontmatter";
import { openReviewRequests } from "../src/history";
import { migrateDates } from "../src/migrate";
import { validate } from "../src/validate";

// Review requests for documents Adaptrace rewrote (ADR-065).

afterEach(() => {
  mock.restore();
});

const GEN = "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n";
const REQ = (at: string) =>
  `review_requested:\n  - { by: adaptrace/supersede, at: ${at}, because: /decisions/new.md }\n`;
// A hash that matches no content: a request written by link (ADR-072).
const H = {
  frontmatter:
    "v1:0000000000000000000000000000000000000000000000000000000000000000",
  body: "v1:0000000000000000000000000000000000000000000000000000000000000000",
};
const HY = `{ frontmatter: "${H.frontmatter}", body: "${H.body}" }`;
const DOC = (fm: string, body = "text") =>
  `---\ntype: Task\ntitle: A\n${fm}---\n\n# A\n\n${body}\n`;

async function bundle(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-requested-"));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(dir, path, ".."), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

async function staleJson(dir: string) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  await run(["stale", dir, "--format", "json"]);
  const out = JSON.parse(String(log.mock.calls[0]?.[0]));
  mock.restore();
  return out as {
    stale: { path: string; reasons: { kind: string }[] }[];
  };
}

test("stale lists a document with a request left, through any key", async () => {
  const dir = await bundle({
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`,
    // Moved through blocks only, which marks nothing for review by dates.
    "tasks/a.md": DOC(
      `blocks: /decisions/new.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
    ),
  });
  try {
    const out = await staleJson(dir);
    expect(out.stale.map((d) => d.path)).toEqual(["tasks/a.md"]);
    expect(out.stale[0]?.reasons).toEqual([
      {
        kind: "review-requested",
        by: "adaptrace/supersede",
        at: "2026-11-02T10:00:00+09:00",
        because: "/decisions/new.md",
      },
    ] as never);
    const log = spyOn(console, "log").mockImplementation(() => {});
    await run(["stale", dir]);
    expect(String(log.mock.calls[0]?.[0])).toContain(
      "  rewritten by adaptrace/supersede at 2026-11-02T10:00:00+09:00 because of /decisions/new.md, review requested",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a request stays until its entry is removed, whatever the dates (ADR-067)", async () => {
  const fm = (text: string) => ({
    frontmatter: Bun.YAML.parse(text) as Record<string, unknown>,
  });
  const req = REQ("2026-11-02T10:00:00+09:00");
  expect(openReviewRequests(fm(`${GEN}${req}`))).toHaveLength(1);
  // A later verified or generated, written for another reason, settles
  // nothing.
  expect(
    openReviewRequests(
      fm(
        `${GEN}${req}verified: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n`,
      ),
    ),
  ).toHaveLength(1);
  expect(
    openReviewRequests(
      fm(
        `generated: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n${req}`,
      ),
    ),
  ).toHaveLength(1);
  // Removed by the person who reviewed it: settled.
  expect(openReviewRequests(fm(GEN))).toHaveLength(0);
});

test("a deprecated document is not listed for its request", async () => {
  const dir = await bundle({
    "tasks/a.md": DOC(
      `status: deprecated\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
    ),
  });
  try {
    expect((await staleJson(dir)).stale).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate checks the form of review_requested", async () => {
  const issues = async (fm: string) => {
    const dir = await bundle({ "tasks/a.md": DOC(`${GEN}${fm}`) });
    try {
      return validate(await loadBundle(dir))
        .filter((i) => i.code !== "broken-link")
        .map((i) => i.code);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  expect(await issues(REQ("2026-11-02T10:00:00+09:00"))).toEqual([]);
  // because may be left out, and may name a document deleted since.
  expect(
    await issues(
      "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00 }\n",
    ),
  ).toEqual([]);
  expect(
    await issues(
      "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: null }\n",
    ),
  ).toEqual([]);
  for (const bad of [
    // An empty by.
    "review_requested:\n  - { by: '', at: 2026-11-02T10:00:00+09:00 }\n",
    // Not a list.
    "review_requested: { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00 }\n",
    // No offset.
    "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00 }\n",
    // No by.
    "review_requested:\n  - { at: 2026-11-02T10:00:00+09:00 }\n",
    // A relative path.
    "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: ../decisions/new.md }\n",
  ]) {
    expect(await issues(bad)).toEqual(["invalid-review-requested"]);
  }
});

test("addReviewRequest adds to the list and keeps the other lines", () => {
  const entry = {
    by: "adaptrace/supersede",
    at: "2026-11-03T10:00:00+09:00",
    because: "/decisions/new.md",
  };
  expect(addReviewRequest(DOC(GEN), entry)).toBe(
    DOC(
      `${GEN}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-03T10:00:00+09:00, because: /decisions/new.md }\n`,
    ),
  );
  expect(
    addReviewRequest(
      DOC(`# earlier\n${REQ("2026-11-02T10:00:00+09:00")}${GEN}`),
      entry,
    ),
  ).toBe(
    DOC(
      `# earlier\n${REQ("2026-11-02T10:00:00+09:00")}  - { by: adaptrace/supersede, at: 2026-11-03T10:00:00+09:00, because: /decisions/new.md }\n${GEN}`,
    ),
  );
});

test("a review request is no record for stale-generated", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-requested-git-"));
  const git = (...args: string[]) =>
    Bun.spawnSync(
      [
        "git",
        "-C",
        dir,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
  try {
    git("init", "-q", "--template=");
    await mkdir(join(dir, "tasks"));
    await mkdir(join(dir, "decisions"));
    // decisions/new.md supersedes decisions/old.md.
    await writeFile(
      join(dir, "decisions/new.md"),
      `---\ntype: Decision\ntitle: N\nsupersedes: /decisions/old.md\n${GEN}---\n`,
    );
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(`depends_on: /decisions/old.md\n${GEN}`, "one"),
    );
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    // A dependency moved by supersede, with its request: nothing to report.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /decisions/new.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
        "one",
      ),
    );
    expect(driftIssues(await loadBundle(dir))).toEqual([]);
    // A body changed by hand in the same change is still reported.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /decisions/new.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
        "two",
      ),
    );
    expect(driftIssues(await loadBundle(dir)).map((i) => i.code)).toEqual([
      "stale-generated",
    ]);
    // And a body changed before a request: the request does not hide it.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(`depends_on: /decisions/old.md\n${GEN}`, "two"),
    );
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /decisions/new.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
        "two",
      ),
    );
    expect(driftIssues(await loadBundle(dir)).map((i) => i.code)).toEqual([
      "stale-generated",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede moves a new document with an open request forward, and the request stays", async () => {
  const dir = await bundle({
    "decisions/old.md": `---\ntype: Decision\ntitle: Old\n${GEN}---\n\n# Old\n`,
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}---\n\n# New\n`,
  });
  try {
    spyOn(console, "log").mockImplementation(() => {});
    spyOn(console, "error").mockImplementation(() => {});
    expect(
      await run([
        "supersede",
        "decisions/old.md",
        "decisions/new.md",
        "--bundle",
        dir,
        "--write",
      ]),
    ).toBe(0);
    const bundleNow = await loadBundle(dir);
    const doc = bundleNow.concepts.get("decisions/new.md");
    expect(doc && openReviewRequests(doc)).toHaveLength(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate-dates dates a document with a request, and the request stays", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-review-requested-git-"));
  const env = {
    ...process.env,
    GIT_AUTHOR_DATE: "2026-11-05T09:00:00+09:00",
    GIT_COMMITTER_DATE: "2026-11-05T09:00:00+09:00",
  };
  const git = (...args: string[]) =>
    Bun.spawnSync(
      [
        "git",
        "-C",
        dir,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { stdout: "ignore", stderr: "ignore", env },
    );
  try {
    git("init", "-q", "--template=");
    await mkdir(join(dir, "tasks"));
    // No generated, and a request older than the last commit.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(REQ("2026-11-02T10:00:00+09:00")),
    );
    await writeFile(join(dir, "tasks/b.md"), DOC(""));
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    const plan = migrateDates(await loadBundle(dir));
    expect(plan.changes.map((c) => c.path)).toEqual([
      "tasks/a.md",
      "tasks/b.md",
    ]);
    const a = plan.changes.find((c) => c.path === "tasks/a.md");
    expect(a?.text).toContain("review_requested:");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede requests at the time written, and names a review_requested that is not a list", async () => {
  const old = `---\ntype: Decision\ntitle: Old\n${GEN}---\n\n# Old\n`;
  const fresh = `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`;
  const dir = await bundle({
    "decisions/old.md": old,
    "decisions/new.md": fresh,
    "tasks/a.md": DOC(`depends_on: /decisions/old.md\n${GEN}`),
  });
  try {
    const log = spyOn(console, "log").mockImplementation(() => {});
    const ahead = new Date(Date.now() + 5 * 60 * 1000);
    const at = `${ahead.toISOString().slice(0, 19)}Z`;
    await run([
      "supersede",
      "decisions/old.md",
      "decisions/new.md",
      "--bundle",
      dir,
      "--at",
      at,
      "--format",
      "json",
    ]);
    const change = JSON.parse(String(log.mock.calls[0]?.[0])).changes.find(
      (c: { path: string }) => c.path === "tasks/a.md",
    );
    expect(change.requestAdded).toBe(true);
    expect(change.requested).toBe(at);
    mock.restore();
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /decisions/old.md\n${GEN}review_requested: { by: x, at: 2026-11-02T10:00:00+09:00 }\n`,
      ),
    );
    spyOn(console, "log").mockImplementation(() => {});
    const error = spyOn(console, "error").mockImplementation(() => {});
    expect(
      await run([
        "supersede",
        "decisions/old.md",
        "decisions/new.md",
        "--bundle",
        dir,
      ]),
    ).toBe(2);
    expect(error.mock.calls.map((c) => String(c[0])).join("\n")).toContain(
      "review_requested in tasks/a.md is not a list",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the fixture: stale lists the requests left, even with a newer verified, and validate warns about the malformed one", async () => {
  const fixture = "tests/fixtures/review-requested";
  const out = await staleJson(fixture);
  expect(out.stale.map((d) => d.path)).toEqual([
    "tasks/open.md",
    "tasks/reviewed-elsewhere.md",
  ]);
  const issues = validate(await loadBundle(fixture));
  expect(issues.map((i) => [i.code, i.file])).toEqual([
    ["invalid-review-requested", "tasks/malformed.md"],
  ]);
});

test("propose_update with review: true removes the requests it settles, and keeps generated", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await bundle({
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`,
    "tasks/a.md": DOC(
      `depends_on: /decisions/new.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
    ),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (args: Record<string, unknown>) => {
      const r = (await client.callTool({
        name: "propose_update",
        arguments: args,
      })) as { content: { text: string }[]; isError?: boolean };
      return { text: r.content[0]?.text ?? "", error: r.isError === true };
    };
    const ok = await call({
      path: "tasks/a.md",
      review: true,
      unset: ["review_requested"],
      by: "human:sato",
    });
    expect(ok.error).toBe(false);
    const content = JSON.parse(ok.text).content as string;
    expect(content).not.toContain("review_requested");
    expect(content).toContain(GEN.trim());
    expect(content).toMatch(/verified: \{ by: human:sato, at: /);
    // Other keys still go only with an edit.
    const refused = await call({
      path: "tasks/a.md",
      review: true,
      set: { owner: "human:kato" },
    });
    expect(refused.error).toBe(true);
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update with review: true keeps only entries already there", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const first = {
    by: "adaptrace/supersede",
    at: "2026-11-02T10:00:00+09:00",
    because: "/decisions/new.md",
    sha256: H,
  };
  const dir = await bundle({
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`,
    "tasks/a.md": DOC(
      `${GEN}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/new.md, sha256: ${HY} }\n  - { by: adaptrace/supersede, at: 2026-11-03T10:00:00+09:00, because: /decisions/other.md, sha256: ${HY} }\n`,
    ),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const call = async (args: Record<string, unknown>) =>
      (await client.callTool({ name: "propose_update", arguments: args })) as {
        content: { text: string }[];
        isError?: boolean;
      };
    // Keeping the first entry removes the second.
    const kept = await call({
      path: "tasks/a.md",
      review: true,
      set: { review_requested: [first] },
    });
    expect(kept.isError).not.toBe(true);
    const text = JSON.parse(kept.content[0]?.text ?? "{}").content as string;
    expect(text).toContain("because: /decisions/new.md");
    expect(text).not.toContain("/decisions/other.md");
    // The same entry with its keys in another order is the same entry.
    const reordered = await call({
      path: "tasks/a.md",
      review: true,
      set: {
        review_requested: [
          { because: first.because, at: first.at, by: first.by },
        ],
      },
    });
    expect(reordered.isError).not.toBe(true);
    // Written back as it was, not as sent.
    expect(
      JSON.parse(reordered.content[0]?.text ?? "{}").content as string,
    ).toContain(
      `  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/new.md, sha256: ${HY} }`,
    );
    // Both set and unset are refused.
    const both = await call({
      path: "tasks/a.md",
      review: true,
      set: { review_requested: [first] },
      unset: ["review_requested"],
    });
    expect(both.isError).toBe(true);
    // A made-up entry, an entry twice, or null, is refused.
    for (const value of [
      [{ by: "x", at: "2030-01-01T00:00:00Z" }],
      [first, first],
      null,
    ]) {
      const bad = await call({
        path: "tasks/a.md",
        review: true,
        set: { review_requested: value },
      });
      expect(bad.isError).toBe(true);
    }
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update keeps requests in file order, keeps unreadable ones, and checks an edit too", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const a = {
    by: "adaptrace/supersede",
    at: "2026-11-02T10:00:00+09:00",
    because: "/decisions/new.md",
    sha256: H,
  };
  const b = {
    by: "adaptrace/supersede",
    at: "2026-11-03T10:00:00+09:00",
    because: "/decisions/other.md",
    sha256: H,
  };
  const dir = await bundle({
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`,
    "tasks/a.md": DOC(
      `${GEN}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/new.md, sha256: ${HY} }\n  - { by: adaptrace/supersede, at: 2026-11-03T10:00:00+09:00, because: /decisions/other.md, sha256: ${HY} }\n  - { by: "", at: 2026-11-04T10:00:00+09:00 }\n`,
    ),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(x), client.connect(y)]);
    const call = async (args: Record<string, unknown>) =>
      (await client.callTool({ name: "propose_update", arguments: args })) as {
        content: { text: string }[];
        isError?: boolean;
      };
    const kept = await call({
      path: "tasks/a.md",
      review: true,
      set: { review_requested: [b, a] },
    });
    const text = JSON.parse(kept.content[0]?.text ?? "{}").content as string;
    // File order, and the unreadable entry stays.
    expect(text.indexOf("/decisions/new.md")).toBeLessThan(
      text.indexOf("/decisions/other.md"),
    );
    expect(text).toContain("2026-11-04T10:00:00+09:00");
    // An edit that sets made-up requests is refused.
    const edit = await call({
      path: "tasks/a.md",
      body: "\n# A\n\nchanged\n",
      set: {
        review_requested: [{ ...a, at: "2030-01-01T00:00:00Z" }],
      },
    });
    expect(edit.isError).toBe(true);
    // An edit that keeps one request removes the other.
    const settle = await call({
      path: "tasks/a.md",
      body: "\n# A\n\nchanged\n",
      set: { review_requested: [b] },
    });
    const settled = JSON.parse(settle.content[0]?.text ?? "{}")
      .content as string;
    expect(settled).not.toContain("/decisions/new.md");
    expect(settled).toContain("/decisions/other.md");
    // unset with an unreadable entry there is refused: fixed by hand first.
    const all = await call({
      path: "tasks/a.md",
      review: true,
      unset: ["review_requested"],
    });
    expect(all.isError).toBe(true);
    // A keep list with a malformed entry is refused, not read as a removal.
    const malformed = await call({
      path: "tasks/a.md",
      review: true,
      set: { review_requested: [{ ...b, at: "2026-11-03" }] },
    });
    expect(malformed.isError).toBe(true);
    // An edit that only changes review_requested is refused.
    const only = await call({
      path: "tasks/a.md",
      set: { review_requested: [b] },
    });
    expect(only.isError).toBe(true);
    // The same instant written with another offset is the same entry.
    const offset = await call({
      path: "tasks/a.md",
      review: true,
      set: { review_requested: [{ ...a, at: "2026-11-02T01:00:00Z" }] },
    });
    expect(offset.isError).not.toBe(true);
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update refuses only an edit that changes nothing but the requests", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await bundle({
    "tasks/a.md": DOC(`${GEN}${REQ("2026-11-02T10:00:00+09:00")}`),
    "tasks/t.md":
      "---\ntype: Task\ntitle: T\ntimestamp: 2026-11-01T10:00:00+09:00\n---\n\n# T\n",
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(x), client.connect(y)]);
    const call = async (args: Record<string, unknown>) =>
      (await client.callTool({ name: "propose_update", arguments: args })) as {
        isError?: boolean;
      };
    // No requests named: an ordinary edit goes as before. timestamp alone
    // is no edit: generated replaces it only with a content change.
    expect(
      (await call({ path: "tasks/t.md", set: { state: "done" } })).isError,
    ).not.toBe(true);
    expect(
      (await call({ path: "tasks/t.md", unset: ["timestamp"] })).isError,
    ).toBe(true);
    // An unchanged title does not make it a content change.
    expect(
      (
        await call({
          path: "tasks/a.md",
          set: { title: "A" },
          unset: ["review_requested"],
        })
      ).isError,
    ).toBe(true);
    // A real change goes.
    expect(
      (
        await call({
          path: "tasks/a.md",
          set: { title: "B" },
          unset: ["review_requested"],
        })
      ).isError,
    ).not.toBe(true);
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an unchanged body is no content change, and impact counts only requests about the target", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const later =
    "generated: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }\n";
  const dir = await bundle({
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}---\n\n# New\n`,
    "decisions/other.md": `---\ntype: Decision\ntitle: Other\n${GEN}---\n\n# Other\n`,
    // Newer than both decisions; a request about other.md only.
    "tasks/a.md": DOC(
      `depends_on:\n  - /decisions/new.md\n  - /decisions/other.md\n${later}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/other.md }\n`,
    ),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(x), client.connect(y)]);
    const r = (await client.callTool({
      name: "propose_update",
      arguments: {
        path: "tasks/a.md",
        body: "\n# A\n\ntext\n",
        unset: ["review_requested"],
      },
    })) as { isError?: boolean };
    expect(r.isError).toBe(true);
    // The same body without its blank lines is the same body.
    const trimmed = (await client.callTool({
      name: "propose_update",
      arguments: {
        path: "tasks/a.md",
        body: "# A\n\ntext",
        unset: ["review_requested"],
      },
    })) as { isError?: boolean };
    expect(trimmed.isError).toBe(true);
    // Keeping every request, or adding resources, changes nothing either.
    for (const args of [
      {
        set: {
          review_requested: [
            {
              by: "adaptrace/supersede",
              at: "2026-11-02T10:00:00+09:00",
              because: "/decisions/other.md",
            },
          ],
        },
      },
      { unset: ["review_requested"], resources: true },
    ]) {
      const r2 = (await client.callTool({
        name: "propose_update",
        arguments: { path: "tasks/a.md", ...args },
      })) as { isError?: boolean };
      expect(r2.isError).toBe(true);
    }
    await client.close();
    const log = spyOn(console, "log").mockImplementation(() => {});
    const need = async (target: string) => {
      log.mockClear();
      await run(["impact", target, "--bundle", dir, "--format", "json"]);
      const out = JSON.parse(String(log.mock.calls[0]?.[0]));
      return out.affected.find((i: { path: string }) => i.path === "tasks/a.md")
        ?.needsReview;
    };
    expect(await need("decisions/new.md")).toBe(false);
    expect(await need("decisions/other.md")).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("progress and impact count requests about the change, through supersede chains", async () => {
  const later = (d: string) =>
    `generated: { by: human:sato, at: 2026-11-${d}T10:00:00+09:00 }\n`;
  const req = (because: string) =>
    `review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: ${because} }\n`;
  const dir = await bundle({
    "change-requests/cr.md": `---\ntype: Change Request\ntitle: CR\nreceived_at: 2026-11-03T10:00:00+09:00\nchanges: /decisions/n2.md\n${later("03")}---\n\n# CR\n`,
    "decisions/n1.md": `---\ntype: Decision\ntitle: N1\nstatus: deprecated\n${later("01")}---\n\n# N1\n`,
    "decisions/n2.md": `---\ntype: Decision\ntitle: N2\nderived_from: /change-requests/cr.md\nsupersedes: /decisions/n1.md\n${later("04")}---\n\n# N2\n`,
    "decisions/other.md": `---\ntype: Decision\ntitle: Other\n${later("01")}---\n\n# Other\n`,
    // About n1, which n2 replaces: counts.
    "tasks/a.md": DOC(
      `depends_on: /decisions/n2.md\n${later("10")}${req("/decisions/n1.md")}`,
    ),
    // About another document: left to that one's review.
    "tasks/b.md": DOC(
      `depends_on: /decisions/n2.md\n${later("10")}${req("/decisions/other.md")}`,
    ),
  });
  try {
    const log = spyOn(console, "log").mockImplementation(() => {});
    await run([
      "progress",
      "change-requests/cr.md",
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    const items = JSON.parse(String(log.mock.calls[0]?.[0])).items as {
      path: string;
      status: string;
      requested: boolean;
    }[];
    const item = (p: string) => items.find((i) => i.path === p);
    expect(item("tasks/a.md")).toMatchObject({
      status: "to-review",
      requested: true,
    });
    expect(item("tasks/b.md")).toMatchObject({
      status: "reviewed",
      requested: false,
    });
    log.mockClear();
    await run([
      "impact",
      "decisions/n2.md",
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    const affected = JSON.parse(String(log.mock.calls[0]?.[0])).affected as {
      path: string;
      needsReview: boolean;
      requested: boolean;
    }[];
    expect(affected.find((a) => a.path === "tasks/a.md")).toMatchObject({
      needsReview: true,
      requested: true,
    });
    expect(affected.find((a) => a.path === "tasks/b.md")).toMatchObject({
      needsReview: false,
      requested: false,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update refuses to settle requests under a quoted key", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await bundle({
    "tasks/q.md": DOC(
      `${GEN}"review_requested":\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/new.md }\n`,
    ),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(x), client.connect(y)]);
    for (const args of [
      { review: true, unset: ["review_requested"] },
      { unset: ["review_requested"], set: { title: "B" } },
    ]) {
      const r = (await client.callTool({
        name: "propose_update",
        arguments: { path: "tasks/q.md", ...args },
      })) as { isError?: boolean };
      expect(r.isError).toBe(true);
    }
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update removes a review_requested left with no value or empty", async () => {
  const { createServer } = await import("../src/mcp");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import(
    "@modelcontextprotocol/sdk/inMemory.js"
  );
  const dir = await bundle({
    "tasks/n.md": DOC(`${GEN}review_requested:\n`),
    "tasks/e.md": DOC(`${GEN}review_requested: []\n`),
  });
  try {
    const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
    const client = new Client({ name: "test", version: "0" });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(x), client.connect(y)]);
    for (const [path, args] of [
      ["tasks/n.md", { review: true, unset: ["review_requested"] }],
      ["tasks/n.md", { unset: ["review_requested"], set: { title: "B" } }],
      ["tasks/e.md", { review: true, unset: ["review_requested"] }],
    ] as const) {
      const r = (await client.callTool({
        name: "propose_update",
        arguments: { path, ...args },
      })) as { content: { text: string }[]; isError?: boolean };
      expect(r.isError).not.toBe(true);
      expect(JSON.parse(r.content[0]?.text ?? "{}").content).not.toContain(
        "review_requested",
      );
    }
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
