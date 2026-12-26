// supersede is refused in format 3 (FR-029): a document replaces another when
// its supersedes is finalized (ADR-134). What it tells to do instead does it.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli";
import { asked } from "./ask";
import { kit, phaseIn, runs } from "./settled";
import { fin, item, record, version } from "./states";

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
const refused = async (dir: string, old = "d/old.md") => {
  const { code, json } = await asked([
    ...["supersede", old, "d/new.md", "--by", "human:sato"],
    ...["--bundle", dir],
  ]);
  expect(code).toBe(1);
  return json.refused[0] as { message: string; command: string | null };
};
const finalize = (dir: string, type: string) =>
  runs(
    `adaptrace finalize d/new.md ${type === "Decision" ? "--decision-state accepted " : ""}--by <you> --bundle ${dir}`,
  );

test("a finalized document: the two ways told replace it", async () => {
  // A name that is encoded in the frontmatter, and not in what link takes.
  for (const [type, old, named] of [
    ["Decision", "d/old.md", "d/old.md"],
    ["Meeting", "d/100%.md", "d/100%25.md"],
  ] as const) {
    const docs = { [old]: { type, ...fin() } };
    const drafted = await bundleOf({ ...docs, "d/new.md": { type } });
    const { message, command } = await refused(drafted, old);
    expect(command).toBeNull();
    expect(message).toContain("finalize the draft with adaptrace finalize");
    expect(message).toContain("To change only its name");
    const link = /in a draft with (.*?), or make/.exec(message)?.[1] ?? "";
    await runs(link.replace("<draft>", "d/new.md"));
    await finalize(drafted, type);
    expect(await phaseIn(drafted, old)).toBe("superseded");

    const body = join(drafted, "body.txt");
    await writeFile(body, "# New\n\nWhat holds now.\n");
    const alone = await bundleOf({ ...docs, "d/other.md": item });
    const made = /or make one with (.*?), then, once its text/.exec(
      message,
    )?.[1];
    expect(made).toContain(`--set supersedes=/${named} `);
    await runs(
      (made ?? "")
        .replace("<path>", "d/new.md")
        .replace("<title>", "New")
        .replace("<file>", body)
        .replace(`--bundle ${drafted}`, `--bundle ${alone}`),
    );
    await finalize(alone, type);
    expect(await phaseIn(alone, old)).toBe("superseded");
  }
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
