// The migration of a bundle of format 2 to format 3 (ADR-135, ADR-136,
// ADR-149): the plan alone, which writes nothing. What is worked out from the
// documents is rewritten; what only a person knows is told. For one reason
// against it nothing is planned, and all of them are told at once.
import { type Failure, why } from "../../checks/refusal";
import { type Bundle, type Concept, withFiles } from "../../core/bundle";
import {
  CONFIG_FILE,
  readDecisionStates,
  readRecordTypes,
} from "../../core/config";
import { finalizedOf, withFinalized } from "../../core/finalized";
import {
  comments,
  frontmatterLines,
  parseDocument,
  safeEdit,
} from "../../core/frontmatter";
import {
  BASELINE_KEY,
  baselineHash,
  hashable,
  safeBaseline,
  V2,
} from "../../core/hash";
import { copiesOf, type Lifecycle, lifecycleOf } from "../../core/lifecycle";
import { entryOf, lookOf, readEntry } from "../../core/look";
import { DONE_STATES, isDoneState } from "../../core/schema";
import { type Stamp, withModifiedForward } from "../../core/stamps";
import { outcomeOf } from "../../core/state";
import {
  hasRecord,
  ownOf,
  SEEN_KEY,
  seenKey,
  writeSeen,
} from "../../core/version";
import { raisedConfig } from "./config";
import { planBaselines, planSeen } from "./format2/baselines";
import * as format2 from "./format2/hash";
import { dependencyState, propagatingTargets, seenOf } from "./format2/seen";
import { isRetired, retiredBefore } from "./format2/standing";
import { planKept } from "./format3";
import { gitReady } from "./git";
import { leftOver } from "./named";
import {
  type Confirm,
  type MigrateChange,
  type MigratePlan,
  type MigrateRefusal,
  merge,
  type Read,
  type Skipped,
} from "./plan";
import {
  documentRefusals,
  fateOf,
  isDecision,
  refuse,
  replacementRefusals,
  type Settings,
} from "./refuse3";
import { meaningChanges } from "./verify";

const NOT_GIT =
  "not a git repository: make a copy of the bundle, to go back to if the migration stops part way, then give --no-git";

function gitRefusal(bundle: Bundle, noGit: boolean): Failure | null {
  const ready = gitReady(bundle, { history: false });
  if ("error" in ready) return ready;
  if (!ready.inGit && !noGit) {
    return { ...why("not-git", null, null), error: NOT_GIT };
  }
  return ready.inGit && noGit
    ? {
        ...why("no-git-in-git", null, null),
        error:
          "--no-git is for a bundle outside git; in git, the commit before the migration is the copy to go back to",
      }
    : null;
}

export function planFormat3(
  bundle: Bundle,
  read: Read,
  stamp: Stamp,
  { noGit, from }: { noGit: boolean; from: 2 | 3 },
): MigratePlan | Failure {
  const refused: MigrateRefusal[] = [];
  const config = from === 3 ? null : raisedConfig(bundle, 3, 2);
  if (config !== null && "error" in config) {
    refused.push(
      refuse(
        "unsafe-edit",
        null,
        config.error,
        [{ path: CONFIG_FILE, key: "format", value: 2 }],
        [
          {
            fix: `write the line of format in ${CONFIG_FILE} as format: 2, with no quotes, and do not raise the number by hand: the documents would be left as they are`,
            command: null,
          },
        ],
      ),
    );
  }
  const git = gitRefusal(bundle, noGit);
  if (git !== null && "why" in git) {
    refused.push(refuse(git.why.code, null, git.error));
  }
  const recordTypes = readRecordTypes(bundle.root);
  const decisionStates = readDecisionStates(bundle.root);
  for (const s of [recordTypes, decisionStates]) {
    if (!s.ok) {
      refused.push(
        refuse(
          "invalid-config",
          null,
          `${s.message}; fix ${CONFIG_FILE} by hand`,
        ),
      );
    }
  }

  // What format 2 still takes from an earlier version, as migrate does in a
  // bundle of that format (ADR-086, ADR-088): the rest starts from there.
  const changes = new Map<string, MigrateChange>();
  const notes: Skipped[] = [];
  const current = () => withFiles(bundle, [...changes.values()]);
  const readNow = (path: string) => changes.get(path)?.text ?? read(path);
  const baselines = planBaselines(bundle, read, stamp);
  merge(changes, baselines, "baseline");
  // In a bundle of format 3, the documents of format 2 that a merge brought in,
  // and no other (ADR-149).
  const mine = (concept: Concept | undefined) =>
    from === 2 ||
    baselineHash(concept?.frontmatter, V2).kind === "older-method";
  if (baselines.length > 0) {
    const hashed = new Set(baselines.map((c) => c.path));
    const now = current();
    merge(
      changes,
      // The others have the entries of format 3 already: planKept, below.
      planSeen(now, readNow, notes, hashed).filter((c) =>
        mine(now.concepts.get(c.path)),
      ),
      "dependencies",
    );
  }
  const before = current();
  const only = new Set(
    [...before.concepts.values()].filter(mine).map((c) => c.path),
  );

  const plan = {
    from,
    to: 3,
    changes: [] as MigrateChange[],
    config: null,
    notes,
    remaining: [],
    refused,
    confirm: [] as Confirm[],
    next: null,
  };
  refused.push(...documentRefusals(before, only, from));
  if (!recordTypes.ok || !decisionStates.ok) return plan;
  const settings: Settings = {
    recordTypes: recordTypes.value,
    decisionStates: decisionStates.value,
  };
  refused.push(...replacementRefusals(before, settings, only));
  const retired = retiredBefore(before, only);
  plan.confirm = toConfirm(before, settings, only, retired);
  // The steps are tried even so, for the texts that cannot be written: they are
  // told with the rest. What they plan is not used then.
  const told = refused.length > 0;

  // One step in every document it concerns: of those to migrate, but where
  // others are given. A text that would not read back as
  // meant, or lose a comment, is a reason too. No name: no step of its own.
  const step = (
    name: MigrateChange["steps"][number] | null,
    key: string,
    edit: (concept: Concept, text: string) => string | null,
    concerns: (path: string) => boolean = (path) => only.has(path),
  ) => {
    for (const concept of current().concepts.values()) {
      const { path } = concept;
      if (!concerns(path)) continue;
      const text = readNow(path);
      const next = edit(concept, text);
      if (next === text) continue;
      if (next === null || comments(next) < comments(text)) {
        refused.push(
          refuse(
            "unsafe-edit",
            path,
            `${key} cannot be written safely (a comment on it, a quoted key or another form the edit would change)`,
            [{ path, key, value: concept.frontmatter[key] ?? null }],
            [
              {
                fix: `fix that form of the frontmatter of ${path} by hand`,
                command: null,
              },
            ],
          ),
        );
        continue;
      }
      const change = changes.get(path);
      if (name !== null) {
        merge(changes, [{ path, before: text, text: next }], name);
      } else if (change !== undefined) {
        change.text = next;
      }
    }
  };
  const lifecycle = () =>
    lifecycleOf(current(), recordTypes, decisionStates, V2);

  step("state", "state", (concept, text) => {
    const key = stateKeyOf(concept);
    // One that has the key it moves to is refused already.
    return key === null ||
      !Object.hasOwn(concept.frontmatter, "state") ||
      Object.hasOwn(concept.frontmatter, key)
      ? text
      : renamed(text, "state", key);
  });
  // By the documents as they were: state has just been moved.
  step("finalized", "finalized", ({ path }, text) => {
    const concept = before.concepts.get(path) as Concept;
    if (Object.hasOwn(concept.frontmatter, "finalized")) return text;
    const fate = fateOf(concept, settings);
    if (fate !== "approved" && fate !== "rejected") return text;
    const rejected = fate === "rejected";
    const value = finalizedOf(concept.frontmatter, path, {
      rejected,
      migrated: true,
    });
    return value === null ? text : withFinalized(text, value);
  });
  const replaced = lifecycle();
  const copies = copiesToWrite(replaced, before);
  step(
    "copies",
    "superseded_by",
    ({ path }, text) => {
      const by = copies.get(path);
      return by === undefined ? text : safeEdit(text, { superseded_by: by });
    },
    (path) =>
      only.has(path) ||
      (replaced.replacers.get(path) ?? []).some((p) => only.has(p)),
  );
  step("hash", BASELINE_KEY, ({ path, frontmatter }, text) =>
    // One whose content cannot be hashed at all is refused already.
    Object.hasOwn(frontmatter, BASELINE_KEY) && hashable(text, V2)
      ? safeBaseline(text, path, V2)
      : text,
  );
  // As the dependencies look once every document has its version.
  const lc = lifecycle();
  step("dependencies", SEEN_KEY, ({ path, frontmatter }, text) => {
    // Not a mapping: refused already.
    const was = frontmatter[SEEN_KEY] ?? {};
    if (typeof was !== "object" || Array.isArray(was)) return text;
    const next = seenAfter(before, lc, path, retired);
    // How a dependency looks may not be told for a reason told before.
    if (next === null) return told ? text : null;
    return writeSeen(text, next, frontmatter[SEEN_KEY] ?? undefined);
  });
  if (from === 3) {
    // Whatever was reviewed against one that had no version yet stays so.
    const hashed = new Set(baselines.map((c) => c.path));
    merge(
      changes,
      planKept(bundle, current(), hashed, readNow, notes),
      "dependencies",
    );
  }
  const written = new Set(changes.keys());
  step(
    null,
    "modified",
    ({ path }, text) => {
      if (!changes.has(path)) return text;
      const next = withModifiedForward(text, stamp);
      if (next === text) return text;
      // A quoted key is not replaced, but written again beside it.
      const back = parseDocument(next);
      const modified = back.ok ? back.frontmatter?.modified : undefined;
      const keys = frontmatterLines(next).filter((l) =>
        /^["']?modified["']?\s*:/.test(l),
      );
      return keys.length === 1 &&
        JSON.stringify(modified) === JSON.stringify({ ...stamp })
        ? next
        : null;
    },
    (path) => written.has(path),
  );
  if (refused.length > 0 || (config !== null && "error" in config)) return plan;
  for (const c of changes.values()) {
    if (!onlyRecords(c.before, c.text)) {
      refused.push(
        refuse(
          "unsafe-edit",
          c.path,
          "its frontmatter cannot be edited without changing something else; write it in the simple forms by hand",
        ),
      );
    }
  }
  if (refused.length > 0) return plan;
  for (const m of meaningChanges(before, lifecycle(), only)) {
    refused.push(refuse("migration-changes-meaning", m.path, m.message));
  }
  if (refused.length > 0) return plan;
  return {
    ...plan,
    changes: [...changes.values()],
    config,
    ...(from === 3 ? leftOver(current(), notes, V2) : {}),
  };
}

// The key the state of a document moves to (ADR-136), or null when its type
// does not tell.
function stateKeyOf({
  frontmatter: fm,
}: Concept): "work_state" | "decision_state" | null {
  switch (fm.type) {
    case "Task":
    case "Issue":
    case "Risk":
    case "Milestone":
      return "work_state";
    case "Decision":
    case "Approval":
      return "decision_state";
    case "Change Request":
      return isDoneState(fm.state, DONE_STATES)
        ? "work_state"
        : "decision_state";
    default:
      return null;
  }
}

// `text` with the key `from` named `to`, on its line, with its value and a
// comment as they are. Null when it is not one plain key.
function renamed(text: string, from: string, to: string): string | null {
  const key = new RegExp(`^${from}(?=\\s*:)`);
  const head = frontmatterLines(text);
  if (head.filter((l) => key.test(l)).length !== 1) return null;
  const out = text.replace(new RegExp(`^${from}(?=[ \\t]*:)`, "m"), to);
  const [was, now] = [parseDocument(text), parseDocument(out)];
  if (!was.ok || !now.ok || !was.frontmatter || !now.frontmatter) return null;
  const { [from]: value, ...rest } = was.frontmatter;
  const { [to]: moved, ...others } = now.frontmatter;
  return JSON.stringify([value, rest]) === JSON.stringify([moved, others]) &&
    was.body === now.body
    ? out
    : null;
}

// superseded_by, for each document that was replaced. Beside the status that
// v3.x wrote with no copy, copiesOf takes it for one a person cancelled, so it
// is asked of the documents without that status (ADR-149).
function copiesToWrite(lc: Lifecycle, before: Bundle): Map<string, string> {
  const replaced = [...lc.replacers.keys()].filter((p) => isRetired(before, p));
  const concepts = new Map(lc.bundle.concepts);
  for (const path of replaced) {
    const concept = concepts.get(path);
    if (concept === undefined) continue;
    const { status: _, ...frontmatter } = concept.frontmatter;
    concepts.set(path, { ...concept, frontmatter });
  }
  const asked = { ...lc, bundle: { ...lc.bundle, concepts } };
  const out = new Map<string, string>();
  for (const path of replaced) {
    const told = copiesOf(asked, path);
    const by = told.ok
      ? told.differences.find((d) => d.key === "superseded_by")?.should
      : undefined;
    if (typeof by === "string") out.set(path, by);
  }
  return out;
}

// dependency_versions of the document at `path`, so that it is to be reviewed
// against the same dependencies as before: `before` told by format 2, and `lc`
// by format 3. Null when how one looks cannot be told.
function seenAfter(
  before: Bundle,
  lc: Lifecycle,
  path: string,
  retired: (path: string) => boolean,
): Record<string, object> | null {
  const concept = before.concepts.get(path) as Concept;
  const { frontmatter: fm } = concept;
  const was = format2.ownOf(fm);
  const own = ownOf(lc.bundle.concepts.get(path)?.frontmatter, V2);
  const written = (fm[SEEN_KEY] ?? {}) as Record<string, object>;
  const read = seenOf(fm);
  const next: Record<string, object> = {};
  for (const target of propagatingTargets(before, fm, path)) {
    const key = seenKey(target);
    const since = dependencyState(before, path, target)?.since ?? null;
    // Reviewed, or not compared: as it looks now. One retired is taken so
    // too, whatever its entry says, as v3.x never told of its changes; a
    // person confirms those (ADR-149).
    if (hasRecord(concept) && (since === null || retired(target))) {
      const told = lookOf(lc, target, path);
      if (!told.ok) return null;
      const entry = entryOf(told.look, own);
      if (entry !== null) next[key] = entry;
      continue;
    }
    // Still to review: what it was reviewed against stays, and of is moved
    // only where it was of the content now, or a change would be hidden.
    if (!Object.hasOwn(written, key)) continue;
    const entry = read.get(key);
    const raw = written[key] as object;
    if (entry !== undefined) {
      next[key] =
        own !== null && entry.of === was ? { ...entry, of: own } : entry;
    } else if (readEntry(raw) === null) {
      // Nothing format 2 reads, nor format 3: a person's to mend.
      next[key] = raw;
    }
  }
  return next;
}

// The keys the migration writes.
const WRITTEN = [
  "state",
  "work_state",
  "decision_state",
  "finalized",
  "superseded_by",
  "modified",
  BASELINE_KEY,
  SEEN_KEY,
];

// Whether nothing but those changed.
function onlyRecords(before: string, after: string): boolean {
  const [a, b] = [parseDocument(before), parseDocument(after)];
  if (!a.ok || !b.ok || !a.frontmatter || !b.frontmatter) return false;
  const rest = (fm: Record<string, unknown>) =>
    JSON.stringify(Object.entries(fm).filter(([k]) => !WRITTEN.includes(k)));
  return (
    a.body === b.body &&
    rest(a.frontmatter) === rest(b.frontmatter) &&
    comments(after) >= comments(before)
  );
}

// What only a person can tell, after the migration (FR-013).
function toConfirm(
  bundle: Bundle,
  settings: Settings,
  only: ReadonlySet<string>,
  retired: (path: string) => boolean,
): Confirm[] {
  const out: Confirm[] = [];
  for (const concept of bundle.concepts.values()) {
    const { path, frontmatter: fm } = concept;
    if (!only.has(path)) continue;
    const tell = (kind: Confirm["kind"], message: string, about?: string[]) =>
      out.push({ kind, path, message, ...(about ? { about } : {}) });
    const state = fm.state ?? null;
    const key = stateKeyOf(concept);
    if (state !== null && key === null) {
      tell(
        "state-left",
        `its type does not tell whether state (${String(state)}) is of the work or of a decision: write it in work_state or decision_state, or remove it`,
      );
    }
    if (fm.type === "Change Request" && key === "work_state") {
      tell(
        "decision-unknown",
        `it is ${String(state)}, but what was decided about it is not known: it counts as undecided until that is recorded`,
      );
    }
    const fate = Object.hasOwn(fm, "finalized")
      ? "approved"
      : fateOf(concept, settings);
    const recorded = Object.hasOwn(fm, BASELINE_KEY);
    if (
      fate === "undecided" &&
      outcomeOf(fm.state, settings.decisionStates) === "undecided" &&
      (state !== null || recorded)
    ) {
      tell(
        "not-finalized",
        state === null
          ? "it has no state, so whether it was decided is not known: it becomes a draft"
          : `its state (${String(state)}) is neither accepted, rejected nor deferred: it becomes a draft`,
      );
    } else if (fate === "unrecorded" && (isDecision(fm.type) || recorded)) {
      tell(
        "not-finalized",
        "it has no generated with by and at, so by whom and when it was finalized is not known: it becomes a draft",
      );
    }
    if (retired(path)) continue;
    const gone = propagatingTargets(bundle, fm, path).filter(retired);
    if (gone.length > 0) {
      tell(
        "retired-dependency",
        `it depends on ${gone.join(", ")}, retired before the migration: whether it was reviewed after that is not known`,
        gone,
      );
    }
  }
  return out;
}
