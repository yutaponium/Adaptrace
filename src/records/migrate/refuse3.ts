// Why a bundle of format 2 is not migrated to format 3 yet (ADR-149): every
// reason in every document, each with the keys to look at and the ways to
// deal with it, so that a person can go through them at once.
import { judgeNow } from "../../checks/actions";
import {
  adviceOf,
  type FormIssue,
  formIssues,
  refusalOf,
  VALIDATE_ERRORS,
} from "../../checks/conformance";
import {
  finalizeCommand,
  migrateReviewedCommand,
  word,
} from "../../checks/next-command";
import { type RefusalCode, refusal } from "../../checks/refusal";
import type { Bundle, Concept } from "../../core/bundle";
import type { DecisionOutcome } from "../../core/config";
import { FINALIZED_KEY, finalizedOf } from "../../core/finalized";
import { BASELINE_KEY, baselineHash, V2 } from "../../core/hash";
import { lifecycle, targetsOf } from "../../core/lifecycle";
import { outcomeOf } from "../../core/state";
import { SEEN_KEY } from "../../core/version";
import { asRecorded, V1 } from "./format2/hash";
import { isRetired, namedBy, retiredBefore } from "./format2/standing";
import type { Choice, KeyNow, MigrateRefusal } from "./plan";

export interface Settings {
  recordTypes: ReadonlySet<string>;
  decisionStates: ReadonlyMap<string, DecisionOutcome>;
}

// What the migration makes of a document (ADR-135): one kept up to date, or
// one that is finalized, or not yet, and why not.
export type Fate =
  | "living"
  | "approved"
  | "rejected"
  // A decision whose state is neither approved nor rejected.
  | "undecided"
  // Another one with status: draft.
  | "draft"
  // Its generated does not tell by whom and when.
  | "unrecorded";

// The key that keeps a document from being finalized.
const CAUSE: Record<Fate, string> = {
  living: "type",
  approved: "state",
  rejected: "state",
  undecided: "state",
  draft: "status",
  unrecorded: "generated",
};

export const isDecision = (type: unknown) =>
  type === "Decision" || type === "Approval";

export function fateOf(concept: Concept, settings: Settings): Fate {
  const { frontmatter: fm, path } = concept;
  if (typeof fm.type !== "string" || !settings.recordTypes.has(fm.type)) {
    return "living";
  }
  const outcome = isDecision(fm.type)
    ? outcomeOf(fm.state ?? fm.decision_state, settings.decisionStates)
    : fm.status === "draft"
      ? "draft"
      : "approved";
  if (outcome === "draft") return outcome;
  if (outcome !== "approved" && outcome !== "rejected") return "undecided";
  const rejected = outcome === "rejected";
  return finalizedOf(fm, path, { rejected, migrated: true }) === null
    ? "unrecorded"
    : outcome;
}

// Written by format 3 alone. In a bundle of format 2 they mean nothing, and
// would start to.
const NEW_KEYS = [
  FINALIZED_KEY,
  "amends",
  "superseded_by",
  "amended_by",
  "decisions",
  "snapshot",
  "work_state",
  "decision_state",
];

// No command stands by itself: each follows what a person does by hand, or is
// one of several, so they are told in choices.
export function refuse(
  code: RefusalCode,
  path: string | null,
  message: string,
  keys: KeyNow[] = [],
  choices: Choice[] = [],
): MigrateRefusal {
  return {
    ...refusal(
      code,
      path,
      path === null ? message : `${path}: ${message}`,
      null,
    ),
    keys,
    choices,
  };
}

const keyNow = (concept: Concept | undefined, key: string): KeyNow => ({
  path: concept?.path ?? "",
  key,
  value: concept?.frontmatter[key] ?? null,
});

const stampOf = (root: string, path: string) =>
  `adaptrace migrate ${word(path)} --stamp --by <you> --bundle ${word(root)}`;

const reviewIt = (root: string, path: string): Choice => ({
  fix: `review ${path} (--meaning-changed when its meaning changed; or else --keep-requests to leave its review requests)`,
  command: migrateReviewedCommand(root, path),
});

function ofIssue(root: string, issue: FormIssue): MigrateRefusal {
  const { path, remedy } = issue;
  const choices: Choice[] =
    remedy.kind === "migrate"
      ? [
          {
            fix: `check that the content of ${path} is as its record records`,
            command: `adaptrace migrate ${word(path)} --by <you> --bundle ${word(root)}`,
          },
          reviewIt(root, path),
        ]
      : remedy.kind === "reviewed"
        ? [reviewIt(root, path)]
        : [
            {
              fix:
                issue.reason === VALIDATE_ERRORS
                  ? `fix by hand the errors validate reports in ${path}: ${adviceOf(issue)}`
                  : adviceOf(issue),
              command: null,
            },
          ];
  return { ...refusalOf(root, issue), keys: [], choices };
}

// The documents that cannot be migrated as they are, whatever they replace.
// In a bundle of format 3, those of `only` alone.
export function documentRefusals(
  bundle: Bundle,
  only: ReadonlySet<string>,
  from: 2 | 3,
): MigrateRefusal[] {
  const { root } = bundle;
  const out: MigrateRefusal[] = [];
  const later = new Set<string>();
  // There they mean what they say already.
  for (const concept of from === 3 ? [] : bundle.concepts.values()) {
    const { path, frontmatter: fm } = concept;
    const keys = NEW_KEYS.filter((k) => Object.hasOwn(fm, k));
    if (baselineHash(fm, V2).kind === "hash") keys.push(BASELINE_KEY);
    if (keys.length === 0) continue;
    later.add(path);
    out.push(
      refuse(
        "record-to-fix",
        path,
        `it has ${keys.join(", ")}, which only format 3 gives a meaning to`,
        [...(Object.hasOwn(fm, "state") ? ["state"] : []), ...keys].map((k) =>
          keyNow(concept, k),
        ),
        [
          {
            fix: "if a migration stopped part way, put the whole bundle back as it was before it (in git, with git restore on the bundle; outside git, from the copy you made)",
            command: null,
          },
          {
            fix: `if a person wrote it, remove it by hand, or give the key another name; what was decided, and how far the work is, go in state until the migration`,
            command: null,
          },
        ],
      ),
    );
  }
  // An error of validate comes in place of an issue of the records: both are
  // told.
  const all = [true, false].flatMap((errors) =>
    formIssues(bundle, from === 3 ? [...only] : undefined, {
      errors,
      migrated: true,
      method: V1,
    }),
  );
  const issues = [
    ...new Map(all.map((i) => [`${i.path}\n${i.reason}`, i])).values(),
  ];
  const wrong = new Set(issues.map((i) => i.path));
  for (const issue of issues) {
    if (!later.has(issue.path) || issue.remedy.kind !== "update") {
      out.push(ofIssue(root, issue));
    }
  }
  for (const concept of bundle.concepts.values()) {
    const { path, frontmatter: fm } = concept;
    if (!only.has(path)) continue;
    if (!wrong.has(path) && asRecorded(concept) === false) {
      out.push(
        refuse(
          "unrecorded-change",
          path,
          "its content changed after Adaptrace last wrote or recorded it; the migration would take that change as recorded",
          [],
          [
            {
              fix: `record the change of ${path} as it is, without a review`,
              command: stampOf(root, path),
            },
            reviewIt(root, path),
          ],
        ),
      );
    }
    const seen = fm[SEEN_KEY];
    if (
      seen !== undefined &&
      seen !== null &&
      (typeof seen !== "object" || Array.isArray(seen))
    ) {
      out.push(
        refuse(
          "record-to-fix",
          path,
          `its ${SEEN_KEY} is not a mapping`,
          [keyNow(concept, SEEN_KEY)],
          [
            {
              fix: `remove ${SEEN_KEY} by hand: ${path} is then to be reviewed against each of its dependencies`,
              command: null,
            },
          ],
        ),
      );
    }
  }
  return out;
}

// The replacements that would not mean in format 3 what they mean now, by the
// table of ADR-149. One that has no effect before nor after is no reason: a
// document not decided, or rejected, that names one still in effect, or one of
// format 3, which says itself what it is.
export function replacementRefusals(
  bundle: Bundle,
  settings: Settings,
  only: ReadonlySet<string>,
): MigrateRefusal[] {
  const { root } = bundle;
  const out: MigrateRefusal[] = [];
  const fate = (path: string): Fate => {
    const concept = bundle.concepts.get(path);
    if (concept === undefined) return "living";
    const f = fateOf(concept, settings);
    if (only.has(path) || f === "living") return f;
    // One migrated before is finalized when it says so, whatever its state.
    return !Object.hasOwn(concept.frontmatter, FINALIZED_KEY)
      ? "draft"
      : f === "rejected"
        ? f
        : "approved";
  };
  const settled = (path: string) =>
    ["approved", "rejected"].includes(fate(path));
  const recorded = (path: string) =>
    Object.hasOwn(bundle.concepts.get(path)?.frontmatter ?? {}, BASELINE_KEY);
  const named = namedBy(bundle);
  const retired = retiredBefore(bundle, only);
  const { replacers } = lifecycle(bundle);

  // A document whose records do not follow the rules is refused for that, with
  // how to record it: --stamp does not take it, and no second way is told here.
  const wrong = new Set(
    formIssues(bundle, [...only], {
      errors: false,
      migrated: true,
      method: V1,
    }).map((i) => i.path),
  );
  const thenRecord = (path: string, fix: string): Choice =>
    wrong.has(path)
      ? {
          fix: `${fix}. Then record ${path} as the reason about its records tells`,
          command: null,
        }
      : { fix, command: stampOf(root, path) };

  // What a person does to a document that is not finalized, so that it is.
  const settle = (path: string): Choice => {
    if (!only.has(path)) {
      // One a person cancelled is a draft again first.
      const no = judgeNow(lifecycle(bundle), path, "finalize").refusal;
      return no === undefined
        ? {
            fix: `if ${path} is to be in effect, finalize it first`,
            command: finalizeCommand(bundle, path),
          }
        : {
            fix: `if ${path} is to be in effect, finalize it first: ${no.message}`,
            command: no.command,
          };
    }
    const f = fate(path);
    const generated = finalizedOf(
      bundle.concepts.get(path)?.frontmatter ?? {},
      path,
      {
        rejected: false,
        migrated: true,
      },
    );
    const fix =
      f === "undecided"
        ? `if ${path} was accepted, write that in its state by hand (accepted)`
        : f === "draft"
          ? `if ${path} is no draft any more, remove its status: draft by hand`
          : `${path} has no generated with by and at: record it`;
    return generated === null ? thenRecord(path, fix) : { fix, command: null };
  };

  for (const concept of bundle.concepts.values()) {
    const { path } = concept;
    if (!only.has(path)) continue;
    for (const old of targetsOf(bundle, concept, "supersedes")) {
      const target = bundle.concepts.get(old);
      const gone = retired(old);
      const without = `remove ${old} from supersedes of ${path} by hand, and leave in its body what it follows, by a link such as [${String(target?.frontmatter.title ?? old)}](/${old})${gone ? `; ${old} stays retired${isRetired(bundle, old) ? ", as one a person cancelled" : ""}` : ""}${recorded(path) ? `. Once that is recorded, the documents that depend on ${path} are to be reviewed` : ""}`;
      const remove: Choice = recorded(path)
        ? thenRecord(path, without)
        : { fix: without, command: null };
      const retire: Choice = {
        fix: `write status: deprecated in ${old} by hand, if it is no longer in effect`,
        command: null,
      };
      const tell = (message: string, keys: KeyNow[], choices: Choice[]) =>
        out.push(
          refuse(
            "replacement-to-fix",
            path,
            message,
            [keyNow(concept, "supersedes"), ...keys],
            choices,
          ),
        );
      const status = keyNow(target, "status");
      const mine = fate(path);
      const theirs = fate(old);
      const others = [
        ...new Set([
          ...(named.get(old) ?? []).filter((p) => fate(p) === "approved"),
          // One of format 3 replaces what it was finalized with.
          ...(only.has(old) ? [] : (replacers.get(old) ?? [])),
        ]),
      ].filter((p) => p !== path);
      const twice = () =>
        tell(
          `it names ${old} in supersedes, and so does ${others.join(", ")}: only one can be what replaced it`,
          others.map((p) => keyNow(bundle.concepts.get(p), "supersedes")),
          [
            {
              ...remove,
              fix: `keep the one that replaced it as it is, and in the others do this: ${remove.fix}`,
            },
          ],
        );
      if (target === undefined) {
        // One that cannot be read is refused for that. What it is, is not
        // known, so only what holds whatever it is, is told here.
        if (mine === "living") {
          tell(
            `it names ${old} in supersedes, but ${path} is of a type that is kept up to date, which replaces nothing`,
            [],
            [remove],
          );
        } else if (mine === "approved" && others.length > 0) {
          twice();
        }
      } else if (mine === "living" || theirs === "living") {
        const which = mine === "living" ? path : old;
        tell(
          `it names ${old} in supersedes, but ${which} is of a type that is kept up to date, which nothing replaces`,
          [status],
          [
            gone
              ? remove
              : {
                  ...remove,
                  fix: `${remove.fix}. ${old} is in effect: write status: deprecated in it too, if it is not to be`,
                },
          ],
        );
      } else if (mine === "rejected") {
        if (!gone || !only.has(old)) continue;
        tell(
          `it was rejected, so it replaces nothing, but ${old}, which it names in supersedes, is retired`,
          [status],
          [
            remove,
            {
              fix: `remove status: deprecated from ${old} by hand, if it is still in effect`,
              command: null,
            },
          ],
        );
      } else if (mine !== "approved") {
        if (!gone || !only.has(old)) continue;
        tell(
          `it is not finalized (${mine}), so it replaces nothing yet, but ${old}, which it names in supersedes, is retired`,
          [keyNow(concept, CAUSE[mine]), status],
          [settle(path), remove],
        );
      } else if (!settled(old)) {
        tell(
          `it names ${old} in supersedes, which is not finalized (${theirs}), so that nothing can replace it`,
          [keyNow(target, CAUSE[theirs]), status],
          [settle(old), remove],
        );
      } else if (!gone) {
        tell(
          `it names ${old} in supersedes, which is still in effect and would be retired`,
          [status],
          isRetired(bundle, old) ? [remove] : [retire, remove],
        );
      } else if (others.length > 0) {
        twice();
      } else if (!isRetired(bundle, old)) {
        // One of format 3, retired by what it says itself.
        tell(
          `it names ${old} in supersedes, which was revoked, or ended with what it amended, so that nothing can replace it`,
          [keyNow(target, FINALIZED_KEY)],
          [remove],
        );
      }
    }
  }
  return out;
}
