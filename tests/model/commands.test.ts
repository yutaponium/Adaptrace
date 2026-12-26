// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// The commands that write do to the documents what the model says (ADR-140,
// SC-005): from the states of random walks written out with real hashes, the
// plan of review, link, set, decide, finalize and
// revoke is made, and the bundle it leaves is compared with the state the model comes to.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Failure, refusalsOf } from "../../src/checks/refusal";
import { type Bundle, withFiles } from "../../src/core/bundle";
import { serializeDocument } from "../../src/core/frontmatter";
import { HASH_METHOD, V1 } from "../../src/core/hash";
import { type Lifecycle, lifecycle } from "../../src/core/lifecycle";
import type { LookEntry } from "../../src/core/look";
import { decisionsOf } from "../../src/core/state";
import { ownOf, SEEN_KEY } from "../../src/core/version";
import { planDecide } from "../../src/records/decide";
import { planFinalize } from "../../src/records/finalize";
import { planLink } from "../../src/records/link";
import { planReview } from "../../src/records/review";
import { planRevoke } from "../../src/records/revoke";
import { planSet } from "../../src/records/set";
import { baselined } from "../hashed";
import { differs } from "./agree";
import { atOf, fileOf, Mirror, over } from "./bundle";
import * as M from "./lifecycle";
import { walk } from "./walk";

const root = mkdtempSync(join(tmpdir(), "adaptrace-model-"));
writeFileSync(join(root, "adaptrace.yml"), "format: 3\ntimezone: UTC\n");
afterAll(() => rmSync(root, { recursive: true, force: true }));

interface Written {
  bundle: Bundle;
  read: (path: string) => string;
}

// The state as documents a command takes: with the hash of what they hold, or
// of what they held when they were edited by hand since.
function written(lc: Lifecycle, s: M.State): Written {
  const files = Object.values(s.docs).map((d) => {
    const path = fileOf(d.id);
    const fm = structuredClone(lc.bundle.concepts.get(path)!.frontmatter);
    const text = () => serializeDocument(fm, `\nBody ${d.recorded}.\n`);
    if (fm.content_sha256 === undefined) return { path, text: text() };
    delete fm.content_sha256;
    const read = (t: string) =>
      withFiles(over({}).bundle, [{ path, text: t }]).concepts.get(path)!
        .frontmatter;
    // Each entry was written for the content as it is recorded.
    const own = ownOf(read(baselined(text(), path, HASH_METHOD)));
    for (const e of Object.values(
      (fm[SEEN_KEY] ?? {}) as Record<string, LookEntry>,
    ))
      if (own !== null && e.of !== undefined) e.of = own;
    const hashed = baselined(text(), path, d.old ? V1 : HASH_METHOD);
    return {
      path,
      text: hashed.replace(`Body ${d.recorded}.`, `Body ${d.body}.`),
    };
  });
  const texts = new Map(files.map((f) => [f.path, f.text]));
  return {
    bundle: withFiles({ ...over({}).bundle, root }, files),
    read: (path) => texts.get(path)!,
  };
}

// Refusals of what the model does not hold: that a command has something to
// do, that a change without a record is recorded first, and that a dependency is
// not added on what is retired.
const OTHER = [
  "deprecated-target",
  "meaning-unchanged",
  "dependency-exists",
  "no-such-dependency",
  "no-such-key",
  "no-content-record",
  "review-without-record",
  "unrecorded-change",
];

type Planned =
  | { path: string; text: string; copies?: { path: string; text: string }[] }
  | Failure;
interface Run {
  name: string;
  plan: Planned;
  model: M.Result;
}
// Of a document that is no version, which a later command takes back.
const revoke = ({ bundle, read }: Written, s: M.State, d: M.Doc): Run => ({
  name: `revoke ${d.id}`,
  plan: planRevoke(
    bundle,
    fileOf(d.id),
    read,
    { by: "human:sato", at: atOf(s.clock) },
    { reason: "x", given: true },
  ),
  model: M.revoke(s, d.id),
});
function runs({ bundle, read }: Written, s: M.State, d: M.Doc): Run[] {
  const path = fileOf(d.id);
  const now = { by: "human:sato", at: atOf(s.clock) };
  // The person looked at every dependency that changed.
  const ack = M.stale(s, d).map(fileOf);
  const review = (changed: boolean): Run => ({
    name: `review ${changed}`,
    plan: planReview(bundle, path, [], read, now, {
      changed,
      ack,
      given: true,
    }),
    model: M.review(s, d.id, changed),
  });
  // A draft is still being written, so link gives it a new version (ADR-093);
  // the model, which does not tell why a version is new, leaves it.
  const asDraft = (r: M.Result): M.Result => {
    if (r.ok && M.phase(s, d) === "draft")
      for (const [, x] of r.writes) {
        x.generated = s.clock;
        // The first record of a document tells what it was written against.
        if (d.generated === null) M.readNow(s, x);
      }
    return r;
  };
  const link = (t: string, remove: boolean): Run => {
    const one = [{ key: "depends_on", value: `/${fileOf(t)}` }];
    const [add, out] = remove ? [[], one] : [one, []];
    return {
      name: `link ${remove ? "--remove" : "--add"} ${t}`,
      plan: planLink(bundle, path, add, out, read, now, { given: true }),
      model: asDraft(M.link(s, d.id, t, remove)),
    };
  };
  const status = (to: "deprecated" | "draft" | null): Run => ({
    name: `status ${to}`,
    plan: planSet(bundle, path, read, now, {
      set: to === null ? {} : { status: to },
      unset: to === null ? ["status"] : [],
      given: true,
    }),
    model: M.setStatus(s, d.id, to),
  });
  const decide = (state: "approved" | "rejected"): Run => ({
    name: `decide ${state}`,
    plan: planDecide(bundle, path, read, now, { state, given: true }),
    model: M.decide(s, d.id, state),
  });
  // Only a decision is rejected; a version is finalized by a later command.
  const type = bundle.concepts.get(path)!.frontmatter.type;
  const decision = type === "Decision" || type === "Approval";
  const finalize = (state: "accepted" | "rejected"): Run => ({
    name: `finalize ${state}`,
    plan: planFinalize(bundle, path, read, now, {
      ...(decision ? { state } : {}),
      given: true,
    }),
    model: M.finalize(s, d.id, state),
  });
  const others = Object.keys(s.docs).filter((t) => t !== d.id);
  const fixed = M.phase(s, d) === "fixed";
  return [
    review(false),
    review(true),
    // ADR-134 lets what a fixed document rested on be added later; the model
    // has no dates and refuses it.
    ...(fixed ? [] : others.map((t) => link(t, false))),
    ...d.deps.map((t) => link(t, true)),
    status("deprecated"),
    status("draft"),
    decide("approved"),
    decide("rejected"),
    ...(d.kind === "version" ? [] : [finalize("accepted")]),
    ...(decision && d.kind !== "version" ? [finalize("rejected")] : []),
    // A status left as a copy says nothing, and may go.
    ...(fixed && d.deprecated ? [] : [status(null)]),
  ];
}

test("review, link, set, decide, finalize and revoke do what the model says", () => {
  const done = new Map<string, number>();
  const refused = new Map<string, number>();
  const count = (of: Map<string, number>, key: string) =>
    of.set(key, (of.get(key) ?? 0) + 1);
  let states = 0;
  for (let i = 1; i <= 120; i++) {
    const mirror = new Mirror();
    const violation = walk(i, 25, (s) => {
      const lc = mirror.next(s);
      // One state in five, and one document of it: each is written out.
      if (states++ % 5 !== 0) return;
      const files = written(lc, s);
      const { bundle } = files;
      expect(bundle.invalid).toEqual([]);
      const docs = Object.values(s.docs);
      const d = docs[states % docs.length]!;
      // Few are finalized, so each of those is revoked.
      const settled = docs.filter((x) => x.finalized && x.kind !== "version");
      const every = [
        ...runs(files, s, d),
        ...settled.map((x) => revoke(files, s, x)),
      ];
      for (const { name, plan, model } of every) {
        const told = () =>
          JSON.stringify([name, d.id, plan, model.ok || model.why, s]);
        const command = name.split(" ")[0]!;
        if ("error" in plan) {
          const code = refusalsOf(plan)[0]?.code ?? "usage";
          count(refused, code);
          if (model.ok && !OTHER.includes(code)) throw new Error(told());
          continue;
        }
        if (!model.ok) throw new Error(told());
        count(done, command);
        const then = M.apply(s, model);
        const after = lifecycle(
          withFiles(bundle, [plan, ...(plan.copies ?? [])]),
        );
        const wrong = differs(after, then);
        if (wrong) throw new Error(`${JSON.stringify(wrong)} ${told()}`);
        if (command === "decide") {
          const fm = after.bundle.concepts.get(fileOf(d.id))!.frontmatter;
          const decided = then.docs[d.id]!.decisions.at(-1);
          expect([fm.decision_state, decisionsOf(fm)?.at(-1)?.state]).toEqual([
            decided,
            decided,
          ]);
        }
      }
    });
    expect(violation).toBeNull();
  }
  for (const command of ["review", "link", "status"]) {
    expect(done.get(command) ?? 0).toBeGreaterThan(100);
  }
  expect(done.get("finalize") ?? 0).toBeGreaterThan(30);
  expect(done.get("revoke") ?? 0).toBeGreaterThan(30);
  // Few of the documents are change requests.
  expect(done.get("decide") ?? 0).toBeGreaterThan(30);
  expect([...refused.keys()]).toContain("dependency-cycle");
  expect([...refused.keys()]).toContain("older-hash-method");
}, 60_000);
