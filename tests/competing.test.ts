// Decisions that compete (ADR-151): two people replaced the same document, or
// one replaced what the other revoked, and a merge brought it together. All of
// them are shown with the same items, none is recommended, and what is shown
// for any of them settles it (SC-007).
import { expect, test } from "bun:test";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { loadBundle } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { lifecycle, phaseOf } from "../src/core/lifecycle";
import { competingFor } from "../src/core/look";
import { competingShown } from "../src/records/competing";
import { proposeFiles } from "../src/records/propose";
import { planRevoke } from "../src/records/revoke";
import { asked, printed, tools } from "./ask";
import { hashRecords } from "./hashed";
import { kit, phaseIn, read, runs } from "./settled";
import { type Docs, fin, item, off, record, stamp } from "./states";

const { root, bundleOf } = kit("competing");
const [A, B, C, D, E] = ["a", "b", "c", "d", "e"].map(
  (n) => `decisions/${n}.md`,
) as [string, string, string, string, string];
const R = "requirements/r.md";
let made = 0;
async function copyOf(name: string) {
  const dir = join(root, `copy-${made++}`);
  cpSync(join("tests/fixtures/competing", name), dir, { recursive: true });
  await hashRecords(dir);
  return dir;
}
const errorsIn = async (dir: string) =>
  validateAll(await loadBundle(dir)).filter((i) => i.severity === "error");
const show = async (dir: string, path: string) =>
  (await asked(["show", path, "--bundle", dir])).json;
// What is left to a person in a command, filled in.
const filled = (dir: string, command: string) => {
  writeFileSync(join(dir, "body"), "\nThe same again.\n");
  return command
    .replace("<path>", "decisions/new.md")
    .replace("<title>", "New")
    .replace("<file>", join(dir, "body"))
    .replace("<state>", "accepted");
};

const CASES = [
  ["replaced-twice", "replaced-twice", A, [B, C]],
  ["replaced-three-times", "replaced-twice", A, [B, C, D]],
  ["replaces-revoked", "replaces-revoked", B, [C]],
  ["replaces-revoked-twice", "replaces-revoked", B, [C, D]],
] as const;

test.each(CASES)(
  "%s: %s is told once, with all",
  async (name, kind, of, by) => {
    const dir = await copyOf(name);
    const errors = await errorsIn(dir);
    const kinds = CASES.filter(([n]) => n === name);
    expect(errors.map((i) => [i.code, i.file])).toEqual(
      kinds.map(() => ["competing-decisions", of]),
    );
    const word = kind === "replaced-twice" ? "more than one" : "was revoked";
    const own = errors.filter((i) => i.message.includes(word));
    expect(own).toHaveLength(1);
    for (const p of by) expect(own[0]?.message).toContain(`/${p}`);
    // From any of them the same is shown.
    // biome-ignore lint/suspicious/noExplicitAny: the output of show
    const shown: any[] = [];
    for (const p of [of, ...by]) shown.push(await show(dir, p));
    for (const s of shown) expect(s.competing).toEqual(shown[0].competing);
    const c = shown[0].competing.find((x: { kind: string }) => x.kind === kind);
    expect(c.of).toBe(of);
    expect(c.candidates.map((x: { path: string }) => x.path)).toEqual([...by]);
    const [first, ...rest] = c.candidates.map((x: object) => Object.keys(x));
    for (const keys of rest) expect(keys).toEqual(first);
    expect(JSON.stringify(c)).not.toMatch(/recommend|newer|latest/i);
  },
);

test.each(
  CASES.flatMap(([name, kind, , by]) =>
    by.map((p) => [name, kind, p] as const),
  ),
)("%s, %s: what is shown for %s settles it", async (name, kind, path) => {
  const dir = await copyOf(name);
  const of = async () =>
    ((await show(dir, path)).competing ?? []).find(
      (x: { kind: string }) => x.kind === kind,
    );
  const { toKeep } = (await of()).candidates.find(
    (x: { path: string }) => x.path === path,
  );
  expect(toKeep.problem).toBeNull();
  for (const command of toKeep.commands) await runs(filled(dir, command));
  expect(await of()).toBeUndefined();
  if (kind === "replaces-revoked") {
    // The decision is made again, in place of the one the revoke brought back.
    expect(await phaseIn(dir, "decisions/new.md")).toBe("fixed");
    expect(await phaseIn(dir, A)).toBe("superseded");
    expect(toKeep.kept).toEqual([]);
  } else {
    expect(toKeep.kept).toEqual([path]);
    expect(await phaseIn(dir, path)).toBe("fixed");
  }
  for (const p of toKeep.revoked) expect(await phaseIn(dir, p)).toBe("revoked");
  expect(await errorsIn(dir)).toEqual([]);
});

test("none of them may be kept, where one was revoked", async () => {
  const dir = await copyOf("replaces-revoked-twice");
  const { competing } = await show(dir, B);
  const { toKeepNone } = competing.find(
    (x: { kind: string }) => x.kind === "replaces-revoked",
  );
  for (const command of toKeepNone.commands) await runs(command);
  expect(await errorsIn(dir)).toEqual([]);
  expect(await phaseIn(dir, A)).toBe("fixed");
});

test("of three, one is revoked at a time", async () => {
  const dir = await copyOf("replaced-three-times");
  // An amendment is revoked before what it amends.
  const { competing } = await show(dir, A);
  const [keepsB, keepsC] = competing[0].candidates;
  expect(keepsB.toKeep.revoked).toEqual([E, C, D]);
  expect(keepsC.toKeep.revoked).toEqual([B, D]);
  const by = ["--reason", "x", "--by", "human:sato", "--bundle", dir];
  const { code, json } = await asked(["revoke", D, ...by, "--write"]);
  expect([code, json.newIssues]).toEqual([0, []]);
  expect(await errorsIn(dir)).toHaveLength(1);
});

test("what each decision tells of its agreement is side by side", async () => {
  const dir = await copyOf("replaced-twice");
  const [b, c] = (await show(dir, A)).competing[0].candidates;
  expect(b).toMatchObject({
    title: "Use a queue",
    decision_state: "accepted",
    by: "human:sato",
    agreed_by: "Team A",
    agreed_at: "2026-01-03",
    basis: "/meetings/m.md",
  });
  expect(c).toMatchObject({
    by: "human:suzuki",
    agreed_by: null,
    agreed_at: null,
    basis: null,
  });
  // r was reviewed against b, so keeping c alone is a change to it.
  expect(b.toKeep.effects.toReview).toEqual([]);
  expect(c.toKeep.effects.toReview).toEqual([{ path: R, dependencies: [A] }]);
  const text = (await printed(["show", A, "--bundle", dir])).text;
  expect(text).toContain("for whoever decides to say");
  expect(text.match(/agreed by {2}/g)).toHaveLength(2);
  expect(text).toContain("agreed by  not recorded");
});

test("what rests on them is told that they compete", async () => {
  const dir = await copyOf("replaced-twice");
  const competing = [
    { kind: "replaced-twice", of: A, candidates: [B, C], dependents: [R] },
  ];
  const run = async (...args: string[]) => {
    const [name = "", ...rest] = args;
    const at = name === "stale" ? [dir] : [...rest, "--bundle", dir];
    const json = await asked([name, ...at]);
    const text = await printed([name, ...at]);
    expect(json.json.competing).toEqual(competing);
    expect(text.text).toContain("is not settled");
    expect(text.text).toContain(`${B} and ${C}`);
    expect(text.text).not.toContain("it leads to");
    return json;
  };
  // Reviewed against the first of them: not stale, and listed all the same.
  const { json, code } = await run("stale");
  expect([code, json.stale.map((s: { path: string }) => s.path)]).toEqual([
    0,
    [],
  ]);
  await run("impact", A);
  await run("impact", C);
  await run("progress", A);
  const server = await tools(dir);
  for (const [tool, args] of [
    ["stale", {}],
    ["impact", { document: A }],
    ["progress", { request: A }],
  ] as const) {
    expect((await server.call(tool, args)).json.competing).toEqual(competing);
  }
  const { text } = await server.call("validate");
  expect(text).toContain(`read_document with path: \\"${A}\\"`);
  expect(text).not.toContain("adaptrace show");
  await server.close();
  // One that changed since tells where it leads as provisional.
  writeFileSync(
    join(dir, R),
    read(dir, R).replace(/^dependency_versions:\n( .*\n)+/m, ""),
  );
  const { json: later } = await run("stale");
  expect(later.stale[0].reasons[0]).toMatchObject({ to: B, provisional: true });
});

test("cancelled and replaced: both are told, and neither is wrong", async () => {
  const dir = await copyOf("cancelled-and-replaced");
  expect(await errorsIn(dir)).toEqual([]);
  const shown = await show(dir, A);
  expect(shown.lifecycle).toMatchObject({
    reason: "superseded",
    alsoCancelled: true,
    replacedBy: [B],
  });
  expect(shown.competing).toBeUndefined();
  expect((await show(dir, B)).lifecycle.alsoCancelled).toBeUndefined();
});

const BASE = { ...record, title: "x" };
const did = (more: Frontmatter) => ({ ...BASE, ...more, ...fin(more) });

test("one decision that replaced them all settles it", async () => {
  const docs = {
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "r.md": { ...item, depends_on: "/a.md" },
  };
  const one = await bundleOf({
    ...docs,
    "d.md": did({ supersedes: ["/b.md", "/c.md"] }),
  });
  expect(competingFor(lifecycle(await loadBundle(one)))).toEqual([]);
  // What settled it can be revoked, and they compete again.
  const why = ["--reason", "x", "--by", "human:sato", "--bundle", one];
  const { json } = await asked(["revoke", "d.md", ...why]);
  expect(json.confirm[0]).toContain("b.md and c.md, which compete again");
  await runs(`adaptrace revoke d.md --reason x --by <you> --bundle ${one}`);
  expect(competingFor(lifecycle(await loadBundle(one)))).toHaveLength(1);
  // Only one of them replaced: two decisions are left.
  const two = await bundleOf({ ...docs, "d.md": did({ supersedes: "/b.md" }) });
  expect(competingFor(lifecycle(await loadBundle(two)))).toEqual([
    {
      kind: "replaced-twice",
      of: "a.md",
      candidates: ["b.md", "c.md"],
      dependents: ["r.md"],
    },
  ]);
});

test("a draft that amends what was replaced does not rest on what replaced it", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/b.md" }),
    "d.md": did({ supersedes: "/b.md" }),
    "m.md": { ...BASE, amends: "/a.md" },
  });
  const [found] = competingFor(lifecycle(await loadBundle(dir)));
  expect(found).toMatchObject({ of: "b.md", dependents: [] });
});

test("the same decision made again amends what it amended", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "c.md": did({ supersedes: "/a.md", amends: "/q.md" }),
    "q.md": { ...BASE, ...fin() },
  });
  const { toKeep } = (await show(dir, "a.md")).competing[0].candidates[0];
  expect(toKeep.commands[1]).toContain("--set amends=/q.md");
});

const keeping = async (dir: string, path: string, of: string) => {
  const { competing } = await show(dir, path);
  const c = competing.find((x: { of: string }) => x.of === of);
  return c.candidates.find((x: { path: string }) => x.path === path).toKeep;
};

test("to keep one, what it replaced is not revoked", async () => {
  // One that replaced its rival as well.
  const rival = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "e.md": did({ supersedes: ["/a.md", "/b.md"] }),
  });
  // One that settled two, before a third came in.
  const third = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "d.md": did({ supersedes: "/a.md" }),
    "e.md": did({ supersedes: ["/b.md", "/c.md"] }),
  });
  for (const [dir, gone] of [
    [rival, "c.md"],
    [third, "d.md"],
  ] as const) {
    const toKeep = await keeping(dir, "e.md", "a.md");
    expect(toKeep).toMatchObject({
      problem: null,
      kept: ["e.md"],
      revoked: [gone],
      inEffect: true,
    });
    for (const command of toKeep.commands) await runs(command);
    expect(competingFor(lifecycle(await loadBundle(dir)))).toEqual([]);
  }
});

test("what is settled stays so when the one that settled it is replaced twice", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "d.md": did({ supersedes: ["/b.md", "/c.md"] }),
    "e.md": did({ supersedes: "/d.md" }),
    "f.md": did({ supersedes: "/d.md" }),
  });
  const found = competingFor(lifecycle(await loadBundle(dir)));
  expect(found.map((c) => c.of)).toEqual(["d.md"]);
});

test("one retired with what it amends is cancelled before it is revoked", async () => {
  const dir = await bundleOf({
    "t.md": { ...BASE, ...fin() },
    "x.md": { ...BASE, ...fin() },
    "n.md": did({ supersedes: "/t.md", amends: "/x.md" }),
    "c.md": did({ supersedes: "/t.md" }),
    "y.md": did({ supersedes: "/x.md" }),
  });
  const { candidates } = (await show(dir, "t.md")).competing[0];
  const [c, n] = candidates;
  expect([c.path, c.toKeep.problem, c.toKeep.inEffect]).toEqual([
    "c.md",
    null,
    true,
  ]);
  expect([n.reason, n.toKeep.inEffect]).toEqual(["ended", false]);
  for (const command of c.toKeep.commands) await runs(command);
  expect(competingFor(lifecycle(await loadBundle(dir)))).toEqual([]);
  expect(await phaseIn(dir, "n.md")).toBe("revoked");
});

test("a candidate that is not in effect is told so", async () => {
  const dir = await bundleOf({
    "o.md": { ...BASE, ...fin() },
    "b.md": { ...did({ supersedes: "/o.md" }), ...off },
    "c.md": did({ supersedes: "/o.md" }),
    "d.md": did({ supersedes: "/c.md" }),
  });
  const { candidates } = (await show(dir, "o.md")).competing[0];
  expect(candidates).toMatchObject([
    { phase: "retired", reason: "cancelled", toKeep: { inEffect: false } },
    { reason: "superseded", replacedBy: ["d.md"], toKeep: { inEffect: false } },
    // Keeping what replaced c leaves c alone.
    { phase: "fixed", toKeep: { revoked: ["b.md"], inEffect: true } },
  ]);
  const { text } = await printed(["show", "o.md", "--bundle", dir]);
  expect(text).toContain("b.md, which is not in effect (retired: cancelled)");
  expect(text).toContain(
    "c.md, which is not in effect (retired: superseded by d.md)",
  );
});

test("a candidate whose phase cannot be told is not told to be out of effect", async () => {
  const dir = await bundleOf({
    "t.md": { ...BASE, ...fin() },
    "x.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/t.md", amends: "/x.md" }),
    "c.md": did({ supersedes: "/t.md" }),
  });
  writeFileSync(join(dir, "x.md"), "---\n: [\n---\n");
  const [b] = (await show(dir, "t.md")).competing[0].candidates;
  expect(b).toMatchObject({
    phase: null,
    toKeep: { kept: ["b.md"], problem: null, inEffect: null },
  });
  const { text } = await printed(["show", "t.md", "--bundle", dir]);
  expect(text).toContain("b.md, and whether it is in effect cannot be told");
});

test("a document revoked early stays so when its copies are put right later", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "p.md": { ...BASE, ...fin() },
    "b.md": {
      ...did({ supersedes: ["/a.md", "/p.md"] }),
      amended_by: ["/z.md"],
    },
    "c.md": did({ supersedes: "/a.md" }),
    "z.md": { ...did({ supersedes: "/c.md", amends: "/b.md" }), ...off },
  });
  const found = (await show(dir, "a.md")).competing.find(
    (x: { kind: string }) => x.kind === "replaces-revoked",
  );
  const { effects } = found.toKeepNone;
  expect(effects.restored.map((r: { path: string }) => r.path)).toContain(
    "p.md",
  );
  const b = found.candidates.find((x: { path: string }) => x.path === "b.md");
  expect(b.toKeep.commands.join("\n")).toContain("--set supersedes=/p.md");
});

test("an amendment that a revoke brings back is revoked in its turn", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: ["/a.md", "/m.md"] }),
    "c.md": did({ supersedes: "/a.md" }),
    "k.md": did({ supersedes: "/a.md" }),
    "m.md": did({ amends: "/c.md" }),
  });
  const { candidates } = (await show(dir, "a.md")).competing[0];
  const k = candidates.find((x: { path: string }) => x.path === "k.md");
  expect(k.toKeep).toMatchObject({
    problem: null,
    revoked: ["b.md", "m.md", "c.md"],
  });
  for (const command of k.toKeep.commands) await runs(command);
  expect(competingFor(lifecycle(await loadBundle(dir)))).toEqual([]);
});

test("assess leaves what rests on them to a person, with all of them", async () => {
  const dir = await copyOf("replaced-twice");
  const args = ["assess", A, "--all", "--bundle", dir];
  const { json } = await asked(args);
  const [r] = json.items;
  expect(r.askPerson).toContain(`${B} and ${C}, which compete`);
  expect(r.shown[0].competing).toEqual([
    { kind: "replaced-twice", of: A, candidates: [B, C] },
  ]);
  const { text } = await printed(args);
  expect(text).toContain("Where it leads is not settled");
  expect(text).not.toContain("it leads to");
  // No LLM is asked.
  const llm = await asked([...args, "--llm", "false", "--by", "human:sato"]);
  expect(JSON.stringify(llm.json)).toContain("which compete");
  expect(llm.code).toBe(0);
});

test("what replaced a candidate since can be made again as well", async () => {
  const docs = {
    "p.md": { ...BASE, ...fin() },
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "c.md": did({ supersedes: ["/a.md", "/p.md"] }),
    "d.md": did({ supersedes: "/c.md" }),
  };
  const dir = await bundleOf(docs);
  const { competing } = await show(dir, "d.md");
  expect(competing).toEqual((await show(dir, "a.md")).competing);
  const d = competing[0].candidates[1];
  expect([d.path, d.phase]).toEqual(["d.md", "fixed"]);
  expect(d.toKeep.commands[2]).toContain("--set supersedes=/p.md");
  for (const command of d.toKeep.commands) {
    await runs(filled(dir, command).replaceAll("decisions/new.md", "new.md"));
  }
  expect(await errorsIn(dir)).toEqual([]);
  expect(await phaseIn(dir, "p.md")).toBe("superseded");
});

test("no new decision is told while what it is to replace is not known", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "p.md": { ...BASE, ...fin() },
    "c.md": did({ supersedes: ["/a.md", "/p.md"] }),
  });
  const c = read(dir, "c.md");
  writeFileSync(
    join(dir, "c.md"),
    c.replace(/^content_sha256:.*\n( .*\n)*/m, ""),
  );
  const { toKeep } = (await show(dir, "a.md")).competing[0].candidates[0];
  expect(toKeep.problem).toContain("content_sha256");
  expect(toKeep.commands.join("\n")).not.toContain("adaptrace new");
});

test("one candidate less is not told as resolved", async () => {
  const dir = await copyOf("replaced-three-times");
  const bundle = await loadBundle(dir);
  const write = async (path: string) => {
    const change = planRevoke(bundle, path, (p) => read(dir, p), stamp(20), {
      reason: "x",
      given: true,
    });
    if ("error" in change) throw new Error(change.error);
    return proposeFiles(bundle, [change, ...change.copies]);
  };
  const proposed = await write(D);
  const codes = proposed.resolvedIssues.map((i) => i.code);
  expect(codes).not.toContain("competing-decisions");
});

// Whatever was merged, what is shown settles it (SC-007). The documents name
// only earlier ones, as the commands leave them; a merge brings any of it
// together.
test("in any bundle, what is shown to keep a decision settles it", async () => {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  let checked = 0;
  for (let round = 0; round < 60; round++) {
    const docs: Docs = {};
    const names = Array.from({ length: 4 + random(4) }, (_, i) => `n${i}.md`);
    for (const [i, name] of names.entries()) {
      const pick = () => `/n${random(i)}.md`;
      const amends = i > 0 && random(5) === 0 ? pick() : undefined;
      const supersedes = [
        ...new Set(
          i === 0 ? [] : [pick(), ...(random(3) === 0 ? [pick()] : [])],
        ),
      ].filter((p) => p !== amends);
      docs[name] = {
        ...did({
          ...(supersedes.length === 0 ? {} : { supersedes }),
          ...(amends === undefined ? {} : { amends }),
          ...(random(6) === 0
            ? { revoked: { ...stamp(11), reason: "x" } }
            : {}),
        }),
        ...(random(8) === 0 ? off : {}),
      };
    }
    const bundle = await loadBundle(await bundleOf(docs));
    const lc = lifecycle(bundle);
    for (const { of, kind } of competingFor(lc)) {
      if (kind === "replaces-revoked") {
        expect(docs[of]?.finalized).toHaveProperty("revoked");
      }
      const found = competingShown(bundle, of).find(
        (c) => c.kind === kind && c.of === of,
      );
      for (const { path, toKeep } of found?.candidates ?? []) {
        const at = JSON.stringify({ docs, of, kind, path, toKeep });
        // One that amends a rival cannot outlast it, and that is told.
        if (toKeep.problem?.includes("cannot be kept without")) {
          expect(toKeep.commands).toEqual([]);
          continue;
        }
        if (toKeep.problem !== null) throw new Error(at);
        const revoked = new Set(toKeep.revoked);
        // The facts alone, apart from the plan that worked it out.
        const left = await loadBundle(
          await bundleOf(
            Object.fromEntries(
              Object.entries(docs).map(([p, fm]) => [
                p,
                revoked.has(p)
                  ? {
                      ...fm,
                      finalized: {
                        ...(fm.finalized as Frontmatter),
                        revoked: { ...stamp(12), reason: "y" },
                      },
                    }
                  : fm,
              ]),
            ),
          ),
        );
        const still = competingFor(lifecycle(left)).some((c) => c.of === of);
        if (still) throw new Error(at);
        if (kind === "replaced-twice") expect(toKeep.kept).toEqual([path]);
        checked++;
      }
    }
  }
  expect(checked).toBeGreaterThan(50);
}, 60_000);

test("a ring made by hand is not told as settled", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: ["/a.md", "/c.md"] }),
    "c.md": did({ supersedes: ["/a.md", "/b.md"] }),
    "d.md": did({ supersedes: "/a.md" }),
  });
  const [b, c] = (await show(dir, "a.md")).competing[0].candidates;
  for (const { toKeep } of [b, c]) {
    expect(toKeep.problem).toContain("replace each other");
    expect([toKeep.commands, toKeep.revoked]).toEqual([[], []]);
  }
});

test("no step is told when they cannot all be run, or settle nothing", async () => {
  const nothing = {
    commands: [],
    kept: [],
    revoked: [],
    inEffect: null,
    effects: null,
  };
  const amended = {
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md", amends: "/b.md" }),
  };
  const why = "c.md amended one of the others";
  const dir = await bundleOf(amended);
  const toKeep = await keeping(dir, "c.md", "a.md");
  expect(toKeep).toMatchObject(nothing);
  expect(toKeep.problem).toContain(why);
  // What it had replaced compete again without it: that is not a ring.
  const more = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "x.md": did({ supersedes: "/a.md" }),
    "y.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: ["/x.md", "/y.md"], amends: "/b.md" }),
  });
  expect((await keeping(more, "c.md", "a.md")).problem).toContain(why);
  const b = read(dir, "b.md");
  writeFileSync(
    join(dir, "b.md"),
    b.replace(/^content_sha256:.*\n( .*\n)*/m, ""),
  );
  const { candidates } = (await show(dir, "a.md")).competing[0];
  const [ofB, ofC] = candidates.map((c: { toKeep: unknown }) => c.toKeep);
  expect(ofC).toMatchObject(nothing);
  // Adding the hash would not help to keep it.
  expect(ofC.problem).toContain(why);
  expect(ofB.problem).toBeNull();
  // Where it would help, that is told.
  const plain = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "d.md": did({ supersedes: "/a.md" }),
  });
  const c = read(plain, "c.md");
  writeFileSync(
    join(plain, "c.md"),
    c.replace(/^content_sha256:.*\n( .*\n)*/m, ""),
  );
  const refused = await keeping(plain, "d.md", "a.md");
  expect(refused).toMatchObject(nothing);
  expect(refused.problem).toContain("content_sha256");
});

test("a decision made again does not replace what it amends", async () => {
  const dir = await bundleOf({
    "m.md": { ...BASE, ...fin() },
    "a.md": did({
      supersedes: "/m.md",
      revoked: { ...stamp(11), reason: "x" },
    }),
    "c.md": did({ supersedes: "/a.md" }),
    "d.md": did({ supersedes: "/c.md", amends: "/m.md" }),
  });
  const toKeep = await keeping(dir, "d.md", "a.md");
  expect(toKeep.problem).toBeNull();
  const made = toKeep.commands.at(-2);
  expect(made).toContain("--set amends=/m.md");
  expect(made).not.toContain("supersedes=/m.md");
  for (const command of toKeep.commands) {
    await runs(filled(dir, command).replaceAll("decisions/new.md", "new.md"));
  }
  expect(await errorsIn(dir)).toEqual([]);
});

test("a competition that the steps would open again is told", async () => {
  const dir = await bundleOf({
    "z.md": { ...BASE, ...fin() },
    "x.md": did({ supersedes: "/z.md" }),
    "y.md": did({ supersedes: "/z.md" }),
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: ["/a.md", "/x.md", "/y.md"] }),
  });
  const again = {
    kind: "replaced-twice",
    of: "z.md",
    candidates: ["x.md", "y.md"],
  };
  const ofB = await keeping(dir, "b.md", "a.md");
  expect(ofB).toMatchObject({ problem: null, reopens: [again] });
  expect((await keeping(dir, "c.md", "a.md")).reopens).toEqual([]);
  const { text } = await printed(["show", "a.md", "--bundle", dir]);
  expect(text).toContain("reopens      z.md, about which x.md and y.md");
  for (const command of ofB.commands) await runs(command);
  const found = competingFor(lifecycle(await loadBundle(dir)));
  expect(found.map((c) => c.of)).toEqual(["z.md"]);
});

test("what the decision made again settles is not told to open again", async () => {
  const gone = { revoked: { ...stamp(11), reason: "x" } };
  const dir = await bundleOf({
    "z.md": { ...BASE, ...fin() },
    "x.md": did({ supersedes: "/z.md" }),
    "y.md": did({ supersedes: "/z.md" }),
    "a.md": { ...BASE, ...fin(gone) },
    "c.md": did({ supersedes: ["/a.md", "/x.md", "/y.md"] }),
  });
  const [found] = (await show(dir, "a.md")).competing;
  expect(found.toKeepNone.reopens).toHaveLength(1);
  const { toKeep } = found.candidates[0];
  expect(toKeep.reopens).toEqual([]);
  for (const command of toKeep.commands) {
    await runs(filled(dir, command).replaceAll("decisions/new.md", "new.md"));
  }
  expect(await errorsIn(dir)).toEqual([]);
});

test("what a revoked document it amended had replaced is replaced again", async () => {
  const gone = { revoked: { ...stamp(11), reason: "x" } };
  const dir = await bundleOf({
    "p.md": { ...BASE, ...fin() },
    "m.md": did({ supersedes: "/p.md", ...gone }),
    "a.md": did({ supersedes: "/m.md", ...gone }),
    "c.md": did({ supersedes: "/a.md" }),
    "d.md": did({ supersedes: "/c.md", amends: "/m.md" }),
  });
  const { commands } = await keeping(dir, "d.md", "a.md");
  expect(commands.at(-2)).toContain("--set supersedes=/p.md");
  expect(commands.at(-2)).not.toContain("amends=");
});

test("a ring that the steps open again is told", async () => {
  const dir = await bundleOf({
    "z.md": { ...BASE, ...fin() },
    "x.md": did({ supersedes: ["/z.md", "/y.md"] }),
    "y.md": did({ supersedes: ["/z.md", "/x.md"] }),
    "a.md": {
      ...BASE,
      ...fin({ revoked: { ...stamp(11), reason: "x" } }),
    },
    "c.md": did({ supersedes: ["/a.md", "/x.md"] }),
  });
  const [found] = (await show(dir, "a.md")).competing;
  expect(found.toKeepNone.reopens).toHaveLength(1);
  expect(found.candidates[0].toKeep.reopens).toEqual(found.toKeepNone.reopens);
});

test("what replaced a candidate since is told of the competition too", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "e.md": did({ supersedes: "/c.md" }),
    "r.md": { type: "Task", title: "r", depends_on: "/a.md" },
  });
  const of = async (path: string) =>
    (await asked(["impact", path, "--bundle", dir])).json.competing;
  expect(await of("e.md")).toHaveLength(1);
  expect(await of("e.md")).toEqual(await of("c.md"));
});

test("progress marks what rests on decisions that compete", async () => {
  const dir = await bundleOf({
    "cr.md": { type: "Change Request", title: "cr" },
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md", derived_from: "/cr.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "r.md": { type: "Task", title: "r", depends_on: "/a.md" },
    "s.md": { type: "Task", title: "s", derived_from: "/cr.md" },
  });
  const at = ["progress", "cr.md", "--bundle", dir];
  const { items } = (await asked(at)).json;
  const marked = items.filter((i: { provisional?: true }) => i.provisional);
  expect(marked.map((i: { path: string }) => i.path)).toEqual(["r.md"]);
  expect(items.map((i: { path: string }) => i.path)).toContain("s.md");
  const { text } = await printed(at);
  expect(text).toContain("where that leads is not settled");
});

test("of a revoked one, those cancelled neither compete nor are revoked", async () => {
  const gone = { revoked: { ...stamp(11), reason: "x" } };
  const dir = await bundleOf({
    "p.md": { ...BASE, ...fin() },
    "a.md": { ...BASE, ...fin(gone) },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": { ...did({ supersedes: ["/a.md", "/p.md"] }), ...off },
    "d.md": { ...did({ supersedes: "/a.md" }), ...off },
  });
  const { competing } = await show(dir, "a.md");
  expect(competing).toHaveLength(1);
  const [{ kind, toKeepNone, candidates }] = competing;
  expect(kind).toBe("replaces-revoked");
  expect(candidates[0].toKeep.revoked).toEqual(["b.md"]);
  expect(toKeepNone).toMatchObject({ problem: null, revoked: ["b.md"] });
  for (const command of toKeepNone.commands) await runs(command);
  expect(await errorsIn(dir)).toEqual([]);
  expect(await phaseIn(dir, "p.md")).toBe("superseded");
});

test("progress does not mark what competes apart from the change", async () => {
  const dir = await bundleOf({
    "cr.md": { type: "Change Request", title: "cr" },
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "s.md": { type: "Task", title: "s", derived_from: "/cr.md" },
    "t.md": { type: "Task", title: "t", depends_on: ["/s.md", "/a.md"] },
  });
  const at = ["progress", "cr.md", "--bundle", dir];
  const { items } = (await asked(at)).json;
  expect(items.map((i: { path: string }) => i.path)).toEqual(["s.md", "t.md"]);
  expect(items.some((i: { provisional?: true }) => i.provisional)).toBe(false);
});

test("progress marks what another candidate would lead to the change", async () => {
  const dir = await bundleOf({
    "cr.md": { type: "Change Request", title: "cr" },
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md", derived_from: "/cr.md" }),
    "s.md": { type: "Task", title: "s", derived_from: "/cr.md" },
    "r.md": { type: "Task", title: "r", depends_on: ["/s.md", "/a.md"] },
  });
  const { items } = (await asked(["progress", "cr.md", "--bundle", dir])).json;
  const marked = items.filter((i: { provisional?: true }) => i.provisional);
  expect(marked.map((i: { path: string }) => i.path)).toEqual(["r.md"]);
});

test("what replaced a cancelled one competes about a revoked one", async () => {
  const one: Docs = {
    "p.md": { ...BASE, ...fin() },
    "a.md": did({
      supersedes: "/p.md",
      revoked: { ...stamp(11), reason: "x" },
    }),
    "c.md": { ...did({ supersedes: "/a.md" }), ...off },
    "e.md": did({ supersedes: "/c.md" }),
  };
  const two: Docs = {
    ...one,
    "b.md": did({ supersedes: "/a.md" }),
    "d.md": { ...did({ supersedes: "/a.md" }), ...off },
    "f.md": did({ supersedes: "/d.md" }),
  };
  for (const [docs, kept] of [
    [one, "e.md"],
    [two, "b.md"],
  ] as const) {
    // p is in effect again beside it.
    const none = await bundleOf(docs);
    const found = (await show(none, "a.md")).competing.at(-1);
    expect(found.kind).toBe("replaces-revoked");
    expect(found.toKeepNone.problem).toBeNull();
    for (const command of found.toKeepNone.commands) await runs(command);
    expect(await errorsIn(none)).toEqual([]);
    for (const p of Object.keys(docs))
      if (p !== "p.md") expect(await phaseIn(none, p)).toBe("revoked");
    // Any of them can be made again, in place of p.
    const dir = await bundleOf(docs);
    const { candidates } = (await show(dir, "a.md")).competing.at(-1);
    const { toKeep } = candidates.find(
      (c: { path: string }) => c.path === kept,
    );
    for (const command of toKeep.commands) {
      await runs(filled(dir, command).replaceAll("decisions/new.md", "new.md"));
    }
    expect(await errorsIn(dir)).toEqual([]);
    expect(await phaseIn(dir, "p.md")).toBe("superseded");
  }
});

test("a revoke that brings a replacement back is not refused for it", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": { ...did({ supersedes: "/a.md" }), ...off },
    "m.md": did({ supersedes: "/c.md" }),
    "x.md": { ...did({ supersedes: "/m.md" }), ...off },
  });
  const by = ["--reason", "x", "--by", "human:sato", "--bundle", dir];
  const { code, json } = await asked(["revoke", "x.md", ...by]);
  expect([code, json.newIssues]).toEqual([0, []]);
  expect(json.confirm.join()).toContain(
    "replaced by b.md and c.md all the same",
  );
});

test("progress marks what would see an amendment within the change", async () => {
  const dir = await bundleOf({
    "cr.md": { type: "Change Request", title: "cr" },
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "m.md": did({ amends: "/c.md", derived_from: "/cr.md" }),
    "s.md": { type: "Task", title: "s", derived_from: "/cr.md" },
    "r.md": { type: "Task", title: "r", depends_on: ["/s.md", "/a.md"] },
  });
  const { items } = (await asked(["progress", "cr.md", "--bundle", dir])).json;
  const marked = items.filter((i: { provisional?: true }) => i.provisional);
  expect(marked.map((i: { path: string }) => i.path)).toEqual(["r.md"]);
});

test("one that a revoke brings back among the candidates is revoked as well", async () => {
  const dir = await bundleOf({
    "p.md": { ...BASE, ...fin() },
    "a.md": did({
      supersedes: "/p.md",
      revoked: { ...stamp(11), reason: "x" },
    }),
    "b.md": did({ supersedes: "/a.md" }),
    "d.md": { ...did({ supersedes: "/a.md" }), ...off },
    "m.md": did({ supersedes: "/d.md" }),
    "x.md": { ...did({ supersedes: ["/b.md", "/m.md"] }), ...off },
  });
  const { toKeepNone } = (await show(dir, "a.md")).competing.at(-1);
  expect(toKeepNone.problem).toBeNull();
  expect([...toKeepNone.revoked].sort()).toEqual([
    "b.md",
    "d.md",
    "m.md",
    "x.md",
  ]);
  for (const command of toKeepNone.commands) await runs(command);
  expect(await errorsIn(dir)).toEqual([]);
  expect(await phaseIn(dir, "p.md")).toBe("fixed");
});

test("what ended with what it amends does not compete", async () => {
  const gone = { revoked: { ...stamp(11), reason: "x" } };
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin(gone) },
    "c.md": { ...did({ supersedes: "/a.md" }), ...off },
    "q.md": { ...BASE, ...fin(gone) },
    "m.md": did({ supersedes: "/c.md", amends: "/q.md" }),
  });
  expect(await phaseIn(dir, "m.md")).toBe("ended");
  expect(competingFor(lifecycle(await loadBundle(dir)))).toEqual([]);
});

test("one cancelled does not compete though its phase cannot be told", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "c.md": { ...did({ supersedes: "/a.md" }), ...off, amended_by: 5 },
  });
  const lc = lifecycle(await loadBundle(dir));
  expect(phaseOf(lc, "c.md").ok).toBe(false);
  expect(competingFor(lc)).toEqual([]);
});

test("two that a revoke brings back among the candidates are revoked too", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "b.md": did({ supersedes: "/a.md" }),
    "d.md": { ...did({ supersedes: "/a.md" }), ...off },
    "e.md": { ...did({ supersedes: "/a.md" }), ...off },
    "m.md": did({ supersedes: "/d.md" }),
    "n.md": did({ supersedes: "/e.md" }),
    "x.md": { ...did({ supersedes: ["/b.md", "/m.md", "/n.md"] }), ...off },
  });
  const [{ toKeepNone }] = (await show(dir, "a.md")).competing;
  expect(toKeepNone.problem).toBeNull();
  expect(toKeepNone.revoked).toHaveLength(6);
  for (const command of toKeepNone.commands) await runs(command);
  expect(await errorsIn(dir)).toEqual([]);
});

test("made again, it replaces what was replaced, not what a rejected one named", async () => {
  const dir = await bundleOf({
    "x.md": { ...BASE, ...fin() },
    "r.md": {
      ...BASE,
      decision_state: "rejected",
      supersedes: "/x.md",
      ...fin({ revoked: { ...stamp(11), reason: "x" } }),
    },
    "a.md": did({ supersedes: "/r.md" }),
  });
  const [{ candidates }] = (await show(dir, "a.md")).competing;
  expect(candidates[0].toKeep.problem).toBeNull();
  expect(candidates[0].toKeep.commands.join("\n")).not.toContain("/x.md");
});

test("what the decision made again leaves competing about a revoked one is told", async () => {
  const gone = { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) };
  const dir = await bundleOf({
    "a.md": gone,
    "w.md": gone,
    "x.md": { ...did({ supersedes: "/w.md" }), ...off },
    "m.md": did({ supersedes: "/x.md" }),
    "b.md": did({ supersedes: ["/a.md", "/m.md"] }),
    "z.md": { ...did({ supersedes: "/b.md" }), ...off },
  });
  const about = (await show(dir, "a.md")).competing.find(
    (c: { of: string }) => c.of === "a.md",
  );
  const { toKeep } = about.candidates[0];
  expect(toKeep.reopens).toMatchObject([
    { kind: "replaces-revoked", of: "w.md" },
  ]);
  for (const command of toKeep.commands) await runs(filled(dir, command));
  expect(
    competingFor(lifecycle(await loadBundle(dir))).map((c) => c.of),
  ).toEqual(["w.md"]);
});

test("one that rests on them is left to a person whichever it was reviewed against", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin() },
    "b.md": did({ supersedes: "/a.md" }),
    "c.md": did({ supersedes: "/a.md" }),
    "r.md": { ...item, depends_on: "/a.md" },
  });
  const at = `--by <you> --bundle ${dir}`;
  await runs(`adaptrace review r.md --ack /a.md ${at}`);
  const { json } = await asked(["assess", "a.md", "--bundle", dir]);
  expect(json.items).toMatchObject([{ path: "r.md", needsReview: false }]);
  expect(json.items[0].askPerson).toContain("b.md and c.md, which compete");
});

test("finalize names none of them as what the draft is to be reviewed against", async () => {
  // About the dependency itself, and about what replaced it.
  for (const [of, more] of [
    ["a.md", {}],
    ["o.md", { "o.md": did({ supersedes: "/a.md" }) }],
  ] as const) {
    const dir = await bundleOf({
      "a.md": { ...BASE, ...fin() },
      ...more,
      "b.md": did({ supersedes: `/${of}` }),
      "c.md": did({ supersedes: `/${of}` }),
      "r.md": { ...BASE, depends_on: "/a.md" },
    });
    // Reviewed before the two came in.
    const before = await bundleOf({
      "a.md": { ...BASE, ...fin() },
      "r.md": { ...BASE, depends_on: "/a.md" },
    });
    await runs(`adaptrace review r.md --by <you> --bundle ${before}`);
    cpSync(join(before, "r.md"), join(dir, "r.md"));
    const args = ["--decision-state", "accepted", "--by", "human:sato"];
    const { json } = await asked([
      "finalize",
      "r.md",
      ...args,
      "--bundle",
      dir,
    ]);
    const [{ code, message }] = json.refused;
    expect(code).toBe("not-reviewed");
    expect(message).toContain(`where a.md leads is not settled`);
    expect(message).toContain(
      `compete about ${of} (see adaptrace show ${of} --bundle ${dir})`,
    );
    expect(message).not.toContain("b.md");
    expect((await show(dir, of)).competing).toHaveLength(1);
  }
});

test("a revoke that leaves one in place of a revoked one says so", async () => {
  const dir = await bundleOf({
    "a.md": { ...BASE, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
    "b.md": { ...did({ supersedes: "/a.md" }), ...off },
    "c.md": did({ supersedes: "/b.md" }),
    "d.md": { ...did({ supersedes: "/c.md" }), ...off },
  });
  const why = ["--reason", "x", "--by", "human:sato", "--bundle", dir];
  const { json } = await asked(["revoke", "d.md", ...why]);
  expect(json.confirm[0]).toContain(
    "a.md was revoked, and is replaced by b.md all the same once this is revoked",
  );
  expect(json.confirm[0]).not.toContain("chosen");
});
