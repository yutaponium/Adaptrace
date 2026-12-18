// adaptrace info: what a skill checks first (ADR-115).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { candidates } from "../src/cli/commands/info";
import { zonedDate } from "../src/core/time";
import { FEATURES } from "../src/features";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-info-"));
  dirs.push(dir);
  return dir;
}

async function info(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(["info", ...args, "--format", "json"]);
  const text = log.mock.calls.map((c) => String(c[0])).join("\n");
  mock.restore();
  error.mockRestore();
  return { code, json: JSON.parse(text) };
}

test("info tells the version, its features and a migrated bundle with its date", async () => {
  const dir = await temp();
  await writeFile(
    join(dir, "adaptrace.yml"),
    "format: 2\ntimezone: Asia/Tokyo\n",
  );
  const before = zonedDate("Asia/Tokyo", new Date());
  const { code, json } = await info(["--bundle", dir]);
  const after = zonedDate("Asia/Tokyo", new Date());
  expect(code).toBe(0);
  expect(json.features).toEqual([...FEATURES]);
  expect(json.features).toContain("today");
  // What the VS Code extension needs for its Quick Fix (ADR-130).
  expect(json.features).toContain("issue-records");
  expect(json.features).toContain("expect-sha256");
  expect(json.bundle).toMatchObject({
    root: dir,
    found: true,
    config: "ok",
    migrated: true,
    format: 2,
    timezone: "Asia/Tokyo",
    migrate: null,
    message: null,
  });
  expect([before, after]).toContain(json.bundle.today);
});

test("info tells a bundle not migrated, not found, of an older format or unreadable", async () => {
  const dir = await temp();
  // No adaptrace.yml: a bundle of an earlier version, to migrate.
  let { code, json } = await info([dir]);
  expect(code).toBe(0);
  expect(json.bundle).toMatchObject({
    found: true,
    config: "missing",
    migrated: false,
    timezone: null,
    today: null,
  });
  expect(json.bundle.migrate).toContain("adaptrace migrate");
  // An older format is migrated too.
  await writeFile(join(dir, "adaptrace.yml"), "format: 1\n");
  ({ json } = await info([dir]));
  expect(json.bundle).toMatchObject({
    config: "older",
    migrated: false,
    format: 1,
  });
  expect(json.bundle.migrate).toContain("adaptrace migrate");
  // Without timezone: migrated, and no date.
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  ({ json } = await info([dir]));
  expect(json.bundle).toMatchObject({
    migrated: true,
    timezone: null,
    today: null,
  });
  // A newer format and an unreadable one: not migrated, nothing to run.
  await writeFile(join(dir, "adaptrace.yml"), "format: 99\n");
  ({ json } = await info([dir]));
  expect(json.bundle).toMatchObject({
    config: "newer",
    migrated: false,
    migrate: null,
  });
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\ntimezone: JST\n");
  ({ json } = await info([dir]));
  expect(json.bundle).toMatchObject({
    config: "invalid",
    migrated: false,
    migrate: null,
  });
  expect(json.bundle.message).toContain("timezone");
  // Not found: told, not refused.
  ({ code, json } = await info([join(dir, "nowhere")]));
  expect(code).toBe(0);
  expect(json.bundle).toMatchObject({
    found: false,
    migrated: false,
    migrate: null,
  });
});

test("candidates are the directories with adaptrace.yml up to two levels down", async () => {
  const dir = await temp();
  for (const d of [
    ".adaptrace",
    "docs/requirements",
    "tests/fixtures/a",
    "node_modules/pkg",
    ".git/x",
  ]) {
    await mkdir(join(dir, d), { recursive: true });
    await writeFile(join(dir, d, "adaptrace.yml"), "format: 2\n");
  }
  expect(candidates(dir)).toEqual([".adaptrace", "docs/requirements"]);
  await writeFile(join(dir, "adaptrace.yml"), "format: 2\n");
  expect(candidates(dir)).toEqual([".", ".adaptrace", "docs/requirements"]);
});
