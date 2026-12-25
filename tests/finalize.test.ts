// finalize (ADR-138, ADR-151): a draft of a kind that is finalized becomes
// fixed, and what it supersedes and amends takes effect with that one write.
import { afterAll, expect, spyOn, test } from "bun:test";
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failsStrict, validateAll } from "../src/checks/drift";
import { REFUSAL_CODES, type RefusalCode } from "../src/checks/refusal";
import { run } from "../src/cli";
import { loadBundle, withFiles } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { parseDocument, serializeDocument } from "../src/core/frontmatter";
import { buildGraph } from "../src/core/graph";
import { stale } from "../src/core/impact";
import { amendedBy, lifecycle, phaseOf } from "../src/core/lifecycle";
import { viewedAll } from "../src/core/look";
import { fileSha256, resourceStates } from "../src/core/resource";
import { effectsOf } from "../src/records/effects";
import { planFinalize } from "../src/records/finalize";
import { type Answer, asked, putDocs } from "./ask";
import { hashRecords, migrated } from "./hashed";
import { type Docs, fin, item, off, record, stamp, version } from "./states";

const root = mkdtempSync(join(tmpdir(), "adaptrace-finalize-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let made = 0;

const T = "d/t.md";
const NAMES = { "d/t.md": record, "d/old.md": { ...record, ...fin() } };
// Each document recorded on the first day, with what it rests on as reviewed.
async function bundleOf(docs: Docs, files: Record<string, string> = {}) {
  const dir = join(root, String(made++));
  putDocs(
    dir,
    Object.fromEntries(
      Object.entries(docs).map(([p, fm]) => [
        p,
        { created: stamp(1), generated: stamp(2), ...fm },
      ]),
    ),
  );
  for (const [p, text] of Object.entries(files)) {
    writeFileSync(join(dir, p), text);
  }
  await hashRecords(dir);
  return dir;
}
const read = (dir: string, path = T) => readFileSync(join(dir, path), "utf8");
const frontmatter = (dir: string, path = T): Frontmatter => {
  const parsed = parseDocument(read(dir, path));
  return (parsed.ok ? parsed.frontmatter : null) ?? {};
};
const all = (dir: string) =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .map((p) => [p, readFileSync(p, "utf8")]),
  );
const BY = ["--by", "human:sato", "--at", stamp(20).at];
const ACCEPTED = ["--decision-state", "accepted"];
const finalize = (dir: string, more: string[] = ACCEPTED, path = T) =>
  asked(["finalize", path, ...BY, "--bundle", dir, ...more]);
const phaseIn = async (dir: string, path = T) => {
  const is = phaseOf(lifecycle(await loadBundle(dir)), path);
  return is.ok ? (is.reason ?? is.phase) : is.problem.code;
};
const toReview = async (dir: string) => {
  const bundle = await loadBundle(dir);
  return stale(
    bundle,
    buildGraph(bundle),
    new Map(),
    new Date(stamp(20).at),
    resourceStates(bundle),
  )
    .stale.map((s) => s.path)
    .sort();
};
// Refused for this alone, with nothing written.
async function refuses(
  dir: string,
  codes: RefusalCode[],
  more: string[] = ACCEPTED,
): Promise<Answer> {
  const before = all(dir);
  const answer = await finalize(dir, [...more, "--write"]);
  expect(answer.json?.refused?.map((r: { code: string }) => r.code)).toEqual(
    codes,
  );
  for (const r of answer.json.refused) {
    expect(r.action).toBe(REFUSAL_CODES[r.code as RefusalCode]);
  }
  expect(answer.code).toBe(codes[0] === "usage" ? 2 : 1);
  expect(all(dir)).toEqual(before);
  return answer;
}

test("a decision is fixed, with who agreed, when and on what", async () => {
  const dir = await bundleOf({
    [T]: { ...record, depends_on: "/d/item.md", decision_state: "proposed" },
    "d/item.md": item,
    "m/weekly.md": { type: "Meeting" },
  });
  const before = read(dir);
  const agreed = [
    ...["--agreed-by", "A社 田中", "--agreed-at", "2026-01-19"],
    ...["--basis", "m/weekly.md"],
  ];
  const preview = await finalize(dir, [...ACCEPTED, ...agreed]);
  expect(preview.code).toBe(0);
  expect(preview.json).toMatchObject({ path: T, written: false, copies: [] });
  expect(read(dir)).toBe(before);
  const { code, json } = await finalize(dir, [
    ...[...ACCEPTED, ...agreed, "--write"],
    ...["--expect-sha256", preview.json.readSha256],
  ]);
  expect({ code, ...json }).toMatchObject({
    code: 0,
    written: true,
    writeError: null,
    copiesLeft: [],
    decision_state: "accepted",
  });
  const finalized = {
    agreed_by: "A社 田中",
    agreed_at: "2026-01-19",
    basis: "/m/weekly.md",
    ...stamp(20),
  };
  expect(json.finalized).toEqual(finalized);
  const was = parseDocument(before);
  // Nothing of its content, nor of its reviews, is another.
  expect(frontmatter(dir)).toEqual({
    ...((was.ok && was.frontmatter) || {}),
    decision_state: "accepted",
    modified: stamp(20),
    finalized,
  });
  expect(read(dir).split("---\n")[2]).toBe(before.split("---\n")[2]);
  expect(await phaseIn(dir)).toBe("fixed");
  // Its text is not changed after.
  const text = ["--body-file", join(dir, "body")];
  writeFileSync(join(dir, "body"), "\nAnother.\n");
  const stamped = ["stamp", T, "--by", "human:sato", "--bundle", dir];
  expect((await asked([...stamped, ...text])).json.refused[0].code).toMatch(
    /^phase-/,
  );
  // Again: there is nothing to do.
  await refuses(dir, ["phase-nothing-to-do"]);
});

test("minutes take no decision, and status: draft goes", async () => {
  const dir = await bundleOf({ [T]: { type: "Meeting", status: "draft" } });
  await refuses(dir, ["usage"], ACCEPTED);
  const { json } = await finalize(dir, ["--write"]);
  expect(json.decision_state).toBeUndefined();
  expect(json.finalized).toEqual(stamp(20));
  expect(frontmatter(dir).status).toBeUndefined();
  expect(await phaseIn(dir)).toBe("fixed");
});

test("an approval that is rejected is fixed, and replaces nothing", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { type: "Approval", supersedes: "/d/old.md" },
  });
  const before = read(dir, "d/old.md");
  const { json } = await finalize(dir, [
    ...["--decision-state", "rejected", "--write"],
  ]);
  expect(json.finalized).toEqual(stamp(20));
  expect(json.effects.retired).toEqual([]);
  expect([await phaseIn(dir), await phaseIn(dir, "d/old.md")]).toEqual([
    "fixed",
    "fixed",
  ]);
  expect(read(dir, "d/old.md")).toBe(before);
});

test("a value of its own counts as decision_states tells", async () => {
  const dir = await bundleOf({ [T]: record });
  const signed = ["--decision-state", "signed"];
  const { json } = await refuses(dir, ["decision-not-final"], signed);
  expect(json.refused[0].message).toContain("decision_states");
  expect(json.refused[0].command).toBeNull();
  const config = read(dir, "adaptrace.yml");
  writeFileSync(
    join(dir, "adaptrace.yml"),
    `${config}decision_states:\n  signed: approved\n`,
  );
  expect((await finalize(dir, [...signed, "--write"])).code).toBe(0);
  expect(frontmatter(dir).decision_state).toBe("signed");
});

test("one that waits stays a draft, and its value is set alone", async () => {
  const dir = await bundleOf({ [T]: record });
  const { json } = await refuses(
    dir,
    ["decision-not-final"],
    ["--decision-state", "deferred"],
  );
  const { command } = json.refused[0];
  await runs(command);
  expect(frontmatter(dir).decision_state).toBe("deferred");
  expect(await phaseIn(dir)).toBe("draft");
});
// A time after what runs() recorded.
const later = () => ["--at", new Date(Date.now() + 5000).toISOString()];
// Runs a command as a refusal gives it.
async function runs(command: string) {
  const [, ...args] = command.replace("<you>", "human:sato").split(" ");
  const answer = await asked([...args, "--write"]);
  expect(answer.json?.refused).toBeUndefined();
  expect(answer.code).toBe(0);
}

test("what the command line alone tells is a usage error", async () => {
  const dir = await bundleOf({ [T]: record });
  for (const more of [
    [],
    ["--decision-state", " "],
    [...ACCEPTED, "--agreed-by", " "],
    [...ACCEPTED, "--agreed-at", "2026-02-30"],
    [...ACCEPTED, "--agreed-at", "2026-01-21"],
    [...ACCEPTED, "--basis", ""],
    [...ACCEPTED, "--basis", T],
  ]) {
    await refuses(dir, ["usage"], more);
  }
  await refuses(dir, ["not-in-bundle"], [...ACCEPTED, "--basis", "d/no.md"]);
});

test("a document that is no draft to finalize is refused", async () => {
  const cases: [Frontmatter, RefusalCode, string[]?][] = [
    [item, "phase-not-allowed", []],
    [{ ...record, ...off }, "phase-not-allowed"],
    [
      { ...record, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
      "phase-not-allowed",
    ],
    [{ ...item, ...fin() }, "phase-fix-by-hand", []],
    [version, "phase-not-allowed", []],
  ];
  for (const [fm, code, more] of cases) {
    const { json } = await refuses(await bundleOf({ [T]: fm }), [code], more);
    if (fm === version) {
      expect(json.refused[0].message).toContain("later version of Adaptrace");
    }
  }
});

test("what has no record, or changed without one, is recorded first", async () => {
  const dir = await bundleOf({ [T]: record });
  writeFileSync(join(dir, T), read(dir).replace("The text.", "Another."));
  await refuses(dir, ["unrecorded-change"]);
  await runs(`adaptrace stamp ${T} --by <you> --bundle ${dir}`);
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);

  const bare = await bundleOf({ [T]: { ...record, generated: undefined } });
  const { json } = await refuses(bare, ["no-content-record"]);
  await runs(json.refused[0].command);
  expect((await finalize(bare, [...ACCEPTED, ...later()])).code).toBe(0);
});

test("a document with errors is refused", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, depends_on: "/d/none.md" },
  });
  const { json } = await refuses(dir, ["validate-errors"]);
  expect(json.refused[0].message).toContain("none.md");
});

test("the file of resource is recorded, or as it was recorded", async () => {
  const files = { "d/a.txt": "one\n" };
  const dir = await bundleOf(
    { [T]: { ...record, resource: "./a.txt" } },
    files,
  );
  const hash = fileSha256(join(dir, "d/a.txt"));
  await finalize(dir, [...ACCEPTED, "--write"]);
  expect(frontmatter(dir).resource_sha256).toBe(hash);
  expect(await phaseIn(dir)).toBe("fixed");
  // Its content is told by the hash of the file, not in content_sha256.
  const issues = validateAll(await loadBundle(dir));
  expect(issues.filter((i) => i.severity === "error")).toEqual([]);

  const recorded = { ...record, resource: "./a.txt", resource_sha256: hash };
  for (const state of ["accepted", "rejected"]) {
    const more = ["--decision-state", state];
    const same = await bundleOf({ [T]: recorded }, files);
    expect((await finalize(same, more)).code).toBe(0);
    writeFileSync(join(same, "d/a.txt"), "two\n");
    const { json } = await refuses(same, ["unrecorded-change"], more);
    expect(json.refused[0].message).toContain("review --files");
    await runs(
      `adaptrace review ${T} --files --meaning-changed --by <you> --bundle ${same}`,
    );
    expect((await finalize(same, [...more, ...later()])).code).toBe(0);
    rmSync(join(same, "d/a.txt"));
    await refuses(same, ["unreadable-file"], more);
  }
  // One that is no file here is not looked for.
  const url = await bundleOf({
    [T]: { ...record, resource: "https://example.com/a.pdf" },
  });
  expect((await finalize(url)).code).toBe(0);
});

test("--expect-sha256 covers the file of resource and the basis", async () => {
  const docs = {
    [T]: { ...record, resource: "./a.txt" },
    "m/weekly.md": { type: "Meeting" },
  };
  for (const [path, from, to] of [
    ["d/a.txt", "one", "two"],
    ["m/weekly.md", "The text.", "Another."],
  ] as const) {
    const dir = await bundleOf(docs, { "d/a.txt": "one\n" });
    const more = [...ACCEPTED, "--basis", "m/weekly.md"];
    const { json } = await finalize(dir, more);
    writeFileSync(join(dir, path), read(dir, path).replace(from, to));
    const late = await finalize(dir, [
      ...[...more, "--write", "--expect-sha256", json.readSha256],
    ]);
    expect(late.code).toBe(1);
    expect(late.json.refused[0].code).toBe("changed-after-read");
    expect(await phaseIn(dir)).toBe("draft");
  }
});

test("one that stale lists is reviewed first, but for its review date", async () => {
  // A dependency that changed since.
  const dir = await bundleOf({
    [T]: { ...record, depends_on: "/d/item.md", stale_after: stamp(3).at },
    "d/item.md": item,
  });
  expect((await finalize(dir)).code).toBe(0);
  writeFileSync(
    join(dir, "d/item.md"),
    read(dir, "d/item.md").replace("The text.", "Another."),
  );
  await runs(
    `adaptrace review d/item.md --meaning-changed --by <you> --bundle ${dir}`,
  );
  const { json } = await refuses(dir, ["not-reviewed"]);
  const { message } = json.refused[0];
  expect(message).toContain("d/item.md changed after its last review");
  // As the message gives it.
  await runs(/adaptrace review .*? --bundle \S+/.exec(message)?.[0] ?? "");
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);

  // A review that was asked for, and a file of sources.
  const asks = await bundleOf({
    [T]: {
      ...record,
      review_requested: [{ ...stamp(3), because: "/d/item.md" }],
    },
    "d/item.md": item,
  });
  expect(
    (await refuses(asks, ["not-reviewed"])).json.refused[0].message,
  ).toContain("a review was requested because of /d/item.md");
  const sources = [{ title: "a", resource: "./a.txt" }];
  const named = await bundleOf(
    { [T]: { ...record, sources } },
    { "d/a.txt": "one\n" },
  );
  const no = await refuses(named, ["not-reviewed"]);
  expect(no.json.refused[0].message).toContain("--files");
  await runs(`adaptrace review ${T} --files --by <you> --bundle ${named}`);
  expect((await finalize(named, [...ACCEPTED, ...later()])).code).toBe(0);
});

test("a decision replaces one: that is retired, and who rested on it told", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, supersedes: "/d/old.md" },
    "d/old.md": {
      ...record,
      ...fin(),
      depends_on: ["/d/item.md", "/d/kept.md"],
    },
    "d/item.md": item,
    "d/kept.md": item,
    "d/user.md": { ...item, depends_on: "/d/old.md" },
    "d/other.md": { ...record, supersedes: "/d/old.md" },
  });
  const user = read(dir, "d/user.md");
  const { json } = await finalize(dir, [...ACCEPTED, "--write"]);
  expect(json.finalized).toEqual({ supersedes: "/d/old.md", ...stamp(20) });
  expect(json.effects).toEqual({
    retired: [{ path: "d/old.md", reason: "superseded" }],
    restored: [],
    cancelledAgain: [],
    amended: [],
    noLongerAmended: [],
    toReview: [{ path: "d/user.md", dependencies: ["d/old.md"] }],
  });
  expect(json.leftOut).toEqual([
    { path: "d/old.md", key: "depends_on", dependency: "d/item.md" },
    { path: "d/old.md", key: "depends_on", dependency: "d/kept.md" },
  ]);
  expect(json.proposals).toEqual([
    { path: "d/other.md", key: "supersedes", target: "d/old.md" },
  ]);
  expect(json.copies.map((c: { path: string }) => c.path)).toEqual([
    "d/old.md",
  ]);
  expect(frontmatter(dir, "d/old.md")).toMatchObject({
    status: "deprecated",
    superseded_by: "/d/t.md",
  });
  expect(read(dir, "d/user.md")).toBe(user);
  expect(await toReview(dir)).toContain("d/user.md");
  // The copy is what validate expects.
  const issues = validateAll(await loadBundle(dir));
  expect(issues.filter((i) => i.code === "copy-mismatch")).toEqual([]);
});

test("the text output tells the same", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, supersedes: "/d/old.md" },
    "d/user.md": { ...item, depends_on: "/d/old.md" },
  });
  const log = spyOn(console, "log").mockImplementation(() => {});
  try {
    const args = ["finalize", T, ...BY, ...ACCEPTED, "--bundle", dir];
    expect(await run(args)).toBe(0);
    const text = String(log.mock.calls.at(-1)?.[0]);
    expect(text).toContain("d/t.md  finalized  accepted");
    expect(text).toMatch(/retires +d\/old\.md {2}\(superseded\)/);
    expect(text).toMatch(/to review +d\/user\.md/);
    expect(text).toContain("+superseded_by: /d/t.md");
  } finally {
    log.mockRestore();
  }
});

test("a decision replaces several in one write", async () => {
  const dir = await bundleOf({
    [T]: { ...record, supersedes: ["/d/a.md", "/d/b.md"] },
    "d/a.md": { ...record, ...fin() },
    "d/b.md": { ...record, ...fin() },
  });
  const { json } = await finalize(dir, [...ACCEPTED, "--write"]);
  expect(json.finalized.supersedes).toEqual(["/d/a.md", "/d/b.md"]);
  for (const p of ["d/a.md", "d/b.md"]) {
    expect(await phaseIn(dir, p)).toBe("superseded");
  }
});

test("a decision amends another, and both hold", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, amends: "/d/old.md" },
    "d/user.md": { ...item, depends_on: "/d/old.md" },
  });
  const { json } = await finalize(dir, [...ACCEPTED, "--write"]);
  expect(json.finalized).toEqual({ amends: "/d/old.md", ...stamp(20) });
  expect(json.effects).toMatchObject({
    retired: [],
    amended: ["d/old.md"],
    toReview: [{ path: "d/user.md", dependencies: ["d/old.md"] }],
  });
  expect(frontmatter(dir, "d/old.md").amended_by).toBeDefined();
  expect(await phaseIn(dir, "d/old.md")).toBe("fixed");
  // Amending the amendment, then replacing the first ends both.
  putMore(dir, "d/again.md", { ...record, amends: "/d/t.md" });
  await hashRecords(dir);
  const again = await finalize(dir, [...ACCEPTED, "--write"], "d/again.md");
  expect(again.json.effects.amended).toEqual(["d/t.md"]);
  putMore(dir, "d/new.md", { ...record, supersedes: "/d/old.md" });
  await hashRecords(dir);
  const last = await finalize(dir, [...ACCEPTED, "--write"], "d/new.md");
  expect(last.json.effects.retired).toEqual([
    { path: "d/again.md", reason: "ended" },
    { path: "d/old.md", reason: "superseded" },
    { path: "d/t.md", reason: "ended" },
  ]);
});
function putMore(dir: string, path: string, fm: Frontmatter) {
  writeFileSync(
    join(dir, path),
    serializeDocument(
      { title: path, ...fm, generated: stamp(2) },
      "\nThe text.\n",
    ),
  );
}

test("every target that cannot be replaced or amended is told of", async () => {
  const dir = await bundleOf({
    [T]: {
      ...record,
      supersedes: ["/d/off.md", "/d/amends.md", "/d/draft.md", "/d/old.md"],
    },
    "d/old.md": { ...record, ...fin() },
    "d/draft.md": record,
    "d/off.md": { ...record, ...fin(), ...off },
    "d/amends.md": {
      ...record,
      amends: "/d/old.md",
      ...fin({ amends: "/d/old.md" }),
    },
  });
  const { json } = await refuses(dir, [
    "phase-not-allowed",
    "phase-ask-person",
    "phase-ask-person",
  ]);
  const messages = json.refused.map((r: { message: string }) => r.message);
  expect(messages[0]).toContain("d/off.md");
  expect(messages[1]).toContain("d/amends.md");
  expect(messages[2]).toContain("d/draft.md");
  // Rejected, only what may never be named is.
  const no = await refuses(
    dir,
    ["phase-ask-person"],
    ["--decision-state", "rejected"],
  );
  expect(no.json.refused[0].message).toContain("d/amends.md");
});

test("a target of another kind, or that is not there, is refused", async () => {
  for (const state of ["accepted", "rejected"]) {
    const more = ["--decision-state", state];
    for (const key of ["supersedes", "amends"]) {
      const living = await bundleOf({
        [T]: { ...record, [key]: "/d/item.md" },
        "d/item.md": item,
      });
      await refuses(living, ["phase-not-allowed"], more);
      const none = await bundleOf({ [T]: { ...record, [key]: "/d/no.md" } });
      const { json } = await refuses(none, ["not-in-bundle"], more);
      expect(json.refused[0].command).toContain("link");
      await runs(json.refused[0].command);
      expect((await finalize(none, [...more, ...later()])).code).toBe(0);
    }
  }
});

test("one replaced meanwhile names what replaced it", async () => {
  const dir = await bundleOf({
    [T]: { ...record, amends: "/d/old.md" },
    "d/old.md": { ...record, ...fin() },
    "d/new.md": {
      ...record,
      supersedes: "/d/old.md",
      ...fin({ supersedes: "/d/old.md" }),
    },
  });
  // Reviewed against it as it is now.
  await runs(
    `adaptrace review ${T} --ack /d/old.md --by <you> --bundle ${dir}`,
  ).catch(() => {});
  const { json } = await finalize(dir);
  const messages = json.refused.map((r: { message: string }) => r.message);
  expect(messages.join()).toContain("d/new.md");
});

test("what would end itself is refused", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, supersedes: "/d/old.md", amends: "/d/old.md" },
  });
  const { json } = await refuses(dir, ["phase-ask-person"]);
  expect(json.refused[0].message).toContain("link --remove");
});

test("a copy that cannot be written safely is told, and holds nothing up", async () => {
  const dir = await bundleOf({
    ...NAMES,
    [T]: { ...record, supersedes: "/d/old.md" },
  });
  const old = read(dir, "d/old.md").replace(
    "\nfinalized:",
    "\nstatus: # the board asked\nfinalized:",
  );
  writeFileSync(join(dir, "d/old.md"), old);
  const { code, json } = await finalize(dir, [...ACCEPTED, "--write"]);
  expect(code).toBe(0);
  expect(json.confirm.join()).toContain("d/old.md");
  expect(json.copies).toEqual([]);
  expect(await phaseIn(dir, "d/old.md")).toBe("superseded");
  expect(read(dir, "d/old.md")).toBe(old);
});

// What tells the state of a bundle: phases, what amends what, and reviews.
function told(bundle: Awaited<ReturnType<typeof loadBundle>>) {
  const lc = lifecycle(bundle);
  return [...bundle.concepts.keys()].sort().map((p) => ({
    phase: phaseOf(lc, p),
    amendedBy: amendedBy(lc, p),
    states: viewedAll(lc).states.get(p),
  }));
}

test("a write that stops on the way did nothing or all of it", async () => {
  const dir = await bundleOf({
    [T]: {
      ...record,
      supersedes: ["/d/a.md", "/d/b.md"],
      amends: "/d/c.md",
    },
    "d/a.md": { ...record, ...fin() },
    "d/b.md": { ...record, ...fin() },
    "d/c.md": { ...record, ...fin() },
    "d/user.md": { ...item, depends_on: ["/d/a.md", "/d/c.md"] },
  });
  const bundle = await loadBundle(dir);
  const plan = planFinalize(bundle, T, (p) => read(dir, p), stamp(20), {
    state: "accepted",
    given: true,
  });
  if ("error" in plan) throw new Error(plan.error);
  const files = [plan, ...plan.copies];
  expect(files.map((f) => f.path)).toEqual([T, "d/a.md", "d/b.md", "d/c.md"]);
  const done = told(withFiles(bundle, files));
  for (let n = 1; n < files.length; n++) {
    expect(told(withFiles(bundle, files.slice(0, n)))).toEqual(done);
  }
  expect(effectsOf(bundle, withFiles(bundle, files), T)).toEqual(plan.effects);
});

test("a copy that is not written leaves it finalized, and says so", async () => {
  // Root writes whatever the permissions are.
  if (process.getuid?.() === 0) return;
  const dir = await bundleOf({
    "d/t.md": { ...record, supersedes: "/old/a.md" },
    "old/a.md": { ...record, ...fin() },
  });
  chmodSync(join(dir, "old"), 0o555);
  chmodSync(join(dir, "old/a.md"), 0o444);
  const log = spyOn(console, "log").mockImplementation(() => {});
  try {
    const args = ["finalize", T, ...BY, ...ACCEPTED, "--bundle", dir];
    expect(await run([...args, "--write"])).toBe(1);
    const text = String(log.mock.calls.at(-1)?.[0]);
    expect(text).toContain("d/t.md is finalized");
    expect(text).toContain("old/a.md");
    expect(text).not.toContain("again");
  } finally {
    log.mockRestore();
    chmodSync(join(dir, "old"), 0o755);
    chmodSync(join(dir, "old/a.md"), 0o644);
  }
  expect(await phaseIn(dir, "old/a.md")).toBe("superseded");
  // The next write of it puts the copy right.
  await runs(`adaptrace set old/a.md --set owner=x --by <you> --bundle ${dir}`);
  expect(frontmatter(dir, "old/a.md").superseded_by).toBe("/d/t.md");
});

test("a preview of one among 1000 documents is planned within 3 seconds", async () => {
  const files = Array.from({ length: 1000 }, (_, i) => {
    const fm = {
      type: i < 200 ? "Decision" : "Requirement",
      title: `D${i}`,
      ...(i < 200 && i > 0 ? fin() : {}),
      ...(i === 0 ? { supersedes: "/d/1.md" } : {}),
      ...(i >= 200
        ? {
            depends_on: [
              `/d/${i % 200 || 1}.md`,
              `/d/${(i * 7) % 199 || 1}.md`,
            ],
          }
        : {}),
      generated: stamp(2),
    };
    return {
      path: `d/${i}.md`,
      text: serializeDocument(fm, `\nText ${i}.\n`),
    };
  });
  const dir = join(root, "many");
  putDocs(dir, {});
  const bundle = migrated(await loadBundle(dir), files);
  // The texts as migrated left them are in the bundle's frontmatter alone.
  const texts = new Map(
    [...bundle.concepts.values()].map((c) => [
      c.path,
      serializeDocument(c.frontmatter, c.body),
    ]),
  );
  const start = performance.now();
  const plan = planFinalize(
    bundle,
    "d/0.md",
    (p) => texts.get(p) ?? "",
    stamp(20),
    { state: "accepted", given: true },
  );
  const took = performance.now() - start;
  if ("error" in plan) throw new Error(plan.error);
  expect(plan.effects.retired).toEqual([
    { path: "d/1.md", reason: "superseded" },
  ]);
  expect(plan.effects.toReview.length).toBeGreaterThan(3);
  expect(took).toBeLessThan(3000);
});

test("a file that sources names too is as it was recorded there", async () => {
  const sha256 = "0".repeat(64);
  const dir = await bundleOf(
    {
      [T]: {
        ...record,
        resource: "./a.txt",
        sources: [{ title: "a", resource: "./a.txt", sha256 }],
      },
    },
    { "d/a.txt": "one\n" },
  );
  expect(await toReview(dir)).toEqual([T]);
  await refuses(dir, ["unrecorded-change"]);
  await runs(
    `adaptrace review ${T} --files --meaning-changed --by <you> --bundle ${dir}`,
  );
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);
});

test("a dependency between two that are replaced is not left out", async () => {
  const dir = await bundleOf({
    [T]: { ...record, supersedes: ["/d/a.md", "/d/b.md"] },
    "d/a.md": {
      ...record,
      ...fin(),
      depends_on: ["/d/b.md", "/d/item.md"],
    },
    "d/b.md": { ...record, ...fin() },
    "d/item.md": item,
  });
  const { json } = await finalize(dir);
  expect(json.leftOut).toEqual([
    { path: "d/a.md", key: "depends_on", dependency: "d/item.md" },
  ]);
});

test("what replaced a target is offered only where link takes it", async () => {
  const replaced = { ...record, supersedes: "/d/a.md" };
  const by = { ...replaced, ...fin({ supersedes: "/d/a.md" }) };
  const cases: [Frontmatter, string[], boolean][] = [
    [by, ["/d/a.md"], true],
    [by, ["/d/a.md", "/d/b.md"], false],
    [{ ...by, ...off }, ["/d/a.md"], false],
  ];
  for (const [b, supersedes, offered] of cases) {
    const dir = await bundleOf({
      [T]: { ...record, supersedes },
      "d/a.md": { ...record, ...fin() },
      "d/b.md": b,
    });
    const { json } = await refuses(dir, [
      offered ? "phase-ask-person" : "phase-not-allowed",
    ]);
    const { message, command } = json.refused[0];
    expect(message.includes("--add")).toBe(offered);
    await runs(
      command ?? /adaptrace link .*? --bundle [^\s;]+/.exec(message)?.[0] ?? "",
    );
  }
});

test("a target that two replaced is refused, with both named", async () => {
  const by = {
    ...record,
    supersedes: "/d/a.md",
    ...fin({ supersedes: "/d/a.md" }),
  };
  const dir = await bundleOf({
    [T]: { ...record, supersedes: "/d/a.md" },
    "d/a.md": { ...record, ...fin() },
    "d/b.md": by,
    "d/c.md": by,
  });
  const { json } = await refuses(dir, ["phase-not-allowed"]);
  expect(json.refused[0].message).toContain("d/b.md and d/c.md");
  await runs(json.refused[0].command);
});

test("two that replaced each other do not hang it", async () => {
  const each = (o: string) => ({
    ...record,
    supersedes: o,
    ...fin({ supersedes: o }),
  });
  const dir = await bundleOf({
    [T]: { ...record, supersedes: "/d/a.md" },
    "d/a.md": each("/d/b.md"),
    "d/b.md": each("/d/a.md"),
  });
  const { code, json } = await finalize(dir);
  expect(code).not.toBe(0);
  expect(json.refused.length).toBeGreaterThan(0);
});

test("a document with no type is told so", async () => {
  const dir = await bundleOf({ [T]: { type: undefined } });
  const { json, err } = await finalize(dir);
  expect(json.refused[0].code).not.toBe("usage");
  expect(err).not.toContain("undefined");
});

test("a command for a dependency with # in its name runs as it is", async () => {
  const dep = "d/dep#1.md";
  const dir = await bundleOf({
    [T]: { ...record, depends_on: "/d/dep%231.md" },
    [dep]: item,
  });
  await runs(`adaptrace review ${T} --by <you> --bundle ${dir}`);
  await runs(
    `adaptrace set d/dep%231.md --set title=Changed --by <you> --bundle ${dir}`,
  );
  const { json } = await refuses(dir, ["not-reviewed"]);
  expect(json.refused[0].message).toContain("--ack '/d/dep#1.md'");
});

test("one without generated is recorded first", async () => {
  const dir = await bundleOf({ [T]: record });
  const file = join(dir, T);
  const text = await Bun.file(file).text();
  const bare = text.replace(/^generated:.*\n/m, "");
  // An edit nobody recorded is told as one all the same.
  await Bun.write(file, bare.replace("The text.", "Another."));
  const { json: edited } = await refuses(dir, ["unrecorded-change"]);
  // review would write no date, or be refused.
  expect(edited.refused[0].message).not.toContain("adaptrace review");
  await runs(`adaptrace stamp ${T} --by <you> --bundle ${dir}`);
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);
  await Bun.write(file, bare);
  const { json } = await refuses(dir, ["no-content-record"]);
  await runs(json.refused[0].command);
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);
});

test("a kind that is not finalized is not sent to a command that is not there", async () => {
  const dir = await bundleOf({ [T]: item });
  const answer = await asked([
    "finalize",
    T,
    "--by",
    "human:sato",
    "--bundle",
    dir,
  ]);
  expect(answer.json.refused[0].message).toContain(
    "comes with a later version of Adaptrace",
  );
});

test("a resource that names a document of the bundle is refused", async () => {
  const files = {
    "d/a.txt": "one\n",
    "d/b.bin": "\0\x01",
    "log.md": "# Log\n",
  };
  writeFileSync(join(root, "outside.md"), "# Outside\n");
  const names = async (resource: string, more: Frontmatter = {}) =>
    bundleOf({ [T]: { ...record, resource, ...more }, ...OLD }, files);
  const OLD = { "d/old.md": { ...record, ...fin() }, "d/item.md": item };
  for (const resource of [
    "./old.md",
    "./item.md",
    "../d/item.md",
    "../log.md",
    "./t.md",
    "/d/item.md",
    "item.md",
    "d/item.md",
    "d/../item.md",
    "/log.md",
  ])
    for (const state of ["accepted", "rejected"]) {
      const dir = await names(resource, { supersedes: "/d/old.md" });
      const more = ["--decision-state", state];
      const { json } = await refuses(dir, ["resource-in-bundle"], more);
      expect(json.refused[0].message).toContain("depends_on");
      await runs(json.refused[0].command);
      expect((await finalize(dir, [...more, ...later()])).code).toBe(0);
    }
  // With a hash as well.
  const dir = await names("./item.md");
  await runs(`adaptrace review ${T} --files --by <you> --bundle ${dir}`);
  const { json } = await refuses(dir, ["resource-in-bundle"]);
  await runs(json.refused[0].command);
  expect((await finalize(dir, [...ACCEPTED, ...later()])).code).toBe(0);

  for (const resource of [
    "./a.txt",
    "./b.bin",
    "../../outside.md",
    "/subscriptions/x",
    "none.md",
    "/none.md",
    "/d/item",
    "/d/t",
    "item",
    "old",
    "Contract",
    "https://example.com/d/item.md",
  ])
    expect((await finalize(await names(resource))).code).toBe(0);
});

test("a link that leads to a document of the bundle is seen through", async () => {
  const old = { "d/old.md": { ...record, ...fin() } };
  // The bundle through a link, with the file by its real path.
  const real = await bundleOf({ [T]: record, ...old });
  const linked = await bundleOf({
    [T]: { ...record, resource: `file://${real}/d/old.md` },
    ...old,
  });
  writeFileSync(join(real, T), read(linked));
  const link = join(root, "link");
  symlinkSync(real, link);
  await refuses(link, ["resource-in-bundle"]);
  // A link outside that leads back in, whatever its name.
  const dir = await bundleOf({
    [T]: { ...record, resource: "../../back.txt" },
    ...old,
  });
  symlinkSync(join(dir, "d/old.md"), join(root, "back.txt"));
  await refuses(dir, ["resource-in-bundle"]);
});

test("what is not told of the agreement is told before the write alone", async () => {
  const dir = await bundleOf({ [T]: record });
  const { json } = await finalize(dir, [
    ...ACCEPTED,
    "--agreed-by",
    "x",
    "--write",
  ]);
  expect(json.confirm).toHaveLength(1);
  expect(json.confirm[0]).toContain("--agreed-at, --basis");
  // It is still told, but nothing can add it: --strict does not fail for it.
  const told = validateAll(await loadBundle(dir), { strict: true }).filter(
    (i) => i.code === "missing-agreement",
  );
  expect(told).toHaveLength(1);
  expect(told.some(failsStrict)).toBe(false);
  // The minutes say nothing was agreed.
  const memo = await bundleOf({ [T]: { ...record, type: "Meeting" } });
  expect((await finalize(memo, [])).json.confirm).toEqual([]);
});
