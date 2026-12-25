// What the CLI prints with --format json and what an MCP tool returns, for the
// tests that compare the two.
import { spyOn } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../src/cli";
import type { Frontmatter } from "../src/core/frontmatter";
import { serializeDocument } from "../src/core/frontmatter";
import { createServer } from "../src/mcp";
import { baselined } from "./hashed";

export interface Answer {
  code: number;
  // biome-ignore lint/suspicious/noExplicitAny: the output of any command
  json: any;
  err: string;
}
export async function asked(args: string[]): Promise<Answer> {
  const { code, text, err } = await printed([...args, "--format", "json"]);
  return { code, json: text === "" ? null : JSON.parse(text), err };
}
// The same with what it prints as it is.
export async function printed(args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const log = spyOn(console, "log").mockImplementation(
    (t) => void out.push(String(t)),
  );
  const error = spyOn(console, "error").mockImplementation(
    (t) => void err.push(String(t)),
  );
  try {
    const code = await run(args);
    return { code, text: out.join("\n"), err: err.join("\n") };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

export interface Tools {
  // The value, or the refusals of one that refused.
  call: (
    name: string,
    args?: Record<string, unknown>,
    // biome-ignore lint/suspicious/noExplicitAny: the result of any tool
  ) => Promise<{ isError: boolean; json: any; text: string; more: string }>;
  close: () => Promise<void>;
}
export async function tools(dir: string): Promise<Tools> {
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ bundle: dir, backlog: join(dir, "none") }).connect(a);
  await client.connect(b);
  return {
    call: async (name, args = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        content: { text: string }[];
      };
      const text = r.content[r.isError ? 1 : 0]?.text ?? "null";
      return {
        isError: r.isError === true,
        json: JSON.parse(text),
        text: r.content[0]?.text ?? "",
        more: r.content[1]?.text ?? "",
      };
    },
    close: () => client.close(),
  };
}

// A bundle of these documents, each recorded as it is.
export function putDocs(dir: string, docs: Record<string, Frontmatter>) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "adaptrace.yml"), "format: 3\ntimezone: UTC\n");
  for (const [path, fm] of Object.entries(docs)) {
    const text = serializeDocument({ title: path, ...fm }, "\nThe text.\n");
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(
      join(dir, path),
      fm.generated === undefined ? text : baselined(text, path),
    );
  }
}
