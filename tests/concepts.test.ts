// The concept and command table in docs/spec/schema.md ("Concepts and
// commands", ADR-063): one test per table, one expectation per row, on
// tests/fixtures/concepts. Change a row and its expectation together.
import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { run } from "../src/cli";
import { type Concept, loadBundle, withFiles } from "../src/core/bundle";
import { buildGraph } from "../src/core/graph";
import { createServer } from "../src/mcp";
import { hashRecords, stampFixture } from "./hashed";

const F = "tests/fixtures/concepts";

afterEach(() => {
  mock.restore();
});

// Runs the CLI and returns its exit code and output.
async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const out = log.mock.calls.map((c) => String(c[0])).join("\n");
  const err = error.mock.calls.map((c) => String(c[0])).join("\n");
  log.mockRestore();
  error.mockRestore();
  return { code, out, err };
}

// The fixture as migrated (ADR-088): content_sha256 and dependency_versions
// from the dates, in a copy made once. stale compares those.
let migratedCopy: Promise<string> | undefined;
function migratedF(): Promise<string> {
  migratedCopy ??= (async () => {
    const dir = await mkdtemp(join(tmpdir(), "adaptrace-concepts-"));
    await cp(F, dir, { recursive: true });
    await hashRecords(dir);
    return dir;
  })();
  return migratedCopy;
}

afterAll(async () => {
  if (migratedCopy !== undefined) {
    await rm(await migratedCopy, { recursive: true, force: true });
  }
});

async function json(args: string[]) {
  if (args[0] === "stale" && args[1] === F) {
    args = ["stale", await migratedF(), ...args.slice(2)];
  }
  // These read ./backlog by default: a path with none keeps the
  // expectations from depending on where the tests run.
  if (
    ["board", "estimate", "stale", "coverage"].includes(args[0] ?? "") &&
    !args.includes("--backlog")
  ) {
    args = [...args, "--backlog", "tests/fixtures/concepts-backlog/none"];
  }
  // biome-ignore lint/suspicious/noExplicitAny: the JSON output of a command
  return JSON.parse((await cli([...args, "--format", "json"])).out) as any;
}

type Issue = { code: string; file: string; message: string };

async function issues(strict: boolean, dir = F): Promise<Issue[]> {
  const { out } = await cli(["validate", dir, ...(strict ? ["--strict"] : [])]);
  return out
    .split("\n")
    .map((l) => l.match(/^warning (\S+):\d+\s+(.*)\s+\[([a-z-]+)\]$/))
    .filter((m) => m !== null)
    .map((m) => ({ file: m[1] ?? "", message: m[2] ?? "", code: m[3] ?? "" }));
}

// Documents that validate --strict says lack a recommended key.
const recommended = async () =>
  (await issues(true))
    .filter((i) => i.code === "missing-recommended")
    .map((i) => i.file);

const paths = (items: { path: string }[]) => items.map((i) => i.path);

test("no value: an explicit null", async () => {
  // validate --strict: a written null counts; sources: null and a key
  // with no value do not.
  const strict = (await issues(true)).filter(
    (i) => i.code === "missing-recommended",
  );
  const missing = (file: string) =>
    strict.filter((i) => i.file === file).map((i) => i.message);
  expect(missing("tasks/t-waiting.md").join()).not.toMatch(
    /'owner'|'derived_from'/,
  );
  expect(missing("tasks/t-blank-owner.md").join()).toContain("no 'owner'");
  expect(missing("decisions/d-sources-null.md").join()).toContain(
    "'derived_from'",
  );
  // validate: status: null is not a lifecycle value.
  const plain = await issues(false);
  expect(
    plain.filter((i) => i.code === "invalid-status").map((i) => i.file),
  ).toEqual(["tasks/t-status-null.md"]);
  // stale: stale_after: null sets no deadline, and derived_from: null
  // makes no dependency.
  const stale = await json(["stale", F]);
  expect(paths(stale.stale)).not.toContain("tasks/t-waiting.md");
  // Only null dependency keys: nothing to be older than.
  for (const p of ["requirements/req-d.md", "decisions/d-none.md"]) {
    expect(paths(stale.stale)).not.toContain(p);
  }
  const graph = buildGraph(await loadBundle(F));
  const from = (p: string) =>
    graph.edges.filter((e) => e.from === p).map((e) => e.kind);
  expect(from("tasks/t-waiting.md")).toEqual(["depends_on", "depends_on"]);
  expect(from("change-requests/cr-new.md")).toEqual([]);
  // progress: received_at: null is an unknown date, not a bad one.
  const progress = await json([
    "progress",
    "change-requests/cr-new.md",
    "--bundle",
    F,
  ]);
  expect(progress.baseline).toBeNull();
  expect(progress.badReceivedAt).toBeNull();
  // conflicts: changes: null is in noChanges, not unlinked.
  const conflicts = await json(["conflicts", F]);
  expect(conflicts.noChanges).toEqual(["change-requests/cr-new.md"]);
  expect(conflicts.unlinked).toEqual([]);
  // estimate --request: no starting document.
  const estimate = await cli([
    "estimate",
    "--request",
    "change-requests/cr-new.md",
    "--bundle",
    F,
  ]);
  expect(estimate.code).toBe(1);
  expect(estimate.err).toContain("names no documents in changes");
  // health: changes: null keeps the request out of the orphans.
  const health = await json(["health", F]);
  const orphans = health
    .filter((f: { code: string }) => f.code === "orphan")
    .map((f: { file: string }) => f.file);
  expect(orphans).not.toContain("change-requests/cr-new.md");
  expect(orphans).not.toContain("decisions/d-none.md");
  expect(orphans).not.toContain("requirements/req-d.md");
  expect(orphans).toContain("decisions/d-sources-null.md");
  // new --set: key=null writes YAML null; sources=null is refused.
  const base = [
    "new",
    "tasks/x.md",
    "--bundle",
    F,
    "--type",
    "Task",
    "--title",
    "X",
  ];
  const owner = await cli([...base, "--set", "owner=null"]);
  expect(owner.code).toBe(0);
  expect(owner.out).toContain("\nowner: null\n");
  expect((await cli([...base, "--set", "sources=null"])).code).toBe(2);
  // list: status: null is shown as stable.
  const list = await json(["list", F, "--status", "stable"]);
  expect(paths(list.documents)).toContain("tasks/t-status-null.md");
});

test("stopped: status: deprecated", async () => {
  const stopped = "tasks/t-stopped.md";
  expect(await recommended()).not.toContain(stopped);
  const stale = await json(["stale", F]);
  expect(paths(stale.stale)).not.toContain(stopped);
  // t-stopped-new is newer than t-via-stopped, which depends on it.
  // A dependency on a stopped document is compared as any other.
  expect(paths(stale.stale)).toContain("tasks/t-via-stopped.md");
  expect(
    stale.stale.flatMap((s: { reasons: { dependency?: string }[] }) =>
      s.reasons.map((r) => r.dependency),
    ),
  ).toContain("tasks/t-stopped-new.md");
  const impact = await json(["impact", "decisions/d-new.md", "--bundle", F]);
  expect(paths(impact.affected)).not.toContain(stopped);
  expect(paths(impact.affected)).not.toContain("tasks/t-stopped-new.md");
  // Walked through: t-via-stopped is reached only through t-stopped-new.
  expect(paths(impact.affected)).toContain("tasks/t-via-stopped.md");
  const progress = await json([
    "progress",
    "change-requests/cr-b.md",
    "--bundle",
    F,
  ]);
  expect(progress.deprecated).toEqual([stopped]);
  expect(paths(progress.items)).not.toContain(stopped);
  const coverage = await json(["coverage", F]);
  expect(
    coverage.requirements.flatMap((r: { satisfiers: { path: string }[] }) =>
      paths(r.satisfiers),
    ),
  ).not.toContain(stopped);
  const board = await json(["board", F]);
  const tasks = board.columns.flatMap(
    (c: { tasks: { path: string; waitingFor: string[] }[] }) => c.tasks,
  );
  expect(paths(tasks)).not.toContain(stopped);
  expect(
    tasks.flatMap((t: { waitingFor: string[] }) => t.waitingFor),
  ).not.toContain(stopped);
  expect(paths((await json(["list", F])).documents)).not.toContain(stopped);
  expect(
    paths((await json(["list", F, "--status", "deprecated"])).documents),
  ).toContain(stopped);
  const estimate = await json([
    "estimate",
    "decisions/d-new.md",
    "--bundle",
    F,
  ]);
  expect(paths(estimate.items)).not.toContain(stopped);
  const health = await json(["health", F]);
  expect(
    health.filter(
      (f: { code: string; to: string }) =>
        f.code === "deprecated-target" && f.to === stopped,
    ),
  ).toHaveLength(1);
  const conflicts = await json(["conflicts", F]);
  expect(paths(conflicts.requests)).not.toContain("change-requests/cr-old.md");
});

test("finished: state", async () => {
  const closed = "tasks/t-closed.md";
  // stale: listed apart; a draft is not finished, whatever its state.
  const stale = await json(["stale", F]);
  const done = (p: string) =>
    stale.stale.find((s: { path: string }) => s.path === p)?.done;
  expect(done(closed)).toBe(true);
  expect(done("tasks/t-draft.md")).toBe(false);
  // coverage: a finished Task or Milestone covers the requirement.
  const coverage = await json(["coverage", F]);
  const status = (p: string) =>
    coverage.requirements.find((r: { path: string }) => r.path === p).coverage;
  expect(status("requirements/req-a.md")).toBe("covered");
  expect(status("requirements/req-c.md")).toBe("covered");
  // A Backlog.md config.yml: its last status is finished too, and the
  // statuses before it are taken out, both even with --done (ADR-074).
  const backlog = ["--backlog", "tests/fixtures/concepts-backlog"];
  const middle = ["--backlog", "tests/fixtures/concepts-backlog-middle"];
  expect(
    (await json(["stale", F, ...middle])).stale.find(
      (s: { path: string }) => s.path === closed,
    ).done,
  ).toBe(false);
  // Only for Tasks: a Milestone in done stays finished.
  const covered = await json(["coverage", F, ...middle]);
  const statusOf = (p: string) =>
    covered.requirements.find((r: { path: string }) => r.path === p).coverage;
  expect(statusOf("requirements/req-a.md")).toBe("open");
  expect(statusOf("requirements/req-c.md")).toBe("covered");
  expect(covered.done).toEqual(["done", "closed", "implemented"]);
  expect(covered.doneTasks).toEqual(["implemented", "verified"]);
  expect(
    (await json(["stale", F, ...middle, "--done", "done,closed"])).stale.find(
      (s: { path: string }) => s.path === closed,
    ).done,
  ).toBe(false);
  // A config.yml that cannot be read: stale and coverage go on without it.
  const broken = await mkdtemp(join(tmpdir(), "adaptrace-backlog-"));
  try {
    await writeFile(join(broken, "config.yml"), "statuses: [To Do\n");
    const run = await cli([
      "stale",
      await migratedF(),
      "--backlog",
      broken,
      "--format",
      "json",
    ]);
    expect(run.code).toBe(
      (
        await cli([
          "stale",
          F,
          "--backlog",
          "tests/fixtures/concepts-backlog/none",
        ])
      ).code,
    );
    expect(run.err).toContain("could not be read");
    // A config.yml that is a directory cannot be read either.
    const dir = await mkdtemp(join(tmpdir(), "adaptrace-backlog-"));
    try {
      await mkdir(join(dir, "config.yml"));
      expect((await cli(["coverage", F, "--backlog", dir])).err).toContain(
        "could not be read",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    // estimate and board go on without it too, as with a Backlog.md
    // directory that has no config.yml.
    const empty = await mkdtemp(join(tmpdir(), "adaptrace-backlog-"));
    const estimated = await cli([
      "estimate",
      "decisions/d-new.md",
      "--bundle",
      F,
      "--backlog",
      broken,
      "--format",
      "json",
    ]);
    expect(estimated.code).toBe(0);
    expect(estimated.err).toContain("could not be read");
    expect(JSON.parse(estimated.out)).toEqual(
      JSON.parse(
        (
          await cli([
            "estimate",
            "decisions/d-new.md",
            "--bundle",
            F,
            "--backlog",
            empty,
            "--format",
            "json",
          ])
        ).out,
      ),
    );
    const boarded = await cli(["board", F, "--backlog", broken]);
    expect(boarded.code).toBe(0);
    expect(boarded.err).toContain("could not be read");
    expect(boarded.out).toBe((await cli(["board", F, "--backlog", empty])).out);
    await rm(empty, { recursive: true, force: true });
    // A --backlog that is not a directory is warned about.
    expect(
      (await cli(["coverage", F, "--backlog", join(broken, "nope")])).err,
    ).toContain("is not a directory");
    expect(
      (await cli(["board", F, "--backlog", join(broken, "nope")])).err,
    ).toContain("is not a directory");
    expect(
      JSON.parse(run.out).stale.find((s: { path: string }) => s.path === closed)
        .done,
    ).toBe(true);
  } finally {
    await rm(broken, { recursive: true, force: true });
  }
  // board: nothing waits for a finished task; a draft is not finished.
  const waitingFor = async (task: string, extra: string[] = []) =>
    (await json(["board", F, ...extra])).columns
      .flatMap((c: { tasks: { path: string }[] }) => c.tasks)
      .find((t: { path: string }) => t.path === task).waitingFor;
  expect(await waitingFor("tasks/t-waiting.md")).toEqual([]);
  expect(await waitingFor("tasks/t-after.md")).toEqual([
    "tasks/t-draft.md",
    "tasks/t-released.md",
  ]);
  expect(await waitingFor("tasks/t-after.md", backlog)).toEqual([
    "tasks/t-draft.md",
  ]);
  expect(
    await waitingFor("tasks/t-after.md", [...backlog, "--done", "done"]),
  ).toEqual(["tasks/t-draft.md"]);
  expect(await waitingFor("tasks/t-waiting.md", ["--done", "done"])).toEqual([
    closed,
  ]);
  expect(await waitingFor("tasks/t-waiting.md", middle)).toEqual([closed]);
  expect(
    await waitingFor("tasks/t-waiting.md", [...middle, "--done", "closed"]),
  ).toEqual([closed]);
  // estimate: a finished task reopens, not a draft; a finished milestone
  // is not at risk.
  const estimate = async (extra: string[] = []) =>
    json(["estimate", "decisions/d-new.md", "--bundle", F, ...extra]);
  const reopened = (report: { items: { path: string; reopens: boolean }[] }) =>
    report.items.filter((i) => i.reopens).map((i) => i.path);
  const plain = await estimate();
  expect(reopened(plain)).toEqual([closed]);
  expect(paths(plain.milestones)).toEqual(["milestones/m-open.md"]);
  expect(reopened(await estimate(backlog))).toEqual([
    closed,
    "tasks/t-released.md",
  ]);
  expect(reopened(await estimate(["--done", "done"]))).toEqual([]);
  // A backlog directory without config.yml adds nothing: done left out
  // of --done stays out.
  const empty = await mkdtemp(join(tmpdir(), "adaptrace-backlog-"));
  try {
    const at = await estimate(["--backlog", empty, "--done", "closed"]);
    expect(paths(at.milestones)).toEqual([
      "milestones/m-done.md",
      "milestones/m-open.md",
    ]);
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
  // conflicts: its own settled list. cr-b is approved, which is not a
  // finished value, and is still left out.
  const conflicts = await json(["conflicts", F]);
  expect(paths(conflicts.requests)).not.toContain("change-requests/cr-b.md");
  expect(
    paths((await json(["conflicts", F, "--settled", "done"])).requests),
  ).toContain("change-requests/cr-b.md");
  // list: --work-state compares the value as written.
  const byState = async (state: string) =>
    paths((await json(["list", F, "--work-state", state])).documents);
  expect(await byState("closed")).toEqual([]);
  expect(await byState("Closed")).toEqual([]);
  expect(await byState(" Closed ")).toEqual([closed]);
});

test("unapproved: status: draft", async () => {
  const draft = "tasks/t-draft.md";
  expect(await recommended()).not.toContain(draft);
  expect(paths((await json(["stale", F])).stale)).toContain(draft);
  const impact = await json(["impact", "decisions/d-new.md", "--bundle", F]);
  expect(paths(impact.affected)).toContain(draft);
  const progress = await json([
    "progress",
    "change-requests/cr-b.md",
    "--bundle",
    F,
  ]);
  const item = progress.items.find((i: { path: string }) => i.path === draft);
  expect(item.review).toBe("to-review");
  expect(progress.drafts).toBe(1);
  const coverage = await json(["coverage", F]);
  const req = coverage.requirements.find(
    (r: { path: string }) => r.path === "requirements/req-b.md",
  );
  expect(req.coverage).toBe("open");
});

test("content changes and other changes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-concepts-"));
  const client = new Client({ name: "test", version: "0" });
  try {
    await cp(F, dir, { recursive: true });
    const path = "tasks/t-waiting.md";
    // A record with a hash for the content as it is, as migrate leaves it.
    await stampFixture(dir, [path], {
      by: "human:t",
      at: `${new Date().toISOString().slice(0, 19)}Z`,
    });
    const stamp = ["stamp", path, "--bundle", dir, "--by", "human:t"];
    // A change of state alone: stamp writes no new record.
    const file = join(dir, path);
    const text = await readFile(file, "utf8");
    await writeFile(
      file,
      text.replace("work_state: to_do", "work_state: in_progress"),
    );
    const again = await cli(stamp);
    expect(again.code).not.toBe(0);
    expect(again.err).toContain("its content has not changed");
    // validate: stale-generated counts content changes only.
    const staleGenerated = async () =>
      (await issues(false, dir)).some(
        (i) => i.file === path && i.code === "stale-generated",
      );
    expect(await staleGenerated()).toBe(false);
    await writeFile(file, `${await readFile(file, "utf8")}\nMore.\n`);
    expect(await staleGenerated()).toBe(true);
    // propose_update: generated moves with the content only; modified
    // always.
    // The task it changes follows the rules (ADR-082), as migrate leaves it.
    await hashRecords(dir, (p) => p === "tasks/t-closed.md");
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([
      createServer({ bundle: dir, backlog: join(dir, "backlog") }).connect(a),
      client.connect(b),
    ]);
    const update = async (args: Record<string, unknown>) => {
      const result = await client.callTool({
        name: "propose_update",
        arguments: { by: "human:ito", path: "tasks/t-closed.md", ...args },
      });
      const [first] = result.content as { text: string }[];
      return (JSON.parse(first?.text ?? "") as { content: string }).content;
    };
    const generated =
      /\ngenerated: \{ by: human:t, at: 2026-11-05T10:00:00\+09:00 \}\ncontent_sha256: \{ [^\n]+ \}\n/;
    const state = await update({ set: { work_state: "done" } });
    expect(state).toMatch(generated);
    expect(state).toMatch(/\nmodified: \{ by: human:ito,/);
    // board and estimate_context over MCP take done, as --done.
    const tool = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      const [first] = result.content as { text: string }[];
      // biome-ignore lint/suspicious/noExplicitAny: a tool's JSON result
      return JSON.parse(first?.text ?? "") as any;
    };
    const board = await tool("board", { done: ["done"] });
    expect(
      board.columns
        .flatMap((c: { tasks: { path: string }[] }) => c.tasks)
        .find((t: { path: string }) => t.path === "tasks/t-waiting.md")
        .waitingFor,
    ).toEqual(["tasks/t-closed.md"]);
    const context = await tool("estimate_context", {
      documents: ["decisions/d-new.md"],
      done: ["finished"],
    });
    expect(paths(context.milestones)).toEqual([
      "milestones/m-done.md",
      "milestones/m-open.md",
    ]);
    // A title is content: generated moves with it. It is an edit, no review
    // of the dependencies changed since, so no ack is asked (ADR-088).
    const title = await update({ set: { title: "Closed again" } });
    expect(title).not.toMatch(/\ngenerated: \{ by: human:t,/);
    expect(title).toMatch(/\ngenerated: \{ by: human:ito,/);
    expect(title).toMatch(/\nmodified: \{ by: human:ito,/);
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("withFiles reads a document as loadBundle does, when its frontmatter alone changed too", async () => {
  const dir = mkdtempSync(join(tmpdir(), "adaptrace-with-files-"));
  try {
    const text = (fm: string, body: string) =>
      `---\ntype: Task\ntitle: A\n${fm}---\n${body}`;
    const body =
      "\n# A\n\nSee [b](/b.md).\n\n- [c](c.md) and [d][d]\n\n[d]: d.md\n";
    const path = join(dir, "a.md");
    writeFileSync(path, text("work_state: to_do\n", body));
    const bundle = await loadBundle(dir);
    expect(bundle.concepts.get("a.md")?.links).toHaveLength(3);
    for (const next of [
      text("work_state: to_do\ndue: 2027-01-01\nowner: x\n", body),
      text("", body),
      text("", `${body}\n[e](e.md)\n`),
    ]) {
      const changed = withFiles(bundle, [{ path: "a.md", text: next }]);
      writeFileSync(path, next);
      const loaded = (await loadBundle(dir)).concepts.get("a.md");
      expect(changed.concepts.get("a.md")).toEqual(loaded as Concept);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
