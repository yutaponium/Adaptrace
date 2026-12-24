// biome-ignore-all lint/style/noNonNullAssertion: the ids come from the state itself
// Turns a state of the model into a bundle, so that the functions of src/ can
// be asked about it (agree.test.ts). The other way round, src/ never reads the
// model (ADR-140).
import type { Bundle, Concept } from "../../src/core/bundle";
import {
  DEFAULT_DECISION_STATES,
  DEFAULT_RECORD_TYPES,
} from "../../src/core/config";
import type { Frontmatter } from "../../src/core/frontmatter";
import { type Lifecycle, lifecycleOf } from "../../src/core/lifecycle";
import { entryOf, type LookEntry, lookOf } from "../../src/core/look";
import { ownOf } from "../../src/core/version";
import * as M from "./lifecycle";

export const fileOf = (id: string) => `${id}.md`;
export const idOf = (path: string) => path.replace(/\.md$/, "");
const pathOf = (id: string) => `/${fileOf(id)}`;
// Several as a list, one as it is.
const pathsOf = (ids: string[]) =>
  ids.length > 1 ? ids.map(pathOf) : pathOf(ids[0]!);
export const atOf = (clock: number) => new Date(clock * 1000).toISOString();
const by = (clock: number) => ({ by: "human:sato", at: atOf(clock) });

const TYPES: Record<M.Kind, string> = {
  item: "Requirement",
  work: "Task",
  decision: "Decision",
  memo: "Agreement",
  cr: "Change Request",
  version: "Requirements Specification",
};
// The model lets any record but a version be rejected; the documents only
// decisions and approvals (ADR-136). So a rejected memo is an approval.
const typeOf = (d: M.Doc) =>
  d.kind === "memo" && d.finalized?.result === "rejected"
    ? "Approval"
    : TYPES[d.kind];

// The model compares the content itself, and the documents by a hash: what is
// recorded never differs here, so one hash does for all.
const DIGEST = "0123abcd".repeat(8);

type Entries = Record<string, LookEntry>;

function frontmatterOf(d: M.Doc, seen: Entries): Frontmatter {
  const f = d.finalized;
  const fm: Frontmatter = { type: typeOf(d), title: d.id };
  if (d.deprecated) fm.status = "deprecated";
  else if (d.statusDraft) fm.status = "draft";
  if (d.copyOf) fm.superseded_by = pathOf(d.copyOf);
  if (d.deps.length > 0) fm.depends_on = d.deps.map(pathOf);
  if (d.changes.length > 0) fm.changes = d.changes.map(pathOf);
  if (d.supersedes.length > 0) fm.supersedes = pathsOf(d.supersedes);
  if (d.amends) fm.amends = pathOf(d.amends);
  if (d.kind === "cr" && d.decisions.length > 0)
    fm.decision_state = d.decisions.at(-1);
  if (f && (d.kind === "decision" || typeOf(d) === "Approval"))
    fm.decision_state = f.result;
  if (d.work) fm.work_state = d.work;
  if (d.snapshot)
    fm.snapshot = { version: d.id, of: "/", ...by(d.snapshot.at) };
  if (f)
    fm.finalized = {
      ...by(f.at),
      ...(f.supersedes.length > 0 ? { supersedes: pathsOf(f.supersedes) } : {}),
      ...(f.amends ? { amends: pathOf(f.amends) } : {}),
      ...(f.revoked ? { revoked: { ...by(f.at), reason: "a mistake" } } : {}),
    };
  if (d.generated !== null) {
    fm.generated = by(d.generated);
    const hash = `${d.old ? "v1" : "v2"}:${DIGEST}`;
    fm.content_sha256 = { frontmatter: hash, body: hash };
  }
  if (Object.keys(seen).length > 0) fm.dependency_versions = seen;
  return fm;
}

// The documents of a state, and dependency_versions as src/ would have
// written it: an entry is made on the step that changes `seen` in the model,
// and kept until the next, so both sides compare the same two moments.
export class Mirror {
  private seen: Record<string, Entries> = {};
  private was: M.State = { docs: {}, clock: 0 };

  // One that goes on from here by itself, for a command that stops half way.
  fork(): Mirror {
    const m = new Mirror();
    m.seen = this.seen;
    m.was = this.was;
    return m;
  }

  next(s: M.State): Lifecycle {
    const before = lifecycle(s, {});
    const next: Record<string, Entries> = {};
    for (const d of Object.values(s.docs)) {
      const entries: Entries = {};
      for (const [t, value] of Object.entries(d.seen)) {
        const key = pathOf(t);
        if (this.was.docs[d.id]?.seen[t] === value) {
          const kept = this.seen[d.id]?.[key];
          if (kept) entries[key] = kept;
          continue;
        }
        // A version keeps how the one before it looked, to anyone.
        const viewer = M.reviewed(s, d).includes(t) ? fileOf(d.id) : undefined;
        const told = lookOf(before, fileOf(t), viewer, d.deps.includes(t));
        if (!told.ok) throw new Error(told.problem.message);
        const own = ownOf(
          before.bundle.concepts.get(fileOf(d.id))!.frontmatter,
        );
        const entry = entryOf(told.look, own);
        if (entry) entries[key] = entry;
      }
      next[d.id] = entries;
    }
    this.seen = next;
    this.was = s;
    return lifecycle(s, next);
  }
}

function lifecycle(s: M.State, seen: Record<string, Entries>): Lifecycle {
  return over(
    Object.fromEntries(
      Object.values(s.docs).map((d) => [
        fileOf(d.id),
        frontmatterOf(d, seen[d.id] ?? {}),
      ]),
    ),
  );
}

// A bundle of documents with these frontmatters, with the default settings.
// Those in `unreadable` have a frontmatter that does not read.
export function over(
  docs: Record<string, Frontmatter>,
  unreadable: string[] = [],
): Lifecycle {
  const concepts = new Map<string, Concept>(
    Object.entries(docs).map(([path, frontmatter]) => [
      path,
      {
        path,
        id: idOf(path),
        frontmatter,
        frontmatterLines: [],
        body: "",
        links: [],
      },
    ]),
  );
  const bundle: Bundle = {
    root: "/nowhere",
    concepts,
    reserved: [],
    invalid: unreadable.map((path) => ({ path, message: "broken" })),
    files: new Set([...concepts.keys(), ...unreadable]),
    texts: new Map(),
  };
  return lifecycleOf(
    bundle,
    { ok: true, value: new Set(DEFAULT_RECORD_TYPES) },
    { ok: true, value: new Map(Object.entries(DEFAULT_DECISION_STATES)) },
  );
}
