import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applySync,
  leaveOutDependents,
  planSync,
  type SyncPlan,
} from "../src/backlog";
import { finishedStates, loadBacklog, slug } from "../src/backlog-files";
import { serialize } from "../src/backlog-yaml";
import { board } from "../src/board";
import { loadBundle } from "../src/bundle";
import { parseDocument } from "../src/frontmatter";
import { buildGraph } from "../src/graph";
import { documentHash } from "../src/hash";
import { lastUpdated } from "../src/history";
import { stale } from "../src/impact";
import { entryOf, ownOf, versionOf } from "../src/seen";
import { hashRecords, stampFixture } from "./hashed";

let dir: string;
const NOW = new Date("2026-10-29T00:00:00Z");

async function put(path: string, text: string) {
  await mkdir(join(dir, path, ".."), { recursive: true });
  await writeFile(join(dir, path), text);
}

async function plan(
  options: Parameters<typeof planSync>[2] = { generatedBy: "adaptrace/test" },
) {
  const bundle = await loadBundle(join(dir, ".adaptrace"));
  const backlog = await loadBacklog(join(dir, "backlog"));
  return {
    bundle,
    backlog,
    plan: planSync(bundle, backlog, { now: NOW, ...options }),
  };
}

async function sync(options?: Parameters<typeof planSync>[2]) {
  const p = await plan(options);
  await applySync(p.plan, p.bundle.root, p.backlog.root);
  return p.plan;
}

function kinds(p: Awaited<ReturnType<typeof plan>>["plan"]) {
  return p.actions.map((a) => `${a.kind} ${a.adaptrace}`);
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "adaptrace-sync-"));
  await put(
    ".adaptrace/requirements/mfa.md",
    "---\ntype: Requirement\ntitle: MFA\n---\n",
  );
  await put(
    ".adaptrace/tasks/design.md",
    "---\ntype: Task\ntitle: 設計する\nstate: in_progress\ntags: [security]\nsatisfies: /requirements/mfa.md\n---\n\nDesign it.\n",
  );
  await put(
    ".adaptrace/tasks/build.md",
    "---\ntype: Task\ntitle: Build MFA\ndepends_on:\n  - /tasks/design.md\n  - /requirements/mfa.md\n---\n\nBuild it.\n",
  );
  await put(
    "backlog/config.yml",
    'default_status: "To Do"\nstatuses: ["To Do", "In Progress", "Done"]\ntask_prefix: "back"\n',
  );
  await put(
    "backlog/tasks/back-7 - Write-docs.md",
    "---\nid: BACK-7\ntitle: Write docs\nstatus: To Do\nassignee:\n  - '@tanaka'\nlabels: [docs]\ndependencies: []\npriority: high\n---\n\n## Description\n\nWrite the docs.\n",
  );
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("slug maps Backlog.md statuses to states", () => {
  expect(slug("In Progress")).toBe("in_progress");
  expect(slug(" To Do ")).toBe("to_do");
  expect(slug("レビュー待ち")).toBe("レビュー待ち");
});

test("the first sync plans to create both sides and writes nothing", async () => {
  const { plan: p } = await plan();
  expect(kinds(p)).toEqual([
    "export-new tasks/build.md",
    "export-new tasks/design.md",
    "import-new tasks/back-7.md",
  ]);
  expect(
    await readFile(join(dir, ".adaptrace/tasks/design.md"), "utf8"),
  ).not.toContain("backlog:");
});

test("after writing, everything is in sync and the fields round-trip", async () => {
  await sync();
  const again = (await plan()).plan;
  expect(again.actions).toEqual([]);
  expect(again.inSync).toBe(3);

  const build = await readFile(
    join(dir, "backlog/tasks/back-8 - Build-MFA.md"),
    "utf8",
  );
  expect(build).toContain("status: To Do");
  expect(build).toContain("- BACK-9"); // depends_on /tasks/design.md
  const design = await readFile(
    join(dir, "backlog/tasks/back-9 - 設計する.md"),
    "utf8",
  );
  expect(design).toContain("status: In Progress");
  expect(design).toContain("- security");

  const imported = await readFile(
    join(dir, ".adaptrace/tasks/back-7.md"),
    "utf8",
  );
  expect(imported).toContain("type: Task");
  expect(imported).toContain("state: to_do");
  expect(imported).toContain("priority: high");
  expect(imported).toContain("## Description");

  // Adaptrace-only dependencies stay on the Adaptrace side.
  const local = await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8");
  expect(local).toContain("/requirements/mfa.md");
  expect(local).toContain("/tasks/design.md");
});

test("a change on one side flows to the other; on both sides it is a conflict", async () => {
  await sync();
  const backlogBuild = join(dir, "backlog/tasks/back-8 - Build-MFA.md");
  await writeFile(
    backlogBuild,
    (await readFile(backlogBuild, "utf8")).replace(
      "status: To Do",
      "status: Done",
    ),
  );
  const localDesign = join(dir, ".adaptrace/tasks/design.md");
  await writeFile(
    localDesign,
    (await readFile(localDesign, "utf8")).replace(
      "title: 設計する",
      "title: 設計をまとめる",
    ),
  );
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  await writeFile(
    docs,
    (await readFile(docs, "utf8")).replace(
      "title: Write docs",
      "title: Write user docs",
    ),
  );
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  await writeFile(
    backlogDocs,
    (await readFile(backlogDocs, "utf8")).replace(
      "priority: high",
      "priority: low",
    ),
  );

  const p = await sync();
  expect(kinds(p)).toEqual([
    "conflict tasks/back-7.md",
    "import tasks/build.md",
    "export tasks/design.md",
  ]);
  expect(
    await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8"),
  ).toContain("state: done");
  expect(
    await readFile(join(dir, "backlog/tasks/back-9 - 設計する.md"), "utf8"),
  ).toContain("title: 設計をまとめる");

  // --resolve settles the conflict.
  const resolved = await sync({
    generatedBy: "adaptrace/test",
    resolve: "backlog",
  });
  expect(kinds(resolved)).toEqual(["import tasks/back-7.md"]);
  expect(await readFile(docs, "utf8")).toContain("title: Write docs");
  expect((await plan()).plan.inSync).toBe(3);
});

test("direction limits the plan; unmapped states and missing tasks are reported", async () => {
  expect(
    kinds((await plan({ generatedBy: "t", direction: "export" })).plan),
  ).toEqual(["export-new tasks/build.md", "export-new tasks/design.md"]);
  expect(
    kinds((await plan({ generatedBy: "t", direction: "import" })).plan),
  ).toEqual(["import-new tasks/back-7.md"]);
  await sync();
  const design = join(dir, ".adaptrace/tasks/design.md");
  await writeFile(
    design,
    (await readFile(design, "utf8")).replace(
      "state: in_progress",
      "state: review",
    ),
  );
  await rm(join(dir, "backlog/tasks/back-8 - Build-MFA.md"));
  expect(kinds((await plan()).plan)).toEqual([
    "missing tasks/build.md",
    "unmapped-state tasks/design.md",
  ]);
});

test("board groups tasks by state and shows what they wait for", async () => {
  await sync();
  const bundle = await loadBundle(join(dir, ".adaptrace"));
  const { config } = await loadBacklog(join(dir, "backlog"));
  const columns = board(bundle, buildGraph(bundle), config);
  expect(columns.map((c) => [c.label, c.tasks.map((t) => t.path)])).toEqual([
    ["To Do", ["tasks/back-7.md", "tasks/build.md"]],
    ["In Progress", ["tasks/design.md"]],
  ]);
  expect(columns[0]?.tasks[1]?.waitingFor).toEqual(["tasks/design.md"]);
  // Without a Backlog.md config, the default order is used.
  expect(board(bundle, buildGraph(bundle)).map((c) => c.state)).toEqual([
    "to_do",
    "in_progress",
  ]);
});

async function edit(path: string, from: string, to: string) {
  const full = join(dir, path);
  await writeFile(full, (await readFile(full, "utf8")).replace(from, to));
}

test("--resolve does not write to the side --direction excludes", async () => {
  await sync();
  await edit(".adaptrace/tasks/back-7.md", "title: Write docs", "title: Mine");
  await edit(
    "backlog/tasks/back-7 - Write-docs.md",
    "title: Write docs",
    "title: Theirs",
  );
  const p = await sync({
    generatedBy: "t",
    direction: "import",
    resolve: "adaptrace",
  });
  expect(kinds(p)).toEqual(["conflict tasks/back-7.md"]);
  expect(
    await readFile(join(dir, "backlog/tasks/back-7 - Write-docs.md"), "utf8"),
  ).toContain("title: Theirs");
});

test("changes on the excluded side are shown as pending", async () => {
  await sync();
  await edit(
    "backlog/tasks/back-7 - Write-docs.md",
    "title: Write docs",
    "title: Theirs",
  );
  const p = (await plan({ generatedBy: "t", direction: "export" })).plan;
  expect(p.actions.map((a) => a.kind)).toEqual(["pending"]);
});

test("unsafe Backlog.md ids are rejected instead of written as paths", async () => {
  await put(
    "backlog/tasks/evil.md",
    "---\nid: ../../escape\ntitle: Evil\nstatus: To Do\n---\n",
  );
  const { plan: p } = await plan();
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/evil.md"]);
  expect(p.writes.every((w) => !w.path.includes(".."))).toBe(true);
});

test("a concept-ID depends_on is not duplicated when synced", async () => {
  await edit(
    ".adaptrace/tasks/build.md",
    "  - /tasks/design.md",
    "  - /tasks/design",
  );
  await sync();
  await sync();
  const build = await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8");
  expect(build.match(/tasks\/design/g)).toHaveLength(1);
});

test("a task with an unmapped state gets no id, so dependents do not point at it", async () => {
  await edit(
    ".adaptrace/tasks/design.md",
    "state: in_progress",
    "state: review",
  );
  const p = await sync();
  expect(kinds(p)).toContain("unmapped-state tasks/design.md");
  const build = await readFile(
    join(dir, "backlog/tasks/back-8 - Build-MFA.md"),
    "utf8",
  );
  expect(build).toContain("dependencies: []");
});

test("two tasks with the same backlog.id are skipped and reported", async () => {
  await sync();
  await writeFile(
    join(dir, ".adaptrace/tasks/copy.md"),
    await readFile(join(dir, ".adaptrace/tasks/back-7.md"), "utf8"),
  );
  const p = (await plan()).plan;
  expect(kinds(p)).toEqual([
    "duplicate-link tasks/back-7.md",
    "duplicate-link tasks/copy.md",
  ]);
});

test("new ids skip drafts and archives; an unsafe prefix stops new exports", async () => {
  await put(
    "backlog/archive/tasks/back-12 - Old.md",
    "---\nid: BACK-12\ntitle: Old\nstatus: Done\n---\n",
  );
  const p = (await plan()).plan;
  expect(
    p.actions.filter((a) => a.kind === "export-new").map((a) => a.id),
  ).toEqual(["BACK-13", "BACK-14"]);
  await put(
    "backlog/config.yml",
    'statuses: ["To Do", "In Progress", "Done"]\ntask_prefix: "t+("\n',
  );
  const bad = (await plan()).plan;
  expect(bad.actions.some((a) => a.kind === "export-new")).toBe(false);
  expect(bad.errors.map((e) => e.path)).toEqual(["config.yml"]);
});

test("dates written to Backlog.md are quoted so YAML 1.1 parsers keep them as strings", async () => {
  await sync();
  const text = await readFile(
    join(dir, "backlog/tasks/back-8 - Build-MFA.md"),
    "utf8",
  );
  expect(text).toMatch(/^updated_date: '2026-10-29T00:00:00Z'$/m);
  expect(text).toMatch(/^created_date: '2026-10-29T00:00:00Z'$/m);
});

test("--resolve per task settles each conflict to its own side", async () => {
  await sync();
  // Change both tasks on both sides.
  const edit = async (path: string, from: string, to: string) => {
    const file = join(dir, path);
    await writeFile(file, (await readFile(file, "utf8")).replace(from, to));
  };
  // The state, not the content: a content changed without a record is not
  // imported over (ADR-087).
  await edit(".adaptrace/tasks/back-7.md", "state: to_do", "state: done");
  await edit(
    "backlog/tasks/back-7 - Write-docs.md",
    "title: Write docs",
    "title: B",
  );
  await edit(".adaptrace/tasks/design.md", "title: 設計する", "title: C");
  await edit(
    "backlog/tasks/back-9 - 設計する.md",
    "title: 設計する",
    "title: D",
  );
  expect(kinds((await plan()).plan)).toEqual([
    "conflict tasks/back-7.md",
    "conflict tasks/design.md",
  ]);

  // One by Backlog.md id (any case), one by bundle path; the default for
  // the rest does not override them.
  const p = await sync({
    generatedBy: "adaptrace/test",
    resolve: "adaptrace",
    resolveTasks: new Map([
      ["BACK-7", "backlog"],
      ["tasks/design.md", "adaptrace"],
    ]),
  });
  expect(kinds(p)).toEqual([
    "import tasks/back-7.md",
    "export tasks/design.md",
  ]);
  expect(
    await readFile(join(dir, ".adaptrace/tasks/back-7.md"), "utf8"),
  ).toContain("title: B");
  expect(
    await readFile(join(dir, "backlog/tasks/back-9 - 設計する.md"), "utf8"),
  ).toContain("title: C");
});

test("a task archived in Backlog.md is reported as archived, not missing", async () => {
  await sync();
  const { rename } = await import("node:fs/promises");
  // back-7 to archive/tasks, back-8 to archive/drafts, back-9 to drafts.
  for (const [from, to] of [
    ["tasks/back-7 - Write-docs.md", "archive/tasks/back-7 - Write-docs.md"],
    ["tasks/back-8 - Build-MFA.md", "archive/drafts/back-8 - Build-MFA.md"],
    ["tasks/back-9 - 設計する.md", "drafts/back-9 - 設計する.md"],
  ] as const) {
    await mkdir(join(dir, "backlog", to, ".."), { recursive: true });
    await rename(join(dir, "backlog", from), join(dir, "backlog", to));
  }
  const { plan: p } = await plan();
  expect(kinds(p)).toEqual([
    "archived tasks/back-7.md",
    "archived tasks/build.md",
    "missing tasks/design.md",
  ]);
  expect(p.actions[0]).toMatchObject({
    id: "BACK-7",
    backlogPath: "archive/tasks/back-7 - Write-docs.md",
    changed: false,
  });
  // Changed in Adaptrace after archiving: flagged, still not a problem.
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  await writeFile(
    docs,
    (await readFile(docs, "utf8")).replace("state: to_do", "state: done"),
  );
  expect((await plan()).plan.actions[0]).toMatchObject({
    kind: "archived",
    changed: true,
  });
  // A copy back in drafts/ wins over the archived one: missing again.
  await mkdir(join(dir, "backlog/drafts"), { recursive: true });
  await writeFile(
    join(dir, "backlog/drafts/back-7 - Write-docs.md"),
    "---\nid: BACK-7\ntitle: Write docs\nstatus: To Do\n---\n",
  );
  expect(kinds((await plan()).plan)[0]).toBe("missing tasks/back-7.md");
  // Nothing is written for them, and no new id reuses theirs.
  await put(".adaptrace/tasks/new.md", "---\ntype: Task\ntitle: New\n---\n");
  const next = (await plan()).plan.actions.find((a) => a.kind === "export-new");
  expect(next?.id).toBe("BACK-10");
});

test("a key written as null stays null when Backlog.md has no value for it", async () => {
  await put(
    ".adaptrace/tasks/solo.md",
    "---\ntype: Task\ntitle: Solo\nstate: to_do\ndepends_on: null\ntags: null\n---\n\nAlone.\n",
  );
  await sync();
  const file = (await readdir(join(dir, "backlog/tasks"))).find((f) =>
    f.endsWith("Solo.md"),
  );
  expect(file).toBeDefined();
  await edit(`backlog/tasks/${file}`, "title: Solo", "title: Solo work");
  await sync();
  const solo = await readFile(join(dir, ".adaptrace/tasks/solo.md"), "utf8");
  expect(solo).toContain("title: Solo work");
  expect(solo).toContain("depends_on: null");
  expect(solo).toContain("tags: null");
});

test("a key left with no value is not turned into null by sync", async () => {
  await put(
    ".adaptrace/tasks/blank.md",
    "---\ntype: Task\ntitle: Blank\nstate: to_do\nowner:\ndepends_on:\ntags:\n---\n\nBlank.\n",
  );
  await sync();
  const file = (await readdir(join(dir, "backlog/tasks"))).find((f) =>
    f.endsWith("Blank.md"),
  );
  await edit(`backlog/tasks/${file}`, "title: Blank", "title: Blank work");
  await sync();
  const blank = await readFile(join(dir, ".adaptrace/tasks/blank.md"), "utf8");
  expect(blank).toContain("title: Blank work");
  expect(blank).not.toContain("depends_on");
  expect(blank).not.toContain("tags");
  // Not "owner: null", which would say there is no owner on purpose.
  expect(blank).not.toContain("owner");
});

test("sync moves generated only for a change of the content, and modified always (ADR-063)", async () => {
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  const first = "{ by: adaptrace/test, at: 2026-10-29T00:00:00Z }";
  // A new document: created, modified and generated at once.
  expect(await readFile(docs, "utf8")).toContain(
    `created: ${first}\nmodified: ${first}\ngenerated: ${first}\ncontent_sha256: { frontmatter: "v1:`,
  );
  // An export only records the sync: modified moves, generated stays.
  const build = await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8");
  expect(build).toContain(`modified: ${first}`);
  expect(build).not.toContain("generated:");
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  const edit = async (from: string, to: string) =>
    writeFile(
      backlogDocs,
      (await readFile(backlogDocs, "utf8")).replace(from, to),
    );
  // Only the status: no content change.
  await edit("status: To Do", "status: In Progress");
  await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  const second = "{ by: adaptrace/test, at: 2026-10-30T00:00:00Z }";
  let text = await readFile(docs, "utf8");
  expect(text).toContain("state: in_progress");
  expect(text).toContain(
    `created: ${first}\nmodified: ${second}\ngenerated: ${first}\ncontent_sha256: {`,
  );
  // The title is content.
  await edit("title: Write docs", "title: Write user docs");
  await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-31T00:00:00Z"),
  });
  const third = "{ by: adaptrace/test, at: 2026-10-31T00:00:00Z }";
  text = await readFile(docs, "utf8");
  expect(text).toContain(
    `created: ${first}\nmodified: ${third}\ngenerated: ${third}\ncontent_sha256: {`,
  );
});

test("sync keeps the dates where they are, and a reordered depends_on is no content change", async () => {
  await put(
    ".adaptrace/tasks/build.md",
    "---\ntype: Task\ntitle: Build MFA\ngenerated: { by: human:sato, at: 2026-10-01T10:00:00+09:00 }\ndepends_on:\n  - /tasks/design.md\n  - /requirements/mfa.md\n---\n\nBuild it.\n",
  );
  // Recorded with the hash, as the entry check needs (ADR-082).
  await hashRecords(join(dir, ".adaptrace"));
  await sync();
  let build = await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8");
  // modified goes above generated, which stays below the title.
  expect(build).toMatch(
    /^---\ntype: Task\ntitle: Build MFA\nmodified: [^\n]+\ngenerated: \{ by: human:sato/,
  );
  // Only the status in Backlog.md: depends_on is written in another order,
  // but names the same documents, so generated stays.
  const backlogBuild = join(dir, "backlog/tasks/back-8 - Build-MFA.md");
  await writeFile(
    backlogBuild,
    (await readFile(backlogBuild, "utf8")).replace(
      "status: To Do",
      "status: Done",
    ),
  );
  await sync();
  build = await readFile(join(dir, ".adaptrace/tasks/build.md"), "utf8");
  expect(build).toContain("state: done");
  expect(build).toContain(
    "generated: { by: human:sato, at: 2026-10-01T10:00:00+09:00 }",
  );
});

test("finishedStates: the defaults or --done, with the Backlog.md statuses for Tasks (ADR-073, ADR-074)", () => {
  const config = (statuses: string[], statusesRead = true) => ({
    statuses,
    defaultStatus: statuses[0] ?? "",
    prefix: "task",
    statusesRead,
  });
  const DEFAULTS = ["done", "closed", "implemented"];
  expect(finishedStates(undefined)).toEqual({ all: DEFAULTS, tasks: DEFAULTS });
  // The last status is added for Tasks as sync writes it and as config.yml
  // names it, even with --done.
  const release = finishedStates(
    undefined,
    config(["To Do", "Ready for Release"]),
  );
  expect(release.tasks).toEqual([
    ...DEFAULTS,
    "ready_for_release",
    "Ready for Release",
  ]);
  expect(release.all).toEqual(DEFAULTS);
  expect(
    finishedStates(["shipped"], config(["To Do", "Released"])).tasks,
  ).toEqual(["shipped", "released"]);
  // The statuses before it are taken out for Tasks, of --done too, not for
  // other types.
  const middle = finishedStates(
    undefined,
    config(["To Do", "Implemented", "Verified"]),
  );
  expect(middle.tasks).toEqual(["done", "closed", "verified"]);
  expect(middle.all).toEqual(DEFAULTS);
  const given = finishedStates(
    ["implemented", "completed"],
    config(["Implemented", "Verified"]),
  );
  expect(given.tasks).toEqual(["completed", "verified"]);
  expect(given.all).toEqual(["implemented", "completed"]);
  expect(
    finishedStates(["In Review"], config(["To Do", "In Review"])).tasks,
  ).toEqual(["In Review", "in_review"]);
  // Not added twice; nothing from the default statuses or from a last
  // status that converts to nothing. A config built without statusesRead
  // counts.
  expect(finishedStates(undefined, config(["To Do", "Done"])).tasks).toEqual(
    DEFAULTS,
  );
  expect(
    finishedStates(["closed"], config(["To Do", "Done"], false)).tasks,
  ).toEqual(["closed"]);
  expect(
    finishedStates(undefined, config(["To Do", "Done", "✅"])).tasks,
  ).toEqual(DEFAULTS);
  expect(finishedStates(["closed"], config(["To Do", "✅"])).tasks).toEqual([
    "closed",
  ]);
  // A middle status that converts to nothing takes nothing out.
  expect(
    finishedStates(["✅"], config(["To Do", "🚧", "Released"])).tasks,
  ).toEqual(["✅", "released"]);
  expect(
    finishedStates(undefined, {
      statuses: ["To Do", "Shipped"],
      defaultStatus: "To Do",
      prefix: "task",
    }).tasks,
  ).toEqual([...DEFAULTS, "shipped"]);
});

test("a field name YAML would misread is quoted in a Backlog.md file", () => {
  const fields = {
    "#k": "a",
    "a: b": "b",
    "- x": "c",
    "[k]": "d",
    plain_key: "e",
  };
  const text = serialize({ id: "task-1", ...fields }, "\n# T\n", "backlog");
  const parsed = parseDocument(text);
  expect(parsed.ok).toBe(true);
  expect(parsed.ok ? parsed.frontmatter : null).toEqual({
    id: "task-1",
    ...fields,
  });
  expect(text).toContain("\nplain_key: e\n");
});

test("a task with a record in the future is left out, with the reason, and the others sync (ADR-080)", async () => {
  await put(
    ".adaptrace/tasks/design.md",
    "---\ntype: Task\ntitle: 設計する\nstate: in_progress\nsatisfies: /requirements/mfa.md\ngenerated: { by: human:sato, at: 2099-01-01T00:00:00Z }\n---\n\nDesign it.\n",
  );
  // Recorded with the hash, as the entry check needs (ADR-082).
  await hashRecords(join(dir, ".adaptrace"));
  const { plan: p } = await plan();
  expect(p.errors).toContainEqual({
    path: "tasks/design.md",
    message:
      "tasks/design.md has a record or modified in the future; fix that date by hand first",
  });
  expect(kinds(p)).not.toContain("export-new tasks/design.md");
  expect(kinds(p)).toContain("export-new tasks/build.md");
  // It gets no id, so no other task depends on one in Backlog.md.
  const written = await sync();
  expect(written.errors.map((e) => e.path)).toEqual(["tasks/design.md"]);
  const build = (await loadBacklog(join(dir, "backlog"))).tasks;
  for (const t of build.values()) {
    expect(t.frontmatter.title).not.toBe("設計する");
    const deps = t.frontmatter.dependencies;
    expect(Array.isArray(deps) ? deps : []).toEqual([]);
  }
});

test("a task in sync with a date in the future is no error: nothing is written (ADR-080)", async () => {
  await sync();
  const path = join(dir, ".adaptrace/tasks/design.md");
  await writeFile(
    path,
    (await readFile(path, "utf8")).replace(
      /^modified: .*$/m,
      "modified: { by: human:sato, at: 2099-01-01T00:00:00Z }",
    ),
  );
  const { plan: p } = await plan();
  expect(p.errors).toEqual([]);
  expect(p.actions).toEqual([]);
});

test("a task that does not follow the rules is left out, with the reason, and the others sync (ADR-082)", async () => {
  await put(
    ".adaptrace/tasks/design.md",
    "---\ntype: Task\ntitle: 設計する\nstate: in_progress\nsatisfies: /requirements/mfa.md\ngenerated: { by: human:sato, at: 2026-10-01T10:00:00+09:00 }\n---\n\nDesign it.\n",
  );
  const { plan: p } = await plan();
  const error = p.errors.find((e) => e.path === "tasks/design.md");
  expect(error?.message).toContain("it has no content_sha256");
  expect(error?.message).toContain("adaptrace migrate");
  expect(kinds(p)).not.toContain("export-new tasks/design.md");
  expect(kinds(p)).toContain("export-new tasks/build.md");
});

test("an import that would take a change made without a record into content_sha256 is left out, --resolve backlog too (ADR-087)", async () => {
  // A migrated bundle, as the CLI needs: the advice names the record.
  await put(".adaptrace/adaptrace.yml", "format: 2\n");
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  const edit = async (file: string, from: string, to: string) =>
    writeFile(file, (await readFile(file, "utf8")).replace(from, to));
  // A key sync does not map, changed by hand without a record.
  await edit(
    docs,
    "title: Write docs\n",
    "title: Write docs\nsources:\n  - rfp\n",
  );
  const handEdited = await readFile(docs, "utf8");

  // Only the status in Backlog.md: no content change, so it is imported
  // and content_sha256 stays, still telling the change.
  await edit(backlogDocs, "status: To Do", "status: In Progress");
  let p = await sync();
  expect(kinds(p)).toEqual(["import tasks/back-7.md"]);
  expect(p.errors).toEqual([]);
  let text = await readFile(docs, "utf8");
  expect(text).toContain("state: in_progress");
  expect(text).toContain("sources:\n  - rfp\n");
  const baseline = (t: string) => {
    const doc = parseDocument(t);
    return doc.ok ? JSON.stringify(doc.frontmatter?.content_sha256) : null;
  };
  expect(baseline(text)).toContain("v1:");
  expect(baseline(text)).toBe(baseline(handEdited));

  // The title in Backlog.md: a change of the content, left out.
  await edit(backlogDocs, "title: Write docs", "title: Write user docs");
  const before = await readFile(docs, "utf8");
  p = await sync();
  expect(kinds(p)).toEqual([]);
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/back-7.md"]);
  expect(p.errors[0]?.message).toContain("not imported");
  expect(p.errors[0]?.message).toContain("adaptrace stamp");
  expect(await readFile(docs, "utf8")).toBe(before);

  // In a conflict, --resolve backlog does not take it in either.
  await edit(docs, "title: Write docs", "title: Write the docs");
  expect(kinds((await plan()).plan)).toEqual(["conflict tasks/back-7.md"]);
  p = await sync({ generatedBy: "adaptrace/test", resolve: "backlog" });
  expect(kinds(p)).toEqual([]);
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/back-7.md"]);
  text = await readFile(docs, "utf8");
  expect(text).toContain("title: Write the docs");

  // Undone by hand, the import goes through.
  await edit(
    docs,
    "title: Write the docs\nsources:\n  - rfp\n",
    "title: Write docs\n",
  );
  p = await sync();
  expect(kinds(p)).toEqual(["import tasks/back-7.md"]);
  expect(p.errors).toEqual([]);
  expect(await readFile(docs, "utf8")).toContain("title: Write user docs");
});

test("an import that would write content_sha256 for content keys outside the simple forms is left out (ADR-091)", async () => {
  await put(".adaptrace/adaptrace.yml", "format: 2\n");
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  // A source with a number that is not finite, with content_sha256 of it
  // as Bun reads it, so no change without a record is told.
  let text = (await readFile(docs, "utf8")).replace(
    "title: Write docs\n",
    "title: Write docs\nsources:\n  - { title: rfp, n: .inf }\n",
  );
  const hash = documentHash(text, "tasks/back-7.md");
  text = text.replace(
    /^content_sha256: .*$/m,
    `content_sha256: { frontmatter: "${hash?.frontmatter}", body: "${hash?.body}" }`,
  );
  await writeFile(docs, text);
  await writeFile(
    backlogDocs,
    (await readFile(backlogDocs, "utf8")).replace(
      "title: Write docs",
      "title: Write user docs",
    ),
  );
  const p = await sync();
  expect(kinds(p)).toEqual([]);
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/back-7.md"]);
  expect(p.errors[0]?.message).toContain("not be in the simple forms");
  expect(await readFile(docs, "utf8")).toBe(text);
});

test("a new task left out takes out the imports that would depend on it (ADR-091)", () => {
  const write = (path: string, deps: string[]) => ({
    side: "adaptrace" as const,
    path,
    frontmatter: { type: "Task", title: path, depends_on: deps },
    body: "\n",
  });
  const action = (path: string) => ({
    kind: "import-new" as const,
    adaptrace: path,
    id: path,
    backlogPath: `backlog/${path}`,
  });
  const plan = {
    actions: [action("tasks/b.md"), action("tasks/c.md"), action("tasks/d.md")],
    errors: [{ path: "tasks/a.md", message: "not imported" }],
    writes: [
      write("tasks/b.md", ["/tasks/a.md"]),
      write("tasks/c.md", ["/tasks/b.md"]),
      write("tasks/d.md", ["/tasks/x.md"]),
    ],
  } as unknown as SyncPlan;
  const left = new Set(["tasks/a.md"]);
  leaveOutDependents(plan, left, (p) => p === "tasks/x.md");
  expect(plan.writes.map((w) => w.path)).toEqual(["tasks/d.md"]);
  expect(
    plan.actions.map((a) => (a as { adaptrace: string }).adaptrace),
  ).toEqual(["tasks/d.md"]);
  expect(plan.errors.map((e) => e.path)).toEqual([
    "tasks/a.md",
    "tasks/b.md",
    "tasks/c.md",
  ]);
  expect(plan.errors[1]?.message).toContain("depend on /tasks/a.md");
});

test("an import that changes depends_on alone is recorded as link records it (ADR-096)", async () => {
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  const edit = async (from: string, to: string) =>
    writeFile(
      backlogDocs,
      (await readFile(backlogDocs, "utf8")).replace(from, to),
    );
  const first = "{ by: adaptrace/test, at: 2026-10-29T00:00:00Z }";
  const read = async () => {
    const doc = parseDocument(await readFile(docs, "utf8"));
    if (!doc.ok || doc.frontmatter === null) throw new Error("unreadable");
    return doc.frontmatter;
  };
  const before = await read();

  // A dependency added in Backlog.md: a review request, no generated.
  await edit("dependencies: []", "dependencies: [BACK-9]");
  let p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  expect(kinds(p)).toEqual(["import tasks/back-7.md"]);
  expect(p.errors).toEqual([]);
  let fm = await read();
  expect(fm.depends_on).toEqual(["/tasks/design.md"]);
  expect(fm.review_requested).toEqual([
    {
      by: "adaptrace/test",
      at: "2026-10-30T00:00:00Z",
      because: "/tasks/design.md",
    },
  ]);
  expect(fm.generated).toEqual(before.generated);
  expect(fm.modified).toEqual({
    by: "adaptrace/test",
    at: "2026-10-30T00:00:00Z",
  });
  // content_sha256 takes the new dependency, so validate sees no change
  // made without a record.
  expect(fm.content_sha256).not.toEqual(before.content_sha256);
  let text = await readFile(docs, "utf8");
  expect(text).toContain(
    `review_requested:\n  - { by: adaptrace/test, at: 2026-10-30T00:00:00Z, because: /tasks/design.md }\ngenerated: ${first}`,
  );
  const bundle = await loadBundle(join(dir, ".adaptrace"));
  const { validate } = await import("../src/validate");
  expect(validate(bundle).filter((i) => i.file === "tasks/back-7.md")).toEqual(
    [],
  );

  // Removed alone: only modified and content_sha256, and the request
  // about it goes with it, as link drops it.
  await edit("dependencies: [BACK-9]", "dependencies: []");
  const added = await read();
  p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-31T00:00:00Z"),
  });
  expect(kinds(p)).toEqual(["import tasks/back-7.md"]);
  fm = await read();
  expect(fm.depends_on).toBeUndefined();
  expect(fm.review_requested).toBeUndefined();
  expect(fm.generated).toEqual(before.generated);
  expect(fm.modified).toEqual({
    by: "adaptrace/test",
    at: "2026-10-31T00:00:00Z",
  });
  expect(fm.content_sha256).not.toEqual(added.content_sha256);

  // With the title too: a change of meaning, which moves generated.
  await edit("dependencies: []", "dependencies: [BACK-9]");
  await edit("title: Write docs", "title: Write user docs");
  p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-11-01T00:00:00Z"),
  });
  fm = await read();
  expect(fm.depends_on).toEqual(["/tasks/design.md"]);
  expect(fm.review_requested).toBeUndefined();
  expect(fm.generated).toEqual({
    by: "adaptrace/test",
    at: "2026-11-01T00:00:00Z",
  });
  text = await readFile(docs, "utf8");
  expect(text).toContain("title: Write user docs");
});

test("a draft's change of depends_on in an import moves generated, as link's does (ADR-096)", async () => {
  await sync();
  // The dependency to add has a version, so an entry can be written.
  await stampFixture(join(dir, ".adaptrace"), ["tasks/design.md"], {
    by: "human:sato",
    at: "2026-10-29T12:00:00Z",
  });
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  await writeFile(
    docs,
    (await readFile(docs, "utf8")).replace(
      "type: Task\n",
      "type: Task\nstatus: draft\n",
    ),
  );
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  await writeFile(
    backlogDocs,
    (await readFile(backlogDocs, "utf8")).replace(
      "dependencies: []",
      "dependencies: [BACK-9]",
    ),
  );
  const p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  expect(p.errors).toEqual([]);
  const text = await readFile(docs, "utf8");
  expect(text).not.toContain("review_requested");
  expect(text).toContain(
    "generated: { by: adaptrace/test, at: 2026-10-30T00:00:00Z }",
  );
  // The dependency added is taken at its version now, as link takes it:
  // the draft is not listed as never reviewed against it.
  expect(text).toMatch(
    /dependency_versions:\n(?: {2}[^\n]*\n)* {2}\/tasks\/design\.md: \{/,
  );
});

test("an import that changes depends_on alone of a task with no record of its content is left out, as link refuses it (ADR-096)", async () => {
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  // Never recorded: no generated, no content_sha256.
  await writeFile(
    docs,
    (await readFile(docs, "utf8"))
      .replace(/^created: .*\n/m, "")
      .replace(/^generated: .*\n/m, "")
      .replace(/^content_sha256: .*\n/m, ""),
  );
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  await writeFile(
    backlogDocs,
    (await readFile(backlogDocs, "utf8")).replace(
      "dependencies: []",
      "dependencies: [BACK-9]",
    ),
  );
  const before = await readFile(docs, "utf8");
  const p = await sync();
  expect(kinds(p)).toEqual([]);
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/back-7.md"]);
  expect(p.errors[0]?.message).toContain("its dependencies changed");
  expect(p.errors[0]?.message).toContain("adaptrace stamp");
  expect(await readFile(docs, "utf8")).toBe(before);
});

test("a draft's dependency on a task imported in the same sync is taken at its version, as link takes it (ADR-096)", async () => {
  await sync();
  const docs = join(dir, ".adaptrace/tasks/back-7.md");
  await writeFile(
    docs,
    (await readFile(docs, "utf8")).replace(
      "type: Task\n",
      "type: Task\nstatus: draft\n",
    ),
  );
  // A new task in Backlog.md, and the draft depending on it.
  await put(
    "backlog/tasks/back-20 - Review-docs.md",
    "---\nid: BACK-20\ntitle: Review docs\nstatus: To Do\ndependencies: []\n---\n\n## Description\n\nReview them.\n",
  );
  const backlogDocs = join(dir, "backlog/tasks/back-7 - Write-docs.md");
  await writeFile(
    backlogDocs,
    (await readFile(backlogDocs, "utf8")).replace(
      "dependencies: []",
      "dependencies: [BACK-20]",
    ),
  );
  const p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  expect(p.errors).toEqual([]);
  const text = await readFile(docs, "utf8");
  const target = /depends_on:\n {2}- (\/tasks\/\S+\.md)/.exec(text)?.[1];
  expect(target).toBeDefined();
  expect(text).toContain(`  ${target}: { by: adaptrace/test`);
});

test("an import that gives a task its first version gives it to a recorded dependent with no entry (ADR-102)", async () => {
  await sync();
  const root = join(dir, ".adaptrace");
  // build is recorded while design has no version: no entry for it.
  await stampFixture(root, ["tasks/build.md"], {
    by: "human:sato",
    at: "2026-10-29T10:00:00+09:00",
  });
  const fmOf = async (path: string) => {
    const parsed = parseDocument(await readFile(join(root, path), "utf8"));
    if (!parsed.ok || parsed.frontmatter === null) throw new Error(path);
    return parsed.frontmatter;
  };
  expect((await fmOf("tasks/build.md")).dependency_versions).toBeUndefined();
  // design changes in Backlog.md, and the import records it.
  const name = (await readdir(join(dir, "backlog/tasks"))).find((f) =>
    f.includes("設計する"),
  );
  if (name === undefined) throw new Error("design in Backlog.md");
  const file = join(dir, "backlog/tasks", name);
  await writeFile(
    file,
    (await readFile(file, "utf8")).replace("Design it.", "Design it again."),
  );
  const p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  expect(p.errors).toEqual([]);
  expect(kinds(p)).toEqual([
    "import tasks/design.md",
    "first-version tasks/build.md",
  ]);
  const build = await fmOf("tasks/build.md");
  const design = await fmOf("tasks/design.md");
  const version = versionOf(design);
  if (version === null) throw new Error("design has no version");
  expect(build.dependency_versions).toEqual({
    "/tasks/design.md": entryOf(version, ownOf(build)),
  });
  const b = await loadBundle(root);
  expect(
    stale(b, buildGraph(b), lastUpdated(b)).stale.map((d) => d.path),
  ).not.toContain("tasks/build.md");
});

test("an import is not written when a dependent cannot take its first version safely (ADR-102)", async () => {
  await sync();
  const root = join(dir, ".adaptrace");
  await stampFixture(root, ["tasks/build.md"], {
    by: "human:sato",
    at: "2026-10-29T10:00:00+09:00",
  });
  // A comment where dependency_versions would go: it cannot be written.
  const build = join(root, "tasks/build.md");
  await writeFile(
    build,
    (await readFile(build, "utf8")).replace(
      "\ngenerated:",
      "\ndependency_versions: {} # kept by hand\ngenerated:",
    ),
  );
  const name = (await readdir(join(dir, "backlog/tasks"))).find((f) =>
    f.includes("設計する"),
  );
  if (name === undefined) throw new Error("design in Backlog.md");
  const file = join(dir, "backlog/tasks", name);
  await writeFile(
    file,
    (await readFile(file, "utf8")).replace("Design it.", "Design it again."),
  );
  // A new task depending on design, imported in the same run.
  const id = /\nid: (\S+)/.exec(await readFile(file, "utf8"))?.[1];
  await put(
    "backlog/tasks/back-20 - Review-design.md",
    `---\nid: BACK-20\ntitle: Review design\nstatus: To Do\ndependencies: [${id}]\n---\n\n## Description\n\nReview it.\n`,
  );
  const design = join(root, "tasks/design.md");
  const before = await readFile(design, "utf8");
  const p = await sync({
    generatedBy: "adaptrace/test",
    now: new Date("2026-10-30T00:00:00Z"),
  });
  expect(p.errors.map((e) => e.path)).toEqual(["tasks/design.md"]);
  expect(p.errors[0]?.message).toContain("not imported");
  expect(kinds(p)).toEqual(["import-new tasks/back-20.md"]);
  expect(await readFile(design, "utf8")).toBe(before);
  // No entry for the version of design this run did not write.
  const review = await readFile(join(root, "tasks/back-20.md"), "utf8");
  expect(review).toContain("depends_on:");
  expect(review).not.toContain("/tasks/design.md: {");
});
