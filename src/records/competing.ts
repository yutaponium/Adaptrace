// What a person needs to settle decisions that compete (ADR-151): each of them
// with the same items, what to run for it to hold, and what that leaves. It is
// worked out by doing it to the bundle in memory, and none is recommended.
import {
  judge,
  type RevokeStep,
  revokeOrder,
  revokeSteps,
} from "../checks/actions";
import { cancelCommand, revokeCommand, word } from "../checks/next-command";
import { type Bundle, withFiles } from "../core/bundle";
import {
  lifecycle,
  type PhaseOf,
  phaseOf,
  type RetiredReason,
  targetsOf,
} from "../core/lifecycle";
import { pathTo } from "../core/links";
import { type Competing, competingOf, replacementsOf } from "../core/look";
import { type Effects, effectsOf } from "./effects";
import { competeAgain, planRevoke } from "./revoke";
import { planSet } from "./set";

export interface Settling {
  // To run in this order.
  commands: string[];
  kept: string[];
  revoked: string[];
  // Whether what is kept is in effect then: one that was cancelled, or that
  // another replaced since, is not. Null when none is kept, there is
  // a problem, or it cannot be told.
  inEffect: boolean | null;
  // On the other documents, once the revokes are done. Null when there is a
  // problem.
  effects: Effects | null;
  // The other competitions that what is revoked had settled, and that are
  // there again then.
  reopens: Competing[];
  // Why it cannot be kept as it is: a revoke is refused, it goes with a rival
  // it amended, or they would compete all the same.
  // Nothing else is told then.
  problem: string | null;
}
export interface Candidate {
  path: string;
  title: string | null;
  decision_state: string | null;
  // How it stands now: null when it cannot be told, or it is not retired.
  phase: PhaseOf["phase"] | null;
  reason: RetiredReason | null;
  replacedBy: string[];
  // Who recorded the finalize, and what it tells of the agreement.
  by: string | null;
  at: string | null;
  agreed_by: string | null;
  agreed_at: string | null;
  basis: string | null;
  toKeep: Settling;
}
export interface CompetingShown extends Omit<Competing, "candidates"> {
  candidates: Candidate[];
  // Of replaces-revoked: to leave the one revoked so, and keep none.
  toKeepNone?: Settling;
}

// Of the document that competes and of the one it is about alike.
export function competingShown(bundle: Bundle, path: string): CompetingShown[] {
  const lc = lifecycle(bundle);
  return competingOf(lc)
    .map((c) => {
      // What replaced one of them since is the decision in effect: a person may
      // want that one.
      const ends = [...replacementsOf(lc, c.candidates).ends].filter(
        (p) => !lc.facts.get(p)?.cancelled,
      );
      const all = [...new Set([...c.candidates, ...ends])].sort();
      return { ...c, direct: c.candidates, candidates: all };
    })
    .filter((c) => c.of === path || c.candidates.includes(path))
    .map((c) => {
      // The cancelled ones are no candidates of replaces-revoked, but two of
      // them left would compete with each other (replaced-twice).
      const cancelled = (lc.replacers.get(c.of) ?? []).filter(
        (p) => !c.candidates.includes(p),
      );
      const gone = [
        ...c.candidates,
        ...(cancelled.length > 1 ? cancelled : []),
      ];
      const none = settling(bundle, c, gone.sort(), []);
      const twice = c.kind === "replaced-twice";
      return {
        kind: c.kind,
        of: c.of,
        candidates: c.candidates.map((p) => ({
          ...told(bundle, p),
          toKeep: twice
            ? settling(
                bundle,
                c,
                // With what is reached around it gone, but for what leads to
                // it, every replacement goes through it: it is settled.
                [...replacementsOf(lc, c.direct, p).all]
                  .filter((o) => !replacementsOf(lc, [o]).all.has(p))
                  .sort(),
                [p],
              )
            : // What was revoked stays so, and nothing can replace it: the
              // decision is made again, in place of what is in effect.
              // What it is to replace is not known until they can be.
              none.problem !== null
              ? none
              : again(bundle, p, none),
        })),
        ...(twice ? {} : { toKeepNone: none }),
      };
    });
}

const textOf = (v: unknown) =>
  typeof v === "string" && v.trim() !== "" ? v : null;

function told(bundle: Bundle, path: string): Omit<Candidate, "toKeep"> {
  const fm = bundle.concepts.get(path)?.frontmatter;
  const f = (fm?.finalized ?? {}) as Record<string, unknown>;
  const lc = lifecycle(bundle);
  const is = phaseOf(lc, path);
  return {
    path,
    title: textOf(fm?.title),
    decision_state: textOf(fm?.decision_state),
    phase: is.ok ? is.phase : null,
    reason: (is.ok ? is.reason : undefined) ?? null,
    replacedBy: [...(lc.replacers.get(path) ?? [])].sort(),
    by: textOf(f.by),
    at: textOf(f.at),
    agreed_by: textOf(f.agreed_by),
    agreed_at: textOf(f.agreed_at),
    basis: textOf(f.basis),
  };
}

// Revokes `gone`, each after what came later.
function settling(
  bundle: Bundle,
  about: Pick<Competing, "kind" | "of">,
  gone: readonly string[],
  keep: readonly string[],
): Settling {
  const lc = lifecycle(bundle);
  const revoked = revokeOrder(lc, gone);
  const steps = revokeSteps(lc, revoked);
  const { after, problem: refused } = revokedIn(bundle, steps);
  const lost = keep.find((p) => revoked.includes(p));
  // Of either kind: one that was revoked may be replaced twice as well.
  const still = competingOf(lifecycle(after)).find((c) => c.of === about.of);
  // First what no change to the records would help.
  const problem =
    lost !== undefined
      ? `${lost} amended one of the others, so it cannot be kept without them; keep another, or revoke them all and make the decision again in a new document`
      : (refused ??
        (still !== undefined
          ? about.kind === "replaced-twice" && still.kind !== about.kind
            ? `${about.of} was revoked as well, so nothing that replaced it can be kept as it is; take the steps told for that (replaces-revoked), which make the decision again`
            : "the decisions would compete all the same; their records replace each other, so put right by hand what was edited in finalized"
          : null));
  // A revoke cannot be taken back: steps are told only when all of them can be
  // run, and settle it.
  if (problem !== null) {
    return {
      commands: [],
      kept: [],
      revoked: [],
      inEffect: null,
      effects: null,
      reopens: [],
      problem,
    };
  }
  const effects = effectsOf(bundle, after, "");
  const inForce = (p: string) => {
    const is = phaseOf(lifecycle(after), p);
    return is.ok ? is.phase === "fixed" : null;
  };
  // One at most is kept.
  const [kept] = keep;
  return {
    commands: steps.flatMap(({ path, cancel }) => [
      ...(cancel ? [cancelCommand(bundle.root, path)] : []),
      revokeCommand(bundle.root, path),
    ]),
    kept: [...keep],
    revoked,
    inEffect: kept === undefined ? null : inForce(kept),
    effects: {
      ...effects,
      retired: effects.retired.filter((r) => !revoked.includes(r.path)),
    },
    reopens: competeAgain(lc, lifecycle(after)),
    problem,
  };
}

function revokedIn(
  bundle: Bundle,
  steps: readonly RevokeStep[],
): { after: Bundle; problem: string | null } {
  let after = bundle;
  // A document may be written more than once: revoked, then its copies.
  const texts = new Map<string, string>();
  const read = (p: string) => texts.get(p) ?? bundle.texts.get(p) ?? "";
  const put = (files: { path: string; text: string }[]) => {
    for (const { path, text } of files) texts.set(path, text);
    after = withFiles(after, files);
  };
  for (const { path, cancel } of steps) {
    const stamp = { by: "human:you", at: new Date().toISOString() };
    if (cancel) {
      const set = { status: "deprecated" };
      const done = planSet(after, path, read, stamp, {
        set,
        unset: [],
        given: false,
      });
      if ("error" in done) return { after, problem: done.error };
      put([done]);
    }
    const change = planRevoke(after, path, read, stamp, {
      reason: "settled",
      given: false,
    });
    if ("error" in change) return { after, problem: change.error };
    put([change, ...change.copies]);
  }
  return { after, problem: null };
}

// `none`, and then the decision `path` made again, in place of what is in
// effect of what it had replaced, and what those that are revoked had before
// it, amending what it amended.
function again(bundle: Bundle, path: string, none: Settling): Settling {
  const steps = revokeSteps(lifecycle(bundle), none.revoked);
  const { after } = revokedIn(bundle, steps);
  const lc = lifecycle(after);
  const targets = (p: string, key: "supersedes" | "amends") => {
    const concept = after.concepts.get(p);
    return concept === undefined ? [] : targetsOf(after, concept, key);
  };
  // What it amends, and what that amends in turn, is to stay in effect: a
  // document cannot replace what it depends on so.
  const amends = targets(path, "amends").filter(
    (p) => judge(lc, p, "amend-target").verdict !== "refused",
  );
  const amended = new Set<string>();
  const bases = [...amends];
  for (let at = bases.pop(); at !== undefined; at = bases.pop()) {
    if (amended.has(at)) continue;
    amended.add(at);
    bases.push(...targets(at, "amends"));
  }
  const old = new Set<string>();
  const passed = new Set([path]);
  const left = [path];
  for (let at = left.pop(); at !== undefined; at = left.pop()) {
    for (const p of targets(at, "supersedes")) {
      if (passed.has(p)) continue;
      passed.add(p);
      if (amended.has(p)) continue;
      if (judge(lc, p, "supersede-target").verdict !== "refused") old.add(p);
      else if (lc.facts.get(p)?.revoked) left.push(p);
    }
  }
  const sets = [
    ...[...old].sort().map((p) => `supersedes=${pathTo(p)}`),
    ...amends.map((p) => `amends=${pathTo(p)}`),
  ];
  const type = String(bundle.concepts.get(path)?.frontmatter.type);
  const decided = type === "Decision" || type === "Approval";
  const root = `--by <you> --bundle ${word(bundle.root)}`;
  const commands = [
    [
      `adaptrace new <path> --type ${word(type)} --title <title>`,
      ...sets.map((s) => `--set ${word(s)}`),
      `--body-file <file> ${root}`,
    ].join(" "),
    `adaptrace finalize <path> ${decided ? "--decision-state <state> " : ""}${root}`,
  ];
  return {
    ...none,
    commands: [...none.commands, ...commands],
    // One that replaces what each of them leads to settles it. In a ring made
    // by hand they lead to nothing.
    reopens: none.reopens.filter(
      (c) =>
        !c.candidates.every((p) => {
          const ends = [...replacementsOf(lc, [p]).ends];
          return ends.length > 0 && ends.every((end) => old.has(end));
        }),
    ),
  };
}
