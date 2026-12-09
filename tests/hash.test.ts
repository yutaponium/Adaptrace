import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { driftIssues, missingHashIssues, validateAll } from "../src/drift";
import { contentHash, documentHash, recordHash } from "../src/hash";
import { hashRecords, runWithBackfill as run, stampFixture } from "./hashed";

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

// A bundle outside git: the hash is checked without it. The fixture's
// records get the hash, as migrate adds it (the entry check refuses a
// record without one), unless `hashed` is false.
async function copy(
  fixture = "tests/fixtures/supersede",
  hashed = true,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-hash-"));
  await cp(fixture, dir, { recursive: true });
  if (hashed) await hashRecords(dir);
  return dir;
}

const HASH =
  /sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \}/;

test("v1: the body as compared, the content keys as read", () => {
  const base = contentHash(
    { title: "A", depends_on: ["/b.md"] },
    "\n# A\n\ntext\n",
    "x/a.md",
  );
  // Line ends, a BOM, blank lines before and whitespace after the body.
  expect(
    documentHash(
      "﻿---\r\ntitle: A\r\ndepends_on: /b.md\r\n---\r\n\r\n\r\n# A\r\n\r\ntext  \r\n\r\n",
      "x/a.md",
    ),
  ).toEqual(base);
  // One value or a list, relative or absolute, the same documents.
  expect(
    contentHash({ title: "A", depends_on: "../b.md" }, "# A\n\ntext", "x/a.md"),
  ).toEqual(base);
  // Keys outside the content do not count; sources' sha256 neither.
  expect(
    contentHash(
      { title: "A", depends_on: ["/b.md"], state: "done", owner: "x" },
      "# A\n\ntext",
      "x/a.md",
    ),
  ).toEqual(base);
  const withSource = (sha256?: string) =>
    contentHash(
      { title: "A", sources: [{ title: "S", resource: "s.pdf", sha256 }] },
      "b",
      "a.md",
    ).frontmatter;
  expect(withSource("1".repeat(64))).toBe(withSource("2".repeat(64)));
  // Spaces at the end of a line inside the body are kept (a line break).
  expect(contentHash({ title: "A" }, "a  \nb", "a.md").body).not.toBe(
    contentHash({ title: "A" }, "a\nb", "a.md").body,
  );
  // No Unicode normalization.
  expect(contentHash({ title: "A" }, "é", "a.md").body).not.toBe(
    contentHash({ title: "A" }, "é", "a.md").body,
  );
  // A title change shows on the frontmatter side only.
  const other = contentHash(
    { title: "B", depends_on: ["/b.md"] },
    "# A\n\ntext",
    "x/a.md",
  );
  expect(other.frontmatter).not.toBe(base.frontmatter);
  expect(other.body).toBe(base.body);
  expect(base.frontmatter).toMatch(/^v1:[0-9a-f]{64}$/);
});

test("recordHash reads the two values, and tells an unknown method", () => {
  const v = (s: string) => `v1:${s.repeat(64)}`;
  expect(recordHash({ by: "a" }).kind).toBe("none");
  expect(
    recordHash({ sha256: { frontmatter: v("a"), body: v("b") } }).kind,
  ).toBe("hash");
  expect(recordHash({ sha256: `v1:${"a".repeat(64)}` }).kind).toBe("invalid");
  expect(recordHash({ sha256: { frontmatter: v("a") } }).kind).toBe("invalid");
  expect(
    recordHash({ sha256: { frontmatter: v("A"), body: v("b") } }).kind,
  ).toBe("invalid");
  expect(
    recordHash({ sha256: { frontmatter: "v2:xyz", body: "v2:xyz" } }).kind,
  ).toBe("unknown-method");
});

test("stamp needs --by, and records generated with the hash and modified", async () => {
  const dir = await copy();
  let io = capture();
  expect(
    await run(["stamp", "tasks/sender.md", "--bundle", dir, "--write"]),
  ).toBe(2);
  expect(io.err()).toContain("stamp needs --by");
  mock.restore();
  io = capture();
  // Changed after its record: stamp records the change.
  await writeFile(
    join(dir, "tasks/sender.md"),
    `${await read(dir, "tasks/sender.md")}\nMore.\n`,
  );
  const at = "2026-11-30T10:00:00+09:00";
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--at",
      at,
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  const text = await read(dir, "tasks/sender.md");
  expect(text).toMatch(
    new RegExp(
      `\\nmodified: \\{ by: human:ito, at: ${at.replace("+", "\\+")} \\}\\ngenerated: \\{ by: human:ito, at: ${at.replace("+", "\\+")}, ${HASH.source} \\}\\n`,
    ),
  );
  // The hash is the content's: no stale-generated, without git.
  expect(
    validateAll(await loadBundle(dir)).filter(
      (i) => i.file === "tasks/sender.md",
    ),
  ).toEqual([]);
});

test("outside git, a content changed after a hashed record is stale-generated, by side", async () => {
  const dir = await copy();
  capture();
  await run([
    "stamp",
    "tasks/sender.md",
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  const path = join(dir, "tasks/sender.md");
  const stamped = await readFile(path, "utf8");
  const drift = async () =>
    driftIssues(await loadBundle(dir)).filter(
      (i) => i.file === "tasks/sender.md",
    );
  // state is no content.
  await writeFile(path, stamped.replace("state: in_progress", "state: done"));
  expect(await drift()).toEqual([]);
  await writeFile(path, `${stamped}\nMore text.\n`);
  let issues = await drift();
  expect(issues.map((i) => i.code)).toEqual(["stale-generated"]);
  expect(issues[0]?.message).toContain("the content (body)");
  await writeFile(
    path,
    stamped.replace("Build the sender\n", "Build the mailer\n"),
  );
  issues = await drift();
  expect(issues[0]?.message).toContain(
    "the content (frontmatter: title, dependency keys or sources)",
  );
  // A review with no change of meaning settles it.
  mock.restore();
  capture();
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--verified",
      "--by",
      "human:ito",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await drift()).toEqual([]);
  expect(await read(dir, "tasks/sender.md")).toMatch(
    new RegExp(
      `\\nverified: \\{ by: human:ito, at: [^,]+, ${HASH.source} \\}\\n`,
    ),
  );
});

test("validate warns about a malformed sha256 and, with --strict, a record without one", async () => {
  const dir = await copy(undefined, false);
  const path = join(dir, "tasks/sender.md");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }",
      'generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00, sha256: "v1:abc" }',
    ),
  );
  let issues = validateAll(await loadBundle(dir));
  expect(
    issues.find(
      (i) => i.file === "tasks/sender.md" && i.code === "invalid-content-hash",
    )?.message,
  ).toContain("must be a mapping of 'frontmatter' and 'body'");
  await writeFile(
    path,
    text.replace(
      "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }",
      "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00, sha256: { frontmatter: v2:x, body: v2:y } }",
    ),
  );
  issues = validateAll(await loadBundle(dir));
  expect(
    issues.find(
      (i) => i.file === "tasks/sender.md" && i.code === "unknown-hash-method",
    )?.message,
  ).toContain("a method this version does not know");
  // --strict lists the records without a hash, but does not fail on them.
  await writeFile(path, text);
  issues = validateAll(await loadBundle(dir), { strict: true });
  expect(
    issues.some(
      (i) => i.file === "tasks/sender.md" && i.code === "missing-content-hash",
    ),
  ).toBe(true);
  expect(
    issues.some(
      (i) => i.code === "missing-content-hash" && i.file === "tasks/old.md",
    ),
  ).toBe(true);
});

test("supersede records the hash in the review requests, so the rewrite is no stale-generated", async () => {
  const dir = await copy(undefined, false);
  await hashRecords(
    dir,
    (p) =>
      ![
        "tasks/sender.md",
        "tasks/account.md",
        "acceptance/mail.md",
        "decisions/sns.md",
      ].includes(p),
  );
  capture();
  const relinked = [
    "tasks/sender.md",
    "tasks/account.md",
    "acceptance/mail.md",
  ];
  await stampFixture(dir, [...relinked, "decisions/sns.md"], {
    by: "human:sato",
    at: "2026-11-25T10:00:00+09:00",
  });
  expect(
    await run([
      "supersede",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-30T10:00:00+09:00",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  for (const p of relinked) {
    expect(await read(dir, p)).toMatch(
      new RegExp(
        `- \\{ by: adaptrace/supersede, at: [^,]+, because: /decisions/sns.md, ${HASH.source} \\}`,
      ),
    );
  }
  // The new document's generated records its new content.
  expect(await read(dir, "decisions/sns.md")).toMatch(
    new RegExp(
      `generated: \\{ by: human:sato, at: 2026-11-30T10:00:00\\+09:00, ${HASH.source} \\}`,
    ),
  );
  const drift = async () =>
    driftIssues(await loadBundle(dir)).filter((i) =>
      [...relinked, "decisions/sns.md"].includes(i.file),
    );
  expect(await drift()).toEqual([]);
  // A change after the rewrite is no longer the rewrite.
  const sender = join(dir, "tasks/sender.md");
  await writeFile(sender, `${await readFile(sender, "utf8")}\nMore.\n`);
  expect((await drift()).map((i) => i.file)).toEqual(["tasks/sender.md"]);
  // Removing the request without a record leaves the rewrite unrecorded
  // (ADR-067: remove it with verified or generated).
  await writeFile(
    sender,
    (await readFile(sender, "utf8"))
      .replace(/review_requested:\n {2}- [^\n]+\n/, "")
      .replace("\nMore.\n", ""),
  );
  expect((await drift()).map((i) => i.file)).toEqual(["tasks/sender.md"]);
});

test("supersede refuses to relink a document whose content changed before without a record", async () => {
  const dir = await copy(undefined, false);
  await hashRecords(dir, (p) => p !== "tasks/sender.md");
  // The documents follow the rules (ADR-082); the dependency is recorded.
  capture();
  await stampFixture(dir, ["tasks/sender.md"], {
    by: "human:sato",
    at: "2026-11-25T10:00:00+09:00",
  });
  const sender = join(dir, "tasks/sender.md");
  await writeFile(
    sender,
    `${await readFile(sender, "utf8")}\nChanged by hand.\n`,
  );
  const before = await readFile(sender, "utf8");
  expect(
    await run([
      "supersede",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-30T10:00:00+09:00",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(2);
  // A request without a hash would hide the change (no git check in v3.0.0).
  expect(await readFile(sender, "utf8")).toBe(before);
});

test("a new document and supersede at the same time, as the skills run them, leave no stale-generated", async () => {
  const dir = await copy();
  capture();
  const at = "2026-11-30T10:00:00+09:00";
  expect(
    await run([
      "new",
      "decisions/push.md",
      "--type",
      "Decision",
      "--title",
      "Push notices",
      "--set",
      "derived_from=null",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  // new writes now; give the same instant to supersede, as the skills do.
  const created = /generated: \{ by: human:sato, at: ([^,]+),/.exec(
    await read(dir, "decisions/push.md"),
  )?.[1];
  expect(created).toBeDefined();
  expect(
    await run([
      "supersede",
      "decisions/sns.md",
      "decisions/push.md",
      "--at",
      created ?? at,
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  const issues = driftIssues(await loadBundle(dir)).filter(
    (i) => i.file === "decisions/push.md",
  );
  expect(issues).toEqual([]);
});

test("stamp --backfill is refused outside git", async () => {
  const dir = await copy();
  const io = capture();
  expect(await run(["stamp", "--backfill", "--bundle", dir])).toBe(2);
  expect(io.err()).toContain("not in a git repository");
});

test("stamp --backfill adds the hash where git shows no change after the record", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=");
  const doc = (title: string, extra = "") =>
    `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n${extra}---\n\n# ${title}\n`;
  await writeFile(join(dir, "a.md"), doc("A"));
  await writeFile(
    join(dir, "b.md"),
    doc(
      "B",
      "verified:\n  - { by: human:ito, at: 2026-11-10T10:00:00+09:00 }\n",
    ),
  );
  await writeFile(join(dir, "c.md"), doc("C"));
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  // c changes without a record.
  await writeFile(join(dir, "c.md"), `${doc("C")}\nMore.\n`);
  git("commit", "-q", "-am", "second");
  const io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "--bundle",
      dir,
      "--write",
      "--format",
      "json",
    ]),
  ).toBe(0);
  const result = JSON.parse(io.out()) as {
    changes: { path: string; record: string }[];
    skipped: { path: string; reason: string }[];
  };
  expect(result.changes.map((c) => [c.path, c.record])).toEqual([
    ["a.md", "generated"],
    ["b.md", "verified"],
  ]);
  expect(result.skipped.map((s) => s.path)).toEqual(["c.md"]);
  expect(await read(dir, "a.md")).toMatch(HASH);
  // The latest record gets it: the review in b, not its generated.
  expect(await read(dir, "b.md")).toMatch(
    new RegExp(`- \\{ by: human:ito, at: [^,]+, ${HASH.source} \\}`),
  );
  expect(await read(dir, "c.md")).not.toMatch(HASH);
  // a and b are checked by the hash now. c, left without one, is not
  // checked, and validate says so (v3.0.0).
  const bundle = await loadBundle(dir);
  expect(driftIssues(bundle)).toEqual([]);
  expect(missingHashIssues(bundle).map((i) => i.file)).toEqual(["c.md"]);
});

test("stamp refuses an --at before the latest record or modified, and an empty --by", async () => {
  const dir = await copy();
  const io = capture();
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--verified",
      "--by",
      "human:ito",
      "--at",
      "2026-10-01T00:00:00Z",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("give a later --at");
  expect(
    await run(["stamp", "tasks/sender.md", "--by", " ", "--bundle", dir]),
  ).toBe(2);
  expect(io.err()).toContain("stamp needs --by");
});

test("stamp --backfill skips what git cannot check, and comments a rewrite would remove", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=");
  const doc = (title: string, extra = "") =>
    `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n${extra}---\n\n# ${title}\n`;
  await writeFile(
    join(dir, "a.md"),
    doc(
      "A",
      "verified:\n  # first review\n  - { by: human:ito, at: 2026-11-10T10:00:00+09:00 } # kept\n",
    ),
  );
  await writeFile(join(dir, "b.md"), doc("B"));
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  // Not committed, and changed after its record: git cannot tell.
  await writeFile(join(dir, "u.md"), `${doc("U")}\nChanged by hand.\n`);
  const io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "--bundle",
      dir,
      "--write",
      "--format",
      "json",
    ]),
  ).toBe(0);
  const result = JSON.parse(io.out()) as {
    changes: { path: string }[];
    skipped: { path: string; reason: string }[];
  };
  expect(result.changes.map((c) => c.path)).toEqual(["b.md"]);
  expect(result.skipped.map((s) => s.path).sort()).toEqual(["a.md", "u.md"]);
  expect(await read(dir, "u.md")).not.toMatch(HASH);
  expect(await read(dir, "a.md")).toContain("# kept");
});

test("propose_document records the hash of the body as the file reads back, CRLF and all", async () => {
  const dir = await copy();
  const { newDocument } = await import("../src/propose");
  const bundle = await loadBundle(dir);
  const r = newDocument(bundle, {
    path: "tasks/crlf",
    type: "Task",
    title: "CRLF",
    body: "\r\nline one\r\nline two\r\n",
    by: "human:ito",
    at: "2026-11-30T10:00:00+09:00",
  });
  if (!("proposal" in r)) throw new Error("no proposal");
  await writeFile(join(dir, "tasks/crlf.md"), r.proposal.content);
  expect(
    driftIssues(await loadBundle(dir)).filter(
      (i) => i.file === "tasks/crlf.md",
    ),
  ).toEqual([]);
});

test("supersede refuses an --at before a later record of the new document", async () => {
  const dir = await copy();
  const io = capture();
  await run([
    "stamp",
    "decisions/sns.md",
    "--verified",
    "--by",
    "human:ito",
    "--at",
    "2026-11-28T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(
    await run([
      "supersede",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-25T10:00:00+09:00",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(2);
  expect(io.err()).toContain("later than the time to write");
});

test("after supersede's rewrite, a body change is reported as the body only", async () => {
  const dir = await copy();
  capture();
  await run([
    "stamp",
    "tasks/sender.md",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-25T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  await run([
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--at",
    "2026-11-30T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  const sender = join(dir, "tasks/sender.md");
  await writeFile(sender, `${await readFile(sender, "utf8")}\nMore.\n`);
  const [issue] = driftIssues(await loadBundle(dir)).filter(
    (i) => i.file === "tasks/sender.md",
  );
  expect(issue?.message).toContain("the content (body)");
});

test("stamp --backfill skips a document with a review request without a hash", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=");
  await writeFile(
    join(dir, "t.md"),
    "---\ntype: Task\ntitle: T\nmodified: { by: human:sato, at: 2026-12-01T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-20T10:00:00+09:00, because: /b.md }\n---\n\n# T\n",
  );
  await writeFile(
    join(dir, "u.md"),
    "---\ntype: Task\ntitle: U\nmodified: { by: human:sato, at: 2026-12-01T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# U\n",
  );
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  const io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "--at",
      "2026-11-15T00:00:00Z",
      "--bundle",
      dir,
      "--write",
      "--format",
      "json",
    ]),
  ).toBe(0);
  const result = JSON.parse(io.out()) as {
    changes: { path: string }[];
    skipped: { path: string }[];
  };
  expect(result.changes.map((c) => c.path)).toEqual(["u.md"]);
  expect(result.skipped.map((s) => s.path)).toEqual(["t.md"]);
  // modified does not go back to an --at in the past.
  expect(await read(dir, "u.md")).toContain(
    "modified: { by: human:sato, at: 2026-12-01T10:00:00+09:00 }",
  );
});

// v1 is a format: these values must never change. A change of contentOf,
// bodyText, the dependency keys or path resolution that alters them needs
// a new method (v2) instead.
test("v1 golden values", () => {
  expect(
    contentHash(
      {
        title: "仕様",
        depends_on: ["../b.md", "/c.md"],
        derived_from: null,
        sources: [{ title: "RFP", resource: "r.pdf", sha256: "x" }],
        state: "done",
      },
      "\n\n# 仕様\n\nline  \nend\n\n",
      "x/a.md",
    ),
  ).toEqual({
    // {"blocks":[],"changes":[],"depends_on":["/b","/c"],"derived_from":[],
    // "satisfies":[],"sources":[{"resource":"r.pdf","title":"RFP"}],
    // "supersedes":[],"title":"仕様"}
    frontmatter:
      "v1:45c7ebaa65260bc4ad3ce74709f2f1abc9a34b7f47b313ab16def83f0ed578e0",
    // "# 仕様\n\nline  \nend"
    body: "v1:2d3ace01fc9ab554934c7bcd56d067b5047bd9e2aecd03ebc7649cde20038249",
  });
});

test("a later method with other sides is an unknown method, not an invalid hash", () => {
  expect(
    recordHash({
      sha256: { frontmatter: "v2:a", body: "v2:b", meta: "v2:c" },
    }).kind,
  ).toBe("unknown-method");
});

test("stamp counts only real comments, and names a date in the future", async () => {
  const dir = await copy(undefined, false);
  await hashRecords(dir, (p) => p !== "tasks/sender.md");
  const path = join(dir, "tasks/sender.md");
  const text = await readFile(path, "utf8");
  // Recorded with the hash, then changed.
  const recorded = async (generated: string) => {
    await writeFile(
      path,
      text.replace(
        "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }",
        generated,
      ),
    );
    await hashRecords(dir, (p) => p === "tasks/sender.md");
    await writeFile(path, `${await readFile(path, "utf8")}\nMore.\n`);
  };
  await recorded('generated: { by: "ci#42", at: 2026-11-05T10:00:00+09:00 }');
  const io = capture();
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  await recorded("generated: { by: human:sato, at: 2099-01-01T00:00:00Z }");
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("in the future; fix that date by hand first");
});

test("stamp refuses a generated for an unchanged content, and a quoted key", async () => {
  const dir = await copy();
  const io = capture();
  await run([
    "stamp",
    "tasks/sender.md",
    "--by",
    "human:ito",
    "--at",
    "2026-11-25T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("use --verified");
  const path = join(dir, "tasks/account.md");
  const text = await readFile(path, "utf8");
  // Changed after its record, so the record is written over the key.
  await writeFile(
    path,
    `${text.replace(/^generated:/m, '"generated":')}\nMore.\n`,
  );
  expect(
    await run([
      "stamp",
      "tasks/account.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(2);
  expect(io.err()).toContain("cannot be written safely");
  expect(
    recordHash({ sha256: { frontmatter: "v1:abc", body: "v2:x" } }).kind,
  ).toBe("invalid");
});

test("stamp records generated after supersede's rewrite, and reads only the frontmatter's keys", async () => {
  const dir = await copy();
  capture();
  await run([
    "stamp",
    "tasks/sender.md",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--at",
    "2026-11-25T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  await run([
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--at",
    "2026-11-30T10:00:00+09:00",
    "--bundle",
    dir,
    "--write",
  ]);
  // The relink changed it: a person may record that as a new meaning.
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
  // A body line that looks like a key is not one.
  const path = join(dir, "tasks/account.md");
  await writeFile(
    path,
    `${await readFile(path, "utf8")}\n\`\`\`yaml\ngenerated: { by: x, at: 2026-01-01T00:00:00Z }\ntimestamp: 2026-01-01T00:00:00Z\n\`\`\`\n`,
  );
  expect(
    await run([
      "stamp",
      "tasks/account.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
});

test("a new record is not earlier than a later record (a later --at)", async () => {
  const dir = await copy();
  capture();
  const soon = new Date(Date.now() + 5 * 60 * 1000)
    .toISOString()
    .replace(/\.\d+Z$/, "Z");
  await run([
    "stamp",
    "tasks/sender.md",
    "--verified",
    "--by",
    "human:ito",
    "--at",
    soon,
    "--bundle",
    dir,
    "--write",
  ]);
  const path = join(dir, "tasks/sender.md");
  const { recordStamp } = await import("../src/stamp");
  const { parseDocument } = await import("../src/frontmatter");
  const fm = (text: string) => {
    const parsed = parseDocument(text);
    return parsed.ok ? (parsed.frontmatter ?? {}) : {};
  };
  const now = { by: "x", at: new Date().toISOString() };
  // One second after it, so the new record is the only latest one.
  expect(
    recordStamp("a.md", fm(await readFile(path, "utf8")), now, false),
  ).toEqual({
    ...now,
    at: new Date(new Date(soon).getTime() + 1000)
      .toISOString()
      .replace(/\.\d{3}Z$/, "Z"),
  });
  // A date far ahead is fixed by hand first (ADR-080), as stamp says.
  expect(
    recordStamp(
      "a.md",
      fm("---\ngenerated: { by: a, at: 2099-01-01T00:00:00Z }\n---\n"),
      now,
      false,
    ),
  ).toEqual({
    error:
      "a.md has a record or modified in the future; fix that date by hand first",
  });
});

test("backfill hashes generated and verified at the same instant", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=");
  const at = "2026-11-01T10:00:00+09:00";
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Requirement\ntitle: A\ngenerated: { by: human:sato, at: ${at} }\nverified: { by: human:ito, at: ${at} }\n---\n\n# A\n`,
  );
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  capture();
  expect(await run(["stamp", "--backfill", dir, "--write"])).toBe(0);
  const after = await readFile(join(dir, "a.md"), "utf8");
  expect(after).toMatch(/^generated: .*sha256/m);
  expect(after).toMatch(/^verified: .*sha256/m);
});

test("stamp records generated after a wrong --verified", async () => {
  const dir = await copy();
  capture();
  const path = join(dir, "tasks/sender.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nA new rule.\n`);
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--verified",
      "--by",
      "human:ito",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
    ]),
  ).toBe(0);
});

test("stamp without --at follows a record a second ahead", async () => {
  const dir = await copy();
  capture();
  const path = join(dir, "tasks/sender.md");
  const ahead = new Date(Date.now() + 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      /^generated: .*$/m,
      `generated: { by: human:sato, at: ${ahead} }`,
    ),
  );
  // Recorded with the hash, then changed.
  await hashRecords(dir);
  await writeFile(path, `${await readFile(path, "utf8")}\nMore.\n`);
  expect(
    await run([
      "stamp",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
});

test("stamp --backfill <document> takes the person's word where git cannot tell, and never over a change git shows", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  const doc = (title: string) =>
    `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: 2026-11-01T10:${String(title.charCodeAt(0) % 60).padStart(2, "0")}:00+09:00 }\n---\n\n# ${title}\n`;
  // Outside git: only the documents named, and only with --by.
  await writeFile(join(dir, "a.md"), doc("A"));
  await writeFile(join(dir, "b.md"), doc("B"));
  let io = capture();
  expect(
    await run(["stamp", "--backfill", "a.md", "--bundle", dir, "--write"]),
  ).toBe(2);
  expect(io.err()).toContain("needs --by");
  mock.restore();
  io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "a.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  mock.restore();
  const a = await readFile(join(dir, "a.md"), "utf8");
  // The time of the record stays: only the hash is added.
  expect(a).toMatch(
    /generated: \{ by: human:sato, at: 2026-11-01T10:05:00\+09:00, sha256: /,
  );
  expect(a).toMatch(/modified: \{ by: human:sato, at: /);
  expect(await readFile(join(dir, "b.md"), "utf8")).toBe(doc("B"));
  // In git: a document git shows changed after its record is skipped even
  // when named; one not committed yet takes the person's word.
  git("init", "-q", "--template=");
  await writeFile(join(dir, "c.md"), doc("C"));
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  await writeFile(join(dir, "c.md"), `${doc("C")}\nMore.\n`);
  git("commit", "-q", "-am", "second");
  await writeFile(join(dir, "d.md"), doc("D"));
  io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "c.md",
      "d.md",
      "a.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
      "--format",
      "json",
    ]),
  ).toBe(0);
  const result = JSON.parse(io.out()) as {
    changes: { path: string }[];
    skipped: { path: string; reason: string }[];
  };
  mock.restore();
  expect(result.changes.map((c) => c.path)).toEqual(["d.md"]);
  expect(result.skipped.map((s) => s.path).sort()).toEqual(["a.md", "c.md"]);
  expect(result.skipped.find((s) => s.path === "c.md")?.reason).toContain(
    "stale-generated",
  );
  expect(result.skipped.find((s) => s.path === "a.md")?.reason).toContain(
    "has a hash already",
  );
  // One directory is still the bundle.
  io = capture();
  expect(await run(["stamp", "--backfill", dir])).toBe(0);
  mock.restore();
});

test("stamp --backfill <document> does not vouch for a document that may be a recorded one moved and changed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  const doc = (title: string) =>
    `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: 2026-11-01T10:${String(title.charCodeAt(0) % 60).padStart(2, "0")}:00+09:00 }\n---\n\n# ${title}\n`;
  git("init", "-q", "--template=");
  await writeFile(join(dir, "x.md"), doc("X"));
  // A plain file without a record, as an adopted one is before adoption.
  await writeFile(join(dir, "notes.md"), "# Notes\n");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  git("mv", "x.md", "y.md");
  await writeFile(join(dir, "y.md"), `${doc("X")}\nChanged by hand.\n`);
  const named = async (...paths: string[]) => {
    const io = capture();
    const code = await run([
      "stamp",
      "--backfill",
      ...paths,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    // Read before restoring: restore clears the calls.
    const out = io.out();
    mock.restore();
    return {
      code,
      result: JSON.parse(out) as {
        changes: { path: string }[];
        skipped: { path: string; reason: string }[];
      },
    };
  };
  const moved = await named("y.md", "y.md");
  expect(moved.code).toBe(0);
  expect(moved.result.changes).toEqual([]);
  expect(moved.result.skipped).toHaveLength(1);
  expect(moved.result.skipped[0]?.reason).toContain("is in the git history");
  // With the move committed, git shows the change: still skipped.
  git("add", "-A");
  git("commit", "-q", "-m", "move");
  const committed = await named("y.md");
  expect(committed.result.changes).toEqual([]);
  expect(committed.result.skipped[0]?.reason).toContain("stale-generated");
  // A file without a record, moved and given one (adopted): vouched.
  git("mv", "notes.md", "n.md");
  await writeFile(join(dir, "n.md"), doc("Notes"));
  const adopted = await named("n.md", "n.md");
  expect(adopted.result.changes.map((c) => c.path)).toEqual(["n.md"]);
});

test("stamp --backfill <document> does not run in a shallow clone, where git checks nothing", async () => {
  const origin = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (dir: string, ...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  const doc = `---\ntype: Requirement\ntitle: R\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# R\n`;
  git(origin, "init", "-q", "--template=");
  await writeFile(join(origin, "r.md"), doc);
  git(origin, "add", "-A");
  git(origin, "commit", "-q", "-m", "first");
  await writeFile(join(origin, "r.md"), `${doc}\nMore.\n`);
  git(origin, "commit", "-q", "-am", "second");
  const clone = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  Bun.spawnSync([
    "git",
    "clone",
    "-q",
    "--depth",
    "1",
    `file://${origin}`,
    clone,
  ]);
  // A change only the working tree shows, besides the history git lacks.
  await writeFile(join(clone, "r.md"), `${doc}\nMore.\nAnd more.\n`);
  const io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "r.md",
      "--by",
      "human:sato",
      "--bundle",
      clone,
      "--write",
    ]),
  ).toBe(2);
  expect(io.err()).toContain("no hash is added");
  mock.restore();
  expect(await readFile(join(clone, "r.md"), "utf8")).not.toContain("sha256");
});

test("stamp --backfill <document> refuses where a repository is there but git cannot read it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  // As git refusing a repository it does not trust: a .git it cannot use.
  await writeFile(join(dir, ".git"), "gitdir: /no/such/git/dir\n");
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Requirement\ntitle: A\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# A\n`,
  );
  const io = capture();
  expect(
    await run([
      "stamp",
      "--backfill",
      "a.md",
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(2);
  expect(io.err()).toContain("git cannot read the repository");
  mock.restore();
  expect(await readFile(join(dir, "a.md"), "utf8")).not.toContain("sha256");
});

test("stamp --backfill <document>: an orphan HEAD is refused, a quoted name is still seen, and a plain move blocks nothing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  const doc = (title: string) =>
    `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: 2026-11-01T10:${String(title.charCodeAt(0) % 60).padStart(2, "0")}:00+09:00 }\n---\n\n# ${title}\n`;
  const named = async (...paths: string[]) => {
    const io = capture();
    const code = await run([
      "stamp",
      "--backfill",
      ...paths,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    const out = io.out();
    const err = io.err();
    mock.restore();
    return { code, out, err };
  };
  git("init", "-q", "--template=");
  await writeFile(join(dir, 'a"b.md'), doc("Quoted"));
  await writeFile(join(dir, "c.md"), doc("C"));
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  // A recorded document with a quoted name, moved and changed.
  git("mv", 'a"b.md', "y.md");
  await writeFile(join(dir, "y.md"), `${doc("Quoted")}\nChanged.\n`);
  const quoted = await named("y.md");
  expect(quoted.code).toBe(0);
  expect(JSON.parse(quoted.out).changes).toEqual([]);
  expect(quoted.out).toContain("is in the git history");
  git("checkout", "-q", "--", ".");
  git("reset", "-q", "--hard");
  // A plain move of another recorded document does not block a new one.
  git("mv", "c.md", "d.md");
  await writeFile(join(dir, "new.md"), doc("New"));
  const plain = await named("new.md");
  expect(
    (JSON.parse(plain.out).changes as { path: string }[]).map((c) => c.path),
  ).toEqual(["new.md"]);
  // An orphan HEAD in a repository with commits: the history is there.
  git("reset", "-q", "--hard");
  git("checkout", "-q", "--orphan", "other");
  const orphan = await named("c.md");
  expect(orphan.code).toBe(2);
  expect(orphan.err).toContain("HEAD has no commit");
});

test("stamp --backfill <document> does not vouch for a copy of a recorded document, its deletion committed or not", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  const x = `---\ntype: Requirement\ntitle: X\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# X\n`;
  git("init", "-q", "--template=");
  // The record is only in the root commit, which log.showRoot=false hides
  // from git log unless --root is given.
  git("config", "log.showRoot", "false");
  await writeFile(join(dir, "x.md"), x);
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  const named = async (path: string) => {
    const io = capture();
    await run([
      "stamp",
      "--backfill",
      path,
      "--by",
      "human:sato",
      "--bundle",
      dir,
      "--format",
      "json",
    ]);
    const out = io.out();
    mock.restore();
    return JSON.parse(out) as {
      changes: unknown[];
      skipped: { path: string; reason: string }[];
    };
  };
  // A copy, changed, with the original left in place.
  await writeFile(join(dir, "copy.md"), `${x}\nChanged.\n`);
  const copied = await named("copy.md");
  expect(copied.changes).toEqual([]);
  expect(copied.skipped[0]?.reason).toContain("is in the git history");
  // Written now from the same source commit as another: stamp --verified
  // keeps the time of generated.
  expect(copied.skipped[0]?.reason).toContain("adaptrace stamp --verified");
  // The original deleted in a commit, a changed copy written later.
  git("rm", "-q", "x.md");
  git("commit", "-q", "-m", "remove");
  const after = await named("copy.md");
  expect(after.changes).toEqual([]);
  expect(after.skipped[0]?.reason).toContain("is in the git history");
});

test("stamp --backfill <document> skips a record written with a quoted key, which would be added again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Requirement\ntitle: A\n"generated": { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# A\n`,
  );
  const io = capture();
  await run([
    "stamp",
    "--backfill",
    "a.md",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  const out = io.out();
  mock.restore();
  const result = JSON.parse(out) as {
    changes: unknown[];
    skipped: { path: string; reason: string }[];
  };
  expect(result.changes).toEqual([]);
  expect(result.skipped[0]?.reason).toContain("cannot be edited safely");
});
