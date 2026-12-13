// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version. It does what migrate-dates and stamp --backfill did before
// v3.0.0, in one
// plan: the dates taken from git, the hash added where git shows no change
// since the record, and adaptrace.yml with the format. What cannot be done
// without a person is listed; a person who reviewed such a document records
// it with --reviewed.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { planBackfill, planVouched, type Skipped } from "./backfill";
import type { Bundle } from "./bundle";
import { withFiles } from "./bundle";
import {
  CONFIG_FILE,
  configText,
  FORMAT,
  parseConfig,
  readConfig,
} from "./config";
import { type FormIssue, formIssues, VALIDATE_ERRORS } from "./conformance";
import { backfillable, latestRecords, legacyBaseline } from "./drift";
import { comments, parseDocument } from "./frontmatter";
import { BASELINE_KEY, hashable, safeBaseline } from "./hash";
import { git, hasContentDate } from "./history";
import { migrateDates } from "./migrate";
import { insideRepository, migrateBundleCommand } from "./next-command";
import type { RecordKind } from "./record-kind";
import { type Failure, usageError, why } from "./refusal";
import { planWholeReview } from "./review";
import { DATETIME } from "./schema";
import {
  entryHolds,
  entryOf,
  ownOf,
  SEEN_KEY,
  type SeenEntry,
  sameVersion,
  seenFromDates,
  seenKey,
  seenOf,
  UNSAFE_SEEN,
  type Version,
  versionOf,
  withRefreshedSeen,
  writeSeen,
} from "./seen";
import { type Stamp, withModified } from "./stamps";

export type MigrateStep =
  | "dates"
  | "baseline"
  | "hash"
  | "reviewed"
  | "dependencies";

export interface MigrateChange {
  path: string;
  before: string;
  text: string;
  steps: MigrateStep[];
}

export interface MigratePlan {
  changes: MigrateChange[];
  // adaptrace.yml to create (or whose format to raise), or null when the
  // bundle has it.
  config: { path: string; text: string; raised?: boolean } | null;
  // Documents a step left as they are, with why.
  notes: Skipped[];
  // What still does not follow the rules after these changes, with why a
  // step left it, if one did.
  remaining: (FormIssue & { note?: string })[];
}

export interface MigrateOptions {
  // The documents the person named: their word is taken where git cannot
  // tell that the content is as recorded (ADR-079).
  named?: string[];
  // The person reviewed the named documents whole: their review requests
  // go, and the content is recorded with the hash (verified, or generated
  // when the meaning changed).
  reviewed?: boolean;
  meaningChanged?: boolean;
  ack?: string[];
  given?: boolean;
  // Outside git: migrate without dates and hashes from git (ADR-085).
  noGit?: boolean;
}

// The settings file to create, or why the bundle cannot be migrated.
function configPlan(
  bundle: Bundle,
): { path: string; text: string; raised?: boolean } | null | Failure {
  const config = readConfig(bundle.root);
  if (config.state === "newer") {
    return {
      ...why("update-adaptrace", "newer-format", null, null),
      error: `${CONFIG_FILE} has format ${config.format}, newer than ${FORMAT} of this version: update Adaptrace`,
    };
  }
  if (config.state === "invalid") {
    return {
      ...why("fix-by-hand", "invalid-config", null, null),
      error: `${config.message}; fix it by hand`,
    };
  }
  if (config.state === "missing") {
    return { path: CONFIG_FILE, text: configText() };
  }
  // An older format is raised; the other settings stay.
  if (config.format < FORMAT) {
    const before = readFileSync(join(bundle.root, CONFIG_FILE), "utf8");
    const text = before.replace(/^format:.*$/m, `format: ${FORMAT}`);
    const raised = parseConfig(text);
    if (raised.state !== "ok" || raised.format !== FORMAT) {
      return {
        ...why("fix-by-hand", "unsafe-edit", null, null),
        error: `${CONFIG_FILE}: format cannot be raised to ${FORMAT} safely; write it by hand`,
      };
    }
    return { path: CONFIG_FILE, text, raised: true };
  }
  return null;
}

// The text of a document the dates step just dated, with the hash in the
// generated it wrote, or null. migrate-dates dates only a document
// unchanged since its last commit, and dates it with that commit: its
// content is the one recorded, so no git walk is needed (one would find
// an older commit that changed the body without a record).
function hashDated(
  root: string,
  text: string,
  path: string,
  commit: string,
  stamp: Stamp,
): string | null {
  // The commit the date was taken from (gitDate): the content at that
  // commit must be the one now.
  const then = git(root, [
    "rev-parse",
    "-q",
    "--verify",
    `${commit}:./${path}`,
  ]);
  const now = git(root, ["rev-parse", "-q", "--verify", `HEAD:./${path}`]);
  if (then === null || now === null || then.trim() !== now.trim()) return null;
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const fm = parsed.frontmatter;
  // A hash written before, of whatever method, is never written over: it
  // may be a later version's, or tell of a change after it. A review
  // request may be a rewrite nobody reviewed: a hash of the content now
  // would take it as recorded (ADR-070).
  if (!backfillable({ frontmatter: fm, body: parsed.body, path })) return null;
  const latest = latestRecords(fm);
  // A later verified keeps its own record: left to the git check.
  if (latest.length !== 1 || latest[0] !== fm.generated) return null;
  if (!hashable(text)) return null;
  // Entries of dependency_versions move with the content (ADR-092).
  const hashed = safeBaseline(text, path);
  const edited = hashed === null ? null : withRefreshedSeen(text, hashed);
  if (edited === null || comments(edited) < comments(text)) return null;
  // modified does not go back (an --at in the past).
  const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
  return typeof m === "string" &&
    DATETIME.test(m) &&
    new Date(m).getTime() > new Date(stamp.at).getTime()
    ? edited
    : withModified(edited, stamp);
}

// content_sha256 taken from the sha256 that versions before ADR-086 wrote
// in records and review requests (ADR-086): written only where the content
// is the one the newest of them holds, so a change made without a record
// is never taken as recorded. git is not read, so a migrated bundle gets
// it too. What it leaves, the hash step or a person brings to the rules.
function planBaselines(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  for (const concept of bundle.concepts.values()) {
    const fm = concept.frontmatter;
    if (!legacyBaseline(concept)) continue;
    const before = read(concept.path);
    // Not JSON-shaped: validate reports it, fixed by hand (ADR-091).
    if (!hashable(before)) continue;
    // Entries of dependency_versions move with the content (ADR-092).
    const hashed = safeBaseline(before, concept.path);
    const edited = hashed === null ? null : withRefreshedSeen(before, hashed);
    if (edited === null) continue;
    const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
    const later =
      typeof m === "string" &&
      DATETIME.test(m) &&
      new Date(m).getTime() > new Date(stamp.at).getTime();
    out.push({
      path: concept.path,
      before,
      text: later ? edited : withModified(edited, stamp),
    });
  }
  return out;
}

// dependency_versions from the dates (ADR-088): in each document with a
// record that has none, when the format is raised; or, with `hashed`, for
// the documents that had no version before (no content_sha256, or no
// generated with a by and an at), so were not compared: the entries missing
// in those documents, and their dependents' entries for them, which were
// not compared either.
// One that cannot be written safely is noted: stale lists it against each
// dependency until it is reviewed.
function planSeen(
  bundle: Bundle,
  read: (path: string) => string,
  notes: Skipped[],
  hashed?: Set<string>,
  // Documents whose date is read as it was before this migration (in
  // `before`): a review that keeps the version dependents compare with
  // (ADR-088) is no change after them, though it dates the document now.
  datedBefore?: { bundle: Bundle; paths: Set<string> },
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  const frontmatterOf = (p: string) => bundle.concepts.get(p)?.frontmatter;
  for (const concept of bundle.concepts.values()) {
    const fm = concept.frontmatter;
    const had = Object.hasOwn(fm, SEEN_KEY);
    if (hashed === undefined && had) continue;
    const dated = seenFromDates(
      fm,
      concept.path,
      bundle,
      frontmatterOf,
      (p) =>
        (datedBefore?.paths.has(p) === true
          ? datedBefore.bundle
          : bundle
        ).concepts.get(p)?.frontmatter,
    );
    if (dated === null) continue;
    const old = seenOf(fm);
    const next: Record<string, SeenEntry> = Object.fromEntries(old);
    let moved = false;
    for (const [key, value] of Object.entries(dated)) {
      if (old.has(key) && hashed?.has(key.slice(1)) !== true) continue;
      const had = old.get(key);
      if (had !== undefined && JSON.stringify(had) === JSON.stringify(value)) {
        continue;
      }
      if (
        hashed !== undefined &&
        !hashed.has(concept.path) &&
        !hashed.has(key.slice(1))
      ) {
        continue;
      }
      next[key] = value;
      moved = true;
    }
    if (!moved) continue;
    const before = read(concept.path);
    const text = writeSeen(before, next, had ? fm[SEEN_KEY] : undefined);
    if (text === null) {
      notes.push({
        path: concept.path,
        reason: `${UNSAFE_SEEN}; until then, stale lists it against each dependency`,
      });
      continue;
    }
    out.push({ path: concept.path, before, text });
  }
  return out;
}

// The dependents' entries for `path` that hold `old`, given `now`: a
// review that kept the meaning moved its version (ADR-088). Their `of`
// stays: their own content does not change (ADR-092).
function planCarried(
  bundle: Bundle,
  read: (path: string) => string,
  notes: Skipped[],
  path: string,
  old: Version,
  now: Version,
): { path: string; before: string; text: string }[] {
  const out: { path: string; before: string; text: string }[] = [];
  const key = seenKey(path);
  for (const concept of bundle.concepts.values()) {
    const seen = seenOf(concept.frontmatter);
    const entry = seen.get(key);
    if (!entryHolds(entry, old, concept.frontmatter)) continue;
    const next = {
      ...Object.fromEntries(seen),
      [key]: entryOf(now, ownOf(concept.frontmatter)),
    };
    const before = read(concept.path);
    const text = writeSeen(before, next, concept.frontmatter[SEEN_KEY]);
    if (text === null) {
      notes.push({
        path: concept.path,
        reason: `${UNSAFE_SEEN}; until then, stale lists it against ${path}`,
      });
      continue;
    }
    out.push({ path: concept.path, before, text });
  }
  return out;
}

// Merges `next` into `changes`: a later step's text includes the earlier
// one's, as it read it.
function merge(
  changes: Map<string, MigrateChange>,
  next: { path: string; before: string; text: string }[],
  step: MigrateStep,
): void {
  for (const c of next) {
    const earlier = changes.get(c.path);
    changes.set(c.path, {
      path: c.path,
      before: earlier?.before ?? c.before,
      text: c.text,
      steps: [...(earlier?.steps ?? []), step],
    });
  }
}

// Whether git can date and check the whole bundle (ADR-082): a full
// clone with a commit, and the bundle committed, so every document is the
// one its last commit holds. Anything else is refused before a change, so
// a migration is done whole or not at all. Outside git, inGit is false.
function gitReady(bundle: Bundle): { inGit: boolean } | Failure {
  const root = bundle.root;
  if (git(root, ["rev-parse", "--git-dir"]) === null) {
    // A .git above that git cannot read (another owner, a broken gitdir,
    // no git installed) is no outside of git.
    if (insideRepository(root)) {
      return {
        ...why("fix-by-hand", "git-failed", null, null),
        error:
          "git cannot read the repository the bundle is in; run git status there to see why",
      };
    }
    return { inGit: false };
  }
  if (git(root, ["rev-parse", "-q", "--verify", "HEAD"]) === null) {
    return {
      ...why("fix-by-hand", "no-commit", null, null),
      error:
        "the git repository has no commit yet: commit the bundle, then run adaptrace migrate",
    };
  }
  if (git(root, ["rev-parse", "--is-shallow-repository"])?.trim() === "true") {
    return {
      ...why("fix-by-hand", "shallow-clone", null, null),
      error:
        "a shallow clone, whose commit dates are not each file's own: fetch the whole history with git fetch --unshallow, then run adaptrace migrate",
    };
  }
  const status = git(root, [
    "status",
    "--porcelain",
    "-z",
    "--untracked-files=all",
    "--",
    ".",
  ]);
  if (status === null) {
    return {
      ...why("fix-by-hand", "git-failed", null, null),
      error: "git status failed in the bundle; run it to see why",
    };
  }
  if (status.trim() !== "") {
    // -z: paths as they are, not quoted. A rename or copy gives its
    // source as the next entry, without a status.
    const entries = status.split("\0");
    const files: string[] = [];
    for (let n = 0; n < entries.length; n++) {
      const e = entries[n] ?? "";
      if (e.length <= 3) continue;
      files.push(e.slice(3));
      if (/^[RC]/.test(e)) n++;
    }
    return {
      ...why("fix-by-hand", "uncommitted-changes", null, null),
      error: `the bundle has changes not committed (${files.slice(0, 5).join(", ")}${files.length > 5 ? ", ..." : ""}): commit or stash them, then run adaptrace migrate, so the migration is a change of its own`,
    };
  }
  // A document git ignores has no commit, whatever records it has: git
  // vouches for none of it.
  const ignored = git(root, [
    "ls-files",
    "-z",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--",
    ".",
  ]);
  if (ignored === null) {
    return {
      ...why("fix-by-hand", "git-failed", null, null),
      error: "git ls-files failed in the bundle; run it to see why",
    };
  }
  const outside = ignored
    .split("\0")
    .filter(
      (p) => bundle.concepts.has(p) || bundle.invalid.some((e) => e.path === p),
    );
  if (outside.length > 0) {
    return {
      ...why("fix-by-hand", "ignored-files", null, null),
      error: `these documents are in files git ignores: ${outside.join(", ")}; commit them, or move them out of the bundle, then run adaptrace migrate`,
    };
  }
  return { inGit: true };
}

// The note of migrate --no-git on a document that follows the rules but
// has no date of its content, which git may have given (ADR-085).
const GIT_COULD_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy";
// Beside a remedy that records: which of them dates the document.
const GIT_COULD_DATE_RECORDS = `${GIT_COULD_DATE} (once the bundle is migrated, adaptrace migrate <document> --reviewed records a date; --by does not)`;
const NO_CONTENT_DATE =
  "no date of its content (generated), which git could have given: if git dated it, migrate the bundle where it is in git, not this copy; if not, once the bundle is migrated, record it with adaptrace migrate <document> --reviewed --by <you>, which writes created too";

export function planMigrate(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
  options: MigrateOptions = {},
): MigratePlan | Failure {
  const config = configPlan(bundle);
  if (config !== null && "error" in config) return config;
  const changes = new Map<string, MigrateChange>();
  const notes: Skipped[] = [];
  const current = () =>
    withFiles(
      bundle,
      [...changes.values()].map((c) => ({ path: c.path, text: c.text })),
    );
  const readNow = (path: string) => changes.get(path)?.text ?? read(path);
  // The bundle the dates are compared in for dependency_versions: as it
  // was before this migration, or, in the first one, with the dates git
  // gives (ADR-099).
  let dated = bundle;
  const named = options.named;
  // The first migration has no adaptrace.yml; one with an older format
  // was migrated, and only the steps after it are taken.
  const first = config !== null && config.raised !== true;
  // --no-git is for the first migration of a bundle outside git: after
  // it, no command looks at git (ADR-085).
  if (options.noGit && (!first || named !== undefined)) {
    return {
      ...why("fix-command", "no-git-in-migrated", null, null),
      error:
        "--no-git is for the first migration of a bundle outside git; a migrated bundle does not look at git",
    };
  }

  if (named !== undefined) {
    // Before the first migration, every document is brought to the rules
    // by migrate on the whole bundle (ADR-085): it takes dates and hashes
    // from git, which a record made now would lose.
    if (config !== null) {
      return {
        ...why(
          "migrate-bundle",
          "bundle-not-migrated",
          null,
          migrateBundleCommand(bundle.root),
        ),
        error:
          "the bundle is not migrated yet: run adaptrace migrate on the whole bundle first, then name the documents it lists",
      };
    }
    if (options.reviewed) {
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
  } else if (first) {
    // The first migration: dates and hashes from git (ADR-085).
    const ready = gitReady(bundle);
    if ("error" in ready) return ready;
    if (!ready.inGit && !options.noGit) {
      return {
        ...why("fix-command", "not-git", null, null),
        error:
          "not a git repository: migrate the bundle in a git clone, which takes the dates and the hashes from git; or give --no-git to migrate it without them (a document left without a date or a hash is listed, for a person to record)",
      };
    }
    if (ready.inGit && options.noGit) {
      return {
        ...why("fix-command", "no-git-in-git", null, null),
        error:
          "--no-git is for a bundle outside git; in git, migrate takes the dates and the hashes from it",
      };
    }
    const dates = migrateDates(bundle);
    if (dates.refused !== null) {
      return {
        ...why("fix-by-hand", "git-failed", null, null),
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
          ...why("fix-by-hand", "uncommitted-documents", null, null),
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
  if (named === undefined) {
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
  }
  // dependency_versions from the dates (ADR-088), once, when the format is
  // raised to 2: what stale showed by the dates stays. Written after the
  // other steps, so a version is that of the content they leave.
  if (named === undefined && config !== null) {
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
  } else if (named === undefined && baselined.size > 0) {
    // In a migrated bundle, the documents it hashes now are compared from
    // now on: their dependents get an entry from the dates, as for
    // migrate <document> --by.
    merge(
      changes,
      planSeen(current(), readNow, notes, baselined),
      "dependencies",
    );
  }
  // A migrated bundle is only listed: git is not asked after the first
  // migration (ADR-085).
  const after = current();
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
    { migrated: true },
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
    changes: [...changes.values()],
    // The data format is declared by the migration of the whole bundle
    // (ADR-082), not for named documents.
    config: named === undefined ? config : null,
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
  const [issue] = formIssues(bundle, [path]);
  const concept = bundle.concepts.get(path);
  // A document with no content date, or a legacy timestamp behind a later
  // record, follows the rules, and no other command records it anew.
  if (
    issue === undefined &&
    concept !== undefined &&
    hasContentDate(concept) &&
    concept.frontmatter.timestamp === undefined
  ) {
    return {
      ...why("nothing-to-do", "already-follows-rules", path, null),
      error: `${path} follows the rules already; record a review with adaptrace review`,
    };
  }
  // validate's errors are fixed by hand first, and a later version's hash
  // is read by that version: nothing else stops the review.
  if (issue?.reason === VALIDATE_ERRORS) {
    return {
      ...why("fix-by-hand", "record-to-fix", path, null),
      error: `${path}: ${issue.reason}; fix them by hand first, then run migrate again`,
    };
  }
  if (issue?.remedy.kind === "update") {
    return {
      ...why("update-adaptrace", "record-from-later-version", path, null),
      error: `${path}: ${issue.reason}; update Adaptrace instead of recording over it`,
    };
  }
  const change = planWholeReview(bundle, path, read, stamp, {
    changed: options.meaningChanged ?? false,
    ack: options.ack ?? [],
    given: options.given ?? false,
  });
  if ("error" in change) return change;
  // A review that leaves the document not following the rules is fixed by
  // hand first.
  const [left] = formIssues(withFiles(bundle, [{ path, text: change.text }]), [
    path,
  ]);
  if (left !== undefined) {
    return {
      ...why("fix-by-hand", "record-to-fix", path, null),
      error: `${path}: ${left.reason}, and a review does not fix it; fix it by hand first, then run migrate again`,
    };
  }
  return change;
}
