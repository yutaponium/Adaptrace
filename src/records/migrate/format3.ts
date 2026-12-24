// What migrate does in a bundle of format 3, but for its documents of an
// earlier format, which are recorded and then migrated by the rules of that
// one (ADR-149): records that do not follow the rules are made anew, on a
// person's word or review (ADR-084).
import { formIssues, refusalOf } from "../../checks/conformance";
import { hashDrift } from "../../checks/drift";
import { type Failure, usageError, why } from "../../checks/refusal";
import type { Bundle, Concept } from "../../core/bundle";
import { baselineHash, V2 } from "../../core/hash";
import { reviewedAt, updatedOf } from "../../core/history";
import { isRetired, lifecycle } from "../../core/lifecycle";
import { entryOf, reviewStateOf, writeLooks } from "../../core/look";
import { legacyBaseline } from "../../core/record-read";
import type { Stamp } from "../../core/stamps";
import {
  ownOf,
  SEEN_KEY,
  seenKey,
  UNSAFE_SEEN,
  versionOf,
  writeSeen,
} from "../../core/version";
import { copied, permitted } from "../permit";
import { hiddenDependencies } from "../stamp";
import { planVouched } from "./format1";
import { versionOf as versionOf2 } from "./format2/hash";
import { planStamped, RULES as RULES2 } from "./format2/record";
import { dependentsKept, gathering, leftOver } from "./named";
import {
  type MigrateOptions,
  type MigratePlan,
  merge,
  type Read,
  type Skipped,
} from "./plan";
import { planReviewed, type RecordRules } from "./whole-review";

// Whether the record of a document is of format 2, as a merge brings one in:
// its content_sha256, or the hashes in its entries that gave one.
export function isOlder(concept: Concept): boolean {
  return (
    baselineHash(concept.frontmatter, V2).kind === "older-method" ||
    legacyBaseline(concept, V2)
  );
}

const RULES: RecordRules = {
  method: V2,
  hidden: (bundle, path, skip) =>
    isRetired(bundle, path) ? [] : hiddenDependencies(bundle, path, skip),
  moved: (bundle, path, _before, after) => {
    const had = bundle.concepts.get(path)?.frontmatter ?? null;
    return writeLooks(after, path, lifecycle(bundle), {
      kind: "edit",
      before: had,
    });
  },
  reviewed: (bundle, path, text, before) =>
    writeLooks(text, path, lifecycle(bundle), { kind: "review", before }),
  // Records made anew are no change; a changed content is one, as review and
  // stamp tell it.
  refused: (bundle, path, changed) => {
    const concept = bundle.concepts.get(path);
    const sides = concept === undefined ? null : hashDrift(concept);
    if (!changed && (sides === null || sides.length === 0)) return null;
    const judged = permitted(bundle, path, "review", {
      bodyChanged: sides?.includes("body") ?? false,
      frontmatterChanged: sides?.includes("frontmatter") ?? false,
      meaningChanged: changed,
    });
    return "error" in judged ? judged : null;
  },
  start: copied,
};

// The entries of the documents that were reviewed against one in `kept` before
// the migration, for how it looks after it: nothing changed but its records.
// One that had no version is compared by the dates, as before (ADR-088).
export function planKept(
  before: Bundle,
  after: Bundle,
  kept: ReadonlySet<string>,
  read: Read,
  notes: Skipped[],
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  const [was, now] = [lifecycle(before), lifecycle(after)];
  const updated = (path: string) => {
    const concept = before.concepts.get(path);
    return concept === undefined ? null : updatedOf(concept);
  };
  for (const { path, frontmatter: fm } of after.concepts.values()) {
    const own = ownOf(fm);
    if (own === null || isRetired(after, path)) continue;
    const had = fm[SEEN_KEY];
    const next: Record<string, object> = { ...(had as object | undefined) };
    let moved = false;
    for (const s of reviewStateOf(now, path)) {
      if (s.state !== "changed" || !kept.has(s.look.to)) continue;
      const old = reviewStateOf(was, path).find((o) => o.target === s.target);
      if (old?.state !== "same") continue;
      if (versionOf(before.concepts.get(s.look.to)?.frontmatter) === null) {
        const [mine, theirs] = [updated(path), updated(s.look.to)];
        if (mine && theirs && reviewedAt(mine) < theirs.at) continue;
      }
      const entry = entryOf(s.look, own);
      if (entry === null) continue;
      next[seenKey(s.target)] = entry;
      moved = true;
    }
    if (!moved) continue;
    const text = read(path);
    const written = writeSeen(text, next, had);
    if (written === null) {
      notes.push({
        path,
        reason: `${UNSAFE_SEEN}; until then, stale lists it against each dependency`,
      });
    } else out.push({ path, before: text, text: written });
  }
  return out;
}

// The documents a person named, in a bundle of format 3.
export function planNamed3(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  given: string[],
  options: MigrateOptions,
): MigratePlan | Failure {
  const named = [...new Set(given)];
  const older = named.filter((p) => {
    const concept = bundle.concepts.get(p);
    return concept !== undefined && isOlder(concept);
  });
  const others = named.filter((p) => !older.includes(p));
  const { changes, notes, current, readNow } = gathering(bundle, read);
  const kept = new Set<string>();
  if (options.stamp) {
    const [other] = others;
    if (other !== undefined) {
      const refusals = formIssues(bundle, others, { errors: false }).map((i) =>
        refusalOf(bundle.root, i),
      );
      return refusals.length > 0
        ? { error: refusals.map((r) => r.message).join("; "), refusals }
        : {
            ...why("already-follows-rules", other, null),
            error: `${other} follows the rules already; record a change of its content with adaptrace stamp`,
          };
    }
    const plan = planStamped(
      bundle,
      older,
      read,
      stamp,
      options.given ?? false,
    );
    if ("error" in plan) return plan;
    merge(changes, plan.stamped, "stamped");
  } else if (options.reviewed) {
    const [path] = named;
    if (path === undefined || named.length > 1) {
      return usageError(
        "migrate --reviewed takes the one document you reviewed, as review does",
      );
    }
    const rules = older.length > 0 ? RULES2 : RULES;
    const change = planReviewed(rules, bundle, path, read, stamp, options);
    if ("error" in change) return change;
    merge(changes, [{ path, ...change }], "reviewed");
    if (change.kind === "reviewed") kept.add(path);
    if (older.length > 0) {
      const after = current();
      merge(
        changes,
        dependentsKept(bundle, after, readNow, notes, named, kept).filter(
          // Not the entries of format 2 in one of format 3.
          (c) =>
            versionOf2(bundle.concepts.get(path)?.frontmatter) !== null ||
            baselineHash(after.concepts.get(c.path)?.frontmatter, V2).kind !==
              "hash",
        ),
        "dependencies",
      );
    }
  } else {
    // Those of format 2 have a hash, but for one their entries give: the
    // migration of the whole bundle takes both.
    const plan = planVouched(
      bundle,
      others,
      read,
      stamp,
      V2,
      (path, before, after) => RULES.moved(bundle, path, before, after),
    );
    merge(changes, plan.changes, "hash");
    notes.push(...plan.skipped);
    for (const c of plan.changes) kept.add(c.path);
  }
  merge(
    changes,
    planKept(bundle, current(), kept, readNow, notes),
    "dependencies",
  );
  return {
    from: 3,
    to: 3,
    changes: [...changes.values()],
    config: null,
    ...leftOver(current(), notes, V2, named),
    refused: [],
    confirm: [],
    next: null,
  };
}
