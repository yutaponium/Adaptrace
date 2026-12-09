// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version. It does what migrate-dates and stamp --backfill did before
// v3.0.0, in one
// plan: the dates taken from git, the hash added where git shows no change
// since the record, and adaptrace.yml with the format. What cannot be done
// without a person is listed; a person who reviewed such a document records
// it with --reviewed.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { insideRepository, planBackfill, type Skipped } from "./backfill";
import type { Bundle } from "./bundle";
import { withFiles } from "./bundle";
import {
  CONFIG_FILE,
  configText,
  FORMAT,
  parseConfig,
  readConfig,
} from "./config";
import {
  adviceOf,
  type FormIssue,
  formIssues,
  reviewedAdvice,
  VALIDATE_ERRORS,
} from "./conformance";
import { backfillable, latestRecords, unhashedRequest } from "./drift";
import { comments, parseDocument, safeEdit } from "./frontmatter";
import { recordHash, textHashedStamp } from "./hash";
import { git, hasContentDate } from "./history";
import { migrateDates } from "./migrate";
import { planWholeReview } from "./review";
import { DATETIME } from "./schema";
import { type Stamp, withModified } from "./stamps";

export type MigrateStep = "dates" | "hash" | "reviewed";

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
}

// The settings file to create, or why the bundle cannot be migrated.
function configPlan(
  bundle: Bundle,
): { path: string; text: string; raised?: boolean } | null | { error: string } {
  const config = readConfig(bundle.root);
  if (config.state === "newer") {
    return {
      error: `${CONFIG_FILE} has format ${config.format}, newer than ${FORMAT} of this version: update Adaptrace`,
    };
  }
  if (config.state === "invalid") {
    return { error: `${config.message}; fix it by hand` };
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
  at: string,
  stamp: Stamp,
): string | null {
  // The date is of the last commit that named the file, merges left out
  // (migrate-dates): the content at that commit must be the one now, or a
  // merge changed it after.
  const commit = git(root, ["log", "-1", "--format=%H%x00%aI", "--", path])
    ?.trim()
    .split("\0");
  if (
    commit === undefined ||
    commit.length !== 2 ||
    new Date(commit[1] ?? "").getTime() !== new Date(at).getTime()
  ) {
    return null;
  }
  const then = git(root, [
    "rev-parse",
    "-q",
    "--verify",
    `${commit[0]}:./${path}`,
  ]);
  const now = git(root, ["rev-parse", "-q", "--verify", `HEAD:./${path}`]);
  if (then === null || now === null || then.trim() !== now.trim()) return null;
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const fm = parsed.frontmatter;
  // A hash written before, of whatever method, is never written over: it
  // may be a later version's, or tell of a change after it.
  if (recordHash(fm.generated).kind !== "none") return null;
  // A review request without a hash may be a rewrite nobody reviewed: a
  // hash of the content now would take it as recorded (ADR-070).
  if (unhashedRequest(fm)) return null;
  const latest = latestRecords(fm);
  // A later verified keeps its own record: left to the git check.
  if (latest.length !== 1 || latest[0] !== fm.generated) return null;
  const edited = safeEdit(text, {
    generated: textHashedStamp(
      fm.generated as Record<string, unknown>,
      text,
      path,
    ),
  });
  if (edited === null || comments(edited) < comments(text)) return null;
  // modified does not go back (an --at in the past).
  const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
  return typeof m === "string" &&
    DATETIME.test(m) &&
    new Date(m).getTime() > new Date(stamp.at).getTime()
    ? edited
    : withModified(edited, stamp);
}

function parsedFrontmatter(text: string): Record<string, unknown> {
  const parsed = parseDocument(text);
  return parsed.ok && parsed.frontmatter !== null ? parsed.frontmatter : {};
}

// Whether the dates step must give `fm` its date: a generated with a by
// and no at. A record without by is fixed by hand.
function undated(fm: Record<string, unknown>): boolean {
  const g = fm.generated;
  if (g === null || typeof g !== "object" || Array.isArray(g)) return false;
  const { by, at } = g as Record<string, unknown>;
  return typeof by === "string" && by.trim() !== "" && at === undefined;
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
function gitReady(bundle: Bundle): { inGit: boolean } | { error: string } {
  const root = bundle.root;
  if (git(root, ["rev-parse", "--git-dir"]) === null) {
    // A .git above that git cannot read (another owner, a broken gitdir,
    // no git installed) is no outside of git.
    if (insideRepository(root)) {
      return {
        error:
          "git cannot read the repository the bundle is in; run git status there to see why",
      };
    }
    return { inGit: false };
  }
  if (git(root, ["rev-parse", "-q", "--verify", "HEAD"]) === null) {
    return {
      error:
        "the git repository has no commit yet: commit the bundle, then run adaptrace migrate",
    };
  }
  if (git(root, ["rev-parse", "--is-shallow-repository"])?.trim() === "true") {
    return {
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
    return { error: "git status failed in the bundle; run it to see why" };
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
    return { error: "git ls-files failed in the bundle; run it to see why" };
  }
  const outside = ignored
    .split("\0")
    .filter(
      (p) => bundle.concepts.has(p) || bundle.invalid.some((e) => e.path === p),
    );
  if (outside.length > 0) {
    return {
      error: `these documents are in files git ignores: ${outside.join(", ")}; commit them, or move them out of the bundle, then run adaptrace migrate`,
    };
  }
  return { inGit: true };
}

// Whether the bundle at `root` is in a git repository, even one git
// cannot read.
function repositoryAt(root: string): boolean {
  return (
    git(root, ["rev-parse", "--git-dir"]) !== null || insideRepository(root)
  );
}

export function planMigrate(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
  options: MigrateOptions = {},
): MigratePlan | { error: string } {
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
  const named = options.named;
  // Once the bundle follows this format, migrate on the whole bundle
  // dates nothing: a document without a record is a new one a person
  // records with stamp, and git dates no content for them (the first
  // migration took the dates a bundle dated by git had). It still adds
  // the hash where git shows no change since the record, as to documents
  // written by hand after init, and lists what does not follow the rules.
  const rerun = named === undefined && config === null;
  // Whether the hash step ran on a rerun: outside git or in a shallow
  // clone, it does not, and the bundle is only listed.
  let rerunHashed = false;
  // Why it did not run, told beside each document it would have hashed.
  let rerunSkipped: string | null = null;

  if (options.reviewed) {
    if (named === undefined || named.length === 0) {
      return { error: "--reviewed needs the documents you reviewed" };
    }
    for (const path of [...new Set(named)]) {
      // The documents planned before this one are part of the bundle it
      // is checked against: a dependency's new record is seen.
      const before = current();
      const [issue] = formIssues(before, [path]);
      const concept = before.concepts.get(path);
      // A document with no content date follows the rules, but outside git
      // nothing else dates it before adaptrace.yml lets stamp run: the
      // review records it with generated (ADR-084). A legacy timestamp
      // behind a later record follows them too, and no other command
      // removes it.
      if (
        issue === undefined &&
        concept !== undefined &&
        hasContentDate(concept) &&
        concept.frontmatter.timestamp === undefined
      ) {
        return {
          error: `${path} follows the rules already; record a review with adaptrace review`,
        };
      }
      // validate's errors are fixed by hand first, and a later version's
      // hash is read by that version: nothing else stops the review from
      // making the records anew (ADR-084).
      // A generated without at, before the bundle is migrated: in git, the
      // whole bundle's migrate takes its date from the commits, which a
      // review with today's date would lose. Outside git nothing does.
      if (
        issue?.remedy.kind === "migrate" &&
        issue.remedy.whole === true &&
        repositoryAt(bundle.root)
      ) {
        return {
          error: `${path}: ${issue.reason}: ${adviceOf(issue)}, before you record a review of it`,
        };
      }
      if (issue?.reason === VALIDATE_ERRORS) {
        return {
          error: `${path}: ${issue.reason}; fix them by hand first, then run migrate again`,
        };
      }
      if (issue?.remedy.kind === "update") {
        return {
          error: `${path}: ${issue.reason}; update Adaptrace instead of recording over it`,
        };
      }
      const change = planWholeReview(before, path, readNow, stamp, {
        changed: options.meaningChanged ?? false,
        ack: options.ack ?? [],
        given: options.given ?? false,
      });
      if ("error" in change) return { error: change.error };
      // A review that leaves the document not following the rules (a
      // record without by or a readable at, for example) is fixed by hand
      // first.
      const [left] = formIssues(
        withFiles(before, [{ path, text: change.text }]),
        [path],
      );
      if (left !== undefined) {
        return {
          error: `${path}: ${left.reason}, and a review does not fix it; fix it by hand first, then run migrate again`,
        };
      }
      changes.set(path, {
        path,
        before: changes.get(path)?.before ?? change.before,
        text: change.text,
        steps: ["reviewed"],
      });
    }
  } else if (!rerun) {
    // The dates first: the hash goes into the generated they write.
    if (named === undefined) {
      const ready = gitReady(bundle);
      if ("error" in ready) return ready;
      if (!ready.inGit) {
        // Outside git, no date nor hash comes from git: a document that
        // needs either is refused before anything is written, so a
        // migration is done whole or not at all. created and modified are
        // then taken from each document's own record, as migrate-dates
        // does.
        const need = [...bundle.concepts.values()]
          .filter((c) => !hasContentDate(c) || backfillable(c.frontmatter))
          .map((c) => c.path);
        if (need.length > 0) {
          return {
            error: `not a git repository, and these documents need a date or a hash from git: ${need.join(", ")}; migrate the bundle in a git clone; outside git, add the hash of each document you checked with adaptrace migrate <document>... --by <you>, and for each of the others, ${reviewedAdvice}`,
          };
        }
      }
      const dates = migrateDates(bundle);
      if (dates.refused !== null) {
        return { error: `no date taken from git: ${dates.refused}` };
      }
      merge(changes, dates.changes, "dates");
      const hashed = dates.changes.flatMap((c) => {
        // Only a date taken from a commit vouches for the content.
        if (c.at === null || !c.fromCommit) return [];
        const text = hashDated(bundle.root, c.text, c.path, c.at, stamp);
        return text === null ? [] : [{ path: c.path, before: c.before, text }];
      });
      merge(changes, hashed, "hash");
      // gitReady saw the bundle committed: a document git still gives
      // no date is one git ignores. Refused, so the migration stays
      // whole.
      if (dates.uncommitted.length > 0) {
        return {
          error: `no date taken from git for these documents, which no commit has (ignored by git?): ${dates.uncommitted.join(", ")}; commit them, or move them out of the bundle, then run adaptrace migrate`,
        };
      }
      for (const path of dates.unreadable) {
        notes.push({
          path,
          reason: `generated has no by or no readable at: ${reviewedAdvice}`,
          remedy: { kind: "reviewed" },
        });
      }
      for (const path of dates.timestampOnly) {
        notes.push({
          path,
          reason: `only the legacy timestamp: ${reviewedAdvice}`,
          remedy: { kind: "reviewed" },
        });
      }
    }
    // A named document whose generated has no at is dated by the whole
    // bundle's migrate, from git: not by a stamp with today's date.
    const inRepository = repositoryAt(bundle.root);
    const undatedNamed = new Set(
      (named ?? []).filter((p) => undated(parsedFrontmatter(readNow(p)))),
    );
    const backfill = planBackfill(current(), readNow, stamp, named);
    if ("error" in backfill) {
      // Outside git with nothing to hash, there is nothing to add.
      if (
        named !== undefined ||
        [...current().concepts.values()].some((c) =>
          backfillable(c.frontmatter),
        )
      ) {
        return { error: backfill.error };
      }
    } else {
      merge(changes, backfill.changes, "hash");
      // A document the dates step noted keeps that one note.
      const dated = new Set(notes.map((n) => n.path));
      notes.push(
        ...backfill.skipped
          .filter(
            (s) =>
              (named !== undefined ||
                s.reason !== "its latest record has a hash already") &&
              !dated.has(s.path),
          )
          .map(
            (s): Skipped =>
              undatedNamed.has(s.path)
                ? // Outside git, migrate on the whole bundle takes no date
                  // from git, and refuses this document.
                  config === null || !inRepository
                  ? {
                      path: s.path,
                      reason: `its generated has no at: ${reviewedAdvice}`,
                      remedy: { kind: "reviewed" },
                    }
                  : {
                      path: s.path,
                      reason: "its generated has no at",
                      remedy: { kind: "migrate", whole: true },
                    }
                : s,
          ),
      );
    }
  }
  if (rerun) {
    // As the first migration: changes not committed are refused before
    // the hash is written, so a write that stops part way can be undone
    // with git restore without losing them. Here the bundle is only
    // listed, with the reason beside each document left.
    const ready = gitReady(bundle);
    const backfill =
      "error" in ready ? ready : planBackfill(current(), readNow, stamp);
    if (!("error" in backfill)) {
      rerunHashed = true;
      merge(changes, backfill.changes, "hash");
      notes.push(
        ...backfill.skipped.filter(
          (s) => s.reason !== "its latest record has a hash already",
        ),
      );
    } else {
      // The error says what lets it run (commit, fetch the history):
      // then migrate adds the hash, so the remedy stays migrate.
      rerunSkipped = `no hash added: ${backfill.error}`;
    }
  }
  const after = current();
  // A document a step left: the issue stays, and why the step left it
  // goes beside it. A step that tried and could not is no mechanical fix.
  // The first step's note is kept: the dates step tells what to do first.
  const noted = new Map<string, Skipped>();
  for (const n of notes) {
    if (n.reason === "its latest record has a hash already") continue;
    if (!noted.has(n.path)) noted.set(n.path, n);
  }
  const remaining = formIssues(
    after,
    named === undefined ? undefined : [...new Set(named)],
  ).map((i) => {
    const left = noted.get(i.path);
    // A hash step that did not run leaves nothing migrate can do now; the
    // remedy stays migrate, once what stopped it is fixed.
    if (rerun && !rerunHashed && i.mechanical) {
      const why = left?.reason ?? rerunSkipped ?? undefined;
      return {
        ...i,
        ...(why === undefined ? {} : { note: why }),
        ...(left?.remedy === undefined ? {} : { remedy: left.remedy }),
        mechanical: false,
      };
    }
    // The step that left it tells what to do (ADR-084): its remedy goes
    // in place of the entry check's, which would send it back to migrate.
    // validate's errors are fixed first, whatever the step said.
    return left === undefined || i.reason === VALIDATE_ERRORS
      ? i
      : {
          ...i,
          note: left.reason,
          ...(left.remedy === undefined ? {} : { remedy: left.remedy }),
          mechanical: false,
        };
  });
  return {
    changes: [...changes.values()],
    // The data format is declared once the mechanical steps ran on the
    // whole bundle (ADR-082), not for named documents: a run that cannot
    // do them all is refused before.
    config: named === undefined ? config : null,
    notes,
    remaining,
  };
}
