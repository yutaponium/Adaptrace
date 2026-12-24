// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version, one format at a time (ADR-149). To format 2, the first time: the
// dates taken from git, the hash added where git shows no change since the
// record, and adaptrace.yml with the format. To format 3: to3.ts. What cannot
// be done without a person is listed; of a document named, a person's word or
// review is recorded (--by, --stamp, --reviewed).
import {
  insideRepository,
  migrateBundleCommand,
  word,
} from "../../checks/next-command";
import { type Failure, why } from "../../checks/refusal";
import type { Bundle } from "../../core/bundle";
import {
  CONFIG_FILE,
  configText,
  FORMAT,
  readConfig,
  unusableConfig,
} from "../../core/config";
import { V2 } from "../../core/hash";
import { hasContentDate } from "../../core/history";
import type { Stamp } from "../../core/stamps";
import { raisedConfig } from "./config";
import { hashDated, migrateDates, planBackfill } from "./format1";
import { planBaselines, planSeen } from "./format2/baselines";
import { V1 } from "./format2/hash";
import { isOlder, planNamed3 } from "./format3";
import { gitReady } from "./git";
import { gathering, leftOver, NO_CONTENT_DATE, planNamed } from "./named";
import {
  type MigrateOptions,
  type MigratePlan,
  merge,
  type Read,
} from "./plan";
import { planFormat3 } from "./to3";

export type { MigrateOptions, MigratePlan } from "./plan";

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
  // One more is for the documents of an earlier format that a merge brought in.
  const olds =
    from !== null && from > 2 && [...bundle.concepts.values()].some(isOlder);
  const asksGit =
    named === undefined &&
    (from === null || (from === 2 && latest > 2) || olds);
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
      : from > 2
        ? planNamed3(bundle, read, stamp, named, options)
        : planNamed(bundle, read, stamp, named, options);
  }
  if ((from === 2 && latest > 2) || olds) {
    return planFormat3(bundle, read, stamp, {
      noGit: options.noGit ?? false,
      from: olds ? 3 : 2,
    });
  }
  if (from !== null && from > 2) {
    return {
      from,
      to: from,
      changes: [],
      config: null,
      ...leftOver(bundle, [], V2),
      refused: [],
      confirm: [],
      next: null,
    };
  }
  return planFormat2(bundle, read, stamp, options.noGit ?? false, from, latest);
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
    ...leftOver(current(), notes, V1),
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
