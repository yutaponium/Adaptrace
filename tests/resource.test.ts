import { expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { validate } from "../src/checks/validate";
import { formatStale } from "../src/cli/commands/stale";
import { loadBundle, withFiles } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { buildGraph } from "../src/core/graph";
import { lastUpdated } from "../src/core/history";
import { stale } from "../src/core/impact";
import {
  fileSha256,
  hashOnce,
  localResources,
  recordResources,
  resourceStates,
} from "../src/core/resource";
import { createServer } from "../src/mcp";
import { staleToJson } from "../src/output";
import { asked } from "./ask";
import { kit, runs } from "./settled";
import { fin, item, off, record, stamp, version } from "./states";

const { bundleOf } = kit("fixed-file");
const DOC_T = "d/t.md";

const FIXTURE = "tests/fixtures/resource";
const DOC = ".adaptrace/schedule/baseline.md";
const sha = (text: string) =>
  new Bun.CryptoHasher("sha256").update(text).digest("hex");

// A copy of the fixture: the bundle in .adaptrace/, the real files in pm/.
async function copy() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-resource-"));
  await cp(FIXTURE, dir, { recursive: true });
  const original = await readFile(join(dir, DOC), "utf8");
  const doc = (extra: string) =>
    writeFile(join(dir, DOC), original.replace(/\n---\n$/, `\n${extra}---\n`));
  return { dir, doc, root: join(dir, ".adaptrace") };
}

async function check(root: string) {
  const bundle = await loadBundle(root);
  return stale(
    bundle,
    buildGraph(bundle),
    lastUpdated(bundle),
    new Date("2026-12-01T00:00:00Z"),
    resourceStates(bundle),
  );
}

test("local files in resource and sources; names, hosts, URLs and descriptions are not", async () => {
  const { dir, root } = await copy();
  try {
    const bundle = await loadBundle(root);
    const concept = bundle.concepts.get("schedule/baseline.md");
    if (concept === undefined) throw new Error("no concept");
    expect(
      localResources(bundle, concept).map((r) => [r.key, r.raw, r.file]),
    ).toEqual([
      ["resource", "../../pm/schedule.mpp", join(dir, "pm/schedule.mpp")],
      // The schedule again, written another way, counts once. Names, IDs,
      // "/..." and bare "pm/..." values and relative file: URLs are not
      // files: only "./", "../" and file:/// are.
      ["sources", "../../pm/wbs.xlsx", join(dir, "pm/wbs.xlsx")],
    ]);
    // A file:/// URL, a "./" path with spaces and "\\" separators.
    const other = {
      ...concept,
      frontmatter: {
        type: "Plan",
        resource: `file://${join(dir, "pm/wbs.xlsx")}`,
        sources: [
          { resource: "./Project Plan.xlsx" },
          { resource: "..\\..\\pm\\schedule.mpp" },
        ],
      },
    };
    expect(localResources(bundle, other).map((r) => r.file)).toEqual([
      join(dir, "pm/wbs.xlsx"),
      join(dir, ".adaptrace/schedule/Project Plan.xlsx"),
      join(dir, "pm/schedule.mpp"),
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("stale: no sha256 recorded, then recorded, then the file changes", async () => {
  const { dir, doc, root } = await copy();
  try {
    const schedule = sha("v1");
    // Nothing recorded yet: say so, with the sha256 to record.
    const first = await check(root);
    expect(first.stale[0]?.reasons).toEqual([
      {
        kind: "resource-unrecorded",
        resource: "../../pm/schedule.mpp",
        current: schedule,
      },
      {
        kind: "resource-unrecorded",
        resource: "../../pm/wbs.xlsx",
        current: sha("v1"),
      },
    ]);
    expect(formatStale(first)).toContain(
      `  no sha256 recorded for its file ../../pm/schedule.mpp (now ${schedule})`,
    );
    // Recorded as they are: not stale, in any clone, whatever the dates.
    const bundle = await loadBundle(root);
    const concept = bundle.concepts.get("schedule/baseline.md");
    if (concept === undefined) throw new Error("no concept");
    const record = recordResources(bundle, concept);
    expect(record.resource_sha256).toBe(schedule);
    expect((record.sources as { sha256?: string }[])[0]?.sha256).toBe(
      sha("v1"),
    );
    // The other entries are kept as they were.
    expect((record.sources as unknown[]).length).toBe(8);
    await doc(`resource_sha256: ${schedule}\n`);
    expect((await check(root)).stale[0]?.reasons.map((r) => r.kind)).toEqual([
      "resource-unrecorded",
    ]);
    // The schedule changes.
    await writeFile(join(dir, "pm/schedule.mpp"), "v2");
    const changed = await check(root);
    expect(changed.stale[0]?.reasons[0]).toEqual({
      kind: "resource-changed",
      resource: "../../pm/schedule.mpp",
      recorded: schedule,
      current: sha("v2"),
    });
    expect(staleToJson(changed).stale[0]?.reasons[0]).toEqual({
      kind: "resource-changed",
      resource: "../../pm/schedule.mpp",
      recorded: schedule,
      current: sha("v2"),
    });
    expect(fileSha256(join(dir, "pm/none.mpp"))).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate warns about a missing file and a malformed sha256, not for deprecated ones", async () => {
  const { dir, doc, root } = await copy();
  try {
    await rm(join(dir, "pm/schedule.mpp"));
    await doc("resource_sha256: not-a-hash\n");
    const issues = validate(await loadBundle(root));
    expect(issues.map((i) => [i.code, i.file, i.line])).toEqual([
      ["missing-resource", "schedule/baseline.md", 3],
      ["invalid-sha256", "schedule/baseline.md", 14],
    ]);
    expect(issues[0]?.message).toContain("'../../pm/schedule.mpp'");
    await doc("status: deprecated\n");
    expect(validate(await loadBundle(root))).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a directory, a missing file, uppercase and CRLF", async () => {
  const { dir, doc, root } = await copy();
  try {
    // Uppercase (PowerShell's Get-FileHash) matches.
    await doc(`resource_sha256: ${sha("v1").toUpperCase()}\n`);
    expect(
      (await check(root)).stale[0]?.reasons.map((r) => [r.kind, r.resource]),
    ).toEqual([["resource-unrecorded", "../../pm/wbs.xlsx"]]);
    // A text file checked out with CRLF hashes as with LF; another file is
    // hashed as it is.
    await writeFile(join(dir, "pm/est.csv"), "a\r\nb\r\n");
    expect(fileSha256(join(dir, "pm/est.csv"))).toBe(sha("a\nb\n"));
    // Text by content, as git decides it, whatever the extension; a file
    // with NUL bytes is hashed as it is.
    await writeFile(join(dir, "pm/flow.drawio"), "a\r\nb");
    expect(fileSha256(join(dir, "pm/flow.drawio"))).toBe(sha("a\nb"));
    await writeFile(join(dir, "pm/plan.bin"), "a\r\n\0b");
    expect(fileSha256(join(dir, "pm/plan.bin"))).toBe(sha("a\r\n\0b"));
    // Renamed away: stale says so instead of going quiet.
    await rm(join(dir, "pm/schedule.mpp"));
    expect((await check(root)).stale[0]?.reasons[0]).toEqual({
      kind: "resource-missing",
      resource: "../../pm/schedule.mpp",
    });
    // A directory: no crash, missing for stale and validate alike.
    await mkdir(join(dir, "pm/schedule.mpp"));
    expect((await check(root)).stale[0]?.reasons[0]?.kind).toBe(
      "resource-missing",
    );
    expect(validate(await loadBundle(root)).map((i) => i.code)).toContain(
      "missing-resource",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a Windows absolute path is not taken as a file; a non-string sha256 warns", async () => {
  const { dir, root } = await copy();
  try {
    const bundle = await loadBundle(root);
    const concept = bundle.concepts.get("schedule/baseline.md");
    if (concept === undefined) throw new Error("no concept");
    const other = {
      ...concept,
      frontmatter: { type: "Plan", resource: "C:\\Projects\\pm\\wbs.xlsx" },
    };
    expect(localResources(bundle, other)).toEqual([]);
    const { doc } = { doc: (t: string) => writeFile(join(dir, DOC), t) };
    await doc(
      "---\ntype: Plan\nresource: ../../pm/schedule.mpp\nresource_sha256: 123\n---\n",
    );
    expect(validate(await loadBundle(root)).map((i) => i.code)).toEqual([
      "invalid-sha256",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a file named twice uses whichever SHA-256 is recorded; every record is checked", async () => {
  const { dir, root } = await copy();
  try {
    await writeFile(
      join(dir, DOC),
      `---\ntype: Plan\nresource: ../../pm/wbs.xlsx\nsources:\n  - resource: ./../../pm/wbs.xlsx\n    sha256: ${sha("v1")}\n  - resource: GA4 users\n    sha256: nope\n---\n`,
    );
    expect((await check(root)).stale).toEqual([]);
    expect(validate(await loadBundle(root)).map((i) => i.code)).toEqual([
      "invalid-sha256",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("hashing in chunks reads CRLF across chunk ends as LF", async () => {
  const { dir } = await copy();
  try {
    // A CR at the very end of the first 1 MiB chunk, its LF in the next.
    const body = `${"x".repeat((1 << 20) - 1)}\r\nend\r\n`;
    await writeFile(join(dir, "pm/big.csv"), body);
    expect(fileSha256(join(dir, "pm/big.csv"))).toBe(
      sha(body.replace(/\r\n/g, "\n")),
    );
    // A lone CR stays.
    await writeFile(join(dir, "pm/cr.txt"), "a\rb");
    expect(fileSha256(join(dir, "pm/cr.txt"))).toBe(sha("a\rb"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("recordResources updates every entry naming the same file; recorded is shown as written", async () => {
  const { dir, root } = await copy();
  try {
    await writeFile(
      join(dir, DOC),
      "---\ntype: Plan\nresource: ./../../pm/wbs.xlsx\nsources:\n  - resource: ../../pm/wbs.xlsx\n    sha256: OLD-Value\n---\n",
    );
    const bundle = await loadBundle(root);
    const concept = bundle.concepts.get("schedule/baseline.md");
    if (concept === undefined) throw new Error("no concept");
    const record = recordResources(bundle, concept);
    expect(record.resource_sha256).toBe(sha("v1"));
    expect((record.sources as { sha256: string }[])[0]?.sha256).toBe(sha("v1"));
    const reason = (await check(root)).stale[0]?.reasons[0];
    expect(reason).toMatchObject({
      kind: "resource-changed",
      recorded: "OLD-Value",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a resource naming the document itself is not tracked", async () => {
  const { dir, root } = await copy();
  try {
    await writeFile(
      join(dir, DOC),
      "---\ntype: Plan\nresource: ./baseline.md\n---\n",
    );
    expect((await check(root)).stale).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a sha256 next to a value that is not a local file warns; self is never hashed", async () => {
  const { dir, root } = await copy();
  try {
    await writeFile(
      join(dir, DOC),
      `---\ntype: Plan\nresource: /pm/schedule.mpp\nresource_sha256: ${sha("v1")}\nsources:\n  - resource: ./baseline.md\n---\n`,
    );
    const bundle = await loadBundle(root);
    expect(validate(bundle).map((i) => [i.code, i.line])).toEqual([
      ["unlinked-sha256", 4],
    ]);
    const concept = bundle.concepts.get("schedule/baseline.md");
    if (concept === undefined) throw new Error("no concept");
    expect(recordResources(bundle, concept)).toEqual({});
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("MCP: an edit that leaves resource alone keeps its record, however it is written", async () => {
  const { dir, root } = await copy();
  const client = new Client({ name: "test", version: "0" });
  try {
    await writeFile(
      join(dir, DOC),
      `---\ntype: Plan\nresource: /pm/schedule.mpp\nresource_sha256: ${sha("v1")}\n---\n`,
    );
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer({ bundle: root, backlog: "no/such/backlog" }).connect(a);
    await client.connect(b);
    const call = async (args: Record<string, unknown>) => {
      const result = await client.callTool({
        name: "propose_update",
        arguments: { path: "schedule/baseline.md", by: "human:ito", ...args },
      });
      const [first] = result.content as { text: string }[];
      return JSON.parse(first?.text ?? "{}").content as string;
    };
    expect(await call({ set: { work_state: "done" } })).toContain(
      "resource_sha256",
    );
    await writeFile(
      join(dir, DOC),
      `---\ntype: Plan\nresource: ../../pm/schedule.mpp\nresource_sha256: ${sha("v1")}\n---\n`,
    );
    // The same file, written another way: not moved.
    expect(
      await call({ set: { resource: "./../../pm/schedule.mpp" } }),
    ).toContain("resource_sha256");
    // Another file: the hash of the old one goes.
    expect(
      await call({ set: { resource: "../../pm/wbs.xlsx" } }),
    ).not.toContain("resource_sha256");
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("MCP refuses a change it cannot write safely", async () => {
  const { dir, root } = await copy();
  const client = new Client({ name: "test", version: "0" });
  try {
    // A list at column 0 broken by a comment: rewriting sources would leave
    // the old items behind.
    await writeFile(
      join(dir, DOC),
      "---\ntype: Plan\nsources:\n- resource: ../../pm/wbs.xlsx\n# note\n- resource: ../../pm/schedule.mpp\n---\n",
    );
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer({ bundle: root, backlog: "no/such/backlog" }).connect(a);
    await client.connect(b);
    const result = await client.callTool({
      name: "propose_update",
      arguments: {
        path: "schedule/baseline.md",
        set: { sources: [{ title: "WBS" }] },
        by: "human:ito",
      },
    });
    expect(result.isError).toBe(true);
    const [first] = result.content as { text: string }[];
    expect(first?.text).toContain("cannot be changed safely");
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("the file of a finalized document is told by validate alone", async () => {
  const base = { ...record, resource: "./a.txt" };
  const revoked = { revoked: { ...stamp(11), reason: "x" } };
  const cases: [Frontmatter, boolean][] = [
    [{ ...base, ...fin() }, true],
    [{ ...base, ...fin(), ...off }, true],
    [{ ...base, ...fin(revoked) }, true],
    // Named in sources as well, it is told once.
    [{ ...base, ...fin(), sources: [{ resource: "./a.txt" }] }, true],
    // Not finalized: as it is told of any other.
    [base, false],
    [{ ...item, resource: "./a.txt" }, false],
  ];
  const told = async (dir: string) => {
    const bundle = await loadBundle(dir);
    return {
      stale: stale(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        new Date(stamp(20).at),
        resourceStates(bundle),
      ).stale.flatMap((s) => s.reasons.map((r) => r.kind)),
      issues: validate(bundle)
        .filter((i) => i.severity === "warning")
        .map((i) => i.code)
        .filter((c) => /resource|file/.test(c)),
    };
  };
  for (const [fm, fixed] of cases) {
    const dir = await bundleOf(
      { [DOC_T]: { ...fm, resource_sha256: sha("one\n") } },
      { "d/a.txt": "one\n" },
    );
    expect(await told(dir)).toEqual({ stale: [], issues: [] });
    await writeFile(join(dir, "d/a.txt"), "two\n");
    expect([fm, await told(dir)]).toEqual([
      fm,
      fixed
        ? { stale: [], issues: ["fixed-file-changed"] }
        : { stale: ["resource-changed"], issues: [] },
    ]);
    await rm(join(dir, "d/a.txt"));
    expect([fm, await told(dir)]).toEqual([
      fm,
      fixed
        ? { stale: [], issues: ["fixed-file-changed"] }
        : { stale: ["resource-missing"], issues: ["missing-resource"] },
    ]);
  }
  // With no hash there is nothing to compare it with.
  const bare = await bundleOf(
    { [DOC_T]: { ...base, ...fin() } },
    { "d/a.txt": "one\n" },
  );
  expect(await told(bare)).toEqual({
    stale: ["resource-unrecorded"],
    issues: [],
  });
});

test("a document of the bundle is not told as the file of a finalized one", async () => {
  const at = "d/n.md";
  const dir = await bundleOf({
    [DOC_T]: {
      ...record,
      resource: "./n.md",
      resource_sha256: "0".repeat(64),
      ...fin(),
    },
    [at]: item,
  });
  const bundle = await loadBundle(dir);
  const codes = validate(bundle).map((i) => i.code);
  expect(codes).not.toContain("fixed-file-changed");
  // No review would settle it.
  expect(resourceStates(bundle).get(DOC_T)).toBeUndefined();
});

test("the file of a finalized document is read once in a run", async () => {
  const dir = await bundleOf(
    {
      [DOC_T]: {
        ...record,
        resource: "./a.txt",
        resource_sha256: sha("one\n"),
        ...fin(),
      },
    },
    { "d/a.txt": "one\n" },
  );
  const bundle = await loadBundle(dir);
  const file = join(dir, "d/a.txt");
  expect(hashOnce(bundle, file)).toBe(sha("one\n"));
  await writeFile(file, "two\n");
  expect(hashOnce(withFiles(bundle, []), file)).toBe(sha("one\n"));
  expect(hashOnce(await loadBundle(dir), file)).toBe(sha("two\n"));
});

test("resource is not given a document of the bundle, and one there is told of", async () => {
  const docs = { "d/old.md": item, [DOC_T]: item };
  const dir = await bundleOf(docs, {
    "d/a.txt": "one\n",
    "log.md": "# Log\n",
  });
  const by = ["--by", "human:sato", "--bundle", dir];
  const set = (value: string) =>
    asked(["set", DOC_T, "--set", `resource=${value}`, ...by, "--write"]);
  const made = (path: string, value: string) =>
    asked([
      ...["new", path, "--type", "Task", "--title", "x"],
      ...["--set", `resource=${value}`, ...by, "--write"],
    ]);
  for (const value of ["./old.md", "../log.md", "/d/old.md", "./t.md"]) {
    for (const { code, json } of [
      await set(value),
      await made("d/new", value),
    ]) {
      expect(code).toBe(1);
      expect(json.refused).toMatchObject([
        { code: "resource-in-bundle", action: "fix-command", command: null },
      ]);
    }
  }
  // The document itself, which is not there yet.
  for (const value of ["./new.md", "new.md", "d/new.md", "/d/new.md"]) {
    const { code, json } = await made("d/new", value);
    expect(code).toBe(1);
    expect(json.refused).toMatchObject([{ code: "resource-in-bundle" }]);
  }
  expect((await loadBundle(dir)).concepts.has("d/new.md")).toBe(false);
  for (const [n, value] of [
    "./a.txt",
    "../../outside.md",
    "/d/old",
    "https://example.com/d/old.md",
  ].entries()) {
    expect((await set(value)).code).toBe(0);
    expect((await made(`d/new-${n}`, value)).code).toBe(0);
  }

  // Written by hand: one warning, whose command settles it.
  const told = async (at: string) =>
    validate(await loadBundle(at)).filter((i) =>
      /resource|sha256/.test(i.code),
    );
  for (const more of [{}, { resource_sha256: "x" }]) {
    for (const value of ["./old.md", "./none.md", "/d/old.md"]) {
      const at = await bundleOf({
        ...docs,
        [DOC_T]: { ...item, resource: value, ...more },
      });
      const [issue, ...others] = await told(at);
      expect(issue).toMatchObject({
        severity: "warning",
        code: "resource-in-bundle",
        file: DOC_T,
      });
      expect(others).toEqual([]);
      const command = /take it out with (.*?), and tell/.exec(
        issue?.message ?? "",
      );
      await runs(command?.[1] ?? "");
      expect(await told(at)).toEqual([]);
    }
  }
  // Of one whose resource cannot be changed, nothing is told.
  for (const doc of [
    { ...record, ...fin() },
    { ...record, ...fin(), ...off },
    version,
  ]) {
    const at = await bundleOf({
      ...docs,
      [DOC_T]: { ...doc, resource: "./old.md" },
    });
    expect(await told(at)).toEqual([]);
  }
  // Nor of sources.
  const sources = [{ title: "x", resource: "./old.md" }];
  const at = await bundleOf({ ...docs, [DOC_T]: { ...item, sources } });
  expect(await told(at)).toEqual([]);
});
