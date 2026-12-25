import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  cp,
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
import { loadBundle } from "../src/core/bundle";
import { parseDocument } from "../src/core/frontmatter";
import { lifecycle, phaseOf } from "../src/core/lifecycle";
import { asked } from "./ask";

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
    "work_state=to_do",
  ]);
  expect(code).toBe(0);
  const out = io.out();
  expect(out).toContain(
    "tasks/confirm-csv.md  (not written; --write creates it)",
  );
  // type and title first, then the keys given, then the dates.
  expect(out).toMatch(
    /---\ntype: Task\ntitle: CSV出力の仕様を確認する\nderived_from: \/communications\/2026-11-27-call.md\nwork_state: to_do\ncreated: \{ by: adaptrace\/[^,]+, at: (?<at>[^ ]+) \}\nmodified: \{ by: adaptrace\/[^,]+, at: \k<at> \}\ngenerated: \{ by: adaptrace\/[^,]+, at: \k<at> \}\ncontent_sha256: \{ frontmatter: "v2:[0-9a-f]{64}", body: "v2:[0-9a-f]{64}" \}\n---/,
  );
  expect(out).toContain("no 'owner': recommended for a new Task");
  expect(out).not.toContain("no 'work_state'");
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
    "decision_state=accepted",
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
    "decision_state=proposed",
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
      "no 'work_state': recommended for a new Task",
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
  expect(io.err()).toContain("--set is only for config, new and set");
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

test("new --body-file <document>.body takes the body written beside it, removes that file, and writes created apart (ADR-110)", async () => {
  const dir = await copy();
  try {
    capture();
    const full = join(dir, "tasks/taken.md");
    await Bun.write(`${full}.body`, "\n# Taken\n\nThe body taken in.\r\n");
    const code = await run([
      "new",
      "tasks/taken",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "Taken",
      "--body-file",
      `${full}.body`,
      "--by",
      "human:last",
      "--at",
      "2025-06-01T10:00:00+09:00",
      "--created-by",
      "human:first",
      "--created-at",
      "2025-04-01T09:30:00+09:00",
      "--write",
    ]);
    expect(code).toBe(0);
    const text = await readFile(full, "utf8");
    expect(text).toStartWith("---\ntype: Task\ntitle: Taken\n");
    expect(text).toContain(
      "created: { by: human:first, at: 2025-04-01T09:30:00+09:00 }",
    );
    expect(text).toContain(
      "modified: { by: human:last, at: 2025-06-01T10:00:00+09:00 }",
    );
    expect(text).toContain(
      "generated: { by: human:last, at: 2025-06-01T10:00:00+09:00 }",
    );
    expect(text).toEndWith("---\n\n# Taken\n\nThe body taken in.\n");
    expect(await stat(`${full}.body`).catch(() => null)).toBeNull();
    // As recorded: no change without a record.
    mock.restore();
    const io = capture();
    await run(["validate", dir, "--format", "json"]);
    expect(io.out()).not.toContain("tasks/taken.md");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new refuses a .body that has a frontmatter, a path taken, and a --created-at later than --at", async () => {
  const dir = await copy();
  try {
    const full = join(dir, "tasks/fm.md");
    await Bun.write(`${full}.body`, "---\ntype: Task\n---\n\nBody.\n");
    const base = [
      "new",
      "tasks/fm",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "FM",
    ];
    let io = capture();
    expect(await run([...base, "--body-file", `${full}.body`])).toBe(2);
    expect(io.err()).toContain("starts with '---'");
    await Bun.write(full, "---\ntype: Task\ntitle: FM\n---\n\nBody.\n");
    mock.restore();
    // Another file as the body: the path is taken, as before.
    io = capture();
    const other = join(dir, "body.txt");
    await Bun.write(other, "Body.\n");
    expect(await run([...base, "--body-file", other])).toBe(2);
    expect(io.err()).toContain("already exists");
    mock.restore();
    io = capture();
    expect(
      await run([
        "new",
        "tasks/late",
        "--bundle",
        dir,
        "--type",
        "Task",
        "--title",
        "Late",
        "--at",
        "2025-04-01T09:30:00+09:00",
        "--created-at",
        "2025-05-01T09:30:00+09:00",
      ]),
    ).toBe(2);
    expect(io.err()).toContain(
      "--created-at 2025-05-01T09:30:00+09:00 is later than --at",
    );
    mock.restore();
    io = capture();
    expect(
      await run([
        ...base.slice(0, 1),
        "tasks/blank",
        ...base.slice(2, 4),
        "--type",
        "Task",
        "--title",
        "B",
        "--created-by",
        " ",
      ]),
    ).toBe(2);
    expect(io.err()).toContain("--created-by must not be empty");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("new --files records the SHA-256 of the files named, and refuses without one", async () => {
  const dir = await copy();
  try {
    await Bun.write(join(dir, "spec.txt"), "the spec\r\n");
    const io = capture();
    const code = await run([
      "new",
      "tasks/spec",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "Spec",
      "--set",
      "resource=../spec.txt",
      "--files",
      "--write",
    ]);
    expect(code).toBe(0);
    const text = await readFile(join(dir, "tasks/spec.md"), "utf8");
    // As stale reads the file: CRLF as LF.
    const sha = new Bun.CryptoHasher("sha256")
      .update("the spec\n")
      .digest("hex");
    expect(text).toContain(
      `resource: ../spec.txt\nresource_sha256: ${sha}\ncreated:`,
    );
    mock.restore();
    const stale = capture();
    await run(["stale", "--bundle", dir, "--format", "json"]);
    expect(stale.out()).not.toContain("resource-unrecorded");
    expect(io.err()).toBe("");
    mock.restore();
    // No local file to record: refused, nothing written.
    const none = capture();
    const refused = await run([
      "new",
      "tasks/none",
      "--bundle",
      dir,
      "--type",
      "Task",
      "--title",
      "None",
      "--files",
      "--write",
      "--format",
      "json",
    ]);
    expect(refused).not.toBe(0);
    expect(none.out() + none.err()).toContain("no-local-file");
    expect(await stat(join(dir, "tasks/none.md")).catch(() => null)).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// --finalize (FR-010, FR-011): made and finalized in one write.
const made = (dir: string, type: string, more: string[] = []) =>
  asked([
    ...["new", "x/a", "--bundle", dir, "--type", type, "--title", "決定"],
    ...["--at", "2026-11-28T10:00:00+09:00", ...more],
  ]);
const copies: string[] = [];
async function kept(): Promise<string> {
  const dir = await copy();
  copies.push(dir);
  return dir;
}
afterAll(async () => {
  for (const d of copies) await rm(d, { recursive: true, force: true });
});
const FINAL = ["--finalize", "--by", "human:sato"];

test("new --finalize makes what new and then finalize make", async () => {
  const cases: [string, string[], string[]][] = [
    ["Meeting", [], ["--agreed-by", "佐藤", "--basis", CALL]],
    ["Decision", [`derived_from=${CALL}`], ["--decision-state", "accepted"]],
    ["Approval", ["status=draft"], ["--decision-state", "rejected"]],
    ["Evidence", ["resource=./a.txt"], []],
  ];
  for (const [type, set, more] of cases) {
    const [one, two] = [await kept(), await kept()];
    for (const dir of [one, two]) {
      await mkdir(join(dir, "x"));
      await writeFile(join(dir, "x/a.txt"), "one\n");
    }
    const keys = set.flatMap((s) => ["--set", s]);
    const { code, json } = await made(one, type, [
      ...[...keys, ...FINAL, ...more, "--write"],
    ]);
    expect([type, code, json.written]).toEqual([type, 0, true]);
    const files = set[0]?.startsWith("resource") ? ["--files"] : [];
    await made(two, type, [
      ...[...keys, "--by", "human:sato", ...files, "--write"],
    ]);
    const finalized = await asked([
      ...["finalize", "x/a", "--bundle", two, "--by", "human:sato"],
      ...["--at", "2026-11-28T10:00:01+09:00", ...more, "--write"],
    ]);
    expect(finalized.code).toBe(0);
    const read = async (dir: string) => {
      const parsed = parseDocument(await readFile(join(dir, "x/a.md"), "utf8"));
      const fm = (parsed.ok && parsed.frontmatter) || {};
      return JSON.parse(JSON.stringify(fm).replaceAll("10:00:01", "10:00:00"));
    };
    expect(await read(one)).toEqual(await read(two));
    expect(phaseOf(lifecycle(await loadBundle(one)), "x/a.md")).toMatchObject({
      phase: "fixed",
    });
  }
});

test("new --finalize refuses what is to be a draft first, and says how", async () => {
  const dir = await kept();
  const accepted = ["--decision-state", "accepted"];
  const cases: [string, string[], string][] = [
    ["Decision", [...accepted, "--set", `supersedes=${CALL}`], "supersedes"],
    ["Decision", [...accepted, "--set", `amends=${CALL}`], "amends"],
    ["Task", [], "leave out --finalize"],
    ["Decision", ["--set", "decision_state=accepted"], "--decision-state"],
    ["Decision", [], "--decision-state"],
    ["Meeting", accepted, "--decision-state"],
    ["Meeting", ["--set", "snapshot=x"], "snapshot"],
    ["Meeting", ["--set", "status=deprecated"], "does not take status"],
  ];
  for (const [type, more, message] of cases) {
    const { code, json } = await made(dir, type, [...FINAL, ...more]);
    expect([type, code]).toEqual([type, 2]);
    expect(json.refused[0].message).toContain(message);
  }
  const waits = await made(dir, "Decision", [
    ...[...FINAL, "--decision-state", "deferred", "--write"],
  ]);
  expect(waits.json.refused[0]).toMatchObject({
    code: "decision-not-final",
    // There is no document for one to change.
    command: null,
  });
  expect(waits.json.refused[0].message).toContain(
    "leave out --finalize and give --set decision_state=deferred",
  );
  const none = await made(dir, "Evidence", [
    ...[...FINAL, "--set", "resource=./none.txt", "--write"],
  ]);
  expect(none.json.refused[0].code).toBe("unreadable-file");
  for (const inside of ["../log.md", "./a.md", "/x/a.md"]) {
    const { json } = await made(dir, "Evidence", [
      ...[...FINAL, "--set", `resource=${inside}`, "--write"],
    ]);
    expect(json.refused[0]).toMatchObject({
      code: "resource-in-bundle",
      command: null,
    });
  }
  // What cannot be added after is told in the preview.
  const lacks = await made(dir, "Decision", [...FINAL, ...accepted]);
  expect(lacks.json.confirm[0]).toContain("--agreed-by, --agreed-at, --basis");
  expect((await made(dir, "Meeting", FINAL)).json.confirm).toEqual([]);
  expect(await stat(join(dir, "x")).catch(() => null)).toBeNull();
  // Who records it is not guessed.
  const nobody = await made(dir, "Meeting", ["--finalize"]);
  expect(nobody.json.refused[0].message).toContain("--by");
  // What only a finalize records.
  for (const option of ["agreed-by", "agreed-at", "basis", "decision-state"]) {
    const { code, json } = await made(dir, "Meeting", [`--${option}`, "x"]);
    expect(code).toBe(2);
    expect(json.refused[0].message).toContain("--finalize");
  }
});
