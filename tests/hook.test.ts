import { afterAll, expect, test } from "bun:test";
import {
  appendFile,
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hashRecords } from "./hashed";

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
  "mv",
  "cut",
  "id",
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
  afterPre?: (mark: string) => Promise<unknown>,
  extra: Record<string, string> = {},
) {
  const id = `toolu_${++calls}`;
  const input = JSON.stringify({
    session_id: `s${root.length}${root.slice(-6)}`,
    tool_use_id: id,
    tool_name: "Write",
    ...extra,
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
  await afterPre?.(join(dir, "data", "adaptrace-marks", id));
  await act();
  const proc = spawn([]);
  const code = await proc.exited;
  return {
    code,
    stdout: await new Response(proc.stdout).text(),
    stderr: await new Response(proc.stderr).text(),
  };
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

test("the advice fits the problems found, and is given whole once a session", async () => {
  const root = await project("tests/fixtures/strict");
  const file = join(root, ".adaptrace", "tasks", "x.md");
  const first = await call(root, () =>
    writeFile(file, "---\ntype: Task\ntitle: X\n---\n"),
  );
  expect(first.code).toBe(2);
  expect(first.stderr).toContain("do not add status: draft to silence it");
  // No advice for problems that were not found.
  expect(first.stderr).not.toContain("unknown-hash-method");
  expect(first.stderr).not.toContain("Do not edit log.md");
  // Later reports in the same session give it in one sentence.
  const second = await call(root, () => appendFile(file, "\n"));
  expect(second.code).toBe(2);
  expect(second.stderr).not.toContain("do not add status: draft to silence it");
  expect(second.stderr).toContain(
    "For missing-recommended, ask the user for the value instead of guessing it",
  );
  expect(second.stderr).toContain("[missing-recommended]");
  // The rules are in every report.
  expect(second.stderr).toContain(
    "run it with --write only after the user approves",
  );
  expect(second.stderr.length).toBeLessThan(first.stderr.length);
  // A subagent has a context of its own: it gets the whole advice.
  const sub = await call(root, () => appendFile(file, "\n"), {}, undefined, {
    agent_id: "agent-1",
  });
  expect(sub.stderr).toContain("do not add status: draft to silence it");
});

test("after the context is compacted, the advice is given whole again", async () => {
  const root = await project("tests/fixtures/strict");
  const file = join(root, ".adaptrace", "tasks", "x.md");
  const write = () => writeFile(file, "---\ntype: Task\ntitle: X\n---\n");
  expect((await call(root, write)).stderr).toContain(
    "do not add status: draft to silence it",
  );
  const later = await call(root, () => appendFile(file, "\n"));
  expect(later.stderr).not.toContain("do not add status: draft to silence it");
  // SessionStart with source compact, in the same session.
  const { ADAPTRACE_HOOK: _, ...base } = process.env;
  const reset = Bun.spawn(["sh", SCRIPT, "reset"], {
    stdin: new Blob([
      JSON.stringify({
        session_id: `s${root.length}${root.slice(-6)}`,
        source: "compact",
      }),
    ]),
    env: {
      ...base,
      CLAUDE_PROJECT_DIR: root,
      CLAUDE_PLUGIN_DATA: join(dir, "data"),
      GIT_CEILING_DIRECTORIES: dir,
    },
  });
  expect(await reset.exited).toBe(0);
  const again = await call(root, () => appendFile(file, "\n"));
  expect(again.stderr).toContain("do not add status: draft to silence it");
});

test("an occurred_at with only a date may stay, whatever the code", async () => {
  const root = await project("tests/fixtures/strict");
  const result = await call(root, () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "m.md"),
      "---\ntype: Meeting\ntitle: M\noccurred_at: 2026-12-01\n---\n",
    ),
  );
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("do not make up a time");
});

test("a malformed occurred_at gets no advice that it may stay", async () => {
  const root = await project("tests/fixtures/strict");
  const result = await call(root, () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "m.md"),
      "---\ntype: Meeting\ntitle: M\noccurred_at: 2026-12-01T10:00\nparticipants: [a]\n---\n",
    ),
  );
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("occurred_at");
  expect(result.stderr).not.toContain("do not make up a time");
});

test("a document without frontmatter gets the advice to create it with new", async () => {
  const root = await project("tests/fixtures/strict");
  const result = await call(root, () =>
    writeFile(join(root, ".adaptrace", "tasks", "y.md"), "# Y\n"),
  );
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("[frontmatter]");
  // It may be an existing document broken by a hand edit: not created again.
  expect(result.stderr).toContain("repair its YAML as it was");
  // A new one written by hand gets the procedure of new.
  expect(result.stderr).toContain(
    "overwriting or editing an existing document does not count",
  );
});

test("migrate is advised for an older adaptrace.yml, not for a newer one", async () => {
  const write = (root: string) => () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "x.md"),
      "---\ntype: Task\ntitle: X\n---\n",
    );
  const older = await project("tests/fixtures/strict");
  await writeFile(join(older, ".adaptrace", "adaptrace.yml"), "format: 1\n");
  const old = await call(older, write(older));
  expect(old.code).toBe(2);
  expect(old.stderr).toContain("who runs adaptrace migrate");
  const newer = await project("tests/fixtures/strict");
  await writeFile(join(newer, ".adaptrace", "adaptrace.yml"), "format: 99\n");
  const result = await call(newer, write(newer));
  expect(result.code).toBe(2);
  expect(result.stderr).not.toContain("who runs adaptrace migrate");
  expect(result.stderr).toContain("tell the user what its message says");
});

test("a bundle without adaptrace.yml gets the advice to leave it to migrate", async () => {
  const root = await project("tests/fixtures/strict");
  await rm(join(root, ".adaptrace", "adaptrace.yml"));
  const result = await call(root, () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "x.md"),
      "---\ntype: Task\ntitle: X\n---\n",
    ),
  );
  expect(result.code).toBe(2);
  expect(result.stderr).toContain("who runs adaptrace migrate");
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

test("a change is checked once, even when calls at the same time see it", async () => {
  const root = await project("tests/fixtures/strict");
  const touch = () =>
    appendFile(join(root, ".adaptrace", "tasks", "no-owner.md"), "\n");
  expect((await call(root, touch)).code).toBe(2);
  // Another call that saw the same change: already checked.
  const again = await call(root, nothing, {}, async (mark) => {
    await writeFile(mark, "before the change");
  });
  expect(again.code).toBe(0);
});

test("a bundle without problems passes", async () => {
  const root = await project("tests/fixtures/strict");
  for (const name of ["no-owner", "quoted"]) {
    await rm(join(root, ".adaptrace", "tasks", `${name}.md`));
  }
  // Records with the hash of their content: one without fails --strict
  // (v3.0.0).
  await hashRecords(join(root, ".adaptrace"));
  // A change of the state, not of the content: no record is needed.
  const file = join(root, ".adaptrace", "tasks", "complete.md");
  const edit = async () =>
    writeFile(
      file,
      (await readFile(file, "utf8")).replace(
        "work_state: to_do",
        "work_state: done",
      ),
    );
  expect(await call(root, edit)).toEqual({ code: 0, stdout: "", stderr: "" });
});

test("calls that leave the bundle as it is, and projects without one, are left alone", async () => {
  const root = await project("tests/fixtures/strict");
  // Reading, or writing elsewhere, even under another .adaptrace/.
  expect(await call(root, nothing)).toEqual({
    code: 0,
    stdout: "",
    stderr: "",
  });
  const other = join(root, "examples", ".adaptrace");
  expect(
    await call(root, async () => {
      await mkdir(other, { recursive: true });
      await writeFile(join(other, "a.md"), "x");
    }),
  ).toEqual({ code: 0, stdout: "", stderr: "" });
  // The body of a document `adaptrace new` has not created yet (ADR-110).
  expect(
    await call(root, () =>
      writeFile(join(root, ".adaptrace", "tasks", "x.md.body"), "# X\n"),
    ),
  ).toEqual({ code: 0, stdout: "", stderr: "" });
  const empty = await project(null);
  expect(await call(empty, () => writeFile(join(empty, "a.md"), "x"))).toEqual({
    code: 0,
    stdout: "",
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

test("when adaptrace cannot check, the user is told once, not Claude", async () => {
  const root = await project("tests/fixtures/strict");
  const touch = () => appendFile(join(root, ".adaptrace", "index.md"), "\n");
  const first = await call(root, touch, { PATH: tools });
  expect(first.code).toBe(0);
  expect(first.stderr).toBe("");
  expect(JSON.parse(first.stdout).systemMessage).toContain(
    "could not check .adaptrace/",
  );
  // Once a session.
  expect((await call(root, touch, { PATH: tools })).stdout).toBe("");
});

test("a pre hook stopped by its time limit is told to the user", async () => {
  const root = await project("tests/fixtures/strict");
  const result = await call(
    root,
    () => appendFile(join(root, ".adaptrace", "index.md"), "\n"),
    {},
    async (mark) => {
      // Only the half-written mark is left.
      await rm(mark);
      await writeFile(`${mark}.tmp`, "");
    },
  );
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout).systemMessage).toContain("took too long");
});

test("a bundle behind a symbolic link is checked, and an empty mark is not a change", async () => {
  const real = await project("tests/fixtures/strict");
  const root = await mkdtemp(join(dir, "project-"));
  await symlink(join(real, ".adaptrace"), join(root, ".adaptrace"));
  const write = () =>
    writeFile(
      join(root, ".adaptrace", "tasks", "z.md"),
      "---\ntype: Task\ntitle: Z\n---\n",
    );
  expect((await call(root, write)).code).toBe(2);
  // A pre hook that wrote nothing (stopped by its time limit).
  const empty = await call(root, nothing, {}, async (mark) => {
    await writeFile(mark, "");
  });
  expect(empty.code).toBe(0);
});
