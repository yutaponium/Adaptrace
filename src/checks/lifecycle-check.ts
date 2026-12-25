// What validate tells of the records of the lifecycle (FR-031, FR-032). An
// edit by hand or a merge breaks them, and no command does. Each cause is told
// once, at the file to fix: what else it leaves untold is in the results of
// stale, impact and progress.
import { type Bundle, type Concept, findLine } from "../core/bundle";
import {
  CONFIG_FILE,
  notMigrated,
  readConfig,
  readDecisionStates,
} from "../core/config";
import { dependencyTargets } from "../core/graph";
import { baselineHash, OLDER_METHOD } from "../core/hash";
import {
  copiesOf,
  documentAt,
  type Lifecycle,
  lifecycle,
  phaseOf,
} from "../core/lifecycle";
import { pathTo, resolvePath } from "../core/links";
import { type Competing, competingOf } from "../core/look";
import { fixedFile, hashOnce, resourceRecord } from "../core/resource";
import { stateKeysOf } from "../core/schema";
import { recordTime } from "../core/stamps";
import {
  type Decided,
  decisionsOf,
  lastDecided,
  outcomeOf,
} from "../core/state";
import { ownOf } from "../core/version";
import { judge } from "./actions";
import type { Issue } from "./issue";
import { migrateBundleCommand, word } from "./next-command";

type Tell = (
  severity: Issue["severity"],
  code: string,
  key: string,
  summary: string,
  advice: string,
) => void;

export function lifecycleIssues(bundle: Bundle): Issue[] {
  const issues: Issue[] = [];
  // Before the migration a document holds none of these: migrate checks what
  // it is to write, and calls validate for the rest.
  if (notMigrated(readConfig(bundle.root))) return issues;
  const lc = lifecycle(bundle);
  // Nothing is told of any document by settings that do not read.
  if (!lc.settled) {
    const [problem] = lc.problems.values();
    return problem === undefined
      ? []
      : [
          {
            severity: "error",
            code: "phase-unknown",
            file: CONFIG_FILE,
            message: problem.message,
          },
        ];
  }
  const competing = Map.groupBy(competingOf(lc), (c) => c.of);
  for (const concept of bundle.concepts.values()) {
    const tell: Tell = (severity, code, key, summary, advice) =>
      issues.push({
        severity,
        code,
        file: concept.path,
        line: findLine(concept, new RegExp(`^["']?${key}["']?\\s*:`)),
        message: `${summary}: ${advice}`,
        summary,
        advice,
      });
    const problem = lc.problems.get(concept.path);
    const facts = lc.facts.get(concept.path);
    // The file is told beside it.
    const wrong = problem?.message.replace(`${concept.path}: `, "");
    if (facts === undefined) {
      tell(
        "error",
        "invalid-finalized",
        "finalized",
        wrong ?? "finalized cannot be read",
        "fix it by hand, or restore it from git",
      );
    } else if (problem?.path === concept.path) {
      tell(
        "error",
        "phase-unknown",
        "(superseded_by|amended_by)",
        wrong ?? "",
        "fix it by hand",
      );
    }
    for (const c of competing.get(concept.path) ?? []) {
      tellCompeting(lc, c, tell);
    }
    checkReplacements(lc, concept, tell);
    checkCopies(lc, concept, tell);
    checkStates(lc, concept, tell);
    checkApproval(lc, concept, tell);
    checkFile(lc, concept, tell);
    if (baselineHash(concept.frontmatter).kind === "older-method") {
      tell(
        "warning",
        "older-hash-method",
        "content_sha256",
        OLDER_METHOD,
        `run ${migrateBundleCommand(bundle.root)}`,
      );
    }
  }
  return issues;
}

export const COMPETING_CODE = "competing-decisions";

// All of them are told, and none as the right one (FR-022a).
function tellCompeting(lc: Lifecycle, c: Competing, tell: Tell) {
  const by = c.candidates.map(pathTo).join(", ");
  tell(
    "error",
    COMPETING_CODE,
    "finalized",
    c.kind === "replaced-twice"
      ? `it is replaced by more than one document: ${by}`
      : `its finalize was revoked, and it is replaced all the same: ${by}`,
    `these decisions compete, and which one holds is for whoever decides to say; to compare them and see what to run for each: adaptrace show ${word(c.of)} --bundle ${word(lc.bundle.root)}`,
  );
}

// The file that was finalized with the document (ADR-134). Not for a review,
// so stale does not list it.
function checkFile(lc: Lifecycle, concept: Concept, tell: Tell) {
  const fixed = fixedFile(lc.bundle, concept);
  if (fixed === null) return;
  const now = hashOnce(lc.bundle, fixed.file);
  if (now === fixed.sha256) return;
  tell(
    "warning",
    "fixed-file-changed",
    "resource",
    `resource names '${fixed.raw}', which ${now === null ? "does not exist or cannot be read" : "is not as it was"}, and this document is finalized with it`,
    "put the file back as it was; a new content goes in a new document, with a file of its own",
  );
}

const KEYS = ["supersedes", "amends"] as const;

// What a document replaces or amends: by its keys what it is to do, and by
// its finalized what it did.
function checkReplacements(lc: Lifecycle, concept: Concept, tell: Tell) {
  const { path, frontmatter: fm } = concept;
  const facts = lc.facts.get(path);
  if (facts === undefined) return;
  // As documents where there are any, so that one written another way is the
  // same; a file that is not there as its path.
  const named = (value: unknown) =>
    new Set(
      (dependencyTargets(value) ?? []).map(
        (v) => documentAt(lc.bundle, v, path) ?? resolvePath(v, path) ?? v,
      ),
    );
  const finalized = (fm.finalized ?? {}) as Record<string, unknown>;
  for (const key of KEYS) {
    const now = named(fm[key]);
    const did = named(finalized[key]);
    const all = [...new Set([...now, ...did])];
    const living = facts.record
      ? all.filter((p) => lc.facts.get(p)?.record === false)
      : all;
    if (living.length > 0) {
      tell(
        "error",
        "invalid-replacement",
        key,
        facts.record
          ? `${key} names ${living.map(pathTo).join(", ")}, which is edited as it is and never finalized`
          : `${key} is for a document that is finalized, and a ${String(fm.type)} is edited as it is`,
        `it has no effect; remove it${facts.record ? "" : ", or take what it changes to a document that is finalized"}`,
      );
    }
    // With two, the phase could not be told when one of them retires
    // (ADR-143). finalized.amends is checked where it is read.
    if (key === "amends" && facts.record && now.size > 1) {
      tell(
        "error",
        "invalid-replacement",
        key,
        `amends names ${[...now].map(pathTo).join(", ")}, and a document amends only one`,
        "leave the one it changes a part of; make another document for each of the others",
      );
    }
    const open = [...did].filter((p) => {
      const target = lc.facts.get(p);
      return target?.record === true && !target.finalized;
    });
    if (facts.record && open.length > 0) {
      tell(
        "error",
        "target-not-finalized",
        "finalized",
        `finalized.${key} names ${open.map(pathTo).join(", ")}, which has no finalized`,
        "a merge or an edit by hand may have lost it: restore it from git",
      );
    }
    // One that was rejected replaced nothing, so its keys stay as they were
    // proposed (ADR-136).
    if (!facts.finalized || facts.rejected) continue;
    if (now.size !== did.size || [...now].some((p) => !did.has(p))) {
      tell(
        "error",
        "finalized-mismatch",
        key,
        `${key} is not what finalized.${key} records`,
        `finalized tells what is in effect; put ${key} back to ${did.size === 0 ? "none" : [...did].map(pathTo).join(", ")}`,
      );
    }
  }
}

function checkCopies(lc: Lifecycle, { path }: Concept, tell: Tell) {
  const copies = copiesOf(lc, path);
  if (!copies.ok || copies.differences.length === 0) return;
  const should = copies.differences.map((d) =>
    d.should === undefined
      ? `no ${d.key}`
      : `${d.key}: ${[d.should].flat().join(", ")}`,
  );
  tell(
    "warning",
    "copy-mismatch",
    copies.differences[0]?.key ?? "status",
    `${copies.differences.map((d) => d.key).join(", ")} is not what the documents that replace or amend this one tell`,
    `it should have ${should.join("; ")}; the next command that writes this document puts it right`,
  );
}

function checkStates(lc: Lifecycle, concept: Concept, tell: Tell) {
  const { path, frontmatter: fm } = concept;
  if (Object.hasOwn(fm, "state")) {
    const keys = stateKeysOf(fm.type);
    tell(
      "warning",
      "legacy-state",
      "state",
      "'state' is no longer read",
      keys.length === 0
        ? `a ${String(fm.type)} has no state in Adaptrace: remove it, or rename it to a key of your own`
        : `rename it by hand to ${keys.join(" (how far the work is) or ")}${keys.length > 1 ? " (what was decided)" : ""}`,
    );
  }
  if (fm.type !== "Decision" && fm.type !== "Approval") return;
  if (fm.decision_state === undefined || fm.decision_state === null) return;
  const phase = phaseOf(lc, path);
  if (!phase.ok) return;
  const states = readDecisionStates(lc.bundle.root);
  if (!states.ok) return;
  const decided = outcomeOf(fm.decision_state, states.value);
  const value = String(fm.decision_state);
  if (phase.phase === "draft" && ["approved", "rejected"].includes(decided)) {
    tell(
      "warning",
      "decision-state-mismatch",
      "decision_state",
      `decision_state is '${value}', but the document is a draft`,
      "it takes effect when it is finalized with adaptrace finalize",
    );
  }
  if (phase.phase === "fixed" && !["approved", "rejected"].includes(decided)) {
    tell(
      "warning",
      "decision-state-mismatch",
      "decision_state",
      `decision_state is '${value}', but the document is finalized`,
      "if the value means that it was approved or rejected, list it in decision_states of adaptrace.yml; if not, correct it by hand",
    );
  }
}

// The last decision about a change request, or undefined where decide is
// refused (a retired one, or a version): nothing could be done about it.
function lastDecision(lc: Lifecycle, { path, frontmatter: fm }: Concept) {
  if (fm.type !== "Change Request") return undefined;
  if (judge(lc, path, "decide").verdict === "refused") return undefined;
  return lastDecided(decisionsOf(fm));
}

// Whether a request is no longer what `last` approved (ADR-136): a change of
// meaning was recorded after it (generated), of the text or not, or a
// dependency changed, which may write no generated (the frontmatter side of the
// hash). A body alone that differs is a fix of the wording, which leaves a
// verified after generated and the decision; without one, a merge brought a text that was not
// approved. A review after both, of any text, makes the two look the same.
// The file of its resource is told as the text is; one that leads elsewhere is
// another content, unless the file has the same hash there (ADR-150). Only the
// records are compared: stale tells of a file that has none.
export function changedSinceApproval(
  bundle: Bundle,
  concept: Concept,
  last: Decided | undefined,
  states: Parameters<typeof outcomeOf>[1],
): last is Decided {
  if (last === undefined || outcomeOf(last.state, states) !== "approved") {
    return false;
  }
  const { generated, verified } = concept.frontmatter;
  const now = ownOf(concept.frontmatter);
  if (now === null) return false;
  const file = resourceRecord(bundle, concept);
  const approved = resourceRecord(bundle, concept, { ...last });
  const sameFile = file.sha256 !== null && file.sha256 === approved.sha256;
  if (file.target !== approved.target && !sameFile) return true;
  const links = (of: string) => of.split("/")[0];
  const reviewed = [verified]
    .flat()
    .some(
      (v) =>
        recordTime(v) >= recordTime(last) &&
        !(recordTime(v) < recordTime(generated)),
    );
  return (
    recordTime(generated) > recordTime(last) ||
    links(now) !== links(last.content) ||
    (!reviewed && (now !== last.content || (file.sha256 !== null && !sameFile)))
  );
}

function checkApproval(lc: Lifecycle, concept: Concept, tell: Tell) {
  const { frontmatter: fm } = concept;
  if (fm.type === "Change Request" && decisionsOf(fm) === null) {
    tell(
      "warning",
      "invalid-decisions",
      "decisions",
      "decisions is not a list of { state, by, at, content }, so what was decided is not read",
      "decide writes it: restore it from git, or fix it by hand",
    );
    return;
  }
  const last = lastDecision(lc, concept);
  if (last === undefined) return;
  // decide writes both: a merge or an edit by hand did this.
  if (String(fm.decision_state ?? "").trim() !== String(last.state).trim()) {
    tell(
      "warning",
      "invalid-decisions",
      Object.hasOwn(fm, "decision_state") ? "decision_state" : "decisions",
      `decision_state is not what the last decision tells ('${last.state}', ${last.at})`,
      "ask what was decided; correct decision_state by hand if the last decision holds, or record another with adaptrace decide",
    );
  }
  const states = readDecisionStates(lc.bundle.root);
  if (
    !states.ok ||
    !changedSinceApproval(lc.bundle, concept, last, states.value)
  )
    return;
  tell(
    "warning",
    "changed-after-approval",
    "decisions",
    `it is not what was approved (${last.at}): its meaning, its text, its dependencies or its resource changed`,
    "ask whoever approves it about the request as it is now, and record the answer with adaptrace decide; do not approve it yourself",
  );
}

const AGREEMENT = ["agreed_by", "agreed_at", "basis"] as const;
// The kinds that say something was agreed: not the minutes, nor a message
// (ADR-151).
const AGREED_TYPES: readonly unknown[] = ["Decision", "Approval", "Agreement"];

const lacksOf = (record: object): string[] =>
  AGREEMENT.filter(
    (key) =>
      String((record as Record<string, unknown>)[key] ?? "").trim() === "",
  );
// What finalized would not tell of the agreement: told before the write, as
// it cannot be added after.
export const agreementLeftOut = (type: unknown, finalized: object): string[] =>
  AGREED_TYPES.includes(type) ? lacksOf(finalized) : [];
// How the warning about finalized begins: failsStrict reads it.
export const NO_AGREEMENT = "finalized has no";

// validate --strict: what the last decision about a change request, and the
// finalize of a decision, an approval or an agreement, does not tell of the
// agreement (FR-024). One retired is not asked about.
export function agreementIssues(bundle: Bundle): Issue[] {
  if (notMigrated(readConfig(bundle.root))) return [];
  const lc = lifecycle(bundle);
  const states = readDecisionStates(bundle.root);
  if (!states.ok) return [];
  return [...bundle.concepts.values()].flatMap((concept) => {
    const last = lastDecision(lc, concept);
    // One put back to a value such as proposed is agreed on by nobody.
    const decided =
      last !== undefined && outcomeOf(last.state, states.value) !== "undecided";
    const told = decided ? last : finalizedAgreement(lc, concept);
    if (told === null) return [];
    const lacks = lacksOf(told);
    if (lacks.length === 0) return [];
    const key = decided ? "decisions" : "finalized";
    const summary = decided
      ? `the last decision has no ${lacks.join(", ")}`
      : `${NO_AGREEMENT} ${lacks.join(", ")}`;
    const advice = decided
      ? // A new entry takes nothing from the one before it.
        "record the decision again with adaptrace decide, with all of --agreed-by, --agreed-at and --basis, those it has too; it is then about the request as it is now; ask for what is not known, do not guess"
      : "ask for what is not known, do not guess; the record of a finalized document does not change, so tell it when a new document that supersedes this one is finalized, or leave this warning";
    return [
      {
        severity: "warning" as const,
        code: "missing-agreement",
        file: concept.path,
        line: findLine(concept, new RegExp(`^["']?${key}["']?\\s*:`)),
        message: `${summary}: ${advice}`,
        summary,
        advice,
      },
    ];
  });
}

// finalized, where it is to tell an agreement. One the migration took for
// finalized was never asked for it.
function finalizedAgreement(
  lc: Lifecycle,
  concept: Concept,
): Record<string, unknown> | null {
  const is = phaseOf(lc, concept.path);
  const { type, finalized } = concept.frontmatter;
  if (!is.ok || is.phase !== "fixed" || !AGREED_TYPES.includes(type)) {
    return null;
  }
  if (finalized === null || typeof finalized !== "object") return null;
  const record = finalized as Record<string, unknown>;
  return record.migrated === true ? null : record;
}
