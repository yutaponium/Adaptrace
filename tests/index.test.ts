// adaptrace index: the links to documents in the index.md tables of
// contents (ADR-120).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { planToc, tocLine } from "../src/records/toc";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function cli(args: string[]) {
  const out = spyOn(console, "log").mockImplementation(() => {});
  const err = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const text = out.mock.calls.map((c) => String(c[0])).join("\n");
  const error = err.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, text, error };
}

const doc = (title: string) =>
  `---\ntype: Task\ntitle: ${title}\n---\n\n# ${title}\n`;

async function bundle() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-index-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  await writeFile(
    join(dir, "index.md"),
    '---\nokf_version: "0.2"\n---\n\n# B\n\n* [Tasks](tasks/index.md)\n',
  );
  await mkdir(join(dir, "tasks"));
  await writeFile(join(dir, "tasks/index.md"), "# Tasks\n\n* [Old](old.md)\n");
  await writeFile(join(dir, "tasks/a.md"), doc("Task A"));
  await writeFile(join(dir, "tasks/old.md"), doc("Old"));
  return dir;
}

const files = (map: Record<string, string>) => (p: string) => map[p] ?? null;
const ok = (plan: ReturnType<typeof planToc>) => {
  if ("error" in plan) throw new Error(plan.error);
  return plan;
};

test("tocLine escapes the title and encodes the target", () => {
  expect(tocLine("A [b]", "a b(1).md")).toBe("* [A \\[b\\]](a%20b%281%29.md)");
});

test("the frontmatter of an index.md is not read as Markdown", () => {
  const text = "---\nnotes: |\n  ```\n---\n# T\n\n* [A](a.md)\n";
  const removed = ok(
    planToc(files({ "t/index.md": text }), [], ["t/a.md"], undefined),
  );
  expect(removed.files[0]?.text).toBe("---\nnotes: |\n  ```\n---\n# T\n\n");
  const added = ok(
    planToc(
      files({ "t/index.md": text }),
      [{ path: "t/b.md", title: "B" }],
      [],
      undefined,
    ),
  );
  expect(added.files[0]?.text).toBe(`${text}* [B](b.md)\n`);
  // A frontmatter and nothing after it.
  const bare = ok(
    planToc(
      files({ "t/index.md": "---\na: 1\n---" }),
      [{ path: "t/b.md", title: "B" }],
      [],
      undefined,
    ),
  );
  expect(bare.files[0]?.text).toBe("---\na: 1\n---\n* [B](b.md)\n");
});

test("a line tocLine writes is read back as a link to the document", () => {
  for (const name of [
    "a b(1)<2>%.md",
    "issue#12?.md",
    "a\\b&amp;c.md",
    "note:x.md",
    "a`b.md",
  ]) {
    const path = `t/${name}`;
    const text = `# T\n\n${tocLine("N", name)}\n`;
    const plan = ok(
      planToc(
        files({ "t/index.md": "# T\n" }),
        [{ path, title: "N" }],
        [],
        undefined,
      ),
    );
    expect(plan.files[0]?.text).toBe(text);
    expect(
      ok(
        planToc(
          files({ "t/index.md": text }),
          [{ path, title: "N" }],
          [],
          undefined,
        ),
      ).present,
    ).toEqual([path]);
  }
  for (const title of [
    "A [b]",
    "c]",
    "[d",
    "e\\",
    "f\\]",
    "g `h` [i](j)",
    "a`b",
    "`k",
    "<x y='](z)'>",
  ]) {
    const text = `# T\n\n${tocLine(title, "a b(1)<2>%.md")}\n`;
    const plan = ok(
      planToc(
        files({ "t/index.md": text }),
        [{ path: "t/a b(1)<2>%.md", title }],
        [],
        undefined,
      ),
    );
    expect(plan.present).toEqual(["t/a b(1)<2>%.md"]);
    const removed = ok(
      planToc(
        files({ "t/index.md": text }),
        [],
        ["t/a b(1)<2>%.md"],
        undefined,
      ),
    );
    expect(removed.files[0]?.text).toBe("# T\n\n");
  }
});

test("planToc refuses an index.md that ends inside an open code block", () => {
  const read = files({ "t/index.md": "# T\n\n```\n* [A](a.md)\n" });
  const plan = planToc(read, [{ path: "t/a.md", title: "A" }], [], undefined);
  expect(plan).toMatchObject({ code: "unsafe-edit", path: "t/index.md" });
  const closed = files({ "t/index.md": "# T\n\n```\nx\n```\n* [A](a.md)\n" });
  expect(
    ok(planToc(closed, [{ path: "t/a.md", title: "A" }], [], undefined))
      .present,
  ).toEqual(["t/a.md"]);
  const inline = files({ "t/index.md": "# T\n\n```npm test``` runs\n" });
  expect(
    ok(planToc(inline, [{ path: "t/a.md", title: "A" }], [], undefined))
      .files[0]?.text,
  ).toBe("# T\n\n```npm test``` runs\n\n* [A](a.md)\n");
});

test("planToc refuses a change that would not read back as planned", () => {
  const add = [{ path: "t/a.md", title: "A" }];
  const html = files({ "t/index.md": "# T\n\n<!-- note\n" });
  expect(planToc(html, add, [], undefined)).toMatchObject({
    code: "unsafe-edit",
    path: "t/index.md",
  });
  const shared = files({ "t/index.md": "# T\n\n* [A](a.md) and [B](b.md)\n" });
  expect(planToc(shared, [], ["t/a.md"], undefined)).toMatchObject({
    code: "unsafe-edit",
  });
  const split = files({
    "t/index.md": "# T\n\n* [Long\n  title](a.md)\n* [B](b.md)\n",
  });
  expect(planToc(split, [], ["t/a.md"], undefined)).toMatchObject({
    code: "unsafe-edit",
    path: "t/index.md",
  });
  for (const text of [
    "# Root\n\n## [A](a.md)\n\nAbout A.\n\n## [B](b.md)\n",
    "# T\n\n* [A](a.md)\n  Summary of A\n* [B](b.md)\n",
    "# T\n\n* [A](a.md)\n  * child\n",
    "# T\n\nSee\n[A](a.md)\n",
  ]) {
    expect(
      planToc(files({ "t/index.md": text }), [], ["t/a.md"], undefined),
    ).toMatchObject({ code: "unsafe-edit", path: "t/index.md" });
  }
  const ordered = files({
    "t/index.md": "# I\n\nText\n1. [A](a.md)\n2. [B](b.md)\n",
  });
  expect(planToc(ordered, [], ["t/a.md"], undefined)).toMatchObject({
    code: "unsafe-edit",
  });
  for (const text of [
    "# R\n\n* a\n\n[A](a.md)\n\n* b\n",
    "[B](b.md)\n* [A](a.md)\n---\n",
    "Text\n1. [A](a.md)\n2. Plain item\n",
  ]) {
    expect(
      planToc(files({ "t/index.md": text }), [], ["t/a.md"], undefined),
    ).toMatchObject({ code: "unsafe-edit" });
  }
  const within = files({
    "t/index.md": "# T\n\n* [A](a.md)\n\n* b\n\n  more\n* c\n",
  });
  expect(ok(planToc(within, [], ["t/a.md"], undefined)).files[0]?.text).toBe(
    "# T\n\n\n* b\n\n  more\n* c\n",
  );
  const numbered = files({
    "t/index.md": "# T\n\n1. [A](a.md)\n2. [B](b.md)\n",
  });
  expect(ok(planToc(numbered, [], ["t/a.md"], undefined)).files[0]?.text).toBe(
    "# T\n\n2. [B](b.md)\n",
  );
  const cr = files({ "t/index.md": "# T\r\r* [b](b.md)\n* [a](a.md)\n" });
  expect(ok(planToc(cr, [], ["t/a.md"], undefined)).files[0]?.text).toBe(
    "# T\r\r* [b](b.md)\n",
  );
  const bom = files({
    "t/index.md": "\uFEFF# T\n\n* [A](a.md)\n* [B](b.md)\n",
  });
  expect(ok(planToc(bom, [], ["t/a.md"], undefined)).files[0]?.text).toBe(
    "\uFEFF# T\n\n* [B](b.md)\n",
  );
  const bomAdd = files({ "t/index.md": "\uFEFF- [B](b.md)\n" });
  expect(
    ok(planToc(bomAdd, [{ path: "t/a.md", title: "A" }], [], undefined))
      .files[0]?.text,
  ).toBe("\uFEFF- [B](b.md)\n- [A](a.md)\n");
  const quoted = files({
    "t/index.md": "# T\n\n> * [A](a.md)\n> * [B](b.md)\n",
  });
  expect(ok(planToc(quoted, [], ["t/a.md"], undefined)).files[0]?.text).toBe(
    "# T\n\n> * [B](b.md)\n",
  );
});

test("planToc continues a list with its bullet", () => {
  for (const bullet of ["-", "+", "*"]) {
    const read = files({ "t/index.md": `# T\n\n${bullet} [x](x.md)\n` });
    expect(
      ok(planToc(read, [{ path: "t/y.md", title: "Y" }], [], undefined))
        .files[0]?.text,
    ).toBe(`# T\n\n${bullet} [x](x.md)\n${bullet} [Y](y.md)\n`);
  }
  const spaces = files({ "t/index.md": "# T\n\n* [x](x.md)\n   \n\t\n" });
  expect(
    ok(planToc(spaces, [{ path: "t/y.md", title: "Y" }], [], undefined))
      .files[0]?.text,
  ).toBe("# T\n\n* [x](x.md)\n* [Y](y.md)\n");
  const nested = files({ "t/index.md": "# T\n\n* a [x](x.md)\n  - nested\n" });
  expect(
    ok(planToc(nested, [{ path: "t/y.md", title: "Y" }], [], undefined))
      .files[0]?.text,
  ).toBe("# T\n\n* a [x](x.md)\n  - nested\n* [Y](y.md)\n");
  const ordered = files({ "t/index.md": "# T\n\n1. [x](x.md)\n" });
  expect(
    ok(planToc(ordered, [{ path: "t/y.md", title: "Y" }], [], undefined))
      .files[0]?.text,
  ).toBe("# T\n\n1. [x](x.md)\n\n* [Y](y.md)\n");
});

test("planToc adds at the end of the list, once", () => {
  const read = files({
    "tasks/index.md": "# Tasks\n\nIntro.\n\n* [Old](old.md)\n\nMore.\n",
  });
  const plan = ok(
    planToc(read, [{ path: "tasks/a.md", title: "A" }], [], undefined),
  );
  expect(plan.files[0]?.text).toBe(
    "# Tasks\n\nIntro.\n\n* [Old](old.md)\n\nMore.\n\n* [A](a.md)\n",
  );
  // Linked already, in any form: nothing.
  for (const line of ["* [x](a.md)", "- [x](./a.md)", "* [x](/tasks/a.md)"]) {
    const again = ok(
      planToc(
        files({ "tasks/index.md": `# Tasks\n\n${line}\n` }),
        [{ path: "tasks/a.md", title: "A" }],
        [],
        undefined,
      ),
    );
    expect(again.files).toEqual([]);
    expect(again.present).toEqual(["tasks/a.md"]);
  }
  // A link in a code block is not one.
  const fenced = ok(
    planToc(
      files({ "tasks/index.md": "# Tasks\n\n```\n* [x](a.md)\n```\n" }),
      [{ path: "tasks/a.md", title: "A" }],
      [],
      undefined,
    ),
  );
  expect(fenced.files[0]?.text).toContain("```\n\n* [A](a.md)\n");
  // A target in angle brackets, with a space.
  const angled = ok(
    planToc(
      files({ "tasks/index.md": "# Tasks\n\n* [x](<a b.md>)\n" }),
      [{ path: "tasks/a b.md", title: "A" }],
      [],
      undefined,
    ),
  );
  expect(angled.present).toEqual(["tasks/a b.md"]);
  // An indented ``` is not a fence, as validate reads it.
  const indented = ok(
    planToc(
      files({
        "tasks/index.md":
          "# Tasks\n\n    ```bash\n\n* [x](a.md)\n\n```\ncode [y](b.md)\n```\n",
      }),
      [
        { path: "tasks/a.md", title: "A" },
        { path: "tasks/b.md", title: "B" },
      ],
      [],
      undefined,
    ),
  );
  expect(indented.present).toEqual(["tasks/a.md"]);
  // A shorter run does not close a longer fence.
  const nested = ok(
    planToc(
      files({
        "tasks/index.md": "# Tasks\n\n````md\n```\n* [x](a.md)\n```\n````\n",
      }),
      [{ path: "tasks/a.md", title: "A" }],
      [],
      undefined,
    ),
  );
  expect(nested.present).toEqual([]);
  // CRLF kept.
  const crlf = ok(
    planToc(
      files({ "tasks/index.md": "# Tasks\r\n\r\n* [Old](old.md)\r\n" }),
      [{ path: "tasks/a.md", title: "A" }],
      [],
      undefined,
    ),
  );
  expect(crlf.files[0]?.text).toBe(
    "# Tasks\r\n\r\n* [Old](old.md)\r\n* [A](a.md)\r\n",
  );
});

test("planToc makes a new index.md with a heading, linked from its parent", () => {
  const read = files({ "index.md": "# B\n\n* [Tasks](tasks/index.md)\n" });
  const plan = ok(
    planToc(read, [{ path: "risks/r.md", title: "R" }], [], undefined),
  );
  expect(plan.files.map((f) => [f.path, f.before, f.text])).toEqual([
    [
      "index.md",
      "# B\n\n* [Tasks](tasks/index.md)\n",
      "# B\n\n* [Tasks](tasks/index.md)\n* [Risks](risks/index.md)\n",
    ],
    ["risks/index.md", null, "# Risks\n\n* [R](r.md)\n"],
  ]);
  // A directory init does not make needs --heading.
  const none = planToc(read, [{ path: "x/r.md", title: "R" }], [], undefined);
  expect("error" in none && none.code).toBe("usage");
  const given = ok(planToc(read, [{ path: "x/r.md", title: "R" }], [], "Xs"));
  expect(given.files.at(-1)?.text).toBe("# Xs\n\n* [R](r.md)\n");
  // --heading is for an init directory too (a bundle in another
  // language), and names one directory.
  const ja = ok(
    planToc(read, [{ path: "risks/r.md", title: "R" }], [], "リスク"),
  );
  expect(ja.files.at(-1)?.text).toBe("# リスク\n\n* [R](r.md)\n");
  expect(
    planToc(
      read,
      [
        { path: "risks/r.md", title: "R" },
        { path: "x/r.md", title: "R" },
      ],
      [],
      "Xs",
    ),
  ).toMatchObject({ code: "usage" });
  const two = planToc(
    files({ "index.md": "# B\n" }),
    [
      { path: "x/r.md", title: "R" },
      { path: "y/r.md", title: "R" },
    ],
    [],
    "Xs",
  );
  expect("error" in two && two.code).toBe("usage");
  // A link to the directory links its index.md.
  const dirForm = ok(
    planToc(
      files({ "index.md": "# B\n\n* [Risks](risks/)\n" }),
      [{ path: "risks/r.md", title: "R" }],
      [],
      undefined,
    ),
  );
  expect(dirForm.files.map((f) => f.path)).toEqual(["risks/index.md"]);
  // No parent index.md to link it from.
  const orphan = planToc(read, [{ path: "a/b/r.md", title: "R" }], [], "Bs");
  expect("error" in orphan && orphan.code).toBe("no-parent-index");
});

test("planToc removes the lines that link to a path", () => {
  const read = files({
    "tasks/index.md": "# Tasks\n\n* [A](a.md)\n* [Old](old.md)\n",
  });
  const plan = ok(
    planToc(read, [], ["tasks/old.md", "tasks/none.md"], undefined),
  );
  expect(plan.files[0]?.text).toBe("# Tasks\n\n* [A](a.md)\n");
  expect(plan.absent).toEqual(["tasks/none.md"]);
  // CRLF with no newline at the end: the line before ends the file.
  const crlf = ok(
    planToc(
      files({ "tasks/index.md": "# Tasks\r\n* [A](a.md)\r\n* [Old](old.md)" }),
      [],
      ["tasks/old.md"],
      undefined,
    ),
  );
  expect(crlf.files[0]?.text).toBe("# Tasks\r\n* [A](a.md)\r\n");
  // No index.md at the root: refused, not made.
  const root = planToc(
    files({}),
    [{ path: "r.md", title: "R" }],
    [],
    undefined,
  );
  expect("error" in root && root.code).toBe("no-parent-index");
});

test("index previews, writes, and refuses as the writing commands do", async () => {
  const dir = await bundle();
  const preview = await cli(["index", "tasks/a", "--bundle", dir]);
  expect(preview.code).toBe(0);
  expect(preview.text).toContain("+* [Task A](a.md)");
  expect(await readFile(join(dir, "tasks/index.md"), "utf8")).not.toContain(
    "a.md",
  );
  const wrote = await cli([
    "index",
    "tasks/a.md",
    "--remove",
    "tasks/old",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(wrote.code).toBe(0);
  expect(JSON.parse(wrote.text).written).toBe(true);
  expect(await readFile(join(dir, "tasks/index.md"), "utf8")).toBe(
    "# Tasks\n\n* [Task A](a.md)\n",
  );
  // Again: nothing to write.
  const again = await cli([
    "index",
    "tasks/a.md",
    "--bundle",
    dir,
    "--write",
    "--format",
    "json",
  ]);
  expect(JSON.parse(again.text)).toMatchObject({
    files: [],
    present: ["tasks/a.md"],
    written: false,
  });
  // --remove takes a path on disk too.
  await cli(["index", "tasks/old.md", "--bundle", dir, "--write"]);
  const cwd = process.cwd();
  process.chdir(join(dir, ".."));
  try {
    const removed = await cli([
      "index",
      "--remove",
      join(dir.split("/").at(-1) ?? "", "tasks/old.md"),
      "--bundle",
      dir,
      "--write",
    ]);
    expect(removed.code).toBe(0);
  } finally {
    process.chdir(cwd);
  }
  expect(await readFile(join(dir, "tasks/index.md"), "utf8")).toBe(
    "# Tasks\n\n* [Task A](a.md)\n",
  );
  // From inside the bundle, a bare name is read on disk too.
  await cli(["index", "tasks/old.md", "--bundle", dir, "--write"]);
  process.chdir(join(dir, "tasks"));
  try {
    await cli(["index", "--remove", "old.md", "--bundle", "..", "--write"]);
  } finally {
    process.chdir(cwd);
  }
  expect(await readFile(join(dir, "tasks/index.md"), "utf8")).toBe(
    "# Tasks\n\n* [Task A](a.md)\n",
  );
  // Linked nowhere, a path on disk is reported as the bundle path.
  process.chdir(join(dir, "tasks"));
  try {
    const none = await cli(["index", "--remove", "gone.md", "--bundle", ".."]);
    expect(none.text).toContain("tasks/gone.md");
  } finally {
    process.chdir(cwd);
  }
  // "#" is part of the name, not a fragment.
  await writeFile(
    join(dir, "tasks/index.md"),
    "# Tasks\n\n* [C](c.md)\n* [C sharp](c%23.md)\n",
  );
  await cli(["index", "--remove", "tasks/c#.md", "--bundle", dir, "--write"]);
  expect(await readFile(join(dir, "tasks/index.md"), "utf8")).toBe(
    "# Tasks\n\n* [C](c.md)\n",
  );
  await writeFile(join(dir, "tasks/index.md"), "# Tasks\n\n* [Task A](a.md)\n");
  // An index.md that is not UTF-8 is refused, not written back replaced.
  const sjis = Buffer.from([
    0x23, 0x20, 0x83, 0x5e, 0x83, 0x58, 0x83, 0x4e, 0x0a,
  ]);
  await writeFile(join(dir, "tasks/index.md"), sjis);
  const refused = await cli([
    "index",
    "tasks/a.md",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(refused.code).toBe(1);
  expect(refused.error).toContain("not UTF-8");
  expect(await readFile(join(dir, "tasks/index.md"))).toEqual(sjis);
  // One it does not read (the root, when tasks/index.md is there) may be
  // anything.
  const root = await readFile(join(dir, "index.md"));
  await writeFile(join(dir, "index.md"), sjis);
  await writeFile(join(dir, "tasks/index.md"), "# Tasks\n");
  expect(
    (await cli(["index", "tasks/a.md", "--bundle", dir, "--write"])).code,
  ).toBe(0);
  await writeFile(join(dir, "index.md"), root);
  await writeFile(join(dir, "tasks/index.md"), "# Tasks\n\n* [Task A](a.md)\n");
  // A new directory: index.md made, the root links to it.
  await mkdir(join(dir, "notes"));
  await writeFile(join(dir, "notes/n.md"), doc("N"));
  expect((await cli(["index", "notes/n.md", "--bundle", dir])).code).toBe(2);
  const made = await cli([
    "index",
    "notes/n.md",
    "--heading",
    "Notes",
    "--bundle",
    dir,
    "--write",
  ]);
  expect(made.code).toBe(0);
  expect(await readFile(join(dir, "notes/index.md"), "utf8")).toBe(
    "# Notes\n\n* [N](n.md)\n",
  );
  expect(await readFile(join(dir, "index.md"), "utf8")).toContain(
    "* [Tasks](tasks/index.md)\n* [Notes](notes/index.md)\n",
  );
});

test("index: usage errors and a bundle not migrated", async () => {
  const dir = await bundle();
  expect((await cli(["index", "--bundle", dir])).code).toBe(2);
  expect((await cli(["index", "tasks/none.md", "--bundle", dir])).code).toBe(2);
  expect(
    (await cli(["index", "--remove", "tasks/index.md", "--bundle", dir])).code,
  ).toBe(2);
  await rm(join(dir, "adaptrace.yml"));
  const old = await cli(["index", "tasks/a.md", "--bundle", dir, "--write"]);
  expect(old.code).toBe(1);
  expect(await stat(join(dir, "tasks/index.md")).then((s) => s.size)).toBe(
    "# Tasks\n\n* [Old](old.md)\n".length,
  );
});
