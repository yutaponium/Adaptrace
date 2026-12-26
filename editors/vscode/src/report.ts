// Reading what the adaptrace CLI prints, and what the extension shows of
// it. No vscode import here, so that bun test runs it (ADR-125).

export type Severity = "error" | "warning";

// One issue of `adaptrace validate --format json`. file is relative to the
// bundle; line counts from 1.
export interface Issue {
  severity: Severity;
  code: string;
  file: string;
  line?: number;
  message: string;
  // A short line of what is wrong, and what to do, when validate gives the
  // message in those two parts. An older CLI gives neither.
  summary?: string;
  advice?: string;
  // The commands that record the document as it is (ADR-130): what the
  // Quick Fix offers. An older CLI does not give it.
  records?: RecordCommand[];
}

export type RecordCommand = "review" | "stamp";

// What the Problems panel shows of an issue: its short line when there is
// one, and the advice apart (adviceOf), on hover.
export function problemText(issue: Issue): string {
  return issue.summary ?? issue.message;
}

// The advice of an issue shown on hover: only when the Problems panel
// shows the short line, as the whole message has it otherwise.
export function adviceOf(issue: Issue): string | undefined {
  return issue.summary === undefined ? undefined : issue.advice;
}

// One document of `adaptrace stale --format json`.
export interface StaleDocument {
  path: string;
  done: boolean;
  // Why it is stale, one line each, as the text of stale says it.
  reasons: string[];
}

export interface Summary {
  // Added without a record (no generated): stamp or review is to be run.
  added: number;
  // Changed by hand after the last record: review or stamp is to be run.
  toRecord: number;
  // Older than what they depend on, or their files changed.
  stale: number;
  // Every other issue of validate.
  problems: number;
  errors: number;
}

// The code validate gives a document whose content changed after its
// record (content_sha256).
export const TO_RECORD = "stale-generated";

// The code validate gives a document with no date for its content, and
// the advice it ends with when stamp is what records it: a document added
// by hand, never recorded. Other advice (migrate the bundle, fix the
// record by hand) is no document to mark: stamp would refuse it.
export const ADDED = "missing-generated";
const ADDED_ADVICE = "(record it with 'adaptrace stamp')";

export function isAdded(issue: Issue): boolean {
  return issue.code === ADDED && issue.message.endsWith(ADDED_ADVICE);
}

// What validate's advice for a changed document ends with when review or
// stamp records it. With other advice (migrate the bundle, update
// Adaptrace, fix adaptrace.yml or the record), both would refuse it.
const TO_RECORD_ADVICE = "; with MCP, propose_";

export function isToRecord(issue: Issue): boolean {
  return issue.code === TO_RECORD && issue.message.includes(TO_RECORD_ADVICE);
}

// The mark an issue gives its document, if any: the Problems panel shows
// these as information, so that the mark's color is not covered by the
// warning color of Problems (it is when the document has other warnings).
// By the commands that record it, when the CLI tells them; by the words
// of its advice, for an older CLI.
export function markOf(issue: Issue): MarkKind | undefined {
  if (issue.records !== undefined) {
    if (issue.code === ADDED) return "added";
    if (issue.code === TO_RECORD) return "to-record";
    return undefined;
  }
  if (isAdded(issue)) return "added";
  if (isToRecord(issue)) return "to-record";
  return undefined;
}

function withRecords(records: RecordCommand[] | undefined) {
  return records === undefined ? {} : { records };
}

// The commands an issue's records name, known to this version: none is
// no record to offer.
function recordsOf(value: unknown): RecordCommand[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const known = value.filter(
    (v): v is RecordCommand => v === "review" || v === "stamp",
  );
  return known.length === 0 ? undefined : known;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// What the CLI refused, as --format json prints it (ADR-107): the messages,
// or none when it did not refuse.
export function refusedMessages(data: unknown): string[] {
  if (!isRecord(data) || !Array.isArray(data.refused)) return [];
  return data.refused.map((r) =>
    isRecord(r) && typeof r.message === "string" ? r.message : "refused",
  );
}

function readJson(stdout: string, command: string): unknown {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error(`${command} --format json did not print JSON`);
  }
  const refused = refusedMessages(data);
  if (refused.length > 0) {
    throw new Error(`${command} refused: ${refused.join("; ")}`);
  }
  return data;
}

export function parseIssues(stdout: string): Issue[] {
  const data = readJson(stdout, "validate");
  if (!Array.isArray(data)) {
    throw new Error("validate --format json did not print an array");
  }
  return data.map((item, n) => {
    if (
      !isRecord(item) ||
      (item.severity !== "error" && item.severity !== "warning") ||
      typeof item.code !== "string" ||
      typeof item.file !== "string" ||
      typeof item.message !== "string"
    ) {
      throw new Error(`validate --format json: issue ${n} is not one`);
    }
    return {
      severity: item.severity,
      code: item.code,
      file: item.file,
      ...(typeof item.line === "number" && item.line >= 1
        ? { line: item.line }
        : {}),
      message: item.message,
      // Both or neither: a short line without its advice would lose what
      // to do.
      ...(typeof item.summary === "string" && typeof item.advice === "string"
        ? { summary: item.summary, advice: item.advice }
        : {}),
      ...withRecords(recordsOf(item.records)),
    };
  });
}

export function parseStale(stdout: string): StaleDocument[] {
  const data = readJson(stdout, "stale");
  if (!isRecord(data) || !Array.isArray(data.stale)) {
    throw new Error("stale --format json did not print { stale: [...] }");
  }
  return data.stale.map((item, n) => {
    if (!isRecord(item) || typeof item.path !== "string") {
      throw new Error(`stale --format json: document ${n} is not one`);
    }
    const reasons = Array.isArray(item.reasons) ? item.reasons : [];
    return {
      path: item.path,
      done: item.done === true,
      reasons: reasons.filter(isRecord).map(reasonText),
    };
  });
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "?";
}

// What differs in a dependency since the last review, by the since of the
// CLI. An older one gives none.
const SINCE: Record<string, string> = {
  never: "never reviewed against it",
  content: "reviewed for another content",
  version: "its meaning changed",
  standing: "retired, rejected or in effect again",
  amended: "what amends it changed",
};
function sinceText(reason: Record<string, unknown>): string {
  const dependency = text(reason.dependency);
  const since = Array.isArray(reason.since) ? reason.since : [];
  if (since.length === 0) return `older than ${dependency}`;
  const provisional = reason.provisional === true;
  const leads =
    typeof reason.to === "string" &&
    bundleRelative(reason.to) !== bundleRelative(dependency)
      ? provisional
        ? "replaced"
        : `replaced by ${reason.to}`
      : "in effect again";
  return `${dependency}: ${[
    ...since.map((s) =>
      s === "target" ? leads : (SINCE[String(s)] ?? String(s)),
    ),
    ...(provisional ? ["decisions compete about it (not settled)"] : []),
  ].join("; ")}`;
}

export function reasonText(reason: Record<string, unknown>): string {
  switch (reason.kind) {
    case "older-than-dependency":
      return sinceText(reason);
    case "expired":
      return `past stale_after (${text(reason.staleAfter)})`;
    case "resource-changed":
      return `its file ${text(reason.resource)} changed`;
    case "resource-unrecorded":
      return `no sha256 recorded for its file ${text(reason.resource)}`;
    case "resource-missing":
      return `its file ${text(reason.resource)} is missing`;
    case "review-requested":
      return `review requested by ${text(reason.by)}`;
    default:
      return text(reason.kind);
  }
}

// A path of the CLI's output, relative to the bundle: validate gives
// decisions/a.md, a bundle-absolute path is /decisions/a.md.
export function bundleRelative(path: string): string {
  return path.replace(/^\/+/, "");
}

export function summarize(
  issues: readonly Issue[],
  stale: readonly StaleDocument[],
): Summary {
  const toRecord = issues.filter((i) => markOf(i) === "to-record").length;
  const added = issues.filter((i) => markOf(i) === "added").length;
  return {
    added,
    toRecord,
    // A finished document is listed apart by the CLI (ADR-063): it is no
    // work in progress, so it is not counted.
    stale: stale.filter((d) => !d.done).length,
    problems: issues.length - toRecord - added,
    errors: issues.filter((i) => i.severity === "error").length,
  };
}

export function statusText(summary: Summary): string {
  const parts: string[] = [];
  if (summary.added > 0) parts.push(`${summary.added} new`);
  if (summary.toRecord > 0) parts.push(`${summary.toRecord} to record`);
  if (summary.stale > 0) parts.push(`${summary.stale} stale`);
  if (summary.problems > 0) {
    parts.push(
      `${summary.problems} ${summary.problems === 1 ? "problem" : "problems"}`,
    );
  }
  if (parts.length === 0) return "$(check) Adaptrace";
  const icon = summary.errors > 0 ? "$(error)" : "$(warning)";
  return `${icon} Adaptrace: ${parts.join(", ")}`;
}

// Why a document is marked in the Explorer and on its tab.
export type MarkKind = "added" | "to-record" | "stale";

// The badge of each mark: letters git does not use in the Explorer (U, A,
// M, D, R, C, T), so that both can be told apart. E: edited.
export const BADGES: Record<MarkKind, string> = {
  added: "N",
  "to-record": "E",
  stale: "S",
};

const TOOLTIPS: Record<MarkKind, string> = {
  added: "Adaptrace: no record of its content yet (stamp or review)",
  "to-record": "Adaptrace: changed after its record (review or stamp)",
  stale: "Adaptrace: to review (a dependency or its file changed)",
};

// The marks of each document, by its path relative to the bundle, the
// first one shown as the badge: what to record before what to review, as
// review refuses a document changed without a record.
export function marksOf(
  issues: readonly Issue[],
  stale: readonly StaleDocument[],
): Map<string, MarkKind[]> {
  const order: MarkKind[] = ["added", "to-record", "stale"];
  const marks = new Map<string, Set<MarkKind>>();
  const add = (path: string, kind: MarkKind) => {
    const key = bundleRelative(path);
    const set = marks.get(key) ?? new Set<MarkKind>();
    set.add(kind);
    marks.set(key, set);
  };
  for (const issue of issues) {
    const kind = markOf(issue);
    if (kind !== undefined) add(issue.file, kind);
  }
  for (const doc of stale) if (!doc.done) add(doc.path, "stale");
  return new Map(
    [...marks].map(([path, set]) => [path, order.filter((k) => set.has(k))]),
  );
}

export function markTooltip(kinds: readonly MarkKind[]): string {
  return kinds.map((k) => TOOLTIPS[k]).join("\n");
}

// What `adaptrace unrecorded --format json` prints
// (specs/002-unrecorded-files/contracts/cli.md): the files no document
// records, relative to root.
export interface UnrecordedList {
  root: string;
  files: string[];
  // Paths that could not be read: the list may be incomplete.
  unreadable: string[];
  // Neither the bundle nor its parent holds .git: only the bundle was
  // looked in.
  bundleOnly: boolean;
}

// The refusals that are about the list only, told apart from a failure:
// what to leave out is unknown (invalid-config, unreadable-file), or the
// bundle is not under the root or the root is too wide. The checks of
// validate and stale still show.
export const UNRECORDED_REFUSALS = [
  "invalid-config",
  "unreadable-file",
  "bundle-outside-root",
  "root-too-wide",
] as const;

export type UnrecordedResult =
  | { ok: true; list: UnrecordedList }
  | { ok: false; code: string; message: string };

export function parseUnrecorded(stdout: string): UnrecordedResult {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new Error("unrecorded --format json did not print JSON");
  }
  if (isRecord(data) && Array.isArray(data.refused)) {
    const first = data.refused.find(isRecord);
    const code = typeof first?.code === "string" ? first.code : "";
    const messages = refusedMessages(data);
    if (
      data.refused.length > 0 &&
      data.refused.every(
        (r) =>
          isRecord(r) &&
          (UNRECORDED_REFUSALS as readonly unknown[]).includes(r.code),
      )
    ) {
      return { ok: false, code, message: messages.join("; ") };
    }
    throw new Error(`unrecorded refused: ${messages.join("; ")}`);
  }
  if (
    !isRecord(data) ||
    typeof data.root !== "string" ||
    !Array.isArray(data.files) ||
    !data.files.every((f) => typeof f === "string")
  ) {
    throw new Error(
      "unrecorded --format json did not print { root, files: [...] }",
    );
  }
  const unreadable = Array.isArray(data.unreadable) ? data.unreadable : [];
  return {
    ok: true,
    list: {
      root: data.root,
      files: data.files as string[],
      unreadable: unreadable.flatMap((u) =>
        isRecord(u) && typeof u.path === "string" ? [u.path] : [],
      ),
      bundleOnly: data.bundleOnly === true,
    },
  };
}

// The status bar item of the unrecorded files (FR-013): hidden at 0, so
// undefined then.
export function unrecordedText(result: UnrecordedResult): string | undefined {
  if (!result.ok) return "$(warning) unrecorded: refused";
  const n = result.list.files.length;
  return n === 0 ? undefined : `$(file) ${n} unrecorded`;
}

// The features `adaptrace info --format json` names, or undefined when it
// printed no JSON with them (an older CLI).
export function featuresOf(stdout: string): string[] | undefined {
  let data: unknown;
  try {
    data = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!isRecord(data) || !Array.isArray(data.features)) return undefined;
  return data.features.filter((f): f is string => typeof f === "string");
}
