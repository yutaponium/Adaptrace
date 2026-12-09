// Every reason the entry check gives leads somewhere (ADR-084): following
// the remedy it names, step by step, brings the document to the rules, so
// no advice sends a person to a command that refuses them in turn.
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { adviceOf, entryCheck, formIssues } from "../src/conformance";
import { conceptHash } from "../src/hash";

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
  await Bun.write(join(dir, "adaptrace.yml"), "format: 1\n");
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

// What a person does for each fix by hand the advice names.
const HAND: [RegExp, (text: string) => string][] = [
  [
    /write the by of its generated, and its at/,
    (t) => t.replace(/^generated: .*$/m, GENERATED.trimEnd()),
  ],
  [
    /write generated: \{ by, at \} by hand in place of the timestamp/,
    (t) => t.replace(/^timestamp: .*$/m, GENERATED.trimEnd()),
  ],
  [
    /make review_requested a list by hand/,
    (t) =>
      t.replace(/^review_requested: (\{.*\})$/m, "review_requested:\n  - $1"),
  ],
  [
    /write the by of that request, and its at/,
    (t) =>
      t.replace(
        /^ {2}- \{ at: [^,]+, because/m,
        `  - { by: human:sato, at: ${AT}, because`,
      ),
  ],
  [
    /remove the sha256 of that request by hand/,
    (t) => t.replace(/, sha256: "[^"]*"/, ""),
  ],
  [/remove that sha256 by hand/, (t) => t.replace(/, sha256: "[^"]*"/, "")],
];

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
    const file = join(dir, "req/a.md");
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
      case "hand": {
        const fix = HAND.find(([pattern]) => pattern.test(advice));
        if (fix === undefined) throw new Error(`no hand fix for: ${advice}`);
        await writeFile(file, fix[1](await readFile(file, "utf8")));
        break;
      }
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
  [
    "a generated without at",
    "generated: { by: human:sato }\n",
    ["hand", "migrate"],
  ],
  ["the legacy timestamp", `timestamp: ${AT}\n`, ["hand", "migrate"]],
  [
    "a review_requested that is not a list",
    `${GENERATED}review_requested: { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /req/b.md }\n`,
    ["hand", "reviewed"],
  ],
  [
    "a review request that cannot be read",
    `${GENERATED}review_requested:\n  - { at: 2026-11-02, because: /req/b.md }\n`,
    ["hand", "reviewed"],
  ],
  [
    "a latest record with a sha256 that is not valid",
    `generated: { by: human:sato, at: ${AT}, sha256: "v1:abc" }\n`,
    ["hand", "migrate"],
  ],
  [
    "a review request with a sha256 that is not valid",
    `${GENERATED}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /req/b.md, sha256: "v1:abc" }\n`,
    ["hand", "reviewed"],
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
    doc(
      `generated: { by: human:sato, at: ${AT}, sha256: { frontmatter: v9:x, body: v9:y } }\n`,
    ),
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

test("the remedies for a hashed record beside one without a hash at the same time bring it to the rules", async () => {
  const { dir, commit } = await bundleWith(doc(""));
  try {
    quiet();
    expect(
      await run([
        "stamp",
        "req/a.md",
        "--bundle",
        dir,
        "--by",
        "human:sato",
        "--write",
      ]),
    ).toBe(0);
    mock.restore();
    const file = join(dir, "req/a.md");
    const text = await readFile(file, "utf8");
    const at = /^generated: \{ by: [^,]+, at: ([^,]+),/m.exec(text)?.[1];
    expect(at).toBeDefined();
    await writeFile(
      file,
      text.replace(
        /^generated: .*$/m,
        (g) => `${g}\nverified: { by: human:sato, at: ${at} }`,
      ),
    );
    commit();
    expect(await follow(dir, commit)).toEqual(["reviewed"]);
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
