// A refusal carries the code of its reason and the action that deals with
// it (ADR-107): --format json prints them on stdout, and the MCP tools
// return them with the message.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  REFUSAL_ACTIONS,
  REFUSAL_CODES,
  type RefusalAction,
  type RefusalCode,
} from "../src/checks/refusal";
import { run } from "../src/cli";
import { createServer } from "../src/mcp";
import { hashRecords } from "./hashed";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

// The supersede fixture; with `hashed`, each latest record with a hash.
async function bundle(hashed: boolean): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-refusal-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  if (hashed) await hashRecords(dir);
  return dir;
}

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = {
    code,
    out: log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
  mock.restore();
  return out;
}

const refusedOf = (text: string) =>
  (
    JSON.parse(text) as {
      refused: Record<string, unknown>[];
    }
  ).refused;

test("a refusal of the entry check names each document, its code, action and command", async () => {
  const dir = await bundle(false);
  const out = await cli([
    "stamp",
    "tasks/setup.md",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(out.code).toBe(1);
  const [first] = refusedOf(out.out);
  expect(first).toEqual({
    path: "tasks/setup.md",
    code: "record-without-hash",
    action: "migrate-document",
    message: expect.stringContaining(
      "tasks/setup.md: it has no content_sha256",
    ),
    // Two ways, by what the person finds (the message tells both): no
    // one next command.
    command: null,
  });
  // The message stays on stderr, as without --format json.
  expect(out.err).toContain(
    "adaptrace: tasks/setup.md: it has no content_sha256",
  );
});

test("a refusal by a planner carries its code and action, in one order of keys", async () => {
  const dir = await bundle(true);
  const out = await cli([
    "set",
    "tasks/setup.md",
    "--set",
    "state=done",
    "--by",
    "human:sato",
    "--at",
    "2000-01-01T00:00:00Z",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(out.code).toBe(1);
  const refused = refusedOf(out.out);
  expect(refused).toEqual([
    {
      path: "tasks/setup.md",
      code: "at-before-record",
      action: "fix-command",
      message: expect.stringContaining("give a later --at"),
      command: null,
    },
  ]);
  expect(Object.keys(refused[0] ?? {})).toEqual([
    "path",
    "code",
    "action",
    "message",
    "command",
  ]);
});

test("a usage error with --format json is a refusal to fix the command", async () => {
  const dir = await bundle(true);
  const out = await cli([
    "set",
    "tasks/setup.md",
    "--set",
    "generated=x",
    "--by",
    "human:sato",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(out.code).toBe(2);
  expect(refusedOf(out.out)).toMatchObject([
    { path: null, code: "usage", action: "fix-command", command: null },
  ]);
});

test("without --format json, a refusal prints nothing on stdout", async () => {
  const dir = await bundle(false);
  const out = await cli([
    "stamp",
    "tasks/setup.md",
    "--by",
    "human:sato",
    "--bundle",
    dir,
  ]);
  expect(out.code).toBe(1);
  expect(out.out).toBe("");
  expect(out.err).toContain("it has no content_sha256");
});

test("an MCP tool returns the refusal as JSON after its message", async () => {
  const dir = await bundle(false);
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const r = (await client.callTool({
    name: "propose_stamp",
    arguments: { paths: ["tasks/setup.md"], by: "human:sato" },
  })) as { content: { text: string }[]; isError?: boolean };
  await client.close();
  expect(r.isError).toBe(true);
  expect(r.content[0]?.text).toContain("it has no content_sha256");
  const [first] = refusedOf(r.content[1]?.text ?? "");
  expect(first).toMatchObject({
    path: "tasks/setup.md",
    code: "record-without-hash",
    action: "migrate-document",
  });
  // In the tools' words, as the message is.
  expect(r.content[0]?.text).toContain("propose_migrate");
  expect(first?.command).toBeNull();
});

// The type of a refusal asks for its code and action (Failure in
// src/checks/refusal.ts), so tsc finds one left out: no test scans for them.

test("a write refused for errors carries its code and action", async () => {
  const dir = await bundle(true);
  const r = await cli([
    "new",
    "tasks/x.md",
    "--type",
    "Task",
    "--title",
    "X",
    "--set",
    "depends_on=/nope/missing.md",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(r.code).toBe(1);
  expect(refusedOf(r.out)).toMatchObject([
    { path: "tasks/x.md", code: "change-has-errors", action: "fix-command" },
  ]);
});

test("a record given for a new document is fixed on the command line", async () => {
  const dir = await bundle(true);
  const r = await cli([
    "new",
    "tasks/y.md",
    "--type",
    "Task",
    "--title",
    "Y",
    "--set",
    "verified={by: a}",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(r.code).toBe(1);
  // No file to fix by hand: the value given is what to change.
  expect(refusedOf(r.out)).toMatchObject([
    { path: "tasks/y.md", code: "invalid-record-given", action: "fix-command" },
  ]);
});

test("a blank --by of meeting is a usage error, not a refused draft", async () => {
  const dir = await bundle(true);
  const r = await cli([
    "meeting",
    "change-requests/cr-1.md",
    "--date",
    "2026-12-01",
    "--name",
    "kickoff",
    "--by",
    " ",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(r.code).toBe(2);
  expect(refusedOf(r.out)).toMatchObject([{ code: "usage" }]);
});

test("the next command runs as given: with the bundle, and --no-git outside git", async () => {
  const dir = await bundle(true);
  await Bun.write(
    join(dir, "tasks/new.md"),
    "---\ntype: Task\ntitle: New\n---\n\n# New\n",
  );
  const set = await cli([
    "set",
    "tasks/new.md",
    "--set",
    "title=X",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(refusedOf(set.out)).toMatchObject([
    {
      code: "no-content-record",
      action: "stamp-first",
      command: `adaptrace stamp tasks/new.md --by <you> --bundle ${dir}`,
    },
  ]);
  // A review of it has two ways (stamp, or --meaning-changed): no one
  // command.
  const review = await cli([
    "review",
    "tasks/new.md",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(refusedOf(review.out)).toMatchObject([
    { code: "review-without-record", action: "ask-person", command: null },
  ]);
  // The MCP tools name the tool, in the server's bundle.
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const r = (await client.callTool({
    name: "propose_link",
    arguments: {
      path: "tasks/new.md",
      add: [{ key: "depends_on", to: "/requirements/notify.md" }],
      by: "human:a",
    },
  })) as { content: { text: string }[] };
  await client.close();
  expect(refusedOf(r.content[1]?.text ?? "")[0]?.command).toBe(
    'propose_stamp with paths: ["tasks/new.md"] and by',
  );
  // The temporary directory is outside git.
  await rm(join(dir, "adaptrace.yml"));
  const stamp = await cli([
    "stamp",
    "tasks/new.md",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(refusedOf(stamp.out)).toMatchObject([
    {
      code: "no-config",
      action: "migrate-bundle",
      command: `adaptrace migrate ${dir} --no-git`,
    },
  ]);
});

test("a meeting draft's refusal carries its code and action", async () => {
  const dir = await bundle(true);
  // The path of the draft is taken already.
  await Bun.write(
    join(dir, "meetings/2026-12-01-kickoff.md"),
    "---\ntype: Meeting\ntitle: x\n---\n",
  );
  const taken = await cli([
    "meeting",
    "change-requests/cr-1.md",
    "--date",
    "2026-12-01",
    "--name",
    "kickoff",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(taken.code).toBe(1);
  expect(
    (JSON.parse(taken.out) as { refused: Record<string, unknown>[] }).refused,
  ).toMatchObject([
    {
      path: "meetings/2026-12-01-kickoff.md",
      code: "path-taken",
      action: "fix-command",
    },
  ]);
});

test("a meeting draft skips a numbered path taken by a link", async () => {
  const dir = await bundle(true);
  const first = await cli([
    "meeting",
    "change-requests/cr-1.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  const path = (JSON.parse(first.out) as { draft: { path: string } }).draft
    .path;
  await mkdir(join(dir, dirname(path)), { recursive: true });
  await symlink("nowhere.md", join(dir, path));
  const again = await cli([
    "meeting",
    "change-requests/cr-1.md",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(
    (JSON.parse(again.out) as { draft: { path: string } }).draft.path,
  ).not.toBe(path);
});

test("a directory that cannot be made is a failed write, not a refusal", async () => {
  const dir = await bundle(true);
  // A file where the meetings directory would be.
  await rm(join(dir, "meetings"), { recursive: true, force: true });
  await Bun.write(join(dir, "meetings"), "not a directory\n");
  const r = await cli([
    "meeting",
    "change-requests/cr-1.md",
    "--date",
    "2026-12-01",
    "--name",
    "kickoff",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(r.code).toBe(1);
  const out = JSON.parse(r.out) as { writeError: string | null };
  expect(out.writeError).not.toBeNull();
  expect(out).not.toHaveProperty("refused");
});

test("an MCP tool classifies a failure that is not of its input", async () => {
  const dir = await bundle(true);
  const server = createServer({ bundle: dir, backlog: join(dir, "nowhere") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const r = (await client.callTool({
    name: "sync_plan",
    arguments: {},
  })) as { content: { text: string }[] };
  await client.close();
  expect(refusedOf(r.content[1]?.text ?? "")).toMatchObject([
    { code: "no-backlog", action: "nothing-to-do" },
  ]);
});

test("the spec's table gives each code the action of REFUSAL_CODES", () => {
  for (const [file, heading] of [
    ["docs/spec/schema.md", "### 断るときの出力"],
    ["docs/spec/schema.en.md", "### Output on a refusal"],
  ] as const) {
    const text = readFileSync(file, "utf8");
    const section = text.slice(text.indexOf(heading));
    const rows = section
      .slice(0, section.indexOf("\n### ", 1))
      .split("\n")
      // The rows of the actions, not the header.
      .filter((l) => /^\| `[a-z-]+` \|/.test(l) && !l.startsWith("| `action`"));
    expect(rows).toHaveLength(REFUSAL_ACTIONS.length);
    for (const row of rows) {
      const [, action, , codes] = row.split("|").map((c) => c.trim());
      for (const [, code] of (codes ?? "").matchAll(/`([a-z-]+)`/g)) {
        if (code === undefined || !(code in REFUSAL_CODES)) continue;
        expect([code, REFUSAL_CODES[code as RefusalCode]]).toEqual([
          code,
          action?.replaceAll("`", "") as RefusalAction,
        ]);
      }
    }
  }
});

test("migrate is suggested with --no-git only for a first migration outside git", async () => {
  const dir = await bundle(true);
  // A migrated bundle of an older format.
  await Bun.write(join(dir, "adaptrace.yml"), "format: 1\n");
  const r = await cli([
    "stamp",
    "tasks/setup.md",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(refusedOf(r.out)).toMatchObject([
    { code: "older-format", command: `adaptrace migrate ${dir}` },
  ]);
});

test("the actions are the ones the skills know", () => {
  expect(REFUSAL_ACTIONS).toEqual([
    "fix-command",
    "retry",
    "ack-dependency",
    "record-change-first",
    "stamp-first",
    "migrate-document",
    "migrate-bundle",
    "update-adaptrace",
    "fix-by-hand",
    "ask-person",
    "nothing-to-do",
  ]);
  // Each action is used somewhere in src/.
  const sources = readdirSync("src", { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(join("src", f), "utf8"))
    .join("\n");
  for (const action of REFUSAL_ACTIONS) {
    if (action === "fix-command") continue;
    expect(sources).toContain(`"${action}"`);
  }
});

test("supersede by a deprecated document is a command to fix (ADR-148)", async () => {
  const dir = await bundle(true);
  const r = await cli([
    "supersede",
    "decisions/sns.md",
    "tasks/old.md",
    "--by",
    "human:a",
    "--bundle",
    dir,
    "--format",
    "json",
  ]);
  expect(refusedOf(r.out)).toMatchObject([
    {
      path: "tasks/old.md",
      code: "phase-not-allowed",
      action: "fix-command",
      command: null,
    },
  ]);
});
