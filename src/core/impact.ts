import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Bundle } from "./bundle";
import {
  conceptAt,
  dependencyTargets,
  type Edge,
  type EdgeKind,
  type Graph,
} from "./graph";
import { openReviewRequests, type Updated } from "./history";
import { resolvePath } from "./links";
import type { ResourceState } from "./resource";
import {
  DEPENDENCY_KEYS,
  DONE_STATES,
  type FinishedStates,
  isDoneState,
  statesFor,
} from "./schema";
import {
  type DependencyState,
  dependencyChanged,
  dependencyState,
  type Version,
} from "./seen";

export function propagates(edge: Edge): boolean {
  return edge.kind !== "references" && DEPENDENCY_KEYS[edge.kind].propagates;
}

function isDeprecated(bundle: Bundle, path: string): boolean {
  return bundle.concepts.get(path)?.frontmatter.status === "deprecated";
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
  graph: Graph,
  starts: string[],
  listed: Iterable<string>,
): Map<string, number> {
  const reached = new Set(starts);
  const queue = [...starts];
  for (let node = queue.pop(); node !== undefined; node = queue.pop()) {
    for (const edge of graph.backlinks.get(node) ?? []) {
      if (!propagates(edge) || reached.has(edge.from)) continue;
      reached.add(edge.from);
      queue.push(edge.from);
    }
  }
  // node -> the reached documents that depend on it, once each.
  const next = new Map<string, string[]>();
  for (const node of reached) {
    const after = new Set<string>();
    for (const edge of graph.backlinks.get(node) ?? []) {
      if (propagates(edge) && reached.has(edge.from)) after.add(edge.from);
    }
    next.set(node, [...after].sort());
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

// Strongly connected components (Tarjan, without recursion): node -> the
// number of its component. A node outside any cycle is a component alone.
export function components(
  nodes: string[],
  next: Map<string, string[]>,
): Map<string, number> {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result = new Map<string, number>();
  let counter = 0;
  let count = 0;
  for (const root of nodes) {
    if (index.has(root)) continue;
    const work: { node: string; i: number }[] = [{ node: root, i: 0 }];
    index.set(root, counter);
    low.set(root, counter++);
    stack.push(root);
    onStack.add(root);
    while (work.length > 0) {
      const frame = work[work.length - 1] as { node: string; i: number };
      const after = next.get(frame.node) ?? [];
      if (frame.i < after.length) {
        const n = after[frame.i++] as string;
        if (!index.has(n)) {
          index.set(n, counter);
          low.set(n, counter++);
          stack.push(n);
          onStack.add(n);
          work.push({ node: n, i: 0 });
        } else if (onStack.has(n)) {
          low.set(
            frame.node,
            Math.min(low.get(frame.node) ?? 0, index.get(n) ?? 0),
          );
        }
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent !== undefined) {
        low.set(
          parent.node,
          Math.min(low.get(parent.node) ?? 0, low.get(frame.node) ?? 0),
        );
      }
      if (low.get(frame.node) === index.get(frame.node)) {
        for (let n = stack.pop(); n !== undefined; n = stack.pop()) {
          onStack.delete(n);
          result.set(n, count);
          if (n === frame.node) break;
        }
        count++;
      }
    }
  }
  return result;
}

export interface Affected {
  path: string;
  // The edge from this document toward the changed one, one step closer.
  edge: Edge;
  depth: number;
  // Its place in the review order (see reviewSteps), from 1.
  step: number;
  updated: Updated | null;
  // A dependency toward the changed document changed since it was
  // reviewed against it, or has to be reviewed itself (ADR-088), or it has
  // no record, or a review request about it is left (requested).
  needsReview: boolean;
  requested: boolean;
  // How it stands against edge.to (ADR-092): the version it was last
  // reviewed against, the one now, and why it counts as changed. Null when
  // they are not compared.
  against: DependencyState | null;
}

export interface ImpactReport {
  target: string;
  updated: Updated | null;
  affected: Affected[];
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

// The documents in `roots` and every document they replace through
// supersedes, followed to the end of the chain.
export function withReplaced(
  bundle: Bundle,
  roots: Iterable<string>,
): Set<string> {
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const path = queue.pop() as string;
    if (seen.has(path)) continue;
    seen.add(path);
    for (const v of dependencyTargets(
      bundle.concepts.get(path)?.frontmatter.supersedes,
    ) ?? []) {
      const r = resolvePath(v, path);
      const at = r === null ? null : conceptAt(bundle, r);
      if (at !== null) queue.push(at);
    }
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

// For a deprecated target: no dependent is compared with it (ADR-088), so
// none is marked to review for it; health lists those that still depend on
// it. Null otherwise.
export function deprecatedNote(bundle: Bundle, target: string): string | null {
  return isDeprecated(bundle, target)
    ? `${target} is deprecated: no dependent is compared with it (ADR-088); run adaptrace health for the documents that still depend on it`
    : null;
}

// Documents that may need review when `target` changes: everything that
// reaches it through depends_on, derived_from or satisfies, nearest first.
// Deprecated documents are not listed, but the walk continues through them.
export function impact(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  target: string,
): ImpactReport {
  const targetUpdated = updated.get(target) ?? null;
  const about = withReplaced(bundle, [target]);
  const affected: Affected[] = [];
  const seen = new Set([target]);
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (!propagates(edge)) continue;
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge.to]);
  }
  const reached: { edge: Edge; depth: number }[] = [];
  let frontier = [target];
  for (let depth = 1; frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const edge of graph.backlinks.get(node) ?? []) {
        if (!propagates(edge) || seen.has(edge.from)) continue;
        seen.add(edge.from);
        next.push(edge.from);
        reached.push({ edge, depth });
      }
    }
    frontier = next.sort();
  }
  // Whether a document still has to be reviewed for this change: one of
  // its dependencies toward the target (those reached) changed since it
  // was reviewed against it, or that dependency has to be reviewed first.
  // One that cannot be compared with a dependency (no content_sha256 on
  // it) is marked too, but passes nothing on: as in stale, it is no change
  // its dependents could clear by a review. The target without one is the
  // exception: every document it reaches is marked. A deprecated document passes no change on
  // and is not compared with, as in stale and progress (ADR-088): nobody
  // reviews it; the target too, when it is deprecated. Taken to a fixed
  // point, so neither the order documents are reached in nor a cycle
  // changes it: a document only turns to needing review.
  const toward = (path: string) =>
    (outgoing.get(path) ?? []).filter(
      (d) => seen.has(d) && !isDeprecated(bundle, d),
    );
  const pending = new Map<string, boolean>([[target, false]]);
  for (const { edge } of reached) {
    const path = edge.from;
    pending.set(
      path,
      updated.get(path) === undefined ||
        hasRequestsAbout(bundle, path, about) ||
        toward(path).some((d) => {
          const changed = dependencyChanged(bundle, path, d);
          // The target itself without a version: nothing can be compared
          // with it, so every document it reaches is marked.
          return changed === true || (changed === null && d === target);
        }),
    );
  }
  for (let moved = true; moved; ) {
    moved = false;
    for (const { edge } of reached) {
      const path = edge.from;
      if (pending.get(path) === true) continue;
      if (toward(path).some((d) => pending.get(d) === true)) {
        pending.set(path, true);
        moved = true;
      }
    }
  }
  const needs = (path: string) =>
    pending.get(path) === true ||
    toward(path).some((d) => dependencyChanged(bundle, path, d) === null);
  for (const { edge, depth } of reached) {
    if (isDeprecated(bundle, edge.from)) continue;
    affected.push({
      path: edge.from,
      edge,
      depth,
      step: 0,
      updated: updated.get(edge.from) ?? null,
      needsReview: needs(edge.from),
      requested: hasRequestsAbout(bundle, edge.from, about),
      // A deprecated one is not compared with (ADR-088).
      against: isDeprecated(bundle, edge.to)
        ? null
        : dependencyState(bundle, edge.from, edge.to),
    });
  }
  const steps = reviewSteps(
    graph,
    [target],
    affected.map((a) => a.path),
  );
  for (const a of affected) a.step = steps.get(a.path) ?? 1;
  return { target, updated: targetUpdated, affected };
}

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
  // For older-than-dependency: the dependency that changed after this one,
  // and how it stands (ADR-092): its version now, the one the document was
  // last reviewed against (null when none), and why it counts as changed.
  dependency?: string;
  kinds?: EdgeKind[];
  dependencyUpdated?: Updated;
  version?: Version;
  reviewed?: Version | null;
  since?: "never" | "dependency" | "content";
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
  // Its state is a done one (ADR-063): finished work, still listed, since
  // a change upstream may mean reopening it. Shown apart.
  done: boolean;
}

export interface StaleReport {
  stale: StaleDocument[];
  // Concepts whose update date is unknown, so they could not be compared.
  unknown: string[];
}

// Documents that are older than one of their direct dependencies (through the
// propagating keys), whose files changed or have no SHA-256 recorded
// (`resources`, from resourceStates), rewritten by Adaptrace with a review
// request left (review_requested, ADR-067), or past their stale_after.
// Deprecated documents are skipped, both as the stale document and as the newer dependency.
export function stale(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  now: Date = new Date(),
  resources: Map<string, ResourceState[]> = new Map(),
  done: readonly string[] | FinishedStates = DONE_STATES,
): StaleReport {
  const report: StaleReport = { stale: [], unknown: [] };
  const outgoing = new Map<string, Edge[]>();
  for (const edge of graph.edges) {
    if (!propagates(edge)) continue;
    const edges = outgoing.get(edge.from) ?? [];
    edges.push(edge);
    outgoing.set(edge.from, edges);
  }
  for (const concept of bundle.concepts.values()) {
    if (isDeprecated(bundle, concept.path)) continue;
    const own = updated.get(concept.path) ?? null;
    if (own === null) report.unknown.push(concept.path);
    const reasons: StaleReason[] = [];
    if (own !== null) {
      // One reason per dependency, even when several keys point at it.
      const byDependency = new Map<string, Edge[]>();
      for (const edge of outgoing.get(concept.path) ?? []) {
        if (isDeprecated(bundle, edge.to)) continue;
        const edges = byDependency.get(edge.to) ?? [];
        edges.push(edge);
        byDependency.set(edge.to, edges);
      }
      for (const [dependency, edges] of byDependency) {
        // Changed since the document was last reviewed against it, by the
        // version recorded in dependency_versions (ADR-088): no date.
        const state = dependencyState(bundle, concept.path, dependency);
        if (state !== null && state.since !== null) {
          const dependencyUpdated = updated.get(dependency);
          reasons.push({
            kind: "older-than-dependency",
            dependency,
            kinds: edges.map((e) => e.kind),
            ...(dependencyUpdated ? { dependencyUpdated } : {}),
            version: state.version,
            reviewed: state.reviewed,
            since: state.since,
          });
        }
      }
    }
    for (const r of resources.get(concept.path) ?? []) {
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
      now >= staleAfter
    ) {
      reasons.push({ kind: "expired", staleAfter, staleAfterRaw: String(raw) });
    }
    if (reasons.length > 0) {
      report.stale.push({
        path: concept.path,
        updated: own,
        reasons,
        // A draft is not approved, so not finished work (ADR-063).
        done:
          concept.frontmatter.status !== "draft" &&
          isDoneState(
            concept.frontmatter.state,
            statesFor(concept.frontmatter.type, done),
          ),
      });
    }
  }
  return report;
}
