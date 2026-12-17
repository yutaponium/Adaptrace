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
}

// One document of `adaptrace stale --format json`.
export interface StaleDocument {
  path: string;
  done: boolean;
  // Why it is stale, one line each, as the text of stale says it.
  reasons: string[];
}

export interface Summary {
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

export function reasonText(reason: Record<string, unknown>): string {
  switch (reason.kind) {
    case "older-than-dependency":
      return `older than ${text(reason.dependency)}`;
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
  const toRecord = issues.filter((i) => i.code === TO_RECORD).length;
  return {
    toRecord,
    // A finished document is listed apart by the CLI (ADR-063): it is no
    // work in progress, so it is not counted.
    stale: stale.filter((d) => !d.done).length,
    problems: issues.length - toRecord,
    errors: issues.filter((i) => i.severity === "error").length,
  };
}

export function statusText(summary: Summary): string {
  const parts: string[] = [];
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
