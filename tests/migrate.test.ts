import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { formIssues } from "../src/checks/conformance";
import { run } from "../src/cli";
import { formatMigrate } from "../src/cli/commands/migrate";
import { loadBundle } from "../src/core/bundle";
import {
  CONFIG_FILE,
  FORMAT,
  parseConfig,
  readConfig,
} from "../src/core/config";
import { documentHash } from "../src/core/hash";
import { init } from "../src/records/init";
import { planMigrate } from "../src/records/migrate";
import { baselined, stampFixture } from "./hashed";

const DOC = (fm: string, body = "body") =>
  `---\ntype: Requirement\ntitle: A\n${fm}---\n\n# A\n\n${body}\n`;
const GENERATED =
  "created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n";

// A git repository with a bundle at .adaptrace.
async function repo() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-migrate-"));
  const bundle = join(dir, ".adaptrace");
  await mkdir(join(bundle, "req"), { recursive: true });
  let date = "2026-11-02T09:00:00+09:00";
  const git = (...args: string[]) =>
    Bun.spawnSync(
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
      {
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: date,
          GIT_COMMITTER_DATE: date,
        },
      },
    );
  git("init", "-q", "--template=");
  const write = (path: string, text: string) =>
    writeFile(join(bundle, path), text);
  const read = (path: string) => readFile(join(bundle, path), "utf8");
  const commit = (at?: string) => {
    if (at !== undefined) date = at;
    git("add", "-A");
    git("commit", "-q", "-m", "c");
  };
  const at = (value: string) => {
    date = value;
  };
  return { dir, bundle, write, read, commit, git, at };
}

// A setup record, as stamp writes it, without the entry check (ADR-082):
// the bundles here are not migrated yet.
// A document as versions before ADR-086 wrote it: content_sha256 moved
// into the sha256 of its generated entry.
async function legacy(text: Promise<string>): Promise<string> {
  const t = await text;
  const base = /^content_sha256: (\{[^\n]*\})\n/m.exec(t)?.[1];
  if (base === undefined) throw new Error("no content_sha256");
  return t
    .replace(/^content_sha256: .*\n/m, "")
    .replace(/^(generated: \{[^\n]*?) \}$/m, `$1, sha256: ${base} }`);
}

async function stamp(bundle: string, path: string, by: string) {
  await stampFixture(bundle, [path], {
    by,
    at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  });
}

async function cli(args: string[]): Promise<{ code: number; out: string }> {
  const lines: string[] = [];
  const log = spyOn(console, "log").mockImplementation((...a: unknown[]) => {
    lines.push(a.join(" "));
  });
  const error = spyOn(console, "error").mockImplementation(
    (...a: unknown[]) => {
      lines.push(a.join(" "));
    },
  );
  try {
    const code = await run(args);
    return { code, out: lines.join("\n") };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

test("the settings file is read: format, newer and invalid", () => {
  expect(parseConfig("# c\nformat: 2\n")).toEqual({ state: "ok", format: 2 });
  expect(parseConfig(`format: ${FORMAT + 1}\n`)).toEqual({
    state: "newer",
    format: FORMAT + 1,
  });
  for (const text of [
    "",
    "format: x\n",
    "format: 2.5\n",
    "format: 0\n",
    "- a\n",
  ]) {
    expect(parseConfig(text).state).toBe("invalid");
  }
});

test("init writes adaptrace.yml with the format of this version", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.created).toContain(CONFIG_FILE);
    expect(readConfig(dir)).toEqual({ state: "ok", format: FORMAT });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a document without a record, or with hashed records, follows the rules", async () => {
  const r = await repo();
  try {
    await r.write("req/new.md", DOC(""));
    await r.write("req/old.md", DOC(GENERATED));
    await r.write(
      "req/legacy.md",
      DOC("timestamp: 2026-11-01T10:00:00+09:00\n"),
    );
    // Before the migration, each is brought to the rules by migrate on
    // the whole bundle (ADR-085).
    const issues = formIssues(await loadBundle(r.bundle));
    expect(issues.map((i) => [i.path, i.remedy]).sort()).toEqual([
      ["req/legacy.md", { kind: "migrate", whole: true }],
      ["req/old.md", { kind: "migrate", whole: true }],
    ]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate dates and hashes the bundle and writes adaptrace.yml", async () => {
  const r = await repo();
  try {
    await r.write("req/undated.md", DOC(""));
    await r.write("req/old.md", DOC(GENERATED));
    r.commit();
    const preview = await cli(["migrate", r.bundle]);
    expect(preview.code).toBe(0);
    expect(preview.out).toContain("req/undated.md  dates, hash");
    expect(preview.out).toContain("req/old.md  hash");
    expect(preview.out).toContain(
      "adaptrace.yml  created with the data format",
    );
    expect(readConfig(r.bundle).state).toBe("missing");

    const written = await cli(["migrate", r.bundle, "--write"]);
    expect(written.code).toBe(0);
    expect(readConfig(r.bundle)).toEqual({ state: "ok", format: FORMAT });
    expect(await r.read("req/undated.md")).toContain("sha256");
    expect(await r.read("req/old.md")).toContain("sha256");
    expect(formIssues(await loadBundle(r.bundle))).toEqual([]);

    // Run again: nothing left.
    r.commit();
    const again = await cli(["migrate", r.bundle]);
    expect(again.out).toContain("Nothing to migrate.");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a review request without a hash is left to a person, who records the review with --reviewed", async () => {
  const r = await repo();
  const doc = DOC(
    `${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n`,
  );
  try {
    await r.write("req/a.md", doc);
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("Still not following the rules");
    expect(out.out).toContain("req/a.md  it has no content_sha256");
    expect(out.out).toContain("--reviewed");

    // --by is needed with documents.
    const noBy = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
    ]);
    expect(noBy.code).toBe(2);

    const reviewed = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:sato",
      "--write",
    ]);
    expect(reviewed.code).toBe(0);
    expect(reviewed.out).toContain("req/a.md  reviewed  (written)");
    const text = await r.read("req/a.md");
    expect(text).not.toContain("review_requested");
    expect(text).toMatch(/verified: .*by: human:sato/);
    expect(text).toMatch(/\ncontent_sha256: \{/);
    expect(formIssues(await loadBundle(r.bundle))).toEqual([]);

    // A document that follows the rules is reviewed with review.
    const again = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:sato",
    ]);
    expect(again.code).toBe(1);
    expect(again.out).toContain("follows the rules already");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a named document gets its hash on the person's word, without git (ADR-085)", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    // Written now with the time of its source: git has no record of it.
    await r.write(
      "req/a.md",
      DOC(GENERATED.replaceAll("10:00:00", "08:00:00")),
    );
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:sato",
      "--write",
    ]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("req/a.md  hash  (written)");
    expect(await r.read("req/a.md")).toContain("sha256");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a newer or broken adaptrace.yml stops migrate", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await writeFile(join(r.bundle, CONFIG_FILE), `format: ${FORMAT + 1}\n`);
    const newer = await cli(["migrate", r.bundle]);
    expect(newer.code).toBe(1);
    expect(newer.out).toContain("update Adaptrace");
    await writeFile(join(r.bundle, CONFIG_FILE), "format: x\n");
    const broken = await cli(["migrate", r.bundle]);
    expect(broken.code).toBe(1);
    expect(broken.out).toContain("fix it by hand");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("init does not create adaptrace.yml in a bundle that was there", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await writeFile(join(dir, "index.md"), "# Old\n");
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.unmigrated).toBe(true);
    expect(result.created).not.toContain(CONFIG_FILE);
    expect(readConfig(dir).state).toBe("missing");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate's errors come before a record issue", async () => {
  const r = await repo();
  try {
    // No hash, and a dependency that is not a path: validate's error.
    await r.write("req/a.md", DOC(`${GENERATED}depends_on: 3\n`));
    const [issue] = formIssues(await loadBundle(r.bundle));
    expect(issue).toEqual({
      path: "req/a.md",
      reason: "validate reports errors in it",
      remedy: { kind: "hand", fix: "fix them first" },
    });
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document dated from a later commit than a body change gets its hash", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("", "one"));
    r.commit();
    await r.write("req/a.md", DOC("", "two"));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("req/a.md  dates, hash");
    expect(formIssues(await loadBundle(r.bundle))).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed reads --ack as the other commands do", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        `${GENERATED}depends_on: /req/c.md\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n`,
      ),
    );
    await r.write("req/b.md", DOC(GENERATED));
    // With its hash: a dependency without one is not compared (ADR-088).
    await r.write(
      "req/c.md",
      baselined(
        DOC(GENERATED.replaceAll("2026-11-01T10", "2026-11-05T10")),
        "req/c.md",
      ),
    );
    r.commit();
    const args = (...ack: string[]) => [
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:sato",
      ...ack.flatMap((a) => ["--ack", a]),
    ];
    // c.md is newer: a review of it is said with --ack.
    expect((await cli(args())).code).toBe(1);
    expect((await cli(args("req/c"))).code).toBe(0);
    expect((await cli(args("/req/c.md"))).code).toBe(0);
    const missing = await cli(args("req/none.md"));
    expect(missing.code).toBe(2);
    expect(missing.out).toContain("is not a document");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a dated document with a review request without a hash gets no hash", async () => {
  const r = await repo();
  try {
    await r.write("req/b.md", DOC(GENERATED));
    await r.write(
      "req/a.md",
      DOC(
        "depends_on: /req/b.md\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n",
      ),
    );
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).toContain(
      "req/a.md  dates, dependency versions  (not written",
    );
    expect(out.out).toContain("req/a.md  it has no content_sha256");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, migrate takes --no-git, and named documents wait for the whole bundle's migration (ADR-085)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC("generated: { by: human:x }\n"));
    const out = await cli(["migrate", dir, "--write"]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("--no-git");
    expect(readConfig(dir).state).toBe("missing");
    // Without git: adaptrace.yml, and the document left is listed.
    const done = await cli(["migrate", dir, "--no-git", "--write"]);
    expect(done.code).toBe(0);
    expect(readConfig(dir).state).toBe("ok");
    expect(done.out).toContain("req/a.md");
    expect(done.out).toContain("adaptrace migrate <document> --reviewed");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const named = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:sato",
      "--write",
    ]);
    expect(named.code).toBe(1);
    expect(named.out).toContain("not migrated yet");
    expect(readConfig(r.bundle).state).toBe("missing");
    const noGit = await cli(["migrate", r.bundle, "--no-git"]);
    expect(noGit.code).toBe(1);
    expect(noGit.out).toContain("--no-git is for a bundle outside git");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("init leaves adaptrace.yml out of a bundle without a root index.md", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC(GENERATED));
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.unmigrated).toBe(true);
    expect(readConfig(dir).state).toBe("missing");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("adaptrace.yml may have comments before the document marker", () => {
  expect(parseConfig("# settings\n\n%YAML 1.2\n---\nformat: 2\n")).toEqual({
    state: "ok",
    format: 2,
  });
});

test("a later version's content_sha256 is told first, and --reviewed does not record over it", async () => {
  const r = await repo();
  const v2 = `content_sha256: { frontmatter: "v2:${"a".repeat(64)}", body: "v2:${"b".repeat(64)}" }`;
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(GENERATED));
    await r.write(
      "req/a.md",
      DOC(
        `${GENERATED}depends_on: /req/b.md\nreview_requested:\n  - { by: adaptrace/link, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n${v2}\n`,
      ),
    );
    r.commit();
    const [issue] = formIssues(await loadBundle(r.bundle), ["req/a.md"]);
    expect(issue?.reason).toBe(
      "it has a hash of a method a later version wrote",
    );
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:sato",
    ]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("update Adaptrace");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document named by its bundle path asks for --by, and a mistyped bundle is told", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const noBy = await cli(["migrate", "req/a.md", "--bundle", r.bundle]);
    expect(noBy.code).toBe(2);
    expect(noBy.out).toContain("needs --by");
    const typo = await cli(["migrate", `${r.bundle}x`]);
    expect(typo.code).toBe(2);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, a review request without a hash alone does not stop adaptrace.yml", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/b.md"), DOC(""));
    await writeFile(
      join(dir, "req/a.md"),
      DOC(
        "depends_on: /req/b.md\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n",
      ),
    );
    await stamp(dir, "req/b.md", "human:sato");
    // a.md: an unhashed generated beside the unhashed request.
    const a = await readFile(join(dir, "req/a.md"), "utf8");
    await writeFile(
      join(dir, "req/a.md"),
      a.replace("depends_on:", `${GENERATED}depends_on:`),
    );
    const [issue] = formIssues(await loadBundle(dir), ["req/a.md"]);
    expect(issue?.reason).toContain("it has no content_sha256");
    const out = await cli(["migrate", dir, "--no-git", "--write"]);
    expect(out.code).toBe(0);
    expect(readConfig(dir).state).toBe("ok");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("init creates adaptrace.yml beside a README.md alone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await writeFile(join(dir, "README.md"), "# Project\n");
    await mkdir(join(dir, "node_modules/x"), { recursive: true });
    await writeFile(join(dir, "node_modules/x/README.md"), "# x\n");
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.unmigrated).toBe(false);
    expect(readConfig(dir).state).toBe("ok");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a content a merge changed is dated at the merge, not before it", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("", "base"));
    r.commit("2026-01-01T09:00:00+09:00");
    r.git("branch", "-q", "-M", "main");
    r.git("checkout", "-q", "-b", "feature");
    await r.write("req/a.md", DOC("", "feature"));
    r.commit("2026-01-02T09:00:00+09:00");
    r.git("checkout", "-q", "main");
    await r.write("req/a.md", DOC("", "main"));
    r.commit("2026-01-03T09:00:00+09:00");
    r.at("2026-01-10T09:00:00+09:00");
    r.git("merge", "-q", "feature", "-m", "m");
    // A conflict, settled with a new content in the merge.
    await r.write("req/a.md", DOC("", "settled"));
    r.git("add", "-A");
    // A file the merge alone added has a date too.
    await r.write("req/c.md", DOC("", "c"));
    r.git("add", "-A");
    r.git("commit", "-q", "--no-edit");
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("req/a.md  dates, hash");
    expect(out.out).toContain("req/c.md  dates, hash");
    const merged = "{ by: process:git, at: 2026-01-10T09:00:00+09:00";
    // a.md: the merge date, not a branch's (01-02) or main's (01-03);
    // created stays at its first add.
    const a = await r.read("req/a.md");
    expect(a).toContain(`generated: ${merged}`);
    expect(a).toContain(
      "created: { by: process:git, at: 2026-01-01T09:00:00+09:00 }",
    );
    expect(a).not.toContain("2026-01-02");
    expect(a).not.toContain("2026-01-03");
    // c.md: added by the merge alone, so created is the merge too.
    const c = await r.read("req/c.md");
    expect(c).toContain(`generated: ${merged}`);
    expect(c).toContain(`created: ${merged} }`);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a merge that took one side's content dates it from that side", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("", "base"));
    r.commit("2026-01-01T09:00:00+09:00");
    r.git("branch", "-q", "-M", "main");
    r.git("checkout", "-q", "-b", "feature");
    await r.write("req/a.md", DOC("", "feature"));
    r.commit("2026-01-02T09:00:00+09:00");
    r.git("checkout", "-q", "main");
    await r.write("req/a.md", DOC("", "main"));
    // Another file main alone changed keeps the merge unlike both parents
    // in the bundle as a whole, so a walk of the bundle sees main's commit.
    await r.write("req/b.md", DOC("", "b"));
    r.commit("2026-01-03T09:00:00+09:00");
    r.at("2026-01-10T09:00:00+09:00");
    r.git("merge", "-q", "feature", "-m", "m");
    // The conflict settled with the feature's content as it was.
    await r.write("req/a.md", DOC("", "feature"));
    r.git("add", "-A");
    r.git("commit", "-q", "--no-edit");
    // log.follow would walk past the history simplification.
    r.git("config", "log.follow", "true");
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    // Dated by the commit that wrote the content, as a clean merge of the
    // feature would be, never by main's discarded one; hashed, since the
    // content at that commit is the one now.
    expect(out.out).toContain("req/a.md  dates, hash");
    const a = await r.read("req/a.md");
    expect(a).toContain(
      "generated: { by: process:git, at: 2026-01-02T09:00:00+09:00",
    );
    expect(a).not.toContain("2026-01-03");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("created is not taken from a side branch's add of a path the merge did not keep", async () => {
  const r = await repo();
  try {
    await r.write("req/base.md", DOC("", "base"));
    r.commit("2026-01-01T09:00:00+09:00");
    r.git("branch", "-q", "-M", "main");
    r.git("checkout", "-q", "-b", "side");
    r.git("checkout", "-q", "main");
    await r.write("req/x.md", DOC("", "main"));
    r.commit("2026-02-01T09:00:00+09:00");
    r.git("checkout", "-q", "side");
    await r.write("req/x.md", DOC("", "side"));
    await r.write("req/s.md", DOC("", "s"));
    r.commit("2026-03-01T09:00:00+09:00");
    await rm(join(r.bundle, "req/x.md"));
    r.commit("2026-03-02T09:00:00+09:00");
    r.git("checkout", "-q", "main");
    // Changed after the side's add: created is not held back by it.
    await r.write("req/x.md", DOC("", "main, changed"));
    r.commit("2026-03-05T09:00:00+09:00");
    r.at("2026-03-10T09:00:00+09:00");
    r.git("merge", "-q", "--no-edit", "side");
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    expect(await r.read("req/x.md")).toContain(
      "created: { by: process:git, at: 2026-02-01T09:00:00+09:00 }",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document whose name git quotes gets its dates", async () => {
  const r = await repo();
  try {
    // git log quotes a path with a double quote even with core.quotePath
    // off: the dates are read without parsing the paths it prints.
    // log.showRoot off would list the first commit with no files.
    r.git("config", "log.showRoot", "false");
    await r.write('req/a"b.md', DOC("", "one"));
    r.commit("2026-01-01T09:00:00+09:00");
    await r.write('req/a"b.md', DOC("", "two"));
    r.commit("2026-01-05T09:00:00+09:00");
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    const a = await r.read('req/a"b.md');
    expect(a).toContain(
      "created: { by: process:git, at: 2026-01-01T09:00:00+09:00 }",
    );
    expect(a).toContain(
      "generated: { by: process:git, at: 2026-01-05T09:00:00+09:00",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a CRLF adaptrace.yml with many comments is read at once", () => {
  const started = performance.now();
  expect(parseConfig(`${"# c\r\n".repeat(40)}format: 2\r\n`).state).toBe("ok");
  expect(parseConfig(`format: 2\n---${"\n \t".repeat(20000)}x`).state).toBe(
    "invalid",
  );
  expect(performance.now() - started).toBeLessThan(500);
  expect(parseConfig("format: 2\n...\n# end\n").state).toBe("ok");
});

test("init counts a document at the root, and migrate --write refuses a directory inside a bundle", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await writeFile(join(dir, "goal.md"), DOC(GENERATED));
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.unmigrated).toBe(true);
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/a.md"), DOC(GENERATED));
    const inside = await cli(["migrate", join(dir, "req"), "--write"]);
    expect(inside.code).toBe(2);
    expect(inside.out).toContain("inside the bundle");
    expect(readConfig(join(dir, "req")).state).toBe("missing");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a merge that kept the dated content lets it get its hash", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("", "base"));
    await r.write("req/b.md", DOC("", "base"));
    r.commit("2026-01-01T09:00:00+09:00");
    r.git("branch", "-q", "-M", "main");
    r.git("checkout", "-q", "-b", "feature");
    await r.write("req/a.md", DOC("", "feature"));
    r.commit("2026-01-02T09:00:00+09:00");
    r.git("checkout", "-q", "main");
    await r.write("req/b.md", DOC("", "main"));
    r.commit("2026-01-03T09:00:00+09:00");
    r.at("2026-01-10T09:00:00+09:00");
    r.git("merge", "-q", "--no-ff", "feature", "-m", "m");
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).toContain("req/a.md  dates, hash");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the remaining list keeps the issue beside a step's note", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    await stamp(r.bundle, "req/b.md", "human:sato");
    // A request an earlier version wrote, before content_sha256.
    const b = (await r.read("req/b.md")).replace(/^content_sha256: .*\n/m, "");
    await r.write(
      "req/b.md",
      b.replace(
        "---\n\n",
        "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\n---\n\n",
      ),
    );
    const out = await cli([
      "migrate",
      "req/b.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:sato",
    ]);
    expect(out.out).toContain("req/b.md  it has no content_sha256");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --write refuses a bundle given inside another, at any depth", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nest-"));
  try {
    // In git, the walk goes up to the top of the repository.
    Bun.spawnSync(["git", "init", "-q", dir]);
    await init(dir, { title: "T", today: "2026-12-09" });
    await mkdir(join(dir, "requirements/sub"), { recursive: true });
    for (const args of [
      ["migrate", join(dir, "requirements/sub"), "--write"],
      ["migrate", join(dir, "requirements/sub")],
      ["migrate", "--bundle", join(dir, "requirements"), "--write"],
    ]) {
      const out = await cli(args);
      expect(out.code).toBe(2);
      expect(out.out).toContain("inside the bundle");
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate --write runs in a bundle under a docs site with index.md and log.md", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-site-"));
  try {
    await writeFile(join(dir, "index.md"), "# Site\n");
    await writeFile(join(dir, "log.md"), "# Log\n");
    await mkdir(join(dir, "b"));
    await init(join(dir, "b"), { title: "T", today: "2026-12-09" });
    const out = await cli(["migrate", join(dir, "b"), "--write"]);
    expect(out.out).not.toContain("inside the bundle");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the whole-bundle migration keeps a legacy hash of an unknown method in a generated without at, and git does not vouch over it", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC(
        `generated: { by: human:x, sha256: { frontmatter: "v2:aa", body: "v2:bb" } }\n`,
      ),
    );
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    // The entry's hash is kept as it is; a later version's tells nothing
    // here, so git does not vouch over it (ADR-086).
    expect(out.out).toContain("req/a.md  dates  (not written");
    expect(out.out).toContain(
      'sha256: { frontmatter: "v2:aa", body: "v2:bb" }, at:',
    );
    expect(out.out).not.toContain("+content_sha256:");
    expect(out.out).toContain(
      "req/a.md  the sha256 in its newest record is of a method this version does not know: update Adaptrace",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a record without by or a readable at does not follow the rules, nor gets a hash", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("generated: { at: 2026-01-01T00:00:00Z }\n"));
    await r.write(
      "req/b.md",
      DOC("generated: { by: human:x, at: 2026-01-01 }\n"),
    );
    r.commit();
    const out = await cli(["migrate", r.bundle, "--format", "json"]);
    const json = JSON.parse(out.out);
    expect(json.documents.map((d: { path: string }) => d.path)).not.toContain(
      "req/a.md",
    );
    expect(json.remaining.map((i: { path: string }) => i.path).sort()).toEqual([
      "req/a.md",
      "req/b.md",
    ]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a bundle root under a project's log.md, or reached through a symlink, is judged by its real path", async () => {
  const r = await repo();
  const link = join(tmpdir(), `adaptrace-link-${process.pid}`);
  try {
    await writeFile(join(r.dir, "log.md"), "# Dev log\n");
    await r.write("index.md", '---\nokf_version: "0.2"\n---\n\n# B\n');
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const root = await cli(["migrate", r.bundle]);
    expect(root.out).not.toContain("inside the bundle");
    await symlink(r.dir, link);
    const inside = await cli([
      "migrate",
      join(link, relative(r.dir, r.bundle), "req"),
    ]);
    expect(inside.code).toBe(2);
    expect(inside.out).toContain("inside the bundle");
  } finally {
    await rm(link, { force: true });
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed makes a record without by anew (ADR-084)", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC("generated: { at: 2026-11-01T10:00:00+09:00 }\n"),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
    ]);
    // The person reviewed the whole document: the record nobody can read
    // goes, and the content is recorded with generated.
    expect(out.code).toBe(0);
    expect(out.out).toContain("generated: { by: human:x");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, migrate is refused without --no-git, as git may have dated the bundle (ADR-085)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await writeFile(join(dir, "r1.md"), DOC(""));
    const out = await cli(["migrate", dir, "--write"]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("--no-git");
    expect(readConfig(dir).state).toBe("missing");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a directory of a bundle made by init is refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await init(dir, { title: "T", today: "2026-12-09" });
    await rm(join(dir, CONFIG_FILE));
    const out = await cli(["migrate", join(dir, "requirements")]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("inside the bundle");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a file whose frontmatter cannot be read stays in the remaining list", async () => {
  const r = await repo();
  try {
    await r.write("req/bad.md", "# no frontmatter\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--format", "json"]);
    const json = JSON.parse(out.out);
    expect(json.remaining.map((i: { path: string }) => i.path)).toContain(
      "req/bad.md",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed --meaning-changed asks to acknowledge a newer dependency", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(""));
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:x, at: 2026-01-01T00:00:00Z }\ndepends_on: /req/b.md\nreview_requested:\n  - { by: adaptrace/x, at: 2026-01-02T00:00:00Z, because: /req/a.md }\n",
      ),
    );
    r.commit();
    await stamp(r.bundle, "req/b.md", "human:x");
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--meaning-changed",
      "--by",
      "human:x",
    ]);
    expect(out.code).toBe(1);
    expect(out.out.split("\n")[0]).toContain("--ack");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a shallow clone is refused before anything", async () => {
  const r = await repo();
  const clone = await mkdtemp(join(tmpdir(), "adaptrace-shallow-"));
  try {
    await r.write("req/a.md", DOC(""));
    r.commit("2026-01-01T09:00:00+09:00");
    await r.write("req/b.md", DOC(""));
    r.commit("2026-01-02T09:00:00+09:00");
    Bun.spawnSync([
      "git",
      "clone",
      "-q",
      "--depth",
      "1",
      `file://${r.dir}`,
      join(clone, "c"),
    ]);
    const out = await cli([
      "migrate",
      join(clone, "c", relative(r.dir, r.bundle)),
    ]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("shallow clone");
    expect(readConfig(join(clone, "c", relative(r.dir, r.bundle))).state).toBe(
      "missing",
    );
  } finally {
    await rm(clone, { recursive: true, force: true });
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed records a legacy timestamp beside a request, and a document never recorded, with generated", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/f.md",
      DOC(
        "timestamp: 2026-01-01T00:00:00Z\nreview_requested:\n  - { by: adaptrace/1, at: 2026-01-02T00:00:00Z }\n",
      ),
    );
    await r.write(
      "req/d.md",
      DOC(
        "review_requested:\n  - { by: adaptrace/1, at: 2026-01-02T00:00:00Z }\n",
      ),
    );
    r.commit();
    const f = await cli([
      "migrate",
      "req/f.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:y",
    ]);
    // The timestamp and the request go (ADR-084).
    expect(f.code).toBe(0);
    expect(f.out).toContain("-timestamp:");
    expect(f.out).toContain("generated: { by: human:y");
    const d = await cli([
      "migrate",
      "req/d.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:y",
    ]);
    // The whole content reviewed: recorded with generated, with no
    // --meaning-changed to claim (ADR-084).
    expect(d.code).toBe(0);
    expect(d.out).toContain("generated");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the form check on the conformance fixture", async () => {
  const root = join(import.meta.dir, "fixtures/conformance");
  expect(readConfig(root)).toEqual({ state: "ok", format: 2 });
  const issues = new Map(
    formIssues(await loadBundle(root)).map((i) => [i.path, i]),
  );
  expect(issues.has("req/no-record.md")).toBe(false);
  expect(issues.get("req/no-hash.md")?.reason).toContain(
    "it has no content_sha256",
  );
  expect(issues.get("req/no-hash.md")?.remedy).toEqual({ kind: "migrate" });
  expect(issues.get("req/no-by.md")?.reason).toContain("has no by");
  // A request with no content_sha256: a rewrite nobody reviewed may be in
  // it, so the person reviews it.
  expect(issues.get("req/unhashed-request.md")?.reason).toContain(
    "it has no content_sha256",
  );
  expect(issues.get("req/unhashed-request.md")?.remedy).toEqual({
    kind: "reviewed",
  });
  expect(issues.get("req/legacy.md")?.reason).toContain("legacy timestamp");
});

test("migrate --reviewed removes a request stale cannot read, and takes a dependency edited after a hashed record as reviewed", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(GENERATED));
    await r.write(
      "req/x.md",
      DOC(
        `${GENERATED}review_requested:\n  - { at: 2026-01-02, because: /req/b.md }\n`,
      ),
    );
    await r.write("req/y.md", DOC(GENERATED));
    r.commit();
    const x = await cli([
      "migrate",
      "req/x.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:y",
    ]);
    // The request goes with the others, and the review is recorded with
    // verified over the generated that is there (ADR-084).
    expect(x.code).toBe(0);
    expect(x.out).toContain("-review_requested:");
    expect(x.out).toContain("verified");
    await stamp(r.bundle, "req/y.md", "human:y");
    // As an earlier version left it: no content_sha256.
    const y = (await r.read("req/y.md")).replace(/^content_sha256: .*\n/m, "");
    await r.write(
      "req/y.md",
      y.replace(
        "---\n\n",
        "depends_on: /req/b.md\nreview_requested:\n  - { by: adaptrace/1, at: 2026-01-02T00:00:00Z }\n---\n\n",
      ),
    );
    const out = await cli([
      "migrate",
      "req/y.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:y",
    ]);
    // The person reviewed the whole document, the key edited by hand
    // too (ADR-084): no stamp first, which would refuse it.
    expect(out.code).toBe(0);
    expect(out.out).not.toContain("adaptrace stamp");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a bundle with changes not committed is refused before anything", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("generated: { by: human:x }\n"));
    await r.write("req/b.md", DOC(GENERATED));
    r.commit("2026-01-01T09:00:00+09:00");
    r.git("rm", "-q", ".adaptrace/req/a.md");
    r.commit("2026-01-02T09:00:00+09:00");
    // Written again after its deletion: no commit has this file.
    await r.write("req/a.md", DOC("generated: { by: human:x }\n"));
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("not committed");
    expect(readConfig(r.bundle).state).toBe("missing");
    expect(await r.read("req/a.md")).not.toContain("at:");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate refuses the directory around a bundle, and --reviewed removes a review_requested that is a scalar", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("index.md", '---\nokf_version: "0.2"\n---\n\n# B\n');
    await r.write("req/a.md", DOC(`${GENERATED}review_requested: /req/a.md\n`));
    r.commit();
    const around = await cli(["migrate", r.dir]);
    expect(around.code).toBe(2);
    expect(around.out).toContain("holds the bundle");
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
    ]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("-review_requested: /req/a.md");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, a bundle that needs neither a date nor a hash is migrated, with created and modified from its records", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req"));
    await writeFile(join(dir, "req/b.md"), DOC(""));
    await stamp(dir, "req/b.md", "human:sato");
    const before = await readFile(join(dir, "req/b.md"), "utf8");
    const cleared = before.replace(/^(created|modified):.*\n/gm, "");
    await writeFile(join(dir, "req/b.md"), cleared);
    const out = await cli(["migrate", dir, "--no-git", "--write"]);
    expect(out.code).toBe(0);
    expect(readConfig(dir).state).toBe("ok");
    const after = await readFile(join(dir, "req/b.md"), "utf8");
    expect(after).toContain("created:");
    expect(after).toContain("modified:");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a document with a type above a bundle does not make it part of another", async () => {
  const r = await repo();
  try {
    await writeFile(
      join(r.dir, "_index.md"),
      "---\ntype: docs\n---\n\n# Site\n",
    );
    await r.write("index.md", "# B\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).not.toContain("inside the bundle");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a bundle root without marks under a project's log.md is migrated", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.dir, "log.md"), "# Dev log\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).not.toContain("inside the bundle");
    expect(parseConfig("format: 2\nformat: 2\n").state).toBe("invalid");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a directory of a bundle with its own log.md is still inside the bundle", async () => {
  const r = await repo();
  try {
    await r.write("index.md", '---\nokf_version: "0.2"\n---\n\n# B\n');
    await r.write("req/log.md", "# Log\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", join(r.bundle, "req")]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("inside the bundle");
    expect(parseConfig('format: 2\n"format": 5\n').state).toBe("invalid");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a migrated bundle's new document without a record is left to stamp", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await cli(["migrate", r.bundle, "--write"]);
    await r.write("req/n.md", DOC(""));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--format", "json"]);
    const json = JSON.parse(out.out);
    expect(json.documents.map((d: { path: string }) => d.path)).not.toContain(
      "req/n.md",
    );
    expect(
      parseConfig("format: 2\nrecommended:\n  Task:\n    format: x\n").state,
    ).toBe("ok");
    expect(parseConfig('title: "{format}"\nformat: 2\n').state).toBe("ok");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a project root whose only mark is its own log.md is no bundle root above a marked one", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.dir, "log.md"), "# Dev log\n");
    await r.write("index.md", '---\nokf_version: "0.2"\n---\n\n# B\n');
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.dir]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("holds the bundle");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a migrated bundle is only listed again, in a shallow clone too", async () => {
  const r = await repo();
  const clone = await mkdtemp(join(tmpdir(), "adaptrace-shallow-"));
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    await r.write("req/n.md", DOC("generated: { by: human:x }\n"));
    r.commit();
    const again = await cli(["migrate", r.bundle, "--write"]);
    expect(again.code).toBe(0);
    expect(again.out).not.toContain("(written)");
    expect(await r.read("req/n.md")).not.toContain("at:");
    Bun.spawnSync([
      "git",
      "clone",
      "-q",
      "--depth",
      "1",
      `file://${r.dir}`,
      join(clone, "c"),
    ]);
    const shallow = await cli([
      "migrate",
      join(clone, "c", relative(r.dir, r.bundle)),
    ]);
    expect(shallow.code).toBe(0);
  } finally {
    await rm(clone, { recursive: true, force: true });
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a refused migration dates the document once it is committed", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await r.write("req/c.md", DOC("generated: { by: human:x }\n"));
    const first = await cli(["migrate", r.bundle, "--write"]);
    expect(first.code).toBe(1);
    expect(readConfig(r.bundle).state).toBe("missing");
    r.commit("2026-11-05T09:00:00+09:00");
    const again = await cli(["migrate", r.bundle, "--write"]);
    expect(again.code).toBe(0);
    expect(await r.read("req/c.md")).toContain("at: 2026-11-05T09:00:00+09:00");
    expect(readConfig(r.bundle).state).toBe("ok");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed takes one document, as review does", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "req/b.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--meaning-changed",
      "--by",
      "human:y",
    ]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("takes the one document");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, a directory deep inside a bundle is refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await mkdir(join(dir, "req", "sub"), { recursive: true });
    await writeFile(join(dir, "index.md"), '---\nokf_version: "0.2"\n---\n');
    await writeFile(join(dir, "req/sub/s.md"), DOC(""));
    const out = await cli(["migrate", join(dir, "req", "sub")]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("inside the bundle");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed leaves a generated without its at to the whole bundle's migrate in git, which dates it", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("generated: { by: human:a }\n"));
    r.commit("2025-01-02T03:04:05Z");
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
    ]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("adaptrace migrate on the whole bundle");
    const named = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:x",
    ]);
    expect(named.out).toContain("adaptrace migrate on the whole bundle");
    expect(named.out).not.toContain("adaptrace migrate <document> --by");
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    expect(await r.read("req/a.md")).toContain(
      "generated: { by: human:a, at: 2025-01-02T03:04:05Z",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document git ignores, and a repository git cannot read, are refused before anything", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    await writeFile(join(r.dir, ".gitignore"), "local.md\n");
    r.commit();
    await r.write("req/local.md", DOC("generated: { by: human:a }\n"));
    const ignored = await cli(["migrate", r.bundle, "--write"]);
    expect(ignored.code).toBe(1);
    expect(ignored.out).toContain("req/local.md");
    expect(readConfig(r.bundle).state).toBe("missing");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-badgit-"));
  try {
    await writeFile(join(dir, ".git"), "gitdir: /nonexistent/gitdir\n");
    await mkdir(join(dir, "b", "req"), { recursive: true });
    await writeFile(join(dir, "b/req/a.md"), DOC(""));
    const out = await cli(["migrate", join(dir, "b")]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("git cannot read");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("init takes a README.md in a directory below for no bundle", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-init-"));
  try {
    await mkdir(join(dir, "templates"));
    await writeFile(join(dir, "templates/README.md"), "# T\n");
    const result = await init(dir, { title: "T", today: "2026-12-09" });
    expect(result.unmigrated).toBe(false);
    expect(readConfig(dir).state).toBe("ok");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a document git ignores is refused whatever records it has", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    await writeFile(join(r.dir, ".gitignore"), "ign.md\n");
    r.commit();
    await r.write(
      "req/ign.md",
      DOC("verified: { by: human:x, at: 2026-01-01T00:00:00Z }\n"),
    );
    const out = await cli(["migrate", r.bundle]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("req/ign.md");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a bundle root with another bundle inside is refused", async () => {
  const r = await repo();
  try {
    await r.write("index.md", '---\nokf_version: "0.2"\n---\n\n# B\n');
    await r.write("req/a.md", DOC(GENERATED));
    await mkdir(join(r.bundle, "sub", "req"), { recursive: true });
    await r.write("sub/index.md", '---\nokf_version: "0.2"\n---\n\n# S\n');
    await r.write("sub/req/s.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("holds the bundle");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document git ignores is found by its name as it is, quotes and all", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    await writeFile(join(r.dir, ".gitignore"), "*ign*.md\n");
    r.commit();
    await r.write(
      'req/ign"q.md',
      DOC("verified: { by: human:x, at: 2026-01-01T00:00:00Z }\n"),
    );
    const out = await cli(["migrate", r.bundle]);
    expect(out.code).toBe(1);
    expect(out.out).toContain('req/ign"q.md');
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a rename not committed is named by its new path once", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    r.git("mv", ".adaptrace/req/a.md", ".adaptrace/req/b.md");
    const out = await cli(["migrate", r.bundle]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("(.adaptrace/req/b.md)");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a rerun lists each document left with the advice of its remedy (ADR-084)", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:x, at: 2026-01-01T00:00:00Z }\ncontent_sha256: v1:abc\n",
      ),
    );
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).toContain("req/a.md  its content_sha256");
    expect(out.out).toContain(
      "adaptrace migrate <document> --reviewed --by <you>",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a migrated bundle is only listed: git adds no hash after the first migration (ADR-085)", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("req/a.md  it has no content_sha256");
    expect(out.out).toContain("adaptrace migrate <document> --by <you>");
    expect(await r.read("req/a.md")).not.toContain("sha256");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document the hash step leaves takes that step's remedy in the JSON (ADR-084)", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await r.write("req/a.md", DOC(GENERATED, "changed by hand"));
    r.commit();
    const out = await cli(["migrate", r.bundle, "--format", "json"]);
    const [left] = JSON.parse(out.out).remaining;
    expect(left.path).toBe("req/a.md");
    expect(left.note).toContain("stale-generated");
    expect(left.remedy).toEqual({ kind: "reviewed" });
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document with validate's errors keeps its remedy, whatever a step's note says", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    // Not committed, with an error: the hash step leaves it with a note.
    await r.write("req/a.md", DOC(`${GENERATED}depends_on: 3\n`));
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:x",
      "--format",
      "json",
    ]);
    const left = JSON.parse(out.out).remaining.find(
      (i: { path: string }) => i.path === "req/a.md",
    );
    expect(left.reason).toBe("validate reports errors in it");
    expect(left.remedy).toEqual({ kind: "hand", fix: "fix them first" });
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed makes every record anew that the rules do not read, keeping the ones they do (ADR-084)", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "timestamp: 2026-01-01T00:00:00Z\ngenerated: { at: 2026-01-01T00:00:00Z }\nverified:\n  - { by: human:a, at: 2026-01-03T00:00:00Z }\n  - { at: bad }\nreview_requested: { by: x }\n",
      ),
    );
    await r.write("req/b.md", DOC(GENERATED));
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:z",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const text = await r.read("req/a.md");
    expect(text).not.toContain("timestamp:");
    expect(text).not.toContain("review_requested");
    expect(text).not.toContain("at: bad");
    // The entry the rules read stays; no usable generated was left, so
    // the review is recorded with generated.
    expect(text).toContain("- { by: human:a, at: 2026-01-03T00:00:00Z }");
    expect(text).toMatch(/\ngenerated: \{ by: human:z, at: [^ ]+ \}\n/);
    expect(text).toMatch(/\ncontent_sha256: \{/);
    expect(
      formIssues(await loadBundle(r.bundle), ["req/a.md"], { errors: false }),
    ).toEqual([]);
    // A usable generated stays, and the review goes to verified; with
    // --meaning-changed on a content generated already records, refused.
    await stamp(r.bundle, "req/b.md", "human:y");
    // Nothing tells a change (no request, no dependency changed): refused.
    // The legacy timestamp makes it one migrate --reviewed takes.
    const stamped = await r.read("req/b.md");
    await r.write(
      "req/b.md",
      stamped.replace("---\n\n", "timestamp: 2026-01-01T00:00:00Z\n---\n\n"),
    );
    r.commit();
    const same = await cli([
      "migrate",
      "req/b.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--meaning-changed",
      "--by",
      "human:z",
    ]);
    expect(same.code).toBe(1);
    expect(same.out).toContain("leave out --meaning-changed");
    const b = await r.read("req/b.md");
    await r.write(
      "req/b.md",
      b
        .replace("timestamp: 2026-01-01T00:00:00Z\n", "")
        .replace(
          "---\n\n",
          "review_requested:\n  - { by: adaptrace/1, at: 2099-01-01 }\n---\n\n",
        ),
    );
    r.commit();
    // A request tells the meaning may have changed (ADR-098): planned.
    const told = await cli([
      "migrate",
      "req/b.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--meaning-changed",
      "--by",
      "human:z",
    ]);
    expect(told.code).toBe(0);
    const kept = await cli([
      "migrate",
      "req/b.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:z",
      "--write",
    ]);
    expect(kept.code).toBe(0);
    const after = await r.read("req/b.md");
    expect(after).toContain("generated: { by: human:y");
    expect(after).toMatch(/\nverified:[\s\S]*by: human:z/);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed refuses a document with validate's errors", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        `${GENERATED}depends_on: /req/a.md\nreview_requested:\n  - { by: adaptrace/1, at: 2026-01-02T00:00:00Z }\n`,
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:z",
    ]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("validate reports errors");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, a document without a content date is recorded with migrate --reviewed after migrate --no-git", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await writeFile(join(dir, "r1.md"), DOC(""));
    expect((await cli(["migrate", dir, "--no-git", "--write"])).code).toBe(0);
    expect(readConfig(dir).state).toBe("ok");
    const reviewed = await cli([
      "migrate",
      "r1.md",
      "--bundle",
      dir,
      "--reviewed",
      "--by",
      "human:x",
      "--write",
    ]);
    expect(reviewed.code).toBe(0);
    const r1 = await readFile(join(dir, "r1.md"), "utf8");
    expect(r1).toMatch(/\ngenerated: \{ by: human:x, at: [^ ]+ \}\n/);
    expect(r1).toMatch(/\ncontent_sha256: \{/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed records sources changed by hand with generated", async () => {
  const r = await repo();
  try {
    // A migrated bundle: named documents are taken (ADR-085).
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await stamp(r.bundle, "req/a.md", "human:y");
    // As an earlier version left it: the hash in the generated entry.
    const a = await legacy(r.read("req/a.md"));
    await r.write(
      "req/a.md",
      a.replace(
        "---\n\n",
        "sources:\n  - title: the RFP\nreview_requested:\n  - { by: adaptrace/1, at: 2026-01-02T00:00:00Z }\n---\n\n",
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:z",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const after = await r.read("req/a.md");
    expect(after).toContain("generated: { by: human:z");
    expect(after).not.toContain("verified:");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed removes a legacy timestamp behind a later record, which set points to", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    await stamp(r.bundle, "req/a.md", "human:y");
    const a = await r.read("req/a.md");
    await r.write(
      "req/a.md",
      a.replace("---\n\n", "timestamp: 2020-01-01T00:00:00Z\n---\n\n"),
    );
    r.commit();
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    const set = await cli([
      "set",
      "req/a.md",
      "--unset",
      "timestamp",
      "--by",
      "human:z",
      "--bundle",
      r.bundle,
    ]);
    expect(set.code).toBe(2);
    expect(set.out).toContain("adaptrace migrate <document> --reviewed");
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:z",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const after = await r.read("req/a.md");
    expect(after).not.toContain("timestamp:");
    expect(after).toContain("generated: { by: human:y");
    expect(after).toMatch(/\nverified:[\s\S]*by: human:z/);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document the hash step leaves for a review is told about --meaning-changed (ADR-084)", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit("2026-11-02T09:00:00+09:00");
    await r.write("req/a.md", DOC(GENERATED, "changed without a record"));
    r.commit("2026-11-03T09:00:00+09:00");
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).toContain("req/a.md");
    expect(out.out).toContain("stale-generated");
    expect(out.out).toContain(
      "--reviewed --by <you> (--meaning-changed when the meaning changed)",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("outside git, a generated without at is listed for migrate --reviewed after migrate --no-git", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await writeFile(join(dir, "t.md"), DOC("generated: { by: human:a }\n"));
    const migrated = await cli(["migrate", dir, "--no-git", "--write"]);
    expect(migrated.code).toBe(0);
    expect(migrated.out).toContain("t.md");
    expect(migrated.out).toContain("adaptrace migrate <document> --reviewed");
    expect(
      (
        await cli([
          "migrate",
          "t.md",
          "--bundle",
          dir,
          "--reviewed",
          "--by",
          "human:a",
          "--write",
        ])
      ).code,
    ).toBe(0);
    expect(formIssues(await loadBundle(dir))).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("migrate <document> --by adds content_sha256 beside a record with a comment, keeping it", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "generated: # note\n  by: human:a\n  at: 2026-11-01T10:00:00+09:00\n",
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:a",
    ]);
    // content_sha256 is a line of its own: the record is not edited
    // (ADR-086).
    expect(out.out).toContain("req/a.md  hash");
    expect(out.out).toContain("     generated: # note\n");
    expect(out.out).toContain("+content_sha256: {");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a document with validate's errors is told once, to fix them first, whatever the hash step said", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(`${GENERATED}depends_on: 3\n`));
    r.commit();
    await r.write("req/a.md", DOC(`${GENERATED}depends_on: 3\n`, "changed"));
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).not.toContain("Left as they are");
    expect(out.out).toContain("req/a.md  validate reports errors in it");
    expect(out.out).not.toContain("--reviewed");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("--no-git is refused on a migrated bundle, and with named documents", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    const whole = await cli(["migrate", r.bundle, "--no-git"]);
    expect(whole.code).toBe(1);
    expect(whole.out).toContain("--no-git is for the first migration");
    const named = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:x",
      "--no-git",
    ]);
    expect(named.code).toBe(2);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("set --unset timestamp in a bundle not migrated yet is told to migrate the bundle first", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("timestamp: 2026-01-01T00:00:00Z\n"));
    r.commit();
    const out = await cli([
      "set",
      "req/a.md",
      "--unset",
      "timestamp",
      "--by",
      "human:x",
      "--bundle",
      r.bundle,
    ]);
    // A usage error, whatever the bundle's state (ADR-095): its advice
    // starts with the whole bundle's migration.
    expect(out.code).toBe(2);
    const first = out.out.split("\n")[0] ?? "";
    expect(first).toContain(
      "in a bundle not migrated yet, run adaptrace migrate on the whole bundle first",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --no-git tells each document without a content date, which git may have dated", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await writeFile(join(dir, "r1.md"), DOC(""));
    await writeFile(join(dir, "r2.md"), DOC(GENERATED));
    const out = await cli(["migrate", dir, "--no-git"]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("r1.md  no date of its content");
    expect(out.out).toContain("writes created too");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate refuses a newer adaptrace.yml, not telling a hash to add (ADR-141)", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), `format: ${FORMAT + 1}\n`);
    await r.write("req/a.md", DOC(GENERATED));
    const out = await cli(["validate", r.bundle]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("update Adaptrace");
    expect(out.out).not.toContain("missing-content-hash");
    expect(out.out).not.toContain("adaptrace migrate");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("a dry run of the first migration says its advice holds once the bundle is migrated", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC("timestamp: 2026-01-01T00:00:00Z\n"));
    r.commit();
    const out = await cli(["migrate", r.bundle]);
    expect(out.out).toContain("(once the bundle is migrated)");
    const written = await cli(["migrate", r.bundle, "--write"]);
    expect(written.out).not.toContain("(once the bundle is migrated)");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("validate on a bundle not migrated yet tells migrate once for a document without generated", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(""));
    const out = await cli(["validate", r.bundle]);
    const line =
      out.out.split("\n").find((l) => l.includes("missing-generated")) ?? "";
    expect(line.match(/adaptrace migrate/g)?.length).toBe(1);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --no-git tells a document that breaks the rules only its own remedy, not stamp", async () => {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-nogit-"));
  try {
    await writeFile(
      join(dir, "r1.md"),
      DOC("verified:\n  - { by: human:a, at: 2026-01-01T00:00:00Z }\n"),
    );
    const out = await cli(["migrate", dir, "--no-git"]);
    const line = out.out.split("\n").find((l) => l.includes("r1.md")) ?? "";
    expect(line).toContain("where it is in git");
    expect(line).toContain("--reviewed records a date; --by does not");
    expect(line).toContain("adaptrace migrate <document> --by");
    expect(out.out).not.toContain("adaptrace stamp");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate on a bundle not migrated yet keeps update Adaptrace for a later version's hash", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC(
        'verified:\n  - { by: human:a, at: 2026-01-01T00:00:00Z }\ncontent_sha256: { frontmatter: "v9:00", body: "v9:00" }\n',
      ),
    );
    const out = await cli(["validate", r.bundle]);
    const line =
      out.out.split("\n").find((l) => l.includes("missing-generated")) ?? "";
    expect(line).toContain("update Adaptrace");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("validate tells update Adaptrace for a later version's hash in every warning before the migration", async () => {
  const r = await repo();
  try {
    await r.write(
      "req/a.md",
      DOC(
        'verified:\n  - { by: human:a, at: 2026-01-01T00:00:00Z }\ncontent_sha256: { frontmatter: "v9:00", body: "v9:00" }\n',
      ),
    );
    const out = await cli(["validate", r.bundle]);
    const lines = out.out.split("\n").filter((l) => l.includes("req/a.md"));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).not.toContain("on the whole bundle");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed writes created for a document the migration of dates left", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC("timestamp: 2026-01-01T00:00:00Z\n"));
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const text = await Bun.file(join(r.bundle, "req/a.md")).text();
    expect(text).toMatch(/created: \{ by: human:x, at: /);
    expect(text.indexOf("created:")).toBeLessThan(text.indexOf("generated:"));
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed writes created no later than the generated it keeps", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\ntimestamp: 2026-11-02T00:00:00Z\n",
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const text = await Bun.file(join(r.bundle, "req/a.md")).text();
    expect(text).toContain(
      "created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed --meaning-changed keeps the old generated's date in created", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\ntimestamp: 2026-11-02T00:00:00Z\n",
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--meaning-changed",
      "--by",
      "human:x",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const text = await Bun.file(join(r.bundle, "req/a.md")).text();
    expect(text).toContain(
      "created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --reviewed takes created from a verified mapping the document had", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write(
      "req/a.md",
      DOC(
        "verified: { by: human:a, at: 2026-10-01T00:00:00+09:00 }\ntimestamp: 2026-11-02T00:00:00Z\n",
      ),
    );
    r.commit();
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--reviewed",
      "--by",
      "human:x",
      "--write",
    ]);
    expect(out.code).toBe(0);
    const text = await Bun.file(join(r.bundle, "req/a.md")).text();
    expect(text).toContain(
      "created: { by: human:a, at: 2026-10-01T00:00:00+09:00 }",
    );
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("stale-generated tells the entry check's remedy, without commands it refuses", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC(""));
    await stamp(r.bundle, "req/a.md", "human:x");
    const text = await Bun.file(join(r.bundle, "req/a.md")).text();
    await writeFile(
      join(r.bundle, "req/a.md"),
      `${text.replace("---\n", "---\nreview_requested: yes\n")}changed\n`,
    );
    const out = await cli(["validate", r.bundle]);
    const line =
      out.out.split("\n").find((l) => l.includes("stale-generated")) ?? "";
    expect(line).toContain("--reviewed");
    expect(line).not.toContain("propose_stamp");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate <document> --by tells a named document that has content_sha256 already", async () => {
  const r = await repo();
  try {
    await writeFile(join(r.bundle, "adaptrace.yml"), "format: 2\n");
    await r.write("req/a.md", DOC(""));
    await stamp(r.bundle, "req/a.md", "human:x");
    const out = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:x",
    ]);
    expect(out.code).toBe(0);
    expect(out.out).toContain("it has content_sha256 already");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration in git compares the dates git gives too (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    // x has no date; d, dated before x's commit, depends on it: older
    // than x by git, so stale shows it, as when the dates were taken
    // before the migration.
    await r.write("req/x.md", DOC(""));
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/x.md\ngenerated: { by: human:sato, at: 2026-11-05T10:00:00+09:00 }\n---\n\n# D\n",
    );
    // e has no date; it depends on y, dated before e's commit: not older.
    await r.write(
      "req/y.md",
      DOC("generated: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }\n"),
    );
    await r.write(
      "tasks/e.md",
      "---\ntype: Task\ntitle: E\ndepends_on: /req/y.md\n---\n\n# E\n",
    );
    r.commit("2026-11-20T10:00:00+09:00");
    const out = await cli(["migrate", r.bundle, "--write"]);
    expect(out.code).toBe(0);
    const after = await cli(["stale", r.bundle, "--format", "json"]);
    const listed = (
      JSON.parse(after.out.slice(after.out.indexOf("{"))) as {
        stale: { path: string; reasons: { kind: string }[] }[];
      }
    ).stale
      .filter((s) => s.reasons.some((x) => x.kind === "older-than-dependency"))
      .map((s) => s.path);
    expect(listed).toEqual(["tasks/d.md"]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration takes a document and a dependency git dates in one commit as written against it (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    // Neither has a date: git gives both the same one.
    await r.write("req/x.md", DOC(""));
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/x.md\n---\n\n# D\n",
    );
    r.commit("2026-11-20T10:00:00+09:00");
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    expect(await r.read("tasks/d.md")).toContain("dependency_versions:");
    const after = await cli(["stale", r.bundle, "--format", "json"]);
    const listed = (
      JSON.parse(after.out.slice(after.out.indexOf("{"))) as {
        stale: { path: string; reasons: { kind: string }[] }[];
      }
    ).stale
      .filter((s) => s.reasons.some((x) => x.kind === "older-than-dependency"))
      .map((s) => s.path);
    expect(listed).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration shows a document with no date that git dates before a dependency, as migrate-dates did before it (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    await r.write("req/x.md", DOC(""));
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/x.md\n---\n\n# D\n",
    );
    r.commit("2026-11-20T10:00:00+09:00");
    // x changes in a later commit: d, with no date of its own, is older.
    await r.write("req/x.md", `${DOC("")}\nChanged.\n`);
    r.commit("2026-11-25T10:00:00+09:00");
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    const after = await cli(["stale", r.bundle, "--format", "json"]);
    const d = (
      JSON.parse(after.out.slice(after.out.indexOf("{"))) as {
        stale: { path: string; reasons: { kind: string; since?: string }[] }[];
      }
    ).stale.find((s) => s.path === "tasks/d.md");
    expect(
      d?.reasons.find((x) => x.kind === "older-than-dependency")?.since,
    ).toBe("never");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration compares a document dated by a verified alone by the date git gives it, as migrate-dates did (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    await r.write(
      "req/y.md",
      DOC("generated: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }\n"),
    );
    // d was reviewed before y changed, and has no content date: git
    // dates its content on its commit, after y, as migrate-dates did, so
    // it is taken as written against y.
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/y.md\nverified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# D\n",
    );
    r.commit("2026-11-20T10:00:00+09:00");
    const olderOf = (out: string) =>
      (
        JSON.parse(out.slice(out.indexOf("{"))) as {
          stale: { path: string; reasons: { kind: string }[] }[];
        }
      ).stale
        .filter((s) =>
          s.reasons.some((x) => x.kind === "older-than-dependency"),
        )
        .map((s) => s.path);
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    const after = await cli(["stale", r.bundle, "--format", "json"]);
    expect(olderOf(after.out)).toEqual([]);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration compares with the date git gives a dependency dated by a verified alone, as migrate-dates did (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    // d has no date; git dates it 11-20. y was dated by its review on
    // 11-01, though git dates its last commit later, on 11-25.
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/y.md\n---\n\n# D\n",
    );
    await r.write(
      "req/y.md",
      DOC("verified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n"),
    );
    r.commit("2026-11-20T10:00:00+09:00");
    await r.write(
      "req/y.md",
      `${DOC("verified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n")}\nTypo fixed.\n`,
    );
    r.commit("2026-11-25T10:00:00+09:00");
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    // git dates y on 11-25, after d: d is not written against it.
    expect(await r.read("tasks/d.md")).not.toContain("/req/y.md:");
    const after = await cli(["stale", r.bundle, "--format", "json"]);
    const d = (
      JSON.parse(after.out.slice(after.out.indexOf("{"))) as {
        stale: { path: string; reasons: { kind: string }[] }[];
      }
    ).stale.find((s) => s.path === "tasks/d.md");
    expect(
      d?.reasons.some((x) => x.kind === "older-than-dependency") ?? false,
    ).toBe(true);
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("the first migration takes a document dated by a verified alone and an undated dependency of one commit as written against it (ADR-099)", async () => {
  const r = await repo();
  try {
    await mkdir(join(r.bundle, "tasks"), { recursive: true });
    await r.write("req/x.md", DOC(""));
    await r.write(
      "tasks/d.md",
      "---\ntype: Task\ntitle: D\ndepends_on: /req/x.md\nverified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# D\n",
    );
    r.commit("2026-11-20T10:00:00+09:00");
    expect((await cli(["migrate", r.bundle, "--write"])).code).toBe(0);
    expect(await r.read("tasks/d.md")).toContain("/req/x.md:");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate writes no hash for content keys outside the simple forms, from git or from a legacy sha256 (ADR-091)", async () => {
  const r = await repo();
  try {
    const tagged = (fm: string) =>
      DOC(fm).replace("title: A\n", "title: !!str 12\n");
    // From git: recorded and committed, unchanged since.
    await r.write("req/a.md", tagged(GENERATED));
    // From a legacy sha256 in the generated entry, matching the content.
    const b = tagged(GENERATED);
    const hash = documentHash(b, "req/b.md");
    await r.write(
      "req/b.md",
      b.replace(
        /^(generated: \{[^\n]*?) \}$/m,
        `$1, sha256: { frontmatter: "${hash?.frontmatter}", body: "${hash?.body}" } }`,
      ),
    );
    r.commit();
    const out = await cli(["migrate", "--bundle", r.bundle, "--write"]);
    expect(out.out).toContain("req/a.md");
    expect(await r.read("req/a.md")).not.toContain("content_sha256");
    expect(await r.read("req/b.md")).not.toContain("content_sha256");
    // Named, with the person's word: refused, to be fixed by hand.
    const named = await cli([
      "migrate",
      "req/a.md",
      "--bundle",
      r.bundle,
      "--by",
      "human:z",
      "--write",
    ]);
    expect(named.out).toContain("validate reports errors");
    // What the commands advise: the shape by hand, not migrate again.
    const issues = formIssues(await loadBundle(r.bundle), undefined, {
      errors: false,
    });
    // A legacy timestamp, which a review would otherwise bring to the rules.
    await r.write("req/c.md", tagged("generated: 2026-11-01T10:00:00+09:00\n"));
    // A legacy sha256 in a form the edit cannot write (a comment).
    const d = tagged(GENERATED).replace(
      "type: Requirement\n",
      "type: Requirement # x\n",
    );
    const dh = documentHash(d, "req/d.md");
    await r.write(
      "req/d.md",
      d.replace(
        /^(generated: \{[^\n]*?) \}$/m,
        `$1, sha256: { frontmatter: "${dh?.frontmatter}", body: "${dh?.body}" } }`,
      ),
    );
    const issues2 = formIssues(await loadBundle(r.bundle), undefined, {
      errors: false,
    });
    expect(issues2.find((x) => x.path === "req/c.md")?.remedy.kind).toBe(
      "hand",
    );
    expect(issues2.find((x) => x.path === "req/d.md")?.reason).toContain(
      "not in the simple forms",
    );
    for (const p of ["req/a.md", "req/b.md"]) {
      const i = issues.find((x) => x.path === p);
      expect(i?.reason).toContain("not in the simple forms");
      expect(i?.remedy.kind).toBe("hand");
    }
    expect(await r.read("req/a.md")).not.toContain("content_sha256");
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate goes one format at a time, and tells what comes next (ER-015)", async () => {
  const r = await repo();
  try {
    await r.write("req/a.md", DOC(GENERATED));
    r.commit();
    for (const config of [null, "format: 1\ntimezone: Asia/Tokyo\n"]) {
      if (config !== null) await r.write(CONFIG_FILE, config);
      const ask = async (latest: number) => {
        const plan = planMigrate(
          await loadBundle(r.bundle),
          (p) => readFileSync(join(r.bundle, p), "utf8"),
          { by: "adaptrace/test", at: "2026-12-24T10:00:00+09:00" },
          { latest },
        );
        if ("error" in plan) throw new Error(plan.error);
        return plan;
      };
      const plan = await ask(3);
      expect([plan.from, plan.to]).toEqual([config === null ? null : 1, 2]);
      expect(plan.config?.text).toMatch(/^format: 2$/m);
      expect(plan.next).toBe(`adaptrace migrate ${r.bundle}`);
      expect(
        formatMigrate(
          { plan, diffs: [], newIssues: [], written: [], writeError: null },
          false,
        ),
      ).toContain(`go on with: adaptrace migrate ${r.bundle}`);
      // Of the last format, nothing comes next.
      expect((await ask(2)).next).toBeNull();
    }
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});

test("migrate --stamp records a change nobody reviewed, and --reviewed --keep-requests leaves the requests (FR-006)", async () => {
  const r = await repo();
  const on = (...args: string[]) =>
    cli(["migrate", ...args, "--bundle", r.bundle]);
  const BY = ["--by", "human:sato"];
  try {
    await r.write(CONFIG_FILE, "format: 2\n");
    const text = baselined(DOC(GENERATED), "req/a.md");
    await r.write("req/a.md", text);
    const same = await on("req/a.md", "--stamp", ...BY);
    expect(same.code).toBe(1);
    expect(same.out).toContain("has not changed since its latest record");

    await r.write("req/a.md", text.replace("\nbody\n", "\nchanged\n"));
    const stamped = await on("req/a.md", "--stamp", ...BY, "--write");
    expect(stamped.code).toBe(0);
    expect(stamped.out).toContain("req/a.md  recorded  (written)");
    const now = await r.read("req/a.md");
    expect(now).not.toContain("verified:");
    expect(now).not.toMatch(/generated: .*2026-11-01T10:00:00/);
    expect(formIssues(await loadBundle(r.bundle))).toEqual([]);

    // The review of a change without a record, in a document that follows
    // the rules.
    await r.write(
      "req/a.md",
      now
        .replace("\nchanged\n", "\nworded anew\n")
        .replace(
          "\ngenerated:",
          "\nreview_requested:\n  - { by: adaptrace/supersede, at: 2026-11-01T11:00:00+09:00, because: /req/b.md }\ngenerated:",
        ),
    );
    await r.write("req/b.md", baselined(DOC(GENERATED), "req/b.md"));
    const kept = await on(
      "req/a.md",
      "--reviewed",
      "--keep-requests",
      ...BY,
      "--write",
    );
    expect(kept.code).toBe(0);
    const left = await r.read("req/a.md");
    expect(left).toContain("review_requested:");
    expect(left).toMatch(/verified: .*human:sato/);

    // A change of meaning is recorded after it, and the request still waits.
    const changed = await on("req/a.md", "--stamp", ...BY, "--write");
    expect(changed.code).toBe(0);
    expect(await r.read("req/a.md")).toContain("review_requested:");

    const none = await on("req/b.md", "--reviewed", "--keep-requests", ...BY);
    expect(none.code).toBe(1);

    for (const [args, message] of [
      [["req/a.md", "--stamp"], "needs --by"],
      [["--stamp", ...BY], "takes the documents whose content changed"],
      [["req/a.md", "--stamp", "--reviewed", ...BY], "either --stamp"],
      [["req/a.md", "--keep-requests", ...BY], "is for migrate --reviewed"],
      [
        [
          "req/a.md",
          "--reviewed",
          "--keep-requests",
          "--meaning-changed",
          ...BY,
        ],
        "leave out --meaning-changed",
      ],
    ] as const) {
      const wrong = await on(...args);
      expect(wrong.code).toBe(2);
      expect(wrong.out).toContain(message);
    }
  } finally {
    await rm(r.dir, { recursive: true, force: true });
  }
});
