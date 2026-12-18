// How far the review for one change request has got (ADR-018): for each
// document the change reaches, whether it has been reviewed, can be reviewed
// now, or waits for something upstream. It reads update dates only, and
// writes nothing.
import type { Bundle } from "../core/bundle";
import type { Graph } from "../core/graph";
import { reviewedAt, type Updated } from "../core/history";
import {
  hasRequestsAbout,
  propagates,
  reviewSteps,
  withReplaced,
} from "../core/impact";
import { DATETIME, writtenNullKeys } from "../core/schema";
import { dependencyChanged } from "../core/seen";

export type ProgressStatus = "reviewed" | "to-review" | "waiting";

export interface ProgressItem {
  path: string;
  title: string;
  step: number;
  // Not named status, which is the lifecycle (ADR-008).
  review: ProgressStatus;
  updated: Updated | null;
  // Points at the change request itself (directly or through deprecated
  // documents).
  origin: boolean;
  // For to-review: the reviewed dependencies that changed since it was
  // reviewed against them (ADR-088), and the change request when it starts
  // the change but is older than the request.
  changed: string[];
  // For waiting: the dependencies that are not reviewed yet.
  waitingFor: string[];
  // status: draft (ADR-063): not approved, so not reviewed however new it
  // is, such as a meeting draft that points at the request.
  draft: boolean;
  // A review request left on it (ADR-067): not reviewed until the entry is
  // removed, whatever verified says.
  requested: boolean;
  // waiting, and what it waits for leads, through other waiting documents,
  // to a draft: it cannot be reviewed until the draft is approved or
  // deprecated.
  waitsForDraft: boolean;
}

// What the documents the change starts from must not be older than: when
// the change request was received. Its `received_at` does not move when the
// request is updated later (for example its state), so finished reviews
// stay finished.
export interface Baseline {
  at: Date;
  raw: string;
  source: "received_at" | Updated["source"];
}

// The request's received_at, or else its last update. A received_at that is
// not a datetime with a UTC offset (validate warns) is passed over. Null when
// no date is known, and when received_at is written as null: the user
// confirmed it is unknown (ADR-063), so the last update does not stand in.
function requestBaseline(
  bundle: Bundle,
  updated: Map<string, Updated>,
  request: string,
): Baseline | null {
  const concept = bundle.concepts.get(request);
  const received = concept?.frontmatter.received_at;
  if (
    received === null &&
    writtenNullKeys(concept?.frontmatterLines ?? []).has("received_at")
  ) {
    return null;
  }
  if (typeof received === "string" && DATETIME.test(received)) {
    const at = new Date(received);
    if (!Number.isNaN(at.getTime())) {
      return { at, raw: received, source: "received_at" };
    }
  }
  return updated.get(request) ?? null;
}

export interface ProgressReport {
  request: string;
  // Null when the request's date is unknown; then the starting documents
  // are not compared with it.
  baseline: Baseline | null;
  // The request has a received_at that could not be read (shown as written).
  badReceivedAt: string | null;
  items: ProgressItem[];
  // Reached but not listed, because they are deprecated.
  deprecated: string[];
  counts: Record<ProgressStatus, number>;
  // Not reviewed until approved or deprecated: documents with status:
  // draft, and those waiting for one (waitsForDraft).
  drafts: number;
  waitingForDrafts: number;
  done: boolean;
}

function isDeprecated(bundle: Bundle, path: string): boolean {
  return bundle.concepts.get(path)?.frontmatter.status === "deprecated";
}

export function progress(
  bundle: Bundle,
  graph: Graph,
  updated: Map<string, Updated>,
  request: string,
  baseline: Baseline | null = requestBaseline(bundle, updated, request),
): ProgressReport {
  const reached = new Set<string>();
  const queue = [request];
  for (let node = queue.pop(); node !== undefined; node = queue.pop()) {
    for (const edge of graph.backlinks.get(node) ?? []) {
      if (!propagates(edge) || edge.from === request) continue;
      if (reached.has(edge.from)) continue;
      reached.add(edge.from);
      queue.push(edge.from);
    }
  }
  const direct = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (!propagates(edge) || !reached.has(edge.from)) continue;
    if (edge.to !== request && !reached.has(edge.to)) continue;
    const list = direct.get(edge.from) ?? [];
    if (!list.includes(edge.to) && edge.to !== edge.from) list.push(edge.to);
    direct.set(edge.from, list);
  }
  // The dependencies to compare with: deprecated ones are replaced by what
  // they depend on, and the change request is left out (but noted).
  const resolve = (path: string) => {
    const deps = new Set<string>();
    let origin = false;
    const seen = new Set<string>();
    const pending = [...(direct.get(path) ?? [])];
    for (let dep = pending.pop(); dep !== undefined; dep = pending.pop()) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      if (dep === request) origin = true;
      else if (isDeprecated(bundle, dep))
        pending.push(...(direct.get(dep) ?? []));
      else if (dep !== path) deps.add(dep);
    }
    return { deps: [...deps].sort(), origin };
  };
  const listed = [...reached].filter((p) => !isDeprecated(bundle, p));
  const steps = reviewSteps(graph, [request], listed);
  const about = withReplaced(bundle, [request, ...reached]);
  const ordered = listed
    .map((path) => ({ path, step: steps.get(path) ?? 1 }))
    .sort((a, b) => a.step - b.step || a.path.localeCompare(b.path));
  const status = new Map<string, ProgressStatus>();
  const items: ProgressItem[] = [];
  // A dependency in the same step is in the same cycle (a validate error).
  // A cycle is judged as one unit: its documents are not compared with each
  // other, but each with every dependency of the cycle outside it (and with
  // the baseline if any of them starts the change), and it is reviewed only
  // as a whole. Each step is settled before the next one.
  const groups = new Map<number, string[]>();
  for (const { path, step } of ordered) {
    groups.set(step, [...(groups.get(step) ?? []), path]);
  }
  for (const [step, paths] of groups) {
    const resolved = new Map(paths.map((p) => [p, resolve(p)]));
    const peers = new Map(
      paths.map((p) => [
        p,
        (resolved.get(p)?.deps ?? []).filter((d) => steps.get(d) === step),
      ]),
    );
    // Documents linked either way by peers form one cycle.
    const unit = new Map<string, string[]>();
    for (const p of paths) {
      if (unit.has(p)) continue;
      const members = new Set([p]);
      for (const m of members) {
        for (const q of paths) {
          if (peers.get(m)?.includes(q) || peers.get(q)?.includes(m)) {
            members.add(q);
          }
        }
      }
      const list = [...members].sort();
      for (const m of list) unit.set(m, list);
    }
    const judged: ProgressItem[] = [];
    for (const path of paths) {
      const members = unit.get(path) ?? [path];
      const deps = [
        ...new Set(
          members.flatMap((m) =>
            (resolved.get(m)?.deps ?? []).filter(
              (d) => (steps.get(d) ?? 0) < step,
            ),
          ),
        ),
      ].sort();
      const startsChange = members.some((m) => resolved.get(m)?.origin);
      const own = updated.get(path) ?? null;
      const waitingFor = deps.filter((d) => status.get(d) !== "reviewed");
      // A direct dependency that changed since a member that depends on it
      // was reviewed against it (ADR-088): no date is compared. One reached
      // through a deprecated document is waited for, not compared: the
      // deprecated one passes no change on.
      const newer =
        own === null
          ? []
          : deps.filter((d) =>
              members.some(
                (m) =>
                  (direct.get(m) ?? []).includes(d) &&
                  dependencyChanged(bundle, m, d) === true,
              ),
            );
      // Linking to the request without updating the document is not a
      // review.
      if (
        startsChange &&
        own !== null &&
        baseline !== null &&
        reviewedAt(own) < baseline.at
      ) {
        newer.unshift(request);
      }
      const concept = bundle.concepts.get(path);
      const draft = concept?.frontmatter.status === "draft";
      // Only requests about the documents this change reaches (or ones they
      // replace): one about another document is that document's to review.
      const requested = hasRequestsAbout(bundle, path, about);
      const s: ProgressStatus =
        waitingFor.length > 0
          ? "waiting"
          : own === null || newer.length > 0 || draft || requested
            ? "to-review"
            : "reviewed";
      const t = bundle.concepts.get(path)?.frontmatter.title;
      judged.push({
        path,
        title: typeof t === "string" && t.trim() !== "" ? t : path,
        step,
        review: s,
        updated: own,
        origin: resolved.get(path)?.origin ?? false,
        changed: s === "to-review" ? newer : [],
        waitingFor,
        draft,
        requested,
        waitsForDraft: false,
      });
    }
    for (const item of judged) status.set(item.path, item.review);
    // Until every document of a cycle is reviewed, the others wait for it.
    for (const item of judged) {
      if (item.review !== "reviewed") continue;
      const open = (unit.get(item.path) ?? []).filter(
        (m) => m !== item.path && status.get(m) !== "reviewed",
      );
      if (open.length === 0) continue;
      item.review = "waiting";
      item.waitingFor = open;
    }
    for (const item of judged) status.set(item.path, item.review);
    items.push(...judged);
  }
  // Waiting for a draft, directly or through other waiting documents.
  const byPath = new Map(items.map((i) => [i.path, i]));
  const memo = new Map<string, boolean>();
  const waitsForDraft = (path: string, seen: Set<string>): boolean => {
    const known = memo.get(path);
    if (known !== undefined) return known;
    const item = byPath.get(path);
    if (item === undefined || seen.has(path)) return false;
    seen.add(path);
    const result =
      item.draft ||
      (item.review === "waiting" &&
        item.waitingFor.some((p) => waitsForDraft(p, seen)));
    memo.set(path, result);
    return result;
  };
  for (const i of items) {
    // A draft is counted as a draft only, even when it waits for another.
    i.waitsForDraft =
      !i.draft &&
      i.review === "waiting" &&
      i.waitingFor.some((p) => waitsForDraft(p, new Set([i.path])));
  }
  const counts: Record<ProgressStatus, number> = {
    reviewed: 0,
    "to-review": 0,
    waiting: 0,
  };
  for (const i of items) counts[i.review]++;
  const drafts = items.filter((i) => i.draft).length;
  const waitingForDrafts = items.filter((i) => i.waitsForDraft).length;
  return {
    request,
    baseline,
    badReceivedAt: (() => {
      const concept = bundle.concepts.get(request);
      const r = concept?.frontmatter.received_at;
      // A null written as such says the date is unknown (ADR-063): not a
      // bad value. A key left with no value is.
      const unknown =
        r === null &&
        writtenNullKeys(concept?.frontmatterLines ?? []).has("received_at");
      if (r === undefined || unknown || baseline?.source === "received_at")
        return null;
      return r instanceof Date ? r.toISOString() : String(r);
    })(),
    items,
    deprecated: [...reached].filter((p) => isDeprecated(bundle, p)).sort(),
    counts,
    drafts,
    waitingForDrafts,
    done: counts["to-review"] === 0 && counts.waiting === 0,
  };
}
