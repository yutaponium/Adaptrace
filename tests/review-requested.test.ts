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

test("stale lists a document with a request not reviewed since, through any key", async () => {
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
      "  rewritten by adaptrace/supersede at 2026-11-02T10:00:00+09:00 because of /decisions/new.md, not reviewed since",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a later generated or verified settles a request; one at the same time does not", async () => {
  const fm = (record: string) => ({
    frontmatter: Bun.YAML.parse(
      `${GEN}${REQ("2026-11-02T10:00:00+09:00")}${record}`,
    ) as Record<string, unknown>,
  });
  expect(openReviewRequests(fm(""))).toHaveLength(1);
  expect(
    openReviewRequests(
      fm("verified: { by: human:sato, at: 2026-11-02T10:00:00+09:00 }\n"),
    ),
  ).toHaveLength(1);
  expect(
    openReviewRequests(
      fm("verified: { by: human:sato, at: 2026-11-02T10:00:01+09:00 }\n"),
    ),
  ).toHaveLength(0);
  // The same instant written with another offset is no later either.
  expect(
    openReviewRequests(
      fm("verified: { by: human:sato, at: 2026-11-02T01:00:00Z }\n"),
    ),
  ).toHaveLength(1);
  const later = {
    frontmatter: Bun.YAML.parse(
      `generated: { by: human:sato, at: 2026-11-03T10:00:00+09:00 }\n${REQ("2026-11-02T10:00:00+09:00")}`,
    ) as Record<string, unknown>,
  };
  expect(openReviewRequests(later)).toHaveLength(0);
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
    await writeFile(join(dir, "tasks/a.md"), DOC(GEN, "one"));
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    // A request alone (a dependency moved) changes no body: nothing to report.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /b.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
        "one",
      ),
    );
    expect(driftIssues(await loadBundle(dir))).toEqual([]);
    // A body changed by hand in the same change is still reported.
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /b.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
        "two",
      ),
    );
    expect(driftIssues(await loadBundle(dir)).map((i) => i.code)).toEqual([
      "stale-generated",
    ]);
    // And a body changed before a request: the request does not hide it.
    await writeFile(join(dir, "tasks/a.md"), DOC(GEN, "two"));
    git("add", "-A");
    git("commit", "-q", "-m", "c");
    await writeFile(
      join(dir, "tasks/a.md"),
      DOC(
        `depends_on: /b.md\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}`,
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

test("supersede refuses a new document with an open request", async () => {
  const dir = await bundle({
    "decisions/old.md": `---\ntype: Decision\ntitle: Old\n${GEN}---\n\n# Old\n`,
    "decisions/new.md": `---\ntype: Decision\ntitle: New\n${GEN}${REQ("2026-11-02T10:00:00+09:00")}---\n\n# New\n`,
  });
  try {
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
      "decisions/new.md has a review request not settled",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate-dates does not settle a review request with the commit date", async () => {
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
    expect(plan.pendingReview).toEqual(["tasks/a.md"]);
    expect(plan.changes.map((c) => c.path)).toEqual(["tasks/b.md"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede never requests a review in the future, and names a review_requested that is not a list", async () => {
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
    const before = Date.now();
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
    expect(new Date(change.requested).getTime()).toBeLessThanOrEqual(
      Date.now(),
    );
    expect(new Date(change.requested).getTime()).toBeGreaterThanOrEqual(
      Math.floor(before / 1000) * 1000,
    );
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

test("the fixture: stale lists the open request only, validate warns about the malformed one", async () => {
  const fixture = "tests/fixtures/review-requested";
  const out = await staleJson(fixture);
  expect(out.stale.map((d) => d.path)).toEqual(["tasks/open.md"]);
  const issues = validate(await loadBundle(fixture));
  expect(issues.map((i) => [i.code, i.file])).toEqual([
    ["invalid-review-requested", "tasks/malformed.md"],
  ]);
});
