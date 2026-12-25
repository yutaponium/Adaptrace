// decide (ADR-136): records what was decided about a change request, which
// stays edited after its approval and so is never finalized. Each decision is
// added to decisions, with the content it was made on, and the ones before it
// stay; decision_state is what the last one says.
import { entryCheck } from "../checks/conformance";
import { hashDrift } from "../checks/drift";
import { changedSinceApproval } from "../checks/lifecycle-check";
import { stampCommand } from "../checks/next-command";
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { readDecisionStates } from "../core/config";
import {
  addDecision,
  editFrontmatter,
  parseDocument,
} from "../core/frontmatter";
import { fileSha256, localResources, resourceRecord } from "../core/resource";
import { isNullText } from "../core/schema";
import { type Stamp, withModified } from "../core/stamps";
import {
  type Decided,
  decisionsOf,
  lastDecided,
  outcomeOf,
} from "../core/state";
import { ownOf } from "../core/version";
import {
  type AgreementOptions,
  agreementOf,
  wrongAgreement,
} from "./agreement";
import { copied, permitted, toldOf } from "./permit";
import { unsafeResult } from "./set";
import { recordStamp } from "./stamp";

export interface DecideOptions extends AgreementOptions {
  state: string;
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
  const wrong = wrongAgreement(
    bundle,
    options,
    options.given ? stamp.at : undefined,
  );
  if (wrong !== null) return wrong;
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
  const agreement = agreementOf(bundle, path, options, "change request");
  if ("error" in agreement) return agreement;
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
  // The file of resource is a part of what is decided on (ADR-150).
  const doc = { ...concept, frontmatter: fm };
  const resource = resourceRecord(bundle, doc);
  const hash = resource.file === null ? null : fileSha256(resource.file);
  if (hash !== null && hash !== resource.sha256) {
    return {
      ...why("unrecorded-change", path, null),
      error: `${path}: the file of its resource (${resource.raw}) ${
        resource.sha256 === null
          ? "has no recorded SHA-256"
          : "is not as it was recorded"
      }; record it first with adaptrace review --files, and --meaning-changed when its meaning changed${
        [fm.review_requested ?? []].flat().length > 0
          ? ", or else --keep-requests to leave its review requests"
          : ""
      }${
        localResources(bundle, doc).some((r) => r.key === "sources")
          ? " (the files of sources that can be read are recorded as reviewed too)"
          : ""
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
    ...agreement,
    by: timed.by,
    at: timed.at,
    content,
    ...(resource.raw === null ? {} : { resource: resource.raw }),
    ...(resource.sha256 === null ? {} : { resource_sha256: resource.sha256 }),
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
      // A decision is not written by hand: it would leave no entry.
      error: `${path}: ${(unsafe ?? "").replace("edit it by hand", "move the comment to a line of its own, or correct the frontmatter, then run decide again")}`,
    };
  }
  const confirm = toldOf([allowed]);
  if (resource.file !== null && hash === null) {
    confirm.push(
      `the file of its resource (${resource.raw}) cannot be read here, ${
        resource.sha256 === null
          ? "and has no recorded SHA-256, so the decision does not tell what it held: check that the right file was decided on"
          : "so it was not compared with resource_sha256: check that the decision is about that file as recorded"
      }`,
    );
  }
  const states = readDecisionStates(bundle.root);
  // The new entry ends the warning of validate (changed-after-approval), and
  // one between, such as deferred, hides it.
  if (states.ok && outcomeOf(state, states.value) === "approved") {
    const last = lastDecided(
      had.filter((d) => outcomeOf(d.state, states.value) === "approved"),
    );
    if (changedSinceApproval(bundle, doc, last, states.value)) {
      confirm.push(
        `the request is not what was approved before (${last.at}): check that this approval is of the request as it is now`,
      );
    }
  }
  if (states.ok && outcomeOf(state, states.value) === "undecided") {
    confirm.push(
      `'${state}' does not mean approved, rejected or deferred, so the request stays undecided; if it does mean one, list it in decision_states of adaptrace.yml`,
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
