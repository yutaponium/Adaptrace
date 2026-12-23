// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// The functions of src/ give the answers of the model (ADR-140): after every
// step of the use cases and of random walks, also where a command stopped
// before it wrote the copies.
import { expect, test } from "bun:test";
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
  };
}
function actual(lc: Lifecycle, s: M.State, d: M.Doc) {
  const path = fileOf(d.id);
  const p = phaseOf(lc, path);
  if (!p.ok) return p;
  return {
    status: p.reason === undefined ? p.phase : STATUS[p.reason],
    class: p.class,
    version: p.version,
    leads: Object.keys(s.docs).map((t) =>
      idOf(destinationOf(lc, fileOf(t), path)),
    ),
    review: reviewStateOf(lc, path)
      .filter((t) => t.state === "changed")
      .map((t) => idOf(t.target))
      .sort(),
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
      ...["no version", "to review", "stopped"],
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
