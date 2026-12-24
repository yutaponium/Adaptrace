// decide (ADR-136): the decisions about a change request are added one after
// the other, each with the content it was made on, and validate tells of a
// request that changed after its approval.
import { afterAll, expect, spyOn, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { judge } from "../src/checks/actions";
import { failsStrict, validateAll } from "../src/checks/drift";
import type { Issue } from "../src/checks/issue";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { lifecycle } from "../src/core/lifecycle";
import { ownOf } from "../src/core/version";
import { asked, putDocs, tools } from "./ask";
import { hashRecords } from "./hashed";
import { type Docs, OTHERS, request, STATES, stamp } from "./states";

const root = mkdtempSync(join(tmpdir(), "adaptrace-decide-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const CR = "crs/cr.md";
let made = 0;
// A bundle with a change request as proposed, and what `more` gives it.
function bundleOf(more: Frontmatter = {}, others: Docs = {}): string {
  const dir = join(root, String(made++));
  putDocs(dir, {
    "d/a.md": { type: "Requirement", generated: stamp(1) },
    "d/b.md": { type: "Requirement", generated: stamp(1) },
    "m/weekly.md": { type: "Meeting", generated: stamp(1) },
    [CR]: {
      ...request,
      decision_state: "proposed",
      changes: "/d/a.md",
      modified: stamp(2),
      generated: stamp(2),
      ...more,
    },
    ...others,
  });
  return dir;
}
const text = (dir: string, path = CR) => readFileSync(join(dir, path), "utf8");
const frontmatter = async (dir: string) =>
  (await loadBundle(dir)).concepts.get(CR)?.frontmatter ?? {};
const at = (day: number) => ["--at", stamp(day).at];
const BY = ["--by", "human:sato"];

const decide = (dir: string, state: string, ...more: string[]) =>
  asked([
    ...["decide", CR, "--decision-state", state, ...BY],
    ...["--bundle", dir, ...more],
  ]);
// Another command, which has to succeed.
async function does(dir: string, ...args: string[]) {
  const { code, err, json } = await asked([...args, ...BY, "--bundle", dir]);
  expect([code, err, json?.writeError ?? null]).toEqual([0, "", null]);
}
const issues = async (dir: string, code: string, strict = false) =>
  validateAll(await loadBundle(dir), { strict }).filter(
    (i: Issue) => i.code === code,
  );
const changed = async (dir: string) =>
  (await issues(dir, "changed-after-approval")).length;

test("an approval after a rejection keeps the rejection", async () => {
  const dir = bundleOf();
  const own = ownOf(await frontmatter(dir)) as string;
  const no = await decide(dir, "rejected", ...at(3), "--write");
  expect(no.json).toMatchObject({
    path: CR,
    decision_state: "rejected",
    decision: { state: "rejected", ...stamp(3), content: own },
    confirm: [],
    written: true,
  });
  await decide(
    dir,
    "approved",
    ...["--agreed-by", "A社 田中", "--agreed-at", "2026-01-04"],
    ...["--basis", "m/weekly.md", ...at(5), "--write"],
  );
  const fm = await frontmatter(dir);
  expect(fm.decision_state).toBe("approved");
  expect(fm.decisions).toEqual([
    { state: "rejected", ...stamp(3), content: own },
    {
      state: "approved",
      agreed_by: "A社 田中",
      agreed_at: "2026-01-04",
      basis: "/m/weekly.md",
      ...stamp(5),
      content: own,
    },
  ]);
  expect(fm.modified).toEqual(stamp(5));
  // One line each, and no change of the content.
  expect(text(dir).match(/^ {2}- \{ state: /gm)).toHaveLength(2);
  expect(fm.generated).toEqual(stamp(2));
  expect(ownOf(fm)).toBe(own);
  const found = validateAll(await loadBundle(dir)).filter((i) => i.file === CR);
  expect(found.map((i) => i.code)).toEqual([]);
});

test("the same decision can be recorded again", async () => {
  const dir = bundleOf();
  await decide(dir, "approved", ...at(3), "--write");
  const again = await decide(dir, "approved", ...at(4), "--write");
  expect(again.json.written).toBe(true);
  expect((await frontmatter(dir)).decisions).toHaveLength(2);
});

test("work on the request leaves what was decided", async () => {
  const dir = bundleOf();
  await decide(dir, "approved", ...at(3), "--write");
  const { decisions } = await frontmatter(dir);
  await does(dir, "set", CR, "--set", "work_state=in_progress", "--write");
  expect(await frontmatter(dir)).toMatchObject({
    decision_state: "approved",
    work_state: "in_progress",
    decisions,
  });
  expect(await changed(dir)).toBe(0);
});

test("nothing is written without --write", async () => {
  const dir = bundleOf();
  const before = text(dir);
  const { code, json } = await decide(dir, "approved");
  expect([code, json.written, json.errors]).toEqual([0, false, false]);
  expect(json.diff).toContain("+decision_state: approved");
  expect(text(dir)).toBe(before);
  // As text, with the agreement.
  const log = spyOn(console, "log").mockImplementation(() => {});
  await run([
    ...["decide", CR, "--decision-state", "ok", "--agreed-by", "Tanaka"],
    ...[...BY, "--bundle", dir],
  ]);
  const printed = String(log.mock.calls[0]?.[0]);
  log.mockRestore();
  expect(printed).toStartWith(`${CR}  ok  (`);
  expect(printed).toContain("  agreed_by  Tanaka");
  // A value the project gave no meaning.
  expect(printed).toContain("so the request stays undecided");
});

test("a value of the project means what adaptrace.yml says", async () => {
  const dir = bundleOf();
  writeFileSync(
    join(dir, "adaptrace.yml"),
    "format: 3\ntimezone: UTC\ndecision_states:\n  合意済み: approved\n",
  );
  const { json } = await decide(dir, "合意済み", ...at(3), "--write");
  expect(json.confirm).toEqual([]);
  await does(dir, "link", CR, "--add", "changes=/d/b.md", "--write");
  expect(await changed(dir)).toBe(1);
});

const refused = async (dir: string, ...more: string[]) => {
  const before = text(dir);
  const { code, json } = await decide(dir, "approved", "--write", ...more);
  expect(text(dir)).toBe(before);
  expect(code).toBe(1);
  return json.refused[0] as { code: string; message: string; command: string };
};

test("what cannot be decided on is refused, and nothing is written", async () => {
  const code = async (dir: string, ...more: string[]) =>
    (await refused(dir, ...more)).code;
  expect(await code(bundleOf({ type: "Requirement" }))).toBe(
    "phase-not-allowed",
  );
  const cancelled = await refused(bundleOf({ status: "deprecated" }));
  expect(cancelled.message).toContain("reopen it first");
  // What it was decided on would not be known.
  const edited = bundleOf();
  writeFileSync(join(edited, CR), `${text(edited)}\nMore.\n`);
  expect(await code(edited)).toBe("unrecorded-change");
  const never = bundleOf({ generated: undefined, modified: undefined });
  const first = await refused(never);
  expect(first.code).toBe("no-content-record");
  expect(first.command).toContain(`stamp ${CR}`);
  expect(await code(bundleOf(), "--basis", "m/none.md")).toBe("not-in-bundle");
  expect(await code(bundleOf(), ...at(1))).toBe("at-before-record");
  // One edited by hand, or left by a merge.
  const last = { state: "rejected", ...stamp(8), content: "a/b" };
  expect(await code(bundleOf({ decisions: [last] }), ...at(5))).toBe(
    "at-before-record",
  );
  for (const decisions of ["approved", ["approved"], [{ state: "approved" }]])
    expect(await code(bundleOf({ decisions }))).toBe("unsafe-edit");
});

test("a wrong command line is a usage error", async () => {
  const dir = bundleOf();
  const wrong = [
    ["--decision-state", " "],
    ["--decision-state", "null"],
    ["--decision-state", "approved", "--agreed-by", ""],
    ["--decision-state", "approved", "--agreed-at", "yesterday"],
    ["--decision-state", "approved", "--agreed-at", "2026-02-30"],
    ["--decision-state", "approved", "--agreed-at", "2999-01-01"],
    ["--decision-state", "approved", "--agreed-at", "2026-01-04T10:00:00"],
    ["--decision-state", "approved", "--basis", ""],
    [],
  ];
  for (const args of wrong) {
    const got = await asked(["decide", CR, ...args, ...BY, "--bundle", dir]);
    expect([args, got.code]).toEqual([args, 2]);
  }
  const nobody = ["decide", CR, "--decision-state", "approved"];
  expect((await asked([...nobody, "--bundle", dir])).code).toBe(2);
});

test("set names decide, whose command does it", async () => {
  const dir = bundleOf();
  const { json } = await asked([
    ...["set", CR, "--set", "decision_state=approved", ...BY],
    ...["--bundle", dir],
  ]);
  expect(json.refused[0].command).toContain(
    `adaptrace decide ${CR} --decision-state approved --by`,
  );
});

// SC-005: the command says what judge() says, in every state.
test("decide is refused where the phase does not allow it", async () => {
  const states: Record<string, Docs> = {
    ...STATES,
    request: { "d/t.md": request },
    "request draft": { "d/t.md": { ...request, status: "draft" } },
    "request cancelled": { "d/t.md": { ...request, status: "deprecated" } },
    "request version": { "d/t.md": { ...request, snapshot: {} } },
  };
  const verdicts = new Set<string>();
  for (const [name, docs] of Object.entries(states)) {
    const dir = join(root, name.replaceAll(" ", "-"));
    putDocs(
      dir,
      Object.fromEntries(
        Object.entries({ ...OTHERS, ...docs }).map(([p, fm]) => [
          p,
          { ...fm, generated: stamp(2) },
        ]),
      ),
    );
    const said = judge(
      lifecycle(await loadBundle(dir)),
      "d/t.md",
      "decide",
      undefined,
    );
    verdicts.add(said.verdict);
    const got = await asked([
      ...["decide", "d/t.md", "--decision-state", "approved", ...BY],
      ...["--bundle", dir],
    ]);
    expect([name, got.json.refused?.[0]?.code]).toEqual([
      name,
      said.refusal?.code,
    ]);
  }
  expect([...verdicts].sort()).toEqual(["allowed", "refused"]);
});

test("a change of meaning or of a dependency after the approval is told", async () => {
  const approved = async () => {
    const dir = bundleOf();
    const on = ["--add", "depends_on=/m/weekly.md", "--reviewed"];
    await does(dir, "link", CR, ...on, ...at(2), "--write");
    await decide(dir, "approved", ...at(3), "--write");
    expect(await changed(dir)).toBe(0);
    return dir;
  };
  const edit = (dir: string) =>
    writeFileSync(join(dir, CR), `${text(dir)}\nMore.\n`);
  // A wording fix, recorded as one.
  const wording = await approved();
  edit(wording);
  await does(wording, "review", CR, "--write");
  expect(await changed(wording)).toBe(0);

  const meaning = await approved();
  edit(meaning);
  await does(meaning, "review", CR, "--meaning-changed", "--write");
  expect(await changed(meaning)).toBe(1);

  for (const change of [
    ["--add", "changes=/d/b.md"],
    ["--remove", "depends_on=/m/weekly.md"],
  ]) {
    const dir = await approved();
    await does(dir, "link", CR, ...change, "--write");
    expect(await changed(dir)).toBe(1);
    // Approved again as it is now.
    await decide(dir, "approved", "--write");
    expect(await changed(dir)).toBe(0);
  }
  // A rejection is not of what is there now, nor is one cancelled.
  await decide(meaning, "rejected", "--write");
  edit(meaning);
  await does(meaning, "review", CR, "--meaning-changed", "--write");
  expect(await changed(meaning)).toBe(0);
  const cancelled = await approved();
  await does(cancelled, "link", CR, "--add", "changes=/d/b.md", "--write");
  await does(cancelled, "set", CR, "--set", "status=deprecated", "--write");
  expect(await changed(cancelled)).toBe(0);
});

test("a change of meaning that leaves the text is told", async () => {
  const dir = bundleOf();
  const on = ["--add", "depends_on=/m/weekly.md", "--reviewed"];
  await does(dir, "link", CR, ...on, ...at(2), "--write");
  await decide(dir, "approved", ...at(3), "--write");
  const { content_sha256 } = await frontmatter(dir);
  // What it depends on changed, and with it what the request means.
  const weekly = "m/weekly.md";
  writeFileSync(join(dir, weekly), `${text(dir, weekly)}\nMore.\n`);
  await does(dir, "stamp", weekly, "--write");
  expect(await changed(dir)).toBe(0);
  const review = ["review", CR, "--meaning-changed", "--ack", weekly];
  await does(dir, ...review, "--write");
  expect((await frontmatter(dir)).content_sha256).toEqual(content_sha256);
  expect(await changed(dir)).toBe(1);
});

test("a text a merge brought that was not approved is told", async () => {
  // Changed in meaning on one branch, then approved as it was on another. The
  // merge conflicts at the records, and leaves the text of the one with the
  // approval of the other.
  const [ours, theirs] = [bundleOf(), bundleOf()];
  await decide(ours, "approved", ...at(5), "--write");
  writeFileSync(join(theirs, CR), `${text(theirs)}\nTwice as much.\n`);
  await does(theirs, "review", CR, "--meaning-changed", ...at(3), "--write");
  // A review before the approval tells nothing of a fix after it.
  await does(theirs, "review", CR, ...at(4), "--write");
  const decisions = /\ndecisions:\n.*(?=\n)/.exec(text(ours))?.[0] ?? "";
  writeFileSync(
    join(theirs, CR),
    text(theirs)
      .replace("\nmodified:", `${decisions}\nmodified:`)
      .replace("decision_state: proposed", "decision_state: approved"),
  );
  expect((await frontmatter(theirs)).decisions).toHaveLength(1);
  expect(await changed(theirs)).toBe(1);
});

test("what cannot be the agreement is a usage error", async () => {
  const dir = bundleOf();
  for (const wrong of [
    ["--agreed-by", "null"],
    ["--basis", CR],
    // After the record itself.
    ["--agreed-at", "2026-01-04", ...at(3)],
    ["--agreed-at", stamp(4).at, ...at(3)],
  ]) {
    expect((await decide(dir, "approved", ...wrong)).code).toBe(2);
  }
  // The day as written in --at, whatever the zone of the bundle or machine.
  for (const zone of ["+14:00", "-11:00"]) {
    const same = ["--agreed-at", "2026-01-03", "--at"];
    const [early, late] = [
      `2026-01-03T00:30:00${zone}`,
      `2026-01-03T23:30:00${zone}`,
    ];
    expect((await decide(dir, "approved", ...same, early)).code).toBe(0);
    expect((await decide(dir, "approved", ...same, late)).code).toBe(0);
  }
});

test("--expect-sha256 covers the document that shows the decision", async () => {
  const odd = "m/weekly #3.md";
  const more = { type: "Meeting", generated: stamp(1) };
  const dir = bundleOf({}, { [odd]: more });
  for (const path of ["m/weekly.md", odd]) {
    // As an argument names it, and a dependency too.
    const basis = ["--basis", path.replace("#", "%23")];
    const { readSha256 } = (await decide(dir, "approved", ...basis)).json;
    writeFileSync(join(dir, path), `${text(dir, path)}More.\n`);
    const again = (await decide(dir, "approved", ...basis)).json;
    expect(readSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(again.readSha256).not.toBe(readSha256);
    const write = [...basis, "--write", "--expect-sha256", readSha256];
    const late = await decide(dir, "approved", ...write);
    expect(late.json.written).toBe(false);
    expect(late.json.refused.map((r: { path: string }) => r.path)).toContain(
      path,
    );
  }
});

test("decisions of a project in another type stops no record", async () => {
  const decisions = [{ title: "Vendor", at: "2999-01-01T00:00:00+09:00" }];
  const more = { type: "Meeting", generated: stamp(1), decisions };
  const dir = bundleOf({}, { "m/own.md": more });
  await does(dir, "set", "m/own.md", "--set", "owner=sato", "--write");
});

test("the last decision is the latest one, and decision_state has to tell it", async () => {
  const dir = bundleOf();
  await decide(dir, "rejected", ...at(3), "--write");
  await decide(dir, "approved", ...at(4), "--write");
  writeFileSync(join(dir, CR), `${text(dir)}\nTwice as much.\n`);
  await does(dir, "review", CR, "--meaning-changed", ...at(5), "--write");
  const good = text(dir);
  // Both lines kept in a merge, in the other order.
  const swapped = good.replace(/^( {2}- .*\n)( {2}- .*\n)/m, "$2$1");
  expect(swapped).not.toBe(good);
  const told = async (state: string) => {
    const by = "decision_state: approved";
    writeFileSync(
      join(dir, CR),
      swapped.replace(by, `decision_state: ${state}`),
    );
    return (await issues(dir, "invalid-decisions")).length;
  };
  // The change after the approval is told with either.
  for (const [state, count] of [
    ["approved", 0],
    ["Approved", 1],
    ["rejected", 1],
  ] as const) {
    expect(await told(state)).toBe(count);
    expect(await changed(dir)).toBe(1);
  }
  const again = await decide(dir, "approved", ...at(6), "--write");
  expect(again.json.confirm).toEqual([
    expect.stringContaining("is not what was approved before"),
  ]);
  expect(await issues(dir, "invalid-decisions")).toEqual([]);
  expect(await changed(dir)).toBe(0);
});

test("an approval of a request changed since the last one says so", async () => {
  const dir = bundleOf();
  await decide(dir, "approved", ...at(3), "--write");
  const agreed = ["--agreed-by", "A", "--agreed-at", "2026-01-03"];
  expect((await decide(dir, "approved", ...agreed)).json.confirm).toEqual([]);
  writeFileSync(join(dir, CR), `${text(dir)}\nTwice as much.\n`);
  await does(dir, "review", CR, "--meaning-changed", ...at(4), "--write");
  expect((await decide(dir, "approved", ...agreed)).json.confirm).toEqual([
    expect.stringContaining("is not what was approved before"),
  ]);
  expect((await decide(dir, "rejected")).json.confirm).toEqual([]);
  // Nor does a decision between hide it.
  await decide(dir, "deferred", ...at(5), "--write");
  expect((await decide(dir, "approved")).json.confirm).toHaveLength(1);
});

test("--expect-sha256 records a decision only on what the preview showed", async () => {
  const dir = bundleOf();
  const { readSha256 } = (await decide(dir, "approved")).json;
  writeFileSync(join(dir, CR), `${text(dir)}\nTwice as much.\n`);
  await does(dir, "review", CR, "--meaning-changed", "--write");
  const expected = ["--write", "--expect-sha256"];
  const late = await refused(dir, "--expect-sha256", readSha256);
  expect(late.code).toBe("changed-after-read");
  const again = (await decide(dir, "approved")).json.readSha256;
  expect((await decide(dir, "approved", ...expected, again)).code).toBe(0);
});

test("a change of meaning is not recorded at the time of the decision", async () => {
  const dir = bundleOf();
  await decide(dir, "approved", ...at(3), "--write");
  const args = ["review", CR, ...BY, "--bundle", dir, "--write"];
  writeFileSync(join(dir, CR), `${text(dir)}\nMore.\n`);
  const same = await asked([...args, "--meaning-changed", ...at(3)]);
  expect(same.json.refused[0].code).toBe("at-before-record");
  expect((await asked([...args, "--meaning-changed", ...at(4)])).code).toBe(0);
  expect(await changed(dir)).toBe(1);
  // Nor before it, where modified was set back by a merge.
  const last = { state: "approved", ...stamp(3), content: "a/b" };
  last.at = new Date(Date.now() + 5 * 60_000).toISOString();
  const merged = bundleOf({ decisions: [last] });
  const { decisions } = await frontmatter(merged);
  expect(decisions).toEqual([last]);
  writeFileSync(join(merged, CR), `${text(merged)}\nMore.\n`);
  await does(merged, "review", CR, "--meaning-changed", "--write");
  const { generated } = await frontmatter(merged);
  expect(Date.parse((generated as { at: string }).at)).toBeGreaterThan(
    Date.parse(last.at),
  );
  // A wording fix may be.
  const fixed = bundleOf();
  await decide(fixed, "approved", ...at(3), "--write");
  writeFileSync(join(fixed, CR), `${text(fixed)}\nMore.\n`);
  await does(fixed, "review", CR, ...at(3), "--write");
  expect(await changed(fixed)).toBe(0);
});

test("decisions that cannot be read are told", async () => {
  const good = { state: "approved", ...stamp(3), content: "a/b" };
  for (const decisions of [
    "approved",
    [{ ...good, at: "2026-01-02" }, good],
    [{ ...good, content: undefined }],
    [{ ...good, content: 12345678 }],
  ])
    expect(
      await issues(bundleOf({ decisions }), "invalid-decisions"),
    ).toHaveLength(1);
  expect(
    await issues(
      bundleOf({ decision_state: "approved", decisions: [good] }),
      "invalid-decisions",
    ),
  ).toEqual([]);
});

test("validate --strict asks for the agreement of the last decision", async () => {
  const dir = bundleOf();
  await decide(dir, "rejected", ...at(3), "--write");
  await decide(dir, "approved", ...at(4), "--agreed-by", "Tanaka", "--write");
  expect(await issues(dir, "missing-agreement")).toEqual([]);
  const [told, ...rest] = await issues(dir, "missing-agreement", true);
  expect(rest).toEqual([]);
  expect(told).toMatchObject({
    severity: "warning",
    file: CR,
    summary: "the last decision has no agreed_at, basis",
  });
  expect(told?.advice).toContain("--agreed-by, --agreed-at and --basis");
  expect(told?.line).toBeGreaterThan(1);
  expect(told !== undefined && failsStrict(told)).toBe(true);
  await decide(
    dir,
    "approved",
    ...["--agreed-by", "Tanaka", "--agreed-at", "2026-01-04"],
    ...["--basis", "/m/weekly.md", ...at(5), "--write"],
  );
  expect(await issues(dir, "missing-agreement", true)).toEqual([]);
  // Nobody agrees on one that is open again.
  await decide(dir, "proposed", ...at(6), "--write");
  expect(await issues(dir, "missing-agreement", true)).toEqual([]);
  // One migrated has no decisions: nothing is asked for.
  expect(await issues(bundleOf(), "missing-agreement", true)).toEqual([]);
});

test("a decided request leaves conflicts, and other documents as they were", async () => {
  const dir = join(root, "conflicts");
  cpSync("tests/fixtures/conflicts", dir, { recursive: true });
  await hashRecords(dir);
  const path = "change-requests/cr-sms.md";
  await does(dir, "stamp", path, "--write");
  const open = async () =>
    (await asked(["conflicts", dir])).json.requests.map(
      (r: { path: string }) => r.path,
    );
  const stale = async () => (await asked(["stale", dir])).json;
  expect(await open()).toContain(path);
  const before = await stale();
  const { code } = await asked([
    ...["decide", path, "--decision-state", "approved", ...BY],
    ...["--bundle", dir, "--write"],
  ]);
  expect(code).toBe(0);
  expect(await open()).not.toContain(path);
  expect(await stale()).toEqual(before);
});

test("propose_decide proposes what decide writes, and writes nothing", async () => {
  const [cli, mcp] = [bundleOf(), bundleOf()];
  const before = text(mcp);
  await decide(
    cli,
    "approved",
    ...["--agreed-by", "Tanaka", "--agreed-at", "2026-01-04"],
    ...["--basis", "/m/weekly.md", ...at(5), "--write"],
  );
  const server = await tools(mcp);
  const given = { path: CR, decision_state: "approved", by: "human:sato" };
  const r = await server.call("propose_decide", {
    ...given,
    agreed_by: "Tanaka",
    agreed_at: "2026-01-04",
    basis: "/m/weekly.md",
    at: stamp(5).at,
  });
  expect(r.json).toMatchObject({ decision_state: "approved", written: false });
  expect(r.json.files).toMatchObject([{ path: CR, content: text(cli) }]);
  expect(text(mcp)).toBe(before);

  const wrong = await server.call("propose_decide", {
    ...given,
    agreed_at: "soon",
  });
  expect([wrong.isError, wrong.text]).toEqual([
    true,
    expect.stringMatching(/^agreed_at must be a day, or/),
  ]);
  const late = await server.call("propose_decide", { ...given, at: "soon" });
  expect(late.isError).toBe(true);
  const early = { ...given, at: stamp(1).at };
  const tooEarly = await server.call("propose_decide", early);
  expect(tooEarly.text).toEndWith("; give a later at");
  expect(tooEarly.json.refused[0].message).toBe(tooEarly.text);
  const after = { ...given, at: stamp(3).at, agreed_at: "2026-01-09" };
  const wrongDay = await server.call("propose_decide", after);
  expect(wrongDay.text).toContain(`(at ${stamp(3).at})`);
  const set = await server.call("propose_update", {
    ...{ path: CR, by: "human:sato", set: { decision_state: "approved" } },
  });
  expect(set.json.refused[0].command).toBe(
    `propose_decide with path: "${CR}", decision_state: "approved" and by`,
  );
  await server.close();
});

test("entries a YAML writer changed are read, and left as they are", async () => {
  // Numbers, and the keys in another order.
  const content = "3bdb5048/e999b1a6";
  const old = { at: stamp(3).at, content, basis: 7, state: 1, by: "human:a" };
  const dir = bundleOf({ decision_state: 1, decisions: [old] });
  expect(await issues(dir, "invalid-decisions", true)).toEqual([]);
  const { code } = await decide(dir, "approved", ...at(4), "--write");
  expect(code).toBe(0);
  expect((await frontmatter(dir)).decisions).toMatchObject([
    old,
    { state: "approved" },
  ]);
});

test("a refusal of decide tells what the document has instead", async () => {
  const dir = bundleOf({}, { "t/a.md": { type: "Task", generated: stamp(1) } });
  const says = async (path: string) =>
    (
      await asked([
        "decide",
        path,
        "--decision-state",
        "approved",
        ...BY,
        "--bundle",
        dir,
      ])
    ).err;
  expect(await says("t/a.md")).toContain("work_state");
  expect(await says("d/a.md")).toContain("a Change Request only");
});

// ADR-150: a request whose content is a file, a.txt, approved as it is.
const file = (dir: string, name: string, content: string) =>
  writeFileSync(join(dir, "f", name), content);
function withFile(more: Frontmatter = {}): string {
  const dir = bundleOf({ resource: "../f/a.txt", ...more });
  mkdirSync(join(dir, "f"));
  file(dir, "a.txt", "one\n");
  file(dir, "b.txt", "two\n");
  return dir;
}
async function approvedFile(): Promise<string> {
  const dir = withFile();
  await does(dir, "review", CR, "--files", ...at(3), "--write");
  expect((await decide(dir, "approved", ...at(4), "--write")).code).toBe(0);
  expect(await changed(dir)).toBe(0);
  return dir;
}
const setResource = (dir: string, to: string) =>
  does(dir, "set", CR, "--set", `resource=${to}`, "--write");
const reviewFiles = (dir: string, ...more: string[]) =>
  does(dir, "review", CR, "--files", ...more, "--write");

test("a decision holds resource and the hash of its file", async () => {
  const dir = await approvedFile();
  const { decisions, resource_sha256 } = await frontmatter(dir);
  expect(resource_sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(decisions).toEqual([
    expect.objectContaining({ resource: "../f/a.txt", resource_sha256 }),
  ]);
  // Of a URL there is no hash, even with one left by hand, and without
  // resource there is neither.
  const url = "https://example.com/1";
  const left = { resource: url, resource_sha256: "a".repeat(64) };
  const other = (await decide(bundleOf(left), "approved")).json.decision;
  expect([other.resource, "resource_sha256" in other]).toEqual([url, false]);
  const none = (await decide(bundleOf(), "approved")).json.decision;
  expect(Object.keys(none)).toEqual(["state", "by", "at", "content"]);
});

test("a resource that leads elsewhere after the approval is told", async () => {
  const dir = await approvedFile();
  await setResource(dir, "../f/b.txt");
  expect(await changed(dir)).toBe(1);
  // Reviewed or not: it is not what was approved.
  await reviewFiles(dir);
  expect(await changed(dir)).toBe(1);
  const again = await decide(dir, "approved", "--write");
  expect(again.json.confirm).toEqual([
    expect.stringContaining("is not what was approved before"),
  ]);
  expect(await changed(dir)).toBe(0);
  await setResource(dir, "https://example.com/1");
  expect(await changed(dir)).toBe(1);
  await decide(dir, "approved", "--write");
  await setResource(dir, "https://example.com/2");
  expect(await changed(dir)).toBe(1);

  const removed = await approvedFile();
  await does(removed, "set", CR, "--unset", "resource", "--write");
  expect(await changed(removed)).toBe(1);
  const added = bundleOf();
  await decide(added, "approved", ...at(3), "--write");
  await setResource(added, "https://example.com/1");
  expect(await changed(added)).toBe(1);
  // Nothing was approved.
  await decide(added, "rejected", "--write");
  await setResource(added, "https://example.com/2");
  expect(await changed(added)).toBe(0);
});

test("the same file elsewhere, or written another way, is the same", async () => {
  const dir = await approvedFile();
  await setResource(dir, "./../f/a.txt");
  expect(await changed(dir)).toBe(0);
  // Moved: the same once its hash is recorded.
  file(dir, "moved.txt", "one\n");
  await setResource(dir, "../f/moved.txt");
  expect(await changed(dir)).toBe(1);
  await reviewFiles(dir);
  expect(await changed(dir)).toBe(0);
  // Back again, with no hash yet: stale tells of that.
  await setResource(dir, "../f/a.txt");
  expect(await changed(dir)).toBe(0);
});

test("a file that changed after the approval is told as a text is", async () => {
  const wording = await approvedFile();
  file(wording, "a.txt", "one.\n");
  // stale tells of it until it is recorded.
  expect(await changed(wording)).toBe(0);
  await reviewFiles(wording);
  expect(await changed(wording)).toBe(0);

  const meaning = await approvedFile();
  file(meaning, "a.txt", "one more\n");
  await reviewFiles(meaning, "--meaning-changed");
  expect(await changed(meaning)).toBe(1);

  // Another hash with no review after the approval: a merge brought it.
  const merged = await approvedFile();
  const { resource_sha256 } = await frontmatter(merged);
  writeFileSync(
    join(merged, CR),
    text(merged).replace(
      `\nresource_sha256: ${resource_sha256}`,
      `\nresource_sha256: ${"b".repeat(64)}`,
    ),
  );
  expect(await changed(merged)).toBe(1);
});

test("a decision on a file that is not as recorded is refused", async () => {
  const dir = withFile();
  const never = await refused(dir);
  expect(never.code).toBe("unrecorded-change");
  expect(never.message).toContain("has no recorded SHA-256");
  await reviewFiles(dir);
  file(dir, "a.txt", "one more\n");
  const late = await refused(dir);
  expect(late.code).toBe("unrecorded-change");
  expect(late.message).toContain("adaptrace review --files");
  await reviewFiles(dir);
  expect((await decide(dir, "approved")).json.confirm).toEqual([]);
  // No sources, no word of them.
  expect(late.message).not.toContain("sources");
  // Not on this machine: the person is asked.
  rmSync(join(dir, "f", "a.txt"));
  const away = await decide(dir, "approved", "--write");
  expect(away.json.written).toBe(true);
  expect(away.json.confirm).toEqual([
    expect.stringContaining("was not compared with resource_sha256"),
  ]);
  const unknown = (await decide(withFile({ resource: "../f/c" }), "approved"))
    .json;
  expect(unknown.confirm).toEqual([
    expect.stringContaining("has no recorded SHA-256"),
  ]);
  expect(unknown.decision).not.toHaveProperty("resource_sha256");
  // Nor is a word by hand a hash.
  const word = { resource: "../f/c", resource_sha256: "TBD" };
  const worded = (await decide(withFile(word), "approved")).json;
  expect(worded.confirm).toEqual(unknown.confirm);
  expect(worded.decision).not.toHaveProperty("resource_sha256");
  // The files of sources are not a part of the request.
  const sources = [{ title: "RFP", resource: "../f/b.txt" }];
  const sourced = withFile({ resource: undefined, sources });
  expect((await decide(sourced, "approved")).json.confirm).toEqual([]);
});

test("a source that is not here does not stop the record of the resource", async () => {
  const sha256 = "c".repeat(64);
  const sources = [
    { title: "RFP", resource: "../f/rfp.txt", sha256 },
    { title: "Notes", resource: "../f/b.txt" },
  ];
  const because = { ...stamp(2), because: "/d/a.md" };
  const dir = withFile({ sources, review_requested: [because] });
  // Its requests are not settled without a word.
  expect((await refused(dir)).message).toContain("--keep-requests");
  const args = ["review", CR, "--files", "--keep-requests", ...BY];
  const { json } = await asked([...args, "--bundle", dir, "--write"]);
  expect(json).toMatchObject({
    recorded: ["resource_sha256", "sources"],
    unread: ["../f/rfp.txt"],
    written: true,
  });
  const fm = await frontmatter(dir);
  expect(fm.sources).toMatchObject([{ sha256 }, { title: "Notes" }]);
  expect(fm.review_requested).toHaveLength(1);
  expect((await decide(dir, "approved", "--write")).code).toBe(0);
  // Only the file of resource is the content.
  file(dir, "rfp.txt", "RFP\n");
  const meaning = ["review", CR, "--files", "--meaning-changed", ...BY];
  await does(dir, "review", CR, "--write");
  const no = await asked([...meaning, "--bundle", dir]);
  expect(no.err).toContain("not one of sources");
  rmSync(join(dir, "f", "rfp.txt"));
  // Alone, it is refused as before: nothing of it can be recorded.
  const again = await asked([
    ...["review", CR, "--files", ...BY],
    ...["--bundle", dir],
  ]);
  expect(again.err).toContain("../f/rfp.txt cannot be read");
});

test("propose_decide names the tools for a file that changed", async () => {
  const { call, close } = await tools(withFile());
  const args = { path: CR, decision_state: "approved", by: "human:sato" };
  const no = await call("propose_decide", args);
  await close();
  expect(no.isError).toBe(true);
  expect(no.text).toContain("propose_review files: true");
  expect(no.text).not.toContain("--");
});
