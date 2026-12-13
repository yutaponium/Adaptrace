import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";

const FIXTURE = "tests/fixtures/communication";
const CALL = "/communications/2026-11-27-call.md";

afterEach(() => {
  mock.restore();
});

async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-new-"));
  await cp(FIXTURE, dir, { recursive: true });
  return dir;
}

function capture() {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  return {
    out: () => log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: () => error.mock.calls.map((c) => String(c[0])).join("\n"),
  };
}

test("new shows the document and its missing recommended keys, and writes nothing", async () => {
  const io = capture();
  const code = await run([
    "new",
    "tasks/confirm-csv",
    "--bundle",
    FIXTURE,
    "--type",
    "Task",
    "--title",
    "CSV出力の仕様を確認する",
    "--set",
    `derived_from=${CALL}`,
    "--set",
    "state=to_do",
  ]);
  expect(code).toBe(0);
  const out = io.out();
  expect(out).toContain(
    "tasks/confirm-csv.md  (not written; --write creates it)",
  );
  // type and title first, then the keys given, then the dates.
  expect(out).toMatch(
    /---\ntype: Task\ntitle: CSV出力の仕様を確認する\nderived_from: \/communications\/2026-11-27-call.md\nstate: to_do\ncreated: \{ by: adaptrace\/[^,]+, at: (?<at>[^ ]+) \}\nmodified: \{ by: adaptrace\/[^,]+, at: \k<at> \}\ngenerated: \{ by: adaptrace\/[^,]+, at: \k<at> \}\ncontent_sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \}\n---/,
  );
  expect(out).toContain("no 'owner': recommended for a new Task");
  expect(out).not.toContain("no 'state'");
  expect(await stat(join(FIXTURE, "tasks")).catch(() => null)).toBeNull();
});

test("new --set sources writes titles that count as the basis", async () => {
  const io = capture();
  const code = await run([
    "new",
    "requirements/r.md",
    "--bundle",
    FIXTURE,
    "--type",
    "Requirement",
    "--title",
    "R",
    "--set",
    "sources=RFP v2",
    "--set",
    "sources=../files/rfp.pdf",
  ]);
  expect(code).toBe(0);
  const out = io.out();
  expect(out).toContain("  - title: RFP v2\n");
  // Not guessed to be a file.
  expect(out).toContain("  - title: ../files/rfp.pdf\n");
  expect(out).not.toContain("recommended for a new Requirement");
  expect(out).not.toContain("invalid-sources");
});

test("new --set sources=null is refused", async () => {
  capture();
  expect(
    await run([
      "new",
      "requirements/w.md",
      "--bundle",
      FIXTURE,
      "--type",
      "Requirement",
      "--title",
      "W",
      "--set",
      "sources=null",
    ]),
  ).toBe(2);
});

test("new --set derived_from=null records that there is none", async () => {
  const io = capture();
  const code = await run([
    "new",
    "decisions/root.md",
    "--bundle",
    FIXTURE,
    "--type",
    "Decision",
    "--title",
    "Root",
    "--set",
    "state=accepted",
    "--set",
    "derived_from=null",
    "--set",
    "derived_from=~",
  ]);
  expect(code).toBe(0);
  expect(io.out()).toContain("\nderived_from: null\n");
  expect(io.out()).not.toContain("recommended for a new Decision");
  expect(
    await run([
      "new",
      "decisions/root.md",
      "--bundle",
      FIXTURE,
      "--type",
      "Decision",
      "--title",
      "Root",
      "--set",
      "derived_from=~",
      "--set",
      "derived_from=/requirements/csv-export.md",
    ]),
  ).toBe(2);
});

test("new --set key=null records that there is none, for any key", async () => {
  const io = capture();
  const code = await run([
    "new",
    "requests/new-feature.md",
    "--bundle",
    FIXTURE,
    "--type",
    "Change Request",
    "--title",
    "New feature",
    "--set",
    "state=proposed",
    "--set",
    "requested_by=sato",
    "--set",
    "received_at=~",
    "--set",
    "changes=null",
    "--set",
    "participants=NULL",
  ]);
  expect(code).toBe(0);
  expect(io.out()).toContain("\nchanges: null\n");
  expect(io.out()).toContain("\nreceived_at: null\n");
  // A list key set to null is null, not a list.
  expect(io.out()).toContain("\nparticipants: null\n");
  expect(io.out()).not.toContain("recommended for a new Change Request");
  // A null datetime is not a datetime of the wrong form.
  expect(io.out()).not.toContain("invalid-datetime");
  expect(
    await run([
      "new",
      "tasks/t.md",
      "--bundle",
      FIXTURE,
      "--type",
      "Task",
      "--title",
      "T",
      "--set",
      "owner=null",
      "--set",
      "owner=sato",
    ]),
  ).toBe(2);
});

test("new --write creates the file, and a key given twice becomes a list", async () => {
  const dir = await copy();
  try {
    capture();
    const code = await run([
      "new",
      "communications/2026-11-29-mail.md",
      "--bundle",
      dir,
      "--type",
      "Communication",
      "--title",
      "納期の確認",
      "--set",
      "occurred_at=2026-11-29T10:00:00+09:00",
      "--set",
      "channel=email",
      "--set",
      "participants=田中",
      "--set",
      "participants=佐藤",
      "--by",
      "human:tanaka",
      "--write",
    ]);
    expect(code).toBe(0);
    const text = await readFile(
      join(dir, "communications/2026-11-29-mail.md"),
      "utf8",
    );
    expect(text).toContain("participants:\n  - 田中\n  - 佐藤\n");
    expect(text).toContain("by: human:tanaka");
    expect(text).toContain("\n# 納期の確認\n");
    // Written once: a second run finds it.
    const again = capture();
    expect(
      await run([
        "new",
        "communications/2026-11-29-mail.md",
        "--bundle",
        dir,
        "--type",
        "Communication",
        "--title",
        "x",
      ]),
    ).toBe(2);
    expect(again.err()).toContain("already exists");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new does not write a document with errors and exits 1", async () => {
  const dir = await copy();
  try {
    const io = capture();
    const code = await run([
      "new",
      "tasks/broken",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "壊れた依存先",
      "--set",
      "depends_on=/requirements/missing.md",
      "--write",
      "--format",
      "json",
    ]);
    expect(code).toBe(1);
    const result = JSON.parse(io.out());
    expect(result.written).toBe(false);
    expect(result.writeError).toContain("would have errors");
    expect(
      result.issues.some(
        (i: { code: string }) => i.code === "dependency-target",
      ),
    ).toBe(true);
    expect(
      result.missingRecommended.map((i: { message: string }) => i.message),
    ).toEqual([
      "no 'state': recommended for a new Task",
      "no 'owner': recommended for a new Task",
    ]);
    expect(
      await stat(join(dir, "tasks/broken.md")).catch(() => null),
    ).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new reads the body from a file", async () => {
  const dir = await copy();
  try {
    const body = join(dir, "body.txt");
    await Bun.write(body, "# 電話の記録\n\n仕様を確認した。\n");
    const io = capture();
    expect(
      await run([
        "new",
        "communications/note",
        "--bundle",
        dir,
        "--type",
        "Communication",
        "--title",
        "電話",
        "--body-file",
        body,
      ]),
    ).toBe(0);
    expect(io.out()).toContain("---\n\n# 電話の記録\n\n仕様を確認した。");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new: usage errors", async () => {
  const io = capture();
  const base = ["--bundle", FIXTURE, "--type", "Task", "--title", "t"];
  expect(await run(["new", "--bundle", FIXTURE])).toBe(2);
  expect(io.err()).toContain("new needs a path");
  expect(
    await run(["new", "tasks/a", "--bundle", FIXTURE, "--title", "t"]),
  ).toBe(2);
  expect(io.err()).toContain("new needs --type");
  expect(
    await run(["new", "tasks/a", "--bundle", FIXTURE, "--type", "Task"]),
  ).toBe(2);
  expect(io.err()).toContain("new needs --title");
  expect(await run(["new", "tasks/a", ...base, "--set", "owner"])).toBe(2);
  expect(io.err()).toContain("--set needs key=value, not 'owner'");
  expect(await run(["new", "tasks/a", ...base, "--set", "title=x"])).toBe(2);
  expect(io.err()).toContain("--set cannot give 'title'");
  expect(await run(["new", "../outside", ...base])).toBe(2);
  expect(io.err()).toContain("is outside the bundle");
  expect(await run(["new", "tasks/index.md", ...base])).toBe(2);
  expect(io.err()).toContain("reserved OKF file");
  expect(
    await run(["new", "tasks/a", ...base, "--body-file", "no/such/file"]),
  ).toBe(2);
  expect(io.err()).toContain("cannot read --body-file");
  expect(await run(["validate", FIXTURE, "--set", "a=b"])).toBe(2);
  expect(io.err()).toContain("--set is only for new");
});

test("new: --set constructor=x is a plain key", async () => {
  const io = capture();
  expect(
    await run([
      "new",
      "tasks/a",
      "--bundle",
      FIXTURE,
      "--type",
      "Task",
      "--title",
      "t",
      "--set",
      "constructor=x",
      "--format",
      "json",
    ]),
  ).toBe(0);
  expect(JSON.parse(io.out()).content).toContain("\nconstructor: x\n");
});

test("new does not write a document that closes a cycle in another document", async () => {
  const dir = await copy();
  try {
    const io = capture();
    const code = await run([
      "new",
      "tasks/loop",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "循環",
      "--set",
      "depends_on=/requirements/csv-export.md",
      "--write",
    ]);
    // csv-export does not depend on tasks/loop yet: no cycle, written.
    expect(code).toBe(0);
    await rm(join(dir, "tasks/loop.md"));
    await Bun.write(
      join(dir, "requirements/csv-export.md"),
      (await readFile(join(dir, "requirements/csv-export.md"), "utf8")).replace(
        "---\n",
        "---\ndepends_on: /tasks/loop.md\n",
      ),
    );
    const again = capture();
    expect(
      await run([
        "new",
        "tasks/loop",
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        "循環",
        "--set",
        "depends_on=/requirements/csv-export.md",
        "--write",
      ]),
    ).toBe(1);
    expect(again.out()).toContain("[dependency-cycle]");
    expect(again.out()).toContain("would have errors");
    expect(await stat(join(dir, "tasks/loop.md")).catch(() => null)).toBeNull();
    void io;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new reads a bundle path, refuses a path from here that names another place, and refuses node_modules", async () => {
  const dir = await copy();
  try {
    const io = capture();
    const base = ["--bundle", dir, "--type", "Task", "--title", "t"];
    // An absolute path in the bundle names another place as a bundle path.
    expect(await run(["new", join(dir, "tasks/abs"), ...base])).toBe(2);
    expect(io.err()).toContain(
      "for the file it names from here, give 'tasks/abs.md'",
    );
    // A bundle-absolute path to a new directory is a bundle path.
    expect(await run(["new", "/media/release", ...base])).toBe(0);
    expect(io.out()).toContain("media/release.md  (not written");
    const cwd = process.cwd();
    process.chdir(join(dir, "communications"));
    try {
      // From a directory in the bundle, a bundle path still means the same.
      expect(await run(["new", "communications/y", ...base])).toBe(0);
      expect(io.out()).toContain("communications/y.md  (not written");
      // A path from here whose first directory is not in the bundle.
      expect(await run(["new", "./sub/z", ...base])).toBe(2);
      expect(io.err()).toContain("give 'communications/sub/z.md'");
    } finally {
      process.chdir(cwd);
    }
    expect(await run(["new", "node_modules/x", ...base])).toBe(2);
    expect(io.err()).toContain("is under node_modules/");
    expect(await run(["new", "tasks/", ...base])).toBe(2);
    expect(io.err()).toContain("is a directory, not a document");
    expect(await run(["new", "./", ...base])).toBe(2);
    expect(await run(["new", "..\\outside", ...base])).toBe(2);
    expect(io.err()).toContain("must be a bundle path with '/'");
    expect(await run(["new", "C:/x", ...base])).toBe(2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new says to fix the errors first, not to add --write", async () => {
  const io = capture();
  expect(
    await run([
      "new",
      "tasks/b",
      "--bundle",
      FIXTURE,
      "--type",
      "Task",
      "--title",
      "t",
      "--set",
      "depends_on=/missing.md",
    ]),
  ).toBe(1);
  expect(io.out()).toContain("tasks/b.md  (not written; fix the errors first)");
});

test("new refuses a path under a symbolic link, and lists for one participant", async () => {
  const dir = await copy();
  const outside = await mkdtemp(join(tmpdir(), "adaptrace-outside-"));
  try {
    const { symlink } = await import("node:fs/promises");
    await symlink(outside, join(dir, "linked"));
    const io = capture();
    const base = ["--bundle", dir, "--type", "Task", "--title", "t"];
    expect(await run(["new", "linked/q", ...base, "--write"])).toBe(2);
    expect(io.err()).toContain("is under a symbolic link");
    expect(await run(["new", "Communications/q", ...base])).toBe(2);
    expect(io.err()).toContain(
      "'Communications' differs only in case or form from 'communications'",
    );
    expect(
      await run([
        "new",
        "communications/one",
        "--bundle",
        dir,
        "--type",
        "Communication",
        "--title",
        "  一人  ",
        "--set",
        "participants=sato",
        "--format",
        "json",
      ]),
    ).toBe(0);
    const content = JSON.parse(io.out()).content as string;
    expect(content).toContain("participants:\n  - sato\n");
    expect(content).toContain("title: 一人\n");
    expect(
      await run([
        "new",
        "tasks/w",
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        "  ",
      ]),
    ).toBe(2);
    expect(io.err()).toContain("title must not be empty");
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("new removes a BOM and CRLF from the body file", async () => {
  const dir = await copy();
  try {
    const body = join(dir, "body.txt");
    await Bun.write(body, "﻿# 見出し\r\n\r\n本文\r\n");
    const io = capture();
    const base = ["--bundle", dir, "--type", "Task", "--title", "t"];
    expect(
      await run([
        "new",
        "tasks/crlf",
        ...base,
        "--body-file",
        body,
        "--format",
        "json",
      ]),
    ).toBe(0);
    const content = JSON.parse(io.out()).content as string;
    expect(content).toContain("---\n\n# 見出し\n\n本文\n");
    expect(content).not.toContain("\r");
    expect(content).not.toContain("﻿");
    expect(await run(["new", "tasks/a:b", ...base])).toBe(2);
    expect(await run(["new", "requirements/csv-export.md/x", ...base])).toBe(2);
    expect(io.err()).toContain("is under 'requirements/csv-export.md', a file");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new --at writes created, modified and generated at that time, and a later stamp may use it too (ADR-110)", async () => {
  const dir = await copy();
  try {
    capture();
    const at = "2025-04-01T09:30:00+09:00";
    const code = await run([
      "new",
      "tasks/imported",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "Imported",
      "--set",
      `derived_from=${CALL}`,
      "--by",
      "human:first",
      "--at",
      at,
      "--write",
    ]);
    expect(code).toBe(0);
    const text = await readFile(join(dir, "tasks/imported.md"), "utf8");
    expect(text).toContain(`created: { by: human:first, at: ${at} }`);
    expect(text).toContain(`modified: { by: human:first, at: ${at} }`);
    expect(text).toContain(`generated: { by: human:first, at: ${at} }`);
    expect(text).toContain("content_sha256:");
    // The body written after, then recorded by its last author and time:
    // a time after created, as adopt keeps the dates of the original file.
    await Bun.write(
      join(dir, "tasks/imported.md"),
      `${text}\nThe body taken in.\n`,
    );
    const later = "2025-06-01T10:00:00+09:00";
    const stamped = await run([
      "stamp",
      "tasks/imported.md",
      "--bundle",
      dir,
      "--by",
      "human:last",
      "--at",
      later,
      "--write",
    ]);
    expect(stamped).toBe(0);
    const after = await readFile(join(dir, "tasks/imported.md"), "utf8");
    expect(after).toContain(`created: { by: human:first, at: ${at} }`);
    expect(after).toContain(`generated: { by: human:last, at: ${later} }`);
    expect(after).toContain(`modified: { by: human:last, at: ${later} }`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new refuses an --at in the future or without a UTC offset as a usage error", async () => {
  for (const at of ["2999-01-01T00:00:00Z", "2025-04-01T09:30:00"]) {
    const io = capture();
    const code = await run([
      "new",
      "tasks/x",
      "--bundle",
      FIXTURE,
      "--type",
      "Task",
      "--title",
      "X",
      "--at",
      at,
    ]);
    expect(code).toBe(2);
    expect(io.err()).toContain("--at");
    mock.restore();
  }
});

test("stamp may keep the by and at of new while no document records that version, and refuses it once one does (ADR-110)", async () => {
  const dir = await copy();
  try {
    capture();
    const same = ["--by", "human:a", "--at", "2025-04-01T09:30:00+09:00"];
    const make = (path: string, ...extra: string[]) =>
      run([
        "new",
        path,
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        path,
        ...extra,
        ...same,
        "--write",
      ]);
    const stamp = (path: string) =>
      run(["stamp", path, "--bundle", dir, ...same, "--write"]);
    const append = async (path: string, text: string) => {
      const full = join(dir, path);
      await Bun.write(full, `${await readFile(full, "utf8")}\n${text}\n`);
    };
    // A file with one commit: created and generated have the same by and
    // at, and nobody records that version yet.
    expect(await make("tasks/one")).toBe(0);
    await append("tasks/one.md", "The body taken in.");
    expect(await stamp("tasks/one.md")).toBe(0);
    const text = await readFile(join(dir, "tasks/one.md"), "utf8");
    expect(text).toContain(
      "generated: { by: human:a, at: 2025-04-01T09:30:00+09:00 }",
    );
    // A dependent records that version: the same by and at would hide a
    // change from it.
    expect(await make("tasks/two", "--set", "depends_on=/tasks/one.md")).toBe(
      0,
    );
    expect(await readFile(join(dir, "tasks/two.md"), "utf8")).toContain(
      "/tasks/one.md: { by: human:a, at: 2025-04-01T09:30:00+09:00",
    );
    await append("tasks/one.md", "Changed after.");
    const io = capture();
    expect(await stamp("tasks/one.md")).toBe(1);
    expect(io.err()).toContain("has a generated with this by and at");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("stamp keeps refusing the by and at of generated after the first record, and when a holder has them though the version cannot be read (ADR-110)", async () => {
  const dir = await copy();
  try {
    capture();
    const append = async (path: string, text: string) => {
      const full = join(dir, path);
      await Bun.write(full, `${await readFile(full, "utf8")}\n${text}\n`);
    };
    const stamp = (path: string, at: string) =>
      run([
        "stamp",
        path,
        "--bundle",
        dir,
        "--by",
        "human:a",
        "--at",
        at,
        "--write",
      ]);
    const first = "2025-04-01T09:30:00+09:00";
    const later = "2025-05-01T09:30:00+09:00";
    expect(
      await run([
        "new",
        "tasks/one",
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        "One",
        "--by",
        "human:a",
        "--at",
        first,
        "--write",
      ]),
    ).toBe(0);
    await append("tasks/one.md", "Body.");
    expect(await stamp("tasks/one.md", later)).toBe(0);
    // generated no longer as created: the same by and at again is refused,
    // though no document records the version.
    await append("tasks/one.md", "More.");
    let io = capture();
    expect(await stamp("tasks/one.md", later)).toBe(1);
    expect(io.err()).toContain("has a generated with this by and at");
    mock.restore();

    // A holder with the by and at, and a content_sha256 removed by hand.
    expect(
      await run([
        "new",
        "tasks/three",
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        "Three",
        "--by",
        "human:a",
        "--at",
        first,
        "--write",
      ]),
    ).toBe(0);
    await Bun.write(
      join(dir, "tasks/four.md"),
      `---\ntype: Task\ntitle: Four\ndepends_on: /tasks/three.md\ndependency_versions:\n  /tasks/three.md: { by: human:a, at: ${first} }\n---\n\n# Four\n`,
    );
    const full = join(dir, "tasks/three.md");
    await Bun.write(
      full,
      (await readFile(full, "utf8")).replace(/content_sha256: .*\n/, ""),
    );
    await append("tasks/three.md", "Changed.");
    io = capture();
    // The entry check refuses it first; the check of holders reads their
    // entries as written, so it would not let it through either.
    expect(await stamp("tasks/three.md", first)).toBe(1);
    expect(io.err()).toContain("it has no content_sha256");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("versionHeld reads the entries as written, whether or not the version of the document can be read", async () => {
  const { versionHeld } = await import("../src/stamp");
  const { loadBundle } = await import("../src/bundle");
  const dir = await copy();
  try {
    await Bun.write(
      join(dir, "tasks/four.md"),
      "---\ntype: Task\ntitle: Four\ndepends_on: /tasks/three.md\ndependency_versions:\n  /tasks/three.md: { by: human:a, at: 2025-04-01T09:30:00+09:00 }\n---\n\n# Four\n",
    );
    await Bun.write(
      join(dir, "tasks/three.md"),
      "---\ntype: Task\ntitle: Three\ngenerated: { by: human:a, at: 2025-04-01T09:30:00+09:00 }\n---\n\n# Three\n",
    );
    const bundle = await loadBundle(dir);
    const at = "2025-04-01T09:30:00+09:00";
    expect(versionHeld(bundle, "tasks/three.md", "human:a", at)).toBe(true);
    expect(versionHeld(bundle, "tasks/three.md", "human:b", at)).toBe(false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("stamp refuses the by and at of generated in a document whose modified is not as created, even with no holder", async () => {
  const dir = await copy();
  try {
    const at = "2025-04-01T09:30:00+09:00";
    const io = capture();
    // created as generated, modified by another: not as new wrote it.
    const created = await run([
      "new",
      "tasks/m",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "M",
      "--by",
      "human:a",
      "--at",
      at,
      "--write",
    ]);
    expect(created).toBe(0);
    const full = join(dir, "tasks/m.md");
    await Bun.write(
      full,
      `${(await readFile(full, "utf8")).replace(
        `modified: { by: human:a, at: ${at} }`,
        `modified: { by: adaptrace/3.0.0, at: ${at} }`,
      )}\nChanged.\n`,
    );
    const code = await run([
      "stamp",
      "tasks/m.md",
      "--bundle",
      dir,
      "--by",
      "human:a",
      "--at",
      at,
      "--write",
    ]);
    expect(code).toBe(1);
    expect(io.err()).toContain("has a generated with this by and at");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
