// revoke (ADR-138): a finalize is taken back, and what it replaced and amended
// is as it was before by that one write.
import { expect, test } from "bun:test";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import type { RefusalCode } from "../src/checks/refusal";
import { loadBundle, withFiles } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { amendedBy, lifecycle, phaseOf } from "../src/core/lifecycle";
import { viewedAll } from "../src/core/look";
import { planRevoke } from "../src/records/revoke";
import { asked } from "./ask";
import {
  ACCEPTED,
  all,
  BY,
  frontmatter,
  kit,
  phaseIn,
  read,
  runs,
  toReview,
} from "./settled";
import { type Docs, fin, item, off, record, stamp, version } from "./states";

const T = "d/t.md";
const OLD = "d/old.md";
const WHY = ["--reason", "合意の前に: 誤って確定した"];
const { bundleOf, refusedOnly } = kit("revoke");
const revoke = (dir: string, more: string[] = WHY, path = T) =>
  asked(["revoke", path, ...BY, "--bundle", dir, ...more]);
const refuses = (dir: string, codes: RefusalCode[], more = WHY, path = T) =>
  refusedOnly(dir, codes, () => revoke(dir, [...more, "--write"], path));

const old = { ...record, ...fin() };
const acts = (key: string, to: string | string[], more: Frontmatter = {}) => ({
  ...record,
  [key]: to,
  ...fin({ [key]: to, ...more }),
});
const copy = { status: "deprecated", superseded_by: "/d/t.md" };
const errorsIn = async (dir: string) =>
  validateAll(await loadBundle(dir)).filter((i) => i.severity === "error");

test("what was replaced is in effect again, and the record stays", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md", { agreed_by: "A" }),
    [OLD]: { ...old, ...copy },
    "d/user.md": { ...item, depends_on: "/d/old.md" },
    "d/named.md": { ...item, depends_on: "/d/t.md" },
  });
  const before = { t: frontmatter(dir), text: read(dir) };
  const preview = await revoke(dir);
  expect(preview.json).toMatchObject({ path: T, written: false });
  expect(read(dir)).toBe(before.text);
  const { code, json } = await revoke(dir, [
    ...[...WHY, "--write", "--expect-sha256", preview.json.readSha256],
  ]);
  expect({ code, ...json }).toMatchObject({
    code: 0,
    written: true,
    writeError: null,
    copiesLeft: [],
    revoked: { ...stamp(20), reason: WHY[1] },
    named: ["d/named.md"],
    effects: { restored: [{ path: OLD, phase: "fixed" }], retired: [] },
  });
  expect(frontmatter(dir)).toEqual({
    ...before.t,
    modified: stamp(20),
    finalized: {
      ...(before.t.finalized as object),
      revoked: { ...stamp(20), reason: WHY[1] },
    },
  });
  expect(read(dir).split("---\n")[2]).toBe(before.text.split("---\n")[2]);
  expect(frontmatter(dir, OLD)).not.toHaveProperty("status");
  expect(frontmatter(dir, OLD)).not.toHaveProperty("superseded_by");
  expect([await phaseIn(dir), await phaseIn(dir, OLD)]).toEqual([
    "revoked",
    "fixed",
  ]);
  expect(await errorsIn(dir)).toEqual([]);
  await refuses(dir, ["phase-nothing-to-do"]);
  // It is said how to leave it cancelled, and that runs as it is.
  const [told] = json.confirm;
  await runs(told.slice(told.indexOf("adaptrace set")));
  expect(await phaseIn(dir, OLD)).toBe("cancelled");
});

test("one cancelled after its finalize is revoked too", async () => {
  const dir = await bundleOf({
    [T]: { ...acts("supersedes", "/d/old.md"), ...off },
    [OLD]: { ...old, ...copy },
  });
  expect((await revoke(dir, [...WHY, "--write"])).code).toBe(0);
  expect([await phaseIn(dir), await phaseIn(dir, OLD)]).toEqual([
    "revoked",
    "fixed",
  ]);
});

test("what a person cancelled stays so, and both are told", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md"),
    [OLD]: { ...old, ...off },
  });
  const { json } = await revoke(dir, [...WHY, "--write"]);
  expect(json.effects).toMatchObject({ restored: [], cancelledAgain: [OLD] });
  expect(json.confirm).toHaveLength(1);
  expect(json.confirm[0]).toMatch(/cancelled by a person, and replaced/);
  expect(json.copies).toEqual([]);
  expect(await phaseIn(dir, OLD)).toBe("cancelled");
});

test("an amendment is in effect no more", async () => {
  const dir = await bundleOf({
    [T]: acts("amends", "/d/old.md"),
    [OLD]: { ...old, amended_by: ["/d/t.md"] },
  });
  const { json } = await revoke(dir, [...WHY, "--write"]);
  expect(json.effects.noLongerAmended).toEqual([OLD]);
  expect(frontmatter(dir, OLD)).not.toHaveProperty("amended_by");
});

test("what came later is revoked first, one by one", async () => {
  // t is amended by a, that by b; or replaced by n, itself amended by a.
  const amended = await bundleOf({
    [T]: old,
    "d/a.md": acts("amends", "/d/t.md"),
    "d/b.md": acts("amends", "/d/a.md"),
  });
  const { json } = await refuses(amended, ["phase-not-allowed"]);
  expect(json.refused[0].message).toContain("in this order: d/b.md, d/a.md");
  expect(json.refused[0].command).toBeNull();

  const replaced = await bundleOf({
    [T]: old,
    "d/n.md": acts("supersedes", "/d/t.md"),
    "d/a.md": acts("amends", "/d/n.md"),
  });
  const first = await refuses(replaced, ["phase-not-allowed"]);
  const order = ["d/a.md", "d/n.md"];
  expect(first.json.refused[0].message).toContain(order.join(", "));
  await revoke(replaced, [...WHY, "--write"], "d/a.md");
  const one = await refuses(replaced, ["phase-not-allowed"]);
  await runs(one.json.refused[0].command);
  expect((await revoke(replaced, [...WHY, ...later()])).code).toBe(0);
});
// A time after what runs() recorded.
const later = () => ["--at", new Date(Date.now() + 5000).toISOString()];

test("an amendment that has no effect is no reason to wait", async () => {
  for (const docs of [
    // Cancelled, or ended with the one it amends.
    { [T]: old, "d/a.md": { ...acts("amends", "/d/t.md"), ...off } },
    { [T]: { ...old, ...off }, "d/a.md": acts("amends", "/d/t.md") },
  ] as Docs[]) {
    expect((await revoke(await bundleOf(docs))).code).toBe(0);
  }
});

test("a document with no finalize to take back is refused", async () => {
  const cases: [Docs, RefusalCode][] = [
    [{ [T]: record }, "phase-not-allowed"],
    [{ [T]: { ...record, ...off } }, "phase-nothing-to-do"],
    [{ [T]: item }, "phase-not-allowed"],
    [{ [T]: { ...item, ...fin() } }, "phase-fix-by-hand"],
    [{ [T]: { ...version, ...fin() } }, "phase-not-allowed"],
    [
      { [T]: acts("amends", "/d/old.md"), [OLD]: { ...old, ...off } },
      "phase-ask-person",
    ],
  ];
  for (const [docs, code] of cases) await refuses(await bundleOf(docs), [code]);
});

test("the reason is needed, in one line", async () => {
  const dir = await bundleOf({ [T]: old });
  await refuses(dir, ["usage"], []);
  await refuses(dir, ["usage"], ["--reason", " "]);
  await refuses(dir, ["usage"], ["--reason", "a\nb"]);
  await refuses(dir, ["at-before-record"], [...WHY, "--at", stamp(1).at]);
});

test("one changed without a record is revoked, and still told of", async () => {
  const dir = await bundleOf({ [T]: old });
  writeFileSync(join(dir, T), read(dir).replace("The text.", "Another."));
  const drift = async () =>
    validateAll(await loadBundle(dir))
      .filter((i) => i.file === T)
      .map((i) => i.code);
  const before = await drift();
  expect(before.length).toBeGreaterThan(0);
  expect((await revoke(dir, [...WHY, "--write"])).code).toBe(0);
  expect(await drift()).toEqual(before);
});

test("--expect-sha256 covers the old documents", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md"),
    [OLD]: { ...old, ...copy },
  });
  const { json } = await revoke(dir);
  writeFileSync(
    join(dir, OLD),
    read(dir, OLD).replace("The text.", "Another."),
  );
  const more = [...WHY, "--expect-sha256", json.readSha256];
  await refuses(dir, ["changed-after-read", "changed-after-read"], more);
});

test("a revoke right after a finalize leaves the others as they were", async () => {
  const dir = await bundleOf({
    [T]: { ...record, supersedes: ["/d/old.md", "/d/two.md"] },
    [OLD]: old,
    "d/two.md": old,
    "d/part.md": acts("amends", "/d/old.md"),
    "d/user.md": { ...item, depends_on: "/d/old.md" },
    "d/next.md": { ...item, depends_on: ["/d/user.md", "/d/two.md"] },
    "d/named.md": { ...item, depends_on: "/d/t.md" },
  });
  const state = async () => {
    const lc = lifecycle(await loadBundle(dir));
    return {
      phases: [...lc.facts.keys()]
        .filter((p) => p !== T)
        .map((p) => [p, phaseOf(lc, p), amendedBy(lc, p)]),
      stale: (await toReview(dir)).filter((p) => p !== "d/named.md"),
    };
  };
  const before = await state();
  await asked(["finalize", T, ...BY, "--bundle", dir, ...ACCEPTED, "--write"]);
  expect(await state()).not.toEqual(before);
  await revoke(dir, [...WHY, "--at", stamp(21).at, "--write"]);
  expect(await state()).toEqual(before);
});

test("a write that stops on the way did nothing or all of it", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", ["/d/old.md", "/d/two.md"]),
    [OLD]: { ...old, ...copy },
    "d/two.md": { ...old, ...copy },
    "d/user.md": { ...item, depends_on: "/d/old.md" },
  });
  const bundle = await loadBundle(dir);
  const change = planRevoke(bundle, T, (p) => read(dir, p), stamp(20), {
    reason: "x",
    given: true,
  });
  if ("error" in change) throw new Error(change.error);
  const files = [change, ...change.copies];
  expect(files.map((f) => f.path)).toEqual([T, OLD, "d/two.md"]);
  const seen = files.map((_, i) => {
    const lc = lifecycle(withFiles(bundle, files.slice(0, i + 1)));
    return JSON.stringify([
      [...lc.facts.keys()].map((p) => phaseOf(lc, p)),
      [...viewedAll(lc).states].map(([p, s]) => [p, s.map((x) => x.state)]),
    ]);
  });
  expect(new Set(seen).size).toBe(1);
});

test("a copy that is not written leaves the revoke done", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/old/a.md"),
    "old/a.md": { ...old, ...copy },
  });
  chmodSync(join(dir, "old"), 0o555);
  chmodSync(join(dir, "old/a.md"), 0o444);
  try {
    const { code, json } = await revoke(dir, [...WHY, "--write"]);
    expect({ code, ...json }).toMatchObject({
      code: 1,
      written: true,
      copiesLeft: ["old/a.md"],
    });
    expect(await phaseIn(dir, "old/a.md")).toBe("fixed");
  } finally {
    chmodSync(join(dir, "old"), 0o755);
    chmodSync(join(dir, "old/a.md"), 0o644);
  }
});

test("a preview of a thousand documents takes less than 3 seconds", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md"),
    [OLD]: { ...old, ...copy },
    ...Object.fromEntries(
      Array.from({ length: 1000 }, (_, i) => [
        `r/${i}.md`,
        { ...item, depends_on: i % 3 === 0 ? "/d/old.md" : `/r/${i - 1}.md` },
      ]),
    ),
  });
  const before = all(dir);
  const start = performance.now();
  expect((await revoke(dir)).code).toBe(0);
  expect(performance.now() - start).toBeLessThan(3000);
  expect(all(dir)).toEqual(before);
}, 30_000);

test("an old document whose record is broken is told, and left as it is", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md"),
    [OLD]: { ...old, ...copy },
  });
  writeFileSync(
    join(dir, OLD),
    read(dir, OLD).replace(/^content_sha256:.*\n( .*\n)*/m, ""),
  );
  const before = read(dir, OLD);
  const { code, json } = await revoke(dir, [...WHY, "--write"]);
  expect([code, json.written, json.copies]).toEqual([0, true, []]);
  expect(json.confirm.join("\n")).toContain(`The copies in ${OLD} are left`);
  expect(read(dir, OLD)).toBe(before);
  expect(await phaseIn(dir, OLD)).toBe("fixed");
});

test("--expect-sha256 tells that another that replaced the same was revoked", async () => {
  const dir = await bundleOf({
    [T]: acts("supersedes", "/d/old.md"),
    "d/y.md": acts("supersedes", "/d/old.md"),
    [OLD]: { ...old, ...copy },
  });
  const { json: preview } = await revoke(dir);
  expect(preview.effects.restored).toEqual([]);
  const y = ["revoke", "d/y.md", ...WHY, ...BY, "--bundle", dir, "--write"];
  expect((await asked(y)).code).toBe(0);
  const expected = ["--expect-sha256", preview.readSha256, "--write"];
  const { code, json } = await revoke(dir, [...WHY, ...expected]);
  expect([code, json.refused[0].code]).toEqual([1, "changed-after-read"]);
  expect(await phaseIn(dir, T)).toBe("fixed");
});
