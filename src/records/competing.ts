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
import { type Competing, competingOf } from "../core/look";
import { type Effects, effectsOf } from "./effects";
import { planRevoke } from "./revoke";
import { planSet } from "./set";

export interface Settling {
  // To run in this order.
  commands: string[];
  kept: string[];
  revoked: string[];
  // Whether what is kept is in effect then: one that was cancelled, or that
  // another replaced since, is not. Null when none is kept, it is refused,
  // or it cannot be told.
  inEffect: boolean | null;
  // On the other documents, once the revokes are done. Null when one of them
  // is refused, with why in problem.
  effects: Effects | null;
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
  return competingOf(lifecycle(bundle))
    .filter((c) => c.of === path || c.candidates.includes(path))
    .map((c) => {
      const none = settling(bundle, c.candidates, []);
      const twice = c.kind === "replaced-twice";
      return {
        kind: c.kind,
        of: c.of,
        candidates: c.candidates.map((p) => ({
          ...told(bundle, p),
          toKeep: twice
            ? settling(
                bundle,
                c.candidates.filter((o) => o !== p),
                [p],
              )
            : // What was revoked stays so, and nothing can replace it: the
              // decision is made again, in place of what is in effect.
              {
                ...none,
                commands: [
                  ...none.commands,
                  ...again(bundle, c.of, p, none.revoked),
                ],
              },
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
  gone: readonly string[],
  keep: readonly string[],
): Settling {
  const lc = lifecycle(bundle);
  const revoked = revokeOrder(lc, gone);
  const steps = revokeSteps(lc, revoked);
  const { after, problem: refused } = revokedIn(bundle, steps);
  // By hand, one can replace what it competes with as well.
  const lost = keep.find((p) => revoked.includes(p));
  const problem =
    refused ??
    (lost === undefined
      ? null
      : `${lost} replaced or amended one of the others too, so it cannot be kept without them; make the decision again in a new document`);
  const effects = problem === null ? effectsOf(bundle, after, "") : null;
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
    kept: keep.filter((p) => !revoked.includes(p)),
    revoked,
    inEffect: problem !== null || kept === undefined ? null : inForce(kept),
    effects: effects && {
      ...effects,
      retired: effects.retired.filter((r) => !revoked.includes(r.path)),
    },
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

// The commands that make the decision `path` again, in place of what is in
// effect of what it and the one revoked before it had replaced, amending what
// it amended.
function again(
  bundle: Bundle,
  of: string,
  path: string,
  revoked: readonly string[],
): string[] {
  const steps = revokeSteps(lifecycle(bundle), revoked);
  const { after } = revokedIn(bundle, steps);
  const lc = lifecycle(after);
  const named = (paths: string[], key: "supersedes" | "amends") =>
    paths
      .flatMap((p) => {
        const concept = after.concepts.get(p);
        return concept === undefined ? [] : targetsOf(after, concept, key);
      })
      .filter((p) => {
        const as = key === "supersedes" ? "supersede-target" : "amend-target";
        return judge(lc, p, as).verdict !== "refused";
      })
      .map((p) => `${key}=${pathTo(p)}`);
  const sets = [...named([path, of], "supersedes"), ...named([path], "amends")];
  const type = String(bundle.concepts.get(path)?.frontmatter.type);
  const decided = type === "Decision" || type === "Approval";
  const root = `--by <you> --bundle ${word(bundle.root)}`;
  return [
    [
      `adaptrace new <path> --type ${word(type)} --title <title>`,
      ...[...new Set(sets)].map((s) => `--set ${word(s)}`),
      `--body-file <file> ${root}`,
    ].join(" "),
    `adaptrace finalize <path> ${decided ? "--decision-state <state> " : ""}${root}`,
  ];
}
