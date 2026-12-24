// adaptrace config: the timezone of adaptrace.yml set or removed (ADR-118),
// and info --timezone.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import {
  configText,
  parseConfig,
  planTimezone,
  readUnrecordedExclude,
} from "../src/core/config";
import { zonedDate } from "../src/core/time";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function bundle(config = "format: 3\n") {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-config-"));
  dirs.push(dir);
  if (config !== "") await writeFile(join(dir, "adaptrace.yml"), config);
  return dir;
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

const ok = (plan: ReturnType<typeof planTimezone>) => {
  if ("error" in plan) throw new Error(plan.error);
  return plan;
};

test("planTimezone adds the key after format, with its comment", () => {
  const plan = ok(planTimezone("# settings\nformat: 2\n# end\n", "Asia/Tokyo"));
  expect(plan.text).toBe(
    "# settings\nformat: 2\n# The time zone of the times Adaptrace writes (ADR-112)\ntimezone: Asia/Tokyo\n# end\n",
  );
  expect(plan).toMatchObject({
    before: null,
    after: "Asia/Tokyo",
    changed: true,
  });
});

test("planTimezone replaces the key whatever its value or quotes, never adding it twice", () => {
  for (const line of [
    "timezone:",
    "timezone: null",
    "timezone: ~",
    '"timezone": ~',
    "'timezone': UTC",
    "timezone: Europe/Paris # here",
    "timezone:\n  UTC",
    "timezone:\n\n  UTC",
    "timezone:\n# c\n  UTC",
  ]) {
    const plan = ok(planTimezone(`format: 3\n${line}\n`, "Asia/Tokyo"));
    expect(plan.text).toBe("format: 3\ntimezone: Asia/Tokyo\n");
    const read = parseConfig(plan.text);
    expect(read).toEqual({ state: "ok", format: 3, timezone: "Asia/Tokyo" });
  }
});

test("planTimezone keeps an indented comment after the value", () => {
  const plan = ok(
    planTimezone("format: 3\ntimezone: UTC\n  # a note\n", "Asia/Tokyo"),
  );
  expect(plan.text).toBe("format: 3\ntimezone: Asia/Tokyo\n  # a note\n");
});

test("planTimezone removes the key and the comment init wrote; keeps CRLF", () => {
  const plan = ok(planTimezone(configText("Asia/Tokyo"), null));
  expect(plan.text).toBe(configText());
  expect(plan.changed).toBe(true);
  const crlf = ok(planTimezone("format: 3\r\ntimezone: UTC\r\n", "Asia/Tokyo"));
  expect(crlf.text).toBe("format: 3\r\ntimezone: Asia/Tokyo\r\n");
  // A BOM is read past and kept.
  const bom = ok(
    planTimezone("\uFEFFtimezone: UTC\nformat: 2\n", "Asia/Tokyo"),
  );
  expect(bom.text).toBe("\uFEFFtimezone: Asia/Tokyo\nformat: 2\n");
  expect(ok(planTimezone("\uFEFFformat: 2\n", "UTC")).changed).toBe(true);
});

test("planTimezone changes nothing for the same value, and refuses a file it cannot read", () => {
  expect(ok(planTimezone("format: 3\ntimezone: UTC\n", "UTC")).changed).toBe(
    false,
  );
  expect(ok(planTimezone("format: 3\n", null)).changed).toBe(false);
  // A timezone the line search does not see is refused, not left as it is.
  expect("error" in planTimezone("format: 3\n? timezone\n: UTC\n", null)).toBe(
    true,
  );
  expect("error" in planTimezone("format: 3\ntimezone: 1\n", "UTC")).toBe(true);
  expect("error" in planTimezone("format: 9\n", "UTC")).toBe(true);
});

test("config previews, then writes with --write", async () => {
  const dir = await bundle();
  const args = ["config", dir, "--set", "timezone=Asia/Tokyo"];
  const preview = await cli([...args, "--format", "json"]);
  expect(preview.code).toBe(0);
  const json = JSON.parse(preview.text);
  expect(json).toMatchObject({
    path: "adaptrace.yml",
    key: "timezone",
    before: null,
    after: "Asia/Tokyo",
    changed: true,
    written: false,
  });
  expect(json.diff).toContain("+timezone: Asia/Tokyo");
  expect(await readFile(join(dir, "adaptrace.yml"), "utf8")).toBe(
    "format: 3\n",
  );
  expect((await cli([...args, "--write"])).code).toBe(0);
  expect(
    parseConfig(await readFile(join(dir, "adaptrace.yml"), "utf8")),
  ).toEqual({ state: "ok", format: 3, timezone: "Asia/Tokyo" });
  // The same value again: nothing to write.
  const again = await cli([...args, "--write", "--format", "json"]);
  expect(JSON.parse(again.text)).toMatchObject({
    changed: false,
    written: false,
  });
  expect(
    (await cli(["config", dir, "--unset", "timezone", "--write"])).code,
  ).toBe(0);
  expect(await readFile(join(dir, "adaptrace.yml"), "utf8")).toBe(
    "format: 3\n",
  );
});

test("config refuses other keys, wrong names, and bundles not migrated", async () => {
  const dir = await bundle();
  for (const args of [
    ["--set", "format=3"],
    ["--set", "timezone=Asia/Tokio"],
    ["--set", "timezone=+09:00"],
    ["--set", "timezone"],
    ["--set", "timezone=UTC", "--unset", "timezone"],
    [],
  ]) {
    expect((await cli(["config", dir, ...args])).code).toBe(2);
  }
  const old = await bundle("");
  const refused = await cli([
    "config",
    old,
    "--set",
    "timezone=UTC",
    "--format",
    "json",
  ]);
  expect(refused.code).toBe(1);
  expect(JSON.parse(refused.text).refused[0].code).toBe("no-config");
});

test("info --timezone gives today when adaptrace.yml has no timezone", async () => {
  const dir = await bundle();
  const run1 = await cli(["info", dir, "--format", "json"]);
  expect(JSON.parse(run1.text).bundle.today).toBe(null);
  const run2 = await cli([
    "info",
    dir,
    "--timezone",
    "Asia/Tokyo",
    "--format",
    "json",
  ]);
  const b = JSON.parse(run2.text).bundle;
  expect(b.timezone).toBe(null);
  expect(b.today).toBe(zonedDate("Asia/Tokyo", new Date()));
  // adaptrace.yml's timezone comes first.
  const set = await bundle("format: 3\ntimezone: UTC\n");
  const run3 = await cli([
    "info",
    set,
    "--timezone",
    "Pacific/Kiritimati",
    "--format",
    "json",
  ]);
  expect(JSON.parse(run3.text).bundle.today).toBe(zonedDate("UTC", new Date()));
  expect((await cli(["info", dir, "--timezone", "JST"])).code).toBe(2);
  // Not migrated yet, with its own timezone: that one comes first.
  const older = await bundle("format: 1\ntimezone: Pacific/Kiritimati\n");
  const run5 = await cli([
    "info",
    older,
    "--timezone",
    "Pacific/Pago_Pago",
    "--format",
    "json",
  ]);
  expect(JSON.parse(run5.text).bundle).toMatchObject({
    timezone: "Pacific/Kiritimati",
    today: zonedDate("Pacific/Kiritimati", new Date()),
  });
  // Not migrated yet: no timezone to read, so the one given.
  const old = await bundle("");
  const run4 = await cli([
    "info",
    old,
    "--timezone",
    "Asia/Tokyo",
    "--format",
    "json",
  ]);
  expect(JSON.parse(run4.text).bundle.today).toBe(
    zonedDate("Asia/Tokyo", new Date()),
  );
});

test("every command words the state of adaptrace.yml alike", async () => {
  const cases: [string, string[]][] = [
    ["", ["new", "log", "config"]],
    ["format: 1\n", ["new", "log", "config"]],
    ["format: 2\n", ["new", "log", "config"]],
    ["format: 4\n", ["new", "log", "config", "today", "migrate"]],
    ["format: [\n", ["new", "log", "config", "today", "migrate"]],
  ];
  for (const [config, commands] of cases) {
    const dir = await bundle(config);
    const args: Record<string, string[]> = {
      new: [
        "new",
        "tasks/a.md",
        "--type",
        "Task",
        "--title",
        "A",
        "--by",
        "human:sato",
        "--write",
      ],
      log: ["log", "--label", "Create", "--message", "m", "--write"],
      config: ["config", "--set", "timezone=UTC", "--write"],
      today: ["today"],
      migrate: ["migrate"],
    };
    const errors = new Set<string>();
    for (const command of commands) {
      const result = await cli([...(args[command] ?? []), "--bundle", dir]);
      expect(result.code).toBe(1);
      errors.add(result.error);
    }
    expect([...errors]).toHaveLength(1);
  }
});

// unrecorded_exclude (specs/002-unrecorded-files, research.md R5): read
// apart from parseConfig, so a mistake stops only the list of unrecorded
// files, and a format this version cannot read does not hide the patterns.
test("unrecorded_exclude: no file, no key and an empty list give no rule", async () => {
  expect(readUnrecordedExclude(await bundle(""))).toEqual({
    ok: true,
    rules: [],
    written: false,
  });
  expect(readUnrecordedExclude(await bundle())).toEqual({
    ok: true,
    rules: [],
    written: false,
  });
  const empty = readUnrecordedExclude(
    await bundle("format: 3\nunrecorded_exclude: []\n"),
  );
  expect(empty).toEqual({ ok: true, rules: [], written: true });
});

test("unrecorded_exclude: a list of patterns, matched from the root", async () => {
  const read = readUnrecordedExclude(
    await bundle('format: 3\nunrecorded_exclude:\n  - src/\n  - "*.ts"\n'),
  );
  if (!read.ok) throw new Error(read.message);
  expect(
    read.rules.map((r) => [r.source, r.base, r.directoryOnly, r.anchored]),
  ).toEqual([
    ["adaptrace.yml unrecorded_exclude[0]", "", true, false],
    ["adaptrace.yml unrecorded_exclude[1]", "", false, false],
  ]);
});

test("unrecorded_exclude: read even when format is not one this version reads", async () => {
  for (const format of ["x", "99"]) {
    const dir = await bundle(`format: ${format}\nunrecorded_exclude: [src/]\n`);
    const read = readUnrecordedExclude(dir);
    expect(read.ok && read.rules.length).toBe(1);
  }
});

test("unrecorded_exclude: what cannot be read is told, and parseConfig is not changed", async () => {
  const cases: [string, string][] = [
    ["format: 3\nunrecorded_exclude: src/\n", "is not a list of patterns"],
    [
      "format: 3\nunrecorded_exclude: [src/, 3]\n",
      "unrecorded_exclude[1] is not a string",
    ],
    [
      'format: 3\nunrecorded_exclude: ["[abc"]\n',
      "unrecorded_exclude[0] is not a pattern",
    ],
    [
      'format: 3\nunrecorded_exclude: [a, "[[:nope:]]"]\n',
      "unrecorded_exclude[1] is not a pattern",
    ],
    [
      "format: 3\nunrecorded_exclude: [a]\nunrecorded_exclude: [b]\n",
      "more than once",
    ],
    [
      "{format: 3, unrecorded_exclude: [a]}\n",
      "more than once, or in a flow mapping",
    ],
    ["- a\n", "is not a YAML mapping"],
    ["format: 3\nunrecorded_exclude: [\n", "quote each pattern"],
    ["format: 3\nunrecorded_exclude:\n  - *.log\n", "quote each pattern"],
    [
      'format: 3\nunrecorded_exclude:\n  - "#notes.txt"\n',
      "is empty or a comment",
    ],
    ['format: 3\nunrecorded_exclude:\n  - "  "\n', "is empty or a comment"],
    ["format: 3\nunrecorded_exclude:\n  - #notes.txt\n", "'\\#name'"],
    ['format: 3\nunrecorded_exclude:\n  - "\\#notes.txt"\n', "'\\#name'"],
  ];
  for (const [text, message] of cases) {
    const read = readUnrecordedExclude(await bundle(text));
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.message).toContain(message);
  }
  // The format is still read as before: the key is not its business, and
  // patterns YAML cannot read stop no other command (ADR-133).
  for (const text of [
    "format: 3\nunrecorded_exclude: [src/, 3]\n",
    "format: 3\nunrecorded_exclude:\n  - *.log\n  - !keep\ntimezone: UTC\n",
    "unrecorded_exclude:\n- *.log\n# note\nformat: 2\n",
    "format: 3\nunrecorded_exclude: [\n  a,\n  *b]\n",
    // An anchor on the key that another key uses: the whole reads.
    "unrecorded_exclude: &x [a]\nformat: 2\nother: *x\n",
  ])
    expect([text, parseConfig(text).state]).toEqual([text, "ok"]);
  // A key indented by mistake below it is not dropped with the patterns:
  // the file stays invalid, rather than read without its timezone.
  expect(
    parseConfig(
      "format: 1\nunrecorded_exclude:\n  - *x\n  timezone: Asia/Tokyo\n",
    ).state,
  ).toBe("invalid");
  expect(
    parseConfig("format: 3\nunrecorded_exclude:\n  - *.log\ntimezone: UTC\n"),
  ).toEqual({ state: "ok", format: 3, timezone: "UTC" });
});

test("unrecorded_exclude: a directory in place of adaptrace.yml cannot be read", async () => {
  const dir = await bundle("");
  await mkdir(join(dir, "adaptrace.yml"));
  const read = readUnrecordedExclude(dir);
  expect(read.ok).toBe(false);
  if (!read.ok) expect(read.message).toContain("cannot be read");
});
