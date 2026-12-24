// adaptrace set (ADR-078): the frontmatter is changed with a command, and a
// person edits only the body by hand.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { parseDocument } from "../src/core/frontmatter";
import { writeState } from "../src/output";
import { stampFixture } from "./hashed";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function cli(dir: string, args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run([...args, "--bundle", dir]);
  const out = {
    code,
    out: log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
  mock.restore();
  return out;
}

const TASK = "tasks/setup.md";
const AT = "2026-11-30T10:00:00+09:00";

async function fm(dir: string, path = TASK) {
  const parsed = parseDocument(await readFile(join(dir, path), "utf8"));
  if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
  return parsed.frontmatter;
}

// The supersede fixture with the task recorded with a hash.
async function bundle(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-set-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  await stampFixture(dir, [TASK], { by: "human:sato", at: AT });
  return dir;
}

const set = (dir: string, ...args: string[]) =>
  cli(dir, ["set", TASK, "--by", "human:kato", ...args]);

async function issues(dir: string, path = TASK) {
  const b = await loadBundle(dir);
  return (await validateAll(b)).filter((i) => i.file === path);
}

test("set changes a key other than the content with modified only", async () => {
  const dir = await bundle();
  const generated = (await fm(dir)).generated;
  const preview = await set(
    dir,
    "--set",
    "work_state=done",
    "--set",
    "owner=kato",
  );
  expect(preview.code).toBe(0);
  expect(preview.out).toContain(`${TASK}  modified  (not written`);
  // Not written without --write.
  expect((await fm(dir)).work_state).not.toBe("done");
  const r = await set(
    dir,
    "--set",
    "work_state=done",
    "--set",
    "owner=kato",
    "--write",
  );
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  const after = await fm(dir);
  expect(after.work_state).toBe("done");
  expect(after.owner).toBe("kato");
  expect(after.generated).toEqual(generated);
  expect((after.modified as { by: string }).by).toBe("human:kato");
  // A new key goes above modified, which stays just above generated.
  const text = await readFile(join(dir, TASK), "utf8");
  expect(text.indexOf("owner:")).toBeLessThan(text.indexOf("modified:"));
  expect(text.indexOf("modified:")).toBeLessThan(text.indexOf("generated:"));
  expect(await issues(dir)).toEqual([]);
});

test("set records a title change with generated and its hash", async () => {
  const dir = await bundle();
  const r = await set(dir, "--set", "title=Prepare the mail relay", "--write");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(r.out).toContain("generated");
  const after = await fm(dir);
  expect(after.title).toBe("Prepare the mail relay");
  const g = after.generated as { by: string; at: string };
  expect(g.by).toBe("human:kato");
  expect(g.at).not.toBe(AT);
  expect(after.content_sha256).toBeDefined();
  expect(await issues(dir)).toEqual([]);
});

test("set removes a key with --unset, and refuses one it does not have", async () => {
  const dir = await bundle();
  expect((await set(dir, "--set", "owner=kato", "--write")).code).toBe(0);
  const r = await set(dir, "--unset", "owner", "--write");
  expect(r.code).toBe(0);
  expect((await fm(dir)).owner).toBeUndefined();
  const missing = await set(dir, "--unset", "owner");
  expect(missing.code).toBe(1);
  expect(missing.err).toContain(`${TASK} has no 'owner' to remove`);
  const type = await set(dir, "--unset", "type");
  expect(type.code).toBe(2);
  expect(type.err).toContain("'type' is given when a document is made");
});

test("set refuses dependency keys and records", async () => {
  const dir = await bundle();
  for (const [args, message] of [
    [["--set", "depends_on=/decisions/sns.md"], "use adaptrace link"],
    [["--unset", "depends_on"], "use adaptrace link"],
    [["--set", "supersedes=/decisions/mail.md"], "use adaptrace link"],
    [["--set", "generated=x"], "use adaptrace stamp"],
    [["--unset", "review_requested"], "use adaptrace review"],
    [["--set", "modified=x"], "'modified' is a record"],
  ] as const) {
    const r = await set(dir, ...args);
    expect(r.code).toBe(2);
    expect(r.err).toContain(message);
  }
});

test("set needs --by and a change, and refuses one that changes nothing", async () => {
  const dir = await bundle();
  const noBy = await cli(dir, ["set", TASK, "--set", "work_state=done"]);
  expect(noBy.code).toBe(2);
  expect(noBy.err).toContain("set needs --by");
  const nothing = await set(dir);
  expect(nothing.code).toBe(2);
  expect(nothing.err).toContain("set needs --set key=value or --unset key");
  const state = (await fm(dir)).work_state as string;
  const same = await set(dir, "--set", `work_state=${state}`);
  expect(same.code).toBe(1);
  expect(same.err).toContain("nothing to change");
});

test("set does not record a content change with a body edited by hand", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(p, `${await readFile(p, "utf8")}\nEdited by hand.\n`);
  const r = await set(dir, "--set", "title=Another title");
  expect(r.code).toBe(1);
  expect(r.err).toContain(
    "its body changed after Adaptrace last wrote or recorded it, without a record; record that first with adaptrace review or adaptrace stamp",
  );
  // A key other than the content is still changed.
  const state = await set(dir, "--set", "work_state=done", "--write");
  expect(state.code).toBe(0);
});

test("set refuses an --at before the latest record", async () => {
  const dir = await bundle();
  const r = await set(
    dir,
    "--set",
    "work_state=done",
    "--at",
    "2026-11-29T10:00:00+09:00",
  );
  expect(r.code).toBe(1);
  expect(r.err).toContain("give a later --at");
});

test("set gives the change as JSON", async () => {
  const dir = await bundle();
  const r = await set(dir, "--set", "tags=mail", "--format", "json");
  expect(r.code).toBe(0);
  const out = JSON.parse(r.out);
  expect(out.path).toBe(TASK);
  expect(out.record).toBe("modified");
  expect(out.set).toEqual(["tags"]);
  expect(out.written).toBe(false);
  expect(out.diff).toContain("+tags:");
});

test("set refuses a quoted key it would write twice, and keeps comments of the records", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  const text = await readFile(p, "utf8");
  await writeFile(p, text.replace(/^work_state:/m, '"work_state":'));
  const quoted = await set(dir, "--set", "work_state=done");
  expect(quoted.code).toBe(1);
  expect(quoted.err).toContain("cannot be changed safely");
  await writeFile(p, text.replace(/^(generated: .*)$/m, "$1  # by sato"));
  const comment = await set(dir, "--set", "title=Prepare the mail relay");
  expect(comment.code).toBe(1);
  expect(comment.err).toContain("would remove a comment");
});

test("set keeps a source with the same title as it is", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "sources:\n  - { title: RFP, url: https://example.com/rfp }\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const r = await set(
    dir,
    "--set",
    "sources=RFP",
    "--set",
    "sources=RFP v2",
    "--write",
  );
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect((await fm(dir)).sources).toEqual([
    { title: "RFP", url: "https://example.com/rfp" },
    { title: "RFP v2" },
  ]);
  const none = await set(dir, "--set", "sources=null");
  expect(none.code).toBe(2);
  expect(none.err).toContain("--unset sources");
  // The one rule of propose_update (planSet), not one of the CLI's own.
  expect(none.err).toContain("sources takes titles");
});

test("the state of a write names one document as it, more as them", () => {
  expect(writeState(0, 1, false, false)).toBe(
    "not written; --write applies it",
  );
  expect(writeState(0, 2, false, false)).toBe(
    "not written; --write applies them",
  );
  expect(writeState(0, 1, false, true)).toBe(
    "not written; fix the errors first",
  );
  expect(writeState(1, 2, true, false)).toBe("1 of 2 written");
});

test("set reads a key named like an object property as any other", async () => {
  const dir = await bundle();
  const r = await set(dir, "--set", "toString=x");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  const missing = await set(dir, "--unset", "constructor");
  expect(missing.code).toBe(1);
  expect(missing.err).toContain("has no 'constructor' to remove");
});

test("a title change over a dependency changed since is an edit: the document stays older than it, and --ack is gone (ADR-088)", async () => {
  const dir = await bundle();
  const sender = "tasks/sender.md";
  const run = (...args: string[]) => cli(dir, [...args, "--by", "human:sato"]);
  await stampFixture(dir, [sender], { by: "human:sato", at: AT });
  // A dependency changed after it.
  await stampFixture(dir, ["decisions/mail.md"], {
    by: "human:sato",
    at: "2026-12-01T10:00:00+09:00",
  });
  const older = async () =>
    (await cli(dir, ["stale", "--format", "json"])).out.includes(
      '"decisions/mail.md"',
    );
  expect(await older()).toBe(true);
  const r = await run(
    "set",
    sender,
    "--set",
    "title=Build the mail sender",
    "--write",
  );
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  // An edit is no review of the dependency's change.
  expect(await older()).toBe(true);
  const acked = await run(
    "set",
    sender,
    "--set",
    "work_state=done",
    "--ack",
    "decisions/mail.md",
  );
  expect(acked.code).toBe(2);
  expect(acked.err).toContain("--ack");
});

test("set refuses any change in a document whose latest record has no hash (ADR-082)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-set-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  for (const change of ["title=Prepare the mail relay", "work_state=done"]) {
    const r = await set(dir, "--set", change);
    expect(r.code).toBe(1);
    expect(r.err).toContain("it has no content_sha256");
    expect(r.err).toContain("adaptrace migrate");
  }
  const none = await set(dir, "--set", "sources=~");
  expect(none.code).toBe(2);
  expect(none.err).toContain("--unset sources");
  // The one rule of propose_update (planSet), not one of the CLI's own.
  expect(none.err).toContain("sources takes titles");
});

test("the state of a write names one document as it, more as them", () => {
  expect(writeState(0, 1, false, false)).toBe(
    "not written; --write applies it",
  );
  expect(writeState(0, 2, false, false)).toBe(
    "not written; --write applies them",
  );
  expect(writeState(0, 1, false, true)).toBe(
    "not written; fix the errors first",
  );
  expect(writeState(1, 2, true, false)).toBe("1 of 2 written");
});

test("set keeps two sources with one title as two", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "sources:\n  - { title: Spec, url: https://example.com/a }\n  - { title: Spec, url: https://example.com/b }\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const r = await set(
    dir,
    "--set",
    "sources=Spec",
    "--set",
    "sources=Spec",
    "--set",
    "sources=Notes",
    "--write",
  );
  expect(r.err).toBe("");
  expect((await fm(dir)).sources).toEqual([
    { title: "Spec", url: "https://example.com/a" },
    { title: "Spec", url: "https://example.com/b" },
    { title: "Notes" },
  ]);
});

test("set undoes a title changed by hand with modified only", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  const generated = (await fm(dir)).generated;
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^title: .*$/m,
      "title: Changed by hand",
    ),
  );
  const r = await set(dir, "--set", "title=Set up the mail server", "--write");
  expect(r.err).toBe("");
  expect(r.code).toBe(0);
  expect(r.out).toContain(`${TASK}  modified`);
  expect((await fm(dir)).generated).toEqual(generated);
  expect(await issues(dir)).toEqual([]);
});

test("set keeps a source whose title reads as a number, and skips a value it has", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "priority: 3\nsources:\n  - { title: 2024, url: https://example.com/2024 }\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const same = await set(dir, "--set", "priority=3");
  expect(same.code).toBe(1);
  expect(same.err).toContain("nothing to change");
  const r = await set(
    dir,
    "--set",
    "priority=3",
    "--set",
    "sources=2024",
    "--set",
    "sources=Other",
    "--format",
    "json",
    "--write",
  );
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out).set).toEqual(["sources"]);
  const after = await fm(dir);
  expect(after.priority).toBe(3);
  expect(after.sources).toEqual([
    { title: 2024, url: "https://example.com/2024" },
    { title: "Other" },
  ]);
});

test("set keeps a number a number, refuses resource_sha256, and lists a key once", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "priority: 2\nurgent: false\ngenerated:",
    ),
  );
  const r = await set(
    dir,
    "--set",
    "priority=3",
    "--set",
    "urgent=true",
    "--unset",
    "work_state",
    "--unset",
    "work_state",
    "--format",
    "json",
    "--write",
  );
  expect(r.err).toBe("");
  expect(JSON.parse(r.out).unset).toEqual(["work_state"]);
  const after = await fm(dir);
  expect(after.priority).toBe(3);
  expect(after.urgent).toBe(true);
  const hash = await set(dir, "--set", "resource_sha256=abc");
  expect(hash.code).toBe(2);
  expect(hash.err).toContain("adaptrace review --files");
});

test("set removes resource_sha256 with the resource it was of", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "resource: ../notes.txt\nresource_sha256: abc\ngenerated:",
    ),
  );
  const r = await set(
    dir,
    "--unset",
    "resource",
    "--format",
    "json",
    "--write",
  );
  expect(r.err).toBe("");
  expect(JSON.parse(r.out).unset).toEqual(["resource", "resource_sha256"]);
  expect((await fm(dir)).resource_sha256).toBeUndefined();
});

test("set takes back a title changed by hand while the body stays edited", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    `${(await readFile(p, "utf8")).replace(/^title: .*$/m, "title: Changed by hand")}\nEdited by hand.\n`,
  );
  const r = await set(dir, "--set", "title=Set up the mail server", "--write");
  expect(r.err).toBe("");
  expect(r.out).toContain(`${TASK}  modified`);
  // The body is recorded after it.
  const review = await cli(dir, ["review", TASK, "--by", "human:sato"]);
  expect(review.err).toBe("");
  expect(review.code).toBe(0);
});

test("set matches a source written as plain text", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "sources:\n  - Plain\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const r = await set(dir, "--set", "sources=Plain", "--set", "sources=Other");
  expect(r.code).toBe(0);
  expect(r.out).toContain("+  - title: Other");
  expect(r.out).not.toContain("-  - Plain");
});

test("set keeps a source without a title, and reads TRUE for a boolean", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "urgent: false\nsources:\n  - { url: https://example.com/spec }\n  - { title: RFP }\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const r = await set(
    dir,
    "--set",
    "sources=RFP",
    "--set",
    "sources=Memo",
    "--set",
    "urgent=TRUE",
    "--write",
  );
  expect(r.err).toBe("");
  const after = await fm(dir);
  expect(after.sources).toEqual([
    { url: "https://example.com/spec" },
    { title: "RFP" },
    { title: "Memo" },
  ]);
  // Naming the sources there in their order changes nothing.
  const same = await set(dir, "--set", "sources=RFP", "--set", "sources=Memo");
  expect(same.code).toBe(1);
  expect(same.err).toContain("nothing to change");
  expect(after.urgent).toBe(true);
});

test("set matches a source written as a number, and names a title changed by hand", async () => {
  const dir = await bundle();
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      /^generated:/m,
      "sources:\n  - 2024\n  - RFP\ngenerated:",
    ),
  );
  expect(
    (await cli(dir, ["stamp", TASK, "--by", "human:sato", "--write"])).code,
  ).toBe(0);
  const same = await set(dir, "--set", "sources=2024", "--set", "sources=RFP");
  expect(same.code).toBe(1);
  expect(same.err).toContain("nothing to change");
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(/^title: .*$/m, "title: Hand edit"),
  );
  const hand = await set(dir, "--set", "title=Hand edit");
  expect(hand.code).toBe(1);
  expect(hand.err).toContain("record it with adaptrace stamp");
});

test("set does not take a title back at a review request's value that a later record follows", async () => {
  const dir = await bundle();
  const run = (...args: string[]) => cli(dir, [...args, "--by", "human:sato"]);
  expect(
    (
      await run(
        "link",
        TASK,
        "--add",
        "depends_on=/decisions/mail.md",
        "--write",
      )
    ).code,
  ).toBe(0);
  expect(
    (await run("set", TASK, "--set", "title=Second title", "--write")).code,
  ).toBe(0);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(/^title: .*$/m, "title: Hand edit"),
  );
  // The title at the request is not what the latest generated records.
  const r = await run("set", TASK, "--set", "title=Set up the mail server");
  expect(r.code).toBe(1);
  expect(r.err).toContain(
    "its frontmatter changed after Adaptrace last wrote or recorded it",
  );
});

test("set takes back a title changed by hand after a review request, and gives title one value", async () => {
  const dir = await bundle();
  expect(
    (
      await cli(dir, [
        "link",
        TASK,
        "--add",
        "depends_on=/decisions/mail.md",
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  const p = join(dir, TASK);
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(/^title: .*$/m, "title: Hand edit"),
  );
  const r = await set(dir, "--set", "title=Set up the mail server", "--write");
  expect(r.err).toBe("");
  expect(r.out).toContain(`${TASK}  modified`);
  const two = await set(dir, "--set", "title=A", "--set", "title=B");
  expect(two.code).toBe(2);
  expect(two.err).toContain("'title' takes one value");
});
