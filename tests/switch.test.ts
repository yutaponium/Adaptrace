// The commands and the tools tell of the same documents, for the same reason,
// whatever changed in what they depend on (SC-003).
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/core/bundle";
import { buildGraph } from "../src/core/graph";
import { V1 } from "../src/core/hash";
import { lastUpdated } from "../src/core/history";
import { assessContext } from "../src/llm/assess";
import { buildPrompt } from "../src/llm/llm";
import { asked, putDocs, tools } from "./ask";
import { baselined, seenRecords } from "./hashed";
import { amends, type Docs, fin, item, off, record, stamp } from "./states";

const root = mkdtempSync(join(tmpdir(), "adaptrace-switch-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const by = { generated: stamp(2) };
const target = "d/decision.md";
// What the request asked for.
const asks = { derived_from: "/changes/cr.md" };
const decision = {
  ...{ ...record, ...by, ...asks, ...fin() },
  decision_state: "accepted",
};
const living = { ...item, ...by, ...asks };
const amender = { ...record, ...by, ...amends, ...fin(amends) };
const revoked = { revoked: { ...stamp(12), reason: "a mistake" } };

interface Change {
  // What changed: target.md as it was reviewed, and as it is now, with the
  // documents that did it.
  before: Docs;
  after: Docs;
  since: string[];
  to?: string;
}
const CHANGES: Record<string, Change> = {
  "its meaning changed": {
    before: { [target]: living },
    after: { [target]: { ...living, generated: stamp(12) } },
    since: ["version"],
  },
  "it was cancelled": {
    before: { [target]: living },
    after: { [target]: { ...living, ...off } },
    since: ["standing"],
  },
  "it was taken up again": {
    before: { [target]: { ...living, ...off } },
    after: { [target]: living },
    since: ["standing"],
  },
  "it was rejected": {
    before: {
      [target]: { ...record, ...by, ...asks, decision_state: "proposed" },
    },
    after: { [target]: { ...decision, decision_state: "rejected" } },
    since: ["standing"],
  },
  "its finalize was revoked": {
    before: { [target]: decision },
    after: { [target]: { ...decision, ...fin(revoked) } },
    since: ["standing"],
  },
  "a part of it was amended": {
    before: { [target]: decision },
    after: { [target]: decision, "d/part.md": amender },
    since: ["amended"],
  },
  "its amendment was revoked": {
    before: { [target]: decision, "d/part.md": amender },
    after: {
      [target]: decision,
      "d/part.md": { ...amender, ...fin({ ...amends, ...revoked }) },
    },
    since: ["amended"],
  },
  "it was replaced": {
    before: { [target]: decision },
    after: {
      [target]: decision,
      "d/new.md": {
        ...record,
        ...by,
        supersedes: `/${target}`,
        ...fin({ supersedes: `/${target}` }),
        decision_state: "accepted",
      },
    },
    since: ["target"],
    to: "d/new.md",
  },
};

const DESIGN = "design/screen.md";
const REQUEST = "changes/cr.md";
const design = { ...item, generated: stamp(5), depends_on: `/${target}` };
const request = {
  type: "Change Request",
  generated: stamp(1),
  received_at: stamp(1).at,
  changes: `/${target}`,
};

test.each(Object.entries(CHANGES))(
  "all of them tell the design to be reviewed: %s",
  async (name, { before, after, since, to }) => {
    const dir = join(root, name.replaceAll(" ", "-"));
    putDocs(dir, { [DESIGN]: design, [REQUEST]: request, ...before });
    await seenRecords(dir);
    const server = await tools(dir);
    const told = async () => {
      const at = ["--bundle", dir];
      const stale = [
        (await asked(["stale", dir])).json,
        (await server.call("stale")).json,
      ];
      const impact = [
        (await asked(["impact", target, ...at])).json,
        (await server.call("impact", { document: target })).json,
      ];
      const progress = [
        (await asked(["progress", REQUEST, ...at])).json,
        (await server.call("progress", { request: REQUEST })).json,
      ];
      // The tools tell what the commands do, whole.
      for (const [cli, mcp] of [stale, impact, progress]) {
        expect(mcp).toMatchObject(cli);
      }
      type Row = Record<string, unknown> & { path: string };
      const of = (rows: Row[]) => rows.find((r) => r.path === DESIGN);
      const [reason] = (of(stale[0].stale)?.reasons ?? []) as Row[];
      const reached = of(impact[0].affected);
      return {
        stale: reason && { to: reason.to, since: reason.since },
        impact: reached?.needsReview
          ? { to: reached.to, since: reached.since }
          : undefined,
        progress: of(progress[0].items)?.review,
        changed: of(progress[0].items)?.changed,
      };
    };
    // As it was reviewed, no one tells of it.
    expect(await told()).toMatchObject({ stale: undefined, impact: undefined });

    putDocs(dir, after);
    await seenRecords(dir);
    const now = await told();
    const reason = { to: to ?? target, since };
    expect(now).toEqual({
      stale: reason,
      impact: reason,
      progress: "to-review",
      // The dependency as it is written.
      changed: [target],
    });
    await server.close();
  },
);

test("what depends on a cancelled requirement is not reviewed until a person looks (SC-004)", async () => {
  const dir = join(root, "cancelled");
  putDocs(dir, { [DESIGN]: design, [REQUEST]: request, [target]: living });
  await seenRecords(dir);
  const review = async () => {
    const { json } = await asked(["progress", REQUEST, "--bundle", dir]);
    const rows = json.items as { path: string; review: string }[];
    return rows.find((r) => r.path === DESIGN)?.review;
  };
  const suggested = async () =>
    ((await asked(["health", dir])).json as { code: string; file: string }[])
      .filter((f) => f.file === DESIGN)
      .map((f) => f.code);
  expect(await review()).toBe("reviewed");
  const write = async (...args: string[]) => {
    const { code, err } = await asked([
      ...args,
      ...["--bundle", dir, "--by", "human:sato", "--at", stamp(20).at],
      "--write",
    ]);
    expect([code, err]).toEqual([0, ""]);
  };
  await write("set", target, "--set", "status=deprecated");
  expect(await review()).toBe("to-review");
  expect(await suggested()).toContain("deprecated-target");
  // The person keeps the design as it is: it is not asked for again, and
  // health still tells what it depends on.
  await write("review", DESIGN, "--ack", target);
  expect(await review()).toBe("reviewed");
  expect(await suggested()).toContain("deprecated-target");
});

// What assess gives of a dependent, and the prompt for it.
async function assessed(dir: string, path: string, dependent: string) {
  const bundle = await loadBundle(dir);
  const [graph, dates] = [buildGraph(bundle), lastUpdated(bundle)];
  const ctx = await assessContext(bundle, graph, dates, path, { all: true });
  const item = ctx.items.find((i) => i.path === dependent);
  if (item === undefined) throw new Error(`no ${dependent}`);
  return { ...item, prompt: buildPrompt(ctx, item) };
}
const replacing = (path: string, more = {}) => {
  const supersedes = { supersedes: path };
  return { ...decision, ...supersedes, ...fin({ ...supersedes, ...more }) };
};
const amending = (path: string) => ({
  ...record,
  ...by,
  amends: path,
  ...fin({ amends: path }),
});

test("assess gives what amends the document, and what amends that", async () => {
  const dir = join(root, "assess");
  putDocs(dir, {
    [target]: decision,
    [DESIGN]: design,
    "d/part.md": amender,
    "d/part2.md": amending("/d/part.md"),
  });
  const { json } = await asked(["assess", target, "--all", "--bundle", dir]);
  const item = json.items.find((i: { path: string }) => i.path === DESIGN);
  expect(item.related).toEqual([
    { path: "d/part.md", relation: "amends", of: target, standing: "live" },
    {
      ...{ path: "d/part2.md", relation: "amends", of: "d/part.md" },
      standing: "live",
    },
  ]);
  const { prompt } = await assessed(dir, target, DESIGN);
  expect(prompt).toContain(`d/part.md amends a part of ${target}`);
  expect(prompt).toContain("d/part2.md amends a part of d/part.md");
});

test("assess tells of an amendment that was replaced, without its text", async () => {
  const dir = join(root, "assess-retired");
  const both = { ...amends, supersedes: "/d/part.md" };
  putDocs(dir, {
    [target]: decision,
    [DESIGN]: design,
    "d/part.md": amender,
    "d/part2.md": amending("/d/part.md"),
    "d/part3.md": { ...record, ...by, ...both, ...fin(both) },
  });
  const { related, prompt } = await assessed(dir, target, DESIGN);
  expect(related).toMatchObject([
    { path: "d/part.md", standing: "retired", content: null },
    { path: "d/part3.md", standing: "live" },
  ]);
  expect(prompt).toContain("but is not in effect now (retired)");
  expect(prompt).not.toContain("title: d/part.md");
  expect(prompt).toContain("title: d/part3.md");
});

test("assess tells which document was replaced, from either of the two", async () => {
  const dir = join(root, "assess-replaced");
  const docs = { [target]: decision, [DESIGN]: design };
  putDocs(dir, { ...docs, "d/new.md": replacing(`/${target}`) });
  const told = `${DESIGN} names ${target}, which was replaced: it leads to d/new.md now. d/new.md is in effect.`;
  for (const path of [target, "d/new.md"]) {
    const { prompt } = await assessed(dir, path, DESIGN);
    expect(prompt).toContain(told);
    expect(prompt).toContain(`d/new.md replaces ${target}, and is in effect`);
    expect(prompt.split("title: d/new.md")).toHaveLength(2);
  }
  // What replaced it was cancelled since: neither holds.
  putDocs(dir, { ...docs, "d/new.md": { ...replacing(`/${target}`), ...off } });
  expect((await assessed(dir, target, DESIGN)).askPerson).toBe(
    `d/new.md is retired: a person decides what that means for ${DESIGN}`,
  );
});

test("assess tells that a replacement was revoked since the review", async () => {
  const dir = join(root, "assess-revoked");
  const docs = { [target]: decision, "d/new.md": replacing(`/${target}`) };
  putDocs(dir, { ...docs, [DESIGN]: design });
  await seenRecords(dir);
  const seen = readFileSync(join(dir, DESIGN), "utf8");
  const revoked = { ...stamp(11), reason: "x" };
  putDocs(dir, { ...docs, "d/new.md": replacing(`/${target}`, { revoked }) });
  writeFileSync(join(dir, DESIGN), seen);
  const { shown, prompt } = await assessed(dir, target, DESIGN);
  expect(shown).toMatchObject([{ to: target, standing: "live" }]);
  expect(shown[0]?.since).toContain("target");
  expect(prompt).toContain(`what had replaced ${target} no longer does`);
});

test("assess follows no replacement for what only amends the document", async () => {
  const dir = join(root, "assess-amends");
  for (const recorded of [by, {}]) {
    putDocs(dir, {
      [target]: decision,
      "d/new.md": replacing(`/${target}`),
      "d/draft.md": { ...record, ...recorded, ...amends },
    });
    const { shown, askPerson } = await assessed(dir, target, "d/draft.md");
    expect(shown).toMatchObject([{ to: target, standing: "retired" }]);
    expect(askPerson).toContain(`${target} is retired`);
  }
});

test("assess shows every dependency through which it sees the document", async () => {
  const dir = join(root, "assess-both");
  putDocs(dir, {
    [target]: decision,
    "d/part.md": amender,
    "d/z.md": replacing("/d/part.md"),
    [DESIGN]: { ...design, depends_on: [`/${target}`, "/d/part.md"] },
  });
  const { shown, related } = await assessed(dir, "d/part.md", DESIGN);
  expect(shown.map((s) => [s.target, s.to])).toEqual([
    [target, target],
    ["d/part.md", "d/z.md"],
  ]);
  expect(related.map((r) => r.path)).toContain("d/z.md");
});

test("assess tells no standing past a document nothing is told of", async () => {
  const dir = join(root, "assess-untold");
  putDocs(dir, {
    [target]: { ...decision, superseded_by: ["/d/new.md"] },
    "d/new.md": replacing(`/${target}`),
    [DESIGN]: design,
  });
  const { shown, askPerson } = await assessed(dir, target, DESIGN);
  expect(shown).toMatchObject([{ standing: null, since: null }]);
  expect(askPerson).toContain(`${target}: `);
  // Not left out of a run without --all, though it is not known to need one.
  const { json } = await asked(["assess", target, "--bundle", dir]);
  expect(json.items).toMatchObject([{ path: DESIGN, askPerson }]);
});

test("assess leaves a dependency not in effect to a person, and asks no LLM", async () => {
  const dir = join(root, "assess-person");
  putDocs(dir, { [target]: { ...decision, ...off }, [DESIGN]: design });
  const args = ["assess", target, "--bundle", dir];
  // The command fails if it is run.
  const llm = ["--llm", "exit 3", "--by", "human:a"];
  const { code, json } = await asked([...args, ...llm]);
  expect(code).toBe(0);
  const askPerson = `${target} is retired: a person decides what that means for ${DESIGN}`;
  expect(json.items).toMatchObject([
    { path: DESIGN, askPerson, judgment: null, proposal: null },
  ]);
  const mcp = await tools(dir);
  const tool = await mcp.call("assess_context", { document: target });
  await mcp.close();
  expect(tool.json.items).toMatchObject([{ path: DESIGN, askPerson }]);
  expect(tool.json.items[0].content).toBeUndefined();
});

test("assess tells that the record of the dependent itself is of format 2", async () => {
  const dir = join(root, "assess-older");
  putDocs(dir, { [target]: decision });
  const text = `---\ntype: Task\ntitle: b\ndepends_on: /${target}\ngenerated: { by: "human:a", at: "2026-01-02T10:00:00+09:00" }\n---\n\n# b\n`;
  writeFileSync(join(dir, "d/b.md"), baselined(text, "d/b.md", V1));
  const { json } = await asked(["assess", target, "--bundle", dir]);
  expect(json.items).toHaveLength(1);
  expect(json.items[0].askPerson).toMatch(/^d\/b\.md: .*adaptrace migrate/);
});

test("assess lists a dependent without a record, for the LLM to judge", async () => {
  const dir = join(root, "assess-unrecorded");
  putDocs(dir, {
    [target]: decision,
    "d/b.md": { type: "Task", depends_on: `/${target}` },
  });
  const { json } = await asked(["assess", target, "--bundle", dir]);
  expect(json.items).toMatchObject([{ path: "d/b.md", askPerson: null }]);
  const { prompt } = await assessed(dir, target, "d/b.md");
  expect(prompt).toContain("d/b.md has no record of a review to compare from.");
});

test("assess tells no dependent unchanged that looks at the target another way too", async () => {
  const dir = join(root, "assess-ways");
  putDocs(dir, {
    [target]: decision,
    "d/a.md": amending(`/${target}`),
    [DESIGN]: { ...design, depends_on: ["/d/a.md", `/${target}`] },
  });
  await seenRecords(dir);
  // Reviewed against the target before that was amended.
  const file = join(dir, DESIGN);
  const text = readFileSync(file, "utf8");
  const before = text.replace(/ amended: \{[^}]*\},/, "");
  expect(before).not.toBe(text);
  writeFileSync(file, before);
  const git = (...a: string[]) => Bun.spawnSync(["git", "-C", dir, ...a]);
  git("init", "-q");
  git("add", "-A");
  git(
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example.com",
    "commit",
    "-qm",
    "x",
  );
  const { json } = await asked(["assess", "d/a.md", "--bundle", dir]);
  expect(json.items).toMatchObject([{ path: DESIGN, unchanged: false }]);
});

test("assess lists no dependent for another dependency that cannot be told", async () => {
  const dir = join(root, "assess-other");
  const both = { ...design, depends_on: [`/${target}`, "/d/b.md"] };
  const b = { ...record, ...by, depends_on: `/${target}` };
  putDocs(dir, { [target]: decision, "d/b.md": b, [DESIGN]: both });
  await seenRecords(dir);
  const file = join(dir, "d/b.md");
  const text = readFileSync(file, "utf8");
  writeFileSync(file, text.replace("---\n", "---\nfinalized: null\n"));
  const { json } = await asked(["assess", target, "--bundle", dir]);
  expect(json.items.map((i: { path: string }) => i.path)).toEqual(["d/b.md"]);
});

test("assess shows a document as its own replacement of it leaves it", async () => {
  const dir = join(root, "assess-own");
  putDocs(dir, {
    [target]: decision,
    "d/part.md": amender,
    "d/new.md": { ...replacing(`/${target}`), derived_from: `/${target}` },
  });
  const mcp = await tools(dir);
  const { json } = await mcp.call("assess_context", {
    document: target,
    all: true,
  });
  await mcp.close();
  const own = json.items.find((i: { path: string }) => i.path === "d/new.md");
  expect(own).toMatchObject({
    shown: [{ target, to: target, standing: "live" }],
    related: [
      {
        path: "d/part.md",
        standing: "live",
        content: expect.stringContaining("title: d/part.md"),
      },
    ],
  });
});

test("impact passes on a review asked for, and tells what rests on the untold", async () => {
  const dir = join(root, "impact-asked");
  const docs = {
    [target]: decision,
    "t/b.md": { ...record, ...by, depends_on: `/${target}` },
    "t/c.md": { ...record, ...by, depends_on: "/t/b.md" },
  };
  putDocs(dir, docs);
  await seenRecords(dir);
  const impact = async () =>
    (await asked(["impact", target, "--bundle", dir])).json;
  const needs = (json: {
    affected: { path: string; needsReview: boolean }[];
  }) => json.affected.map((a) => [a.path, a.needsReview]);
  const file = join(dir, "t/b.md");
  const text = readFileSync(file, "utf8");
  expect(needs(await impact())).toEqual([
    ["t/b.md", false],
    ["t/c.md", false],
  ]);
  const request = `review_requested: [{ by: "human:a", at: "2026-01-09T10:00:00+09:00", because: "/${target}" }]`;
  writeFileSync(file, text.replace("---\n", `---\n${request}\n`));
  expect(needs(await impact())).toEqual([
    ["t/b.md", true],
    ["t/c.md", true],
  ]);
  writeFileSync(file, text.replace("---\n", "---\nfinalized: null\n"));
  const { unknown } = await impact();
  expect(unknown.map((u: { path: string }) => u.path)).toEqual([
    "t/b.md",
    "t/c.md",
  ]);
});

test("estimate starts from what replaced a document the request names", async () => {
  const dir = join(root, "estimate");
  putDocs(dir, {
    [target]: decision,
    "d/new.md": {
      ...decision,
      supersedes: `/${target}`,
      ...fin({ supersedes: `/${target}` }),
    },
    [DESIGN]: design,
    "changes/two.md": { type: "Change Request", ...by, changes: `/${target}` },
  });
  const cli = await asked([
    ...["estimate", "--request", "changes/two.md", "--bundle", dir],
  ]);
  expect(cli.json.targets).toEqual(["d/new.md"]);
  const mcp = await tools(dir);
  const tool = await mcp.call("estimate_context", {
    request: "changes/two.md",
  });
  expect(tool.json.targets).toEqual(["d/new.md"]);
  await mcp.close();
});

test("a document whose phase cannot be told is told of, and satisfies nothing", async () => {
  const dir = join(root, "untold");
  putDocs(dir, {
    "r/need.md": { ...item, ...by },
    "changes/cr.md": { type: "Change Request", ...by, changes: "/r/need.md" },
    "d/bad.md": {
      ...decision,
      ...off,
      derived_from: "/r/need.md",
      satisfies: "/r/need.md",
      finalized: { by: "human:sato", at: "2026-12-24" },
    },
  });
  const mcp = await tools(dir);
  for (const [command, tool] of [
    ["coverage", "coverage"],
    ["list", "list_documents"],
    ["board", "board"],
    ["health", "health"],
    ["conflicts", "conflicts"],
  ] as const) {
    const cli = await asked([command, "--bundle", dir]);
    expect([command, cli.code, cli.err]).toEqual([
      ...[command, 0],
      expect.stringContaining("d/bad.md"),
    ]);
    const more = (await mcp.call(tool)).more;
    expect([tool, more]).toEqual([tool, expect.stringContaining("d/bad.md")]);
  }
  // Paths stay out of what the customer is given (ADR-025).
  for (const [audience, told] of [
    ["internal", true],
    ["customer", false],
  ] as const) {
    const { more } = await mcp.call("meeting_context", {
      requests: ["changes/cr.md"],
      audience,
    });
    expect([audience, more.includes("d/bad.md")]).toEqual([audience, told]);
  }
  const { json } = await asked(["coverage", "--bundle", dir]);
  expect(json.requirements).toMatchObject([
    { path: "r/need.md", coverage: "open" },
  ]);
  await mcp.close();
});
