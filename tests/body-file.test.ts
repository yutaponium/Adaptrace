// review and stamp with --body-file (ADR-111): the new body of an existing
// document is planned over and written with its record at once.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { bodyFileRefusal, readBodyFile } from "../src/cli/body-file";
import { openBundle } from "../src/cli/shared";
import { documentHash } from "../src/core/hash";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const AT = "2026-11-01T10:00:00+09:00";
const LATER = "2026-11-02T10:00:00+09:00";

// The text with content_sha256 of its content now, as Adaptrace writes it.
function hashed(text: string, path: string): string {
  const h = documentHash(text, path);
  if (h === null) throw new Error(`cannot hash ${path}`);
  return text.replace(
    /\n---\n/,
    `\ncontent_sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" }\n---\n`,
  );
}

const A = hashed(
  `---\ntype: Requirement\ntitle: A\ngenerated: { by: human:sato, at: ${AT} }\n---\n\n# A\n\nFirst.\n`,
  "a.md",
);

// A migrated bundle with a.md and b.md, the same document.
async function bundle(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-body-file-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  await writeFile(join(dir, "a.md"), A);
  await writeFile(join(dir, "b.md"), A.replace(/a\.md/g, "b.md"));
  return dir;
}

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = log.mock.calls.map((c) => String(c[0])).join("\n");
  const err = error.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, out, err };
}

const exists = async (path: string) =>
  (await stat(path).catch(() => null)) !== null;

test("review --body-file previews the body and the record, then writes both and removes the .body", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "# A\n\nFirst, reworded.\n");
  const args = ["review", "a", "--bundle", dir, "--by", "human:sato"];
  const preview = await cli([...args, "--body-file", aside, "--at", LATER]);
  expect(preview.code).toBe(0);
  expect(preview.out).toContain("verified");
  expect(preview.out).toContain("-First.");
  expect(preview.out).toContain("+First, reworded.");
  expect(await readFile(join(dir, "a.md"), "utf8")).toBe(A);
  expect(await exists(aside)).toBe(true);
  const written = await cli([
    ...args,
    "--body-file",
    aside,
    "--at",
    LATER,
    "--write",
  ]);
  expect(written.code).toBe(0);
  const text = await readFile(join(dir, "a.md"), "utf8");
  expect(text).toContain("\n---\n\n# A\n\nFirst, reworded.\n");
  expect(text).toContain(`verified: { by: human:sato, at: ${LATER} }`);
  expect(await exists(aside)).toBe(false);
  // Recorded: the content is what the record says.
  const checked = await cli(["validate", dir]);
  expect(checked.out).not.toContain("[stale-generated]");
  expect(checked.out).toContain("0 errors");
});

test("an empty --body-file is refused: it would erase the body", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  for (const empty of ["", "\n  \n"]) {
    await writeFile(aside, empty);
    for (const command of ["review", "stamp"]) {
      const result = await cli([
        command,
        "a",
        "--bundle",
        dir,
        "--by",
        "human:sato",
        "--body-file",
        aside,
        "--at",
        LATER,
        "--write",
      ]);
      expect(result.code).toBe(2);
      expect(result.err).toContain("is empty");
    }
  }
  expect(await readFile(join(dir, "a.md"), "utf8")).toBe(A);
});

test("the body written with --body-file is recorded as the same body written by hand", async () => {
  const dir = await bundle();
  const body = "# A\n\nSecond.\n";
  // By hand, then recorded.
  const b = join(dir, "b.md");
  await writeFile(
    b,
    (await readFile(b, "utf8")).replace("# A\n\nFirst.\n", body),
  );
  const common = ["--by", "human:sato", "--at", LATER, "--write"];
  expect((await cli(["stamp", "b", "--bundle", dir, ...common])).code).toBe(0);
  // With --body-file, from a file outside the bundle: it stays.
  const outside = join(dir, "..", `${dir.split("/").pop()}-a.body`);
  await writeFile(outside, body);
  try {
    expect(
      (
        await cli([
          "stamp",
          "a",
          "--bundle",
          dir,
          "--body-file",
          outside,
          ...common,
        ])
      ).code,
    ).toBe(0);
    expect(await exists(outside)).toBe(true);
  } finally {
    await rm(outside, { force: true });
  }
  const a = await readFile(join(dir, "a.md"), "utf8");
  expect(a).toContain(`generated: { by: human:sato, at: ${LATER} }`);
  expect(a.replace(/a\.md/g, "b.md")).toBe(await readFile(b, "utf8"));
});

test("review --meaning-changed --body-file writes generated", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "\n# A\n\nChanged.\n");
  const { code } = await cli([
    "review",
    "a",
    "--bundle",
    dir,
    "--by",
    "human:sato",
    "--at",
    LATER,
    "--meaning-changed",
    "--body-file",
    aside,
    "--write",
  ]);
  expect(code).toBe(0);
  const text = await readFile(join(dir, "a.md"), "utf8");
  expect(text).toContain(`generated: { by: human:sato, at: ${LATER} }`);
  expect(text).toContain("\n---\n\n# A\n\nChanged.\n");
});

test("stamp --body-file with the body as it is has nothing to record", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "# A\n\nFirst.\n");
  const { code, out } = await cli([
    "stamp",
    "a",
    "--bundle",
    dir,
    "--by",
    "human:sato",
    "--body-file",
    aside,
    "--write",
    "--format",
    "json",
  ]);
  expect(code).toBe(1);
  expect(out).toContain("no-change-since-record");
  expect(await readFile(join(dir, "a.md"), "utf8")).toBe(A);
  expect(await exists(aside)).toBe(true);
});

test("--body-file usage errors", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "---\ntitle: x\n---\n# A\n");
  const base = ["--bundle", dir, "--by", "human:sato"];
  const front = await cli(["stamp", "a", ...base, "--body-file", aside]);
  expect(front.code).toBe(2);
  expect(front.err).toContain("starts with '---'");
  const two = await cli(["stamp", "a", "b", ...base, "--body-file", aside]);
  expect(two.code).toBe(2);
  expect(two.err).toContain("--body-file takes one document");
  const none = await cli(["review", "a", ...base, "--body-file", "no/such"]);
  expect(none.code).toBe(2);
  expect(none.err).toContain("cannot read --body-file");
  const link = await cli([
    "link",
    "a",
    ...base,
    "--add",
    "depends_on=/b.md",
    "--body-file",
    aside,
  ]);
  expect(link.code).toBe(2);
});

test("a .body changed after it was read refuses the write", async () => {
  const dir = await bundle();
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "# A\n\nSecond.\n");
  const opened = await openBundle(dir);
  const file = await readBodyFile(opened, "a.md", aside);
  expect(await bodyFileRefusal(file)).toBeNull();
  await writeFile(aside, "# A\n\nThird.\n");
  const refused = await bodyFileRefusal(file);
  expect(refused?.refused[0]?.code).toBe("changed-after-read");
  expect(refused?.refused[0]?.path).toBe("a.md.body");
  // Another file is not read again: it may be a pipe.
  const other = join(dir, "other.body");
  await writeFile(other, "# A\n\nSecond.\n");
  const elsewhere = await readBodyFile(opened, "a.md", other);
  await writeFile(other, "# A\n\nThird.\n");
  expect(await bodyFileRefusal(elsewhere)).toBeNull();
});

test("stamp --body-file gives no first version to the dependents of a document without content_sha256", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-body-file-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  const doc = (title: string, extra = "") =>
    `---\ntype: Requirement\ntitle: ${title}\n${extra}---\n\n# ${title}\n`;
  await writeFile(join(dir, "a.md"), doc("A"));
  // A dependent with a version of its own and no entry for a.md.
  await writeFile(
    join(dir, "b.md"),
    hashed(
      doc(
        "B",
        `depends_on:\n  - /a.md\ngenerated: { by: human:sato, at: ${AT} }\n`,
      ),
      "b.md",
    ),
  );
  const args = ["stamp", "a", "--bundle", dir, "--by", "human:sato"];
  // As written by hand, the dependents take its first version (ADR-103).
  const asItIs = await cli([...args, "--format", "json"]);
  expect(asItIs.out).toContain('"record": "dependency_versions"');
  const aside = join(dir, "a.md.body");
  // The same body, as the content hash takes it, is the version they have
  // seen: no blank line after the frontmatter and CRLF do not count.
  await writeFile(
    join(dir, "a.md"),
    "---\ntype: Requirement\ntitle: A\n---\n# A\n",
  );
  await writeFile(aside, "# A\r\n\r\n");
  const same = await cli([...args, "--body-file", aside, "--format", "json"]);
  expect(same.out).toContain('"record": "dependency_versions"');
  // A new body is no version the dependents have seen.
  await writeFile(aside, "# A\n\nChanged.\n");
  const b = await readFile(join(dir, "b.md"), "utf8");
  const { code } = await cli([...args, "--body-file", aside, "--write"]);
  expect(code).toBe(0);
  expect(await readFile(join(dir, "a.md"), "utf8")).toContain("Changed.");
  expect(await readFile(join(dir, "b.md"), "utf8")).toBe(b);
});

test("--body-file keeps the BOM and the line ends of the document", async () => {
  const dir = await bundle();
  const path = join(dir, "a.md");
  await writeFile(path, `﻿${A.replace(/\n/g, "\r\n")}`);
  const aside = join(dir, "a.md.body");
  await writeFile(aside, "# A\n\nSecond.\n");
  const args = ["stamp", "a", "--bundle", dir, "--by", "human:sato"];
  // Only the body and the record change in the diff.
  const preview = await cli([...args, "--body-file", aside]);
  expect(preview.out).not.toContain("-type: Requirement");
  expect(preview.out).toContain("+Second.");
  const { code } = await cli([...args, "--body-file", aside, "--write"]);
  expect(code).toBe(0);
  const text = await readFile(path, "utf8");
  expect(text.startsWith("﻿---\r\n")).toBe(true);
  expect(text).toContain("\r\n\r\n# A\r\n\r\nSecond.\r\n");
  expect(text.replace(/\r\n/g, "")).not.toContain("\n");
});
