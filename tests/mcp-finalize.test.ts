// The MCP tools propose_finalize and propose_revoke propose what the CLI's
// finalize and revoke write, and write nothing (ADR-138, FR-026).
import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadBundle } from "../src/core/bundle";
import { inTools, toolCommand } from "../src/mcp/words";
import { asked, tools } from "./ask";
import { all, kit, phaseIn, read } from "./settled";
import { fin, item, record, stamp } from "./states";

const { bundleOf } = kit("mcp-finalize");
const by = "human:sato";
const DOCS = {
  "d/old.md": { ...record, ...fin(), depends_on: "/d/item.md" },
  "d/item.md": item,
  "d/user.md": { ...item, depends_on: "/d/old.md" },
  "d/minutes.md": { type: "Meeting", ...fin() },
  "d/t.md": { ...record, supersedes: "/d/old.md" },
};
const GIVEN = {
  decision_state: "accepted",
  agreed_by: "human:tanaka",
  agreed_at: "2026-01-02",
  basis: "/d/minutes.md",
};
const untimed = (v: unknown) =>
  JSON.parse(
    JSON.stringify(v).replace(/\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)/g, "T"),
  );

// The tool gives what the CLI's preview does, and the files the CLI writes,
// the document itself first.
async function same(
  dir: string,
  tool: string,
  given: Record<string, unknown>,
  command: string[],
) {
  const before = all(dir);
  const { call, close } = await tools(dir);
  const got = await call(tool, { path: "d/t.md", by, ...given });
  await close();
  expect(got.isError).toBe(false);
  const args = [...command, "--by", by, "--bundle", dir];
  const preview = await asked(args);
  expect(all(dir)).toEqual(before);
  const { files, resolvedIssues, ...rest } = got.json;
  const { readSha256, ...shown } = preview.json;
  expect(readSha256).toBeString();
  expect(resolvedIssues).toBeArray();
  // The CLI's words apart, which mcp-words.test.ts looks at.
  expect(untimed({ ...rest, confirm: rest.confirm.length })).toEqual(
    untimed({ ...shown, confirm: shown.confirm.length }),
  );
  expect(rest.written).toBe(false);
  expect(files.map((f: { path: string }) => f.path)).toEqual([
    "d/t.md",
    ...shown.copies.map((c: { path: string }) => c.path),
  ]);
  expect((await asked([...args, "--write"])).code).toBe(0);
  for (const { path, content } of files) {
    expect(untimed(content)).toBe(untimed(read(dir, path)));
  }
  return { files, json: rest };
}

test("propose_finalize and propose_revoke propose what the CLI writes", async () => {
  const dir = await bundleOf(DOCS);
  const made = await same(dir, "propose_finalize", GIVEN, [
    ...["finalize", "d/t.md", "--decision-state", "accepted"],
    ...["--agreed-by", "human:tanaka", "--agreed-at", "2026-01-02"],
    ...["--basis", "/d/minutes.md"],
  ]);
  expect(made.files).toHaveLength(2);
  expect(made.json.effects.retired).toMatchObject([{ path: "d/old.md" }]);
  expect(made.json.leftOut).toMatchObject([{ dependency: "d/item.md" }]);
  const back = await same(dir, "propose_revoke", { reason: "a mistake" }, [
    ...["revoke", "d/t.md", "--reason", "a mistake"],
  ]);
  expect(back.files).toHaveLength(2);
  expect(back.json.effects.restored).toMatchObject([{ path: "d/old.md" }]);
});

test("the files written in their order leave what the CLI leaves", async () => {
  const dir = await bundleOf(DOCS);
  const { call, close } = await tools(dir);
  const { json } = await call("propose_finalize", {
    path: "d/t.md",
    by,
    decision_state: "accepted",
  });
  await close();
  // The first alone is in effect already.
  const [first, second] = json.files;
  writeFileSync(join(dir, first.path), first.content);
  expect(await phaseIn(dir, "d/old.md")).toBe("superseded");
  writeFileSync(join(dir, second.path), second.content);
  expect((await loadBundle(dir)).concepts.size).toBe(5);
  const { code, json: issues } = await asked(["validate", dir]);
  expect([code, issues]).toEqual([0, []]);
});

test("what the CLI refuses is refused, in the tools' words", async () => {
  const dir = await bundleOf(DOCS);
  const before = all(dir);
  const { call, close } = await tools(dir);
  const cases: [string, Record<string, unknown>, string, RegExp][] = [
    ["propose_finalize", {}, "usage", /give decision_state: what was decided/],
    ["propose_finalize", { path: "d/no.md" }, "usage", /is not a document/],
    ["propose_finalize", { path: "d/item.md" }, "phase-not-allowed", /item/],
    [
      "propose_finalize",
      { decision_state: "deferred" },
      "decision-not-final",
      /propose_update|propose_document|decision_state/,
    ],
    ["propose_revoke", { reason: " " }, "usage", /^reason must not be empty/],
    ["propose_revoke", { reason: "a\nb" }, "usage", /^reason must be one line/],
    ["propose_revoke", { reason: "x" }, "phase-not-allowed", /never finalized/],
  ];
  for (const [tool, given, code, says] of cases) {
    const r = await call(tool, { path: "d/t.md", by, ...given });
    expect(r.isError).toBe(true);
    expect(r.json.refused[0].code).toBe(code);
    expect(r.text).toMatch(says);
    expect(r.text).not.toMatch(/(?<![\w-])--[a-z]|(?<!CLI's )adaptrace [a-z]/);
  }
  expect((await call("propose_revoke", { path: "d/t.md", by })).isError).toBe(
    true,
  );
  // Gone, as no document is replaced by it (ADR-138).
  expect(
    (await call("propose_supersede", { old: "a", new: "b" })).text,
  ).toMatch(/not found/);
  await close();
  expect(all(dir)).toEqual(before);
});

test("a later replacement is told to be revoked first, as the tool to call", async () => {
  const dir = await bundleOf({
    "d/t.md": { ...record, ...fin() },
    "d/next.md": {
      ...record,
      ...fin({ supersedes: "/d/t.md" }),
      supersedes: "/d/t.md",
    },
  });
  const { call, close } = await tools(dir);
  const r = await call("propose_revoke", { path: "d/t.md", by, reason: "x" });
  await close();
  expect(r.isError).toBe(true);
  expect(JSON.stringify(r.json)).toContain("propose_revoke with path");
  expect(JSON.stringify(r.json)).not.toContain("adaptrace revoke");
});

test("what is to be done before finalize is told as the tool to call", async () => {
  const dir = await bundleOf({
    "d/old.md": { ...record, ...fin() },
    "d/mid.md": {
      ...record,
      ...fin({ supersedes: "/d/old.md" }),
      supersedes: "/d/old.md",
    },
    "d/t.md": { ...record, supersedes: "/d/old.md" },
    "d/r.md": {
      ...record,
      review_requested: [{ ...stamp(3), because: "/d/mid.md" }],
    },
  });
  const { call, close } = await tools(dir);
  const given = { by, decision_state: "accepted" };
  const told = [
    await call("propose_finalize", { path: "d/t.md", ...given }),
    await call("propose_finalize", { path: "d/r.md", ...given }),
  ].map((r) => r.text);
  await close();
  expect(told[0]).toContain(
    'propose_link with path: "d/t.md", remove: [{ key: "supersedes", to: "/d/old.md" }], add: [{ key: "supersedes", to: "/d/mid.md" }] and by; if not',
  );
  expect(told[1]).toContain(
    'record that with propose_review with path: "d/r.md" and by (and meaningChanged: true when',
  );
  for (const text of told) expect(text).not.toContain(dir);
});

test("the reason a person gives is shown as it is written", async () => {
  const dir = await bundleOf({ "d/t.md": { ...record, ...fin() } });
  const reason = "someone had run finalize by mistake with --files";
  const { call, close } = await tools(dir);
  const { json } = await call("propose_revoke", { path: "d/t.md", by, reason });
  await close();
  expect(json.revoked.reason).toBe(reason);
  expect(json.files[0].content).toContain(reason);
});

test("the commands of finalize and revoke are told as the tools", () => {
  const root = "--by <you> --bundle /b";
  expect(
    toolCommand(`adaptrace revoke 'd/a b.md' --reason <why> ${root}`),
  ).toBe('propose_revoke with path: "d/a b.md", reason and by');
  expect(toolCommand(`adaptrace finalize d/a.md ${root}`)).toBe(
    'propose_finalize with path: "d/a.md" and by',
  );
  expect(
    toolCommand(`adaptrace finalize d/a.md --decision-state <state> ${root}`),
  ).toBe('propose_finalize with path: "d/a.md", decision_state and by');
  expect(
    toolCommand(
      `adaptrace review d/a.md --ack /d/b.md --ack '/d/c d.md' --files ${root}`,
    ),
  ).toBe(
    'propose_review with path: "d/a.md", ack: ["/d/b.md", "/d/c d.md"], files: true and by',
  );
  expect(
    inTools(`run adaptrace revoke d/a.md --reason <why> ${root}. Then`),
  ).toBe('run propose_revoke with path: "d/a.md", reason and by. Then');
  expect(
    toolCommand(
      `adaptrace link d/a.md --remove depends_on=/b.md --remove depends_on=/c.md ${root}`,
    ),
  ).toBe(
    'propose_link with path: "d/a.md", remove: [{ key: "depends_on", to: "/b.md" }, { key: "depends_on", to: "/c.md" }] and by',
  );
  // The bundle as mcp was given it.
  for (const at of ["..", "../..", ".", "/a/b.", "'/a b'"]) {
    const command = `adaptrace revoke d/a.md --reason <why> --by <you> --bundle ${at}`;
    const tool = 'propose_revoke with path: "d/a.md", reason and by';
    expect(toolCommand(command)).toBe(tool);
    if (at !== "/a/b.")
      expect(inTools(`${command}; if not`)).toBe(`${tool}; if not`);
  }
  expect(inTools("fix it, then run finalize again")).toBe(
    "fix it, then call propose_finalize again",
  );
  expect(inTools("it is finalized with adaptrace finalize")).toBe(
    "it is finalized with propose_finalize",
  );
});
