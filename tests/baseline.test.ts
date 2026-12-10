// content_sha256: the hash of the content Adaptrace last wrote or recorded
// (ADR-086). A change made without a record is one where the content is not
// that hash; dates are not read.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { documentHash } from "../src/hash";

const dirs: string[] = [];
afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const AT = "2026-11-01T10:00:00+09:00";

// A migrated bundle with the documents given (path → text).
async function bundle(docs: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-baseline-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  for (const [path, text] of Object.entries(docs)) {
    await writeFile(join(dir, path), text);
  }
  return dir;
}

const doc = (title: string, extra = "", body = "") =>
  `---\ntype: Requirement\ntitle: ${title}\ngenerated: { by: human:sato, at: ${AT} }\n${extra}---\n\n# ${title}\n${body}`;

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = log.mock.calls.map((c) => String(c[0])).join("\n");
  const err = error.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, out, err };
}

// The text with content_sha256 of its content now, as Adaptrace writes it.
function hashed(text: string, path: string): string {
  const h = documentHash(text, path);
  if (h === null) throw new Error(`cannot hash ${path}`);
  return text.replace(
    /\n---\n/,
    `\ncontent_sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" }\n---\n`,
  );
}

const stale = async (dir: string) =>
  (await cli(["validate", dir])).out.includes("[stale-generated]");

test("a content taken back by hand to an earlier recorded one is a change without a record", async () => {
  const dir = await bundle({
    "a.md": hashed(doc("A", "", "\nFirst.\n"), "a.md"),
  });
  const path = join(dir, "a.md");
  const first = await readFile(path, "utf8");
  // A change, recorded: content_sha256 moves to it.
  await writeFile(path, first.replace("First.", "Second."));
  const stamp = ["stamp", "a.md", "--by", "human:ito", "--bundle", dir];
  expect((await cli([...stamp, "--write"])).code).toBe(0);
  expect(await stale(dir)).toBe(false);
  // Taken back by hand: no record holds it now.
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace("Second.", "First."),
  );
  expect(await stale(dir)).toBe(true);
});

test("stamp refuses generated for a content content_sha256 holds, unless an older version is kept for the dependents (ADR-088)", async () => {
  const dir = await bundle({ "a.md": hashed(doc("A"), "a.md") });
  const stamp = ["stamp", "a.md", "--by", "human:ito", "--bundle", dir];
  const same = await cli(stamp);
  expect(same.code).toBe(2);
  expect(same.err).toContain("its content has not changed");
  // A review with nothing changed, or a request left, changes no version:
  // a generated would tell the dependents nothing.
  expect((await cli([...stamp, "--verified", "--write"])).code).toBe(0);
  expect((await cli(stamp)).code).toBe(2);
  const path = join(dir, "a.md");
  const text = (await readFile(path, "utf8")).replace(/\nverified: [^\n]+/, "");
  await writeFile(
    path,
    text.replace(
      "\n---\n\n",
      "\nreview_requested:\n  - { by: adaptrace/link, at: 2026-11-02T10:00:00+09:00, because: /b.md }\n---\n\n",
    ),
  );
  expect((await cli(stamp)).code).toBe(2);
  // A wording fix recorded with --verified keeps the older version: a
  // generated after it tells the dependents of the change.
  await writeFile(path, `${await readFile(path, "utf8")}\nReworded.\n`);
  expect((await cli([...stamp, "--verified", "--write"])).code).toBe(0);
  expect((await cli(stamp)).code).toBe(0);
});

test("settle --changed refuses a title changed by hand, as review does", async () => {
  const dir = await bundle({
    "a.md": hashed(doc("A"), "a.md"),
    "b.md": hashed(doc("B"), "b.md"),
  });
  const by = ["--by", "human:ito", "--bundle", dir, "--write"];
  expect(
    (await cli(["link", "a.md", "--add", "depends_on=/b.md", ...by])).code,
  ).toBe(0);
  const path = join(dir, "a.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace("title: A", "title: A2"),
  );
  const before = await readFile(path, "utf8");
  const settled = await cli(["settle", "a.md", "--changed", ...by]);
  expect(settled.code).toBe(2);
  expect(settled.err).toContain("changed by hand");
  expect(settled.err).toContain("settle records a body edited by hand only");
  expect(await readFile(path, "utf8")).toBe(before);
  // A body edited by hand in the review is what --changed records.
  await writeFile(
    path,
    `${before.replace("title: A2", "title: A")}\nRewritten.\n`,
  );
  expect((await cli(["settle", "a.md", "--changed", ...by])).code).toBe(0);
  expect(await stale(dir)).toBe(false);
});

// As versions before ADR-086 wrote them: the hash in the record.
function legacy(text: string, path: string): string {
  const h = documentHash(text, path);
  if (h === null) throw new Error(`cannot hash ${path}`);
  return text.replace(
    `at: ${AT} }`,
    `at: ${AT}, sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" } }`,
  );
}

test("migrate takes content_sha256 from the hash of the newest entry, only where the content matches it", async () => {
  const matched = legacy(doc("M"), "m.md");
  const changed = `${legacy(doc("C"), "c.md")}\nChanged by hand.\n`;
  // An older record matches, but a later request holds another content.
  const old = legacy(doc("R"), "r.md");
  const requested = old.replace(
    "\n---\n\n",
    `\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /m.md, sha256: { frontmatter: "v1:${"0".repeat(64)}", body: "v1:${"0".repeat(64)}" } }\n---\n\n`,
  );
  const dir = await bundle({
    "m.md": matched,
    "c.md": changed,
    "r.md": requested,
  });
  const out = await cli(["migrate", dir, "--write"]);
  expect(out.out).toContain("m.md  hash from the records");
  expect(await readFile(join(dir, "m.md"), "utf8")).toContain(
    "\ncontent_sha256: {",
  );
  // The entry's hash is kept as it is (ADR-086).
  expect(await readFile(join(dir, "m.md"), "utf8")).toContain(
    `at: ${AT}, sha256: {`,
  );
  for (const p of ["c.md", "r.md"]) {
    expect(await readFile(join(dir, p), "utf8")).not.toContain(
      "content_sha256",
    );
  }
  // The record's hash tells c.md changed after it: no one's word adds
  // content_sha256 to it; the person reviews it.
  const left = out.out.split("\n").find((l) => l.includes("c.md  ")) ?? "";
  expect(left).toContain("it has no content_sha256");
  expect(left).toContain("--reviewed");
  expect(left).not.toContain("migrate <document> --by <you>;");
  const vouched = await cli([
    "migrate",
    "c.md",
    "--bundle",
    dir,
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(await readFile(join(dir, "c.md"), "utf8")).not.toContain(
    "content_sha256",
  );
  expect(vouched.out).toContain("c.md");
});

test("a body that shows a content_sha256 line takes content_sha256 in the frontmatter", async () => {
  const body = "\n```yaml\ncontent_sha256: { frontmatter: x, body: y }\n```\n";
  const dir = await bundle({ "b.md": "# B\n" });
  const created = await cli([
    "new",
    "a.md",
    "--type",
    "Requirement",
    "--title",
    "A",
    "--body-file",
    join(dir, "b.md"),
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(created.code).toBe(0);
  await writeFile(
    join(dir, "a.md"),
    `${await readFile(join(dir, "a.md"), "utf8")}${body}`,
  );
  const stamp = await cli([
    "stamp",
    "a.md",
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(stamp.code).toBe(0);
  expect(await stale(dir)).toBe(false);
  const text = await readFile(join(dir, "a.md"), "utf8");
  expect(text).toEndWith(body);
});

test("a command that cannot write content_sha256 safely refuses, not leaving the old hash", async () => {
  const text = hashed(doc("A"), "a.md").replace(
    /(content_sha256: \{[^\n]*\})/,
    "$1 # kept",
  );
  const dir = await bundle({ "a.md": `${text}\nEdited by hand.\n` });
  const path = join(dir, "a.md");
  const before = await readFile(path, "utf8");
  const out = await cli([
    "stamp",
    "a.md",
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(out.code).not.toBe(0);
  expect(out.err).toContain("content_sha256 cannot be written safely");
  expect(await readFile(path, "utf8")).toBe(before);
});

test("migrate --reviewed tells a title changed by hand from the legacy hash, past a request it cannot read", async () => {
  const text = legacy(doc("A"), "a.md")
    .replace("title: A", "title: Changed")
    .replace(
      "\n---\n\n",
      "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-10-01, because: /b.md }\n---\n\n",
    );
  const dir = await bundle({ "a.md": text });
  const path = join(dir, "a.md");
  const out = await cli([
    "migrate",
    "a.md",
    "--bundle",
    dir,
    "--reviewed",
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(out.code).toBe(0);
  const after = await readFile(path, "utf8");
  expect(after).not.toContain("verified");
  expect(after).toContain("generated: { by: human:ito");
});

test("migrate --reviewed --meaning-changed refuses a content still what the legacy hash holds", async () => {
  const dir = await bundle({ "a.md": legacy(doc("A"), "a.md") });
  const out = await cli([
    "migrate",
    "a.md",
    "--bundle",
    dir,
    "--reviewed",
    "--meaning-changed",
    "--by",
    "human:ito",
  ]);
  expect(out.code).not.toBe(0);
  expect(out.err).toContain("has not changed since");
});

test("a legacy hash that cannot be read is reviewed, not vouched for", async () => {
  const text = doc("A").replace(
    `at: ${AT} }`,
    `at: ${AT}, sha256: "garbage" }`,
  );
  const dir = await bundle({ "a.md": text });
  const listed = await cli(["migrate", dir]);
  const line = listed.out.split("\n").find((l) => l.includes("a.md  ")) ?? "";
  expect(line).toContain("not valid");
  expect(line).toContain("--reviewed");
  await cli([
    "migrate",
    "a.md",
    "--bundle",
    dir,
    "--by",
    "human:ito",
    "--write",
  ]);
  expect(await readFile(join(dir, "a.md"), "utf8")).not.toContain(
    "content_sha256",
  );
});

test("an empty or null review_requested is no request", async () => {
  for (const value of ["[]", ""]) {
    const dir = await bundle({
      "a.md": `---\ntype: Requirement\ntitle: A\nreview_requested: ${value}\n---\n\n# A\n`,
    });
    const strict = await cli(["validate", dir, "--strict"]);
    expect(strict.out).not.toContain("missing-content-hash");
    const out = await cli([
      "stamp",
      "a.md",
      "--by",
      "human:ito",
      "--bundle",
      dir,
      "--write",
    ]);
    expect(out.err).toBe("");
    expect(out.code).toBe(0);
  }
});

test("the first migration outside git keeps the note on a missing content date where content_sha256 is added", async () => {
  const base = `---\ntype: Requirement\ntitle: A\n---\n\n# A\n`;
  const h = documentHash(base, "a.md");
  if (h === null) throw new Error("cannot hash a.md");
  const text = base.replace(
    "\n---\n\n",
    `\nreview_requested:\n  - { by: adaptrace/supersede, at: ${AT}, because: /b.md, sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" } }\n---\n\n`,
  );
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-baseline-"));
  dirs.push(dir);
  await writeFile(join(dir, "a.md"), text);
  const out = await cli(["migrate", dir, "--no-git"]);
  expect(out.out).toContain("+content_sha256:");
  expect(out.out).toContain("no date of its content (generated)");
});

test("a document never recorded, with content_sha256 from a request, is checked: a hand edit is stale, and link refuses it", async () => {
  const dir = await bundle({
    "a.md": hashed(doc("A"), "a.md"),
    "c.md": hashed(doc("C"), "c.md"),
    "b.md": hashed(doc("B"), "b.md"),
    "d.md": "---\ntype: Task\ntitle: D\ndepends_on: [/a.md]\n---\n\n# D\n",
  });
  const sup = await cli([
    "supersede",
    "a.md",
    "c.md",
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(sup.code).toBe(0);
  const path = join(dir, "d.md");
  const written = await readFile(path, "utf8");
  expect(written).toContain("content_sha256:");
  expect(await stale(dir)).toBe(false);
  await writeFile(path, `${written}\nEdited by hand.\n`);
  expect(await stale(dir)).toBe(true);
  const before = await readFile(path, "utf8");
  const link = await cli([
    "link",
    "d.md",
    "--add",
    "depends_on=/b.md",
    "--by",
    "human:ito",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(link.code).not.toBe(0);
  expect(await readFile(path, "utf8")).toBe(before);
});

test("a document whose newest legacy hash matches is told to migrate the whole bundle, which adds content_sha256", async () => {
  const dir = await bundle({ "a.md": legacy(doc("A"), "a.md") });
  const out = await cli(["validate", dir]);
  expect(out.out).toContain("run adaptrace migrate on the whole bundle");
  await cli(["migrate", dir, "--write"]);
  expect(await readFile(join(dir, "a.md"), "utf8")).toContain(
    "\ncontent_sha256: {",
  );
});

test("a legacy hash that matches beside an entry without one is not told to migrate the whole bundle, which would skip it", async () => {
  const text = legacy(doc("A"), "a.md").replace(
    "\n---\n\n",
    `\nverified: [{ by: human:ito, at: ${AT} }]\n---\n\n`,
  );
  const dir = await bundle({ "a.md": text });
  const out = await cli(["validate", dir]);
  expect(out.out).not.toContain("run adaptrace migrate on the whole bundle");
  await cli(["migrate", dir, "--write"]);
  expect(await readFile(join(dir, "a.md"), "utf8")).not.toContain(
    "\ncontent_sha256:",
  );
});
