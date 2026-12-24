// The time zone of the times Adaptrace writes: adaptrace.yml's timezone
// (ADR-112).
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { isTimeZoneName, parseConfig, readConfig } from "../src/core/config";
import { documentHash } from "../src/core/hash";
import {
  isoSeconds,
  zonedDate,
  zonedSeconds,
  zoneOffset,
} from "../src/core/time";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

function hashed(text: string, path: string): string {
  const h = documentHash(text, path);
  if (h === null) throw new Error(`cannot hash ${path}`);
  return text.replace(
    /\n---\n/,
    `\ncontent_sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" }\n---\n`,
  );
}

const doc = (at: string) =>
  hashed(
    `---\ntype: Requirement\ntitle: A\ngenerated: { by: human:sato, at: ${at} }\n---\n\n# A\n\nFirst.\n`,
    "a.md",
  );

async function bundle(config: string, at: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-timezone-"));
  dirs.push(dir);
  await writeFile(join(dir, "adaptrace.yml"), config);
  // The body changed after the record: stamp records the change.
  await writeFile(join(dir, "a.md"), doc(at).replace("First.", "Second."));
  return dir;
}

async function cli(args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(args);
  const err = error.mock.calls.map((c) => String(c[0])).join("\n");
  log.mockRestore();
  error.mockRestore();
  mock.restore();
  return { code, err };
}

const generatedAt = (text: string) =>
  text.match(/^generated: \{ by: [^,]+, at: ([^ }]+) \}$/m)?.[1];

test("a time is written in a time zone's offset, and UTC with Z", () => {
  const winter = Date.parse("2026-01-15T03:04:05Z");
  const summer = Date.parse("2026-07-15T03:04:05Z");
  expect(zoneOffset("Asia/Tokyo", winter)).toBe("+09:00");
  expect(zoneOffset("America/New_York", winter)).toBe("-05:00");
  expect(zoneOffset("America/New_York", summer)).toBe("-04:00");
  expect(zoneOffset("Asia/Kolkata", winter)).toBe("+05:30");
  expect(zoneOffset("Not/A_Zone", winter)).toBeNull();
  expect(zonedSeconds("Asia/Tokyo", winter)).toBe("2026-01-15T12:04:05+09:00");
  expect(zonedSeconds("America/New_York", summer)).toBe(
    "2026-07-14T23:04:05-04:00",
  );
  expect(zonedSeconds("UTC", winter)).toBe("2026-01-15T03:04:05Z");
  expect(zonedSeconds(undefined, winter)).toBe("2026-01-15T03:04:05Z");
  // The date of the log.md heading is the zone's.
  expect(zonedDate("Asia/Tokyo", new Date("2026-01-15T20:00:00Z"))).toBe(
    "2026-01-16",
  );
  // A time moved past a record keeps the offset the write began with.
  expect(isoSeconds(winter, "2026-01-01T00:00:00+09:00")).toBe(
    "2026-01-15T12:04:05+09:00",
  );
  expect(isoSeconds(winter, "2026-01-01T00:00:00-0330")).toBe(
    "2026-01-14T23:34:05-03:30",
  );
  expect(isoSeconds(winter, "2026-01-01T00:00:00Z")).toBe(
    "2026-01-15T03:04:05Z",
  );
});

test("adaptrace.yml takes a timezone, and refuses one that is not a time zone", () => {
  expect(parseConfig("format: 3\ntimezone: Asia/Tokyo\n")).toEqual({
    state: "ok",
    format: 3,
    timezone: "Asia/Tokyo",
  });
  expect(parseConfig("format: 3\ntimezone: UTC\n")).toEqual({
    state: "ok",
    format: 3,
    timezone: "UTC",
  });
  expect(parseConfig("format: 3\n")).toEqual({ state: "ok", format: 3 });
  for (const text of [
    "format: 3\ntimezone: Asia/Tokio\n",
    // An offset, an abbreviation or a link name of no region (ADR-114).
    "format: 3\ntimezone: '+09:00'\n",
    "format: 3\ntimezone: JST\n",
    "format: 3\ntimezone: Japan\n",
    "format: 3\ntimezone: 9\n",
    "format: 3\ntimezone: [Asia/Tokyo]\n",
    "format: 3\ntimezone: Asia/Tokyo\ntimezone: UTC\n",
    "{ format: 3, timezone: UTC }\n",
  ]) {
    expect(parseConfig(text).state).toBe("invalid");
  }
});

test("stamp writes now in the bundle's time zone, and a time moved past a record keeps it", async () => {
  // A record a little ahead of the clock: the time written moves past it.
  const ahead = isoSeconds(Date.now() + 30_000);
  const dir = await bundle("format: 3\ntimezone: Asia/Tokyo\n", ahead);
  const args = ["stamp", "a", "--bundle", dir, "--by", "human:sato"];
  expect((await cli([...args, "--write"])).code).toBe(0);
  const at = generatedAt(await readFile(join(dir, "a.md"), "utf8"));
  expect(at).toMatch(/\+09:00$/);
  expect(Date.parse(at ?? "")).toBe(Date.parse(ahead) + 1000);

  // Without a time zone, UTC as before.
  const utc = await bundle("format: 3\n", "2026-11-01T10:00:00+09:00");
  expect(
    (
      await cli([
        "stamp",
        "a",
        "--bundle",
        utc,
        "--by",
        "human:sato",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(generatedAt(await readFile(join(utc, "a.md"), "utf8"))).toMatch(/Z$/);

  // --at is written as given.
  const given = await bundle(
    "format: 3\ntimezone: Asia/Tokyo\n",
    "2026-11-01T10:00:00+09:00",
  );
  expect(
    (
      await cli([
        "stamp",
        "a",
        "--bundle",
        given,
        "--by",
        "human:sato",
        "--at",
        "2026-11-02T01:00:00Z",
        "--write",
      ])
    ).code,
  ).toBe(0);
  expect(generatedAt(await readFile(join(given, "a.md"), "utf8"))).toBe(
    "2026-11-02T01:00:00Z",
  );
});

test("a timezone that is not a time zone refuses every write", async () => {
  const dir = await bundle(
    "format: 3\ntimezone: Asia/Tokio\n",
    "2026-11-01T10:00:00+09:00",
  );
  const before = await readFile(join(dir, "a.md"), "utf8");
  const result = await cli([
    "stamp",
    "a",
    "--bundle",
    dir,
    "--by",
    "human:sato",
    "--write",
  ]);
  expect(result.code).toBe(1);
  expect(result.err).toContain("timezone");
  expect(await readFile(join(dir, "a.md"), "utf8")).toBe(before);
});

test("init writes the machine's time zone into adaptrace.yml", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-timezone-init-"));
  dirs.push(dir);
  const root = join(dir, "bundle");
  expect((await cli(["init", root])).code).toBe(0);
  const machine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // A machine zone that is no name of a region (Japan, CET) is not
  // written (ADR-114).
  const written = isTimeZoneName(machine) ? machine : undefined;
  expect(readConfig(root)).toEqual(
    written === undefined
      ? { state: "ok", format: 3 }
      : { state: "ok", format: 3, timezone: written },
  );
  const log = await readFile(join(root, "log.md"), "utf8");
  expect(log).toContain(`## ${zonedDate(written, new Date())}`);
});

test("today prints today's date in the bundle's time zone, or in --timezone (ADR-114)", async () => {
  const dir = await bundle(
    "format: 3\ntimezone: Asia/Tokyo\n",
    "2026-11-01T10:00:00+09:00",
  );
  const out = async (args: string[]) => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    const error = spyOn(console, "error").mockImplementation(() => {});
    const code = await run(args);
    const text = log.mock.calls.map((c) => String(c[0])).join("\n");
    mock.restore();
    error.mockRestore();
    return { code, text };
  };
  const before = zonedDate("Asia/Tokyo", new Date());
  const text = await out(["today", "--bundle", dir]);
  const after = zonedDate("Asia/Tokyo", new Date());
  expect(text.code).toBe(0);
  expect([before, after]).toContain(text.text);
  const json = await out(["today", "--bundle", dir, "--format", "json"]);
  expect(JSON.parse(json.text)).toMatchObject({
    timezone: "Asia/Tokyo",
    offset: "+09:00",
    source: "adaptrace.yml",
  });
  // --timezone in place of the bundle's; UTC is written with Z.
  const utc = await out(["today", "--timezone", "UTC", "--format", "json"]);
  expect(JSON.parse(utc.text)).toMatchObject({
    timezone: "UTC",
    offset: "Z",
    source: "--timezone",
  });
  // An offset is no IANA name: a usage error.
  expect((await out(["today", "--timezone", "+09:00"])).code).toBe(2);
  // No adaptrace.yml: today writes nothing, so it asks for the time zone.
  await rm(join(dir, "adaptrace.yml"));
  const missing = await out(["today", "--bundle", dir, "--format", "json"]);
  expect(missing.code).toBe(1);
  expect(JSON.parse(missing.text).refused[0]).toMatchObject({
    code: "no-timezone",
    action: "ask-person",
  });
  // Not to write adaptrace.yml by hand in a bundle not migrated.
  expect(JSON.parse(missing.text).refused[0].message).not.toContain(
    "settles it",
  );
  // A newer data format: refused, for Adaptrace to be updated.
  await writeFile(
    join(dir, "adaptrace.yml"),
    "format: 99\ntimezone: Asia/Tokyo\n",
  );
  const newer = await out(["today", "--bundle", dir, "--format", "json"]);
  expect(newer.code).toBe(1);
  expect(JSON.parse(newer.text).refused[0]).toMatchObject({
    code: "newer-format",
    action: "update-adaptrace",
  });
  // No timezone: refused, for the person to tell theirs.
  await writeFile(join(dir, "adaptrace.yml"), "format: 3\n");
  const none = await out(["today", "--bundle", dir, "--format", "json"]);
  expect(none.code).toBe(1);
  expect(JSON.parse(none.text).refused[0]).toMatchObject({
    code: "no-timezone",
    action: "ask-person",
  });
});

test("a time zone name is the IANA name of a region, or UTC", () => {
  for (const name of [
    "Asia/Tokyo",
    "America/New_York",
    "UTC",
    "Etc/UTC",
    "America/Argentina/Buenos_Aires",
  ]) {
    expect(isTimeZoneName(name)).toBe(true);
  }
  for (const name of [
    "+09:00",
    "JST",
    "Japan",
    "Etc/GMT+9",
    "Etc/GMT-9",
    "etc/GMT+9",
    "ETC/gmt-9",
    "Asia/Tokio",
    " Asia/Tokyo",
    "",
  ]) {
    expect(isTimeZoneName(name)).toBe(false);
  }
});
