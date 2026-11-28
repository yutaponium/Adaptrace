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
  // type and title first, then the keys given, then generated.
  expect(out).toMatch(
    /---\ntype: Task\ntitle: CSV出力の仕様を確認する\nderived_from: \/communications\/2026-11-27-call.md\nstate: to_do\ngenerated:/,
  );
  expect(out).toContain("no 'owner': recommended for a new Task");
  expect(out).not.toContain("no 'state'");
  expect(await stat(join(FIXTURE, "tasks")).catch(() => null)).toBeNull();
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
