import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Bundle, Concept } from "./bundle";
import { components } from "./components";
import { conceptAt, type Edge, type EdgeKind, type Graph } from "./graph";
import { openReviewRequests, type Updated } from "./history";
import {
  isDraft,
  isRetired,
  type Lifecycle,
  lifecycle,
  phaseOf,
} from "./lifecycle";
import { resolvePath } from "./links";
import {
  type Against,
  againstOf,
  type CompetingFor,
  competingFor,
  judgedBy,
  needsReview,
  untoldReason,
  viewedAll,
} from "./look";
import type { ResourceState } from "./resource";
import { DEPENDENCY_KEYS, DONE_STATES, type FinishedStates } from "./schema";
import { isDone } from "./state";
import type { Version } from "./version";

export function propagates(edge: Edge): boolean {
  return edge.kind !== "references" && DEPENDENCY_KEYS[edge.kind].propagates;
}

// `starts` and every document whose dependencies lead to them, step by step:
// to the document a dependency names, what replaced it, and what amends it.
export function reachOf(lc: Lifecycle, starts: Iterable<string>): Set<string> {
  const { viewers } = viewedAll(lc);
  const reached = new Set(starts);
  // A set is walked with what is added to it on the way.
  for (const at of reached) {
    for (const path of viewers.get(at)?.keys() ?? []) reached.add(path);
  }
  return reached;
}

// The order to review what `starts` reach, upstream first: each document's
// step is after every reached document it depends on, so reviewing step by
// step never revisits a document. Steps are the longest path from a starting
// document, numbered 1, 2, ... over the documents in `listed` only (the walk
// still goes through the others, such as deprecated ones). A starting
// document that another one reaches gets a later step. The documents of a
// cycle (validate reports it as an error) share one step, and whatever
// depends on the cycle comes after it.
export function reviewSteps(
  lc: Lifecycle,
  starts: readonly string[],
  listed: Iterable<string>,
): Map<string, number> {
  const { viewers } = viewedAll(lc);
  const reached = reachOf(lc, starts);
  // node -> the reached documents that depend on it, once each.
  const next = new Map<string, string[]>();
  for (const node of reached) {
    next.set(
      node,
      [...(viewers.get(node)?.keys() ?? [])]
        .filter((p) => reached.has(p))
        .sort(),
    );
  }
  const component = components([...reached].sort(), next);
  // Longest path over the components, which form a DAG.
  const into = new Map<number, Set<number>>();
  const waiting = new Map<number, number>();
  for (const c of component.values()) waiting.set(c, 0);
  for (const [node, after] of next) {
    const from = component.get(node) ?? 0;
    for (const n of after) {
      const to = component.get(n) ?? 0;
      if (to === from) continue;
      const set = into.get(from) ?? new Set<number>();
      if (set.has(to)) continue;
      set.add(to);
      into.set(from, set);
      waiting.set(to, (waiting.get(to) ?? 0) + 1);
    }
  }
  const level = new Map<number, number>();
  const ready = [...waiting].filter(([, w]) => w === 0).map(([c]) => c);
  for (const c of ready) level.set(c, 0);
  for (let i = 0; i < ready.length; i++) {
    const c = ready[i] as number;
    const own = level.get(c) ?? 0;
    for (const to of into.get(c) ?? []) {
      level.set(to, Math.max(level.get(to) ?? 0, own + 1));
      const left = (waiting.get(to) ?? 0) - 1;
      waiting.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  const levelOf = (p: string) => level.get(component.get(p) ?? -1) ?? 0;
  // Renumber 1, 2, ... over the listed documents, so no step is empty.
  const shown = [...new Set(listed)].filter((p) => reached.has(p));
  const levels = [...new Set(shown.map(levelOf))].sort((a, b) => a - b);
  const step = new Map(levels.map((l, i) => [l, i + 1]));
  return new Map(shown.map((p) => [p, step.get(levelOf(p)) ?? 1]));
}

export interface Affected {
  path: string;
  // Its dependency toward the changed document, one step closer, as written.
  edge: Edge;
  depth: number;
  // Its place in the review order (see reviewSteps), from 1.
  step: number;
  updated: Updated | null;
  // One of its dependencies toward the changed document changed since it was
  // reviewed against it, or has to be reviewed itself (needsReview of
  // look.ts), or a review request about it is left (requested).
  needsReview: boolean;
  requested: boolean;
  // How it stands against edge.to. Null when they are not compared, or it
  // cannot be told.
  against: Against | null;
}

// A document that cannot be told to need a review or not, with why.
export interface Unknown {
  path: string;
  reason: string;
}

export interface ImpactReport {
  target: string;
  updated: Updated | null;
  affected: Affected[];
  unknown: Unknown[];
  // Decisions that compete about where these lead (look.ts).
  competing: CompetingFor[];
}

// Resolves a CLI argument to a concept path. Accepts a bundle path
// ("requirements/r.md", "/requirements/r.md"), a concept ID, or a path on
// disk relative to the current directory ("./.adaptrace/requirements/r.md").
export function findConcept(bundle: Bundle, arg: string): string | null {
  return findPath(bundle, arg, (resolved) => conceptAt(bundle, resolved));
}

// The bundle path an argument names, as findConcept reads it (a bundle
// path, or a path on disk), among those `at` knows.
export function findPath(
  bundle: Bundle,
  arg: string,
  at: (resolved: string) => string | null,
): string | null {
  const inBundle = resolvePath(`/${arg.replace(/^\/+/, "")}`, "");
  const found = inBundle === null ? null : at(inBundle);
  if (found !== null) return found;
  const onDisk = relative(resolve(bundle.root), resolve(arg))
    .split(sep)
    .join("/");
  if (onDisk === "" || onDisk.startsWith("..") || isAbsolute(onDisk)) {
    return null;
  }
  return at(onDisk);
}

// The documents in `roots` and every document they replaced, followed to the
// end of the chain.
export function withReplaced(
  bundle: Bundle,
  roots: Iterable<string>,
): Set<string> {
  const { facts } = lifecycle(bundle);
  const seen = new Set(roots);
  for (const path of seen) {
    for (const old of facts.get(path)?.supersedes ?? []) seen.add(old);
  }
  return seen;
}

// Whether a document has a review request left (ADR-067) because of one
// of `about` (see withReplaced): one about another document is that
// document's to review.
export function hasRequestsAbout(
  bundle: Bundle,
  path: string,
  about: ReadonlySet<string>,
): boolean {
  const c = bundle.concepts.get(path);
  if (c === undefined) return false;
  // A request whose document cannot be told (no because, or one no longer
  // in the bundle) counts: it may be about this change.
  return openReviewRequests(c).some((r) => {
    if (r.because === null) return true;
    const resolved = resolvePath(r.because, path);
    const at = resolved === null ? null : conceptAt(bundle, resolved);
    return at === null || about.has(at);
  });
}

// Documents that may need review when `target` changes: everything whose
// dependencies lead to it, nearest first. Retired documents are not listed,
// but the walk continues through them.
export function impact(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  target: string,
): ImpactReport {
  const lc = lifecycle(bundle);
  const { states, viewers } = viewedAll(lc);
  const about = withReplaced(bundle, [target]);
  const asked = (path: string) => hasRequestsAbout(bundle, path, about);
  const review = new Map(
    needsReview(lc, target, asked).map((r) => [r.path, r]),
  );
  // Those that look at the target only by what it did before (a replacement
  // that was revoked, say) are reached from it too.
  const direct = new Map<string, string>();
  for (const by of viewers.get(target) ?? []) {
    direct.set(by[0], first(by[1]));
  }
  for (const { path, targets } of review.values()) {
    const own = targets.find((t) => judgedBy(lc, path, t, target));
    if (own !== undefined && !direct.has(path)) direct.set(path, own.target);
  }
  const kinds = new Map<string, Edge>();
  for (const e of graph.edges) {
    if (!propagates(e) && e.kind !== "amends") continue;
    const key = `${e.from}\n${e.to}`;
    if (!kinds.has(key)) kinds.set(key, e);
  }
  const reached: { edge: Edge; depth: number }[] = [];
  const seen = new Set([target]);
  let frontier = [target];
  for (let depth = 1; frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const node of frontier) {
      const by =
        node === target
          ? [...direct]
          : [...(viewers.get(node) ?? [])].map(
              ([path, targets]) => [path, first(targets)] as const,
            );
      for (const [path, to] of by) {
        const edge = kinds.get(`${path}\n${to}`);
        if (seen.has(path) || edge === undefined) continue;
        seen.add(path);
        next.push(path);
        reached.push({ edge, depth });
      }
    }
    frontier = next.sort();
  }
  const affected: Affected[] = [];
  const unknown: Unknown[] = [];
  for (const { edge, depth } of reached) {
    const path = edge.from;
    if (isRetired(bundle, path)) continue;
    const requested = asked(path);
    const needs = review.get(path)?.verdict === "review" || requested;
    const state = states.get(path)?.find((s) => s.target === edge.to);
    affected.push({
      path,
      edge,
      depth,
      step: 0,
      updated: updated.get(path) ?? null,
      needsReview: needs,
      requested,
      against: state === undefined ? null : againstOf(lc, path, state),
    });
    // A document nothing is told of passes nothing on, so it and what rests on
    // it may be reached here alone.
    const untold =
      review.get(path)?.verdict === "unknown" ||
      state?.state === "unknown" ||
      !phaseOf(lc, path).ok;
    if (!needs && untold) {
      unknown.push({ path, reason: untoldReason(lc, path) ?? "" });
    }
  }
  const steps = reviewSteps(
    lc,
    [target, ...direct.keys()],
    affected.map((a) => a.path),
  );
  for (const a of affected) a.step = steps.get(a.path) ?? 1;
  return {
    target,
    updated: updated.get(target) ?? null,
    affected,
    unknown,
    competing: competingFor(
      lc,
      new Set([target, ...affected.map((a) => a.path)]),
    ),
  };
}

const first = (targets: ReadonlySet<string>): string =>
  targets.values().next().value ?? "";

// How impact and estimate list documents: by depth (nearest first, the
// default) or in review order (upstream first, by step).
export type Order = "depth" | "review";

// Upstream first (see reviewSteps), then by path.
export function byReviewOrder<T extends { path: string; step: number }>(
  items: T[],
): T[] {
  return [...items].sort(
    (a, b) => a.step - b.step || a.path.localeCompare(b.path),
  );
}

export interface StaleReason {
  kind:
    | "older-than-dependency"
    | "expired"
    | "resource-changed"
    | "resource-unrecorded"
    | "resource-missing"
    | "review-requested";
  // For older-than-dependency: the dependency as written, the document it
  // leads to now, the version of that, the one the document was last
  // reviewed against (null when none), and what differs since (look.ts).
  dependency?: string;
  kinds?: EdgeKind[];
  dependencyUpdated?: Updated;
  to?: string;
  version?: Version | null;
  reviewed?: Version | null;
  since?: Against["since"];
  provisional?: true;
  // For resource-changed and resource-unrecorded: the file it stands in for
  // or was made from (ADR-022), as written, the SHA-256 recorded for it
  // (changed) and the one it has now.
  resource?: string;
  recorded?: string;
  current?: string;
  // For review-requested: who rewrote it, when, and the document the
  // rewrite came from (ADR-065).
  requestedBy?: string;
  requestedAt?: string;
  because?: string | null;
  // For expired: the stale_after instant.
  staleAfter?: Date;
  staleAfterRaw?: string;
}

export interface StaleDocument {
  path: string;
  updated: Updated | null;
  reasons: StaleReason[];
  // Its work_state is a done one (ADR-063): finished work, still listed, since
  // a change upstream may mean reopening it. Shown apart.
  done: boolean;
}

export interface StaleReport {
  stale: StaleDocument[];
  // Those that cannot be compared with their dependencies, with why.
  unknown: Unknown[];
  // Decisions that compete about where a dependency leads. One reviewed
  // against the first of them is not stale, and is listed here all the same.
  competing: CompetingFor[];
}

// Why one document is to be reviewed, in the order stale lists the reasons:
// the one place that says so, for stale and for finalize.
export function reviewReasonsOf(
  lc: Lifecycle,
  concept: Concept,
  from: {
    // By "<document>\n<dependency>", as written.
    kinds?: ReadonlyMap<string, EdgeKind[]>;
    updated?: ReadonlyMap<string, Updated>;
    // The files of the document, from resourceStates.
    resources?: readonly ResourceState[];
    now?: Date;
  } = {},
): StaleReason[] {
  const reasons: StaleReason[] = [];
  // One reason per dependency, even when several keys point at it.
  for (const s of viewedAll(lc).states.get(concept.path) ?? []) {
    if (s.state !== "changed") continue;
    const against = againstOf(lc, concept.path, s);
    if (against === null) continue;
    const dependencyUpdated = from.updated?.get(against.to);
    reasons.push({
      kind: "older-than-dependency",
      dependency: s.target,
      kinds: from.kinds?.get(`${concept.path}\n${s.target}`) ?? [],
      ...(dependencyUpdated ? { dependencyUpdated } : {}),
      to: against.to,
      version: against.version,
      reviewed: against.reviewed,
      since: against.since,
      ...(against.provisional ? { provisional: true as const } : {}),
    });
  }
  for (const r of from.resources ?? []) {
    if (r.current === null) {
      // Moved, renamed or deleted: the document no longer tracks it.
      reasons.push({ kind: "resource-missing", resource: r.raw });
    } else if (r.recorded === null) {
      reasons.push({
        kind: "resource-unrecorded",
        resource: r.raw,
        current: r.current,
      });
    } else if (r.recorded !== r.current) {
      reasons.push({
        kind: "resource-changed",
        resource: r.raw,
        // As written, so it can be found in the document.
        recorded: String(r.recordedRaw).trim(),
        current: r.current,
      });
    }
  }
  // Rewritten by Adaptrace, with its review request left (ADR-065,
  // ADR-067): whatever the dates and the keys say.
  for (const r of openReviewRequests(concept)) {
    reasons.push({
      kind: "review-requested",
      requestedBy: r.by,
      requestedAt: r.raw,
      because: r.because,
    });
  }
  // Any value that reads as a time, so that a review date is not dropped:
  // validate asks for the form with a UTC offset (invalid-datetime).
  const raw = concept.frontmatter.stale_after;
  const staleAfter = typeof raw === "string" ? new Date(raw) : null;
  if (
    staleAfter &&
    !Number.isNaN(staleAfter.getTime()) &&
    (from.now ?? new Date()) >= staleAfter
  ) {
    reasons.push({ kind: "expired", staleAfter, staleAfterRaw: String(raw) });
  }
  return reasons;
}

// Documents with a dependency that looks different from what they were last
// reviewed against (reviewStateOf), whose files changed or have no SHA-256
// recorded (`resources`, from resourceStates), rewritten by Adaptrace with a
// review request left (review_requested, ADR-067), or past their stale_after.
// Those that only rest on one of them are for impact and progress to tell.
// Retired documents are skipped; a dependency on one is compared.
export function stale(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  now: Date = new Date(),
  resources: Map<string, ResourceState[]> = new Map(),
  done: readonly string[] | FinishedStates = DONE_STATES,
): StaleReport {
  const lc = lifecycle(bundle);
  const report: StaleReport = {
    stale: [],
    unknown: [],
    competing: competingFor(lc),
  };
  const kindsOf = new Map<string, EdgeKind[]>();
  for (const { from, to, kind } of graph.edges) {
    const key = `${from}\n${to}`;
    if (kind === "amends" || propagates({ from, to, kind })) {
      kindsOf.set(key, [...(kindsOf.get(key) ?? []), kind]);
    }
  }
  for (const concept of bundle.concepts.values()) {
    if (isRetired(bundle, concept.path)) continue;
    const reason = untoldReason(lc, concept.path);
    if (reason !== null) report.unknown.push({ path: concept.path, reason });
    const reasons = reviewReasonsOf(lc, concept, {
      kinds: kindsOf,
      updated,
      resources: resources.get(concept.path),
      now,
    });
    if (reasons.length > 0) {
      report.stale.push({
        path: concept.path,
        updated: updated.get(concept.path) ?? null,
        reasons,
        // A draft is not approved, so not finished work (ADR-063).
        done:
          !isDraft(bundle, concept.path) && isDone(concept.frontmatter, done),
      });
    }
  }
  return report;
}
