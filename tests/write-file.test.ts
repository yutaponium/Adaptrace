// A file is replaced whole or not at all (FR-023, FR-024 of
// specs/003-lifecycle-core).
import { afterEach, expect, test } from "bun:test";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applySync, type SyncPlan } from "../src/backlog/backlog";
import { writeChanges } from "../src/cli/shared";
import { keepAccess, replaceFile, retryBusy } from "../src/core/write-file";

const dirs: string[] = [];

afterEach(async () => {
  for (const d of dirs.splice(0)) {
    await chmod(join(d, "locked"), 0o755).catch(() => {});
    await rm(d, { recursive: true, force: true });
  }
});

async function folder() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-write-file-"));
  dirs.push(dir);
  return dir;
}

// Permissions do not stop root, nor work this way on Windows.
const permissions = process.platform !== "win32" && process.getuid?.() !== 0;

test("replaces the content, and leaves no other file", async () => {
  const dir = await folder();
  const file = join(dir, "a.md");
  await writeFile(file, "a longer text than the new one\n");
  await replaceFile(file, "a longer text than the new one\n", "新しい内容\n");
  expect(await readFile(file, "utf8")).toBe("新しい内容\n");
  expect(await readdir(dir)).toEqual(["a.md"]);
});

test("another file takes its place, so the old one is never cut short", async () => {
  const dir = await folder();
  const file = join(dir, "a.md");
  await writeFile(file, "old\n");
  const before = (await stat(file)).ino;
  await replaceFile(file, "old\n", "new\n");
  expect((await stat(file)).ino).not.toBe(before);
});

test("a replacement that fails removes the temporary file", async () => {
  const dir = await folder();
  // A directory cannot be replaced by a file: the last step fails.
  const target = join(dir, "a.md");
  await mkdir(target);
  await writeFile(join(target, "inside"), "kept");
  await expect(replaceFile(target, "old\n", "new\n")).rejects.toThrow();
  expect(await readdir(dir)).toEqual(["a.md"]);
  expect(await readFile(join(target, "inside"), "utf8")).toBe("kept");
});

test.if(permissions)("a directory not writable keeps the file", async () => {
  const dir = await folder();
  const locked = join(dir, "locked");
  await mkdir(locked);
  await writeFile(join(locked, "a.md"), "old\n");
  await chmod(locked, 0o555);
  await expect(
    replaceFile(join(locked, "a.md"), "old\n", "new\n"),
  ).rejects.toThrow();
  expect(await readFile(join(locked, "a.md"), "utf8")).toBe("old\n");
  expect(await readdir(locked)).toEqual(["a.md"]);
});

test.if(permissions)("a read-only file is not replaced", async () => {
  const dir = await folder();
  const file = join(dir, "a.md");
  await writeFile(file, "old\n");
  await chmod(file, 0o444);
  await expect(replaceFile(file, "old\n", "new\n")).rejects.toThrow("EACCES");
  expect(await readFile(file, "utf8")).toBe("old\n");
});

test.if(process.platform !== "win32")("keeps the permissions", async () => {
  const dir = await folder();
  const file = join(dir, "a.md");
  await writeFile(file, "old\n");
  for (const mode of [0o600, 0o666, 0o755]) {
    await writeFile(file, "old\n");
    await chmod(file, mode);
    await replaceFile(file, "old\n", "new\n");
    expect((await stat(file)).mode & 0o777).toBe(mode);
  }
});

test("replaces what a symbolic link points to, and keeps the link", async () => {
  const dir = await folder();
  await mkdir(join(dir, "real"));
  await writeFile(join(dir, "real", "a.yml"), "old\n");
  const link = join(dir, "a.yml");
  await symlink(join("real", "a.yml"), link);
  await replaceFile(link, "old\n", "new\n");
  expect((await lstat(link)).isSymbolicLink()).toBe(true);
  expect(await readlink(link)).toBe(join("real", "a.yml"));
  expect(await readFile(join(dir, "real", "a.yml"), "utf8")).toBe("new\n");
  expect(await readdir(join(dir, "real"))).toEqual(["a.yml"]);
});

test("a file that is not there is an error, and is not made", async () => {
  const dir = await folder();
  await expect(
    replaceFile(join(dir, "a.md"), "old\n", "new\n"),
  ).rejects.toThrow("ENOENT");
  expect(await readdir(dir)).toEqual([]);
});

test("a file with the longest name can be replaced", async () => {
  const dir = await folder();
  // 255 bytes, the most a name can have on common file systems.
  const file = join(dir, `${"あ".repeat(84)}.md`);
  await writeFile(file, "old\n");
  await replaceFile(file, "old\n", "new\n");
  expect(await readFile(file, "utf8")).toBe("new\n");
});

// A new file of user 2 in group 20, who is also in `groups`, taking the
// place of a file of user 1 in group 10.
async function access(mode: number, groups: number[]) {
  const now = { uid: 2, gid: 20, mode: 0o600 };
  let changed = 0;
  await keepAccess(
    {
      stat: async () => ({ ...now }),
      chown: async (uid, gid) => {
        if (uid !== now.uid || !groups.includes(gid)) throw new Error("EPERM");
        now.gid = gid;
      },
      chmod: async (m) => {
        changed++;
        now.mode = m;
      },
    },
    { uid: 1, gid: 10, mode },
  );
  return { gid: now.gid, mode: now.mode, changed };
}

test("another user's file keeps its group", async () => {
  expect(await access(0o100660, [10, 20])).toEqual({
    gid: 10,
    mode: 0o660,
    changed: 1,
  });
});

test("a group that cannot be kept does not pass its access on", async () => {
  expect(await access(0o100664, [20])).toEqual({
    gid: 20,
    mode: 0o644,
    changed: 1,
  });
  // What was kept from the old group is not given to it as everyone else.
  expect((await access(0o100606, [20])).mode).toBe(0o600);
});

test("permissions already right are not set again", async () => {
  // Some mounts refuse any chmod.
  expect((await access(0o100600, [10, 20])).changed).toBe(0);
});

test("a file open elsewhere is tried again on Windows", async () => {
  const failing = (code: string) => Object.assign(new Error(code), { code });
  const attempt = (...errors: string[]) => {
    const run = async () => {
      const code = errors[run.calls++];
      if (code !== undefined) throw failing(code);
    };
    run.calls = 0;
    return run;
  };
  const passing = attempt("EPERM", "EBUSY");
  await retryBusy(passing, true);
  expect(passing.calls).toBe(3);
  // Another error, or another system, is not waited for.
  const gone = attempt("EPERM", "ENOENT");
  await expect(retryBusy(gone, true)).rejects.toThrow("ENOENT");
  expect(gone.calls).toBe(2);
  const elsewhere = attempt("EPERM");
  await expect(retryBusy(elsewhere, false)).rejects.toThrow("EPERM");
  expect(elsewhere.calls).toBe(1);
  const stays = attempt(...Array(20).fill("EBUSY"));
  await expect(retryBusy(stays, true)).rejects.toThrow("EBUSY");
}, 10_000);

test("a file that changed after it was read is not replaced", async () => {
  const dir = await folder();
  const file = join(dir, "a.md");
  await writeFile(file, "saved by hand\n");
  await expect(replaceFile(file, "old\n", "new\n")).rejects.toThrow(
    "changed after it was read",
  );
  expect(await readFile(file, "utf8")).toBe("saved by hand\n");
  expect(await readdir(dir)).toEqual(["a.md"]);
});

test("writes in the order given, and stops where a write fails", async () => {
  const dir = await folder();
  const texts = new Map<string, string>();
  for (const path of ["z.md", "b.md", "c.md"]) {
    await writeFile(join(dir, path), `old ${path}\n`);
    texts.set(path, `old ${path}\n`);
  }
  // Fails for root too: read as not there, but its name is taken.
  await symlink("nowhere.md", join(dir, "new.md"));
  const out = await writeChanges(
    { root: dir, texts },
    [
      { path: "z.md", text: "new z\n" },
      { path: "new.md", text: "new\n" },
      { path: "b.md", text: "new b\n" },
    ],
    true,
    false,
  );
  expect(out.written).toEqual(["z.md"]);
  expect(out.writeError).toStartWith("new.md: ");
  expect(out.refused).toEqual([]);
  expect(await readFile(join(dir, "z.md"), "utf8")).toBe("new z\n");
  expect(await readFile(join(dir, "b.md"), "utf8")).toBe("old b.md\n");
});

test.if(permissions)(
  "a document that cannot be written stays as it was",
  async () => {
    const dir = await folder();
    await mkdir(join(dir, "locked"));
    const texts = new Map([
      ["a.md", "old a\n"],
      ["locked/b.md", "old b\n"],
      ["c.md", "old c\n"],
    ]);
    for (const [path, text] of texts) await writeFile(join(dir, path), text);
    await chmod(join(dir, "locked"), 0o555);
    const changes = [...texts.keys()].map((path) => ({ path, text: "new\n" }));
    const out = await writeChanges({ root: dir, texts }, changes, true, false);
    expect(out.written).toEqual(["a.md"]);
    expect(out.writeError).toStartWith("locked/b.md: ");
    expect(await readFile(join(dir, "locked", "b.md"), "utf8")).toBe("old b\n");
    expect(await readFile(join(dir, "c.md"), "utf8")).toBe("old c\n");
  },
);

test("a file made elsewhere meanwhile is not written over", async () => {
  const dir = await folder();
  await writeFile(join(dir, "a.md"), "made by hand\n");
  const side = { root: dir, texts: new Map<string, string>() };
  const plan = {
    writes: [{ side: "adaptrace", path: "a.md", frontmatter: {}, body: "" }],
  } as unknown as SyncPlan;
  await expect(applySync(plan, side, side)).rejects.toThrow("made after");
  expect(await readFile(join(dir, "a.md"), "utf8")).toBe("made by hand\n");
});

test("writeChanges makes a file that was not there", async () => {
  const dir = await folder();
  const out = await writeChanges(
    { root: dir, texts: new Map() },
    [{ path: "adaptrace.yml", text: "format: 2\n" }],
    true,
    false,
  );
  expect(out).toEqual({
    written: ["adaptrace.yml"],
    writeError: null,
    refused: [],
  });
  expect(await readFile(join(dir, "adaptrace.yml"), "utf8")).toBe(
    "format: 2\n",
  );
});

test("sync replaces a file that is there, and makes one that is not", async () => {
  const dir = await folder();
  await writeFile(join(dir, "a.md"), "old\n");
  const before = (await stat(join(dir, "a.md"))).ino;
  const write = (path: string) => ({
    side: "adaptrace" as const,
    path,
    frontmatter: { type: "Task", title: path },
    body: "Body.\n",
  });
  const plan = {
    writes: [write("a.md"), write("tasks/b.md")],
  } as unknown as SyncPlan;
  const side = { root: dir, texts: new Map([["a.md", "old\n"]]) };
  await applySync(plan, side, side);
  expect((await stat(join(dir, "a.md"))).ino).not.toBe(before);
  expect(await readFile(join(dir, "a.md"), "utf8")).toContain("title: a.md");
  expect(await readFile(join(dir, "tasks", "b.md"), "utf8")).toContain(
    "title: tasks/b.md",
  );
});
