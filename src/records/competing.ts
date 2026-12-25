// What a person needs to settle decisions that compete (ADR-151): each of them
// with the same items, what to run for it to hold, and what that leaves. It is
// worked out by doing it to the bundle in memory, and none is recommended.
import { judge, laterThan } from "../checks/actions";
import { revokeCommand, word } from "../checks/next-command";
import { type Bundle, withFiles } from "../core/bundle";
import { lifecycle, targetsOf } from "../core/lifecycle";
import { pathTo } from "../core/links";
import { type Competing, competingOf } from "../core/look";
import { type Effects, effectsOf } from "./effects";
import { planRevoke } from "./revoke";

export interface Settling {
  // To run in this order.
  commands: string[];
  kept: string[];
  revoked: string[];
  // On the other documents, once the revokes are done. Null when one of them
  // is refused, with why in problem.
  effects: Effects | null;
  problem: string | null;
}
export interface Candidate {
  path: string;
  title: string | null;
  decision_state: string | null;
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
  return {
    path,
    title: textOf(fm?.title),
    decision_state: textOf(fm?.decision_state),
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
  const revoked = [...new Set(gone.flatMap((p) => [...laterThan(lc, p), p]))];
  const { after, problem: refused } = revokedIn(bundle, revoked);
  // By hand, one can replace what it competes with as well.
  const lost = keep.find((p) => revoked.includes(p));
  const problem =
    refused ??
    (lost === undefined
      ? null
      : `${lost} replaced or amended one of the others too, so it cannot be kept without them; make the decision again in a new document`);
  const effects = problem === null ? effectsOf(bundle, after, "") : null;
  return {
    commands: revoked.map((p) => revokeCommand(bundle.root, p)),
    kept: keep.filter((p) => !revoked.includes(p)),
    revoked,
    effects: effects && {
      ...effects,
      retired: effects.retired.filter((r) => !revoked.includes(r.path)),
    },
    problem,
  };
}

function revokedIn(
  bundle: Bundle,
  paths: readonly string[],
): { after: Bundle; problem: string | null } {
  let after = bundle;
  for (const path of paths) {
    const change = planRevoke(
      after,
      path,
      (p) => after.texts.get(p) ?? "",
      { by: "human:you", at: new Date().toISOString() },
      { reason: "settled", given: false },
    );
    if ("error" in change) return { after, problem: change.error };
    after = withFiles(after, [change, ...change.copies]);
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
  const { after } = revokedIn(bundle, revoked);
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
