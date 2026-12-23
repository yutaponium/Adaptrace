// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version, one format at a time (ADR-149). To format 2, the first time: the
// dates taken from git, the hash added where git shows no change since the
// record, and adaptrace.yml with the format. To format 3: to3.ts. What cannot
// be done without a person is listed; of a document named, a person's word or
// review is recorded (--by, --stamp, --reviewed).
import { formIssues, VALIDATE_ERRORS } from "../../checks/conformance";
import {
  insideRepository,
  migrateBundleCommand,
  word,
} from "../../checks/next-command";
import { type Failure, usageError, why } from "../../checks/refusal";
import { type Bundle, withFiles } from "../../core/bundle";
import {
  CONFIG_FILE,
  configText,
  FORMAT,
  readConfig,
  unusableConfig,
} from "../../core/config";
import { BASELINE_KEY } from "../../core/hash";
import { hasContentDate } from "../../core/history";
import type { RecordKind } from "../../core/record-kind";
import type { Stamp } from "../../core/stamps";
import { sameVersion } from "../../core/version";
import { raisedConfig } from "./config";
import { hashDated, migrateDates, planBackfill, planVouched } from "./format1";
import { planBaselines, planCarried, planSeen } from "./format2/baselines";
import { asRecorded, V1, versionOf } from "./format2/hash";
import { planStamped, planWholeReview } from "./format2/record";
import { gitReady } from "./git";
import {
  type MigrateChange,
  type MigrateOptions,
  type MigratePlan,
  merge,
  type Skipped,
} from "./plan";
import { planFormat3 } from "./to3";

export type { MigrateOptions, MigratePlan } from "./plan";

type Read = (path: string) => string;

// The note of migrate --no-git on a document that follows the rules but
// has no date of its content, which git may have given (ADR-085).
const GIT_COULD_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy";
// Beside a remedy that records: which of them dates the document.
const GIT_COULD_DATE_RECORDS = `${GIT_COULD_DATE} (once the bundle is migrated, adaptrace migrate <document> --reviewed records a date; --by does not)`;
const NO_CONTENT_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy; if not, once the bundle is migrated, record it with adaptrace migrate <document> --reviewed --by <you>, which writes created too";

// The plan to the format after the one the bundle has, or for the documents
// named in options. Nothing is written.
export function planMigrate(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  options: MigrateOptions = {},
): MigratePlan | Failure {
  const latest = options.latest ?? FORMAT;
  const config = readConfig(bundle.root);
  // Those it cannot migrate: the others are what it migrates.
  if (
    config.state === "invalid" ||
    (config.state === "newer" && config.format > latest)
  ) {
    const problem = unusableConfig(config);
    return { ...why(problem.code, null, null), error: problem.message };
  }
  const from = config.state === "missing" ? null : config.format;
  const { named } = options;
  // --no-git is for a migration that asks git: the first one, and the one to
  // format 3. No command looks at git in a bundle between them (ADR-085).
  const asksGit =
    named === undefined && (from === null || (from === 2 && latest > 2));
  if (options.noGit && !asksGit) {
    return {
      ...why("no-git-in-migrated", null, null),
      error:
        "--no-git is for the first migration of a bundle outside git; a migrated bundle does not look at git",
    };
  }
  if (named !== undefined) {
    // Before the first migration, every document is brought to the rules by
    // migrate on the whole bundle (ADR-085): it takes dates and hashes from
    // git, which a record made now would lose.
    return from === null || from < 2
      ? {
          ...why(
            "bundle-not-migrated",
            null,
            migrateBundleCommand(bundle.root),
          ),
          error:
            "the bundle is not migrated yet: run adaptrace migrate on the whole bundle first, then name the documents it lists",
        }
      : planNamed(bundle, read, stamp, named, options, from);
  }
  if (from === 2 && latest > 2) {
    return planFormat3(bundle, read, stamp, { noGit: options.noGit ?? false });
  }
  if (from !== null && from > 2) {
    return {
      from,
      to: from,
      changes: [],
      config: null,
      notes: [],
      remaining: [],
      refused: [],
      confirm: [],
      next: null,
    };
  }
  return planFormat2(bundle, read, stamp, options.noGit ?? false, from, latest);
}

// The changes as they are gathered, each step reading what the one before it
// left.
function gathering(bundle: Bundle, read: Read) {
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

// The documents a person named, recorded on their word or review.
function planNamed(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  named: string[],
  options: MigrateOptions,
  format: number,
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
    // Those with no version before (ADR-088): their dependents could
    // not compare with them, and compare from the dates now.
    const hashed = new Set(
      [...new Set(named)].filter(
        (p) =>
          bundle.concepts.get(p) !== undefined &&
          versionOf(bundle.concepts.get(p)?.frontmatter) === null,
      ),
    );
    // Reviews that keep the version dependents compare with: those that
    // write no generated (ADR-088).
    const keeping = new Set<string>();
    for (const path of [...new Set(named)]) {
      const refused = planReviewed(current(), path, readNow, stamp, options);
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
    // A review that keeps the meaning but writes generated beside
    // verified alone moves the version: the dependents' entries that
    // held the old one get the new one, and no other (ADR-088).
    const after = current();
    for (const path of keeping) {
      const old = versionOf(bundle.concepts.get(path)?.frontmatter);
      const now = versionOf(after.concepts.get(path)?.frontmatter);
      if (old === null || now === null || sameVersion(old, now)) continue;
      merge(
        changes,
        planCarried(after, readNow, notes, path, old, now),
        "dependencies",
      );
    }
    if (hashed.size > 0) {
      merge(
        changes,
        planSeen(current(), readNow, notes, hashed, {
          bundle,
          paths: keeping,
        }),
        "dependencies",
      );
    }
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
    from: format,
    to: format,
    changes: [...changes.values()],
    // The data format is declared by the migration of the whole bundle
    // (ADR-082), not for named documents.
    config: null,
    ...leftOver(current(), notes, named),
    refused: [],
    confirm: [],
    next: null,
  };
}

// The whole bundle, to format 2.
function planFormat2(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  noGit: boolean,
  from: number | null,
  latest: number,
): MigratePlan | Failure {
  const config =
    from === null
      ? { path: CONFIG_FILE, text: configText(undefined, 2) }
      : from < 2
        ? raisedConfig(bundle, 2, from)
        : null;
  if (config !== null && "error" in config) return config;
  const { changes, notes, current, readNow } = gathering(bundle, read);
  // The bundle the dates are compared in for dependency_versions: as it
  // was before this migration, or, in the first one, with the dates git
  // gives (ADR-099).
  let dated = bundle;
  // The first migration has no adaptrace.yml; one with an older format
  // was migrated, and only the steps after it are taken.
  if (from === null) {
    // The first migration: dates and hashes from git (ADR-085).
    const ready = gitReady(bundle, { history: true });
    if ("error" in ready) return ready;
    if (!ready.inGit && !noGit) {
      return {
        ...why("not-git", null, null),
        error:
          "not a git repository: migrate the bundle in a git clone, which takes the dates and the hashes from git; or give --no-git to migrate it without them (a document left without a date or a hash is listed, for a person to record)",
      };
    }
    if (ready.inGit && noGit) {
      return {
        ...why("no-git-in-git", null, null),
        error:
          "--no-git is for a bundle outside git; in git, migrate takes the dates and the hashes from it",
      };
    }
    const dates = migrateDates(bundle);
    if (dates.refused !== null) {
      return {
        ...why("git-failed", null, null),
        error: `no date taken from git: ${dates.refused}`,
      };
    }
    merge(changes, dates.changes, "dates");
    // The dates as this step leaves them are compared (ADR-099): those git
    // gives a document with no content date, a verified alone too, as
    // migrate-dates gave them before the migration, so either way gives
    // the same result. Taken now, before a step dates one now.
    dated = current();
    if (!ready.inGit) {
      // Outside git, nothing dates a document without a content date: it
      // follows the rules (stamp records it as new), but it may have been
      // dated by git before the bundle was copied out of it, so it is
      // told, for a person to record (ADR-085).
      for (const c of bundle.concepts.values()) {
        if (hasContentDate(c)) continue;
        notes.push({
          path: c.path,
          // No remedy, but what a person decides; a document that does
          // not follow the rules is listed with its own remedy instead.
          reason: NO_CONTENT_DATE,
        });
      }
    }
    if (ready.inGit) {
      const hashed = dates.changes.flatMap((c) => {
        // Only a date taken from a commit vouches for the content.
        if (c.at === null || c.commit === null) return [];
        const text = hashDated(bundle.root, c.text, c.path, c.commit, stamp);
        return text === null ? [] : [{ path: c.path, before: c.before, text }];
      });
      merge(changes, hashed, "hash");
      // gitReady saw the bundle committed: a document git still gives
      // no date is one git ignores. Refused, so the migration stays
      // whole.
      if (dates.uncommitted.length > 0) {
        return {
          ...why("uncommitted-documents", null, null),
          error: `no date taken from git for these documents, which no commit has (ignored by git?): ${dates.uncommitted.join(", ")}; commit them, or move them out of the bundle, then run adaptrace migrate`,
        };
      }
      const backfill = planBackfill(current(), readNow, stamp);
      if ("error" in backfill) return backfill;
      merge(changes, backfill.changes, "hash");
      notes.push(...backfill.skipped);
    }
  }
  // content_sha256 from the hashes an earlier version wrote (ADR-086), on
  // what the steps above left: no git, so in a migrated bundle too. A
  // document it brings to the rules is no longer one a step left.
  const baselined = new Set<string>();
  const based = planBaselines(current(), readNow, stamp);
  for (const c of based) baselined.add(c.path);
  merge(changes, based, "baseline");
  const done = new Set(based.map((c) => c.path));
  // Only the hash steps' notes: one on a missing content date stands.
  for (let n = notes.length - 1; n >= 0; n--) {
    const note = notes[n];
    if (note !== undefined && done.has(note.path)) {
      if (note.reason !== NO_CONTENT_DATE) notes.splice(n, 1);
    }
  }
  // dependency_versions from the dates (ADR-088), once, when the format is
  // raised to 2: what stale showed by the dates stays. Written after the
  // other steps, so a version is that of the content they leave.
  if (config !== null) {
    // The dates as stale read them before this migration, with those git
    // gives (ADR-099); one a later step dates now is not compared.
    merge(
      changes,
      planSeen(current(), readNow, notes, undefined, {
        bundle: dated,
        paths: new Set(bundle.concepts.keys()),
      }),
      "dependencies",
    );
  } else if (baselined.size > 0) {
    // In a migrated bundle, the documents it hashes now are compared from
    // now on: their dependents get an entry from the dates, as for
    // migrate <document> --by.
    merge(
      changes,
      planSeen(current(), readNow, notes, baselined),
      "dependencies",
    );
  }
  return {
    from,
    to: 2,
    changes: [...changes.values()],
    config,
    ...leftOver(current(), notes),
    refused: [],
    confirm: [],
    // One format at a time (ADR-149): what this leaves is committed, and
    // recorded where it has to be, before the next.
    next:
      latest > 2
        ? `adaptrace migrate ${word(bundle.root)}${insideRepository(bundle.root) ? "" : " --no-git"}`
        : null,
  };
}

// What the steps left, as they are told: the notes, and the documents that
// still do not follow the rules, in the bundle `after` the changes.
function leftOver(
  after: Bundle,
  notes: Skipped[],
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
    { migrated: true, method: V1 },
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

// migrate <document> --reviewed (ADR-084): the records made anew from the
// person's review of the whole document, in a migrated bundle.
function planReviewed(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: MigrateOptions,
): { before: string; text: string; kind?: RecordKind } | Failure {
  const [issue] = formIssues(bundle, [path], {
    migrated: true,
    method: V1,
  });
  const concept = bundle.concepts.get(path);
  // A document with no content date, or a legacy timestamp behind a later
  // record, follows the rules, and no other command records it anew. Nor is
  // one refused whose content changed without a record: it has to be recorded
  // before the migration to format 3 (ADR-149).
  if (
    issue === undefined &&
    concept !== undefined &&
    hasContentDate(concept) &&
    asRecorded(concept) !== false &&
    concept.frontmatter.timestamp === undefined
  ) {
    return {
      ...why("already-follows-rules", path, null),
      error: `${path} follows the rules already; record a review with adaptrace review`,
    };
  }
  // validate's errors are fixed by hand first, and a later version's hash
  // is read by that version: nothing else stops the review.
  if (issue?.reason === VALIDATE_ERRORS) {
    return {
      ...why("record-to-fix", path, null),
      error: `${path}: ${issue.reason}; fix them by hand first, then run migrate again`,
    };
  }
  if (issue?.remedy.kind === "update") {
    return {
      ...why("record-from-later-version", path, null),
      error: `${path}: ${issue.reason}; update Adaptrace instead of recording over it`,
    };
  }
  const change = planWholeReview(bundle, path, read, stamp, {
    changed: options.meaningChanged ?? false,
    ack: options.ack ?? [],
    given: options.given ?? false,
    keepRequests: options.keepRequests ?? false,
  });
  if ("error" in change) return change;
  // A review that leaves the document not following the rules is fixed by
  // hand first.
  const [left] = formIssues(
    withFiles(bundle, [{ path, text: change.text }]),
    [path],
    { migrated: true, method: V1 },
  );
  if (left !== undefined) {
    return {
      ...why("record-to-fix", path, null),
      error: `${path}: ${left.reason}, and a review does not fix it; fix it by hand first, then run migrate again`,
    };
  }
  return change;
}
