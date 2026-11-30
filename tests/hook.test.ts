import { afterAll, expect, test } from "bun:test";
import {
  appendFile,
  chmod,
  cp,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// The hooks of the Claude Code plugin (ADR-060), run as Claude Code runs
// them: "pre" before the tool, then the check after it, with the tool call
// as JSON on stdin and CLAUDE_PROJECT_DIR set.
const SCRIPT = resolve("hooks/adaptrace-check.sh");
const CLI = resolve("src/cli.ts");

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
// The tools the script uses, without adaptrace.
const tools = join(dir, "tools");
await mkdir(tools);
for (const name of [
  "sh",
  "git",
  "grep",
  "sed",
  "tr",
  "head",
  "tail",
  "find",
  "rm",
  "mkdir",
  "cat",
  "cksum",
  "sort",
]) {
  const found = Bun.which(name);
  if (found !== null) await symlink(found, join(tools, name));
}

async function project(fixture: string | null): Promise<string> {
  const root = await mkdtemp(join(dir, "project-"));
  if (fixture !== null) {
    await cp(fixture, join(root, ".adaptrace"), { recursive: true });
  }
  return root;
}

let calls = 0;

// Runs the pre hook, then `act`, then the check, as for one tool call.
async function call(
  root: string,
  act: () => Promise<unknown>,
  env: Record<string, string> = {},
) {
  const input = JSON.stringify({
    session_id: "s",
    tool_use_id: `toolu_${++calls}`,
    tool_name: "Write",
  });
  // Not the developer's own ADAPTRACE_HOOK, and no git repository around
  // the temporary project.
  const { ADAPTRACE_HOOK: _, ...base } = process.env;
  const spawn = (args: string[]) =>
    Bun.spawn(["sh", SCRIPT, ...args], {
      stdin: new Blob([input]),
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...base,
        PATH: `${bin}:${process.env.PATH}`,
        CLAUDE_PROJECT_DIR: root,
        CLAUDE_PLUGIN_DATA: join(dir, "data"),
        GIT_CEILING_DIRECTORIES: dir,
        ...env,
      },
    });
  expect(await spawn(["pre"]).exited).toBe(0);
  await act();
  const proc = spawn([]);
  const code = await proc.exited;
  return { code, stderr: await new Response(proc.stderr).text() };
}

const nothing = async () => {};

test("a change to the bundle with problems is reported to Claude", async () => {
  const root = await project("tests/fixtures/strict");
  const write = () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "x.md"),
      "---\ntype: Task\ntitle: X\n---\n",
    );
  const result = await call(root, write);
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("[missing-recommended]");
  expect(result.stderr).toContain("ask the user for the value");
  // Off by the settings' env.
  expect((await call(root, write, { ADAPTRACE_HOOK: "off" })).code).toBe(0);
  // A file removed from the bundle counts too.
  const removed = await call(root, () =>
    rm(join(root, ".adaptrace", "tasks", "x.md")),
  );
  expect(removed.code).toBe(2);
});

test("a change in the same instant as the mark is still seen", async () => {
  // No wait between the mark and the write: file times would miss it.
  const root = await project("tests/fixtures/strict");
  for (let i = 0; i < 5; i++) {
    const result = await call(root, () =>
      appendFile(join(root, ".adaptrace", "tasks", "no-owner.md"), "\n"),
    );
    expect(result.code).toBe(2);
  }
});

test("a bundle without problems passes", async () => {
  const root = await project("tests/fixtures/strict");
  for (const name of ["no-owner", "quoted"]) {
    await rm(join(root, ".adaptrace", "tasks", `${name}.md`));
  }
  const edit = () =>
    appendFile(join(root, ".adaptrace", "tasks", "complete.md"), "\nmore\n");
  expect(await call(root, edit)).toEqual({ code: 0, stderr: "" });
});

test("calls that leave the bundle as it is, and projects without one, are left alone", async () => {
  const root = await project("tests/fixtures/strict");
  // Reading, or writing elsewhere, even under another .adaptrace/.
  expect(await call(root, nothing)).toEqual({ code: 0, stderr: "" });
  const other = join(root, "examples", ".adaptrace");
  expect(
    await call(root, async () => {
      await mkdir(other, { recursive: true });
      await writeFile(join(other, "a.md"), "x");
    }),
  ).toEqual({ code: 0, stderr: "" });
  const empty = await project(null);
  expect(await call(empty, () => writeFile(join(empty, "a.md"), "x"))).toEqual({
    code: 0,
    stderr: "",
  });
});

test("a session started in a subdirectory checks the bundle at the git root", async () => {
  const root = await project("tests/fixtures/strict");
  const git = Bun.spawnSync(["git", "init", "-q", root]);
  expect(git.exitCode).toBe(0);
  const sub = join(root, "docs");
  await mkdir(sub);
  const write = () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "y.md"),
      "---\ntype: Task\ntitle: Y\n---\n",
    );
  expect((await call(sub, write, { GIT_CEILING_DIRECTORIES: "" })).code).toBe(
    2,
  );
});

test("when adaptrace cannot check, the user is told, not Claude", async () => {
  const root = await project("tests/fixtures/strict");
  const result = await call(
    root,
    () => appendFile(join(root, ".adaptrace", "index.md"), "\n"),
    { PATH: tools },
  );
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("could not check");
});
