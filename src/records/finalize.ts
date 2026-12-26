// finalize (ADR-138): makes a draft of a kind that is finalized fixed. What it
// supersedes and amends takes effect with this one write (ADR-134); the copies
// in the old documents follow, and decide nothing.
import { refusedTargets } from "../checks/actions";
import { entryCheck, fixErrors, recordsCheck } from "../checks/conformance";
import { hashDrift } from "../checks/drift";
import { agreementLeftOut } from "../checks/lifecycle-check";
import { stampCommand, word } from "../checks/next-command";
import {
  type Failure,
  type Refusal,
  refusal,
  usageError,
  why,
} from "../checks/refusal";
import { validate } from "../checks/validate";
import { type Bundle, type Concept, withFiles } from "../core/bundle";
import { type DecisionOutcome, readDecisionStates } from "../core/config";
import { type Finalized, supersedesOf, withFinalized } from "../core/finalized";
import { editFrontmatter, parseDocument } from "../core/frontmatter";
import { hasContentDate } from "../core/history";
import { reviewReasonsOf, type StaleReason } from "../core/impact";
import {
  destinationOf,
  lifecycle,
  phaseOf,
  targetsOf,
} from "../core/lifecycle";
import { pathTo } from "../core/links";
import { competingOf, viewedAll } from "../core/look";
import {
  fileSha256,
  localResources,
  resourceDocument,
  resourceRecord,
  resourceStatesOf,
} from "../core/resource";
import { DEPENDENCY_KEYS, isNullText } from "../core/schema";
import { type Stamp, withModified } from "../core/stamps";
import { outcomeOf } from "../core/state";
import {
  type AgreementOptions,
  agreementOf,
  wrongAgreement,
} from "./agreement";
import { type Effects, effectsOf } from "./effects";
import { copied, copiesIn, permitted, type Written } from "./permit";
import {
  type NewDocument,
  type NewDocumentInput,
  newDocument,
  proposal,
} from "./propose";
import { unsafeResult } from "./set";
import { hiddenDependencies, recordStamp } from "./stamp";

export interface FinalizeOptions extends AgreementOptions {
  // What was decided: of a Decision and an Approval, and needed there.
  state?: string;
  // Whether the time of the record was given.
  given: boolean;
  // Made in the same write (new --finalize): validate's errors are told with
  // the document, and its record may be of the same time.
  created?: boolean;
}

export interface FinalizeChange extends Written {
  finalized: Finalized;
  // Null of a kind that has none.
  decisionState: string | null;
  // The old documents, each with its copies put right.
  copies: Written[];
  effects: Effects;
  // The dependencies of what it replaces that it has not.
  leftOut: { path: string; key: string; dependency: string }[];
  // Other drafts that are to replace or amend the same documents.
  proposals: { path: string; key: "supersedes" | "amends"; target: string }[];
  confirm: string[];
}

const DECIDED_TYPES: readonly unknown[] = ["Decision", "Approval"];

export function planFinalize(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: FinalizeOptions,
): FinalizeChange | Failure {
  // What the command line alone tells comes first (ADR-095).
  const type = bundle.concepts.get(path)?.frontmatter.type;
  const typed = typeof type === "string";
  const state = options.state?.trim();
  if (state !== undefined && (state === "" || isNullText(state))) {
    return usageError("--decision-state must not be empty");
  }
  if (typed && DECIDED_TYPES.includes(type) !== (state !== undefined)) {
    return usageError(
      state === undefined
        ? `to finalize a ${type}, give --decision-state: what was decided, such as accepted or rejected`
        : `--decision-state is for a Decision or an Approval, and ${path} is a ${type}: leave it out`,
    );
  }
  const wrong = wrongAgreement(
    bundle,
    options,
    options.given ? stamp.at : undefined,
  );
  if (wrong !== null) return wrong;
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
  // Its conditions are what is checked below.
  const allowed = permitted(bundle, path, "finalize", undefined);
  if ("error" in allowed) return allowed;
  const before = read(path);
  const start = copied(bundle, path, before);
  if (typeof start !== "string") return start;
  const parsed = parseDocument(start);
  const concept = bundle.concepts.get(path);
  if (!parsed.ok || parsed.frontmatter === null || concept === undefined) {
    return {
      ...why("unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  const fm = parsed.frontmatter;
  const outcome = state === undefined ? "approved" : outcomeIn(bundle, state);
  if (state !== undefined && outcome !== "approved" && outcome !== "rejected") {
    return notFinal(bundle, path, state, outcome, options.created === true);
  }
  const rejected = outcome === "rejected";
  const agreement = agreementOf(bundle, path, options, "document");
  if ("error" in agreement) return agreement;
  const lc = lifecycle(bundle);
  const targets = refusedTargets(lc, path, { rejected });
  const missing = targets.filter((r) => r.code === "not-in-bundle");
  if (missing.length > 0) return together(missing);
  const no =
    (options.created ? null : withErrors(bundle, path, targets.length > 0)) ??
    unrecorded(bundle, concept) ??
    unreadFile(bundle, concept, options.created === true) ??
    notReviewed(bundle, concept);
  if (no !== null) return no;
  if (targets.length > 0) return together(targets);
  const named = (key: "supersedes" | "amends") =>
    rejected ? [] : targetsOf(bundle, concept, key);
  const supersedes = named("supersedes");
  const [amends] = named("amends");
  const old = [...new Set([...supersedes, ...named("amends")])].sort();
  // The copies are written there too (ADR-082).
  const unread = recordsCheck(bundle, old);
  if (unread !== null) return unread;

  const timed = recordStamp(
    path,
    fm,
    stamp,
    options.given || options.created === true,
  );
  if ("error" in timed) return timed;
  const finalized: Finalized = {
    ...agreement,
    ...supersedesOf(supersedes.map(pathTo)),
    ...(amends === undefined ? {} : { amends: pathTo(amends) }),
    by: timed.by,
    at: timed.at,
  };
  const file = resourceRecord(bundle, concept);
  const hash =
    file.file !== null && file.sha256 === null ? fileSha256(file.file) : null;
  // One left as a draft would pass for one in other tools (ADR-008).
  const unset = fm.status === "draft" ? ["status"] : [];
  // What says so already is left as written.
  const set = {
    ...(state === undefined || fm.decision_state === state
      ? {}
      : { decision_state: state }),
    ...(hash === null ? {} : { resource_sha256: hash }),
  };
  const above = "modified" in fm ? "modified" : "generated";
  const edited = editFrontmatter(start, set, unset, undefined, above);
  const settled = withFinalized(edited, finalized);
  const text = settled === null ? null : withModified(settled, timed);
  const unsafe =
    text === null
      ? "finalized cannot be written safely"
      : unsafeResult(before, text, { ...set, finalized }, unset, false);
  if (text === null || unsafe !== null) {
    return {
      ...why("unsafe-edit", path, null),
      // Not written by hand: finalize is what checks it.
      error: `${path}: ${(unsafe ?? "").replace("; edit it by hand", "")}; move a comment to a line of its own, or write the keys plainly, then run finalize again`,
    };
  }
  const main = { path, before, text };
  const after = withFiles(bundle, [main]);
  const next = lifecycle(after);
  const is = phaseOf(next, path);
  if (!is.ok || is.phase !== "fixed") {
    return {
      ...why("phase-ask-person", path, null),
      error: `${path}: would be retired as soon as it is finalized, as what it supersedes is what it amends, or what that amends in turn; take one of them out with adaptrace link --remove, by whether it replaces the whole or changes a part`,
    };
  }
  const lacks = agreementLeftOut(type, finalized);
  const confirm =
    lacks.length === 0
      ? []
      : [
          `finalized will have no ${lacks.join(", ")}, and none can be added after; ask for what is not known, do not guess, and give it with ${lacks.map((k) => `--${k.replace("_", "-")}`).join(", ")}`,
        ];
  const inOld = copiesIn(
    next,
    old,
    read,
    "What this document does to it is in effect all the same",
  );
  return {
    ...main,
    finalized,
    decisionState: state ?? null,
    copies: inOld.copies,
    effects: effectsOf(bundle, after, path),
    leftOut: leftOutOf(after, concept, supersedes),
    proposals: proposalsFor(bundle, path, old),
    confirm: [...confirm, ...inOld.confirm],
  };
}

export interface NewFinalized extends NewDocument {
  finalized: Finalized;
  confirm: string[];
}

// new --finalize: a document made and finalized in one write, as new and then
// finalize leave it. One that replaces or amends another is made as a draft,
// so that what it does is shown first (ADR-138).
export function newFinalized(
  bundle: Bundle,
  input: NewDocumentInput,
  options: Omit<FinalizeOptions, "created">,
): NewFinalized | (Failure & { exists?: boolean }) {
  const given = input.frontmatter ?? {};
  const names = ["supersedes", "amends"].filter((k) => Object.hasOwn(given, k));
  if (names.length > 0) {
    return usageError(
      `new --finalize does not take ${names.join(" and ")}: what that does to the other document is to be looked at first; leave out --finalize, then finalize the draft with adaptrace finalize`,
    );
  }
  if (Object.hasOwn(given, "decision_state")) {
    return usageError(
      "with --finalize, give decision_state with --decision-state, not with --set",
    );
  }
  if (Object.hasOwn(given, "status") && given.status !== "draft") {
    return usageError(
      "new --finalize does not take status: finalize is what makes the document fixed",
    );
  }
  const drafted = newDocument(bundle, { ...input, files: "any" });
  if ("error" in drafted) return drafted;
  const { path, content } = drafted.proposal;
  const made = withFiles(bundle, [{ path, text: content }]);
  const is = phaseOf(lifecycle(made), path);
  if (is.ok && is.class !== "record") {
    return usageError(
      `--finalize is for a kind that is finalized, and a ${input.type.trim()} is kept up to date: leave out --finalize`,
    );
  }
  const change = planFinalize(
    made,
    path,
    () => content,
    { by: input.by, at: input.at },
    { ...options, created: true },
  );
  if ("error" in change) return change;
  const parsed = parseDocument(change.text);
  return {
    proposal: proposal(bundle, path, "", change.text),
    frontmatter: (parsed.ok ? parsed.frontmatter : null) ?? drafted.frontmatter,
    // decision_state is given with the finalize.
    missingRecommended: drafted.missingRecommended.filter(
      (i) =>
        change.decisionState === null || !i.message.includes("decision_state"),
    ),
    finalized: change.finalized,
    confirm: change.confirm,
  };
}

function outcomeIn(
  bundle: Bundle,
  state: string,
): DecisionOutcome | "undecided" {
  const states = readDecisionStates(bundle.root);
  // Settings that do not read are refused before, as no phase is told.
  return states.ok ? outcomeOf(state, states.value) : "undecided";
}

function notFinal(
  bundle: Bundle,
  path: string,
  state: string,
  outcome: string,
  created: boolean,
): Failure {
  const deferred = outcome === "deferred";
  if (created) {
    // There is no document yet for a command to change.
    const draft = `to make it as a draft, leave out --finalize and give --set ${word(`decision_state=${state}`)}`;
    return {
      ...why("decision-not-final", path, null),
      error: deferred
        ? `${path}: '${state}' means that it is not decided yet; ${draft}`
        : `${path}: '${state}' does not mean approved or rejected; give a value that does, or list this one in decision_states of adaptrace.yml if it means one; ${draft}`,
    };
  }
  const command = `adaptrace set ${word(path)} --set ${word(`decision_state=${state}`)} --by <you> --bundle ${word(bundle.root)}`;
  return {
    ...why("decision-not-final", path, deferred ? command : null),
    error: deferred
      ? `${path}: '${state}' means that it is not decided yet, so it stays a draft; write the value alone with adaptrace set`
      : `${path}: '${state}' does not mean approved or rejected, so it stays a draft; give a value that does, or list this one in decision_states of adaptrace.yml if it means one. To write the value alone: ${command}`,
  };
}

const together = (refusals: Refusal[]): Failure => ({
  error: refusals.map((r) => r.message).join("; "),
  refusals,
});

// What is wrong with the documents it is to replace and amend is told below,
// for each of them (`targets`: there is such a thing).
function withErrors(
  bundle: Bundle,
  path: string,
  targets: boolean,
): Failure | null {
  const errors = validate(bundle).filter(
    (i) =>
      i.file === path &&
      i.severity === "error" &&
      !(targets && i.code === "invalid-replacement"),
  );
  return errors.length === 0
    ? null
    : {
        ...why("validate-errors", path, null),
        error: `${path}: validate reports errors in it; ${fixErrors(errors.map((i) => i.message))}`,
      };
}

// What is finalized is the content as it was recorded.
function unrecorded(bundle: Bundle, concept: Concept): Failure | null {
  const { path } = concept;
  const drift = hashDrift(concept);
  // An edit nobody recorded is told first: stamp would hide it.
  if (drift !== null && drift.length > 0) {
    return {
      ...why("unrecorded-change", path, null),
      error: `${path}: its ${drift.join(" and ")} changed after Adaptrace last wrote or recorded it, without a record; ${
        // review takes no change of the frontmatter, and writes no date.
        drift.includes("frontmatter") || !hasContentDate(concept)
          ? "undo that change, or record it with adaptrace stamp"
          : "record that first with adaptrace review or adaptrace stamp"
      }, then finalize it`,
    };
  }
  // Without a date, stamp is what writes one, and only while it is a draft.
  return drift === null || !hasContentDate(concept)
    ? {
        ...why("no-content-record", path, stampCommand(bundle.root, path)),
        error: `${path} has no record of its content (generated, content_sha256); record it with adaptrace stamp, then finalize it`,
      }
    : null;
}

// The file of resource is a part of what is finalized, so it is always
// compared (ADR-151): one without a hash gets one with the finalize.
function unreadFile(
  bundle: Bundle,
  concept: Concept,
  created: boolean,
): Failure | null {
  const { path } = concept;
  const { raw, file } = resourceRecord(bundle, concept);
  const document = resourceDocument(bundle, concept);
  if (document !== null) {
    const unset = `adaptrace set ${word(path)} --unset resource --by <you> --bundle ${word(bundle.root)}`;
    return {
      // There is no document yet for a command to change.
      ...why("resource-in-bundle", path, created ? null : unset),
      error: `${path}: its resource (${raw}) names ${document} of the bundle, which Adaptrace writes records in, so it would not stay as it was finalized; resource names a file that is no document of the bundle: ${created ? "leave it out" : `take it out with ${unset}`}, and tell how the two are related with a dependency such as depends_on`,
    };
  }
  if (file === null) return null;
  // One that sources names too may have its hash there alone.
  const sha256 =
    localResources(bundle, concept).find((r) => r.file === file)?.recorded ??
    null;
  const now = fileSha256(file);
  if (now === null) {
    return {
      ...why("unreadable-file", path, null),
      error: `${path}: the file of its resource (${raw}) is not there or cannot be read, so what would be finalized cannot be checked; run finalize where the file is, or name the right file with ${created ? "" : "adaptrace set "}--set resource=<path>`,
    };
  }
  return sha256 === null || sha256 === now
    ? null
    : {
        ...why("unrecorded-change", path, null),
        error: `${path}: the file of its resource (${raw}) is not as it was recorded; review it and record that first with adaptrace review --files, and --meaning-changed when its meaning changed${
          localResources(bundle, concept).some((r) => r.key === "sources")
            ? " (the files of sources that can be read are recorded as reviewed too)"
            : ""
        }, then finalize it`,
      };
}

// Its content cannot change after, so what a review would change in it is
// settled first (ADR-151): what stale lists it for, but for the file above
// and the date it is to be looked at again.
function notReviewed(bundle: Bundle, concept: Concept): Failure | null {
  const { path } = concept;
  const lc = lifecycle(bundle);
  const untold = (viewedAll(lc).states.get(path) ?? []).flatMap((s) =>
    s.state === "unknown" ? [s] : [],
  );
  if (untold.length > 0) {
    return together(
      untold.map(({ target, problem }) =>
        refusal(
          problem.code,
          path,
          `${path}: whether it was reviewed against ${target} cannot be told: ${problem.message}`,
        ),
      ),
    );
  }
  const reasons = reviewReasonsOf(lc, concept, {
    resources: resourceStatesOf(bundle, concept).filter(
      (r) => r.key === "sources",
    ),
  }).filter((r) => r.kind !== "expired");
  if (reasons.length === 0) return null;
  // On the way to where a dependency leads: not always about itself.
  const competing = (r: StaleReason) => {
    const s = viewedAll(lc)
      .states.get(path)
      ?.find((x) => x.target === r.dependency);
    if (s === undefined || s.state === "unknown") return [];
    return competingOf(lc)
      .map((c) => c.of)
      .filter((of) => s.through.includes(of));
  };
  const files = reasons.some((r) => r.kind.startsWith("resource-"));
  const command = [
    `adaptrace review ${word(path)}`,
    ...hiddenDependencies(bundle, path).map((d) => `--ack ${word(`/${d}`)}`),
    ...(files ? ["--files"] : []),
    `--by <you> --bundle ${word(bundle.root)}`,
  ].join(" ");
  const lost = reasons.some((r) => r.kind === "resource-missing");
  return {
    ...why("not-reviewed", path, null),
    error: `${path}: is to be reviewed before it is finalized, as its content cannot change after: ${reasons.map((r) => reasonText(r, competing(r), bundle.root)).join(", ")}; ${
      lost
        ? "put the file that is missing back, or correct sources with adaptrace set, then "
        : ""
    }review it and record that with ${command} (and --meaning-changed when its meaning changed)`,
  };
}

function reasonText(
  r: StaleReason,
  competing: readonly string[],
  root: string,
): string {
  switch (r.kind) {
    case "older-than-dependency":
      if (competing.length > 0) {
        return `where ${r.dependency} leads is not settled, as decisions compete about ${competing.join(" and ")} (see ${competing.map((of) => `adaptrace show ${word(of)} --bundle ${word(root)}`).join(" and ")})`;
      }
      return r.to !== undefined && r.to !== r.dependency
        ? `${r.dependency} was replaced by ${r.to}`
        : `${r.dependency} changed after its last review`;
    case "review-requested":
      return `a review was requested${r.because ? ` because of ${r.because}` : ""}`;
    case "resource-missing":
      return `the file ${r.resource} of its sources cannot be read`;
    case "resource-unrecorded":
      return `the file ${r.resource} of its sources has no recorded SHA-256`;
    default:
      return `the file ${r.resource} of its sources changed`;
  }
}

// By where each dependency leads once this is finalized, under any key: what
// a person moved from one key to another is not left out.
function leftOutOf(
  after: Bundle,
  concept: Concept,
  supersedes: readonly string[],
): FinalizeChange["leftOut"] {
  const lc = lifecycle(after);
  const keys = Object.keys(DEPENDENCY_KEYS).filter(
    (k) => k !== "supersedes" && k !== "amends",
  );
  const { path } = concept;
  const leads = (t: string) => destinationOf(lc, t, path);
  const has = new Set(
    keys.flatMap((key) => targetsOf(after, concept, key).map(leads)),
  );
  return supersedes.flatMap((old) => {
    const from = after.concepts.get(old);
    if (from === undefined) return [];
    return keys.flatMap((key) =>
      targetsOf(after, from, key)
        .filter((t) => {
          const to = leads(t);
          // One on what is replaced with it is retired by it too.
          return to !== path && !supersedes.includes(to) && !has.has(to);
        })
        .map((dependency) => ({ path: old, key, dependency })),
    );
  });
}

function proposalsFor(
  bundle: Bundle,
  path: string,
  old: readonly string[],
): FinalizeChange["proposals"] {
  const lc = lifecycle(bundle);
  return [...bundle.concepts.values()]
    .filter((c) => {
      const is = phaseOf(lc, c.path);
      return c.path !== path && is.ok && is.phase === "draft";
    })
    .flatMap((c) =>
      (["supersedes", "amends"] as const).flatMap((key) =>
        targetsOf(bundle, c, key)
          .filter((target) => old.includes(target))
          .map((target) => ({ path: c.path, key, target })),
      ),
    )
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
