// supersede is refused in format 3 (FR-029): a document replaces another when
// its supersedes is finalized (ADR-134). What it tells to do instead does it.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { asked } from "./ask";
import { kit, phaseIn, runs } from "./settled";
import { fin, item, off, record, version } from "./states";

const { bundleOf } = kit("supersede");

const dirs: string[] = [];
afterEach(async () => {
  mock.restore();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function supersede(dir: string, ...args: string[]) {
  const log = spyOn(console, "log").mockImplementation(() => {});
  const error = spyOn(console, "error").mockImplementation(() => {});
  const code = await run(["supersede", ...args, "--bundle", dir]);
  const text = (m: typeof log) =>
    m.mock.calls.map((c) => String(c[0])).join("\n");
  const result = { code, out: text(log), err: text(error) };
  mock.restore();
  return result;
}

async function copy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-supersede-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  return dir;
}

async function texts(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of (await readdir(dir, { recursive: true })).sort()) {
    if (f.endsWith(".md")) out[f] = await readFile(join(dir, f), "utf8");
  }
  return out;
}

test("supersede is refused, with --write too, and writes nothing", async () => {
  const dir = await copy();
  const before = await texts(dir);
  for (const extra of [[], ["--write"]]) {
    const r = await supersede(
      dir,
      "decisions/mail.md",
      "decisions/sns.md",
      "--by",
      "human:sato",
      "--format",
      "json",
      ...extra,
    );
    expect(r.code).toBe(1);
    expect(JSON.parse(r.out).refused).toMatchObject([
      { path: "decisions/mail.md", code: "phase-not-allowed", command: null },
    ]);
    expect(r.err).toContain("supersede no longer replaces a document");
  }
  expect(await texts(dir)).toEqual(before);
});

test("supersede tells what to do with a document that is edited as it is", async () => {
  const r = await supersede(
    await copy(),
    "tasks/setup.md",
    "tasks/account.md",
    "--by",
    "human:sato",
  );
  expect(r.code).toBe(1);
  expect(r.err).toStartWith("adaptrace: tasks/setup.md: ");
  expect(r.err).not.toContain("supersede no longer replaces");
});

test("a document that is not there is a usage error", async () => {
  const dir = await copy();
  for (const args of [
    ["decisions/mail.md"],
    ["decisions/mail.md", "nope.md"],
  ]) {
    expect((await supersede(dir, ...args, "--by", "human:sato")).code).toBe(2);
  }
});

// Each thing supersede was used for, and what does it now (ER-010).
const refused = async (dir: string, path = "d/new.md") => {
  const { code, json } = await asked([
    ...["supersede", "d/old.md", path, "--by", "human:sato"],
    ...["--bundle", dir],
  ]);
  expect(code).toBe(1);
  return json.refused[0] as { message: string; command: string | null };
};
const decided = (command: string) => command.replace("<state>", "accepted");

test("a finalized document: the commands told replace it with the draft", async () => {
  for (const type of ["Decision", "Meeting"]) {
    const dir = await bundleOf({
      "d/old.md": { type, ...fin() },
      "d/new.md": { type },
    });
    const first = await refused(dir);
    expect(first.command).toStartWith("adaptrace link d/new.md --add ");
    expect(first.message).toContain(`run ${first.command}, then adaptrace `);
    await runs(first.command ?? "");
    // Named now: the second command is what is left.
    const second = await refused(dir);
    expect(second.command).toStartWith("adaptrace finalize d/new.md --");
    expect(first.message).toContain(`then ${second.command}. To change only`);
    await runs(decided(second.command ?? ""));
    expect(await phaseIn(dir, "d/old.md")).toBe("superseded");
    expect(await phaseIn(dir, "d/new.md")).toBe("fixed");
  }
});

test("a file name that is encoded in the frontmatter is told as link takes it", async () => {
  const docs = {
    "d/100%.md": { ...record, ...fin() },
    "d/new.md": { ...record, amends: "/d/100%25.md" },
  };
  const dir = await bundleOf(docs);
  const args = ["supersede", "d/100%.md", "d/new.md", "--bundle", dir];
  for (let left = 2; left > 0; left--) {
    const { json } = await asked(args);
    await runs(decided(json.refused[0].command));
  }
  expect(await phaseIn(dir, "d/100%.md")).toBe("superseded");
  // The same in what finalize refuses with.
  const twice = await bundleOf({
    "d/100%.md": { ...record, ...fin(), ...off },
    "d/new.md": { ...record, amends: "/d/100%25.md" },
  });
  const { json } = await asked([
    ...["finalize", "d/new.md", "--decision-state", "accepted"],
    ...["--by", "human:sato", "--bundle", twice],
  ]);
  await runs(json.refused[0].command);
});

test("a dependency on no document is told as link takes it out", async () => {
  for (const name of ["gone%231.md", "gone%3F.md", "100%25.md"]) {
    const one = await bundleOf({
      "d/new.md": { ...record, amends: `/d/${name}` },
    });
    const { json } = await asked([
      ...["finalize", "d/new.md", "--decision-state", "accepted"],
      ...["--by", "human:sato", "--bundle", one],
    ]);
    await runs(json.refused[0].command);
    // What link refuses with, when there is one already.
    const two = await bundleOf({
      "d/new.md": { ...record, amends: `/d/${name}` },
      "d/old.md": { ...record, ...fin() },
    });
    const add = await asked([
      ...["link", "d/new.md", "--add", "amends=/d/old.md"],
      ...["--by", "human:sato", "--bundle", two],
    ]);
    await runs(add.json.refused[0].command);
  }
});

test("a version is told to wait for the next one, or to be amended", async () => {
  const old = { ...version, ...fin() };
  for (const other of [
    record,
    version,
    { ...version, supersedes: "/d/old.md" },
  ]) {
    const dir = await bundleOf({ "d/old.md": old, "d/new.md": other });
    const { message, command } = await refused(dir);
    expect(command).toBeNull();
    expect(message).toContain("which only the next version replaces");
    expect(message).not.toContain("adaptrace new");
  }
  // What is told instead can be done.
  const dir = await bundleOf({
    "d/old.md": old,
    "d/new.md": { ...record, amends: "/d/old.md" },
  });
  await runs(
    `adaptrace finalize d/new.md --decision-state accepted --by <you> --bundle ${dir}`,
  );
});

test("a draft that amends it is told to take that out as well", async () => {
  const old = { ...record, ...fin() };
  const amending = {
    ...record,
    ...fin({ amends: "/d/old.md" }),
    amends: "/d/old.md",
  };
  for (const [amends, more] of [
    ["/d/old.md", {}],
    ["/d/old.md", { supersedes: "/d/old.md" }],
    ["/d/mid.md", {}],
  ] as const) {
    const dir = await bundleOf({
      "d/old.md": old,
      "d/mid.md": amending,
      "d/new.md": { ...record, amends, ...more },
    });
    const { command } = await refused(dir);
    expect(command).toContain(`--remove amends=${amends}`);
    await runs(command ?? "");
    await runs(decided((await refused(dir)).command ?? ""));
    expect(await phaseIn(dir, "d/old.md")).toBe("superseded");
    expect(await phaseIn(dir, "d/new.md")).toBe("fixed");
  }
});

test("a finalized document and no draft to replace it: how to make one is told", async () => {
  const both = { supersedes: "/d/old.md", amends: "/d/old.md" };
  for (const other of [
    { ...record, ...fin() },
    item,
    { ...record, ...off },
    { ...record, ...off, ...both },
    { ...item, ...both },
    { ...version, ...both },
  ]) {
    const dir = await bundleOf({
      "d/old.md": { ...record, ...fin() },
      "d/new.md": other,
    });
    const { message, command } = await refused(dir);
    expect(command).toBeNull();
    const made = /make one with (.*?), then finalize it/.exec(message)?.[1];
    await runs(
      (made ?? "").replace("<path>", "d/n.md").replace("<title>", "New"),
    );
    const { command: next } = await refused(dir, "d/n.md");
    await runs(decided(next ?? ""));
    expect(await phaseIn(dir, "d/old.md")).toBe("superseded");
  }
});

test("a document kept up to date is edited, and a new name is no replacement", async () => {
  const dir = await bundleOf({ "d/old.md": item, "d/new.md": item });
  const living = await refused(dir);
  expect(living.message).toContain("edit it as it is");
  expect(living.message).toContain("To change only its name");
  expect(living.command).toBeNull();
  const late = await bundleOf({
    "d/old.md": { ...record, ...fin(), status: "deprecated" },
    "d/new.md": record,
  });
  expect((await refused(late)).message).not.toContain("To change only");
});
