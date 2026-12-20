// adaptrace unrecorded and the MCP tool unrecorded_files: the files no
// document names (specs/002-unrecorded-files).
import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  defaultRoot,
  isHomePlace,
  tooWide,
  unrecorded,
} from "../src/analysis/unrecorded";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";

const FIXTURE = "tests/fixtures/unrecorded";
// The files the fixture lists: what no document points at.
const LISTED = [
  ".adaptrace/attachments/memo.pdf",
  "README.md",
  "pm/orphan.xlsx",
  "pm/schedule.mpp",
];

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

// A workspace: a temporary directory with .git in it, so that a bundle in
// it has it as the root by default (R2).
async function temp(prefix = "adaptrace-unrecorded-") {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  dirs.push(dir);
  await mkdir(join(dir, ".git"));
  return dir;
}

// A copy of the fixture, with what git would not keep in it: a file the
// .gitignore names, and node_modules.
async function workspace() {
  const dir = await temp();
  await cp(FIXTURE, dir, { recursive: true });
  await writeFile(join(dir, "build.tmp"), "ignored\n");
  await mkdir(join(dir, "node_modules/x"), { recursive: true });
  await writeFile(join(dir, "node_modules/x/index.js"), "\n");
  return { dir, bundle: join(dir, ".adaptrace") };
}

async function doc(file: string, frontmatter: string, body = "Body.\n") {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(
    file,
    `---\ntype: Task\ntitle: T\n${frontmatter}generated: { by: human:sato, at: 2026-12-20T10:00:00+09:00 }\n---\n\n${body}`,
  );
}

async function cli(args: string[]) {
  const out = spyOn(console, "log").mockImplementation(() => {});
  const err = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const text = out.mock.calls.map((c) => String(c[0])).join("\n");
  const error = err.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, text, error };
}

async function listed(bundle: string, ...args: string[]) {
  const r = await cli(["unrecorded", bundle, ...args, "--format", "json"]);
  if (r.code !== 0) throw new Error(`exit ${r.code}: ${r.error}`);
  return JSON.parse(r.text) as {
    root: string;
    bundle: string;
    files: string[];
    unreadable: { path: string; reason: string }[];
    excluded: Record<string, number>;
    bundleOnly: boolean;
  };
}

// Every file under `dir` with its content, to tell nothing was written.
function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.set(p, readFileSync(p, "latin1"));
    }
  };
  walk(dir);
  return out;
}

describe("the list (US1)", () => {
  test("lists the files no document points at, and no other (US1 1-4)", async () => {
    const { dir, bundle } = await workspace();
    const json = await listed(bundle);
    expect(json.root).toBe(resolve(dir));
    expect(json.bundle).toBe(resolve(bundle));
    // wbs.xlsx: resource without a sha256. plan.mpp: sources. old.xlsx: a
    // deprecated document. schedule.mpp is named without ./, so listed.
    expect(json.files).toEqual(LISTED);
    expect(json.unreadable).toEqual([]);
    expect(json.excluded).toEqual({
      bundle: 7,
      otherBundles: 1,
      hidden: 4,
      gitignore: 1,
      config: 0,
    });
  });

  test("writes nothing (US1 5), and gives the same list each time (SC-002)", async () => {
    const { dir, bundle } = await workspace();
    const before = snapshot(dir);
    const first = await listed(bundle);
    const second = await listed(bundle);
    expect(second).toEqual(first);
    expect(snapshot(dir)).toEqual(before);
  });

  test("says when only the bundle was looked in, as no .git was found", async () => {
    const dir = await temp();
    await rm(join(dir, ".git"), { recursive: true });
    const bundle = join(dir, "b");
    await mkdir(bundle);
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    const r = await cli(["unrecorded", bundle]);
    expect(r.code).toBe(0);
    expect(r.text).toContain("Only the bundle was looked in");
    // Not when the root was given, or when .git is found.
    expect(
      (await cli(["unrecorded", bundle, "--root", bundle])).text,
    ).not.toContain("Only the bundle");
    await mkdir(join(dir, ".git"));
    expect((await cli(["unrecorded", bundle])).text).not.toContain(
      "Only the bundle",
    );
  });

  test("bundleOnly in the JSON: true only when the root fell back to the bundle", async () => {
    const dir = await temp();
    const bundle = join(dir, "b");
    await mkdir(bundle);
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    expect((await listed(bundle)).bundleOnly).toBe(false);
    await rm(join(dir, ".git"), { recursive: true });
    expect((await listed(bundle)).bundleOnly).toBe(true);
    expect((await listed(bundle, "--root", bundle)).bundleOnly).toBe(false);
    // The bundle holds .git: the whole repository was looked in.
    await mkdir(join(bundle, ".git"));
    expect((await listed(bundle)).bundleOnly).toBe(false);
  });

  test("says when nothing is unrecorded (US1 6)", async () => {
    const dir = await temp();
    const bundle = join(dir, ".adaptrace");
    expect((await cli(["init", bundle])).code).toBe(0);
    const r = await cli(["unrecorded", bundle]);
    expect(r.code).toBe(0);
    expect(r.text).toBe("0 unrecorded files");
  });

  test("the text output: the files, what could not be read, the count", async () => {
    const { bundle } = await workspace();
    await writeFile(join(bundle, "tasks/broken.md"), "---\na: [\n---\n");
    const r = await cli(["unrecorded", bundle]);
    expect(r.code).toBe(0);
    expect(r.text.split("\n")).toEqual([
      ...LISTED,
      "Could not read, the list may be incomplete: .adaptrace/tasks/broken.md",
      "4 unrecorded files",
    ]);
  });

  test("points to unrecorded_exclude from 20 files on, when it is not written", async () => {
    const { dir, bundle } = await workspace();
    for (let i = 0; i < 16; i++) await writeFile(join(dir, `f${i}.txt`), "x");
    const r = await cli(["unrecorded", bundle]);
    expect(r.text).toContain("20 unrecorded files");
    expect(r.text).toContain("add patterns to unrecorded_exclude");
  });
});

describe("what points at a file (ER-001 - ER-005)", () => {
  test("several documents, file:/// URIs and \\ point at a file; %20 is read as written", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, "pm/a b.xlsx"), "x");
    await writeFile(join(dir, "pm/a%20b.xlsx"), "x");
    await writeFile(join(dir, "pm/win.xlsx"), "x");
    await doc(
      join(bundle, "tasks/uri.md"),
      `resource: ${pathToFileURL(join(dir, "pm/orphan.xlsx")).href}\n`,
    );
    await doc(
      join(bundle, "tasks/win.md"),
      "resource: '..\\..\\pm\\win.xlsx'\n",
    );
    await doc(
      join(bundle, "tasks/encoded.md"),
      "resource: ../../pm/a%20b.xlsx\n",
    );
    await doc(join(bundle, "tasks/again.md"), "resource: ../../pm/wbs.xlsx\n");
    const files = (await listed(bundle)).files;
    expect(files).not.toContain("pm/orphan.xlsx");
    expect(files).not.toContain("pm/win.xlsx");
    // The value is read as written: a%20b.xlsx is pointed at, a b.xlsx is not.
    expect(files).toContain("pm/a b.xlsx");
    expect(files).not.toContain("pm/a%20b.xlsx");
  });

  test("a document naming itself or a missing file changes nothing", async () => {
    const { bundle } = await workspace();
    await doc(join(bundle, "tasks/self.md"), "resource: ./self.md\n");
    await doc(join(bundle, "tasks/gone.md"), "resource: ../../pm/gone.xlsx\n");
    expect((await listed(bundle)).files).toEqual(LISTED);
  });
});

describe("what is left out (FR-003, FR-004, FR-004a, FR-004b)", () => {
  test("the bundle's .md and .md.body files; .md files outside the bundle are listed", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(bundle, "tasks/wbs.md.body"), "body\n");
    await writeFile(join(dir, "pm/notes.md"), "notes\n");
    const files = (await listed(bundle)).files;
    expect(files).not.toContain(".adaptrace/tasks/wbs.md.body");
    expect(files).toContain("pm/notes.md");
    expect(files).toContain("README.md");
  });

  test("hidden names and node_modules; the hidden bundle is entered", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(bundle, ".DS_Store"), "x");
    const files = (await listed(bundle)).files;
    expect(files).toContain(".adaptrace/attachments/memo.pdf");
    expect(files.some((f) => f.startsWith(".vscode/"))).toBe(false);
    expect(files.some((f) => f.startsWith("node_modules/"))).toBe(false);
    expect(files).not.toContain(".adaptrace/.DS_Store");
    expect(files).not.toContain(".gitignore");
    expect(dir).toBeTruthy();
  });

  test("a bundle under a hidden directory: the bundle is listed, the rest of that directory is not", async () => {
    const dir = await temp();
    const bundle = join(dir, ".config/adaptrace");
    await mkdir(join(bundle, "files"), { recursive: true });
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(bundle, "files/a.pdf"), "x");
    await writeFile(join(dir, ".config/other.json"), "{}");
    await writeFile(join(dir, "top.txt"), "x");
    const files = (await listed(bundle, "--root", dir)).files;
    expect(files).toEqual([".config/adaptrace/files/a.pdf", "top.txt"]);
  });

  test("below a hidden directory on the way, a directory that is not itself excluded is still left out", async () => {
    const dir = await temp();
    const bundle = join(dir, ".foo/sub/bundle");
    await mkdir(join(dir, ".foo/sub/leak"), { recursive: true });
    await mkdir(bundle, { recursive: true });
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(bundle, "a.pdf"), "x");
    await writeFile(join(dir, ".foo/sub/top.bin"), "x");
    await writeFile(join(dir, ".foo/sub/leak/secret.txt"), "x");
    const r = await listed(bundle, "--root", dir);
    expect(r.files).toEqual([".foo/sub/bundle/a.pdf"]);
    // top.bin and leak/, and the workspace's .git.
    expect(r.excluded.hidden).toBe(3);
  });

  test("another bundle is left out whole; one nested in the bundle is read as stale reads it", async () => {
    const { bundle } = await workspace();
    const nested = join(bundle, "sub");
    await mkdir(nested, { recursive: true });
    await writeFile(join(nested, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(nested, "x.pdf"), "x");
    await doc(join(nested, "points.md"), "resource: ../../pm/orphan.xlsx\n");
    const json = await listed(bundle);
    expect(json.files).not.toContain(".adaptrace/sub/x.pdf");
    // loadBundle reads the nested documents as the bundle's, as stale does.
    expect(json.files).not.toContain("pm/orphan.xlsx");
    expect(json.files.some((f) => f.startsWith("examples/"))).toBe(false);
    expect(json.excluded.otherBundles).toBe(2);
  });

  test("a .gitignore below is read from its own directory", async () => {
    const { dir, bundle } = await workspace();
    await mkdir(join(dir, "sub"), { recursive: true });
    await writeFile(join(dir, "sub/.gitignore"), "*.log\n");
    await writeFile(join(dir, "sub/a.log"), "x");
    await writeFile(join(dir, "a.log"), "x");
    const files = (await listed(bundle)).files;
    expect(files).toContain("a.log");
    expect(files).not.toContain("sub/a.log");
  });

  test("a file the .gitignore names is left out even when a document points at it", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, "pm/plan.tmp"), "x");
    await doc(join(bundle, "tasks/tmp.md"), "resource: ../../pm/plan.tmp\n");
    expect((await listed(bundle)).files).toEqual(LISTED);
  });

  test("a .gitignore that starts with a BOM reads its first line", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, ".gitignore"), "\uFEFF*.tmp\nREADME.md\n");
    expect((await listed(bundle)).files).not.toContain("README.md");
    expect((await listed(bundle)).files).not.toContain("build.tmp");
  });

  test("a .gitignore line with a range out of order ([z-a]) is read as git reads it", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, ".gitignore"), "*.tmp\n[z-a]\n");
    await writeFile(join(dir, "z"), "x");
    await writeFile(join(dir, "m"), "x");
    // z matches, as itself; the range z-a matches nothing.
    expect((await listed(bundle)).files).toEqual([...LISTED, "m"].sort());
  });

  test("links are not resolved: a link to a directory is not entered, a link to a file is a file (R8)", async () => {
    const dir = await temp();
    const bundle = join(dir, ".adaptrace");
    await mkdir(join(dir, "realdir"), { recursive: true });
    await mkdir(bundle, { recursive: true });
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(dir, "realdir/file.txt"), "x");
    await writeFile(join(dir, "real.txt"), "x");
    await symlink(join(dir, "realdir"), join(dir, "linkdir"));
    await symlink(join(dir, "real.txt"), join(dir, "sym.txt"));
    // Named through the link to its directory: the path the walk meets,
    // realdir/file.txt, is not the path written, so it is listed.
    await doc(join(bundle, "tasks/a.md"), "resource: ../../linkdir/file.txt\n");
    await doc(join(bundle, "tasks/b.md"), "resource: ../../sym.txt\n");
    expect((await listed(bundle)).files).toEqual([
      "real.txt",
      "realdir/file.txt",
    ]);
  });

  test("a bundle that is a link is told as not read: the list may be incomplete (R8)", async () => {
    const dir = await temp();
    const real = join(await temp(), "real");
    await mkdir(join(real, "attachments"), { recursive: true });
    await writeFile(join(real, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(real, "attachments/memo.pdf"), "x");
    await writeFile(join(dir, "a.bin"), "x");
    await symlink(real, join(dir, "bundle"));
    const r = await listed(join(dir, "bundle"));
    expect(r.files).toEqual(["a.bin"]);
    expect(r.unreadable).toEqual([{ path: "bundle", reason: "directory" }]);
  });

  test("another bundle holding the bundle: its documents are left out, its other files listed", async () => {
    const dir = await temp();
    await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(dir, "wbs.xlsx"), "x");
    await writeFile(join(dir, "index.md"), "# Outer\n");
    await mkdir(join(dir, "mid/sub"), { recursive: true });
    await writeFile(join(dir, "mid/adaptrace.yml"), "format: 2\n");
    await writeFile(join(dir, "mid/other.md"), "# Mid\n");
    await writeFile(join(dir, "mid/sub/adaptrace.yml"), "format: 2\n");
    await writeFile(join(dir, "mid/sub/a.pdf"), "x");
    const r = await listed(join(dir, "mid/sub"), "--root", dir);
    expect(r.files).toEqual(["mid/sub/a.pdf", "wbs.xlsx"]);
    expect(r.excluded.otherBundles).toBe(4);
  });

  test("a rule that excludes the bundle is not carried into it; an excluded directory's .gitignore is not read", async () => {
    const dir = await temp();
    const bundle = join(dir, "private/.adaptrace");
    await mkdir(join(bundle, "att"), { recursive: true });
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(bundle, "att/memo.pdf"), "x");
    await writeFile(join(bundle, "att/debug.log"), "x");
    await writeFile(join(dir, ".gitignore"), "*.log\n");
    await writeFile(join(dir, "private/.gitignore"), "*\n!.gitignore\n");
    // Only the rule that matches the bundle (*) is left behind: *.log of
    // the root still holds in it.
    expect((await listed(bundle, "--root", dir)).files).toEqual([
      "private/.adaptrace/att/memo.pdf",
    ]);
    // A .gitignore in a directory excluded on the way is not read either.
    const other = await temp();
    const b2 = join(other, "out/sub/.adaptrace");
    await mkdir(join(b2, "att"), { recursive: true });
    await writeFile(join(b2, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(b2, "att/a.pdf"), "x");
    await writeFile(join(other, ".gitignore"), "out/\n");
    await writeFile(join(other, "out/sub/.gitignore"), "*.pdf\n");
    expect((await listed(b2, "--root", other)).files).toEqual([
      "out/sub/.adaptrace/att/a.pdf",
    ]);
  });

  test("unrecorded_exclude: a pattern that matches the bundle is left behind too, and a directory it leaves out keeps its .gitignore", async () => {
    // * matches the bundle .adaptrace, and is left behind in it; outside,
    // it holds as in git (src/b.ts too, as !src/ does not take back a
    // file a pattern matches by name).
    const root = await temp();
    const bundle = join(root, ".adaptrace");
    await mkdir(join(bundle, "att"), { recursive: true });
    await mkdir(join(root, "src"));
    await writeFile(
      join(bundle, "adaptrace.yml"),
      'format: 2\nunrecorded_exclude:\n  - "*"\n  - "!src/"\n',
    );
    await writeFile(join(bundle, "att/a.pdf"), "x");
    await writeFile(join(root, "src/b.ts"), "x");
    await writeFile(join(root, "other.txt"), "x");
    expect((await listed(bundle)).files).toEqual([".adaptrace/att/a.pdf"]);
    // A directory left out by unrecorded_exclude only: git enters it, so
    // its .gitignore holds for the bundle in it.
    const w = await temp();
    const b2 = join(w, "docs/.adaptrace");
    await mkdir(join(b2, "att"), { recursive: true });
    await writeFile(
      join(b2, "adaptrace.yml"),
      'format: 2\nunrecorded_exclude:\n  - "docs/"\n',
    );
    await writeFile(join(b2, "att/a.pdf"), "x");
    await writeFile(join(b2, "att/b.txt"), "x");
    await writeFile(join(w, "docs/.gitignore"), "*.pdf\n");
    expect((await listed(b2, "--root", w)).files).toEqual([
      "docs/.adaptrace/att/b.txt",
    ]);
  });

  test("a .gitignore that cannot be read as UTF-8 refuses the list", async () => {
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, ".gitignore"), Buffer.from([0xff, 0xfe, 0x2a]));
    const r = await cli(["unrecorded", bundle, "--format", "json"]);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.text).refused).toMatchObject([
      { code: "unreadable-file", action: "fix-by-hand", path: ".gitignore" },
    ]);
  });

  test("a .gitignore that is not a regular file is not read, as git (2.32 on) does not", async () => {
    // A link (followed nowhere) and a directory: no rules from them.
    const { dir, bundle } = await workspace();
    await writeFile(join(dir, "shared-ignore"), "*.xlsx\n");
    await rm(join(dir, ".gitignore"));
    await symlink(join(dir, "shared-ignore"), join(dir, ".gitignore"));
    const files = (await listed(bundle)).files;
    expect(files).toContain("pm/orphan.xlsx");
    expect(files).toContain("build.tmp");
    await rm(join(dir, ".gitignore"));
    await mkdir(join(dir, ".gitignore"));
    expect((await listed(bundle)).files).toContain("build.tmp");
  });
});

describe("documents and settings that cannot be read (FR-005a, FR-008)", () => {
  test("a document whose frontmatter cannot be read is told, and the exit is 0", async () => {
    const { bundle } = await workspace();
    await writeFile(join(bundle, "tasks/broken.md"), "---\na: [\n---\n");
    await writeFile(join(bundle, "index.md"), "---\na: [\n---\n");
    const json = await listed(bundle);
    // index.md names no file: only documents are told.
    expect(json.unreadable).toEqual([
      { path: ".adaptrace/tasks/broken.md", reason: "frontmatter" },
    ]);
  });

  test("adaptrace.yml that is not a mapping, or a directory, refuses the list", async () => {
    for (const make of [
      (p: string) => writeFile(p, "- a\n"),
      async (p: string) => {
        await rm(p);
        await mkdir(p);
      },
    ]) {
      const { bundle } = await workspace();
      await make(join(bundle, "adaptrace.yml"));
      const r = await cli(["unrecorded", bundle, "--format", "json"]);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.text).refused).toMatchObject([
        { code: "invalid-config", action: "fix-by-hand" },
      ]);
    }
  });

  test("a format this version does not read, an older one, or no adaptrace.yml: the list all the same", async () => {
    for (const config of ["format: x\n", "format: 99\n", "format: 1\n", null]) {
      const { bundle } = await workspace();
      if (config === null) await rm(join(bundle, "adaptrace.yml"));
      else await writeFile(join(bundle, "adaptrace.yml"), config);
      expect((await listed(bundle)).files).toEqual(LISTED);
    }
  });

  test("unrecorded_exclude works when format cannot be read", async () => {
    const { bundle } = await workspace();
    await writeFile(
      join(bundle, "adaptrace.yml"),
      "format: x\nunrecorded_exclude: [pm/]\n",
    );
    expect((await listed(bundle)).files).toEqual([
      ".adaptrace/attachments/memo.pdf",
      "README.md",
    ]);
  });
});

describe("unrecorded_exclude (US3, FR-011, FR-011a)", () => {
  test("a pattern leaves files out; removing it brings them back (US3 1-3)", async () => {
    const { dir, bundle } = await workspace();
    await mkdir(join(dir, "src/deep"), { recursive: true });
    await writeFile(join(dir, "src/a.ts"), "x");
    await writeFile(join(dir, "src/deep/b.ts"), "x");
    await writeFile(join(dir, "c.ts"), "x");
    const config = join(bundle, "adaptrace.yml");
    expect((await listed(bundle)).files).toContain("src/deep/b.ts");
    await writeFile(
      config,
      "format: 2\nunrecorded_exclude:\n  - src/\n  - pm/orphan.xlsx\n",
    );
    const json = await listed(bundle);
    expect(json.files).toEqual([
      ".adaptrace/attachments/memo.pdf",
      "README.md",
      "c.ts",
      "pm/schedule.mpp",
    ]);
    // src/ counts once: it is not entered.
    expect(json.excluded.config).toBe(2);
    await writeFile(config, 'format: 2\nunrecorded_exclude:\n  - "*.ts"\n');
    expect((await listed(bundle)).files).toEqual(LISTED);
    await writeFile(config, "format: 2\n");
    expect((await listed(bundle)).files).toContain("src/a.ts");
  });

  test("! takes back what an earlier pattern left out, not what a .gitignore did", async () => {
    const { bundle } = await workspace();
    await writeFile(
      join(bundle, "adaptrace.yml"),
      'format: 2\nunrecorded_exclude: ["pm/", "!pm/", "!build.tmp"]\n',
    );
    const files = (await listed(bundle)).files;
    expect(files).toContain("pm/orphan.xlsx");
    expect(files).not.toContain("build.tmp");
  });

  test("a pattern that cannot be read refuses the list, naming it (US3 4, FR-011a)", async () => {
    const { bundle } = await workspace();
    await writeFile(
      join(bundle, "adaptrace.yml"),
      'format: 2\nunrecorded_exclude: ["src/", "[abc"]\n',
    );
    const r = await cli(["unrecorded", bundle, "--format", "json"]);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.text).refused).toMatchObject([
      { code: "invalid-config", action: "fix-by-hand", path: "adaptrace.yml" },
    ]);
    expect(r.error).toContain("unrecorded_exclude[1] is not a pattern");
    // stale goes on as before.
    expect((await cli(["stale", bundle, "--format", "json"])).code).toBe(0);
  });
});

describe("the root (R2, FR-001a)", () => {
  test("the bundle when it holds .git, its parent when that does, else the bundle", async () => {
    for (const make of [
      (p: string) => mkdir(p),
      (p: string) => writeFile(p, "gitdir: elsewhere\n"),
    ]) {
      const dir = await temp();
      await rm(join(dir, ".git"), { recursive: true });
      await writeFile(join(dir, "outside.txt"), "x");
      await mkdir(join(dir, "b"), { recursive: true });
      await writeFile(join(dir, "b/adaptrace.yml"), "format: 2\n");
      await writeFile(join(dir, "b/inside.txt"), "x");
      // No .git: the bundle, not a directory whose bounds are unknown.
      const none = await listed(join(dir, "b"));
      expect(none.root).toBe(resolve(dir, "b"));
      expect(none.files).toEqual(["inside.txt"]);
      // .git in the parent: the parent.
      await make(join(dir, ".git"));
      expect((await listed(join(dir, "b"))).root).toBe(resolve(dir));
      // .git in the bundle too: the bundle.
      await make(join(dir, "b/.git"));
      const json = await listed(join(dir, "b"));
      expect(json.root).toBe(resolve(dir, "b"));
      expect(json.files).toEqual(["inside.txt"]);
    }
  });

  test("a bundle that is the home directory is refused without --root", async () => {
    const home = await temp();
    await writeFile(join(home, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(home, "secret.txt"), "x");
    const saved = process.env.HOME;
    process.env.HOME = home;
    try {
      const r = await cli(["unrecorded", home, "--format", "json"]);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.text).refused[0]).toMatchObject({
        code: "root-too-wide",
        action: "fix-command",
      });
      expect(r.text).not.toContain("secret.txt");
      expect((await listed(home, "--root", home)).files).toEqual([
        "secret.txt",
      ]);
    } finally {
      process.env.HOME = saved;
    }
  });

  test("the home directory is never the root, even with .git in it", async () => {
    const home = await temp();
    const bundle = join(home, "proj");
    await mkdir(bundle);
    await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
    await writeFile(join(home, "diary.txt"), "x");
    // temp() made home/.git: a repository of dotfiles.
    expect(statSync(join(home, ".git")).isDirectory()).toBe(true);
    const saved = process.env.HOME;
    process.env.HOME = home;
    try {
      const r = await listed(bundle);
      expect(r.root).toBe(resolve(bundle));
      expect(r.files).toEqual([]);
      expect(r.bundleOnly).toBe(true);
    } finally {
      process.env.HOME = saved;
    }
  });

  test("a root that does not hold the bundle as written is refused (R8)", async () => {
    const { dir, bundle } = await workspace();
    // Another directory, or the same one through a link: links are not
    // resolved.
    const alias = join(await temp(), "alias");
    await symlink(dir, alias);
    for (const root of [join(dir, "pm"), alias]) {
      const r = await cli([
        "unrecorded",
        bundle,
        "--root",
        root,
        "--format",
        "json",
      ]);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.text).refused[0]).toMatchObject({
        code: "bundle-outside-root",
        action: "fix-command",
      });
    }
    // A relative root is read as a relative bundle is, from the working
    // directory the system gives: the list is made (research.md R8).
    const saved = process.cwd();
    process.chdir(dir);
    try {
      expect((await listed(".adaptrace", "--root", ".")).files).toEqual(LISTED);
    } finally {
      process.chdir(saved);
    }
    // Written the same way through the link, the list is made.
    expect(
      (await listed(join(alias, ".adaptrace"), "--root", alias)).files,
    ).toEqual(LISTED);
  });

  test("where home directories are kept counts as a home directory, whatever HOME says", () => {
    for (const dir of [
      "/home/u",
      "/var/home/u",
      "/usr/home/u",
      "/Users/u",
      "C:\\Users\\u",
      "c:\\users\\u",
      "C:/Users/u",
      "/mnt/c/Users/u",
      "/root",
    ])
      expect([dir, isHomePlace(dir)]).toEqual([dir, true]);
    for (const dir of ["/home", "/home/u/proj", "/Users", "/srv/u", "/"])
      expect([dir, isHomePlace(dir)]).toEqual([dir, false]);
  });

  test("where home directories are kept is too wide, and so is the directory holding them", () => {
    expect(tooWide("/home/app-project-or-home")).toBe(true);
    for (const homes of ["/home", "/Users", "/mnt/c/Users"])
      expect([homes, tooWide(homes)]).toEqual([homes, true]);
    expect(tooWide("/")).toBe(true);
    // A bundle at /home/u whose parent /home holds .git is not widened
    // to every user's home: the bundle is too wide itself, and so the
    // root stays the bundle, refused by unrecorded.
    expect(defaultRoot("/home/u-not-here")).toBe("/home/u-not-here");
  });

  test("every name of the home directory is checked (HOME set elsewhere)", async () => {
    const home = await temp();
    await writeFile(join(home, "adaptrace.yml"), "format: 2\n");
    const saved = { home: process.env.HOME, profile: process.env.USERPROFILE };
    process.env.HOME = await temp();
    process.env.USERPROFILE = home;
    try {
      const r = await cli(["unrecorded", home, "--format", "json"]);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.text).refused[0].code).toBe("root-too-wide");
    } finally {
      process.env.HOME = saved.home;
      if (saved.profile === undefined) delete process.env.USERPROFILE;
      else process.env.USERPROFILE = saved.profile;
    }
  });

  test("a home directory written through a link is still refused", async () => {
    const real = await temp();
    await writeFile(join(real, "adaptrace.yml"), "format: 2\n");
    const home = join(await temp(), "home");
    await symlink(real, home);
    const saved = process.env.HOME;
    process.env.HOME = home;
    try {
      const r = await cli(["unrecorded", real, "--format", "json"]);
      expect(r.code).toBe(1);
      expect(JSON.parse(r.text).refused[0].code).toBe("root-too-wide");
    } finally {
      process.env.HOME = saved;
    }
  });

  test("--root picks the root; one that is not a directory is a usage error", async () => {
    const { dir, bundle } = await workspace();
    const json = await listed(bundle, "--root", dir);
    expect(json.files).toEqual(LISTED);
    const r = await cli([
      "unrecorded",
      bundle,
      "--root",
      join(dir, "README.md"),
    ]);
    expect(r.code).toBe(2);
    expect(r.error).toContain("is not a directory");
  });
});

test("a file stale tells about is never on the list (SC-003)", async () => {
  const { dir, bundle } = await workspace();
  await doc(join(bundle, "tasks/gone.md"), "resource: ../../pm/gone.xlsx\n");
  const r = await cli(["stale", bundle, "--format", "json"]);
  expect(r.code).toBe(0);
  const stale = JSON.parse(r.text) as {
    stale: { path: string; reasons: { kind: string; resource?: string }[] }[];
  };
  const told = stale.stale.flatMap((d) =>
    d.reasons
      .filter((x) => x.kind.startsWith("resource-") && x.resource)
      .map((x) => resolve(bundle, dirname(d.path), x.resource as string)),
  );
  // Some files are told: the fixture's documents record no sha256.
  expect(told.length).toBeGreaterThan(0);
  const files = (await listed(bundle)).files.map((f) => resolve(dir, f));
  for (const file of told) expect(files).not.toContain(file);
});

test("10000 files and 100 documents in less than 2 seconds (SC-004)", async () => {
  const dir = await temp();
  const bundle = join(dir, ".adaptrace");
  await mkdir(join(bundle, "tasks"), { recursive: true });
  await writeFile(join(bundle, "adaptrace.yml"), "format: 2\n");
  for (let d = 0; d < 100; d++) {
    await mkdir(join(dir, `d${d}`));
    await Promise.all(
      Array.from({ length: 100 }, (_, f) =>
        writeFile(join(dir, `d${d}/f${f}.bin`), "x"),
      ),
    );
    await doc(join(bundle, `tasks/t${d}.md`), `resource: ../../d${d}/f0.bin\n`);
  }
  const loaded = await loadBundle(bundle);
  const start = performance.now();
  const report = unrecorded(loaded);
  const ms = performance.now() - start;
  if ("error" in report) throw new Error(report.error);
  expect(report.files.length).toBe(9900);
  expect(ms).toBeLessThan(2000);
});
