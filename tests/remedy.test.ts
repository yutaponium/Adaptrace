// Every reason the entry check gives leads somewhere (ADR-084): following
// the remedy it names, step by step, brings the document to the rules, so
// no advice sends a person to a command that refuses them in turn.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adviceOf, entryCheck, formIssues } from "../src/checks/conformance";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { conceptHash } from "../src/core/hash";
import { planMigrate } from "../src/records/migrate";

afterEach(() => {
  mock.restore();
});

const AT = "2026-11-01T10:00:00+09:00";
const GENERATED = `generated: { by: human:sato, at: ${AT} }\n`;
const doc = (extra: string) =>
  `---\ntype: Requirement\ntitle: A\n${extra}---\n\n# A\n`;

// A migrated bundle in a git repository, with `text` at req/a.md.
async function bundleWith(text: string) {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-remedy-"));
  const git = (...args: string[]) =>
    Bun.spawnSync([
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
    ]);
  git("init", "-q", "--template=");
  await Bun.write(
    join(dir, "index.md"),
    '---\nokf_version: "0.2"\n---\n\n# Bundle\n',
  );
  await Bun.write(join(dir, "adaptrace.yml"), "format: 3\n");
  await Bun.write(join(dir, "req/b.md"), doc(""));
  await Bun.write(join(dir, "req/a.md"), text);
  const commit = () => {
    git("add", "-A");
    git("commit", "-q", "-m", "c");
  };
  commit();
  return { dir, commit };
}

const quiet = () => {
  spyOn(console, "log").mockImplementation(() => {});
  spyOn(console, "error").mockImplementation(() => {});
};

// Follows the remedies until the entry check passes; returns the kinds.
async function follow(dir: string, commit: () => void): Promise<string[]> {
  const kinds: string[] = [];
  for (let step = 0; step < 4; step++) {
    const bundle = await loadBundle(dir);
    const [issue] = formIssues(bundle, ["req/a.md"], { errors: false });
    if (issue === undefined) {
      expect(entryCheck(bundle, ["req/a.md"])).toBeNull();
      return kinds;
    }
    kinds.push(issue.remedy.kind);
    const advice = adviceOf(issue);
    quiet();
    switch (issue.remedy.kind) {
      case "migrate":
        expect(advice).toContain("adaptrace migrate <document> --by <you>");
        expect(
          await run([
            "migrate",
            "req/a.md",
            "--bundle",
            dir,
            "--by",
            "human:sato",
            "--write",
          ]),
        ).toBe(0);
        break;
      case "reviewed":
        expect(advice).toContain("adaptrace migrate <document> --reviewed");
        expect(
          await run([
            "migrate",
            "req/a.md",
            "--bundle",
            dir,
            "--reviewed",
            "--by",
            "human:sato",
            "--write",
          ]),
        ).toBe(0);
        break;
      case "hand":
        // Only validate's errors and a frontmatter that cannot be read or
        // edited are left to a person (ADR-084).
        throw new Error(`a record or request left to a hand fix: ${advice}`);
      case "older":
        throw new Error("a record of format 2 is migrated with the bundle");
      case "update":
        throw new Error("a later version's record is read by that version");
    }
    mock.restore();
    commit();
  }
  throw new Error(`still refused after the remedies: ${kinds.join(", ")}`);
}

const CASES: [string, string, string[]][] = [
  ["a latest record without a hash", GENERATED, ["migrate"]],
  [
    "a review request without a hash on a document never recorded",
    "review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /req/b.md }\n",
    ["reviewed"],
  ],
  [
    "a review request without a hash",
    `${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /req/b.md }\n`,
    ["reviewed"],
  ],
  ["a generated without at", "generated: { by: human:sato }\n", ["reviewed"]],
  ["the legacy timestamp", `timestamp: ${AT}\n`, ["reviewed"]],
  [
    "a review_requested that is not a list",
    `${GENERATED}review_requested: { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /req/b.md }\n`,
    ["reviewed"],
  ],
  [
    "a review request that cannot be read",
    `${GENERATED}review_requested:\n  - { at: 2026-11-02, because: /req/b.md }\n`,
    ["reviewed"],
  ],
  [
    "a content_sha256 that is not valid",
    `${GENERATED}content_sha256: "v1:abc"\n`,
    ["reviewed"],
  ],
];

for (const [name, frontmatter, kinds] of CASES) {
  test(`the remedies for ${name} bring it to the rules`, async () => {
    const { dir, commit } = await bundleWith(doc(frontmatter));
    try {
      expect(await follow(dir, commit)).toEqual(kinds);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

test("a hash a later version wrote is told to update Adaptrace", async () => {
  const { dir } = await bundleWith(
    doc(`${GENERATED}content_sha256: { frontmatter: v9:x, body: v9:y }\n`),
  );
  try {
    const [issue] = formIssues(await loadBundle(dir), ["req/a.md"]);
    expect(issue?.remedy).toEqual({ kind: "update" });
    expect(adviceOf(issue as NonNullable<typeof issue>)).toContain(
      "update Adaptrace",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the remedies for a request without a hash beside one that matches the content, on a document never recorded, bring it to the rules", async () => {
  const unhashed =
    "  - { by: human:sato, at: 2026-11-02T10:00:00+09:00, because: /req/b.md }\n";
  const { dir, commit } = await bundleWith(
    doc(`review_requested:\n${unhashed}`),
  );
  try {
    const file = join(dir, "req/a.md");
    const concept = (await loadBundle(dir)).concepts.get("req/a.md");
    if (concept === undefined) throw new Error("no req/a.md");
    const h = conceptHash(concept);
    // An earlier supersede's request, with the hash of the content now.
    await writeFile(
      file,
      (await readFile(file, "utf8")).replace(
        unhashed,
        `  - { by: adaptrace/supersede, at: 2026-11-01T10:00:00+09:00, because: /req/b.md, sha256: { frontmatter: "${h.frontmatter}", body: "${h.body}" } }\n${unhashed}`,
      ),
    );
    commit();
    expect(await follow(dir, commit)).toEqual(["reviewed"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// The migration to format 3 (ADR-149): each way it tells of a refusal, what a
// person changes by hand and then the command as it is told, brings the bundle
// to where it is migrated. One entry per way, in the order told; for a bundle
// with a reason in more than one document, what follows from the first.
const LINK = (title: string, path: string) =>
  `\n[${title}](/${path}) の後継。\n`;
type ByHand = (read: (p: string) => string, write: Write) => void;
type Write = (path: string, text: string) => void;
const replace =
  (path: string, from: string | RegExp, to: string): ByHand =>
  (read, write) => {
    const text = read(path);
    const next = text.replace(from, to);
    expect(next).not.toBe(text);
    write(path, next);
  };
const drop =
  (path: string, old: string, title: string): ByHand =>
  (read, write) =>
    write(
      path,
      `${read(path).replace(/^supersedes: .*\n/m, "")}${LINK(title, old)}`,
    );
const nothing: ByHand = () => {};
const [SMS, MAIL] = ["decisions/sms.md", "decisions/mail.md"];
const dropSms = drop(MAIL, SMS, "SMSで通知する");
const MIGRATION: Record<string, ByHand[]> = {
  "old-in-effect": [
    replace(SMS, "state: accepted\n", "status: deprecated\nstate: accepted\n"),
    dropSms,
  ],
  "new-undecided": [
    replace(MAIL, "state: proposed", "state: accepted"),
    dropSms,
  ],
  "new-rejected": [dropSms, replace(SMS, "status: deprecated\n", "")],
  "old-undecided": [
    replace(SMS, "state: proposed", "state: accepted"),
    dropSms,
  ],
  "kept-up-to-date": [
    drop("requirements/new.md", "requirements/old.md", "旧要件"),
  ],
  "two-replacements": [dropSms],
  "unrecorded-change": [nothing, nothing],
  "record-without-hash": [nothing, nothing],
  "two-states": [
    // The bundle before the migration that stopped, or without the key.
    replace("tasks/login.md", "work_state: done\n", ""),
    replace("tasks/login.md", "work_state: done\n", ""),
  ],
  "later-key": [
    replace(MAIL, /^finalized: .*\n/m, ""),
    replace(MAIL, /^finalized: .*\n/m, ""),
  ],
  unreadable: [replace("requirements/login.md", "title: [ログ", "title: ログ")],
  "unsafe-edit": [replace("tasks/login.md", '"state":', "state:")],
};
const REFUSED = "tests/fixtures/migrate-3/refused";

for (const [name, ways] of Object.entries(MIGRATION)) {
  test(`every way told for ${name} leads to the migration to format 3 (SC-006)`, async () => {
    for (const [n, byHand] of ways.entries()) {
      const dir = await mkdtemp(join(tmpdir(), "adaptrace-remedy-"));
      try {
        await cp(join(REFUSED, name), dir, { recursive: true });
        const read = (p: string) => readFileSync(join(dir, p), "utf8");
        const plan = async () => {
          const p = planMigrate(
            await loadBundle(dir),
            read,
            { by: "human:sato", at: "2026-12-24T10:00:00+09:00" },
            { latest: 3, noGit: true },
          );
          if ("error" in p) throw new Error(p.error);
          return p;
        };
        const [first] = (await plan()).refused;
        expect(first?.choices).toHaveLength(ways.length);
        const choice = first?.choices[n];
        byHand(read, (p, text) => writeFileSync(join(dir, p), text));
        if (choice?.command) {
          quiet();
          const [adaptrace, ...args] = choice.command
            .replace("<you>", "human:sato")
            .split(" ");
          expect(adaptrace).toBe("adaptrace");
          expect(await run([...args, "--write"])).toBe(0);
          mock.restore();
        }
        const after = await plan();
        expect(after.refused).toEqual([]);
        expect(after.config).not.toBeNull();
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });
}
