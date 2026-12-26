// The migration of a bundle of format 2 to format 3 (specs/004): the plan,
// and of the documents of format 2 that a merge brings into one of format 3.

import { afterAll, describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Bundle, loadBundle } from "../src/core/bundle";
import {
  parseConfig,
  readDecisionStates,
  readRecordTypes,
} from "../src/core/config";
import { parseDocument } from "../src/core/frontmatter";
import { baselineHash, conceptHash, sameHash, V1, V2 } from "../src/core/hash";
import { lifecycleOf, phaseOf } from "../src/core/lifecycle";
import { reviewStateOf } from "../src/core/look";
import { ownOf } from "../src/core/version";
import { type MigratePlan, planMigrate } from "../src/records/migrate";
import { safeBaseline } from "../src/records/migrate/format2/hash";
import { meaningChanges } from "../src/records/migrate/verify";
import { asked } from "./ask";
import saved from "./fixtures/migrate-3/ok.before.json";
import { baselined } from "./hashed";
import { runs } from "./settled";

const FIXTURES = join(import.meta.dir, "fixtures/migrate-3");
const STAMP = { by: "human:tanaka", at: "2026-12-24T10:00:00+09:00" };

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "adaptrace-format3-"));
  dirs.push(dir);
  return dir;
}

function copy(name: string): string {
  const dir = temp();
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  return dir;
}

function files(dir: string): Map<string, string> {
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && !e.parentPath.includes(".git"))
      .map((e) => join(e.parentPath, e.name))
      .sort()
      .map((p) => [p, readFileSync(p, "utf8")]),
  );
}

function put(dir: string, path: string, text: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

async function ask(dir: string, options: { noGit?: boolean } = {}) {
  const bundle = await loadBundle(dir);
  return planMigrate(
    bundle,
    (p) => readFileSync(join(bundle.root, p), "utf8"),
    STAMP,
    { latest: 3, noGit: true, ...options },
  );
}

async function plan(dir: string, options?: { noGit?: boolean }) {
  const p = await ask(dir, options);
  if ("error" in p) throw new Error(p.error);
  return p;
}

// Writes a plan as the command does: adaptrace.yml last.
function write(dir: string, p: MigratePlan, only = Number.POSITIVE_INFINITY) {
  p.changes.slice(0, only).forEach((c) => {
    put(dir, c.path, c.text);
  });
  if (only >= p.changes.length && p.config !== null) {
    put(dir, p.config.path, p.config.text);
  }
}

const lifecycle = (bundle: Bundle) =>
  lifecycleOf(
    bundle,
    readRecordTypes(bundle.root),
    readDecisionStates(bundle.root),
    V2,
  );

async function migrated(dir: string): Promise<Bundle> {
  write(dir, await plan(dir));
  return loadBundle(dir);
}

test("the migration of a bundle keeps what is to be reviewed, by document and dependency (SC-001)", async () => {
  const bundle = await migrated(copy("ok"));
  const lc = lifecycle(bundle);
  const pairs: string[] = [];
  for (const path of bundle.concepts.keys()) {
    const phase = phaseOf(lc, path);
    expect(phase.ok).toBe(true);
    if (phase.ok && phase.phase === "retired") continue;
    for (const s of reviewStateOf(lc, path)) {
      expect(s.state).not.toBe("unknown");
      if (s.state === "changed") pairs.push(`${path} ${s.target}`);
    }
  }
  const before = saved.stale.stale.flatMap((d) =>
    d.reasons.map((r) => `${d.path} ${r.dependency}`),
  );
  expect(before.length).toBeGreaterThan(0);
  expect(pairs.sort()).toEqual(before.sort());
});

test("the migration writes what format 3 reads, and nothing else (FR-008 to FR-012)", async () => {
  const dir = copy("ok");
  const p = await plan(dir);
  expect(p.refused).toEqual([]);
  expect([p.from, p.to, p.next]).toEqual([2, 3, null]);
  const before = await loadBundle(dir);
  write(dir, p);
  const bundle = await loadBundle(dir);
  const fm = (path: string) => bundle.concepts.get(path)?.frontmatter ?? {};

  for (const [path, was] of before.concepts) {
    const now = bundle.concepts.get(path);
    expect(now?.body).toBe(was.body);
    // Every value of state is kept, under one key.
    const { state, work_state, decision_state } = fm(path);
    expect(
      [state, work_state, decision_state].filter((v) => v !== undefined),
    ).toEqual(
      was.frontmatter.state === undefined ? [] : [was.frontmatter.state],
    );
    if (now === undefined || was.frontmatter.content_sha256 === undefined) {
      continue;
    }
    const base = baselineHash(now.frontmatter, V2);
    expect(
      base.kind === "hash" && sameHash(base.hash, conceptHash(now, V2)),
    ).toBe(true);
  }
  expect(fm("tasks/login.md").work_state).toBe("done");
  expect(fm("issues/bounce.md").work_state).toBe("open");
  expect(fm("change-requests/cr-1.md").decision_state).toBe("approved");
  expect(fm("change-requests/cr-2.md").work_state).toBe("done");
  expect(fm("notes/words.md").state).toBe("translating");

  // Fixed as their generated recorded, by nobody guessed (ER-003).
  expect(fm("decisions/mail.md").finalized).toEqual({
    by: "human:sato",
    at: "2026-11-10T10:00:00+09:00",
    supersedes: "/decisions/sms.md",
    migrated: true,
  });
  expect(fm("decisions/push.md").finalized).toMatchObject({ migrated: true });
  expect(fm("meetings/2026-11-09.md").finalized).toMatchObject({
    migrated: true,
  });
  for (const path of ["decisions/queue.md", "requirements/login.md"]) {
    expect(fm(path).finalized).toBeUndefined();
  }
  // The copy, in the one that was replaced alone.
  expect(fm("decisions/sms.md").superseded_by).toBe("/decisions/mail.md");
  expect(fm("decisions/sms.md").status).toBe("deprecated");
  expect(fm("requirements/fax.md").superseded_by).toBeUndefined();

  // Reviewed: moved to the version now. Not reviewed since: as it was.
  const seen = (path: string, target: string) =>
    (fm(path).dependency_versions as Record<string, unknown>)?.[target];
  const old = (path: string, target: string) =>
    (
      before.concepts.get(path)?.frontmatter.dependency_versions as Record<
        string,
        unknown
      >
    )?.[target];
  expect(seen("tasks/form.md", "/requirements/login.md")).toEqual(
    old("tasks/form.md", "/requirements/login.md"),
  );
  expect(fm("tasks/template.md").dependency_versions).toBeUndefined();
  expect(seen("tasks/notify.md", "/requirements/notify.md")).toMatchObject({
    at: "2026-10-01T10:00:00+09:00",
  });
  // One that depends on a retired document takes it as it is now.
  expect(seen("tasks/sms.md", "/decisions/sms.md")).toMatchObject({
    to: "/decisions/mail.md",
  });
  expect(seen("tasks/fax.md", "/requirements/fax.md")).toMatchObject({
    standing: "retired",
  });
});

test("the migration tells what a person confirms (FR-013)", async () => {
  const { confirm } = await plan(copy("ok"));
  expect(confirm.map((c) => [c.kind, c.path, c.about ?? null])).toEqual([
    ["decision-unknown", "change-requests/cr-2.md", null],
    ["not-finalized", "decisions/queue.md", null],
    ["state-left", "notes/words.md", null],
    ["retired-dependency", "tasks/fax.md", ["requirements/fax.md"]],
    ["retired-dependency", "tasks/sms.md", ["decisions/sms.md"]],
  ]);
});

test("adaptrace.yml is only raised, and a bundle of format 3 is not changed again", async () => {
  const dir = copy("ok");
  const p = await plan(dir);
  expect(p.config?.text).toBe(
    readFileSync(join(dir, "adaptrace.yml"), "utf8").replace(
      "format: 2",
      "format: 3",
    ),
  );
  expect(parseConfig(p.config?.text ?? "")).toMatchObject({ format: 3 });
  write(dir, p);
  const again = await plan(dir, { noGit: false });
  expect([again.changes, again.config, again.refused]).toEqual([[], null, []]);
});

test("a comment, the line and the order of the keys stay", async () => {
  const dir = copy("ok");
  const path = "tasks/login.md";
  const text = readFileSync(join(dir, path), "utf8").replace(
    "state: done",
    "state: done # shipped",
  );
  put(dir, path, text);
  const change = (await plan(dir)).changes.find((c) => c.path === path);
  expect(change?.text).toContain("\nwork_state: done # shipped\n");
  const keys = (t: string) => {
    const parsed = parseDocument(t);
    return Object.keys((parsed.ok && parsed.frontmatter) || {});
  };
  expect(keys(change?.text ?? "")).toEqual(
    keys(text).map((k) => (k === "state" ? "work_state" : k)),
  );
});

test("a migration of 1000 documents is planned within 10 seconds (SC-007)", async () => {
  const dir = temp();
  put(dir, "adaptrace.yml", "format: 2\n");
  const source = files(join(FIXTURES, "ok"));
  let count = 0;
  for (let n = 0; count < 1000; n++) {
    for (const [file, text] of source) {
      const path = file.slice(join(FIXTURES, "ok").length + 1);
      if (!path.endsWith(".md") || path === "index.md") continue;
      put(
        dir,
        `set-${n}/${path}`,
        text.replace(
          /\/(change-requests|decisions|issues|meetings|notes|requirements|tasks)\//g,
          `/set-${n}/$1/`,
        ),
      );
      count++;
    }
  }
  // The paths are of the content, so the hashes no longer hold.
  const rehash = await loadBundle(dir);
  for (const c of rehash.concepts.values()) {
    const text = readFileSync(join(dir, c.path), "utf8");
    if (c.frontmatter.content_sha256 === undefined) continue;
    put(dir, c.path, safeBaseline(text, c.path) ?? text);
  }
  const start = performance.now();
  const p = await plan(dir);
  const took = performance.now() - start;
  expect(p.refused).toEqual([]);
  expect(p.changes.length).toBeGreaterThanOrEqual(1000);
  expect(took).toBeLessThan(10_000);
}, 30_000);

test("meaningChanges tells a retired state, a replacement and a review that differ (R2)", async () => {
  const before = await loadBundle(copy("ok"));
  const dir = copy("ok");
  const bundle = await migrated(dir);
  const all = new Set(before.concepts.keys());
  expect(meaningChanges(before, lifecycle(bundle), all)).toEqual([]);
  const edit = (path: string, from: RegExp | string, to: string) => {
    const text = readFileSync(join(dir, path), "utf8");
    const next = text.replace(from, to);
    expect(next).not.toBe(text);
    put(dir, path, next);
  };
  // As if a step had gone wrong in three ways.
  edit("requirements/fax.md", "status: deprecated\n", "");
  edit(
    "decisions/mail.md",
    ", supersedes: /decisions/sms.md, migrated",
    ", migrated",
  );
  edit("tasks/login.md", /dependency_versions:\n.*\n/, "");
  const wrong = meaningChanges(before, lifecycle(await loadBundle(dir)), all);
  const told = new Map(wrong.map((w) => [w.path, w.message]));
  expect(told.get("requirements/fax.md")).toContain("in effect again");
  expect(told.get("decisions/sms.md")).toContain(
    "from decisions/mail.md to none",
  );
  expect(told.get("tasks/login.md")).toContain(
    "from none to requirements/login.md",
  );
});

// What each bundle of refused/ is refused for: the code, the documents, the
// keys to look at, and how many ways there are.
const REFUSED: Record<string, [string, string[], string[], number]> = {
  "old-in-effect": [
    "replacement-to-fix",
    ["decisions/mail.md"],
    ["supersedes", "status"],
    2,
  ],
  "new-undecided": [
    "replacement-to-fix",
    ["decisions/mail.md"],
    ["supersedes", "state", "status"],
    2,
  ],
  "new-rejected": [
    "replacement-to-fix",
    ["decisions/mail.md"],
    ["supersedes", "status"],
    2,
  ],
  "old-undecided": [
    "replacement-to-fix",
    ["decisions/mail.md"],
    ["supersedes", "state", "status"],
    2,
  ],
  "kept-up-to-date": [
    "replacement-to-fix",
    ["requirements/new.md"],
    ["supersedes", "status"],
    1,
  ],
  "two-replacements": [
    "replacement-to-fix",
    ["decisions/mail.md", "decisions/push.md"],
    ["supersedes", "supersedes"],
    1,
  ],
  "unrecorded-change": ["unrecorded-change", ["requirements/login.md"], [], 2],
  "record-without-hash": [
    "record-without-hash",
    ["requirements/login.md"],
    [],
    2,
  ],
  "two-states": [
    "record-to-fix",
    ["tasks/login.md"],
    ["state", "work_state"],
    2,
  ],
  "later-key": [
    "record-to-fix",
    ["decisions/mail.md"],
    ["state", "finalized"],
    2,
  ],
  unreadable: ["record-to-fix", ["requirements/login.md"], [], 1],
  "unsafe-edit": ["unsafe-edit", ["tasks/login.md"], ["state"], 1],
};

test("every bundle of refused/ has its reason told here", () => {
  expect(readdirSync(join(FIXTURES, "refused")).sort()).toEqual(
    Object.keys(REFUSED).sort(),
  );
});

test.each(Object.entries(REFUSED))(
  "%s is refused, with the keys and what to do, and nothing planned (SC-002)",
  async (name, [code, paths, keys, ways]) => {
    const dir = copy(join("refused", name));
    const before = files(dir);
    const p = await plan(dir);
    expect(p.changes).toEqual([]);
    expect(p.config).toBeNull();
    expect(p.refused.map((r) => [r.code as string, r.path])).toEqual(
      paths.map((path) => [code, path]),
    );
    for (const r of p.refused) {
      expect(r.keys.map((k) => k.key)).toEqual(keys);
      expect(r.choices).toHaveLength(ways);
      expect(r.message).toStartWith(`${r.path}: `);
      for (const c of r.choices) expect(c.fix).not.toBe("");
    }
    expect(files(dir)).toEqual(before);
  },
);

test("every reason of every document is told at once", async () => {
  const dir = temp();
  // The settings cannot be written safely either.
  put(dir, "adaptrace.yml", '"format": 2\n');
  for (const name of Object.keys(REFUSED)) {
    cpSync(join(FIXTURES, "refused", name), join(dir, name), {
      recursive: true,
      filter: (p) => !/adaptrace\.yml$|index\.md$/.test(p),
    });
    // Its dependencies are by the path from the root of the bundle, and are
    // of the content that is hashed.
    for (const [file, text] of files(join(dir, name))) {
      const moved = text.replace(
        /\/(decisions|requirements)\//g,
        `/${name}/$1/`,
      );
      const hashed =
        moved === text ? null : safeBaseline(moved, file.slice(dir.length + 1));
      writeFileSync(file, hashed ?? moved);
    }
  }
  const p = await plan(dir);
  const told = p.refused.map((r) => `${r.code} ${r.path}`);
  expect(told.sort()).toEqual(
    [
      "unsafe-edit null",
      ...Object.entries(REFUSED).flatMap(([name, [code, paths]]) =>
        paths.map((path) => `${code} ${name}/${path}`),
      ),
    ].sort(),
  );
  expect([p.changes, p.config]).toEqual([[], null]);
});

test.each([
  ["a comment", /^(modified: .*)$/m, "$1 # by hand"],
  ["a quoted key", /^modified:/m, '"modified":'],
])("%s on modified is told by that key", async (_, from, to) => {
  const dir = copy("ok");
  const path = "tasks/login.md";
  put(dir, path, readFileSync(join(dir, path), "utf8").replace(from, to));
  const p = await plan(dir);
  expect(p.changes).toEqual([]);
  expect(p.refused.map((r) => [r.code, r.path, r.keys[0]?.key])).toEqual([
    ["unsafe-edit", path, "modified"],
  ]);
  expect(p.refused[0]?.choices).toHaveLength(1);
});

test("a document refused for its content is not told of its hash too", async () => {
  const dir = copy("ok");
  const path = "requirements/login.md";
  const text = readFileSync(join(dir, path), "utf8");
  put(dir, path, text.replace(/^title: /m, "title: &a "));
  const { refused } = await plan(dir);
  expect(refused.map((r) => [r.code as string, r.path])).toEqual([
    ["record-to-fix", path],
  ]);
});

test("what keeps the hash from being written is told beside another reason", async () => {
  const dir = copy("ok");
  const path = "requirements/login.md";
  const text = readFileSync(join(dir, path), "utf8");
  put(
    dir,
    path,
    text
      .replace(/^(content_sha256: .*)$/m, "$1 # by hand")
      .replace("\ncreated:", "\nwork_state: done\ncreated:"),
  );
  const { refused } = await plan(dir);
  expect(refused.map((r) => [r.code as string, r.keys.at(-1)?.key])).toEqual([
    ["record-to-fix", "work_state"],
    ["unsafe-edit", "content_sha256"],
  ]);
});

test("adaptrace.yml with a byte order mark is raised", async () => {
  const dir = copy("ok");
  put(dir, "adaptrace.yml", "\uFEFFformat: 2\n");
  expect((await plan(dir)).config?.text).toBe("\uFEFFformat: 3\n");
});

test("a replaced document that cannot be read is not judged by its type", async () => {
  const dir = copy("ok");
  const path = "decisions/sms.md";
  const text = readFileSync(join(dir, path), "utf8");
  put(dir, path, text.replace("title: ", "title: ["));
  const { refused } = await plan(dir);
  expect(
    refused
      .map((r) => [r.code as string, r.path])
      .sort((x, y) => String(x[1]).localeCompare(String(y[1]))),
  ).toEqual([
    // Those that depend on it have an error of validate too.
    ["record-to-fix", "decisions/mail.md"],
    ["record-to-fix", path],
    ["record-to-fix", "tasks/sms.md"],
  ]);
});

test.each([
  ["kept-up-to-date", "requirements/old.md", ["requirements/new.md"]],
  [
    "two-replacements",
    "decisions/sms.md",
    ["decisions/mail.md", "decisions/push.md"],
  ],
])(
  "%s is told even when the replaced document cannot be read",
  async (name, old, paths) => {
    const dir = copy(join("refused", name));
    const text = readFileSync(join(dir, old), "utf8");
    put(dir, old, text.replace("title: ", "title: ["));
    const told = (await plan(dir)).refused.filter(
      (r) => r.code === "replacement-to-fix",
    );
    expect(told.map((r) => r.path)).toEqual(paths);
    for (const r of told) {
      expect(r.choices[0]?.fix).not.toMatch(/stays retired|is in effect/);
    }
  },
);

test("a format that cannot be raised is not left to a person to raise", async () => {
  const dir = copy("ok");
  put(dir, "adaptrace.yml", '"format": 2\n');
  const [r, ...rest] = (await plan(dir)).refused;
  expect(rest).toEqual([]);
  expect(r?.message).not.toContain("by hand");
  expect(r?.choices[0]?.fix).toContain("as format: 2");
  // As told.
  put(dir, "adaptrace.yml", "format: 2\n");
  expect((await plan(dir)).config?.text).toBe("format: 3\n");
});

test.each([
  ["a generated without at", "generated: { by: human:sato }", ""],
  [
    "no hash",
    "verified: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }",
    "",
  ],
  [
    "an error of validate too",
    "generated: { by: human:sato }",
    "depends_on: 5\n",
  ],
])(
  "a replacement by a document with %s gives no command it refuses",
  async (name, record, more) => {
    const dir = copy("refused/new-undecided");
    const path = "decisions/mail.md";
    let text = readFileSync(join(dir, path), "utf8")
      .replace("state: proposed", `state: accepted\n${more}`.trimEnd())
      .replace(/^generated: .*$/m, record);
    if (name === "no hash") text = text.replace(/^content_sha256: .*\n/m, "");
    put(dir, path, text);
    const { refused } = await plan(dir);
    const told = refused.find((r) => r.code === "replacement-to-fix");
    expect(told?.choices).toHaveLength(2);
    for (const c of told?.choices ?? []) {
      expect(c.command ?? "").not.toContain("--stamp");
    }
    expect(told?.choices[0]?.fix).toContain("the reason about its records");
    // That reason is there, with the command.
    expect(
      refused.some(
        (r) =>
          r.path === path &&
          r.choices.some((c) => c.command?.includes("--reviewed")),
      ),
    ).toBe(true);
  },
);

test("a decision without generated is told by that key", async () => {
  const dir = copy("refused/new-undecided");
  const path = "decisions/mail.md";
  const text = readFileSync(join(dir, path), "utf8")
    .replace("state: proposed", "state: accepted")
    .replace(/^(generated|content_sha256): .*\n/gm, "");
  put(dir, path, text);
  const [r] = (await plan(dir)).refused;
  expect(r?.keys.map((k) => k.key)).toEqual([
    "supersedes",
    "generated",
    "status",
  ]);
});

const git = (dir: string, ...args: string[]) => {
  const run = Bun.spawnSync(
    [
      "git",
      "-C",
      dir,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { stderr: "pipe" },
  );
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
};
function repository(): string {
  const dir = copy("ok");
  git(dir, "init", "-q", "--template=");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "c");
  return dir;
}

test("in git, only what is committed is migrated, and no history is needed", async () => {
  const dir = repository();
  expect((await plan(dir, { noGit: false })).refused).toEqual([]);
  const shallow = join(temp(), "clone");
  git(dir, "clone", "-q", "--depth", "1", `file://${dir}`, shallow);
  expect((await plan(shallow, { noGit: false })).refused).toEqual([]);
  expect((await plan(dir, { noGit: true })).refused.map((r) => r.code)).toEqual(
    ["no-git-in-git"],
  );
  put(dir, "tasks/new.md", "---\ntype: Task\ntitle: New\n---\n\n# New\n");
  const dirty = await plan(dir, { noGit: false });
  expect(dirty.refused).toHaveLength(1);
  expect(dirty.refused[0]?.message).toContain("tasks/new.md");
  expect(dirty.changes).toEqual([]);
});

test("outside git, the migration asks for a copy and --no-git", async () => {
  const p = await plan(copy("ok"), { noGit: false });
  expect(p.refused.map((r) => r.code)).toEqual(["not-git"]);
  expect(p.refused[0]?.message).toContain("make a copy of the bundle");
  expect(p.refused[0]?.message).toContain("--no-git");
  expect(p.changes).toEqual([]);
});

test("a migration that stopped part way is refused, with how to go back (FR-004)", async () => {
  const whole = await plan(copy("ok"));
  const { length } = whole.changes;
  expect(length).toBeGreaterThan(2);
  for (let n = 1; n <= length; n++) {
    const dir = copy("ok");
    const original = files(dir);
    write(dir, { ...whole, config: null }, n);
    const left = files(dir);
    const p = await plan(dir);
    // The settings are written last, so the bundle is still of format 2.
    expect(
      parseConfig(readFileSync(join(dir, "adaptrace.yml"), "utf8")),
    ).toMatchObject({ format: 2 });
    expect([p.changes, p.config]).toEqual([[], null]);
    expect(p.refused.length).toBeGreaterThan(0);
    expect(
      p.refused.some((r) =>
        r.choices.some((c) => c.fix.includes("git restore")),
      ),
    ).toBe(true);
    expect(files(dir)).toEqual(left);
    // Put back as told, it is migrated.
    for (const [file, text] of original) writeFileSync(file, text);
    expect((await plan(dir)).changes).toHaveLength(length);
  }
}, 60_000);

test("the hashes an earlier version left in the records are taken before the migration (ADR-086)", async () => {
  const dir = copy("ok");
  const path = "tasks/login.md";
  const text = readFileSync(join(dir, path), "utf8");
  const parsed = parseDocument(text);
  const hash = (parsed.ok ? parsed.frontmatter?.content_sha256 : null) as {
    frontmatter: string;
    body: string;
  };
  put(
    dir,
    path,
    text
      .replace(/^content_sha256: .*\n/m, "")
      .replace(
        /^generated: \{ (.*) \}$/m,
        `generated: { $1, sha256: { frontmatter: "${hash.frontmatter}", body: "${hash.body}" } }`,
      ),
  );
  const p = await plan(dir);
  expect(p.refused).toEqual([]);
  const change = p.changes.find((c) => c.path === path);
  expect(change?.steps).toContain("baseline");
  expect(change?.text).toContain('content_sha256: { frontmatter: "v2:');
});

// A branch made before the migration, merged after it (ER-014).
describe("a document of format 2 in a bundle of format 3", () => {
  const LOGIN = "tasks/login.md";
  const NAMED = [LOGIN, "--by", "human:sato"];
  async function merged(edit = (text: string) => text): Promise<string> {
    const dir = copy("ok");
    const old = readFileSync(join(dir, LOGIN), "utf8");
    write(dir, await plan(dir));
    put(dir, LOGIN, edit(old));
    return dir;
  }

  test("is migrated alone, by the whole bundle", async () => {
    const dir = await merged();
    const before = files(dir);
    const p = await plan(dir);
    expect([p.from, p.to, p.config, p.refused]).toEqual([3, 3, null, []]);
    expect(p.changes.map((c) => c.path)).toEqual([LOGIN]);
    write(dir, p);
    const text = readFileSync(join(dir, LOGIN), "utf8");
    expect(text).toContain("\nwork_state: done\n");
    expect(text).toContain('content_sha256: { frontmatter: "v2:');
    for (const [path, was] of before) {
      if (!path.endsWith(LOGIN)) expect(files(dir).get(path)).toBe(was);
    }
    expect((await plan(dir, { noGit: false })).changes).toEqual([]);
  });

  test("is not recorded before that, and no query judges it", async () => {
    const dir = await merged();
    for (const args of [
      ["review", ...NAMED],
      ["stamp", ...NAMED],
      ["set", ...NAMED, "--set", "owner=sato"],
      ["link", ...NAMED, "--remove", "satisfies=/requirements/login.md"],
    ]) {
      const { code, json } = await asked([...args, "--bundle", dir]);
      expect([args[0], code, json.refused[0]]).toMatchObject([
        args[0],
        1,
        { code: "older-hash-method", action: "migrate-bundle", path: LOGIN },
      ]);
    }
    const { json } = await asked(["stale", dir]);
    const unknown = json.unknown as { path: string; reason: string }[];
    const own = unknown.find((u) => u.path === LOGIN);
    expect(own?.reason).toContain("run adaptrace migrate on the whole bundle");
    const issues = (await asked(["validate", dir])).json as {
      code: string;
      file: string;
    }[];
    const told = issues.filter((i) => i.file === LOGIN).map((i) => i.code);
    expect(told.sort()).toEqual(["legacy-state", "older-hash-method"]);
  });

  test("changed without a record, it is recorded with migrate --stamp first", async () => {
    const dir = await merged((t) => t.replace("見直し済み。", "書き直した。"));
    const p = await plan(dir);
    expect(p.changes).toEqual([]);
    expect(p.refused.map((r) => [r.code, r.path])).toEqual([
      ["unrecorded-change", LOGIN],
    ]);
    const at = ["--bundle", dir, "--stamp", "--write"];
    const { code, err } = await asked(["migrate", ...NAMED, ...at]);
    expect([code, err]).toEqual([0, ""]);
    write(dir, await plan(dir));
    const now = readFileSync(join(dir, LOGIN), "utf8");
    expect(now).toContain("書き直した。");
    expect(now).toContain('content_sha256: { frontmatter: "v2:');
    expect((await asked(["stale", dir])).json.unknown).not.toContainEqual(
      expect.objectContaining({ path: LOGIN }),
    );
  });
});

// Two documents a merge brought in, one of which depends on the other.
describe("documents of format 2 that depend on each other, in a bundle of format 3", () => {
  const [A, B] = ["requirements/a.md", "tasks/b.md"];
  const at = (day: string) =>
    `{ by: "human:sato", at: "2026-01-${day}T10:00:00+09:00" }`;
  const doc = (type: string, lines: string) =>
    `---\ntype: ${type}\ntitle: X\n${lines}\n---\n\n# x\n`;
  const hashed = (text: string, path: string) => baselined(text, path, V1);
  const reviewed = async (dir: string) => {
    const bundle = await loadBundle(dir);
    return reviewStateOf(lifecycle(bundle), B).map((s) => s.state);
  };
  function dependent(more = "") {
    return hashed(
      doc(
        "Task",
        `satisfies: /${A}\ngenerated: ${at("02")}\nverified: [${at("05")}]${more}`,
      ),
      B,
    );
  }

  test("one with the hashes of an earlier version alone stays reviewed against", async () => {
    const dir = await merged3();
    const text = hashed(doc("Requirement", `generated: ${at("01")}`), A);
    const parsed = parseDocument(text);
    const hash = JSON.stringify(
      parsed.ok ? parsed.frontmatter?.content_sha256 : null,
    );
    put(
      dir,
      A,
      text
        .replace(/^content_sha256: .*\n/m, "")
        .replace(/^(generated: \{ .*) \}$/m, `$1, sha256: ${hash} }`),
    );
    put(dir, B, dependent());
    const p = await plan(dir);
    expect(p.refused).toEqual([]);
    write(dir, p);
    expect(await reviewed(dir)).toEqual(["same"]);
  });

  test("one whose version a review moves is to be reviewed against", async () => {
    const dir = await merged3();
    put(dir, A, hashed(doc("Requirement", `verified: [${at("03")}]`), A));
    // B was reviewed against A by its verified alone.
    const own = versionOfText(dependent());
    put(
      dir,
      B,
      dependent(
        `\ndependency_versions:\n  /${A}: { by: "human:sato", at: "2026-01-03T10:00:00+09:00", verified: true, of: "${own}" }`,
      ),
    );
    const bundle = await loadBundle(dir);
    const review = planMigrate(
      bundle,
      (p) => readFileSync(join(bundle.root, p), "utf8"),
      STAMP,
      { latest: 3, named: [A], reviewed: true },
    );
    if ("error" in review) throw new Error(review.error);
    write(dir, review);
    write(dir, await plan(dir));
    expect(await reviewed(dir)).toEqual(["changed"]);
  });

  // Of one not accepted, supersedes has no effect before nor after.
  test.each([
    ["accepted", "revoked", "nothing can replace it"],
    ["accepted", "replaced", "only one can be what replaced it"],
    ["proposed", "revoked", null],
    ["rejected", "revoked", null],
    ["rejected", "replaced", null],
    // The copies of a replacement that a merge took away.
    ["accepted", "left alone", "still in effect"],
  ])("one %s that names one %s", async (state, how, told) => {
    const dir = await merged3();
    const at1 = 'by: "human:sato", at: "2026-01-01T10:00:00+09:00"';
    const v2 = (path: string, more: string, lines = "") =>
      put(
        dir,
        path,
        baselined(
          doc(
            "Decision",
            `decision_state: accepted\ngenerated: ${at("01")}\n${lines}finalized: { ${at1}${more} }`,
          ),
          path,
          V2,
        ),
      );
    v2("d/old.md", "");
    if (how === "left alone") {
      const text = readFileSync(join(dir, "d/old.md"), "utf8");
      put(
        dir,
        "d/old.md",
        text.replace(
          "---\n",
          "---\nstatus: deprecated\nsuperseded_by: /d/x.md\n",
        ),
      );
    } else if (how === "revoked") {
      v2("d/old.md", `, revoked: { ${at1}, reason: "x" }`);
    } else {
      v2("d/x.md", ', supersedes: "/d/old.md"');
    }
    const next = doc(
      "Decision",
      `generated: ${at("01")}\nstate: ${state}\nsupersedes: /d/old.md`,
    );
    put(dir, "d/new.md", hashed(next, "d/new.md"));
    const { changes, refused } = await plan(dir);
    if (told === null) {
      expect(refused).toEqual([]);
      expect(changes.map((c) => c.path)).toContain("d/new.md");
      return;
    }
    expect(refused).toMatchObject([
      { code: "replacement-to-fix", path: "d/new.md" },
    ]);
    expect(refused[0]?.message).toContain(told);
    expect(refused[0]?.choices).not.toEqual([]);
    if (how === "replaced") expect(refused[0]?.message).toContain("d/x.md");
  });

  test("a task that names one revoked is not told that it is in effect", async () => {
    const dir = await merged3();
    const at1 = 'by: "human:sato", at: "2026-01-01T10:00:00+09:00"';
    const old = doc(
      "Decision",
      `generated: ${at("01")}\nfinalized: { ${at1}, revoked: { ${at1}, reason: "x" } }`,
    );
    put(dir, "d/old.md", baselined(old, "d/old.md", V2));
    const task = doc("Task", `generated: ${at("01")}\nsupersedes: /d/old.md`);
    put(dir, "d/new.md", hashed(task, "d/new.md"));
    const { refused } = await plan(dir);
    const told = refused.find((r) => r.code === "replacement-to-fix");
    expect(told?.path).toBe("d/new.md");
    expect(JSON.stringify(told?.choices)).not.toContain("is in effect");
  });

  test("one retired by what replaced it is told to a person", async () => {
    const dir = await merged3();
    const v2 = (text: string, path: string) => baselined(text, path, V2);
    const fin = (more = "") =>
      `finalized: { by: "human:sato", at: "2026-01-01T10:00:00+09:00"${more} }`;
    const decision = (lines: string) =>
      doc(
        "Decision",
        `decision_state: accepted\ngenerated: ${at("01")}\n${lines}`,
      );
    put(dir, "d/old.md", v2(decision(fin()), "d/old.md"));
    put(
      dir,
      "d/new.md",
      v2(
        decision(`supersedes: /d/old.md\n${fin(', supersedes: "/d/old.md"')}`),
        "d/new.md",
      ),
    );
    put(
      dir,
      B,
      hashed(doc("Task", `depends_on: /d/old.md\ngenerated: ${at("02")}`), B),
    );
    const p = await plan(dir);
    expect([p.refused, p.confirm]).toMatchObject([
      [],
      [{ kind: "retired-dependency", path: B, about: ["d/old.md"] }],
    ]);
  });

  test("one that names a draft of format 3 is told to finalize that first, which settles it", async () => {
    const dir = await merged3();
    const old = doc(
      "Decision",
      `decision_state: accepted\ngenerated: ${at("01")}`,
    );
    put(dir, "d/old.md", baselined(old, "d/old.md", V2));
    put(
      dir,
      "d/new.md",
      hashed(
        doc(
          "Decision",
          `state: accepted\nsupersedes: /d/old.md\ngenerated: ${at("02")}`,
        ),
        "d/new.md",
      ),
    );
    const told = (await plan(dir)).refused.filter((r) => r.path === "d/new.md");
    const choice = told
      .flatMap((r) => r.choices)
      .find((c) => c.command?.startsWith("adaptrace finalize "));
    expect(choice?.fix).toContain("finalize it first");
    await runs((choice?.command ?? "").replace("<state>", "accepted"));
    // It is in effect now, so what is left is whether it is to be retired.
    const left = (await plan(dir)).refused.flatMap((r) => r.choices);
    expect(left.some((c) => c.command?.includes("finalize"))).toBe(false);
  });

  test("one that names a cancelled draft of format 3 is told to reopen it first", async () => {
    const dir = await merged3();
    const old = doc("Decision", `status: deprecated\ngenerated: ${at("01")}`);
    put(dir, "d/old.md", baselined(old, "d/old.md", V2));
    const lines = `state: accepted\nsupersedes: /d/old.md\ngenerated: ${at("02")}`;
    put(dir, "d/new.md", hashed(doc("Decision", lines), "d/new.md"));
    const commands = async () =>
      (await plan(dir)).refused
        .filter((r) => r.path === "d/new.md")
        .flatMap((r) => r.choices.map((c) => c.command ?? ""))
        .filter((c) => /^adaptrace (set|finalize) /.test(c));
    const [reopen, ...others] = await commands();
    expect(reopen).toContain("--unset status");
    expect(others).toEqual([]);
    await runs(reopen ?? "");
    expect((await commands())[0]).toStartWith("adaptrace finalize d/old.md ");
  });

  async function merged3(): Promise<string> {
    const dir = copy("ok");
    write(dir, await plan(dir));
    return dir;
  }
  function versionOfText(text: string): string {
    const parsed = parseDocument(text);
    return ownOf(parsed.ok ? parsed.frontmatter : null, V1) ?? "";
  }
});

test("migrate tells what the errors are, as validate opens no bundle of format 2", async () => {
  const dir = temp();
  put(dir, "adaptrace.yml", "format: 2\n");
  const text = `---\ntype: Task\ntitle: a\ndepends_on: https://example.com/a\n---\n\n# a\n`;
  put(dir, "t/a.md", text);
  const { refused } = await plan(dir);
  const told = refused.find((r) => r.path === "t/a.md");
  expect(told?.choices[0]?.fix).toContain("https://example.com/a");
  expect(told?.choices[0]?.fix).not.toContain("adaptrace validate");
});
