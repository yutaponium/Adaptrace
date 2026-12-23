import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  driftIssues,
  missingHashIssues,
  validateAll,
} from "../src/checks/drift";
import { loadBundle } from "../src/core/bundle";
import {
  baselineHash,
  contentHash,
  documentHash,
  recordHash,
  V1,
  V2,
  withBaseline,
} from "../src/core/hash";
import { canonical } from "../src/core/stamps";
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

test("v1: the frontmatter side is JSON.stringify of the values, as the spec writes it", () => {
  // The JSON the spec writes for the frontmatter side, hashed.
  const sha = (json: string) =>
    `v1:${new Bun.CryptoHasher("sha256").update(json).digest("hex")}`;
  const keys = (title: string, sources: string) =>
    `{"blocks":[],"changes":[],"depends_on":[],"derived_from":[],"satisfies":[],"sources":${sources},"supersedes":[],"title":${title}}`;
  // Array-index keys first, in numeric order ("-1" and 2^32-1 are not
  // indexes); 1.0 as 1; a date as a string; " and \ escaped, other
  // characters as they are.
  const doc =
    '---\ntitle: "a\\"b\\\\c é"\nsources:\n  - { title: x, "10": 1, "2": 2, "-1": 3, "4294967295": 4, c: 1.0, d: 2026-12-01 }\n---\n';
  expect(documentHash(doc, "a.md")?.frontmatter).toBe(
    sha(
      keys(
        '"a\\"b\\\\c é"',
        '[{"2":2,"10":1,"-1":3,"4294967295":4,"c":1,"d":"2026-12-01","title":"x"}]',
      ),
    ),
  );
});

test("v1: the YAML 1.2 core schema's values, as the spec lists them", () => {
  // A newer Bun that reads one of these otherwise would change v1 hashes
  // already recorded. What the core schema leaves to the parser is a
  // validate error (ADR-091; tests/yaml-shape.test.ts).
  const read = (yaml: string) =>
    canonical((Bun.YAML.parse(yaml) as Record<string, unknown>).a);
  expect(
    read("a: [yes, on, 017, 0o17, 0x1f, ~, Null, TRUE, True, 1.0, -0]"),
  ).toBe('["yes","on",17,15,31,null,null,true,true,1,0]');
  expect(read("a: [12345678901234567890, 2026-12-01, 1_000, 0b1]")).toBe(
    '[12345678901234567000,"2026-12-01","1_000","0b1"]',
  );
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
      `\\nmodified: \\{ by: human:ito, at: ${at.replace("+", "\\+")} \\}\\ngenerated: \\{ by: human:ito, at: ${at.replace("+", "\\+")} \\}\\ncontent_${HASH.source}\\n`,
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
  // The fixture's records have the hash already (copy).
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
  // The short line and the advice apart, the message whole (ADR-125).
  expect(issues[0]?.summary).toBe("the body changed after its last record");
  expect(issues[0]?.advice).toContain("adaptrace review");
  expect(issues[0]?.message.endsWith(`: ${issues[0]?.advice}`)).toBe(true);
  await writeFile(
    path,
    stamped.replace("Build the sender\n", "Build the mailer\n"),
  );
  issues = await drift();
  expect(issues[0]?.message).toContain(
    "the content (frontmatter: title, dependency keys or sources)",
  );
  expect(issues[0]?.summary).toBe(
    "the frontmatter changed after its last record",
  );
  // A wording fix of the body, reviewed with no change of meaning, settles
  // it (review refuses a title changed by hand, ADR-078).
  await writeFile(path, `${stamped}\nMore text.\n`);
  mock.restore();
  capture();
  expect(
    await run([
      "review",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(0);
  expect(await drift()).toEqual([]);
  const verified = await read(dir, "tasks/sender.md");
  expect(verified).toMatch(/\nverified: \{ by: human:ito, at: [^ ]+ \}\n/);
  expect(verified).toMatch(new RegExp(`\\ncontent_${HASH.source}\\n`));
});

test("validate warns about a malformed content_sha256 and, with --strict, a record without one", async () => {
  const dir = await copy(undefined, false);
  const path = join(dir, "tasks/sender.md");
  const text = await readFile(path, "utf8");
  await writeFile(
    path,
    text.replace(
      "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }",
      'generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ncontent_sha256: "v1:abc"',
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
      "generated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\ncontent_sha256: { frontmatter: v2:x, body: v2:y }",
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

test("supersede records the rewrite in content_sha256, so it is no stale-generated", async () => {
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
      "--by",
      "adaptrace/test",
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
      /- \{ by: adaptrace\/supersede, at: [^,]+, because: \/decisions\/sns.md \}/,
    );
  }
  // The new document's generated records its new content.
  expect(await read(dir, "decisions/sns.md")).toMatch(
    /generated: \{ by: adaptrace\/test, at: 2026-11-30T10:00:00\+09:00 \}/,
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
  // Removing the request by hand is no change of the content: the rewrite
  // is in content_sha256 (ADR-086), so drift does not tell it.
  await writeFile(
    sender,
    (await readFile(sender, "utf8"))
      .replace(/review_requested:\n {2}- [^\n]+\n/, "")
      .replace("\nMore.\n", ""),
  );
  expect(await drift()).toEqual([]);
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
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-30T10:00:00+09:00",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(1);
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
  const created = /generated: \{ by: human:sato, at: ([^,} ]+)/.exec(
    await read(dir, "decisions/push.md"),
  )?.[1];
  expect(created).toBeDefined();
  expect(
    await run([
      "supersede",
      "--by",
      "adaptrace/test",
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
    new RegExp(
      `- \\{ by: human:ito, at: [^ ]+ \\}\\n(?:[^\\n]*\\n)*content_${HASH.source}`,
    ),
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
      "review",
      "tasks/sender.md",
      "--by",
      "human:ito",
      "--at",
      "2026-10-01T00:00:00Z",
      "--bundle",
      dir,
    ]),
  ).toBe(1);
  expect(io.err()).toContain("give a later --at");
  expect(
    await run(["stamp", "tasks/sender.md", "--by", " ", "--bundle", dir]),
  ).toBe(2);
  expect(io.err()).toContain("stamp needs --by");
});

test("stamp --backfill skips what git cannot check, and keeps the comments of the records", async () => {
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
  // content_sha256 is a line of its own: the records and their comments
  // stay as they are (ADR-086).
  expect(result.changes.map((c) => c.path).sort()).toEqual(["a.md", "b.md"]);
  expect(result.skipped.map((s) => s.path)).toEqual(["u.md"]);
  expect(await read(dir, "u.md")).not.toMatch(HASH);
  expect(await read(dir, "a.md")).toContain("# kept");
  expect(await read(dir, "a.md")).toContain("# first review");
  expect(await read(dir, "a.md")).toMatch(HASH);
});

test("propose_document records the hash of the body as the file reads back, CRLF and all", async () => {
  const dir = await copy();
  const { newDocument } = await import("../src/records/propose");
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
    "review",
    "decisions/sns.md",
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
      "--by",
      "adaptrace/test",
      "decisions/mail.md",
      "decisions/sns.md",
      "--at",
      "2026-11-25T10:00:00+09:00",
      "--bundle",
      dir,
      "--write",
    ]),
  ).toBe(1);
  expect(io.err()).toContain("later than the time to write");
});

test("after supersede's rewrite, a body change is reported as the body only", async () => {
  const dir = await copy();
  capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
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

test("stamp --backfill leaves a document with a review request to the person", async () => {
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
  // A rewrite nobody reviewed may be in t.md: it is no candidate, and the
  // entry check lists it with migrate --reviewed (ADR-086).
  expect(result.changes.map((c) => c.path)).toEqual(["u.md"]);
  expect(await read(dir, "t.md")).not.toMatch(HASH);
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
  ).toBe(1);
  expect(io.err()).toContain("in the future; fix that date by hand first");
});

test("stamp refuses a generated for an unchanged content, and a quoted key", async () => {
  const dir = await copy();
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
  ).toBe(1);
  expect(io.err()).toContain("use adaptrace review");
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
  ).toBe(1);
  expect(io.err()).toContain("cannot be written safely");
  expect(
    recordHash({ sha256: { frontmatter: "v1:abc", body: "v2:x" } }).kind,
  ).toBe("invalid");
});

test("stamp records generated after supersede's rewrite, and reads only the frontmatter's keys", async () => {
  const dir = await copy();
  capture();
  await run([
    "supersede",
    "--by",
    "adaptrace/test",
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
    "review",
    "tasks/sender.md",
    "--by",
    "human:ito",
    "--at",
    soon,
    "--bundle",
    dir,
    "--write",
  ]);
  const path = join(dir, "tasks/sender.md");
  const { recordStamp } = await import("../src/records/stamp");
  const { parseDocument } = await import("../src/core/frontmatter");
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
  ).toMatchObject({
    error:
      "a.md has a record or modified in the future; fix that date by hand first",
    why: { code: "future-date" },
  });
});

test("backfill takes content_sha256 from generated and verified at the same instant", async () => {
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
  expect(after).toMatch(new RegExp(`\\ncontent_${HASH.source}\\n`));
  expect(after).toContain(`generated: { by: human:sato, at: ${at} }\n`);
  expect(after).toContain(`verified: { by: human:ito, at: ${at} }\n`);
});

test("stamp records generated after a wrong --verified", async () => {
  const dir = await copy();
  capture();
  const path = join(dir, "tasks/sender.md");
  await writeFile(path, `${await readFile(path, "utf8")}\nA new rule.\n`);
  expect(
    await run([
      "review",
      "tasks/sender.md",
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

test("stamp --backfill <document> keeps a record with a quoted key, and skips a quoted content_sha256, which would be added again", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-backfill-"));
  const generated =
    '"generated": { by: human:sato, at: 2026-11-01T10:00:00+09:00 }';
  await writeFile(
    join(dir, "a.md"),
    `---\ntype: Requirement\ntitle: A\n${generated}\n---\n\n# A\n`,
  );
  await writeFile(
    join(dir, "b.md"),
    `---\ntype: Requirement\ntitle: B\n${generated}\n"content_sha256": x\n---\n\n# B\n`,
  );
  const io = capture();
  await run([
    "stamp",
    "--backfill",
    "a.md",
    "b.md",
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
    changes: { path: string }[];
    skipped: { path: string; reason: string }[];
  };
  // content_sha256 is a line of its own: the record stays as written.
  expect(result.changes.map((c) => c.path)).toEqual(["a.md"]);
  const a = await readFile(join(dir, "a.md"), "utf8");
  expect(a).toContain(`${generated}\n`);
  expect(a).toMatch(new RegExp(`\\ncontent_${HASH.source}\\n`));
  expect(result.skipped.map((s) => s.path)).toEqual(["b.md"]);
});

test("validate --format json gives the short line and the advice apart, the message whole", async () => {
  const dir = await copy(undefined, false);
  await writeFile(
    join(dir, "tasks/added.md"),
    "---\ntype: Task\ntitle: Added by hand\n---\n\nText.\n",
  );
  const io = capture();
  await run(["validate", dir, "--format", "json"]);
  const issues = JSON.parse(io.out()) as {
    code: string;
    file: string;
    message: string;
    summary?: string;
    advice?: string;
  }[];
  const of = (code: string, file: string) =>
    issues.find((i) => i.code === code && i.file === file);
  const unhashed = of("missing-content-hash", "tasks/sender.md");
  expect(unhashed?.summary).toBe(
    "no content_sha256, so a change made without a record is not checked",
  );
  expect(unhashed?.advice).toContain("adaptrace migrate");
  const added = of("missing-generated", "tasks/added.md");
  expect(added?.summary).toBe(
    "no readable 'generated.at' with the date of the content, so it cannot be compared",
  );
  expect(unhashed?.message).toBe(
    `it has no content_sha256 (the hash of the content Adaptrace last wrote or recorded), so a change made without a record is not checked (${unhashed?.advice})`,
  );
  expect(added?.message).toBe(`${added?.summary} (${added?.advice})`);
});

test("validate tells the commands that record a document as it is (records, ADR-130)", async () => {
  const dir = await copy();
  const path = join(dir, "tasks/sender.md");
  const stamped = await readFile(path, "utf8");
  const recordsOf = async (code: string, file: string) =>
    validateAll(await loadBundle(dir)).find(
      (i) => i.code === code && i.file === file,
    )?.records;
  // The body alone: review or stamp.
  await writeFile(path, `${stamped}\nMore text.\n`);
  expect(await recordsOf("stale-generated", "tasks/sender.md")).toEqual([
    "review",
    "stamp",
  ]);
  // The frontmatter, alone or with the body: review refuses it (ADR-078).
  const retitled = stamped.replace("Build the sender\n", "Build the mailer\n");
  await writeFile(path, retitled);
  expect(await recordsOf("stale-generated", "tasks/sender.md")).toEqual([
    "stamp",
  ]);
  await writeFile(path, `${retitled}\nMore text.\n`);
  expect(await recordsOf("stale-generated", "tasks/sender.md")).toEqual([
    "stamp",
  ]);
  // Never recorded, as supersede leaves a dependent with a review request
  // and its hash: review refuses it unless the meaning changed, so stamp.
  const unrecorded = stamped.replace(/^generated: .*\n/m, "");
  expect(unrecorded).not.toBe(stamped);
  await writeFile(path, `${unrecorded}\nMore text.\n`);
  expect(await recordsOf("stale-generated", "tasks/sender.md")).toEqual([
    "stamp",
  ]);
  // A document added by hand: stamp.
  await writeFile(
    join(dir, "tasks/added.md"),
    "---\ntype: Task\ntitle: Added by hand\n---\n\nText.\n",
  );
  expect(await recordsOf("missing-generated", "tasks/added.md")).toEqual([
    "stamp",
  ]);
  // Before the bundle is migrated, both refuse: no records.
  await rm(join(dir, "adaptrace.yml"));
  expect(await recordsOf("stale-generated", "tasks/sender.md")).toBeUndefined();
  expect(
    await recordsOf("missing-generated", "tasks/added.md"),
  ).toBeUndefined();
});

test("v2: v1 and what the document amends", () => {
  const fm = {
    title: "A",
    depends_on: "/b.md",
    amends: "/decisions/c.md",
    state: "done",
  };
  const sha = (text: string) =>
    new Bun.CryptoHasher("sha256").update(text).digest("hex");
  // The JSON of each, as the spec writes it.
  const rest =
    '"blocks":[],"changes":[],"depends_on":["/b"],"derived_from":[],"satisfies":[],"sources":null,"supersedes":[],"title":"A"}';
  const of = (more: object, method = V2) =>
    contentHash({ ...fm, ...more }, "# A\n", "decisions/a.md", method);
  expect(of({}, V1)).toEqual({
    frontmatter: `v1:${sha(`{${rest}`)}`,
    body: `v1:${sha("# A")}`,
  });
  expect(of({})).toEqual({
    frontmatter: `v2:${sha(`{"amends":["/decisions/c"],${rest}`)}`,
    body: `v2:${sha("# A")}`,
  });
  // Pinned: the values recorded stay valid.
  expect(of({}, V1).frontmatter).toBe(
    "v1:0c42db038875b3cac6b71eadcc7ba06bc9945c1b814a44efc4160effe64d98ee",
  );
  expect(of({}).frontmatter).toBe(
    "v2:c610577b4319603d830455bc50e6f6f5ef926637a874e532f10c910f401d68a7",
  );
  // However the path is written.
  expect(of({ amends: "c.md" })).toEqual(of({}));
  expect(of({ amends: null })).toEqual(of({ amends: undefined }));
  expect(of({ amends: "/d.md" })).not.toEqual(of({}));
  // v1 is what is written and read unless another is asked for.
  expect(contentHash(fm, "# A\n", "decisions/a.md")).toEqual(of({}, V1));
});

test("a hash is read by the method asked for, and another is told apart", () => {
  const text = "---\ntitle: A\namends: /c.md\n---\n\n# A\n";
  const of = (method?: typeof V1) => {
    const out = withBaseline(text, "a.md", method) ?? "";
    const line = out.split("\n").find((l) => l.startsWith("content_sha256"));
    return Bun.YAML.parse(line ?? "") as Record<string, unknown>;
  };
  const [v1, v2] = [of(V1), of(V2)];
  expect(of()).toEqual(v1);
  expect(baselineHash(v1).kind).toBe("hash");
  expect(baselineHash(v1, V2).kind).toBe("unknown-method");
  expect(baselineHash(v2).kind).toBe("unknown-method");
  expect(baselineHash(v2, V2)).toEqual({
    kind: "hash",
    hash: documentHash(text, "a.md", V2) as never,
  });
  const broken = { content_sha256: { frontmatter: "v2:00", body: "v2:00" } };
  expect(baselineHash(broken, V2).kind).toBe("invalid");
});
