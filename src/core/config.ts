// The bundle settings file (ADR-082): adaptrace.yml at the bundle root,
// outside OKF, which allows no other key in index.md and makes every other
// .md file a concept document. It holds the data format version, which
// chooses the rules the documents are checked against.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "./frontmatter";
import { type ExcludeRule, parseIgnoreLine } from "./ignore";
import { zoneOffset } from "./time";

export const CONFIG_FILE = "adaptrace.yml";

// The data format this version writes and reads (ADR-082). Raised only
// when the data format changes, not with the major version.
// 2: dependency_versions (ADR-088, ADR-092).
export const FORMAT = 2;

export type BundleConfig =
  | { state: "missing" }
  // timezone: the IANA time zone the times this version writes are in
  // (ADR-112); without it, UTC.
  | { state: "ok"; format: number; timezone?: string }
  // A format newer than this version knows: written by a later version.
  | { state: "newer"; format: number }
  | { state: "invalid"; message: string };

const TIMEZONE_COMMENT =
  "# The time zone of the times Adaptrace writes (ADR-112)";

// The settings file as created, with the time zone to write times in when
// one is given (init gives the machine's, ADR-112).
export function configText(timezone?: string): string {
  const zone =
    timezone === undefined
      ? ""
      : `${TIMEZONE_COMMENT}\ntimezone: ${timezone}\n`;
  return `# Adaptrace bundle settings (ADR-082)\nformat: ${FORMAT}\n${zone}`;
}

// The time zone of the bundle at `root` (ADR-112), or undefined for UTC:
// no adaptrace.yml, none in it, or one that cannot be read, which the
// entry check refuses before anything is written.
// An IANA name of a region (Asia/Tokyo) or UTC, that this runtime knows
// (ADR-112, ADR-114). A typo would write every time in UTC without a word,
// and an offset (+09:00) or an abbreviation (JST) is no name of a region:
// both are refused. So are the Etc names but Etc/UTC: Etc/GMT+9 is UTC-9,
// the sign of POSIX TZ.
export function isTimeZoneName(value: string): boolean {
  // Intl reads names in any case: etc/gmt+9 is Etc/GMT+9.
  const lower = value.toLowerCase();
  if (lower.startsWith("etc/") && lower !== "etc/utc") return false;
  return (
    (value === "UTC" ||
      /^[A-Za-z][A-Za-z_]*(\/[A-Za-z0-9_+-]+)+$/.test(value)) &&
    zoneOffset(value, Date.now()) !== null
  );
}

export function bundleTimeZone(root: string): string | undefined {
  const config = readConfig(root);
  return config.state === "ok" ? config.timezone : undefined;
}

// Reads the settings of the bundle at `root`.
export function readConfig(root: string): BundleConfig {
  return readConfigFile(root).config;
}

// The settings of the bundle at `root`, with the text they were read from
// (null when there is none to read), for a command that changes the file.
export function readConfigFile(root: string): {
  config: BundleConfig;
  text: string | null;
} {
  let text: string;
  try {
    text = readFileSync(join(root, CONFIG_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { config: { state: "missing" }, text: null };
    }
    return {
      config: {
        state: "invalid",
        message: `${CONFIG_FILE} cannot be read: ${(e as Error).message}`,
      },
      text: null,
    };
  }
  return { config: parseConfig(text), text };
}

// The settings as one word: older is ok with a format before this one's.
export type ConfigState = "missing" | "ok" | "older" | "newer" | "invalid";

export function configState(config: BundleConfig): ConfigState {
  return config.state === "ok" && config.format < FORMAT
    ? "older"
    : config.state;
}

// A bundle not migrated to this format yet: no adaptrace.yml, or an older
// format. migrate on the whole bundle brings it to this one.
export function notMigrated(config: BundleConfig): boolean {
  const state = configState(config);
  return state === "missing" || state === "older";
}

type ConfigCode =
  "no-config" | "older-format" | "newer-format" | "invalid-config";

// Why this version writes no document of a bundle with these settings, or
// null: the one wording every command gives. `migrate` is the command
// that migrates the bundle, for one not migrated yet.
export function configProblem(
  config: BundleConfig,
  migrate: string,
): { code: ConfigCode; message: string } | null {
  switch (config.state) {
    case "missing":
      return {
        code: "no-config",
        message: `the bundle has no ${CONFIG_FILE}, so its documents may follow the rules of an older version: run ${migrate}`,
      };
    case "ok":
      return config.format < FORMAT
        ? {
            code: "older-format",
            message: `${CONFIG_FILE} has format ${config.format}, older than ${FORMAT} of this version: run ${migrate}`,
          }
        : null;
    default:
      return unusableConfig(config);
  }
}

// Settings this version cannot use at all, which migrate does not change
// either: the wording of configProblem.
export function unusableConfig(
  config: Extract<BundleConfig, { state: "newer" | "invalid" }>,
): { code: ConfigCode; message: string } {
  return config.state === "invalid"
    ? { code: "invalid-config", message: `${config.message}; fix it by hand` }
    : {
        code: "newer-format",
        message: `${CONFIG_FILE} has format ${config.format}, newer than ${FORMAT} of this version: update Adaptrace`,
      };
}

// The lines of the mapping in adaptrace.yml. The YAML is read as a
// frontmatter is, without another dependency. Document markers, as YAML
// linters add them, go: a start marker (---) after comments, blank lines
// or directives, and an end marker (--- or ...) before comments and blank
// lines. Line by line, in linear time.
function configLines(
  text: string,
): { ok: true; body: string[] } | { ok: false; message: string } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const marker = (l: string) => /^(---|\.\.\.)[ \t]*$/.test(l);
  const aside = (l: string) => /^[ \t]*([#%].*)?$/.test(l);
  let start = 0;
  while (start < lines.length && aside(lines[start] ?? "")) start++;
  start = lines[start]?.match(/^---[ \t]*$/) ? start + 1 : 0;
  let end = lines.length;
  while (end > start && /^[ \t]*(#.*)?$/.test(lines[end - 1] ?? "")) end--;
  if (end > start && marker(lines[end - 1] ?? "")) end--;
  const body = lines.slice(start, end);
  // Another document marker would end the mapping early: one document only.
  if (body.some(marker)) {
    return {
      ok: false,
      message: `${CONFIG_FILE} has more than one YAML document`,
    };
  }
  return { ok: true, body };
}

// The lines without a top-level key and its value: the key's line and the
// lines that go on with it (indented, a block sequence at column 0, blank
// or comment lines) up to the next top-level key.
// null when a line dropped looks like a key of a mapping (a timezone
// indented by mistake, say): the rest would read without it, silently.
function withoutKey(body: string[], key: string): string[] | null {
  const keyLine = new RegExp(`^(["']?)${key}\\1[ \\t]*:`);
  const mappingKey = /^[ \t]+(["']?)[^\s"'#-][^:]*\1[ \t]*:([ \t]|$)/;
  const out: string[] = [];
  let skipping = false;
  for (const line of body) {
    if (keyLine.test(line)) {
      skipping = true;
      continue;
    }
    if (skipping && /^([ \t]|-([ \t]|$)|#|$)/.test(line)) {
      if (mappingKey.test(line)) return null;
      continue;
    }
    skipping = false;
    out.push(line);
  }
  return out;
}

export function parseConfig(
  text: string,
): Exclude<BundleConfig, { state: "missing" }> {
  const lines = configLines(text);
  if (!lines.ok) return { state: "invalid", message: lines.message };
  const body = lines.body;
  // YAML forbids a key twice; readers would take different values.
  if (
    // Top-level keys only: a nested format is another setting's.
    body.filter((l) => /^(["']?)format\1[ \t]*:/.test(l)).length > 1 ||
    body.some((l) => /^\{.*\bformat\b/.test(l))
  ) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has format more than once, or in a flow mapping`,
    };
  }
  if (
    body.filter((l) => /^(["']?)timezone\1[ \t]*:/.test(l)).length > 1 ||
    body.some((l) => /^\{.*\btimezone\b/.test(l))
  ) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has timezone more than once, or in a flow mapping`,
    };
  }
  const read = (rows: string[]) =>
    parseDocument(`---\n${rows.join("\n").replace(/\n?$/, "\n")}---\n`);
  let parsed = read(body);
  // unrecorded_exclude is read on its own (readUnrecordedExclude): when
  // the whole does not read, as with *.log unquoted, it is read without
  // that key, so that only the list of unrecorded files stops (ADR-133).
  if (!parsed.ok || parsed.frontmatter === null) {
    const rest = withoutKey(body, UNRECORDED_EXCLUDE);
    if (rest !== null) parsed = read(rest);
  }
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} is not a YAML mapping`,
    };
  }
  const format = parsed.frontmatter.format;
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has no format, or one that is not a whole number from 1`,
    };
  }
  if (format > FORMAT) return { state: "newer", format };
  const timezone = parsed.frontmatter.timezone;
  if (timezone === undefined || timezone === null) {
    return { state: "ok", format };
  }
  if (typeof timezone !== "string" || !isTimeZoneName(timezone)) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has a timezone that is not the IANA name of a region, such as Asia/Tokyo, or UTC (not an offset such as +09:00, nor an abbreviation such as JST)`,
    };
  }
  return { state: "ok", format, timezone };
}

// The timezone of adaptrace.yml set or removed (ADR-118). `value` is the
// name to write, or null to remove the key. The line of the key is
// replaced, whatever its value (empty, null, ~) or quotes, so the key is
// never there twice; a new one goes right after the format line. The
// result is read back: what does not read as asked is refused.
export interface TimezonePlan {
  text: string;
  before: string | null;
  after: string | null;
  changed: boolean;
}

const TOP_KEY = (key: string) => new RegExp(`^(["']?)${key}\\1[ \\t]*:`);

export function planTimezone(
  text: string,
  value: string | null,
): TimezonePlan | { error: string } {
  const now = parseConfig(text);
  // The caller checked the same text: this is for any other caller.
  if (now.state !== "ok") {
    return { error: unusableConfig(now).message };
  }
  const before = now.timezone ?? null;
  if (before === value) {
    return { text, before, after: value, changed: false };
  }
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  // A BOM, as parseConfig reads past it, and kept as it is.
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const lines = text.slice(bom.length).split(/\r?\n/);
  const at = lines.findIndex((l) => TOP_KEY("timezone").test(l));
  // A block value under the key (timezone:\n  Asia/Tokyo) goes with it,
  // with the blank and comment lines up to its last indented line.
  let end = at + 1;
  if (at !== -1) {
    for (let j = at + 1; j < lines.length; j++) {
      const line = lines[j] ?? "";
      // An indented comment is not the value: it stays.
      if (/^[ \t]+[^\s#]/.test(line)) end = j + 1;
      else if (!/^[ \t]*(#.*)?$/.test(line)) break;
    }
  }
  // A timezone the line search does not see is not changed: adding a line
  // would make two.
  if (at === -1 && before !== null) {
    return {
      error: `${CONFIG_FILE} has timezone in a form config does not change; change it by hand`,
    };
  }
  if (value === null) {
    // before is not null here, so the line was found. With the comment config and init write above it.
    const from = lines[at - 1] === TIMEZONE_COMMENT ? at - 1 : at;
    lines.splice(from, end - from);
  } else if (at !== -1) {
    lines.splice(at, end - at, `timezone: ${value}`);
  } else {
    const format = lines.findIndex((l) => TOP_KEY("format").test(l));
    if (format === -1) {
      return {
        error: `${CONFIG_FILE} has no format line to add timezone after`,
      };
    }
    lines.splice(format + 1, 0, TIMEZONE_COMMENT, `timezone: ${value}`);
  }
  const next = bom + lines.join(eol);
  const read = parseConfig(next);
  if (read.state !== "ok" || (read.timezone ?? null) !== value) {
    return {
      error: `${CONFIG_FILE} would not read as timezone ${value ?? "(none)"}; change it by hand`,
    };
  }
  return { text: next, before, after: value, changed: true };
}

// The key of the patterns that leave files out of the list of unrecorded
// files (specs/002-unrecorded-files, research.md R5).
export const UNRECORDED_EXCLUDE = "unrecorded_exclude";

// The patterns of unrecorded_exclude in the adaptrace.yml at `root`, as
// rules matched from the root of the scope (base ""). Read apart from
// parseConfig, so that a mistake here stops only the list of unrecorded
// files, and so that a format this version cannot read does not hide them:
// only the mapping is needed. No file means no pattern; a file that cannot
// be read, or is not a YAML mapping, means the patterns are unknown.
// How to write a name that starts with #: \# keeps it from being a
// comment, and single quotes keep YAML from reading \# as an escape.
const HASH = "write a name that starts with # as '\\#name', in single quotes";

export function readUnrecordedExclude(
  root: string,
):
  | { ok: true; rules: ExcludeRule[]; written: boolean }
  | { ok: false; message: string } {
  let text: string;
  try {
    text = readFileSync(join(root, CONFIG_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { ok: true, rules: [], written: false };
    }
    return {
      ok: false,
      message: `${CONFIG_FILE} cannot be read: ${(e as Error).message}`,
    };
  }
  const lines = configLines(text);
  if (!lines.ok) return { ok: false, message: lines.message };
  const key = TOP_KEY(UNRECORDED_EXCLUDE);
  if (
    lines.body.filter((l) => key.test(l)).length > 1 ||
    lines.body.some((l) =>
      new RegExp(`^\\{.*\\b${UNRECORDED_EXCLUDE}\\b`).test(l),
    )
  ) {
    return {
      ok: false,
      message: `${CONFIG_FILE} has ${UNRECORDED_EXCLUDE} more than once, or in a flow mapping`,
    };
  }
  const parsed = parseDocument(
    `---\n${lines.body.join("\n").replace(/\n?$/, "\n")}---\n`,
  );
  if (!parsed.ok || parsed.frontmatter === null) {
    // The rest reads: the patterns are what YAML cannot read.
    const restLines = withoutKey(lines.body, UNRECORDED_EXCLUDE);
    const rest =
      restLines === null
        ? null
        : parseDocument(
            `---\n${restLines.join("\n").replace(/\n?$/, "\n")}---\n`,
          );
    if (rest?.ok && rest.frontmatter !== null) {
      return {
        ok: false,
        message: `${CONFIG_FILE}: ${UNRECORDED_EXCLUDE} cannot be read as YAML; quote each pattern that starts with *, !, [, {, & or a space, such as "*.log"; ${HASH}`,
      };
    }
    return { ok: false, message: `${CONFIG_FILE} is not a YAML mapping` };
  }
  const value = parsed.frontmatter[UNRECORDED_EXCLUDE];
  if (value === undefined || value === null) {
    return { ok: true, rules: [], written: false };
  }
  if (!Array.isArray(value)) {
    return {
      ok: false,
      message: `${CONFIG_FILE}: ${UNRECORDED_EXCLUDE} is not a list of patterns`,
    };
  }
  const rules: ExcludeRule[] = [];
  for (const [i, item] of value.entries()) {
    const at = `${UNRECORDED_EXCLUDE}[${i}]`;
    if (item === null) {
      // "- #name" unquoted: YAML reads # as the start of a comment.
      return {
        ok: false,
        message: `${CONFIG_FILE}: ${at} is empty (a # after "- " starts a YAML comment); ${HASH}`,
      };
    }
    if (typeof item !== "string") {
      return {
        ok: false,
        message: `${CONFIG_FILE}: ${at} is not a string`,
      };
    }
    const line = parseIgnoreLine(item, "", `${CONFIG_FILE} ${at}`);
    if (!line.ok) {
      return {
        ok: false,
        message: `${CONFIG_FILE}: ${at} is not a pattern: ${line.error}`,
      };
    }
    // A comment or a blank pattern would be dropped silently: a name
    // that starts with # is written \#, as in a .gitignore.
    if (line.rule === null) {
      return {
        ok: false,
        message: `${CONFIG_FILE}: ${at} is empty or a comment; ${HASH}`,
      };
    }
    rules.push(line.rule);
  }
  return { ok: true, rules, written: true };
}

// The keys the phase of a document is worked out with (ADR-135, ADR-136).
// Read apart from parseConfig, as unrecorded_exclude is: nothing else
// depends on them.
export const RECORD_TYPES = "record_types";
export const DECISION_STATES = "decision_states";

// The types whose documents are not rewritten once they are finalized,
// unless record_types gives another list (ADR-135).
export const DEFAULT_RECORD_TYPES: readonly string[] = [
  "Decision",
  "Approval",
  "Meeting",
  "Communication",
  "Agreement",
  "Impact Assessment",
  "Evidence",
  "Status Report",
  "Request for Proposal",
  "Proposal",
];

const OUTCOMES = ["approved", "rejected", "deferred"] as const;
export type DecisionOutcome = (typeof OUTCOMES)[number];

// What each decision_state means, before decision_states adds to it
// (ADR-136).
export const DEFAULT_DECISION_STATES: Readonly<
  Record<string, DecisionOutcome>
> = {
  accepted: "approved",
  approved: "approved",
  rejected: "rejected",
  deferred: "deferred",
};

export type Setting<T> =
  { ok: true; value: T } | { ok: false; message: string };

// The value of a top-level key of the adaptrace.yml at `root`, and the
// lines it was read from, the first without the key; undefined when the file or the key is not there.
function readSetting(
  root: string,
  key: string,
): Setting<unknown> & { rows?: string[] } {
  let text: string;
  try {
    text = readFileSync(join(root, CONFIG_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { ok: true, value: undefined };
    }
    return {
      ok: false,
      message: `${CONFIG_FILE} cannot be read: ${(e as Error).message}`,
    };
  }
  const lines = configLines(text);
  if (!lines.ok) return lines;
  if (
    lines.body.filter((l) => TOP_KEY(key).test(l)).length > 1 ||
    lines.body.some((l) => new RegExp(`^\\{.*\\b${key}\\b`).test(l))
  ) {
    return {
      ok: false,
      message: `${CONFIG_FILE} has ${key} more than once, or in a flow mapping`,
    };
  }
  const read = (rows: string[]) =>
    parseDocument(`---\n${rows.join("\n").replace(/\n?$/, "\n")}---\n`);
  let parsed = read(lines.body);
  // As in parseConfig: a pattern YAML cannot read stops only its own list.
  if (!parsed.ok || parsed.frontmatter === null) {
    const rest = withoutKey(lines.body, UNRECORDED_EXCLUDE);
    if (rest !== null) parsed = read(rest);
  }
  if (!parsed.ok || parsed.frontmatter === null) {
    // Nothing but comments: a file with no settings yet.
    return lines.body.every((l) => /^[ \t]*(#.*)?$/.test(l))
      ? { ok: true, value: undefined }
      : { ok: false, message: `${CONFIG_FILE} is not a YAML mapping` };
  }
  const from = lines.body.findIndex((l) => TOP_KEY(key).test(l));
  const rest = lines.body.slice(from + 1);
  const next = rest.findIndex((l) => /^[^\s#}]/.test(l));
  const rows = [
    (lines.body[from] ?? "").replace(TOP_KEY(key), ""),
    ...(next === -1 ? rest : rest.slice(0, next)),
  ];
  const value = parsed.frontmatter[key];
  if (from === -1 && value !== undefined) {
    return {
      ok: false,
      message: `${CONFIG_FILE}: ${key} is not written as a line of its own`,
    };
  }
  return { ok: true, value, rows };
}

const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

// The types that need a finalize. A list that does not read is an error,
// never the default: a document that has to be finalized would pass for one
// that may be edited.
export function readRecordTypes(root: string): Setting<ReadonlySet<string>> {
  const read = readSetting(root, RECORD_TYPES);
  if (!read.ok) return read;
  if (read.value === undefined) {
    return { ok: true, value: new Set(DEFAULT_RECORD_TYPES) };
  }
  if (!Array.isArray(read.value) || !read.value.every(isText)) {
    return {
      ok: false,
      message: `${CONFIG_FILE}: ${RECORD_TYPES} is not a list of type names`,
    };
  }
  return { ok: true, value: new Set(read.value) };
}

// A name, which begins with nothing that means more to YAML, and a meaning.
const STATE_ROW =
  /^\s+(?!<<)[^\s&*!{[|>?%@`#].*:\s+(["']?)(approved|rejected|deferred)\1\s*(#.*)?$/;

// How a decision_state is looked up: without case or surrounding spaces, as
// the finished values of state are (isDoneState).
export function decisionStateKey(value: string): string {
  return value.trim().toLowerCase();
}

// What each decision_state means, by decisionStateKey: the defaults, and
// those decision_states adds or changes.
export function readDecisionStates(
  root: string,
): Setting<ReadonlyMap<string, DecisionOutcome>> {
  const read = readSetting(root, DECISION_STATES);
  if (!read.ok) return read;
  const states = new Map(Object.entries(DEFAULT_DECISION_STATES));
  if (read.value === undefined) return { ok: true, value: states };
  const wrong = (why: string) => ({
    ok: false as const,
    message: `${CONFIG_FILE}: ${DECISION_STATES} ${why}`,
  });
  const form = `needs one "value: meaning" on each line below it, the meaning being one of ${OUTCOMES.join(", ")}`;
  if (
    read.value === null ||
    typeof read.value !== "object" ||
    Array.isArray(read.value)
  ) {
    return wrong(form);
  }
  // YAML keeps the last of two values under one name, without a word. So each
  // stands on a line of its own, in the one form of STATE_ROW, and is read by
  // itself: whatever else YAML allows there is refused.
  const [first = "", ...rows] = read.rows ?? [];
  const blank = (l: string) => /^\s*(#.*)?$/.test(l);
  const given = new Map<string, DecisionOutcome>();
  for (const row of rows.filter((l) => !blank(l))) {
    const line = parseDocument(`---\n${row.trim()}\n---\n`);
    const entries = line.ok ? Object.entries(line.frontmatter ?? {}) : [];
    const [name, outcome] = entries[0] ?? [];
    if (
      !blank(first) ||
      !STATE_ROW.test(row) ||
      entries.length !== 1 ||
      !isText(name) ||
      !(OUTCOMES as readonly unknown[]).includes(outcome)
    ) {
      return wrong(form);
    }
    const key = decisionStateKey(name);
    if (given.has(key)) return wrong(`has ${key} more than once`);
    given.set(key, outcome as DecisionOutcome);
  }
  if (given.size === 0) return wrong(form);
  for (const [key, outcome] of given) states.set(key, outcome);
  return { ok: true, value: states };
}
