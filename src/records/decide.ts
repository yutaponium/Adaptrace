// decide (ADR-136): records what was decided about a change request, which
// stays edited after its approval and so is never finalized. Each decision is
// added to decisions, with the content it was made on, and the ones before it
// stay; decision_state is what the last one says.
import { entryCheck } from "../checks/conformance";
import { hashDrift } from "../checks/drift";
import { stampCommand } from "../checks/next-command";
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { bundleTimeZone, readDecisionStates } from "../core/config";
import {
  addDecision,
  editFrontmatter,
  parseDocument,
} from "../core/frontmatter";
import { findConcept } from "../core/impact";
import { pathTo } from "../core/links";
import { fileSha256, localResources } from "../core/resource";
import { isNullText } from "../core/schema";
import { type Stamp, withModified, wrongTime } from "../core/stamps";
import { type Decided, decisionsOf, outcomeOf } from "../core/state";
import { realDay, zonedDate } from "../core/time";
import { ownOf } from "../core/version";
import { copied, permitted, toldOf } from "./permit";
import { unsafeResult } from "./set";
import { recordStamp } from "./stamp";

export interface DecideOptions {
  state: string;
  agreedBy?: string;
  // A day, or a date and time with a UTC offset.
  agreedAt?: string;
  // A document of the bundle that shows the decision, such as the minutes.
  basis?: string;
  // Whether the time of the record was given.
  given: boolean;
}

export interface DecideChange {
  path: string;
  before: string;
  text: string;
  decision: Decided;
  confirm: string[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Why `at` is no time an agreement was made at, or null.
function wrongAgreedAt(at: string, timeZone: string | undefined) {
  if (!DAY.test(at)) {
    return (
      wrongTime(at, "--agreed-at")?.replace("must be", "must be a day, or") ??
      null
    );
  }
  if (!realDay(at)) return `--agreed-at ${at} is no day of the calendar`;
  return at > zonedDate(timeZone, new Date())
    ? `--agreed-at ${at} is in the future`
    : null;
}

export function planDecide(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: DecideOptions,
): DecideChange | Failure {
  // What the command line alone tells comes first (ADR-095).
  const state = options.state.trim();
  if (state === "" || isNullText(state)) {
    return usageError(
      "decide needs --decision-state: what was decided, such as approved, rejected or deferred",
    );
  }
  const agreedBy = options.agreedBy?.trim();
  if (agreedBy === "") return usageError("--agreed-by must not be empty");
  const agreedAt = options.agreedAt?.trim();
  if (agreedAt !== undefined) {
    const wrong = wrongAgreedAt(agreedAt, bundleTimeZone(bundle.root));
    if (wrong !== null) return usageError(wrong);
  }
  if (options.basis?.trim() === "") {
    return usageError("--basis must not be empty");
  }
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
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
  const allowed = permitted(bundle, path, "decide", undefined);
  if ("error" in allowed) return allowed;
  let basis: string | undefined;
  if (options.basis !== undefined) {
    const found = findConcept(bundle, options.basis.trim());
    if (found === null) {
      return {
        ...why("not-in-bundle", path, null),
        error: `${options.basis} (--basis) is not a document in the bundle; name the document that shows the decision`,
      };
    }
    basis = pathTo(found);
  }
  // What was decided on is told by the hash of the recorded content.
  const drift = hashDrift(concept);
  const content = ownOf(fm);
  if (drift === null || content === null) {
    return {
      ...why("no-content-record", path, stampCommand(bundle.root, path)),
      error: `${path} has no record of its content (generated, content_sha256); record it with adaptrace stamp, then run decide`,
    };
  }
  if (drift.length > 0) {
    return {
      ...why("unrecorded-change", path, null),
      error: `${path}: its ${drift.join(" and ")} changed after Adaptrace last wrote or recorded it, without a record; ${
        drift.includes("frontmatter")
          ? "undo that change, or record it with adaptrace stamp"
          : "record that first with adaptrace review or adaptrace stamp"
      }, then run decide`,
    };
  }
  const had = decisionsOf(fm);
  if (had === null) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: decisions is not a list of { state, by, at, content }; restore it from git, or fix it by hand first`,
    };
  }
  const timed = recordStamp(path, fm, stamp, options.given);
  if ("error" in timed) return timed;
  const decision: Decided = {
    state,
    ...(agreedBy === undefined ? {} : { agreed_by: agreedBy }),
    ...(agreedAt === undefined ? {} : { agreed_at: agreedAt }),
    ...(basis === undefined ? {} : { basis }),
    by: timed.by,
    at: timed.at,
    content,
  };
  const above = "modified" in fm ? "modified" : "generated";
  // Left as written when it says so already.
  const stated =
    fm.decision_state === state
      ? start
      : editFrontmatter(start, { decision_state: state }, [], undefined, above);
  const added = addDecision(stated, { ...decision }, above);
  const text = added === null ? null : withModified(added, timed);
  const unsafe =
    text === null
      ? "the decision cannot be added to decisions safely; edit it by hand"
      : unsafeResult(
          before,
          text,
          { decision_state: state, decisions: [...had, decision] },
          [],
          false,
        );
  if (text === null || unsafe !== null) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: ${unsafe}`,
    };
  }
  const confirm = toldOf([allowed]);
  const states = readDecisionStates(bundle.root);
  if (states.ok && outcomeOf(state, states.value) === "undecided") {
    confirm.push(
      `'${state}' does not mean approved, rejected or deferred, so the request stays undecided; if it does mean one, list it in decision_states of adaptrace.yml`,
    );
  }
  // The decision holds no hash of the file, which stale tells of (ADR-134).
  const file = localResources(bundle, concept).find(
    (r) => r.key === "resource" && r.recorded !== null,
  );
  if (file !== undefined && fileSha256(file.file) !== file.recorded) {
    confirm.push(
      `${file.raw} (resource) is not as it was last reviewed: check that the decision is about the file as it is now, and record the review with adaptrace review --files`,
    );
  }
  return {
    path,
    before,
    text,
    decision,
    confirm,
  };
}
