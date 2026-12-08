// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version. It does what migrate-dates and stamp --backfill did, in one
// plan: the dates taken from git, the hash added where git shows no change
// since the record, and adaptrace.yml with the format. What cannot be done
// without a person is listed; a person who reviewed such a document records
// it with --reviewed.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { planBackfill } from "./backfill";
import type { Bundle } from "./bundle";
import { withFiles } from "./bundle";
import {
  CONFIG_FILE,
  configText,
  FORMAT,
  parseConfig,
  readConfig,
} from "./config";
import { type FormIssue, formIssues } from "./conformance";
import {
  backfillable,
  latestRecords,
  unhashedRequest,
  wellFormedRecord,
} from "./drift";
import { comments, parseDocument, safeEdit } from "./frontmatter";
import { dependencyTarget } from "./graph";
import { recordHash, textHashedStamp } from "./hash";
import { git, hasContentDate, reviewRequests } from "./history";
import { migrateDates } from "./migrate";
import { frontmatterMoved } from "./review";
import { DATETIME } from "./schema";
import { hiddenError, planStamp } from "./stamp";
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
  notes: { path: string; reason: string }[];
  // Why a whole step did not run (outside git, for example).
  stepErrors: string[];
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

// Advice written for stamp --backfill, which migrate does now.
function asMigrate(text: string): string {
  // A request without a hash is settled with a review of the whole
  // document, which migrate --reviewed records.
  if (/^it (has|is a draft with) a review request without a hash/.test(text)) {
    return "it has a review request without a hash: review it, then run adaptrace migrate <document> --reviewed --by <you>";
  }
  return text.replaceAll("adaptrace stamp --backfill", "adaptrace migrate");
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

export function planMigrate(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
  options: MigrateOptions = {},
): MigratePlan | { error: string } {
  const config = configPlan(bundle);
  if (config !== null && "error" in config) return config;
  const changes = new Map<string, MigrateChange>();
  const notes: { path: string; reason: string }[] = [];
  const stepErrors: string[] = [];
  const current = () =>
    withFiles(
      bundle,
      [...changes.values()].map((c) => ({ path: c.path, text: c.text })),
    );
  const readNow = (path: string) => changes.get(path)?.text ?? read(path);
  const named = options.named;
  let hashStepFailed = false;

  if (options.reviewed) {
    if (named === undefined || named.length === 0) {
      return { error: "--reviewed needs the documents you reviewed" };
    }
    const issues = new Map(formIssues(bundle, named).map((i) => [i.path, i]));
    for (const path of [...new Set(named)]) {
      const issue = issues.get(path);
      if (issue === undefined) {
        return {
          error: `${path} follows the rules already; record a review with adaptrace review`,
        };
      }
      if (issue.reason.includes("a later version wrote")) {
        return {
          error: `${path}: ${issue.reason}; update Adaptrace instead of recording over it`,
        };
      }
      if (issue.reason === "validate reports errors in it") {
        return { error: `validate reports errors in ${path}; fix them first` };
      }
      // A record a review cannot fix: the legacy timestamp would stay the
      // date of its content, and a record without by or a readable at
      // stays one.
      const fmNow = parsedFrontmatter(read(path));
      if (undated(fmNow)) {
        return {
          error: `${path}: its generated has no at; run adaptrace migrate on the whole bundle first, which takes it from git`,
        };
      }
      // Read from the frontmatter, not the first issue: a request issue
      // comes before the record's.
      const latestNow = latestRecords(fmNow);
      if (latestNow.some((e) => typeof e === "string")) {
        return {
          error: `${path}: its latest record is the legacy timestamp; write generated: { by, at } by hand first, then run migrate again`,
        };
      }
      // A record without by or a readable at, before the check below:
      // latestRecords leaves it out, so it would look never recorded.
      const v = fmNow.verified;
      const records = [
        ...(fmNow.generated === undefined ? [] : [fmNow.generated]),
        ...(Array.isArray(v) ? v : v === undefined ? [] : [v]),
      ];
      if (records.some((e) => !wellFormedRecord(e))) {
        return {
          error: `${path}: a record has no by, or no at with a time and a UTC offset; write the record as { by, at } by hand first, then run migrate again`,
        };
      }
      // Never recorded: a review of no recorded content would date it, as
      // review refuses.
      if (latestNow.length === 0 && !options.meaningChanged) {
        return {
          error: `${path} has no record of its content (generated); give --meaning-changed to record it with generated`,
        };
      }
      // A review_requested that is no list nor mapping is fixed by hand:
      // removing it would drop a request nobody can read.
      const rawRequests = fmNow.review_requested;
      if (
        rawRequests !== undefined &&
        rawRequests !== null &&
        typeof rawRequests !== "object"
      ) {
        return {
          error: `${path}: review_requested is not a list; fix it by hand first`,
        };
      }
      // Every review request goes: the person reviewed the whole document.
      const before = read(path);
      const parsed = parseDocument(before);
      if (!parsed.ok || parsed.frontmatter === null) {
        return { error: `${path} cannot be read; fix its frontmatter first` };
      }
      const requests = parsed.frontmatter.review_requested;
      // A single mapping written by hand goes too: read it as one entry.
      const settled = (
        Array.isArray(requests)
          ? requests
          : requests !== null && typeof requests === "object"
            ? [requests]
            : []
      )
        .map((e) =>
          e !== null && typeof e === "object"
            ? (e as Record<string, unknown>).because
            : undefined,
        )
        .filter((b): b is string => typeof b === "string")
        .map((b) => dependencyTarget(bundle, b, path))
        .filter((b): b is string => b !== null);
      let text = before;
      if (requests !== undefined) {
        const edited = safeEdit(before, {}, ["review_requested"]);
        if (edited === null || comments(edited) < comments(before)) {
          return {
            error: `${path}: review_requested cannot be removed safely; edit it by hand`,
          };
        }
        text = edited;
      }
      // An entry stale cannot read was never shown as a request: removing
      // it would drop it without anyone being told, as review refuses.
      const entries = Array.isArray(requests)
        ? requests
        : requests !== null && typeof requests === "object"
          ? [requests]
          : [];
      if (
        entries.some(
          (e) =>
            reviewRequests({ frontmatter: { review_requested: [e] } })
              .length !== 1,
        )
      ) {
        return {
          error: `${path} has a review request stale cannot read (no by, or an at without a UTC offset, for example); fix it by hand first`,
        };
      }
      // A title, dependency key or sources changed by hand after a hashed
      // record is recorded first, as review refuses (ADR-078).
      const concept = bundle.concepts.get(path);
      if (concept !== undefined && frontmatterMoved(concept) === true) {
        return {
          error: `${path}: its title, dependency keys or sources changed after its newest record or request without a record; record that change with adaptrace stamp first, or undo a dependency edited by hand and make it with adaptrace link`,
        };
      }
      // The documents planned before this one are part of the bundle it
      // is checked against: a dependency's new record is seen.
      const withoutRequests = withFiles(current(), [{ path, text }]);
      // A dependency newer than the document is acknowledged, whether
      // the meaning changed or not, as review does.
      const hidden = hiddenError(withoutRequests, path, [
        ...(options.ack ?? []),
        ...settled,
      ]);
      if (hidden !== null) return { error: hidden };
      const stamped = planStamp(
        withoutRequests,
        [path],
        (p) => (p === path ? text : readNow(p)),
        stamp,
        {
          verified: !options.meaningChanged,
          given: options.given ?? false,
          // The requests settled here were reviewed with the document.
          ack: [...(options.ack ?? []), ...settled],
        },
      );
      if ("error" in stamped) {
        return {
          error: stamped.error.replace(
            "to record a review, use --verified",
            "to record the review, leave out --meaning-changed",
          ),
        };
      }
      for (const c of stamped.changes) {
        changes.set(c.path, {
          path: c.path,
          before,
          text: c.text,
          steps: ["reviewed"],
        });
      }
    }
  } else {
    // The dates first: the hash goes into the generated they write.
    if (named === undefined) {
      const dates = migrateDates(bundle);
      if (dates.refused !== null) {
        // Outside git, nothing to date is no step left undone: only a
        // generated without its at needs the date. In a shallow clone, a
        // full clone would date every document without a record too.
        const shallow = dates.refused.startsWith("a shallow clone");
        if (
          [...bundle.concepts.values()].some(
            (c) => undated(c.frontmatter) || (shallow && !hasContentDate(c)),
          )
        ) {
          stepErrors.push(`no date taken from git: ${dates.refused}`);
        } else {
          // created and modified are recommended, not the rules: a
          // document left without them is told, not counted as a step
          // not run.
          for (const c of bundle.concepts.values()) {
            if (
              c.frontmatter.created === undefined ||
              c.frontmatter.modified === undefined
            ) {
              notes.push({
                path: c.path,
                reason: shallow
                  ? "created or modified not written: a shallow clone; run migrate in a full clone"
                  : "created or modified not written: outside git",
              });
            }
          }
        }
      } else {
        // Once the bundle follows this format, a document without a
        // record is a new one: a person records it with stamp, and git
        // dates no content for them (the first migration took the dates
        // a bundle dated by git had).
        const migrated = config === null;
        const recorded = (path: string) =>
          !migrated ||
          bundle.concepts.get(path)?.frontmatter.generated !== undefined;
        const dated = dates.changes.filter((c) => recorded(c.path));
        dates.uncommitted = dates.uncommitted.filter(recorded);
        merge(changes, dated, "dates");
        const hashed = dated.flatMap((c) => {
          // Only a date taken from a commit vouches for the content.
          if (c.at === null || !c.fromCommit) return [];
          const text = hashDated(bundle.root, c.text, c.path, c.at, stamp);
          return text === null
            ? []
            : [{ path: c.path, before: c.before, text }];
        });
        merge(changes, hashed, "hash");
      }
      for (const path of dates.uncommitted) {
        notes.push({
          path,
          reason:
            "no date taken from git: not committed, or changed since the last commit; commit it (or undo the change), then run adaptrace migrate on the bundle",
        });
      }
      for (const path of dates.unreadable) {
        notes.push({
          path,
          reason: "generated has no by or no readable at: fix it by hand",
        });
      }
      for (const path of dates.timestampOnly) {
        notes.push({
          path,
          reason:
            "only the legacy timestamp: write generated: { by, at } by hand",
        });
      }
    }
    // A named document whose generated has no at is dated by the whole
    // bundle's migrate, from git: not by a stamp with today's date.
    const undatedNamed = new Set(
      (named ?? []).filter((p) => undated(parsedFrontmatter(readNow(p)))),
    );
    const backfill = planBackfill(current(), readNow, stamp, named);
    if ("error" in backfill) {
      if (named !== undefined) return { error: asMigrate(backfill.error) };
      // Outside git, nothing to hash is no step left undone.
      if (
        [...current().concepts.values()].some((c) =>
          backfillable(c.frontmatter),
        )
      ) {
        stepErrors.push(`no hash added: ${asMigrate(backfill.error)}`);
        hashStepFailed = true;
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
          .map((s) => ({
            path: s.path,
            reason: undatedNamed.has(s.path)
              ? "its generated has no at: run adaptrace migrate on the whole bundle first, which takes it from git"
              : asMigrate(s.reason),
          })),
      );
    }
  }
  const after = current();
  // A document a step left: the issue stays, and why the step left it
  // goes beside it. A step that tried and could not is no mechanical fix.
  // The first step's note is kept: the dates step tells what to do first.
  const noted = new Map<string, string>();
  for (const n of notes) {
    if (n.reason === "its latest record has a hash already") continue;
    if (!noted.has(n.path)) noted.set(n.path, n.reason);
  }
  const remaining = formIssues(
    after,
    named === undefined ? undefined : [...new Set(named)],
  ).map((i) => {
    const note = noted.get(i.path);
    // A hash step that did not run leaves nothing migrate can do now.
    if (hashStepFailed && i.mechanical) {
      return {
        ...i,
        ...(note === undefined ? {} : { note }),
        mechanical: false,
      };
    }
    return note === undefined ? i : { ...i, note, mechanical: false };
  });
  return {
    changes: [...changes.values()],
    // The data format is declared once the mechanical steps ran on the
    // whole bundle (ADR-082): not for named documents, nor when git could
    // not date or check them.
    config: named === undefined && stepErrors.length === 0 ? config : null,
    notes,
    stepErrors,
    remaining,
  };
}
