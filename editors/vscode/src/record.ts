// The record Quick Fix (ADR-130): what the person chooses, as the review
// or stamp command to run, and what the CLI prints of it. No vscode import
// here, so that bun test runs it (ADR-125). Whether a document can be
// recorded, and the record itself, are the CLI's (ADR-026).
import {
  bundleRelative,
  type MarkKind,
  type RecordCommand,
  refusedMessages,
} from "./report";

// What info must tell for the Quick Fix: the commands that record an
// issue's document (records), and a write that refuses a file changed
// since its preview (--expect-sha256).
export const REQUIRED_FEATURES = ["issue-records", "expect-sha256"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Whether the CLI, by `adaptrace info --format json`, has what the Quick
// Fix needs (research R3): without it, the Quick Fix is not offered.
export function quickFixSupport(
  stdout: string,
): { ok: true } | { ok: false; reason: string } {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    return {
      ok: false,
      reason:
        "adaptrace info --format json did not print JSON: update Adaptrace to record from the Quick Fix",
    };
  }
  const features =
    isRecord(data) && Array.isArray(data.features) ? data.features : [];
  const lacking = REQUIRED_FEATURES.filter((f) => !features.includes(f));
  if (lacking.length === 0) return { ok: true };
  const version =
    isRecord(data) && typeof data.version === "string"
      ? ` ${data.version}`
      : "";
  return {
    ok: false,
    reason: `the adaptrace command${version} lacks ${lacking.join(", ")}: update Adaptrace to record from the Quick Fix`,
  };
}

// A review request on the document, as stale tells it.
export interface ReviewRequest {
  by: string;
  at: string;
  // The document the request is because of: none for a request written
  // without it, which --because cannot name.
  because: string | null;
}

// The review requests of the document at `path` (relative to the bundle),
// from `adaptrace stale --format json`.
export function requestsOf(stdout: string, path: string): ReviewRequest[] {
  const data: unknown = JSON.parse(stdout);
  if (!isRecord(data) || !Array.isArray(data.stale)) {
    throw new Error("stale --format json did not print { stale: [...] }");
  }
  const doc = data.stale.find(
    (d) =>
      isRecord(d) &&
      typeof d.path === "string" &&
      bundleRelative(d.path) === bundleRelative(path),
  );
  if (!isRecord(doc) || !Array.isArray(doc.reasons)) return [];
  return doc.reasons.filter(isRecord).flatMap((r) =>
    r.kind === "review-requested"
      ? [
          {
            by: typeof r.by === "string" ? r.by : "?",
            at: typeof r.at === "string" ? r.at : "?",
            because: typeof r.because === "string" ? r.because : null,
          },
        ]
      : [],
  );
}

// The dependencies that changed since its last review (older-than-dependency
// in stale --format json), by the path stale gives.
export function changedDependenciesOf(stdout: string, path: string): string[] {
  const data: unknown = JSON.parse(stdout);
  if (!isRecord(data) || !Array.isArray(data.stale)) {
    throw new Error("stale --format json did not print { stale: [...] }");
  }
  const doc = data.stale.find(
    (d) =>
      isRecord(d) &&
      typeof d.path === "string" &&
      bundleRelative(d.path) === bundleRelative(path),
  );
  if (!isRecord(doc) || !Array.isArray(doc.reasons)) return [];
  const found = doc.reasons.flatMap((r) =>
    isRecord(r) &&
    r.kind === "older-than-dependency" &&
    typeof r.dependency === "string"
      ? [r.dependency]
      : [],
  );
  return [...new Set(found)];
}

// The changed dependencies a review would count as reviewed too, which
// review takes only with --ack each (ADR-072): as the CLI's check takes
// them, those no review request of the document is because of, settled
// or kept (a request keeps the document listed). None when the record
// planned is no review (stamp, as recordArgs may fall back to).
export function acksOf(
  planned: PlannedRecord,
  requests: readonly ReviewRequest[],
  changed: readonly string[],
): string[] {
  if (planned.command === "stamp") return [];
  const requested = new Set(
    requests.flatMap((r) =>
      r.because === null ? [] : [bundleRelative(r.because)],
    ),
  );
  return changed.filter((d) => !requested.has(bundleRelative(d)));
}

// What the person chose (research R4, R5).
export interface RecordChoice {
  // stamp: not a review. review: a review, the meaning the same.
  // review-meaning-changed: a review that changed the meaning.
  mode: "stamp" | "review" | "review-meaning-changed";
  // The requests to settle: all, those because of these documents, or
  // none. A request with no because is settled with all of them only.
  settle: "all" | "none" | string[];
}

export interface PlannedRecord {
  command: RecordCommand;
  // Without --write: the preview.
  args: string[];
}

// The command that records the choice, run on the bundle at `bundleDir`
// by `actor` (research R4, R5): as the skill adaptrace-review decides it.
export function recordArgs(
  path: string,
  bundleDir: string,
  actor: string,
  choice: RecordChoice,
  requests: readonly ReviewRequest[],
  // The changed dependencies the person reviewed against (acksOf).
  acks: readonly string[] = [],
): PlannedRecord {
  const run = (command: RecordCommand, more: string[] = []) => ({
    command,
    args: [
      command,
      path,
      "--bundle",
      bundleDir,
      "--by",
      actor,
      "--format",
      "json",
      ...more,
    ],
  });
  if (choice.mode === "stamp") return run("stamp");
  const settle = settleArgs(choice.settle, requests);
  const ack = acks.flatMap((d) => ["--ack", d]);
  if (choice.mode === "review")
    return run("review", [...(settle ?? []), ...ack]);
  // review takes no --keep-requests with --meaning-changed: a change of
  // the meaning that settles no request is a change of the content.
  if (settle === null || settle.includes("--keep-requests")) {
    return run("stamp");
  }
  return run("review", ["--meaning-changed", ...settle, ...ack]);
}

// The options that settle the requests chosen: none for all of them,
// --because for some, --keep-requests for none. Null when the document
// has no request.
function settleArgs(
  settle: RecordChoice["settle"],
  requests: readonly ReviewRequest[],
): string[] | null {
  if (requests.length === 0) return null;
  if (settle === "all") return [];
  const chosen = settle === "none" ? [] : [...new Set(settle)];
  if (chosen.length === 0) return ["--keep-requests"];
  // Every request chosen, by its because: all of them.
  if (requests.every((r) => r.because !== null && chosen.includes(r.because))) {
    return [];
  }
  return chosen.flatMap((b) => ["--because", b]);
}

// The record a preview shows (contracts/cli.md).
export interface RecordPreview {
  command: RecordCommand;
  // Without --write.
  args: string[];
  diff: string;
  // generated or verified.
  record: string;
  // The requests settled, by their because (null: one with no because).
  settled: (string | null)[];
  // The other documents it writes: a first record (stamp) gives the
  // dependents a first version of it (ADR-103). Their diffs are in diff.
  others: string[];
  // What the record was planned from, as the preview read it: the write
  // gives it back (--expect-sha256), and is refused if any of it changed
  // since, a dependency recorded anew included.
  readSha256: string;
}

// Reads the preview of review or stamp --format json.
export function parsePreview(
  planned: PlannedRecord,
  stdout: string,
): RecordPreview {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error(`${planned.command} --format json did not print JSON`);
  }
  const refused = refusedMessages(data);
  if (refused.length > 0) {
    throw new Error(`${planned.command} refused: ${refused.join("; ")}`);
  }
  // stamp tells each document it changes: the one the Quick Fix names
  // first, then the dependents its first record gives a version.
  const changes =
    planned.command === "stamp" && isRecord(data) && Array.isArray(data.changes)
      ? data.changes.filter(isRecord)
      : isRecord(data)
        ? [data]
        : [];
  const [one, ...rest] = changes;
  if (
    !isRecord(data) ||
    !isRecord(one) ||
    typeof one.diff !== "string" ||
    typeof one.record !== "string" ||
    typeof data.readSha256 !== "string" ||
    rest.some((c) => typeof c.diff !== "string" || typeof c.path !== "string")
  ) {
    throw new Error(
      `${planned.command} --format json did not print a record to preview`,
    );
  }
  const settled =
    isRecord(data) && Array.isArray(data.settled)
      ? data.settled.filter(
          (s): s is string | null => typeof s === "string" || s === null,
        )
      : [];
  return {
    command: planned.command,
    args: planned.args,
    diff: [one.diff, ...rest.map((c) => String(c.diff))]
      .filter((d) => d !== "")
      .join("\n"),
    record: one.record,
    settled,
    others: rest.map((c) => String(c.path)),
    readSha256: data.readSha256,
  };
}

// The write of a preview the person approved: refused if what it was
// planned from changed since the preview read it.
export function writeArgs(
  args: readonly string[],
  readSha256: string,
): string[] {
  return [...args, "--write", "--expect-sha256", readSha256];
}

// Reads the write of review or stamp --format json: throws with what the
// CLI refused, or when it wrote nothing.
export function parseWritten(planned: PlannedRecord, stdout: string): void {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error(`${planned.command} --format json did not print JSON`);
  }
  const refused = refusedMessages(data);
  if (refused.length > 0) {
    throw new Error(`${planned.command} refused: ${refused.join("; ")}`);
  }
  // Every document it changes, the dependents a first record writes too.
  const changes: unknown[] =
    planned.command === "stamp" && isRecord(data) && Array.isArray(data.changes)
      ? data.changes
      : [data];
  if (
    changes.length > 0 &&
    changes.every((c) => isRecord(c) && c.written === true)
  ) {
    return;
  }
  const why =
    isRecord(data) && typeof data.writeError === "string"
      ? `: ${data.writeError}`
      : "";
  throw new Error(`${planned.command} wrote nothing${why}`);
}

// A document the record Quick Fix may record (ADR-130): validate told the
// commands that record it as it is.
export interface Recordable {
  // Relative to the bundle, as the CLI takes it.
  relative: string;
  kind: MarkKind;
  records: RecordCommand[];
}

// Two issues of one document, such as missing-generated and
// stale-generated: what both commands record, and the mark shown first.
// No command left (records empty) stays so, whatever issue comes next:
// recordablesOf leaves such a document out at the end.
export function mergeRecordable(
  before: Recordable | undefined,
  next: Recordable,
): Recordable {
  if (before === undefined) return next;
  const records = before.records.filter((r) => next.records.includes(r));
  return {
    relative: next.relative,
    kind:
      before.kind === "added" || next.kind === "added" ? "added" : next.kind,
    records,
  };
}

// The choice made for the person, when there is none to make: a document
// added by hand has no record for a review to settle on, so it is
// recorded as a change that is no review (FR-003). Undefined when the
// person chooses.
export function choiceFor(target: Recordable): RecordChoice | undefined {
  return target.kind === "added" ? { mode: "stamp", settle: "all" } : undefined;
}
