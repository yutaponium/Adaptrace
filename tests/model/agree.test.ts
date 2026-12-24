// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// The functions of src/ give the answers of the model (ADR-140): after every
// step of the use cases and of random walks, also where a command stopped
// before it wrote the copies.
import { expect, test } from "bun:test";
import { type Details, judge, type Operation } from "../../src/checks/actions";
import { formIssues } from "../../src/checks/conformance";
import { withFiles } from "../../src/core/bundle";
import { serializeDocument } from "../../src/core/frontmatter";
import {
  copiesOf,
  destinationOf,
  type Lifecycle,
  phaseOf,
} from "../../src/core/lifecycle";
import { needsReview, reviewStateOf } from "../../src/core/look";
import { fileOf, idOf, Mirror, over } from "./bundle";
import * as M from "./lifecycle";
import { COMMANDS, type Command, TRANSITIONS } from "./transitions";
import { CASES } from "./usecases";
import { walk } from "./walk";

const STATUS = {
  revoked: "revoked",
  superseded: "superseded",
  cancelled: "cancelled",
  "cancelled-draft": "cancelled draft",
  ended: "ended",
} as const;

// What the model says of each document, and what src/ says.
function model(s: M.State, d: M.Doc) {
  const cls = M.classOf(d);
  return {
    status: M.statusOf(s, d),
    class: cls === "living" ? "living" : "record",
    version: cls === "version",
    leads: Object.keys(s.docs).map((t) => M.follow(s, t, d.id)),
    review: M.stale(s, d).sort(),
    unknown: M.unknown(s, d).sort(),
  };
}
function actual(lc: Lifecycle, s: M.State, d: M.Doc) {
  const path = fileOf(d.id);
  const p = phaseOf(lc, path);
  if (!p.ok) return p;
  const targets = (state: string) =>
    reviewStateOf(lc, path)
      .filter((t) => t.state === state)
      .map((t) => idOf(t.target))
      .sort();
  return {
    status: p.reason === undefined ? p.phase : STATUS[p.reason],
    class: p.class,
    version: p.version,
    leads: Object.keys(s.docs).map((t) =>
      idOf(destinationOf(lc, fileOf(t), path)),
    ),
    review: targets("changed"),
    unknown: targets("unknown"),
  };
}
// The first document they differ on, or null.
function differs(lc: Lifecycle, s: M.State) {
  for (const d of Object.values(s.docs)) {
    const [want, got] = [model(s, d), actual(lc, s, d)];
    if (!Bun.deepEquals(want, got)) return { id: d.id, want, got };
  }
  return null;
}

// The bundle written out and read back.
function reread(lc: Lifecycle): Lifecycle {
  const files = [...lc.bundle.concepts].map(([path, c]) => ({
    path,
    text: serializeDocument(c.frontmatter, "text\n"),
  }));
  const read = withFiles(over({}).bundle, files);
  expect(read.invalid).toEqual([]);
  return over(
    Object.fromEntries([...read.concepts].map(([p, c]) => [p, c.frontmatter])),
  );
}

for (const [name, { steps }] of Object.entries(CASES))
  test(`src/ agrees on use case ${name}`, () => {
    const mirror = new Mirror();
    let s: M.State = { docs: {}, clock: 1 };
    for (const [, , run] of steps) {
      const r = run(s);
      if (!r.ok) throw new Error(r.why);
      for (let k = 1; k < r.writes.length; k++) {
        const stopped = M.apply(s, r, k);
        expect(differs(mirror.fork().next(stopped), stopped)).toBeNull();
      }
      s = M.apply(s, r);
      const lc = mirror.next(s);
      expect(differs(lc, s)).toBeNull();
      expect(differs(reread(lc), s)).toBeNull();
    }
  });

// Each walk begins anew; walk() calls back after every command.
function walks(
  n: number,
  each: (lc: Lifecycle, s: M.State) => void,
  first = 1,
) {
  let states = 0;
  for (let i = first; i < first + n; i++) {
    const mirror = new Mirror();
    const violation = walk(i, 25, (s) => {
      states++;
      each(mirror.next(s), s);
    });
    expect(violation).toBeNull();
  }
  return states;
}

test("src/ agrees after every step of 1200 random walks", () => {
  const met = new Set<string>();
  const states = walks(1200, (lc, s) => {
    const d = differs(lc, s);
    if (d) expect(d).toBeNull();
    for (const x of Object.values(s.docs)) {
      met.add(M.statusOf(s, x));
      if (x.generated === null) met.add("no version");
      if (x.old) met.add("old hash");
      if (M.stale(s, x).length > 0) met.add("to review");
      // The copy is wrong only where a command stopped before it.
      const kept = x.deprecated && x.copyOf === null;
      const by = kept ? null : (M.replacedBy(s, x.id)?.id ?? null);
      if (kept && M.replacedBy(s, x.id)) met.add("cancelled and replaced");
      if ((x.finalized?.supersedes.length ?? 0) > 1) met.add("two in one");
      const copies = copiesOf(lc, fileOf(x.id));
      const wrong =
        copies.ok && copies.differences.some((c) => c.key === "superseded_by");
      if (wrong) met.add("stopped");
      if (wrong !== (x.copyOf !== by))
        throw new Error(`the copy in ${x.id} is misjudged`);
    }
  });
  expect(states).toBeGreaterThan(20_000);
  // The walks reached what there is to compare.
  expect([...met].sort()).toEqual(
    [
      ...["draft", "updating", "fixed", "cancelled draft", "cancelled"],
      ...["superseded", "revoked", "ended"],
      ...["cancelled and replaced", "two in one"],
      ...["no version", "to review", "stopped", "old hash"],
    ].sort(),
  );
}, 60_000);

// Whatever a command changed, asking from the documents it wrote lists all
// that have to be reviewed because of it.
test("a review from the documents written reaches all it made stale", () => {
  let made = 0;
  let was: M.State = { docs: {}, clock: 0 };
  walks(1500, (lc, s) => {
    if (s.clock < was.clock) was = { docs: {}, clock: 0 };
    const [before, now] = [was, s];
    was = s;
    const written = Object.values(now.docs).filter(
      (d) => !Bun.deepEquals(d, before.docs[d.id]),
    );
    const stale = Object.values(now.docs).filter((d) => {
      const old = before.docs[d.id];
      if (!old || written.includes(d) || M.phase(now, d) === "retired")
        return false;
      const known = M.stale(before, old);
      return M.stale(now, d).some((t) => !known.includes(t));
    });
    if (stale.length === 0) return;
    made++;
    const found = new Set(
      written.flatMap((d) =>
        needsReview(lc, fileOf(d.id)).map((r) => idOf(r.path)),
      ),
    );
    const missed = stale.map((d) => d.id).filter((id) => !found.has(id));
    if (missed.length > 0)
      throw new Error(
        `${missed} not reached from ${written.map((d) => d.id)}: ${JSON.stringify(now.docs)}`,
      );
  });
  expect(made).toBeGreaterThan(1000);
}, 60_000);

// Combinations no command makes, written by hand or merged: any document may
// replace or amend any other, but for a ring of amendments, which the model
// does not end.
test("src/ agrees on 4000 bundles written by hand, before and after a change", () => {
  let seed = Number(process.env.WALK_SEED ?? 11);
  const below = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % n;
  };
  const names = ["a", "b", "c", "d", "e"];
  const write = (s: M.State, i: number) => {
    const id = names[i]!;
    const d = M.blank(id, below(3) === 0 ? "memo" : "decision", 1 + below(3));
    const others = names.filter((n) => n !== id);
    const any = () => others[below(others.length)]!;
    if (below(5) === 0) d.generated = null;
    if (below(5) === 0) d.deprecated = true;
    if (below(2) === 0) d.deps = [any()];
    if (below(2) === 0) d.supersedes = [...new Set([any(), any()])];
    if (i > 0 && below(2) === 0) d.amends = names[below(i)]!;
    if (below(5) > 0) {
      const result = below(6) === 0 ? "rejected" : "accepted";
      const held = result === "accepted";
      d.finalized = {
        at: 1,
        result,
        revoked: below(6) === 0,
        supersedes: held ? d.supersedes : [],
        amends: held ? d.amends : null,
        members: {},
      };
    }
    s.docs[id] = d;
  };
  let changed = 0;
  for (let n = 0; n < 4000; n++) {
    const s: M.State = { docs: {}, clock: 9 };
    for (const i of names.keys()) write(s, i);
    const mirror = new Mirror();
    mirror.next(s);
    // All reviewed as they are, then one of them written anew.
    const read = structuredClone(s);
    for (const d of Object.values(read.docs)) M.readNow(read, d);
    const first = differs(mirror.next(read), read);
    if (first) expect(first).toBeNull();
    const after = structuredClone(read);
    const i = below(names.length);
    const { seen, generated } = after.docs[names[i]!]!;
    write(after, i);
    // It was reviewed or not as before; only what others see of it changes.
    const own = after.docs[names[i]!]!;
    own.seen = seen;
    if ((own.generated === null) !== (generated === null))
      own.generated = generated;
    // One of them comes from a branch with the hash of an earlier format.
    const old = after.docs[names[below(names.length)]!]!;
    old.old = old.generated !== null && below(4) === 0;
    const then = differs(mirror.next(after), after);
    if (then) throw new Error(JSON.stringify([then, read.docs, after.docs]));
    if (Object.values(after.docs).some((d) => M.stale(after, d).length > 0))
      changed++;
  }
  expect(changed).toBeGreaterThan(1500);
}, 60_000);

// The commands of the model's table, as operations. Left out: `snapshot`, which
// there makes a version again and is no operation on one document here.
const OPS: Partial<Record<Command, [Operation, Details[Operation]?]>> = {
  review: ["review", {}],
  "review --meaning-changed": ["review", { meaningChanged: true }],
  "link --add": ["link-add", { key: "depends_on", target: "/new.md" }],
  "link --remove": ["link-remove", { key: "depends_on", target: "/new.md" }],
  "set status=deprecated": ["cancel"],
  "set status=draft": ["reopen-draft"],
  "set --unset status": ["unset-status"],
  finalize: ["finalize"],
  revoke: ["revoke"],
};
test("src/ allows what the model does, in every state met", () => {
  expect(COMMANDS.filter((c) => !OPS[c])).toEqual(["snapshot"]);
  const met = new Set<string>();
  const verdicts = new Set<string>();
  const check = (at: unknown, want: boolean, got: string) => {
    if (want !== (got !== "refused"))
      throw new Error(JSON.stringify([at, want, got]));
  };
  let states = 0;
  walks(150, (lc, s) => {
    // Every pair of documents, in one state of three: that is slow.
    const pairs = states++ % 3 === 0;
    for (const d of Object.values(s.docs)) {
      // The phase allows it; the entry check of the records does not.
      const [issue] = formIssues(lc.bundle, [fileOf(d.id)], {
        errors: false,
        migrated: true,
      });
      check([d.id, "old", s], !d.old, issue ? "refused" : "allowed");
      if (d.old) continue;
      const [cls, status, path] = [
        M.classOf(d),
        M.statusOf(s, d),
        fileOf(d.id),
      ];
      const may = (op: Operation, details?: unknown) => {
        const j = judge(lc, path, op, details as never);
        verdicts.add(j.refusal?.code ?? j.verdict);
        return j.verdict;
      };
      const row = TRANSITIONS[cls][status] ?? {};
      if (!met.has(`${cls} ${status}`))
        for (const command of COMMANDS) {
          const [op, details] = OPS[command] ?? [];
          if (op === undefined) continue;
          // ADR-134 lets what a fixed document rested on be added later; the
          // model has no dates and refuses it.
          if (op === "link-add" && status === "fixed") continue;
          // A cycle is no matter of the state: compared below.
          if (op === "reopen-draft" || op === "unset-status") continue;
          // One the model takes, so that the state alone decides.
          const other = Object.keys(s.docs).find(
            (t) => t !== d.id && M.link(s, d.id, t).ok,
          );
          if (op === "link-add" && row[command] && other === undefined)
            continue;
          const given = op.startsWith("link")
            ? { key: "depends_on", target: `/${fileOf(other ?? d.id)}` }
            : details;
          check(
            [cls, status, command],
            row[command] !== undefined,
            may(op, given),
          );
        }
      met.add(`${cls} ${status}`);
      check(
        [d.id, "draft", s],
        M.setStatus(s, d.id, "draft").ok,
        may("reopen-draft"),
      );
      // A status left as a copy of a replacement that was revoked says
      // nothing, and may go: the model knows only one that says something.
      if (status !== "fixed" || !d.deprecated)
        check(
          [d.id, "unset", s],
          M.setStatus(s, d.id, null).ok,
          may("unset-status"),
        );
      if (status === "fixed" || !pairs) continue;
      for (const t of Object.keys(s.docs)) {
        const given = { key: "depends_on", target: `/${fileOf(t)}` };
        if (t !== d.id)
          check(
            [d.id, "link", t, s],
            M.link(s, d.id, t).ok,
            may("link-add", given),
          );
      }
    }
  });
  const every = Object.entries(TRANSITIONS).flatMap(([cls, rows]) =>
    Object.keys(rows).map((status) => `${cls} ${status}`),
  );
  expect([...met].sort()).toEqual(every.sort());
  expect(verdicts.has("dependency-cycle")).toBe(true);
}, 60_000);

// A comparison that notices nothing proves nothing: one change in the
// documents of a state, and the answers no longer agree.
const OLD = { by: "human:sato", at: "2000-01-01T00:00:00Z" };
const CHANGES: Record<string, (fm: Record<string, unknown>) => boolean> = {
  "a cancellation is lost": (fm) =>
    fm.status === "deprecated" && !fm.superseded_by && delete fm.status,
  "a finalize is lost": (fm) => "finalized" in fm && delete fm.finalized,
  "a revocation is lost": (fm) => drop(fm.finalized, "revoked"),
  "a replacement is lost": (fm) => drop(fm.finalized, "supersedes"),
  "an amendment is lost": (fm) => drop(fm.finalized, "amends"),
  "a copy counts as a cancellation": (fm) =>
    "superseded_by" in fm && delete fm.superseded_by,
  "a version is no version": (fm) => "snapshot" in fm && delete fm.snapshot,
  "what was seen is lost": (fm) =>
    "dependency_versions" in fm && delete fm.dependency_versions,
  "a change of meaning is lost": (fm) => replace(fm, "generated", OLD),
};
function replace(fm: Record<string, unknown>, key: string, value: unknown) {
  if (!(key in fm)) return false;
  fm[key] = value;
  return true;
}
function drop(of: unknown, key: string): boolean {
  const r = of as Record<string, unknown> | undefined;
  return r !== undefined && key in r && delete r[key];
}

for (const [name, change] of Object.entries(CHANGES))
  test(`the comparison notices when ${name}`, () => {
    let noticed = false;
    for (let from = 1; from <= 300 && !noticed; from += 20)
      walks(
        20,
        (lc, s) => {
          if (noticed) return;
          for (const [path, c] of lc.bundle.concepts) {
            const fm = structuredClone(c.frontmatter);
            if (!change(fm)) continue;
            const docs = Object.fromEntries(
              [...lc.bundle.concepts].map(([p, x]) => [p, x.frontmatter]),
            );
            noticed = differs(over({ ...docs, [path]: fm }), s) !== null;
            if (noticed) return;
          }
        },
        from,
      );
    expect(noticed).toBe(true);
  });
