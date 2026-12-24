// The documents a person named, recorded on their word or review, in a bundle
// of format 2; and what is told of what a plan leaves.
import { formIssues, VALIDATE_ERRORS } from "../../checks/conformance";
import { type Failure, usageError } from "../../checks/refusal";
import { type Bundle, withFiles } from "../../core/bundle";
import { BASELINE_KEY, type HashMethod } from "../../core/hash";
import type { Stamp } from "../../core/stamps";
import { sameVersion } from "../../core/version";
import { planVouched } from "./format1";
import { planCarried, planSeen } from "./format2/baselines";
import { V1, versionOf } from "./format2/hash";
import { planStamped, RULES } from "./format2/record";
import {
  type MigrateChange,
  type MigrateOptions,
  type MigratePlan,
  merge,
  type Read,
  type Skipped,
} from "./plan";
import { planReviewed } from "./whole-review";

// The note of migrate --no-git on a document that follows the rules but
// has no date of its content, which git may have given (ADR-085).
const GIT_COULD_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy";
// Beside a remedy that records: which of them dates the document.
const GIT_COULD_DATE_RECORDS = `${GIT_COULD_DATE} (once the bundle is migrated, adaptrace migrate <document> --reviewed records a date; --by does not)`;
export const NO_CONTENT_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy; if not, once the bundle is migrated, record it with adaptrace migrate <document> --reviewed --by <you>, which writes created too";

// The changes as they are gathered, each step reading what the one before it
// left.
export function gathering(bundle: Bundle, read: Read) {
  const changes = new Map<string, MigrateChange>();
  return {
    changes,
    notes: [] as Skipped[],
    current: () =>
      withFiles(
        bundle,
        [...changes.values()].map((c) => ({ path: c.path, text: c.text })),
      ),
    readNow: (path: string) => changes.get(path)?.text ?? read(path),
  };
}

// The entries of the dependents of the documents `named`, reviewed in `after`;
// those in `keeping` with no change of meaning.
export function dependentsKept(
  bundle: Bundle,
  after: Bundle,
  read: Read,
  notes: Skipped[],
  named: readonly string[],
  keeping: Set<string>,
): { path: string; before: string; text: string }[] {
  const { changes, current, readNow } = gathering(after, read);
  // A review that keeps the meaning but writes generated beside verified alone
  // moves the version: the dependents' entries that held the old one get the
  // new one, and no other (ADR-088).
  for (const path of keeping) {
    const old = versionOf(bundle.concepts.get(path)?.frontmatter);
    const now = versionOf(after.concepts.get(path)?.frontmatter);
    if (old === null || now === null || sameVersion(old, now)) continue;
    merge(
      changes,
      planCarried(current(), readNow, notes, path, old, now),
      "dependencies",
    );
  }
  // Those with no version before (ADR-088): their dependents could not
  // compare with them, and compare from the dates now.
  const hashed = new Set(
    named.filter((p) => {
      const concept = bundle.concepts.get(p);
      return concept !== undefined && versionOf(concept.frontmatter) === null;
    }),
  );
  if (hashed.size > 0) {
    merge(
      changes,
      planSeen(current(), readNow, notes, hashed, { bundle, paths: keeping }),
      "dependencies",
    );
  }
  return [...changes.values()];
}

// The documents a person named, recorded on their word or review.
export function planNamed(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  named: string[],
  options: MigrateOptions,
): MigratePlan | Failure {
  const { changes, notes, current, readNow } = gathering(bundle, read);
  if (options.stamp) {
    const plan = planStamped(
      bundle,
      named,
      read,
      stamp,
      options.given ?? false,
    );
    if ("error" in plan) return plan;
    merge(changes, plan.stamped, "stamped");
    merge(changes, plan.dependents, "dependencies");
  } else if (options.reviewed) {
    // One document, as review takes (ADR-088): documents reviewed
    // together would record each other in the order given. The CLI
    // refuses more; any other caller is held to it here.
    if (new Set(named).size !== 1) {
      return usageError(
        "migrate --reviewed takes the one document you reviewed, as review does",
      );
    }
    // Reviews that keep the version dependents compare with: those that
    // write no generated (ADR-088).
    const keeping = new Set<string>();
    for (const path of [...new Set(named)]) {
      const refused = planReviewed(
        RULES,
        current(),
        path,
        readNow,
        stamp,
        options,
      );
      if ("error" in refused) return refused;
      if (refused.kind === "reviewed") {
        keeping.add(path);
      }
      changes.set(path, {
        path,
        before: changes.get(path)?.before ?? refused.before,
        text: refused.text,
        steps: ["reviewed"],
      });
    }
    merge(
      changes,
      dependentsKept(bundle, current(), readNow, notes, named, keeping),
      "dependencies",
    );
  } else {
    const vouched = planVouched(current(), named, readNow, stamp);
    merge(changes, vouched.changes, "hash");
    notes.push(...vouched.skipped);
    // The documents just hashed are compared from now on (ADR-088).
    const hashed = new Set(vouched.changes.map((c) => c.path));
    if (hashed.size > 0) {
      merge(
        changes,
        planSeen(current(), readNow, notes, hashed),
        "dependencies",
      );
    }
  }
  return {
    from: 2,
    to: 2,
    changes: [...changes.values()],
    // The data format is declared by the migration of the whole bundle
    // (ADR-082), not for named documents.
    config: null,
    ...leftOver(current(), notes, V1, named),
    refused: [],
    confirm: [],
    next: null,
  };
}

// What the steps left, as they are told: the notes, and the documents that
// still do not follow the rules, in the bundle `after` the changes.
export function leftOver(
  after: Bundle,
  notes: Skipped[],
  method: HashMethod,
  named?: string[],
): Pick<MigratePlan, "notes" | "remaining"> {
  // A document a step left: the issue stays, and why the step left it
  // goes beside it, with the remedy the step tells (ADR-084). validate's
  // errors are fixed first, whatever the step said.
  const noted = new Map<string, Skipped>();
  for (const n of notes) {
    // Not a note of a document that follows the rules beside another issue.
    if (n.reason === `it has ${BASELINE_KEY} already`) continue;
    if (!noted.has(n.path)) noted.set(n.path, n);
  }
  const remaining = formIssues(
    after,
    named === undefined ? undefined : [...new Set(named)],
    { migrated: true, method },
  ).map((i) => {
    const left = noted.get(i.path);
    // A document without a content date that does not follow the rules
    // is told that git could date it, beside its own remedy (not stamp).
    if (left?.reason === NO_CONTENT_DATE && i.reason !== VALIDATE_ERRORS) {
      return {
        ...i,
        note:
          i.remedy.kind === "migrate" || i.remedy.kind === "reviewed"
            ? GIT_COULD_DATE_RECORDS
            : GIT_COULD_DATE,
      };
    }
    return left === undefined || i.reason === VALIDATE_ERRORS
      ? i
      : {
          ...i,
          note: left.reason,
          ...(left.remedy === undefined ? {} : { remedy: left.remedy }),
        };
  });
  return {
    // A note of a document named that has a hash already is told (the
    // person asked about it); one with validate's errors is fixed by hand
    // first, whatever a step said.
    notes: notes.filter(
      (n) =>
        !(
          n.reason === NO_CONTENT_DATE &&
          remaining.some((i) => i.path === n.path)
        ) &&
        !remaining.some(
          (i) => i.path === n.path && i.reason === VALIDATE_ERRORS,
        ),
    ),
    remaining,
  };
}
