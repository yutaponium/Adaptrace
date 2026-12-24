// The commands and the tools tell of the same documents, for the same reason,
// whatever changed in what they depend on (SC-003).
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/core/bundle";
import { buildGraph } from "../src/core/graph";
import { lastUpdated } from "../src/core/history";
import type { Against } from "../src/core/look";
import { assessContext } from "../src/llm/assess";
import { buildPrompt } from "../src/llm/llm";
import { asked, putDocs, tools } from "./ask";
import { seenRecords } from "./hashed";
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

test("assess gives what replaced or amends the document, and what differs", async () => {
  const dir = join(root, "assess");
  putDocs(dir, { [target]: decision, [DESIGN]: design, "d/part.md": amender });
  const { json } = await asked(["assess", target, "--all", "--bundle", dir]);
  expect(json.items).toMatchObject([
    { path: "d/part.md", related: [] },
    { path: DESIGN, related: [{ path: "d/part.md", relation: "amends" }] },
  ]);
  const bundle = await loadBundle(dir);
  const ctx = await assessContext(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    target,
    { all: true },
  );
  const one = ctx.items.find((i) => i.path === DESIGN);
  if (one === undefined) throw new Error("no item");
  const prompt = buildPrompt(ctx, {
    ...one,
    change: "",
    against: { ...(one.against as Against), since: ["amended"] },
  });
  expect(prompt).toContain("the documents that amend it");
  expect(prompt).toContain("d/part.md amends a part of what it depends on");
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
  const { json } = await asked(["coverage", "--bundle", dir]);
  expect(json.requirements).toMatchObject([
    { path: "r/need.md", coverage: "open" },
  ]);
  await mcp.close();
});
