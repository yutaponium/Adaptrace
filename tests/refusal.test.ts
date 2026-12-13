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
import { run } from "../src/cli";
import { createServer } from "../src/mcp";
import { REFUSAL_ACTIONS } from "../src/refusal";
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

// Every refusal a planner returns says what deals with it: an object with
// an `error` in the planners carries why() or is a usage error. A guard
// for refusals added later.
test("each refusal in the planners carries its code and action", () => {
  const PLANNERS = [
    "stamp.ts",
    "review.ts",
    "link.ts",
    "set.ts",
    "supersede.ts",
    "health-kept.ts",
    "migration.ts",
    "first-version.ts",
    "backlog.ts",
    "mcp/tools/records.ts",
  ];
  const missing: string[] = [];
  for (const file of PLANNERS) {
    const text = readFileSync(join("src", file), "utf8");
    const lines = text.split("\n");
    lines.forEach((line, i) => {
      // An object literal's error key: `{ error: ...` or `error:` alone
      // on its line, as the formatter writes a long one.
      if (!/(\{\s*|^\s*)error:/.test(line)) return;
      if (/error: "(content|dependencies)"/.test(line)) return;
      // A return type, not a refusal.
      if (/(\): |function \w+\().*\{ error: string/.test(line)) return;
      // MCP's failed(), which reads a refusal.
      if (/typeof f === "string" \? \{ error: f \}/.test(line)) return;
      const around = lines.slice(Math.max(0, i - 8), i + 1).join("\n");
      if (/why\(|usageError\(/.test(around)) return;
      missing.push(`src/${file}:${i + 1}`);
    });
  }
  expect(missing).toEqual([]);
  // A command throws a refusal through failure(), which carries why(), or
  // changedRefusal(): it makes no RefusedError of its own.
  const commands = readdirSync("src/cli/commands").map((f) =>
    join("src/cli/commands", f),
  );
  const bare = commands.filter((f) =>
    readFileSync(f, "utf8").includes("new RefusedError("),
  );
  expect(bare).toEqual([]);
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
      code: "draft-exists",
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
