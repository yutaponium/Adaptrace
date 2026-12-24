// The records migrate writes in a bundle of format 2 (ADR-135, specs/004),
// so that a change without a record can be recorded before the migration to
// format 3: stamp's and review's rules, with the hashes and the entries of
// format 2. The commands of those names write the format of this version.
import {
  errorsIn,
  fixErrors,
  formIssues,
  refusalOf,
} from "../../../checks/conformance";
import { type Failure, why } from "../../../checks/refusal";
import { type Bundle, withFiles } from "../../../core/bundle";
import { reviewRequests } from "../../../core/history";
import { documentAt } from "../../../core/lifecycle";
import { latestRecords } from "../../../core/record-read";
import type { Stamp } from "../../../core/stamps";
import {
  type RecordRules,
  unsafeSeen,
  withContentRecord,
} from "../whole-review";
import { firstVersionDependents } from "./first-version";
import { asRecorded, V1 } from "./hash";
import {
  dependencyState,
  propagatingTargets,
  withRefreshedSeen,
  withSeen,
} from "./seen";
import { isRetired } from "./standing";

interface Written {
  path: string;
  before: string;
  text: string;
}

// migrate <document>... --stamp: the content of each document as it is,
// recorded as a change that is no review (generated), as adaptrace stamp
// records it. Those that depend on a document recorded for the first time
// take that version (ADR-103).
export function planStamped(
  bundle: Bundle,
  paths: readonly string[],
  read: (path: string) => string,
  stamp: Stamp,
  given: boolean,
): { stamped: Written[]; dependents: Written[] } | Failure {
  const named = [...new Set(paths)];
  const issues = formIssues(bundle, named, {
    errors: false,
    migrated: true,
    method: V1,
  }).map((i) => refusalOf(bundle.root, i));
  if (issues.length > 0) {
    return { error: issues.map((r) => r.message).join("; "), refusals: issues };
  }
  const errors = errorsIn(bundle);
  const broken = named.filter((p) => errors.has(p));
  if (broken.length > 0) {
    return {
      ...why("validate-errors", null, null),
      error: `validate reports errors in ${broken.join(", ")}: ${fixErrors(broken.flatMap((p) => (errors.get(p) ?? []).map((m) => `${p}: ${m}`)))}`,
    };
  }
  const stamped: Written[] = [];
  for (const path of named) {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) continue;
    const fm = concept.frontmatter;
    // As stamp: a generated for a content that did not change would make
    // what depends on it look out of date for nothing.
    if (
      asRecorded(concept) === true &&
      latestRecords(fm).includes(fm.generated) &&
      reviewRequests(concept).length === 0
    ) {
      return {
        ...why("no-change-since-record", path, null),
        error: `${path}: its content has not changed since its latest record: no record is needed for a change of other keys`,
      };
    }
    const before = read(path);
    const text = withContentRecord(RULES, bundle, path, before, stamp, {
      verified: false,
      given,
    });
    if (typeof text !== "string") return text;
    stamped.push({ path, before, text });
  }
  const after = withFiles(bundle, stamped);
  for (const s of stamped) {
    const text = withSeen(s.text, s.path, after, {
      kind: "edit",
      before: bundle.concepts.get(s.path)?.frontmatter ?? null,
    });
    if (text === null) return unsafeSeen(s.path);
    s.text = text;
  }
  const planned = new Map(stamped.map((s) => [s.path, s]));
  const firsts = firstVersionDependents(
    bundle,
    withFiles(bundle, stamped),
    named,
    stamp,
    (p) => planned.get(p)?.text ?? read(p),
  );
  if ("error" in firsts) return firsts;
  const dependents: Written[] = [];
  for (const d of firsts) {
    // One recorded in this write takes the entry in its own text.
    const own = planned.get(d.path);
    if (own !== undefined) own.text = d.text;
    else dependents.push({ path: d.path, before: d.before, text: d.text });
  }
  return { stamped, dependents };
}

// The dependencies of the document at `path` that changed since it was last
// reviewed, but for `skip` and those its review requests are about, which
// stay listed: a review recorded now would hide the change.
function hiddenDependencies(
  bundle: Bundle,
  path: string,
  skip: Iterable<string> = [],
): string[] {
  const concept = bundle.concepts.get(path);
  if (concept === undefined || isRetired(bundle, path)) return [];
  const left = new Set(skip);
  for (const { because } of reviewRequests(concept)) {
    const at = because === null ? null : documentAt(bundle, because, path);
    if (at !== null) left.add(at);
  }
  return propagatingTargets(bundle, concept.frontmatter, path).filter(
    (t) =>
      !left.has(t) &&
      !isRetired(bundle, t) &&
      (dependencyState(bundle, path, t)?.since ?? null) !== null,
  );
}

export const RULES: RecordRules = {
  method: V1,
  hidden: hiddenDependencies,
  moved: (_bundle, _path, before, after) => withRefreshedSeen(before, after),
  reviewed: (bundle, path, text) =>
    withSeen(text, path, bundle, { kind: "review" }),
};
