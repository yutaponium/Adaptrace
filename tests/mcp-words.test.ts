// The MCP tools speak in their own words: no CLI option (--x) and no CLI
// command that has a tool is left in what they return, in a refusal or in
// a result. A command with no tool (migrating the whole bundle, health
// --keep and --unkeep) stays as the CLI's, its options too.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../src/cli";
import { createServer } from "../src/mcp";
import { inTools } from "../src/mcp/words";
import { hashRecords, stampFixture } from "./hashed";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function copy(fixture: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-words-"));
  dirs.push(dir);
  await cp(`tests/fixtures/${fixture}`, dir, { recursive: true });
  return dir;
}

async function cli(args: string[]): Promise<number> {
  spyOn(console, "log").mockImplementation(() => {});
  spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  mock.restore();
  return code;
}

async function connect(dir: string) {
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  return async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { text: string }[];
    };
    return r.content.map((c) => c.text).join("\n");
  };
}

// What is left in the CLI's words: the clauses that name the CLI's own
// command are taken out first. Document content (a diff, a file's new
// content) is not the tools' words, and the scenarios keep it free of
// options.
function leftovers(text: string): string[] {
  const words = text.replace(/the CLI's adaptrace [^;"\n]*/g, "");
  return [
    ...words.matchAll(/(?<![\w-])--[a-z][\w-]*|\badaptrace [a-z]+\b/g),
  ].map((m) => m[0]);
}

test("inTools names the tools and their parameters for the CLI's commands", () => {
  expect(
    inTools(
      "depends_on tasks/c.md is listed more than once. Leave it once with adaptrace link tasks/b.md --dedupe depends_on=/tasks/c.md --by <you> --bundle /b",
    ),
  ).toBe(
    'depends_on tasks/c.md is listed more than once. Leave it once with propose_link with path: "tasks/b.md", dedupe: [{ key: "depends_on", to: "/tasks/c.md" }] and by',
  );
  expect(
    inTools(
      "kept redundant-dependency matches no suggestion now. Remove the record with adaptrace health --unkeep 'tasks/a.md:x' --by <you>",
    ),
  ).toBe(
    "kept redundant-dependency matches no suggestion now. Remove the record with the CLI's adaptrace health --unkeep 'tasks/a.md:x' --by <you>",
  );
  expect(
    inTools(
      "record the body edited by hand with adaptrace review (--meaning-changed when the meaning changed)",
    ),
  ).toBe(
    "record the body edited by hand with propose_review (meaningChanged: true when the meaning changed)",
  );
  // A path in a command named as its tool stays as it is.
  expect(
    inTools(
      "Leave it once with adaptrace link tasks/--files.md --dedupe depends_on=/tasks/--set.md --by <you> --bundle /b",
    ),
  ).toBe(
    'Leave it once with propose_link with path: "tasks/--files.md", dedupe: [{ key: "depends_on", to: "/tasks/--set.md" }] and by',
  );
  // A path with "--" in it is not an option.
  expect(
    inTools(
      "depends_on /tasks/--set-up.md is listed more than once (--files.md)",
    ),
  ).toBe("depends_on /tasks/--set-up.md is listed more than once (--files.md)");
  expect(leftovers(inTools("fix them as adaptrace validate shows"))).toEqual(
    [],
  );
});

test("health, validate and propose_update leave no CLI option or command", async () => {
  const dir = await copy("health");
  await stampFixture(dir, ["tasks/a.md", "tasks/g.md"], {
    by: "human:sato",
    at: "2026-11-30T10:00:00+09:00",
  });
  const spec = "tasks/a.md:redundant-dependency=depends_on:/tasks/c.md";
  for (const args of [
    ["health", dir, "--keep", spec, "--reason", "direct", "--by", "human:kato"],
    [
      "link",
      "tasks/a.md",
      "--remove",
      "depends_on=/tasks/c.md",
      "--by",
      "human:kato",
      "--bundle",
      dir,
    ],
  ]) {
    expect(await cli([...args, "--write"])).toBe(0);
  }
  // A body edited by hand, which validate tells to record.
  const g = join(dir, "tasks/g.md");
  await writeFile(g, `${await readFile(g, "utf8")}\nEdited by hand.\n`);
  const call = await connect(dir);
  const health = await call("health");
  expect(health).toContain("unmatched-kept");
  expect(health).toContain("propose_link");
  const validate = await call("validate");
  expect(validate).toContain("propose_review");
  const unset = await call("propose_update", {
    path: "tasks/a.md",
    unset: ["health_kept"],
  });
  for (const text of [health, validate, unset]) {
    expect(leftovers(text)).toEqual([]);
  }
});

test("a bundle not migrated: the tools leave no CLI option but the CLI's migrate", async () => {
  const dir = await copy("supersede");
  const call = await connect(dir);
  const texts = [
    await call("validate"),
    await call("stale"),
    await call("propose_migrate", { path: "tasks/setup.md", by: "human:sato" }),
    await call("propose_stamp", {
      paths: ["tasks/setup.md"],
      by: "human:sato",
    }),
  ];
  for (const text of texts) expect(leftovers(text)).toEqual([]);
  await hashRecords(dir);
});
