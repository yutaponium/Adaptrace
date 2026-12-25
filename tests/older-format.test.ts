// A bundle not migrated to this format: read by its rules, every decision
// would pass for a draft, so only what reads no phase and no record works, and
// all else tells to migrate (R6, FR-026).
import { afterAll, expect, test } from "bun:test";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COMMANDS } from "../src/cli";
import { asked, tools } from "./ask";

const root = mkdtempSync(join(tmpdir(), "adaptrace-older-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const DOC = "tasks/login.md";
const CR = "change-requests/cr-1.md";
const AT = ["--by", "human:sato"];
function bundle(config: string | null): string {
  const dir = mkdtempSync(join(root, "b-"));
  cpSync("tests/fixtures/migrate-3/ok", dir, { recursive: true });
  if (config === null) rmSync(join(dir, "adaptrace.yml"));
  else writeFileSync(join(dir, "adaptrace.yml"), config);
  return dir;
}

// Each command as it is run in the bundle at `dir`.
const REFUSED: Record<string, (dir: string) => string[]> = {
  validate: (d) => [d],
  graph: (d) => [d],
  stale: (d) => [d],
  health: (d) => [d],
  conflicts: (d) => [d],
  coverage: (d) => [d],
  list: (d) => [d],
  board: (d) => [d],
  sync: (d) => [d, "--backlog", join(d, "none")],
  impact: (d) => [DOC, "--bundle", d],
  show: (d) => [DOC, "--bundle", d],
  body: (d) => [DOC, "--bundle", d],
  progress: (d) => [CR, "--bundle", d],
  estimate: (d) => [DOC, "--bundle", d],
  assess: (d) => [DOC, "--bundle", d],
  meeting: (d) => [CR, "--bundle", d],
  extract: (d) => ["README.md", "--bundle", d, "--llm", "false"],
  review: (d) => [DOC, "--bundle", d, ...AT],
  stamp: (d) => [DOC, "--bundle", d, ...AT],
  set: (d) => [DOC, "--set", "owner=sato", "--bundle", d, ...AT],
  link: (d) => [DOC, "--add", `depends_on=${CR}`, "--bundle", d, ...AT],
  decide: (d) => [
    ...[CR, "--decision-state", "approved"],
    ...["--bundle", d, ...AT],
  ],
  finalize: (d) => [DOC, "--bundle", d, ...AT],
  revoke: (d) => [DOC, "--reason", "x", "--bundle", d, ...AT],
  supersede: (d) => [DOC, CR, "--bundle", d, ...AT],
  new: (d) => ["tasks/x.md", "--type", "Task", "--title", "x", "--bundle", d],
  index: (d) => [DOC, "--bundle", d],
  log: (d) => ["--label", "x", "--message", "x", "--bundle", d],
  config: (d) => ["--set", "timezone=UTC", "--bundle", d],
};
// info, today, unrecorded and init read no phase and no record; migrate is
// what brings it to this format, and mcp opens no bundle by itself.
const WORKS = ["info", "today", "unrecorded", "init", "migrate", "mcp"];

test("every command is in one of the two lists", () => {
  expect([...Object.keys(REFUSED), ...WORKS].sort()).toEqual(
    COMMANDS.map((c) => c.name).sort(),
  );
});

test.each([
  ["format: 2\n", "older-format"],
  ["format: 1\n", "older-format"],
  [null, "no-config"],
])(
  "a bundle with %j is refused as %s, and nothing is written",
  async (config, code) => {
    const dir = bundle(config);
    const contents = () =>
      readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => readFileSync(join(e.parentPath, e.name), "utf8"));
    const before = contents();
    const wrong: unknown[] = [];
    for (const [command, args] of Object.entries(REFUSED)) {
      const a = await asked([command, ...args(dir)]);
      const refused = a.json?.refused?.[0];
      if (
        a.code !== 1 ||
        refused?.code !== code ||
        refused?.action !== "migrate-bundle" ||
        !refused?.command?.startsWith("adaptrace migrate ")
      ) {
        wrong.push([command, a.code, a.json ?? a.err]);
      }
    }
    expect(wrong).toEqual([]);
    const server = await tools(dir);
    for (const [name, args] of [
      ["validate", {}],
      ["list_documents", {}],
      ["read_document", { path: DOC }],
      ["graph", {}],
      ["stale", {}],
      ["health", {}],
      ["conflicts", {}],
      ["coverage", {}],
      ["impact", { document: DOC }],
      ["progress", { request: CR }],
      ["propose_review", { path: DOC, by: "human:sato" }],
      ["propose_stamp", { paths: [DOC], by: "human:sato" }],
      ["propose_update", { path: DOC, set: { owner: "x" }, by: "human:sato" }],
    ] as const) {
      const r = await server.call(name, args);
      expect([name, r.isError, r.json.refused?.[0]?.code]).toEqual([
        name,
        true,
        code,
      ]);
    }
    await server.close();
    expect(contents()).toEqual(before);
  },
);

test("info, today, unrecorded and migrate work in it", async () => {
  const dir = bundle("format: 2\n");
  const info = await asked(["info", dir]);
  expect([info.code, info.json.bundle.config]).toEqual([0, "older"]);
  expect(
    (await asked(["today", "--timezone", "UTC", "--bundle", dir])).code,
  ).toBe(0);
  expect((await asked(["unrecorded", dir, "--root", dir])).code).toBe(0);
  const plan = await asked(["migrate", dir, "--no-git"]);
  expect([plan.code, plan.json.from, plan.json.to]).toEqual([0, 2, 3]);
});
