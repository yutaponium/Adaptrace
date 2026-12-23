import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../src/cli";
import { createServer } from "../src/mcp";

// A bundle of a data format newer than this version's: refused by the
// commands and tools that read it too (ADR-141).
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "adaptrace-newer-"));
  await cp("tests/fixtures/valid", dir, { recursive: true });
  await writeFile(join(dir, "adaptrace.yml"), "format: 99\n");
});
afterEach(async () => {
  mock.restore();
  await rm(dir, { recursive: true, force: true });
});

const DOC = "requirements/security-mfa.md";
const REFUSED = { code: "newer-format", action: "update-adaptrace" };

test("every command that reads a bundle refuses a newer format", async () => {
  const bundle = ["--bundle", dir];
  const commands = [
    ["validate", dir],
    ["validate", dir, "--strict"],
    ["graph", dir],
    ["stale", dir],
    ["health", dir],
    ["unrecorded", dir],
    ["conflicts", dir],
    ["coverage", dir],
    ["list", dir],
    ["board", dir],
    ["migrate", dir],
    ["impact", DOC, ...bundle],
    ["progress", DOC, ...bundle],
    ["estimate", DOC, ...bundle],
    ["assess", DOC, ...bundle],
  ];
  for (const args of commands) {
    const out: string[] = [];
    spyOn(console, "log").mockImplementation((t) => void out.push(String(t)));
    const err = spyOn(console, "error").mockImplementation(() => {});
    const code = await run([...args, "--format", "json"]);
    const said = err.mock.calls.flat().join("\n");
    mock.restore();
    expect([args[0], code]).toEqual([args[0], 1]);
    expect(JSON.parse(out.join("\n")).refused).toMatchObject([REFUSED]);
    expect(said).toContain("adaptrace.yml has format 99, newer than");
  }
});

test("body refuses it, and info still tells the state", async () => {
  spyOn(console, "error").mockImplementation(() => {});
  const log = spyOn(console, "log").mockImplementation(() => {});
  expect(await run(["body", DOC, "--bundle", dir])).toBe(1);
  expect(log).not.toHaveBeenCalled();
  expect(await run(["info", dir, "--format", "json"])).toBe(0);
  expect(JSON.parse(String(log.mock.calls[0]?.[0])).bundle.config).toBe(
    "newer",
  );
});

test("every tool of the MCP server that opens the bundle refuses it", async () => {
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ bundle: dir, backlog: "no/such/backlog" }).connect(a);
  await client.connect(b);
  try {
    const tools: [string, Record<string, unknown>][] = [
      ["validate", {}],
      ["list_documents", {}],
      ["read_document", { path: DOC }],
      ["graph", {}],
      ["stale", {}],
      ["health", {}],
      ["unrecorded_files", {}],
      ["impact", { document: DOC }],
      ["propose_stamp", { paths: [DOC], by: "human:sato" }],
    ];
    for (const [name, args] of tools) {
      const result = await client.callTool({ name, arguments: args });
      const texts = (result.content as { text: string }[]).map((c) => c.text);
      expect([name, result.isError]).toEqual([name, true]);
      expect(texts[0]).toContain("update Adaptrace");
      expect(JSON.parse(texts[1] ?? "").refused).toMatchObject([REFUSED]);
    }
  } finally {
    await client.close();
  }
});
