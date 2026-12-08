// `adaptrace migrate` (ADR-082): brings a bundle to the data format of this
// version. It does what migrate-dates and stamp --backfill did, in one
// plan: the dates taken from git, the hash added where git shows no change
// since the record, and adaptrace.yml with the format. What cannot be done
// without a person is listed; a person who reviewed such a document records
// it with --reviewed.

import { planBackfill } from "./backfill";
import type { Bundle } from "./bundle";
import { withFiles } from "./bundle";
import { CONFIG_FILE, configText, FORMAT, readConfig } from "./config";
import { type FormIssue, formIssues } from "./conformance";
import { comments, parseDocument, safeEdit } from "./frontmatter";
import { dependencyTarget } from "./graph";
import { migrateDates } from "./migrate";
import { planStamp } from "./stamp";
import type { Stamp } from "./stamps";

export type MigrateStep = "dates" | "hash" | "reviewed";

export interface MigrateChange {
  path: string;
  before: string;
  text: string;
  steps: MigrateStep[];
}

export interface MigratePlan {
  changes: MigrateChange[];
  // adaptrace.yml to create, or null when the bundle has it.
  config: { path: string; text: string } | null;
  // Documents a step left as they are, with why.
  notes: { path: string; reason: string }[];
  // Why a whole step did not run (outside git, for example).
  stepErrors: string[];
  // What still does not follow the rules after these changes.
  remaining: FormIssue[];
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
): { path: string; text: string } | null | { error: string } {
  const config = readConfig(bundle.root);
  if (config.state === "newer") {
    return {
      error: `${CONFIG_FILE} has format ${config.format}, newer than ${FORMAT} of this version: update Adaptrace`,
    };
  }
  if (config.state === "invalid") {
    return { error: `${config.message}; fix it by hand` };
  }
  return config.state === "missing"
    ? { path: CONFIG_FILE, text: configText() }
    : null;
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
      if (issue.reason === "validate reports errors in it") {
        return { error: `validate reports errors in ${path}; fix them first` };
      }
      // Every review request goes: the person reviewed the whole document.
      const before = read(path);
      const parsed = parseDocument(before);
      if (!parsed.ok || parsed.frontmatter === null) {
        return { error: `${path} cannot be read; fix its frontmatter first` };
      }
      const requests = parsed.frontmatter.review_requested;
      const settled = (Array.isArray(requests) ? requests : [])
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
      const withoutRequests = withFiles(bundle, [{ path, text }]);
      const stamped = planStamp(
        withoutRequests,
        [path],
        (p) => (p === path ? text : read(p)),
        stamp,
        {
          verified: !options.meaningChanged,
          given: options.given ?? false,
          // The requests settled here were reviewed with the document.
          ack: [...(options.ack ?? []), ...settled],
        },
      );
      if ("error" in stamped) return stamped;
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
        stepErrors.push(`no date taken from git: ${dates.refused}`);
      } else {
        merge(changes, dates.changes, "dates");
      }
      for (const path of dates.uncommitted) {
        notes.push({
          path,
          reason:
            "no date taken from git: not committed, or changed since the last commit",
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
    const backfill = planBackfill(current(), readNow, stamp, named);
    if ("error" in backfill) {
      if (named !== undefined) return backfill;
      stepErrors.push(`no hash added: ${backfill.error}`);
    } else {
      merge(changes, backfill.changes, "hash");
      notes.push(
        ...backfill.skipped.filter(
          (s) =>
            named !== undefined ||
            s.reason !== "its latest record has a hash already",
        ),
      );
    }
  }
  const after = current();
  return {
    changes: [...changes.values()],
    config,
    notes,
    stepErrors,
    remaining: formIssues(
      after,
      named === undefined ? undefined : [...new Set(named)],
    ),
  };
}
