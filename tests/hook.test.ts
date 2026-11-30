import { afterAll, expect, test } from "bun:test";
import { chmod, cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// The PostToolUse hook of the Claude Code plugin (ADR-060), run as Claude
// Code runs it: the tool call as JSON on stdin, CLAUDE_PROJECT_DIR set.
const SCRIPT = resolve("hooks/adaptrace-check.sh");
const CLI = resolve("src/cli.ts");
const jq = Bun.which("jq");
const hasJq = jq !== null;

const dir = await mkdtemp(join(tmpdir(), "adaptrace-hook-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const bin = join(dir, "bin");
await mkdir(bin);
// adaptrace on PATH, as the plugin expects.
await writeFile(
  join(bin, "adaptrace"),
  `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`,
);
await chmod(join(bin, "adaptrace"), 0o755);

async function project(fixture: string | null): Promise<string> {
  const root = await mkdtemp(join(dir, "project-"));
  if (fixture !== null) {
    await cp(fixture, join(root, ".adaptrace"), { recursive: true });
  }
  return root;
}

async function run(root: string, input: unknown, env: object = {}) {
  const proc = Bun.spawn(["sh", SCRIPT], {
    stdin: new Blob([JSON.stringify(input)]),
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      CLAUDE_PROJECT_DIR: root,
      ...env,
    },
  });
  const code = await proc.exited;
  return { code, stderr: await new Response(proc.stderr).text() };
}

test.skipIf(!hasJq)(
  "a write to the project's bundle with problems is reported to Claude",
  async () => {
    const root = await project("tests/fixtures/strict");
    const write = {
      tool_input: { file_path: `${root}/.adaptrace/tasks/x.md` },
    };
    const result = await run(root, write);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("[missing-recommended]");
    expect(result.stderr).toContain("ask the user for the value");
    // Off by the settings' env.
    expect((await run(root, write, { ADAPTRACE_HOOK: "off" })).code).toBe(0);
  },
);

test.skipIf(!hasJq)("a bundle without problems passes", async () => {
  const root = await project("tests/fixtures/strict");
  for (const name of ["no-owner", "quoted"]) {
    await rm(join(root, ".adaptrace", "tasks", `${name}.md`));
  }
  const write = { tool_input: { file_path: `${root}/.adaptrace/x.md` } };
  expect(await run(root, write)).toEqual({ code: 0, stderr: "" });
});

test.skipIf(!hasJq)(
  "other files, other bundles, reads and projects without a bundle are left alone",
  async () => {
    const root = await project("tests/fixtures/strict");
    for (const input of [
      { tool_input: { file_path: `${root}/src/a.ts`, content: ".adaptrace/" } },
      { tool_input: { file_path: `${root}/examples/x/.adaptrace/a.md` } },
      { tool_input: { command: "cat .adaptrace/index.md" } },
      { tool_input: { command: "grep -r owner .adaptrace/" } },
    ]) {
      expect(await run(root, input)).toEqual({ code: 0, stderr: "" });
    }
    expect(
      (await run(root, { tool_input: { command: "cat > .adaptrace/t.md" } }))
        .code,
    ).toBe(2);
    const empty = await project(null);
    const write = { tool_input: { file_path: `${empty}/.adaptrace/a.md` } };
    expect(await run(empty, write)).toEqual({ code: 0, stderr: "" });
  },
);

test.skipIf(!hasJq)(
  "when adaptrace cannot check, the user is told, not Claude",
  async () => {
    const root = await project("tests/fixtures/strict");
    const write = { tool_input: { file_path: `${root}/.adaptrace/a.md` } };
    // jq, but no adaptrace.
    const path = `${dirname(jq ?? "/usr/bin/jq")}:/usr/bin:/bin`;
    const result = await run(root, write, { PATH: path });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("could not check");
  },
);
