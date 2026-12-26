// The phase of a document, and where a dependency on it leads (ADR-134,
// docs/spec/lifecycle.md). Worked out from the documents and never stored:
// what a document replaces or amends is written in that document alone, in
// its finalized, so everything here is read from there. The copies left in
// the old document (superseded_by, amended_by, and the status beside
// superseded_by) decide nothing, but show what a document that does not read
// may have done. No date is compared and nothing is written.
import { posix } from "node:path";
import type { Bundle, Concept } from "./bundle";
import {
  CONFIG_FILE,
  type DecisionOutcome,
  readDecisionStates,
  readRecordTypes,
  type Setting,
} from "./config";
import { comments, parseDocument, safeEdit } from "./frontmatter";
import { dependencyTargets, type Edge, type Graph } from "./graph";
import { HASH_METHOD, type HashMethod } from "./hash";
import { pathTo, resolvePath } from "./links";
import { RESERVED_FILENAMES } from "./schema";
import { timeOf } from "./stamps";
import { outcomeOf } from "./state";

export type Phase = "draft" | "updating" | "fixed" | "retired";
export type RetiredReason =
  "revoked" | "superseded" | "cancelled" | "cancelled-draft" | "ended";
export type Standing = "live" | "rejected" | "retired";

// Why something cannot be told. The codes are those of a refusal for the
// same cause (checks/refusal.ts). `path` is the file to fix.
export interface Problem {
  code:
    | "record-to-fix"
    | "unreadable-frontmatter"
    | "invalid-config"
    | "older-hash-method";
  path: string;
  message: string;
}
export type Told<T> = ({ ok: true } & T) | { ok: false; problem: Problem };

export interface PhaseOf {
  phase: Phase;
  // Only of a retired one.
  reason?: RetiredReason;
  class: "living" | "record";
  // Made by snapshot from other documents.
  version: boolean;
}

// What a document's own frontmatter tells, read once.
interface Facts {
  record: boolean;
  version: boolean;
  finalized: boolean;
  revoked: boolean;
  // By a person: a status beside superseded_by is only a copy.
  cancelled: boolean;
  draft: boolean;
  rejected: boolean;
  // What it puts in effect, when it does.
  supersedes: string[];
  amends: string | null;
}

// A bundle with what the documents did to each other, for one run. Made
// anew after a change of the bundle.
export interface Lifecycle {
  readonly bundle: Bundle;
  readonly facts: ReadonlyMap<string, Facts>;
  // The documents that replaced or amended one, in effect, by path.
  readonly replacers: ReadonlyMap<string, readonly string[]>;
  readonly amenders: ReadonlyMap<string, readonly string[]>;
  // The same with those whose finalized does so no more, or does not read:
  // what a revoked one did is still a reason to look again.
  readonly everReplacers: ReadonlyMap<string, readonly string[]>;
  readonly everAmenders: ReadonlyMap<string, readonly string[]>;
  // Whether the settings read. If not, nothing is told of any document.
  readonly settled: boolean;
  // Those nothing is told of, with why.
  readonly problems: ReadonlyMap<string, Problem>;
  // The method content_sha256 is read by: a document with another one has no
  // version.
  readonly method: HashMethod;
}

// By code unit, on every machine alike.
const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const isMapping = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  isMapping(v) &&
  typeof v.by === "string" &&
  v.by.trim() !== "" &&
  !Number.isNaN(timeOf(v.at));

// The document a path written in `from` names, or null: the one place where
// paths are compared (a later version follows `moved` here). A file whose
// frontmatter does not read is a document too.
export function documentAt(
  bundle: Bundle,
  value: string,
  from: string,
): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null ? null : fileAt(bundle, resolved);
}

// The document a person names from the bundle root, as link does: "/d/a.md",
// "d/a.md" or "d/a". Not a link, so a # or a % is a part of the name.
export function documentNamed(bundle: Bundle, value: string): string | null {
  return fileAt(bundle, posix.normalize(value.trim().replace(/^\/+/, "")));
}

function fileAt(bundle: Bundle, path: string): string | null {
  const names = [path, `${path}.md`];
  return (
    names.find((p) => bundle.concepts.has(p)) ??
    names.find((p) => isUnreadable(bundle, p)) ??
    null
  );
}

function isUnreadable(bundle: Bundle, path: string): boolean {
  return (
    !(RESERVED_FILENAMES as readonly string[]).includes(posix.basename(path)) &&
    bundle.invalid.some((e) => e.path === path)
  );
}

// The documents a dependency key names, as they are written: no repeats, in
// order of path, and not the document itself.
export function targetsOf(
  bundle: Bundle,
  concept: Pick<Concept, "path" | "frontmatter">,
  key: string,
): string[] {
  const out = new Set<string>();
  for (const t of dependencyTargets(concept.frontmatter[key]) ?? []) {
    const at = documentAt(bundle, t, concept.path);
    if (at !== null && at !== concept.path) out.add(at);
  }
  return [...out].sort(byPath);
}

const isPath = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

// What is wrong with a finalized, or null. Several documents can be made into
// one, but a version follows one version, and what amends two would mean when
// one of them ends is not decided (ADR-143).
function finalizedProblem(value: unknown, version: boolean): string | null {
  if (!isRecord(value)) {
    return "finalized is not a mapping with by, and at with a time and a UTC offset";
  }
  const { supersedes, amends } = value;
  if (amends !== undefined && !isPath(amends)) {
    return "finalized.amends is not the path of one document";
  }
  if (supersedes !== undefined && !isPath(supersedes)) {
    if (version) return "finalized.supersedes is not the path of one version";
    if (
      !Array.isArray(supersedes) ||
      supersedes.length === 0 ||
      !supersedes.every(isPath)
    ) {
      return "finalized.supersedes is not a path or a list of paths";
    }
  }
  if (value.revoked !== undefined && !isRecord(value.revoked)) {
    return "finalized.revoked is not a mapping with by, and at with a time and a UTC offset";
  }
  return null;
}

// What is wrong with the copies, or null. In a document that is not finalized,
// a draft too, nothing writes them, so what a person meant by one is not
// guessed (ADR-145).
function copyProblem(
  fm: Record<string, unknown>,
  settled: boolean,
): string | null {
  const { superseded_by, amended_by } = fm;
  const has = (v: unknown) => v !== undefined && v !== null;
  if (!settled) {
    const key = has(superseded_by) ? "superseded_by" : "amended_by";
    return has(superseded_by) || has(amended_by)
      ? `${key} is only for a document that is finalized; to retire this one, leave status: deprecated alone`
      : null;
  }
  if (has(superseded_by) && !isPath(superseded_by)) {
    return "superseded_by is not the path of one document";
  }
  return has(amended_by) && ![amended_by].flat().every(isPath)
    ? "amended_by is not a path or a list of paths"
    : null;
}

// Settings as readRecordTypes and readDecisionStates (config.ts) read them.
export function lifecycleOf(
  bundle: Bundle,
  recordTypes: Setting<ReadonlySet<string>>,
  decisionStates: Setting<ReadonlyMap<string, DecisionOutcome>>,
  method = HASH_METHOD,
): Lifecycle {
  const facts = new Map<string, Facts>();
  const problems = new Map<string, Problem>();
  const replacers = new Map<string, string[]>();
  const amenders = new Map<string, string[]>();
  const everReplacers = new Map<string, string[]>();
  const everAmenders = new Map<string, string[]>();
  const lc = {
    bundle,
    facts,
    replacers,
    amenders,
    everReplacers,
    everAmenders,
    settled: recordTypes.ok && decisionStates.ok,
    problems,
    method,
  };
  const paths = [...bundle.concepts.keys()].sort(byPath);

  for (const e of bundle.invalid) {
    if (!isUnreadable(bundle, e.path)) continue;
    problems.set(e.path, {
      code: "unreadable-frontmatter",
      path: e.path,
      message: `the frontmatter of ${e.path} cannot be read: ${e.message}`,
    });
  }
  // Not one document is told by the defaults instead: one that has to be
  // finalized could pass for one that may be edited.
  const unread = [recordTypes, decisionStates].find((s) => !s.ok);
  if (!recordTypes.ok || !decisionStates.ok) {
    const problem: Problem = {
      code: "invalid-config",
      path: CONFIG_FILE,
      message: unread?.ok === false ? unread.message : "",
    };
    for (const path of paths) problems.set(path, problem);
    return lc;
  }

  const needsFinalize = (path: string) => {
    const fm = bundle.concepts.get(path)?.frontmatter;
    return (
      fm !== undefined &&
      (Object.hasOwn(fm, "snapshot") ||
        (typeof fm.type === "string" && recordTypes.value.has(fm.type)))
    );
  };
  const isVersion = (path: string) =>
    Object.hasOwn(bundle.concepts.get(path)?.frontmatter ?? {}, "snapshot");

  for (const path of paths) {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) continue;
    const fm = concept.frontmatter;
    // What a copy says is not believed, but when the document it names does
    // not read, whether it still holds cannot be told (ADR-144).
    for (const [map, copy] of [
      [everReplacers, fm.superseded_by],
      [everAmenders, fm.amended_by],
    ] as const) {
      for (const v of [copy].flat()) {
        const at = typeof v === "string" ? documentAt(bundle, v, path) : null;
        const problem = at === null ? undefined : problems.get(at);
        if (at === null || problem === undefined || !isUnreadable(bundle, at)) {
          continue;
        }
        if (!problems.has(path)) problems.set(path, problem);
        add(map, path, at);
      }
    }
    const finalized = Object.hasOwn(fm, "finalized");
    const misplaced = copyProblem(fm, finalized && needsFinalize(path));
    if (misplaced !== null) {
      problems.set(path, {
        code: "record-to-fix",
        path,
        message: `${path}: ${misplaced}`,
      });
    }
    const wrong = finalized
      ? finalizedProblem(fm.finalized, isVersion(path))
      : null;
    const f = isMapping(fm.finalized) ? fm.finalized : {};
    if (wrong !== null) {
      const problem: Problem = {
        code: "record-to-fix",
        path,
        message: `${path}: ${wrong}`,
      };
      problems.set(path, problem);
      // Whether it replaced or amended them cannot be told either.
      for (const [map, named] of [
        [everReplacers, [fm.supersedes, f.supersedes]],
        [everAmenders, [fm.amends, f.amends]],
      ] as const) {
        for (const t of named.flat().filter((v) => typeof v === "string")) {
          const at = documentAt(bundle, t, path);
          if (at === null || at === path) continue;
          if (!problems.has(at)) problems.set(at, problem);
          add(map, at, path);
        }
      }
      continue;
    }
    const revoked = f.revoked !== undefined;
    const cancelled =
      fm.status === "deprecated" &&
      (fm.superseded_by === undefined || fm.superseded_by === null);
    const rejected =
      finalized &&
      (fm.type === "Decision" || fm.type === "Approval") &&
      outcomeOf(fm.decision_state, decisionStates.value) === "rejected";
    // Both documents have to be of a kind that is finalized, and a version
    // is replaced by a version alone. Written by hand otherwise, it has no
    // effect (ADR-134).
    const inEffect = (v: unknown): string | null => {
      if (typeof v !== "string" || revoked || rejected) return null;
      const at = documentAt(bundle, v, path);
      return at !== null &&
        at !== path &&
        needsFinalize(path) &&
        needsFinalize(at)
        ? at
        : null;
    };
    const replaced = dependencyTargets(f.supersedes) ?? [];
    const supersedes = replaced.flatMap((v) => {
      const old = inEffect(v);
      return old !== null && isVersion(old) === isVersion(path) ? [old] : [];
    });
    // A replacement holds though its document is cancelled later; an
    // amendment does not.
    // Whether it ended with what it amends cannot be told when that does not
    // read, so the walk of retirement() has to come to it.
    const amended =
      typeof f.amends === "string" && !revoked && !rejected
        ? documentAt(bundle, f.amends, path)
        : null;
    const amends = cancelled
      ? null
      : amended !== null && isUnreadable(bundle, amended) && needsFinalize(path)
        ? amended
        : inEffect(f.amends);
    for (const [map, named] of [
      [everReplacers, replaced],
      [everAmenders, dependencyTargets(f.amends) ?? []],
    ] as const) {
      for (const v of named) {
        const at = documentAt(bundle, v, path);
        if (at !== null && at !== path) add(map, at, path);
      }
    }
    facts.set(path, {
      record: needsFinalize(path),
      version: isVersion(path),
      finalized,
      revoked,
      cancelled,
      draft: fm.status === "draft",
      rejected,
      supersedes,
      amends,
    });
    for (const old of supersedes) add(replacers, old, path);
    if (amends !== null) add(amenders, amends, path);
  }
  return lc;
}

function add(map: Map<string, string[]>, key: string, value: string) {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else if (!list.includes(value)) list.push(value);
}

// Whether a document is retired, and why, but for what the documents in
// `except` replaced. A document ends with the one it amends, so the walk
// goes up from amendment to amendment; a ring, which no command makes, ends
// where it began.
function retirement(
  lc: Lifecycle,
  path: string,
  except: readonly string[],
): Told<{ reason: RetiredReason | null }> {
  const passed = new Set<string>();
  for (let at: string | null = path; at !== null && !passed.has(at); ) {
    passed.add(at);
    const problem = lc.problems.get(at);
    if (problem !== undefined) return { ok: false, problem };
    const f: Facts | undefined = lc.facts.get(at);
    if (f === undefined) throw new Error(`no document ${at} in the bundle`);
    const own: RetiredReason | null = f.revoked
      ? "revoked"
      : (lc.replacers.get(at) ?? []).some((r) => !except.includes(r))
        ? "superseded"
        : !f.cancelled
          ? null
          : f.record && !f.finalized
            ? "cancelled-draft"
            : "cancelled";
    if (own !== null) return { ok: true, reason: at === path ? own : "ended" };
    at = f.amends;
  }
  return { ok: true, reason: null };
}

// The lifecycle of a bundle by its settings, worked out once: a bundle does
// not change (withFiles gives another one).
const lifecycles = new WeakMap<Bundle, Lifecycle>();
export function lifecycle(bundle: Bundle): Lifecycle {
  const known = lifecycles.get(bundle);
  if (known !== undefined) return known;
  const lc = lifecycleOf(
    bundle,
    readRecordTypes(bundle.root),
    readDecisionStates(bundle.root),
  );
  lifecycles.set(bundle, lc);
  return lc;
}

// What the commands ask of a document in a word. Of one nothing is told of,
// none of these holds: untold lists it, beside the result.
function toldPhase(bundle: Bundle, path: string): PhaseOf | null {
  if (!bundle.concepts.has(path)) return null;
  const phase = phaseOf(lifecycle(bundle), path);
  return phase.ok ? phase : null;
}
export function isRetired(bundle: Bundle, path: string): boolean {
  return toldPhase(bundle, path)?.phase === "retired";
}
// Whether its content was made fixed, and stays so though it is retired.
export function wasFinalized(bundle: Bundle, path: string): boolean {
  const facts = lifecycle(bundle).facts.get(path);
  return facts?.record === true && facts.finalized;
}
export function isDraft(bundle: Bundle, path: string): boolean {
  return toldPhase(bundle, path)?.phase === "draft";
}
export function isRejected(bundle: Bundle, path: string): boolean {
  if (!bundle.concepts.has(path)) return false;
  const standing = standingOf(lifecycle(bundle), path);
  return standing.ok && standing.standing === "rejected";
}

export function isTold(bundle: Bundle, path: string): boolean {
  return toldPhase(bundle, path) !== null;
}

export interface Untold {
  path: string;
  reason: string;
}
// The documents whose phase cannot be told, by path, with why.
export function untold(bundle: Bundle): Untold[] {
  const lc = lifecycle(bundle);
  return [...bundle.concepts.keys()].sort(byPath).flatMap((path) => {
    const phase = phaseOf(lc, path);
    return phase.ok ? [] : [{ path, reason: phase.problem.message }];
  });
}

// The graph with each dependency on the document it leads to now, for what
// the commands work out from it. What a document replaces or amends, and the
// links of a body, name the document itself.
export function leadingGraph(bundle: Bundle, graph: Graph): Graph {
  const lc = lifecycle(bundle);
  const edges = graph.edges.map((e) =>
    ["references", "supersedes", "amends"].includes(e.kind)
      ? e
      : { ...e, to: destinationOf(lc, e.to, e.from) },
  );
  const backlinks = new Map<string, Edge[]>();
  for (const e of edges) {
    const incoming = backlinks.get(e.to);
    if (incoming === undefined) backlinks.set(e.to, [e]);
    else incoming.push(e);
  }
  return { ...graph, edges, backlinks };
}

export function phaseOf(lc: Lifecycle, path: string): Told<PhaseOf> {
  const retired = retirement(lc, path, []);
  if (!retired.ok) return retired;
  const f = lc.facts.get(path) as Facts;
  const kind = {
    class: f.record ? ("record" as const) : ("living" as const),
    version: f.version,
  };
  if (retired.reason !== null) {
    return { ok: true, phase: "retired", reason: retired.reason, ...kind };
  }
  const phase = f.finalized
    ? "fixed"
    : f.record || f.draft
      ? "draft"
      : "updating";
  return { ok: true, phase, ...kind };
}

// What a document is worth to what depends on it. A draft counts as live:
// being one is no reason for a review. What the documents in `except`
// replaced is left out.
export function standingOf(
  lc: Lifecycle,
  path: string,
  except: readonly string[] = [],
): Told<{ standing: Standing }> {
  const retired = retirement(lc, path, except);
  if (!retired.ok) return retired;
  const standing =
    retired.reason !== null
      ? "retired"
      : lc.facts.get(path)?.rejected
        ? "rejected"
        : "live";
  return { ok: true, standing };
}

// The documents a dependency on `path` leads through, itself first: what
// replaced it, and so on, but never the dependent `from`. When two replaced
// one (two branches merged), the first by path. A ring written by hand ends
// before it comes back.
export function followed(lc: Lifecycle, path: string, from = ""): string[] {
  const passed = [path];
  for (let at: string | undefined = path; at !== undefined; ) {
    at = lc.replacers.get(at)?.[0];
    if (at === undefined || at === from || passed.includes(at)) break;
    passed.push(at);
  }
  return passed;
}

// The document a dependency of `from` on `path` leads to now.
export function destinationOf(
  lc: Lifecycle,
  path: string,
  from: string,
): string {
  return followed(lc, path, from).at(-1) ?? path;
}

// The documents whose amendment of `path` is in effect, by path.
export function amendedBy(lc: Lifecycle, path: string): readonly string[] {
  return lc.amenders.get(path) ?? [];
}

// Whether a person cancelled a document that is replaced as well: a merge, or
// an edit by hand, brings the two together (ADR-143). With superseded_by there
// too it cannot be told, as the status may be the copy.
export function isAlsoCancelled(lc: Lifecycle, path: string): boolean {
  return (
    lc.facts.get(path)?.cancelled === true &&
    (lc.replacers.get(path) ?? []).length > 0
  );
}

// The copies a document should have, for a reader who opens it alone:
// undefined for a key that should not be there.
export interface Copies {
  status: unknown;
  superseded_by: string | undefined;
  amended_by: string[] | undefined;
}
export interface CopyDifference {
  key: keyof Copies;
  now: unknown;
  should: unknown;
}

function copiesFor(
  lc: Lifecycle,
  path: string,
  fm: Record<string, unknown>,
): CopyDifference[] {
  // Only a finalized document has copies; in another they are an error
  // (copyProblem), though a record written by hand names it.
  const f = lc.facts.get(path);
  const settled = f?.record === true && f.finalized;
  const amended = settled ? amendedBy(lc, path) : [];
  const isCopy = fm.superseded_by !== undefined && fm.superseded_by !== null;
  // Beside a copy, a status a person wrote would pass for one, and be gone
  // when the replacement is revoked (ADR-143).
  const cancelled = fm.status === "deprecated" && !isCopy;
  const by = settled && !cancelled ? lc.replacers.get(path)?.[0] : undefined;
  const should: Copies = {
    // A copy goes with what it was a copy of.
    status:
      by !== undefined
        ? "deprecated"
        : isCopy && fm.status === "deprecated"
          ? undefined
          : fm.status,
    superseded_by: by === undefined ? undefined : pathTo(by),
    amended_by: amended.length === 0 ? undefined : amended.map(pathTo),
  };
  return (Object.keys(should) as (keyof Copies)[])
    .map((key) => ({ key, now: fm[key], should: should[key] }))
    .filter(
      (d) =>
        JSON.stringify(d.now) !== JSON.stringify(d.should) ||
        (d.should === undefined && Object.hasOwn(fm, d.key)),
    );
}

// Where the copies in a document differ from what they should be.
export function copiesOf(
  lc: Lifecycle,
  path: string,
): Told<{ differences: CopyDifference[] }> {
  const problem = lc.problems.get(path);
  if (problem !== undefined) return { ok: false, problem };
  const concept = lc.bundle.concepts.get(path);
  if (concept === undefined) throw new Error(`no document ${path}`);
  return { ok: true, differences: copiesFor(lc, path, concept.frontmatter) };
}

export const UNSAFE_COPIES =
  "status, superseded_by and amended_by cannot be written safely (a comment on them or a quoted key, for example); edit them by hand";

// `text`, the document `path` as it is, with its copies put right and nothing
// else changed. A command does this first and makes its own change after: put
// right last, a status a person has just set beside a copy left over would
// pass for a part of that copy, and go with it.
export function withCopies(
  lc: Lifecycle,
  path: string,
  text: string,
):
  | { ok: true; text: string }
  | { ok: false; code: "unsafe-edit"; message: string }
  | { ok: false; code: Problem["code"]; message: string } {
  const problem = lc.problems.get(path);
  if (problem !== undefined) {
    return { ok: false, code: problem.code, message: problem.message };
  }
  const unsafe = {
    ok: false,
    code: "unsafe-edit",
    message: `${path}: ${UNSAFE_COPIES}`,
  } as const;
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return unsafe;
  const differences = copiesFor(lc, path, parsed.frontmatter);
  if (differences.length === 0) return { ok: true, text };
  const out = safeEdit(
    text,
    Object.fromEntries(
      differences
        .filter((d) => d.should !== undefined)
        .map((d) => [d.key, d.should]),
    ),
    differences.filter((d) => d.should === undefined).map((d) => d.key),
  );
  return out === null || comments(out) < comments(text)
    ? unsafe
    : { ok: true, text: out };
}
