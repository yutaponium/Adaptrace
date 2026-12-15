// adaptrace log: a line added to log.md under today's heading (ADR-116).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { planLog } from "../src/log";
import { zonedDate } from "../src/stamps";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function bundle(config = "format: 2\ntimezone: Asia/Tokyo\n") {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-log-"));
  dirs.push(dir);
  if (config !== "") await writeFile(join(dir, "adaptrace.yml"), config);
  return dir;
}

async function log(args: string[]) {
  const out = spyOn(console, "log").mockImplementation(() => {});
  const err = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(["log", ...args, "--format", "json"]);
  const text = out.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  return { code, json: JSON.parse(text) };
}

test("planLog puts the line under today's heading, newest first", () => {
  const text =
    "# Log\n\n## 2026-12-15\n\n* **Update**: a\n\n## 2026-12-14\n\n* **Creation**: b\n";
  const plan = planLog(text, "2026-12-15", "Creation", "c");
  expect(plan.text).toBe(
    "# Log\n\n## 2026-12-15\n\n* **Creation**: c\n* **Update**: a\n\n## 2026-12-14\n\n* **Creation**: b\n",
  );
  expect(plan).toMatchObject({
    newFile: false,
    newHeading: false,
    duplicate: false,
  });
});

test("planLog makes today's heading above the older ones, under the title", () => {
  const text = "# 変更履歴\n\n## 2026-12-14\n\n* **Creation**: b\n";
  const plan = planLog(text, "2026-12-15", "Update", "a");
  expect(plan.text).toBe(
    "# 変更履歴\n\n## 2026-12-15\n\n* **Update**: a\n\n## 2026-12-14\n\n* **Creation**: b\n",
  );
  expect(plan.newHeading).toBe(true);
});

test("planLog keeps a newer heading above, and adds to a log with no date heading", () => {
  const newer = planLog(
    "# Log\n\n## 2026-12-16\n\n* **Update**: x\n",
    "2026-12-15",
    "Update",
    "a",
  );
  expect(newer.text).toBe(
    "# Log\n\n## 2026-12-16\n\n* **Update**: x\n\n## 2026-12-15\n\n* **Update**: a\n",
  );
  const bare = planLog("# Log\n", "2026-12-15", "Update", "a");
  expect(bare.text).toBe("# Log\n\n## 2026-12-15\n\n* **Update**: a\n");
  const empty = planLog(
    "# Log\n\n## 2026-12-15\n",
    "2026-12-15",
    "Update",
    "a",
  );
  expect(empty.text).toBe("# Log\n\n## 2026-12-15\n\n* **Update**: a\n");
  const missing = planLog(null, "2026-12-15", "Update", "a");
  expect(missing.text).toBe("# Log\n\n## 2026-12-15\n\n* **Update**: a\n");
  expect(missing.newFile).toBe(true);
});

test("planLog skips headings in code blocks and finds a line already there", () => {
  const text =
    "# Log\n\n```\n## 2026-12-01\n```\n\n## 2026-12-15\n\n* **Update**: a\n";
  expect(planLog(text, "2026-12-15", "Update", "a").duplicate).toBe(true);
  const plan = planLog(text, "2026-12-15", "Update", "b");
  expect(plan.text).toBe(
    "# Log\n\n```\n## 2026-12-01\n```\n\n## 2026-12-15\n\n* **Update**: b\n* **Update**: a\n",
  );
});

test("log shows the line, writes it with --write, and not twice", async () => {
  const dir = await bundle();
  await writeFile(join(dir, "log.md"), "# Log\n");
  const today = zonedDate("Asia/Tokyo", new Date());
  const args = [dir, "--label", "Update", "--message", "updated [a](/a.md)"];
  let { code, json } = await log(args);
  expect(code).toBe(0);
  expect(json).toMatchObject({
    path: "log.md",
    line: "* **Update**: updated [a](/a.md)",
    newHeading: true,
    duplicate: false,
    written: false,
  });
  expect(await readFile(join(dir, "log.md"), "utf8")).toBe("# Log\n");
  ({ code, json } = await log([...args, "--write"]));
  expect(code).toBe(0);
  expect(json.written).toBe(true);
  expect(json.date).toBe(today);
  const after = await readFile(join(dir, "log.md"), "utf8");
  expect(after).toBe(
    `# Log\n\n## ${today}\n\n* **Update**: updated [a](/a.md)\n`,
  );
  ({ code, json } = await log([...args, "--write"]));
  expect(code).toBe(0);
  expect(json).toMatchObject({ duplicate: true, written: false });
  expect(await readFile(join(dir, "log.md"), "utf8")).toBe(after);
});

test("log creates log.md, and takes --timezone in place of adaptrace.yml's", async () => {
  const dir = await bundle("format: 2\n");
  const { code, json } = await log([
    dir,
    "--label",
    "Creation",
    "--message",
    "x",
    "--timezone",
    "UTC",
    "--write",
  ]);
  expect(code).toBe(0);
  expect(json).toMatchObject({ newFile: true, written: true });
  expect(await readFile(join(dir, "log.md"), "utf8")).toContain("# Log\n\n## ");
});

test("log refuses a bundle not migrated or without a time zone, and a wrong line", async () => {
  const refused = async (dir: string, extra: string[] = []) => {
    const r = await log([dir, "--label", "Update", "--message", "x", ...extra]);
    return { code: r.code, code0: r.json.refused?.[0]?.code };
  };
  expect(await refused(await bundle(""))).toEqual({
    code: 1,
    code0: "no-config",
  });
  expect(await refused(await bundle("format: 1\n"))).toEqual({
    code: 1,
    code0: "older-format",
  });
  expect(await refused(await bundle("format: 2\n"))).toEqual({
    code: 1,
    code0: "no-timezone",
  });
  const dir = await bundle();
  const err = spyOn(console, "error").mockImplementation(() => {});
  spyOn(console, "log").mockImplementation(() => {});
  expect(await run(["log", dir, "--label", "Up date", "--message", "x"])).toBe(
    2,
  );
  expect(
    await run(["log", dir, "--label", "Update", "--message", "a\nb"]),
  ).toBe(2);
  expect(await run(["log", dir, "--label", "Update", "--message", "  "])).toBe(
    2,
  );
  expect(await run(["log", dir, "--label", "Update"])).toBe(2);
  mock.restore();
  err.mockRestore();
});

test("log refuses a log.md nested too deep to read its headings", async () => {
  const dir = await bundle();
  const text = `# Log\n\n${">".repeat(50000)} x\n`;
  await writeFile(join(dir, "log.md"), text);
  const { code } = await log([
    "--bundle",
    dir,
    "--label",
    "Update",
    "--message",
    "m",
    "--write",
  ]);
  expect(code).toBe(1);
  expect(await readFile(join(dir, "log.md"), "utf8")).toBe(text);
});
