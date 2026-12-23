// The MCP tools propose_link, propose_review, propose_stamp,
// propose_migrate and propose_supersede (ADR-076, ADR-089) propose what
// the CLI's link, review, stamp, migrate and supersede write, and write
// nothing themselves.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../src/cli";
import { createServer } from "../src/mcp";
import { hashRecords, stampFixture } from "./hashed";

const dirs: string[] = [];

afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

// The fixture with a hash in each latest record, as migrate adds it: the
// entry check (ADR-082) refuses a record without one. With `raw`, as the
// fixture has it.
async function copy(raw = false): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-records-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  if (!raw) await hashRecords(dir);
  return dir;
}

// The bundle with the new decision and the setup task recorded at
// 2026-11-30, the others with a hash.
async function hashed(): Promise<string> {
  const dir = await copy(true);
  await stampFixture(dir, ["decisions/sns.md", "tasks/setup.md"], {
    by: "human:sato",
    at: "2026-11-30T10:00:00+09:00",
  });
  await hashRecords(dir);
  return dir;
}

// The CLI, quiet, in the bundle at dir.
async function cli(dir: string, args: string[]): Promise<number> {
  spyOn(console, "log").mockImplementation(() => {});
  spyOn(console, "error").mockImplementation(() => {});
  const code = await run([...args, "--bundle", dir]);
  mock.restore();
  return code;
}

// The CLI's JSON output, in the bundle at dir.
async function cliOut(
  dir: string,
  args: string[],
): Promise<{ changes: Record<string, unknown>[] }> {
  const log = spyOn(console, "log").mockImplementation(() => {});
  spyOn(console, "error").mockImplementation(() => {});
  await run([...args, "--bundle", dir]);
  const out = String(log.mock.calls[0]?.[0]);
  mock.restore();
  return JSON.parse(out);
}

interface Result {
  isError?: boolean;
  text: string;
  value: {
    files: { path: string; content: string; issues: unknown[] }[];
    errors: boolean;
    writeError: null;
    [key: string]: unknown;
  };
}

async function connect(dir: string) {
  const server = createServer({ bundle: dir, backlog: join(dir, "backlog") });
  const client = new Client({ name: "test", version: "0" });
  const [x, y] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(x), client.connect(y)]);
  const call = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<Result> => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { text: string }[];
      isError?: boolean;
    };
    const text = r.content[0]?.text ?? "";
    return {
      isError: r.isError,
      text,
      value: r.isError ? ({} as Result["value"]) : JSON.parse(text),
    };
  };
  return { call, close: () => client.close() };
}

// The times differ between two runs: the rest must not.
const withoutTimes = (text: string) =>
  text.replace(/\bat: [0-9T:.+Z-]+/g, "at: <now>");

// Each file the tool proposes is what the CLI wrote in cliDir.
async function sameAsCli(tool: Result, cliDir: string): Promise<void> {
  expect(tool.isError).not.toBe(true);
  expect(tool.value.errors).toBe(false);
  expect(tool.value.writeError).toBeNull();
  expect(tool.value.files.length).toBeGreaterThan(0);
  for (const f of tool.value.files) {
    const written = await readFile(join(cliDir, f.path), "utf8");
    expect(withoutTimes(f.content)).toBe(withoutTimes(written));
  }
}

test("propose_link proposes what link writes", async () => {
  const [a, b] = [await hashed(), await hashed()];
  const before = await readFile(join(a, "tasks/setup.md"), "utf8");
  expect(
    await cli(b, [
      "link",
      "tasks/setup.md",
      "--add",
      "depends_on=/decisions/sns.md",
      "--by",
      "human:sato",
      "--write",
    ]),
  ).toBe(0);
  const mcp = await connect(a);
  const r = await mcp.call("propose_link", {
    path: "tasks/setup.md",
    add: [{ key: "depends_on", to: "/decisions/sns.md" }],
    by: "human:sato",
  });
  await sameAsCli(r, b);
  expect(await readFile(join(a, "tasks/setup.md"), "utf8")).toBe(before);
  expect(r.value.record).toBe("review_requested");
  expect(r.value.added).toEqual([
    { key: "depends_on", to: "/decisions/sns.md" },
  ]);
  await mcp.close();
});

test("propose_migrate proposes what migrate <document> --reviewed writes, for one document", async () => {
  const [a, b] = [await hashed(), await hashed()];
  for (const dir of [a, b]) {
    // A request an earlier version wrote, and no content_sha256: the
    // document does not follow the rules, and review refuses it.
    const p = join(dir, "tasks/setup.md");
    await writeFile(
      p,
      (await readFile(p, "utf8"))
        .replace(/^content_sha256: .*\n/m, "")
        .replace(
          "\ngenerated:",
          "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-30T11:00:00+09:00, because: /decisions/sns.md }\ngenerated:",
        ),
    );
  }
  const linked = await readFile(join(a, "tasks/setup.md"), "utf8");
  expect(
    await cli(b, [
      "migrate",
      "tasks/setup.md",
      "--reviewed",
      "--by",
      "human:sato",
      "--write",
    ]),
  ).toBe(0);
  const mcp = await connect(a);
  const r = await mcp.call("propose_migrate", {
    path: "tasks/setup.md",
    reviewed: true,
    by: "human:sato",
  });
  expect(r.isError).not.toBe(true);
  // As the other propose_* tools: errors tells a draft not to apply.
  expect(r.value.errors).toBe(false);
  expect(r.value.diffs).toHaveLength(1);
  expect(r.value.documents).toEqual([
    expect.objectContaining({ path: "tasks/setup.md", steps: ["reviewed"] }),
  ]);
  const file = (r.value.files as { path: string; content: string }[]).find(
    (f) => f.path === "tasks/setup.md",
  );
  expect(withoutTimes(file?.content ?? "")).toBe(
    withoutTimes(await readFile(join(b, "tasks/setup.md"), "utf8")),
  );
  expect(await readFile(join(a, "tasks/setup.md"), "utf8")).toBe(linked);
  // meaningChanged and ack are for a review.
  const refused = await mcp.call("propose_migrate", {
    path: "tasks/setup.md",
    meaningChanged: true,
    by: "human:sato",
  });
  expect(refused.isError).toBe(true);
  expect(refused.text).toBe("meaningChanged is for reviewed: true");
  const kept = await mcp.call("propose_migrate", {
    path: "tasks/setup.md",
    keepRequests: true,
    by: "human:sato",
  });
  expect(kept.text).toBe("keepRequests is for reviewed: true");
  await mcp.close();
});

test("propose_migrate proposes what migrate --stamp and --keep-requests write", async () => {
  const [a, b] = [await hashed(), await hashed()];
  const path = "tasks/setup.md";
  for (const dir of [a, b]) {
    const p = join(dir, path);
    await writeFile(p, `${await readFile(p, "utf8")}\nEdited by hand.\n`);
  }
  const edited = await readFile(join(a, path), "utf8");
  const mcp = await connect(a);
  const proposed = async (input: Record<string, unknown>) => {
    const r = await mcp.call("propose_migrate", {
      path,
      by: "human:sato",
      ...input,
    });
    expect(r.isError).not.toBe(true);
    return (r.value.files as { path: string; content: string }[]).find(
      (f) => f.path === path,
    )?.content;
  };
  const args = ["migrate", path, "--by", "human:sato", "--write"];
  expect(await cli(b, [...args, "--stamp"])).toBe(0);
  expect(withoutTimes((await proposed({ stamp: true })) ?? "")).toBe(
    withoutTimes(await readFile(join(b, path), "utf8")),
  );
  const both = await mcp.call("propose_migrate", {
    path,
    by: "human:sato",
    stamp: true,
    reviewed: true,
  });
  expect(both.isError).toBe(true);
  expect(both.text).toContain("either stamp or reviewed");
  expect(await readFile(join(a, path), "utf8")).toBe(edited);

  // A request that waits for its own review.
  for (const dir of [a, b]) {
    await writeFile(
      join(dir, path),
      edited.replace(
        "\ngenerated:",
        "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-30T11:00:00+09:00, because: /decisions/sns.md }\ngenerated:",
      ),
    );
  }
  expect(await cli(b, [...args, "--reviewed", "--keep-requests"])).toBe(0);
  const kept = await proposed({ reviewed: true, keepRequests: true });
  expect(kept).toContain("review_requested:");
  const changed = await mcp.call("propose_migrate", {
    path,
    by: "human:sato",
    reviewed: true,
    keepRequests: true,
    meaningChanged: true,
  });
  expect(changed.isError).toBe(true);
  expect(changed.text).toContain("leave out meaningChanged");
  expect(withoutTimes(kept ?? "")).toBe(
    withoutTimes(await readFile(join(b, path), "utf8")),
  );
  await mcp.close();
});

test("propose_stamp proposes what stamp writes", async () => {
  const [a, b] = [await copy(), await copy()];
  for (const dir of [a, b]) {
    const p = join(dir, "tasks/setup.md");
    await writeFile(p, `${await readFile(p, "utf8")}\nEdited by hand.\n`);
  }
  const edited = await readFile(join(a, "tasks/setup.md"), "utf8");
  expect(
    await cli(b, ["stamp", "tasks/setup.md", "--by", "human:sato", "--write"]),
  ).toBe(0);
  const mcp = await connect(a);
  const r = await mcp.call("propose_stamp", {
    paths: ["tasks/setup.md"],
    by: "human:sato",
  });
  expect(r.isError).not.toBe(true);
  expect(r.value.changes).toEqual([
    expect.objectContaining({
      path: "tasks/setup.md",
      record: "generated",
      written: false,
    }),
  ]);
  const [file] = r.value.files;
  expect(withoutTimes(file?.content ?? "")).toBe(
    withoutTimes(await readFile(join(b, "tasks/setup.md"), "utf8")),
  );
  expect(await readFile(join(a, "tasks/setup.md"), "utf8")).toBe(edited);
  // verified and ack were removed (ADR-089): refused, so that a client of
  // v2.x gets no generated for a review.
  for (const removed of [{ verified: true }, { ack: ["decisions/sns.md"] }]) {
    const refused = await mcp.call("propose_stamp", {
      paths: ["tasks/setup.md"],
      by: "human:sato",
      ...removed,
    });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain("removed in v3.0.0 (ADR-089)");
  }
  const off = await mcp.call("propose_stamp", {
    paths: ["tasks/setup.md"],
    by: "human:sato",
    verified: false,
    ack: [],
  });
  expect(off.isError).not.toBe(true);
  await mcp.close();
});

test("propose_supersede proposes what supersede writes", async () => {
  const [a, b] = [await copy(), await copy()];
  // supersede needs the hash in the new document's record (v3.0.0).
  for (const d of [a, b]) {
    await hashRecords(d, (p) => p === "decisions/sns.md");
  }
  expect(
    await cli(b, [
      "supersede",
      "decisions/mail.md",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--write",
    ]),
  ).toBe(0);
  const mcp = await connect(a);
  const before = await readFile(join(a, "decisions/sns.md"), "utf8");
  const r = await mcp.call("propose_supersede", {
    old: "decisions/mail.md",
    new: "decisions/sns.md",
    by: "human:sato",
  });
  await sameAsCli(r, b);
  expect(await readFile(join(a, "decisions/sns.md"), "utf8")).toBe(before);
  expect(r.value.old).toBe("decisions/mail.md");
  expect(r.value.new).toBe("decisions/sns.md");
  expect((r.value.review as string[]).length).toBeGreaterThan(0);
  // The same summary of each change as supersede --format json, such as
  // what the new document does not take over and why.
  const cliJson = await cliOut(a, [
    "supersede",
    "decisions/mail.md",
    "decisions/sns.md",
    "--by",
    "human:sato",
    "--format",
    "json",
  ]);
  const summary = (changes: Record<string, unknown>[]) =>
    changes.map(({ diff: _, written: __, stamped, requested, ...rest }) => ({
      ...rest,
      // The time written: the two runs may differ by a second.
      stamped: stamped !== null,
      requested: requested !== null,
    }));
  expect(summary(r.value.changes as Record<string, unknown>[])).toEqual(
    summary(cliJson.changes),
  );
  await mcp.close();
});

test("propose_review proposes what review writes, with a body fixed in the review", async () => {
  const [a, b] = [await hashed(), await hashed()];
  for (const dir of [a, b]) {
    expect(
      await cli(dir, [
        "link",
        "tasks/setup.md",
        "--add",
        "depends_on=/decisions/sns.md",
        "--by",
        "human:sato",
        "--write",
      ]),
    ).toBe(0);
  }
  const linked = await readFile(join(a, "tasks/setup.md"), "utf8");
  // The CLI: the wording fixed by hand, then review.
  const p = join(b, "tasks/setup.md");
  const fixedBody = "\n# Set up the mail server for notices\n";
  await writeFile(
    p,
    (await readFile(p, "utf8")).replace(
      "\n# Set up the mail server\n",
      fixedBody,
    ),
  );
  expect(
    await cli(b, ["review", "tasks/setup.md", "--by", "human:sato", "--write"]),
  ).toBe(0);
  const mcp = await connect(a);
  const r = await mcp.call("propose_review", {
    path: "tasks/setup.md",
    body: fixedBody,
    by: "human:sato",
  });
  expect(r.isError).not.toBe(true);
  expect(r.value.record).toBe("verified");
  expect(r.value.settled).toEqual(["/decisions/sns.md"]);
  const [file] = r.value.files;
  expect(withoutTimes(file?.content ?? "")).toBe(
    withoutTimes(await readFile(p, "utf8")),
  );
  expect(await readFile(join(a, "tasks/setup.md"), "utf8")).toBe(linked);
  // meaningChanged with nothing changed names the parameter: a document
  // with no request and no dependency changed (ADR-098).
  const nothing = await mcp.call("propose_review", {
    path: "decisions/sns.md",
    meaningChanged: true,
    by: "human:sato",
  });
  expect(nothing.isError).toBe(true);
  expect(nothing.text).toContain("leave out meaningChanged: true");
  const empty = await mcp.call("propose_review", {
    path: "tasks/setup.md",
    body: "  ",
    by: "human:sato",
  });
  expect(empty.isError).toBe(true);
  expect(empty.text).toContain("an empty body");
  await mcp.close();
});

test("the record tools refuse what the CLI refuses", async () => {
  const dir = await copy();
  const mcp = await connect(dir);
  const missing = await mcp.call("propose_link", {
    path: "nope.md",
    add: [{ key: "depends_on", to: "/decisions/sns.md" }],
    by: "human:sato",
  });
  expect(missing.isError).toBe(true);
  expect(missing.text).toBe("'nope.md' is not a document");
  const nothing = await mcp.call("propose_link", {
    path: "tasks/setup.md",
    by: "human:sato",
  });
  expect(nothing.isError).toBe(true);
  // The plans name the CLI's options: the tools name their parameters.
  expect(nothing.text).toBe("nothing to change: give add, remove or dedupe");
  // CLI hints become the tools that do the same.
  const supersedes = await mcp.call("propose_link", {
    path: "tasks/setup.md",
    add: [{ key: "supersedes", to: "/decisions/sns.md" }],
    by: "human:sato",
  });
  expect(supersedes.text).toEndWith(": use propose_supersede");
  // A record without a hash does not follow the rules (ADR-082): the
  // tools refuse it, as the CLI does, and name propose_migrate (ADR-089).
  const raw = await connect(await copy(true));
  const unhashed = await raw.call("propose_link", {
    path: "tasks/setup.md",
    add: [{ key: " depends_on ", to: " /decisions/sns.md " }],
    by: "human:sato",
  });
  await raw.close();
  expect(unhashed.isError).toBe(true);
  expect(unhashed.text).toStartWith(
    "tasks/setup.md: it has no content_sha256 (the hash of the content Adaptrace last wrote or recorded): if you checked that its content is as its record records, add the hash: call propose_migrate with by; otherwise review it, then call propose_migrate with reviewed: true and by (meaningChanged: true when the meaning changed)",
  );
  const same = await mcp.call("propose_supersede", {
    old: "decisions/mail.md",
    new: "decisions/mail.md",
    by: "human:sato",
  });
  expect(same.isError).toBe(true);
  expect(same.text).toBe("the old and the new document are the same");
  // by is needed for propose_supersede too, as --by is for supersede.
  const supersedeNoBy = await mcp.call("propose_supersede", {
    old: "decisions/mail.md",
    new: "decisions/sns.md",
  });
  expect(supersedeNoBy.isError).toBe(true);
  // by is needed, as --by is for the CLI.
  const noBy = await mcp.call("propose_review", { path: "tasks/setup.md" });
  expect(noBy.isError).toBe(true);
  await mcp.close();
});

test("propose_review with keepRequests settles no request, as review --keep-requests", async () => {
  const [a, b] = [await hashed(), await hashed()];
  for (const dir of [a, b]) {
    expect(
      await cli(dir, [
        "link",
        "tasks/setup.md",
        "--add",
        "depends_on=/decisions/sns.md",
        "--by",
        "human:sato",
        "--write",
      ]),
    ).toBe(0);
    const p = join(dir, "tasks/setup.md");
    await writeFile(p, `${await readFile(p, "utf8")}\nReworded.\n`);
  }
  expect(
    await cli(b, [
      "review",
      "tasks/setup.md",
      "--keep-requests",
      "--by",
      "human:sato",
      "--write",
    ]),
  ).toBe(0);
  const mcp = await connect(a);
  const r = await mcp.call("propose_review", {
    path: "tasks/setup.md",
    keepRequests: true,
    by: "human:sato",
  });
  expect(r.isError).not.toBe(true);
  expect(r.value.settled).toEqual([]);
  const [file] = r.value.files;
  expect(withoutTimes(file?.content ?? "")).toBe(
    withoutTimes(await readFile(join(b, "tasks/setup.md"), "utf8")),
  );
  const refused = await mcp.call("propose_review", {
    path: "tasks/setup.md",
    keepRequests: true,
    meaningChanged: true,
    by: "human:sato",
  });
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain("leave out meaningChanged: true");
  await mcp.close();
});
