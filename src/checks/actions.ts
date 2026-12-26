// Whether an operation may be done to a document, and if not, why and what to
// do instead (ADR-134, "4. What each phase allows"). The one place that says
// so: the list of actions asks judge() for each operation. What only one
// command can tell (whether a request is approved, say) is left to it.
import { posix } from "node:path";
import type { Frontmatter } from "../core/frontmatter";
import { dependencyTargets, type Edge } from "../core/graph";
import {
  amendedBy,
  destinationOf,
  documentAt,
  documentNamed,
  type Lifecycle,
  type PhaseOf,
  phaseOf,
  type RetiredReason,
  targetsOf,
} from "../core/lifecycle";
import { pathTo, resolvePath } from "../core/links";
import {
  type DependencyKey,
  LIFECYCLE_STATUSES,
  stateKeysOf,
} from "../core/schema";
import { canonical, recordTime, timeOf } from "../core/stamps";
import { realDay } from "../core/time";
import { PROPAGATING_KEYS } from "../core/version";
import { cancelCommand, linkOption, revokeCommand, word } from "./next-command";
import { type Refusal, type RefusalCode, refusal } from "./refusal";
import { refusedKey } from "./set-keys";

export type LinkKey = DependencyKey;

// What may be told of each operation. Without it, judge() answers for the
// operation as a whole: conditional when some of it would be refused.
export interface Details {
  review: {
    // Not what was last recorded, as the content hash tells: which key of the
    // frontmatter it was, the hash does not tell.
    bodyChanged?: boolean;
    frontmatterChanged?: boolean;
    meaningChanged?: boolean;
    // The keys whose files changed.
    files?: readonly ("resource" | "sources")[];
  };
  // False: only the frontmatter is not what was last recorded.
  stamp: { bodyChanged: boolean };
  // The target is named from the bundle root, as in the options of link.
  "link-add": { key: LinkKey; target: string };
  "link-remove": { key: LinkKey; target: string };
  // The value as it would be written, with what is kept of the old one.
  // Without a value, the key is taken out. The answer without details leaves
  // out status, which is judged as cancel, reopen-draft or unset-status, and
  // what set takes in no document (usage).
  set: { key: string; value?: unknown };
  move: { to: string };
  cancel: undefined;
  "reopen-draft": undefined;
  "unset-status": undefined;
  finalize: undefined;
  revoke: undefined;
  // To be made a version from.
  "snapshot-source": undefined;
  decide: undefined;
  // To be named in the supersedes or the amends of another document.
  "supersede-target": undefined;
  "amend-target": undefined;
}
export type Operation = keyof Details;

export const OPERATIONS = [
  "review",
  "stamp",
  "link-add",
  "link-remove",
  "set",
  "move",
  "cancel",
  "reopen-draft",
  "unset-status",
  "finalize",
  "revoke",
  "snapshot-source",
  "decide",
  "supersede-target",
  "amend-target",
] as const satisfies readonly Operation[];

export interface DependencyRef {
  path: string;
  key: LinkKey;
  target: string;
}
export interface Cycle {
  // From the document around to itself, along the dependencies.
  path: string[];
  // Those of its dependencies link --remove can take out: a person chooses.
  removable: DependencyRef[];
}
export interface Judgement {
  verdict: "allowed" | "conditional" | "refused";
  // What a conditional one depends on, or what to know of an allowed one.
  conditions: string[];
  refusal?: Refusal;
  // Missing when they cannot be told.
  phase?: PhaseOf["phase"];
  reason?: RetiredReason;
  cycle?: Cycle;
}

// A document and what is known of it, for the rules below.
interface Subject {
  lc: Lifecycle;
  path: string;
  fm: Frontmatter;
  is: PhaseOf;
}
// What to do instead: always said, and as a command when one does it. The code
// tells the kind (ADR-148): phase-not-allowed, when it is to use another
// command or name another document, is left out. Where a person chooses among
// several ways, no command is given.
interface Next {
  next: string;
  command?: string;
  code?: "phase-fix-by-hand" | "phase-ask-person" | "phase-nothing-to-do";
}
const nothingTo = (next: string): Next => ({
  next,
  code: "phase-nothing-to-do",
});
// The command is not there yet: named so that nobody runs it (ER-006).
const SNAPSHOT = "snapshot, which comes with a later version of Adaptrace";
const askPerson = (next: string): Next => ({ next, code: "phase-ask-person" });
const fixByHand = (next: string): Next => ({ next, code: "phase-fix-by-hand" });
const NO_CHANGE = nothingTo("there is nothing to change");

const allowed = (...conditions: string[]): Judgement => ({
  verdict: "allowed",
  conditions,
});
const conditional = (...conditions: string[]): Judgement => ({
  verdict: "conditional",
  conditions,
});
function refuse(
  path: string,
  why: string,
  { next, command, code: kind }: Next,
  code: RefusalCode = kind ?? "phase-not-allowed",
): Judgement {
  return {
    verdict: "refused",
    conditions: [],
    refusal: refusal(code, path, `${path}: ${why}; ${next}`, command ?? null),
  };
}

export function judge<O extends Operation>(
  lc: Lifecycle,
  path: string,
  operation: O,
  details?: Details[O],
): Judgement {
  const is = phaseOf(lc, path);
  if (!is.ok) {
    const { code, message, path: file } = is.problem;
    return refuse(path, message, { next: `fix ${file} first` }, code);
  }
  const fm = lc.bundle.concepts.get(path)?.frontmatter ?? {};
  const rule = RULES[operation] as (s: Subject, d?: Details[O]) => Judgement;
  const answer = rule({ lc, path, fm, is }, details);
  return {
    ...answer,
    phase: is.phase,
    ...(is.reason === undefined ? {} : { reason: is.reason }),
  };
}

// judge(), but for what no command of this version does yet: the rules let a
// version be finalized and revoked, and the checks that need its members come
// with snapshot (ADR-138). Goes away with them.
export function judgeNow<O extends Operation>(
  lc: Lifecycle,
  path: string,
  operation: O,
  details?: Details[O],
): Judgement {
  const judgement = judge(lc, path, operation, details);
  if (judgement.verdict === "refused") return judgement;
  const not = notYet(lc, path, operation);
  return not === null ? judgement : { ...judgement, ...not };
}
function notYet(
  lc: Lifecycle,
  path: string,
  operation: Operation,
): Judgement | null {
  if (operation !== "finalize" && operation !== "revoke") return null;
  if (lc.facts.get(path)?.version !== true) return null;
  return refuse(
    path,
    `is a version, and this version of Adaptrace does not ${operation} one yet`,
    { next: "leave it as it is until a later version of Adaptrace does" },
  );
}

// Why the documents `path` is to replace and amend cannot be, one for each:
// all are told, as each is dealt with on its own. One that is rejected puts
// nothing in effect, so whether they are in force is not asked; what may name
// what is (ADR-134, ADR-143).
export function refusedTargets(
  lc: Lifecycle,
  path: string,
  { rejected }: { rejected: boolean },
): Refusal[] {
  const is = phaseOf(lc, path);
  if (!is.ok) return [];
  const fm = lc.bundle.concepts.get(path)?.frontmatter ?? {};
  const s: Subject = { lc, path, fm, is };
  return (["supersedes", "amends"] as const).flatMap((key) =>
    (dependencyTargets(fm[key]) ?? []).flatMap(
      (value) => refusedTarget(s, key, value, rejected)?.refusal ?? [],
    ),
  );
}

// What is to be revoked before `path`, in that order: what replaced it, and
// what amends it, each after what came later still. An amendment that is not
// in force, and would not be once those before it are revoked, is no reason to
// wait (ADR-138, ADR-143).
export function laterThan(lc: Lifecycle, path: string): string[] {
  return revokeOrder(lc, [path]).slice(0, -1);
}

// All of `paths`, each after what is to be revoked before it. In one walk:
// revoking one may bring back an amendment of another.
export function revokeOrder(lc: Lifecycle, paths: readonly string[]): string[] {
  const out: string[] = [];
  const passed = new Set<string>();
  // In force once those told so far are revoked.
  const wouldAmend = (a: string) =>
    !passed.has(a) &&
    !lc.facts.get(a)?.cancelled &&
    (lc.replacers.get(a) ?? []).every((r) => out.includes(r));
  const take = (at: string) => {
    passed.add(at);
    visit(at);
    out.push(at);
  };
  const visit = (at: string) => {
    for (const by of lc.replacers.get(at) ?? []) if (!passed.has(by)) take(by);
    if (lc.facts.get(at)?.cancelled) return;
    // One may be in force only once another is revoked. What amends one that
    // is retired with what it amends is not.
    const gone = new Set(out);
    const next = () =>
      endedWithout(lc, at, gone)
        ? undefined
        : amendedBy(lc, at).find(wouldAmend);
    for (let a = next(); a !== undefined; a = next()) {
      take(a);
      for (const p of out) gone.add(p);
    }
  };
  for (const path of paths) if (!passed.has(path)) take(path);
  return out;
}

// Whether `path` is retired with a document it amends once `gone` are revoked.
function endedWithout(
  lc: Lifecycle,
  path: string,
  gone: ReadonlySet<string>,
): boolean {
  if (lc.facts.get(path)?.cancelled) return false;
  const passed = new Set([path]);
  let at = lc.facts.get(path)?.amends ?? null;
  while (at !== null && !passed.has(at)) {
    passed.add(at);
    const f = lc.facts.get(at);
    const by = lc.replacers.get(at) ?? [];
    if (f?.revoked || f?.cancelled || gone.has(at)) return true;
    if (by.some((r) => !gone.has(r))) return true;
    at = f?.amends ?? null;
  }
  return false;
}

export interface RevokeStep {
  path: string;
  // It is retired with the document it amends by then, which is not revoked:
  // it is cancelled first, so that it does not come back with that one.
  cancel: boolean;
}
// How to revoke `paths`, in this order.
export function revokeSteps(
  lc: Lifecycle,
  paths: readonly string[],
): RevokeStep[] {
  const gone = new Set<string>();
  return paths.map((path) => {
    const step = { path, cancel: endedWithout(lc, path, gone) };
    gone.add(path);
    return step;
  });
}

function refusedTarget(
  s: Subject,
  key: "supersedes" | "amends",
  value: string,
  rejected: boolean,
): Judgement | null {
  const at = documentAt(s.lc.bundle, value, s.path);
  const out = {
    next: `take it out of ${key}`,
    command: command(
      s,
      "link",
      `--remove ${linkOption(s.lc.bundle, key, at ?? resolvePath(value, s.path) ?? value)}`,
    ),
  };
  if (at === null) {
    return refuse(
      s.path,
      `${value}, which it ${key}, is not in the bundle`,
      out,
      "not-in-bundle",
    );
  }
  const is = phaseOf(s.lc, at);
  if (!is.ok) {
    const { path: file, message, code } = is.problem;
    return refuse(
      s.path,
      `cannot ${VERBS[key]} ${at}: ${message}`,
      { next: `fix ${file} first` },
      code,
    );
  }
  const fm = s.lc.bundle.concepts.get(at)?.frontmatter ?? {};
  const target: Subject = { lc: s.lc, path: at, fm, is };
  const state = s.lc.facts.get(at)?.rejected ? "rejected" : told(is);
  const ended = is.phase === "retired" || state === "rejected";
  // What to do about the one that names it, not about the target.
  if (!rejected && is.class === "record" && ended) {
    const by = is.reason === "superseded" ? replacedBy(target) : null;
    // Several: which one holds is not decided yet.
    const one = by !== null && by !== s.path && mayName(s, key, by) ? by : null;
    return refuse(
      s.path,
      `cannot ${VERBS[key]} ${at}, which is ${by === null ? state : `replaced by ${by}`}`,
      one === null
        ? out
        : askPerson(
            `if it is to ${VERBS[key]} ${one} instead, review it against that and name it with ${command(s, "link", `--remove ${linkOption(s.lc.bundle, key, at)} --add ${linkOption(s.lc.bundle, key, one)}`)}; if not, take it out of ${key}, or cancel this one`,
          ),
    );
  }
  const no = rejected
    ? is.class !== "record"
      ? notInForce(target, VERBS[key] === "amend" ? "amended" : "replaced")
      : key === "supersedes"
        ? amendsAnother(target)
        : null
    : RULES[key === "amends" ? "amend-target" : "supersede-target"](target);
  if (no?.refusal !== undefined) {
    const { code, message, command: next } = no.refusal;
    return {
      verdict: "refused",
      conditions: [],
      refusal: refusal(code, s.path, message, next),
    };
  }
  return key === "supersedes" ? versionReplaced(s, at) : null;
}
// Whether `target` may take the place of one that is out of effect: not when
// it is named already, which link refuses as well.
function mayName(
  s: Subject,
  key: "supersedes" | "amends",
  target: string,
): boolean {
  const named = (dependencyTargets(s.fm[key]) ?? []).some(
    (v) => documentAt(s.lc.bundle, v, s.path) === target,
  );
  const fm = s.lc.bundle.concepts.get(target)?.frontmatter;
  // Several that replaced it come as one text, which is no document.
  if (named || fm === undefined) return false;
  const is = phaseOf(s.lc, target);
  if (!is.ok) return false;
  // Not refusedTarget(): two that replace each other would not end.
  const rule = key === "amends" ? "amend-target" : "supersede-target";
  return (
    RULES[rule]({ lc: s.lc, path: target, fm, is }).verdict === "allowed" &&
    (key === "amends" || versionReplaced(s, target) === null)
  );
}
const VERBS = { supersedes: "replace", amends: "amend" } as const;

// Every operation, as judge() answers without details.
export function actionsOf(
  lc: Lifecycle,
  path: string,
): Record<Operation, Judgement> {
  return Object.fromEntries(
    OPERATIONS.map((o) => [o, judge(lc, path, o)]),
  ) as Record<Operation, Judgement>;
}

const RULES: {
  [O in Operation]: (s: Subject, d?: Details[O]) => Judgement;
} = {
  review(s, d) {
    if (isDraftVersion(s)) return madeFromOthers(s);
    if (s.is.phase === "retired") return tooLate(s, "cannot be reviewed");
    if (s.is.phase !== "fixed") return allowed();
    // A review records the content as it is, as a stamp does.
    const changed = changedSinceFinalized(s);
    if (changed !== null) return putBack(s, changed);
    if (d === undefined) {
      return conditional(
        "the body and the frontmatter are as they were recorded",
        "of the files, only those of sources changed, or that of resource has no hash yet",
      );
    }
    if (d.bodyChanged || d.meaningChanged) {
      return tooLate(s, "its content cannot change");
    }
    // stamp is where a person confirms what it is now.
    if (d.frontmatterChanged) {
      return refuse(
        s.path,
        "is finalized, and its frontmatter has changed",
        askPerson(
          "put its title back if that was changed, then record the rest with stamp",
        ),
      );
    }
    // The first hash of a file is a record of what was finalized. snapshot and
    // finalize write it with the file (ADR-146).
    return d.files?.includes("resource") && has(s.fm.resource_sha256)
      ? refuse(
          s.path,
          "is finalized, and the file of its resource is a part of it",
          fixByHand("put the file back as it was"),
        )
      : allowed();
  },

  stamp(s, d) {
    if (isDraftVersion(s)) return madeFromOthers(s);
    if (s.is.phase === "retired") return tooLate(s, "cannot be recorded");
    if (s.is.phase !== "fixed") return allowed();
    const changed = changedSinceFinalized(s);
    if (changed !== null) {
      return putBack(s, changed);
    }
    // The hash does not tell which key it was.
    const confirm =
      "a person confirms that its title is as it was finalized, and its dependencies and files as they are now";
    if (d === undefined) {
      return conditional(
        "only the frontmatter differs from its record",
        confirm,
      );
    }
    return d.bodyChanged
      ? tooLate(s, "its content cannot change")
      : allowed(confirm);
  },

  "link-add"(s, d) {
    if (isDraftVersion(s)) return madeFromOthers(s);
    if (s.is.phase === "retired" || s.is.version) {
      return tooLate(s, "cannot take a dependency");
    }
    if (s.is.phase === "fixed") return addToFixed(s, d);
    if (d === undefined) {
      return conditional(
        "the dependency makes no cycle",
        "only amends names a version",
        s.is.class === "record"
          ? "supersedes and amends name a document that can be replaced or amended, and amends only one"
          : "the key is not supersedes or amends",
      );
    }
    const found = targetOf(s, d.target);
    if ("verdict" in found) return found;
    if (d.key === "supersedes" || d.key === "amends") {
      return replaceWith(s, d.key, found.target);
    }
    return (
      versionAsTarget(s, found.target) ?? uncircled(s, d.key, found.target)
    );
  },

  "link-remove"(s, d) {
    if (isDraftVersion(s)) return madeFromOthers(s);
    if (s.is.version) return tooLate(s, "cannot lose a dependency");
    const finalized = has(s.fm.finalized);
    if (d !== undefined && finalized && isChange(d.key)) {
      return s.is.phase === "fixed" && changedSinceFinalized(s) === d.key
        ? putBack(s, d.key)
        : tooLate(s, `its ${d.key} cannot be taken out`);
    }
    const warning =
      s.is.phase === "fixed"
        ? ["the record of what it rested on is lost with the dependency"]
        : [];
    return d === undefined && finalized
      ? conditional("the key is not supersedes or amends", ...warning)
      : allowed(...warning);
  },

  set(s, d) {
    if (d?.key === "status") return setStatus(s, d.value);
    if (d !== undefined) return setKey(s, d) ?? allowed();
    const refused = conditionsOfSet(s);
    return refused.length > 0 ? conditional(...refused) : allowed();
  },

  move(s, d) {
    if (s.is.phase === "draft" || s.is.phase === "updating") return allowed();
    if (d === undefined) return conditional("it stays in its directory");
    const to = posix.normalize(d.to.replace(/^\/+/, ""));
    return posix.dirname(to) === posix.dirname(s.path)
      ? allowed()
      : refuse(s.path, `is ${told(s.is)} and cannot leave its directory`, {
          next: "give a new name in the same directory",
        });
  },

  cancel(s) {
    return s.is.phase !== "retired" || s.is.reason === "ended"
      ? allowed()
      : refuse(s.path, `is ${told(s.is)} already`, NO_CHANGE);
  },

  "reopen-draft"(s) {
    if (s.is.class === "living" && isReopenable(s)) return reopened(s);
    if (s.is.phase === "retired") {
      return s.is.reason === "cancelled-draft"
        ? refuse(s.path, "is a draft again without a status", unsetStatus(s))
        : tooLate(s, "cannot be made a draft again");
    }
    if (s.is.phase === "draft") {
      return refuse(s.path, "is a draft already", NO_CHANGE);
    }
    return s.is.phase === "updating"
      ? refuse(s.path, "is past being a draft", { next: "edit it as it is" })
      : tooLate(s, "cannot be made a draft again");
  },

  "unset-status"(s) {
    if (isReopenable(s)) return reopened(s);
    if (s.is.phase === "retired") return tooLate(s, "cannot be reopened");
    if (s.is.phase === "draft" && s.is.class === "living") return allowed();
    if (s.is.phase === "draft") {
      return refuse(s.path, "is a draft until it is finalized", finalizeIt(s));
    }
    // One that says nothing (stable) may go.
    return has(s.fm.status)
      ? allowed()
      : refuse(
          s.path,
          `is ${told(s.is)} already`,
          nothingTo("there is no status to take out"),
        );
  },

  finalize(s) {
    if (s.is.class === "living") {
      const why = `${kindOf(s)} is not finalized, but edited as it is`;
      return has(s.fm.finalized)
        ? refuse(s.path, why, byHand(s))
        : s.is.phase === "draft"
          ? refuse(s.path, why, unsetStatus(s))
          : s.is.phase === "retired"
            ? refuse(s.path, why, asItIs(s))
            : refuse(s.path, why, {
                next: `to agree on its content is to make a version of it, with ${SNAPSHOT}; until then, leave it as it is`,
              });
    }
    // What planFinalize checks: none of it is told by the phase.
    if (s.is.phase === "draft") {
      return conditional(
        "validate reports no error in it",
        "its content is as it was recorded, and so is the file of resource, which can be read and is no document of the bundle",
        "it is reviewed: stale does not list it, but for its date to be looked at again",
        "what it supersedes and amends can be replaced and amended, or it is rejected",
      );
    }
    return s.is.phase === "fixed"
      ? refuse(s.path, "is finalized already", NO_CHANGE)
      : tooLate(s, "cannot be finalized");
  },

  revoke(s) {
    if (!has(s.fm.finalized)) {
      const why = "was never finalized, so nothing is to revoke";
      return s.is.phase === "retired"
        ? refuse(s.path, why, nothingTo("leave it as it is"))
        : refuse(s.path, why, {
            next: "cancel it instead",
            command: command(s, "set", "--set status=deprecated"),
          });
    }
    if (s.is.class === "living") {
      return refuse(s.path, `${kindOf(s)} is not revoked`, byHand(s));
    }
    const replaced = s.is.reason === "superseded";
    if (replaced || s.is.phase === "fixed" || s.is.reason === "cancelled") {
      const later = laterThan(s.lc, s.path);
      return later.length === 0
        ? allowed()
        : refuse(
            s.path,
            `is ${replaced ? told(s.is) : "amended by another document"} and cannot be revoked`,
            revokeFirst(s, later),
          );
    }
    if (s.is.reason === "revoked") {
      return refuse(s.path, `is ${told(s.is)} already`, NO_CHANGE);
    }
    return s.is.reason === "ended"
      ? refuse(
          s.path,
          `is ${told(s.is)} already`,
          askPerson(
            "leave it as it is, or cancel it if it is not to come back with that one",
          ),
        )
      : tooLate(s, "cannot be revoked");
  },

  "snapshot-source"(s) {
    if (s.is.class === "record") {
      return refuse(
        s.path,
        "is finalized by itself, not as a part of a version",
        {
          next: "make the version from documents that are edited as they are",
        },
      );
    }
    if (s.is.phase === "updating") return allowed();
    return s.is.phase === "draft"
      ? refuse(s.path, "is a draft, not approved yet", unsetStatus(s))
      : tooLate(s, "cannot be a part of a version");
  },

  decide(s) {
    if (!isRequest(s.fm)) {
      // An approval is told by finalizing a record, a draft alone; how far
      // the work is, by the types that have it.
      const keys = stateKeysOf(s.fm.type);
      return refuse(s.path, "is not a Change Request", {
        next:
          keys.includes("decision_state") && s.is.phase === "draft"
            ? "its decision takes effect when it is finalized"
            : keys.includes("work_state")
              ? "how far its work is goes in work_state (adaptrace set)"
              : "decide records what was decided about a Change Request only",
      });
    }
    if (isDraftVersion(s)) return madeFromOthers(s);
    return s.is.phase === "retired" || s.is.phase === "fixed"
      ? tooLate(s, "cannot be decided on")
      : allowed();
  },

  "supersede-target"(s) {
    return notInForce(s, "replaced") ?? amendsAnother(s) ?? allowed();
  },

  "amend-target"(s) {
    return notInForce(s, "amended") ?? allowed();
  },
};

const kindOf = (s: Subject): string =>
  typeof s.fm.type === "string" ? `a ${s.fm.type}` : "a document with no type";
const has = (v: unknown) => v !== undefined && v !== null;
const isChange = (key: string) => key === "supersedes" || key === "amends";
const isRequest = (fm: Frontmatter) => fm.type === "Change Request";
const isDraftVersion = (s: Subject) => s.is.version && !has(s.fm.finalized);
const finalizedOf = (fm: Frontmatter) =>
  (has(fm.finalized) ? fm.finalized : {}) as Record<string, unknown>;

// Cancelled by a person before anything was finalized.
const isReopenable = (s: Subject) =>
  (s.is.reason === "cancelled" || s.is.reason === "cancelled-draft") &&
  !has(s.fm.finalized);

const STATES: Record<RetiredReason, string> = {
  revoked: "revoked",
  superseded: "replaced by another document",
  cancelled: "cancelled",
  "cancelled-draft": "cancelled",
  ended: "retired with the document it amends",
};
const told = (is: PhaseOf): string =>
  is.reason !== undefined
    ? STATES[is.reason]
    : { draft: "a draft", updating: "in use", fixed: "finalized", retired: "" }[
        is.phase
      ];

function command(s: Subject, verb: string, rest: string): string {
  return `adaptrace ${verb} ${word(s.path)} ${rest}${rest === "" ? "" : " "}--by <you> --bundle ${word(s.lc.bundle.root)}`;
}
const revokeFirst = (s: Subject, later: readonly string[]): Next => {
  const steps = revokeSteps(s.lc, later);
  const { root } = s.lc.bundle;
  const [only, ...rest] = steps;
  if (only !== undefined && rest.length === 0) {
    return only.cancel
      ? {
          next: `cancel ${only.path} first, which is retired with the document it amends, and then revoke it`,
          command: cancelCommand(root, only.path),
        }
      : {
          next: `revoke ${only.path} first`,
          command: revokeCommand(root, only.path),
        };
  }
  const told = steps.map((step) =>
    step.cancel
      ? `${step.path} (cancel it before that: it is retired with the document it amends)`
      : step.path,
  );
  return { next: `revoke these first, in this order: ${told.join(", ")}` };
};
const unsetStatus = (s: Subject): Next => ({
  next: "take its status out",
  command: command(s, "set", "--unset status"),
});
const finalizeIt = (s: Subject): Next => ({
  next: "finalize it",
  // What was decided is given with it (ADR-136).
  command: command(
    s,
    "finalize",
    s.fm.type === "Decision" || s.fm.type === "Approval"
      ? "--decision-state <state>"
      : "",
  ),
});

// Without a status a requirement is approved, so a person says which it is;
// what is to be finalized is a draft again either way.
const reopenIt = (s: Subject): Next =>
  s.is.class === "record"
    ? {
        next: "reopen it first",
        command: command(s, "set", "--unset status"),
      }
    : askPerson(
        "reopen it first, with adaptrace set --set status=draft as a draft, or with adaptrace set --unset status as approved",
      );

// A fixed or retired document, for what its phase does not allow: what to do
// follows from the phase alone, whatever was asked.
function tooLate(s: Subject, what: string): Judgement {
  return refuse(s.path, `is ${told(s.is)} and ${what}`, instead(s));
}
function instead(s: Subject): Next {
  if (isReopenable(s)) return reopenIt(s);
  if (s.is.reason === "superseded") {
    return { next: `work on what replaced it, ${replacedBy(s)}` };
  }
  if (s.is.phase === "retired") return { next: "make a new document" };
  if (s.is.version) {
    return askPerson(
      "change the documents it was made from and make a new version, or amend it with a new document",
    );
  }
  if (s.is.class === "living") {
    return byHand(s);
  }
  return RULES["supersede-target"](s).verdict === "allowed"
    ? askPerson(
        "make a new document that supersedes it, or amends a part of it",
      )
    : RULES["amend-target"](s).verdict === "allowed"
      ? { next: "make a new document that amends it" }
      : { next: "make a new document" };
}

const byHand = (s: Subject): Next =>
  fixByHand(`take out its finalized by hand, as ${kindOf(s)} has none`);

// For what is not done to a document that is not finalized.
const asItIs = (s: Subject): Next =>
  has(s.fm.finalized)
    ? byHand(s)
    : s.is.phase === "retired"
      ? askPerson("leave it cancelled, or reopen it to change it")
      : { next: "edit it as it is" };

// What stands in its place now: each replacement, followed to its end.
const replacedBy = (s: Subject): string => {
  const ends = (s.lc.replacers.get(s.path) ?? []).map((r) =>
    destinationOf(s.lc, r, s.path),
  );
  return [...new Set(ends)].sort().join(" and ");
};

const madeFromOthers = (s: Subject): Judgement =>
  refuse(s.path, "is a version, made from other documents", {
    next: `change those, then make the version again with ${SNAPSHOT}`,
  });

// The documents a key names, there or not, each once and without .md, as the
// content hash reads them. A value that is no path names none, and is for
// validate to show.
const namedIn = (s: Subject, value: unknown): string[] => {
  const paths = (dependencyTargets(value) ?? []).flatMap(
    (t) => (documentAt(s.lc.bundle, t, s.path) ?? resolvePath(t, s.path)) || [],
  );
  return [...new Set(paths.map((p) => p.replace(/\.md$/, "")))].sort();
};

// The key of what it changes that is not what its finalized put in effect,
// or null. A rejected one put nothing in effect.
function changedSinceFinalized(s: Subject): "supersedes" | "amends" | null {
  if (s.lc.facts.get(s.path)?.rejected) return null;
  const finalized = finalizedOf(s.fm);
  return (
    (["supersedes", "amends"] as const).find(
      (k) =>
        canonical(namedIn(s, s.fm[k])) !== canonical(namedIn(s, finalized[k])),
    ) ?? null
  );
}

const putBack = (s: Subject, key: "supersedes" | "amends") =>
  refuse(
    s.path,
    `its ${key} is not what its finalized put in effect`,
    s.is.class === "living"
      ? byHand(s)
      : fixByHand(`put ${key} back by hand as finalized.${key} has it`),
  );

// The document a new dependency names, or why it cannot be one.
function targetOf(s: Subject, value: string): { target: string } | Judgement {
  const target = documentNamed(s.lc.bundle, value);
  if (target === null) {
    return refuse(
      s.path,
      `${value} is not in the bundle`,
      { next: "name a document of the bundle" },
      "not-in-bundle",
    );
  }
  if (target === s.path) {
    return {
      ...refuse(
        s.path,
        "cannot depend on itself",
        { next: "name another document" },
        "dependency-cycle",
      ),
      cycle: { path: [target, target], removable: [] },
    };
  }
  // Its phase may hang on another document, as what it amends.
  const is = phaseOf(s.lc, target);
  return is.ok
    ? { target }
    : refuse(
        s.path,
        `cannot point at ${target}: ${is.problem.message}`,
        { next: `fix ${is.problem.path} first` },
        is.problem.code,
      );
}

function versionAsTarget(s: Subject, target: string): Judgement | null {
  if (s.lc.facts.get(target)?.version !== true) return null;
  return refuse(s.path, `${target} is a version, which changes as a whole`, {
    next: "depend on the documents it was made from",
  });
}

// What a fixed document rested on may be added later (ADR-061); what it is
// for may not.
function addToFixed(s: Subject, d?: Details["link-add"]): Judgement {
  if (d === undefined) {
    return conditional(
      "the key is derived_from or depends_on",
      "the document named is not a version",
      "a person confirms one dated after the finalize, or without a date",
    );
  }
  if (d.key !== "derived_from" && d.key !== "depends_on") {
    return tooLate(s, `cannot take ${d.key}, only what it rested on`);
  }
  const found = targetOf(s, d.target);
  if ("verdict" in found) return found;
  const { target } = found;
  return (
    versionAsTarget(s, target) ??
    (isBefore(s, target)
      ? allowed()
      : allowed(
          `a person confirms that ${s.path} rested on ${target}, which is not known to be older than its finalize`,
        ))
  );
}

// Whether `target` is known to be no later than the finalize of `s`.
function isBefore(s: Subject, target: string): boolean {
  const fm = s.lc.bundle.concepts.get(target)?.frontmatter ?? {};
  const at = finalizedOf(s.fm).at;
  const date = [
    fm.occurred_at,
    finalizedOf(fm).agreed_at,
    (fm.created as Record<string, unknown> | null | undefined)?.at,
  ].find(has);
  if (typeof date !== "string" || !realDay(date)) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date <= String(at).slice(0, 10)
    : timeOf(date) <= recordTime(s.fm.finalized);
}

// supersedes and amends are for documents that are finalized, on both sides,
// and a version is replaced by a version alone.
function replaceWith(
  s: Subject,
  key: "supersedes" | "amends",
  target: string,
): Judgement {
  if (s.is.class !== "record") {
    return refuse(
      s.path,
      `${kindOf(s)} cannot have ${key}`,
      askPerson(
        "take what it changes to a document that is finalized, or edit the other one if it is edited as it is",
      ),
    );
  }
  // With two, the phase could not be told when one of them retires (ADR-143).
  const other =
    key === "amends" && has(s.fm.amends)
      ? // Of a value that is no path at all, the value.
        (dependencyTargets(s.fm.amends) ?? [String(s.fm.amends)]).find(
          (t) => documentAt(s.lc.bundle, t, s.path) !== target,
        )
      : undefined;
  if (other !== undefined) {
    const at =
      documentAt(s.lc.bundle, other, s.path) ?? resolvePath(other, s.path);
    return refuse(
      s.path,
      `has '${other}' in its amends already, and amends only one`,
      at && dependencyTargets(s.fm.amends) !== null
        ? {
            next: "take that out first",
            command: command(
              s,
              "link",
              `--remove ${linkOption(s.lc.bundle, "amends", at)}`,
            ),
          }
        : fixByHand("correct its amends by hand first, as that is no document"),
    );
  }
  const no = judge(
    s.lc,
    target,
    key === "amends" ? "amend-target" : "supersede-target",
  ).refusal;
  if (no !== undefined) {
    return {
      verdict: "refused",
      conditions: [],
      refusal: refusal(no.code, s.path, no.message, no.command),
    };
  }
  return key === "amends"
    ? uncircled(s, key, target)
    : (versionReplaced(s, target) ?? allowed());
}

// Replacing it would drop the rest of what it amends.
function amendsAnother(s: Subject): Judgement | null {
  const amends = [s.fm.amends, finalizedOf(s.fm).amends];
  return amends.some((v) => namedIn(s, v).length > 0)
    ? refuse(
        s.path,
        "amends another document and cannot be replaced",
        askPerson("amend it instead, or replace the document it amends"),
      )
    : null;
}

// A version is replaced by a version alone.
function versionReplaced(s: Subject, target: string): Judgement | null {
  return s.lc.facts.get(target)?.version === true && !s.is.version
    ? refuse(
        s.path,
        `${target} is a version`,
        askPerson(`amend it, or make the next version with ${SNAPSHOT}`),
      )
    : null;
}

// Null when it may be replaced or amended.
function notInForce(s: Subject, what: string): Judgement | null {
  if (s.is.class !== "record") {
    return refuse(s.path, `${kindOf(s)} is not ${what}`, asItIs(s));
  }
  if (s.is.phase === "draft") {
    return refuse(
      s.path,
      `is a draft and cannot be ${what}`,
      askPerson(
        isDraftVersion(s)
          ? `leave it as it is, or make it again with ${SNAPSHOT}`
          : "edit it, or finalize it first",
      ),
    );
  }
  if (isReopenable(s)) {
    return refuse(s.path, `was never finalized and cannot be ${what}`, {
      next: "make a new document",
    });
  }
  if (s.is.phase === "retired") return tooLate(s, `cannot be ${what}`);
  return s.lc.facts.get(s.path)?.rejected
    ? refuse(s.path, `was rejected and cannot be ${what}`, {
        next: "make a new document",
      })
    : null;
}

const usage = (s: Subject, why: string, next: string) =>
  refuse(s.path, why, { next }, "usage");

function setStatus(s: Subject, value: unknown): Judgement {
  if (value === "deprecated") return RULES.cancel(s);
  if (
    has(value) &&
    !(LIFECYCLE_STATUSES as readonly unknown[]).includes(value)
  ) {
    return usage(
      s,
      `status is one of ${LIFECYCLE_STATUSES.join(", ")}`,
      "use work_state for progress",
    );
  }
  // stable is what no status means.
  const inUse = s.is.phase === "updating" || s.is.phase === "fixed";
  if (value === "stable" && inUse) return allowed();
  // What is finalized is reopened in one way, by taking the status out.
  if (value === "stable" && s.is.class === "record" && isReopenable(s)) {
    return tooLate(s, "is not reopened with a status");
  }
  return value === "draft"
    ? RULES["reopen-draft"](s)
    : RULES["unset-status"](s);
}

// What of set is refused, as conditions: the keys setKey refuses even with the
// value they have, then those it refuses for some values.
function conditionsOfSet(s: Subject): string[] {
  const never = ["title", "sources", "resource", "decision_state"]
    .filter((key) => setKey(s, { key, value: s.fm[key] }) !== null)
    .join(", ");
  const out = never === "" ? [] : [`the key is none of ${never}`];
  if (s.is.phase === "fixed") out.push("sources only gains entries");
  return out;
}

// Null when the key may be set.
function setKey(s: Subject, d: Details["set"]): Judgement | null {
  const { key, value } = d;
  const why = refusedKey(key, value === undefined);
  if (why !== null) return usage(s, why, "leave it out of set");
  if (key === "decision_state" && has(s.fm.finalized)) {
    return tooLate(s, "its decision_state cannot change");
  }
  // Its approval is its finalize (ADR-136).
  if (
    isDraftVersion(s) &&
    ["title", "sources", "resource", "decision_state"].includes(key)
  ) {
    return madeFromOthers(s);
  }
  if (key === "decision_state" && isRequest(s.fm)) {
    const why = "its decision_state is written by decide alone";
    return isReopenable(s)
      ? refuse(s.path, why, reopenIt(s))
      : refuse(s.path, why, {
          next: "use decide",
          command: command(
            s,
            "decide",
            `--decision-state ${typeof value === "string" ? word(value) : "<state>"}`,
          ),
        });
  }
  const late = s.is.phase === "fixed" || s.is.phase === "retired";
  if (late && (key === "title" || key === "resource")) {
    return tooLate(s, `its ${key} cannot change`);
  }
  if (late && key === "sources") {
    return s.is.phase === "fixed" && gains(s.fm.sources, value)
      ? null
      : tooLate(
          s,
          s.is.phase === "fixed"
            ? "its sources can only be added to"
            : "its sources cannot change",
        );
  }
  return null;
}

// Whether every entry of `now` is still in `next`.
function gains(now: unknown, next: unknown): boolean {
  const left = [next ?? []].flat().map(canonical);
  return [now ?? []].flat().every((entry) => {
    const at = left.indexOf(canonical(entry));
    if (at !== -1) left.splice(at, 1);
    return at !== -1;
  });
}

// The dependencies a cycle is made of (ADR-134). A version is left out: what
// amends one is no part of what it is made from.
const CYCLE_KEYS: readonly LinkKey[] = [...PROPAGATING_KEYS, "amends"];
// Only documents still worked on lead further: what a fixed or a retired one
// depends on is a record of its time. One that cannot be told does not
// either: validate shows it, and the cycle there may be once it is fixed.
function worked(lc: Lifecycle, path: string): boolean {
  const is = phaseOf(lc, path);
  return is.ok && (is.phase === "draft" || is.phase === "updating");
}
const inCycles = (lc: Lifecycle, key: LinkKey, target: string) =>
  key !== "amends" || lc.facts.get(target)?.version !== true;
// Whether a dependency there is may make a cycle, for validate.
export function countsInCycle(lc: Lifecycle, edge: Edge): boolean {
  return (
    edge.kind !== "references" &&
    CYCLE_KEYS.includes(edge.kind) &&
    inCycles(lc, edge.kind, edge.to) &&
    worked(lc, edge.from)
  );
}
function cycleTargets(lc: Lifecycle, path: string, key: LinkKey): string[] {
  const concept = lc.bundle.concepts.get(path);
  if (concept === undefined) return [];
  return targetsOf(lc.bundle, concept, key).filter((t) => inCycles(lc, key, t));
}

const reopened = (s: Subject): Judgement =>
  circle(s, null) ?? allowed("its dependents look at it again");

function uncircled(s: Subject, key: LinkKey, target: string): Judgement {
  return (CYCLE_KEYS.includes(key) ? circle(s, target) : null) ?? allowed();
}

// Refused when the document would be in a cycle, with `added` among what it
// depends on.
function circle(s: Subject, added: string | null): Judgement | null {
  const { lc } = s;
  const next = (at: string): string[] => {
    if (at !== s.path && !worked(lc, at)) return [];
    const out = CYCLE_KEYS.flatMap((k) => cycleTargets(lc, at, k));
    if (at === s.path && added !== null) out.push(added);
    return [...new Set(out)].sort();
  };
  const path = shortest(s.path, next);
  if (path === null) return null;
  // Two documents may be linked by several keys: all of them have to go. The
  // step that is to be added is there whatever is taken out.
  const steps = path
    .slice(0, -1)
    .map((from, i) => {
      const target = path[i + 1] ?? "";
      if (i === 0 && target === added) return [];
      return CYCLE_KEYS.filter((k) =>
        cycleTargets(lc, from, k).includes(target),
      ).map((key) => ({ path: from, key, target }));
    })
    .filter(
      (step) =>
        step.length > 0 &&
        step.every(
          (r) => judge(lc, r.path, "link-remove", r).verdict !== "refused",
        ),
    );
  const removable = steps.flat();
  const named = steps
    .map((step) => {
      const keys = step.map((r) => r.key).join(" and ");
      return `${keys} ${pathTo(step[0]?.target ?? "")} of ${step[0]?.path}`;
    })
    .join(", or ");
  return {
    ...refuse(
      s.path,
      `would be in a cycle: ${path.join(" -> ")}`,
      {
        next:
          named === ""
            ? "leave the dependency out"
            : `take out with link --remove ${named}`,
      },
      "dependency-cycle",
    ),
    cycle: { path, removable },
  };
}

// The shortest way from `start` back to it, or null. Of several, the first by
// path: each level is walked in the order of the ways that lead to it.
function shortest(
  start: string,
  next: (at: string) => string[],
): string[] | null {
  const from = new Map<string, string>();
  const queue = [start];
  for (const at of queue) {
    for (const to of next(at)) {
      if (to === start) {
        const way = [start];
        for (let p = at; p !== start; p = from.get(p) ?? start) way.unshift(p);
        return [start, ...way];
      }
      if (from.has(to)) continue;
      from.set(to, at);
      queue.push(to);
    }
  }
  return null;
}
