import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/mcp";

// A copy outside this repository: validate reads git for the dates
// (ADR-029), and this repository's checkout must not change the result.
const BUNDLE = await mkdtemp(join(tmpdir(), "adaptrace-mcp-"));
await cp("tests/fixtures/valid", BUNDLE, { recursive: true });
afterAll(() => rm(BUNDLE, { recursive: true, force: true }));
const client = new Client({ name: "test", version: "0" });

beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ bundle: BUNDLE, backlog: "no/such/backlog" }).connect(a);
  await client.connect(b);
});

afterAll(async () => {
  await client.close();
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  const text = first?.text ?? "";
  return {
    isError: result.isError === true,
    text,
    value: result.isError ? null : JSON.parse(text),
  };
}

test("lists the read and propose tools, all marked read-only", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name).sort()).toEqual([
    "assess_context",
    "board",
    "conflicts",
    "conflicts_context",
    "coverage",
    "estimate_context",
    "extract_context",
    "graph",
    "health",
    "impact",
    "list_documents",
    "meeting_context",
    "progress",
    "propose_decide",
    "propose_document",
    "propose_finalize",
    "propose_link",
    "propose_migrate",
    "propose_review",
    "propose_revoke",
    "propose_stamp",
    "propose_update",
    "read_document",
    "stale",
    "sync_plan",
    "unrecorded_files",
    "validate",
  ]);
  expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
});

test("read tools return the same data as the CLI", async () => {
  expect((await call("validate")).value).toEqual([]);
  const strict = (await call("validate", { strict: true })).value;
  expect(strict.map((i: { code: string }) => i.code)).toEqual([
    "missing-recommended",
    "missing-recommended",
  ]);
  const docs = (await call("list_documents", { type: "Task" })).value;
  expect(docs.map((d: { path: string }) => d.path)).toEqual([
    "tasks/task-042-mfa-login.md",
  ]);
  const doc = (
    await call("read_document", { path: "requirements/security-mfa" })
  ).value;
  expect(doc.incoming).toContainEqual({
    from: "tasks/task-042-mfa-login.md",
    kind: "satisfies",
  });
  const impact = (
    await call("impact", { document: "requirements/security-mfa.md" })
  ).value;
  expect(impact.affected.map((a: { path: string }) => a.path)).toContain(
    "tasks/task-042-mfa-login.md",
  );
  expect((await call("graph")).value.edges.length).toBeGreaterThan(0);
  expect((await call("stale")).value).toHaveProperty("stale");
  expect((await call("health")).value).toEqual([]);
  const covered = (await call("coverage")).value;
  expect(covered.requirements.map((r: { path: string }) => r.path)).toContain(
    "requirements/security-mfa.md",
  );
  expect((await call("coverage", { milestone: "nope.md" })).isError).toBe(true);
  expect((await call("board")).value.columns[0].work_state).toBe("in_progress");
  expect((await call("read_document", { path: "nope.md" })).isError).toBe(true);
});

test("propose_document drafts a file, reports its issues and writes nothing", async () => {
  const result = (
    await call("propose_document", {
      path: "tasks/new-task",
      type: "Task",
      title: "New task",
      frontmatter: { work_state: "to_do", depends_on: ["/tasks/missing.md"] },
      by: "claude-code/test",
    })
  ).value;
  expect(result.path).toBe("tasks/new-task.md");
  expect(result.written).toBe(false);
  expect(result.content).toContain("by: claude-code/test");
  expect(result.diff).toStartWith("--- /dev/null\n+++ b/tasks/new-task.md");
  expect(result.issues.map((i: { code: string }) => i.code)).toEqual([
    "dependency-target",
  ]);
  expect(result.newIssues).toEqual(result.issues);
  // state is given; owner is not.
  expect(result.missingRecommended).toEqual([
    {
      severity: "warning",
      code: "missing-recommended",
      file: "tasks/new-task.md",
      message: "no 'owner': recommended for a new Task",
    },
  ]);
  expect(await Bun.file(`${BUNDLE}/tasks/new-task.md`).exists()).toBe(false);

  expect(
    (
      await call("propose_document", {
        path: "tasks/task-042-mfa-login.md",
        type: "Task",
        title: "x",
      })
    ).isError,
  ).toBe(true);
  expect(
    (
      await call("propose_document", {
        path: "../outside.md",
        type: "Task",
        title: "x",
      })
    ).isError,
  ).toBe(true);
  expect(
    (
      await call("propose_document", {
        path: "index.md",
        type: "Task",
        title: "x",
      })
    ).isError,
  ).toBe(true);
});

test("propose_update changes only the given keys, as set does", async () => {
  const path = `${BUNDLE}/requirements/security-mfa.md`;
  const before = await readFile(path, "utf8");
  const result = (
    await call("propose_update", {
      path: "requirements/security-mfa.md",
      set: { decision_state: "accepted" },
      by: "human:ito",
    })
  ).value;
  expect(result.diff).toContain("+decision_state: accepted");
  expect(result.diff).toContain("+modified: { by: human:ito,");
  expect(result.diff).not.toContain("-title:");
  expect(result.diff).not.toContain("-generated:");
  expect(await readFile(path, "utf8")).toBe(before);
  // A dependency is changed with propose_link (ADR-076).
  const dependency = await call("propose_update", {
    path: "requirements/security-mfa.md",
    set: { depends_on: ["/tasks/task-042-mfa-login.md"] },
    by: "human:ito",
  });
  expect(dependency.isError).toBe(true);
  expect(dependency.text).toContain("use propose_link");
  // A new body is a change of the content: generated, with the hash.
  const body = (
    await call("propose_update", {
      path: "requirements/security-mfa.md",
      body: "New body.",
      by: "human:ito",
    })
  ).value;
  expect(body.content).toEndWith("---\n\nNew body.\n");
  expect(body.content).toMatch(
    /\ngenerated: \{ by: human:ito, at: [^,]+ \}\n(?:[^\n]*\n)*content_sha256: \{/,
  );
  for (const args of [
    { unset: ["type"], by: "human:ito" },
    { set: { decision_state: "accepted" } },
    { by: "human:ito" },
  ]) {
    expect(
      (
        await call("propose_update", {
          path: "requirements/security-mfa.md",
          ...args,
        })
      ).isError,
    ).toBe(true);
  }
});

test("sync_plan says a missing Backlog.md directory is not synced, not a plan to export", async () => {
  const result = await call("sync_plan");
  expect(result.isError).toBe(true);
  expect(result.text).toContain("not synced with Backlog.md");
});

test("sync_plan shows the errors a sync would bring, as the CLI preview does", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-mcp-sync-"));
  const { mkdir } = await import("node:fs/promises");
  const put = async (path: string, text: string) => {
    await mkdir(join(dir, path, ".."), { recursive: true });
    await writeFile(join(dir, path), text);
  };
  const other = new Client({ name: "test", version: "0" });
  try {
    await put("b/index.md", "# B\n");
    await put("b/adaptrace.yml", "format: 3\n");
    await put(
      "backlog/config.yml",
      'statuses: ["To Do", "Done"]\ntask_prefix: "back"\n',
    );
    await put(
      "backlog/tasks/back-1 - A.md",
      "---\nid: BACK-1\ntitle: A\nstatus: To Do\ndependencies: [BACK-2]\n---\n\nA.\n",
    );
    await put(
      "backlog/tasks/back-2 - B.md",
      "---\nid: BACK-2\ntitle: B\nstatus: To Do\ndependencies: [BACK-1]\n---\n\nB.\n",
    );
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer({
      bundle: join(dir, "b"),
      backlog: join(dir, "backlog"),
    }).connect(a);
    await other.connect(b);
    const result = await other.callTool({ name: "sync_plan", arguments: {} });
    const [first] = result.content as { type: string; text: string }[];
    const plan = JSON.parse(first?.text ?? "{}");
    expect(
      plan.errors.some((e: { message: string }) =>
        e.message.includes("the sync would bring this error"),
      ),
    ).toBe(true);
  } finally {
    await other.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_document keeps type and title from the arguments and paths literal", async () => {
  const result = (
    await call("propose_document", {
      path: "notes/q#1",
      type: "Task",
      title: "Q",
      frontmatter: { type: null, title: "other", timestamp: "2020-01-01" },
    })
  ).value;
  expect(result.path).toBe("notes/q#1.md");
  expect(result.content).toContain("type: Task");
  expect(result.content).toContain("title: Q");
  expect(result.content).not.toContain("timestamp");
});

test("propose_update rejects a type that is not a non-empty string", async () => {
  for (const type of [["Task"], 1, ""]) {
    expect(
      (
        await call("propose_update", {
          path: "requirements/security-mfa.md",
          set: { type },
          by: "human:ito",
        })
      ).isError,
    ).toBe(true);
  }
});

test("assess_context returns the dependents with their text and instructions", async () => {
  const { value } = await call("assess_context", {
    document: "requirements/security-mfa",
    all: true,
  });
  expect(value.target).toBe("requirements/security-mfa.md");
  expect(value.items.map((i: { path: string }) => i.path)).toContain(
    "tasks/task-042-mfa-login.md",
  );
  expect(value.items[0].content).toContain("type: ");
  expect(value.instructions).toContain("propose_review");
  expect(value.instructions).toContain("meaningChanged");
  expect((await call("assess_context", { document: "nope" })).isError).toBe(
    true,
  );
});

test("extract_context returns the notes, the documents and instructions", async () => {
  const { value } = await call("extract_context", {
    meeting: "requirements/security-mfa",
  });
  expect(value.meeting).toBe("requirements/security-mfa.md");
  expect(value.documents.map((d: { path: string }) => d.path)).toContain(
    "/tasks/task-042-mfa-login.md",
  );
  expect(value.instructions).toContain("propose_document");
  expect((await call("extract_context", { meeting: "nope" })).isError).toBe(
    true,
  );
});

test("estimate_context returns the report, the texts and instructions", async () => {
  const { value } = await call("estimate_context", {
    documents: ["requirements/security-mfa"],
  });
  expect(value.targets).toEqual(["requirements/security-mfa.md"]);
  expect(Object.keys(value.contents)).toContain("tasks/task-042-mfa-login.md");
  expect(value.requestContent).toBeNull();
  expect(value.instructions).toContain("not a quote");
  expect(
    (await call("estimate_context", { documents: ["nope"] })).isError,
  ).toBe(true);
});

test("progress returns the review status of each reached document", async () => {
  const { value } = await call("progress", {
    request: "requirements/security-mfa.md",
  });
  expect(value.request).toBe("requirements/security-mfa.md");
  expect(typeof value.done).toBe("boolean");
  for (const i of value.items) {
    expect(["reviewed", "to-review", "waiting"]).toContain(i.review);
  }
  expect((await call("progress", { request: "no/such.md" })).isError).toBe(
    true,
  );
});

test("a missing bundle starts the server, and each tool says how to make one", async () => {
  const other = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ bundle: join(BUNDLE, "none"), backlog: "x" }).connect(a);
  await other.connect(b);
  const result = await other.callTool({ name: "validate", arguments: {} });
  expect(result.isError).toBe(true);
  const [first] = result.content as { text: string }[];
  expect(first?.text).toContain(`'${join(BUNDLE, "none")}' not found`);
  expect(first?.text).toContain("create it with adaptrace init");
  await other.close();
  // A file is not a bundle, and init would not help.
  const file = new Client({ name: "test", version: "0" });
  const [c, d] = InMemoryTransport.createLinkedPair();
  await createServer({
    bundle: join(BUNDLE, "index.md"),
    backlog: "x",
  }).connect(c);
  await file.connect(d);
  const again = await file.callTool({ name: "validate", arguments: {} });
  const [text] = again.content as { text: string }[];
  expect(text?.text).toContain("is not a directory");
  const under = new Client({ name: "test", version: "0" });
  const [e, f] = InMemoryTransport.createLinkedPair();
  await createServer({
    bundle: join(BUNDLE, "index.md", ".adaptrace"),
    backlog: "x",
  }).connect(e);
  await under.connect(f);
  const third = await under.callTool({ name: "validate", arguments: {} });
  const [message] = third.content as { text: string }[];
  expect(message?.text).toContain("is not a directory");
  await under.close();
  await file.close();
});

test("board and estimate_context go on when config.yml cannot be read", async () => {
  const broken = await mkdtemp(join(tmpdir(), "adaptrace-backlog-"));
  const other = new Client({ name: "test", version: "0" });
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    await writeFile(join(broken, "config.yml"), "statuses: [To Do\n");
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer({ bundle: BUNDLE, backlog: broken }).connect(a);
    await other.connect(b);
    for (const [name, args] of [
      ["board", {}],
      ["estimate_context", { documents: ["requirements/security-mfa.md"] }],
    ] as const) {
      const result = await other.callTool({ name, arguments: args });
      const [first] = result.content as { text: string }[];
      expect(result.isError).not.toBe(true);
      expect((await call(name, args)).text).toBe(first?.text ?? "");
    }
    expect(error.mock.calls.flat().join("\n")).toContain("could not be read");
  } finally {
    error.mockRestore();
    await other.close();
    await rm(broken, { recursive: true, force: true });
  }
});

test("a tool with parameters refuses an argument it does not know", async () => {
  // A misspelt meaningChanged would otherwise record verified.
  const misspelt = await call("propose_review", {
    path: "requirements/login.md",
    by: "human:a",
    meaning_changed: true,
  });
  expect(misspelt.isError).toBe(true);
  expect(misspelt.text).toContain('Unrecognized key: "meaning_changed"');
  // A tool with no parameters takes any, as before: some clients send a
  // placeholder argument.
  expect((await call("health", { random_string: "x" })).isError).toBe(false);
  // Known arguments still work. The listed schemas are as before, with no
  // additionalProperties, which some function-calling APIs refuse.
  expect((await call("validate", { strict: true })).isError).toBe(false);
  const { tools } = await client.listTools();
  for (const tool of tools) {
    expect({ [tool.name]: "additionalProperties" in tool.inputSchema }).toEqual(
      { [tool.name]: false },
    );
  }
});

test("unrecorded_files takes no input and gives what the CLI gives (contracts/mcp.md)", async () => {
  const { tools } = await client.listTools();
  const tool = tools.find((t) => t.name === "unrecorded_files");
  expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual([]);
  const result = await call("unrecorded_files");
  expect(result.isError).toBe(false);
  const out = spyOn(console, "log").mockImplementation(() => {});
  const { run } = await import("../src/cli");
  const code = await run(["unrecorded", BUNDLE, "--format", "json"]);
  const text = out.mock.calls.map((c) => String(c[0])).join("\n");
  out.mockRestore();
  expect(code).toBe(0);
  expect(result.value).toEqual(JSON.parse(text));
  // The root is the CLI's default: with no .git in the bundle or its
  // parent (the temporary directory), the bundle itself, not its parent.
  expect(result.value.root).toBe(BUNDLE);
});
