// Helpers shared by the commands of the CLI.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { lstat, readdir, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  type BacklogConfig,
  defaultBacklogConfig,
  finishedStates,
  readBacklogConfig,
} from "../backlog/backlog-files";
import { formatRefusal } from "../checks/conformance";
import {
  type Failure,
  isUsageError,
  type Refusal,
  refusal,
  refusalsOf,
  withRefused,
} from "../checks/refusal";
import { changedMessage, changedSince } from "../checks/write-check";
import { type Bundle, loadBundle } from "../core/bundle";
import { conceptAt } from "../core/graph";
import type { Order, Unknown } from "../core/impact";
import { resolvePath } from "../core/links";
import { fileSha256 } from "../core/resource";
import { DEPENDENCY_KEYS, type FinishedStates } from "../core/schema";
import { wrongTime } from "../core/stamps";
import { zonedSeconds } from "../core/time";
import { replaceFile } from "../core/write-file";
import { DEFAULT_JOBS } from "../llm/llm";
import { type SettledResult, untoldLines } from "../output";
import type { Written } from "../records/permit";
import { conceptPath, isNullText, proposeFiles } from "../records/propose";

export const DEFAULT_BUNDLE = ".adaptrace";
export const DEFAULT_BACKLOG = "backlog";

// The options of every command, as parseArgs reads them.
export const OPTIONS = {
  format: { type: "string" },
  at: { type: "string" },
  timezone: { type: "string" },
  date: { type: "string" },
  name: { type: "string" },
  references: { type: "boolean" },
  strict: { type: "boolean" },
  bundle: { type: "string" },
  backlog: { type: "string" },
  root: { type: "string" },
  direction: { type: "string" },
  write: { type: "boolean" },
  resolve: { type: "string", multiple: true },
  "link-base": { type: "string" },
  llm: { type: "string" },
  all: { type: "boolean" },
  by: { type: "string" },
  timeout: { type: "string" },
  title: { type: "string" },
  request: { type: "string" },
  order: { type: "string" },
  type: { type: "string" },
  state: { type: "string" },
  "work-state": { type: "string" },
  "decision-state": { type: "string" },
  "agreed-by": { type: "string" },
  "agreed-at": { type: "string" },
  basis: { type: "string" },
  status: { type: "string" },
  columns: { type: "string" },
  sort: { type: "string" },
  settled: { type: "string" },
  milestone: { type: "string" },
  done: { type: "string" },
  audience: { type: "string" },
  jobs: { type: "string" },
  set: { type: "string", multiple: true },
  "body-file": { type: "string" },
  "created-at": { type: "string" },
  "created-by": { type: "string" },
  add: { type: "string", multiple: true },
  remove: { type: "string", multiple: true },
  dedupe: { type: "string", multiple: true },
  reviewed: { type: "boolean" },
  because: { type: "string", multiple: true },
  "meaning-changed": { type: "boolean" },
  "keep-requests": { type: "boolean" },
  stamp: { type: "boolean" },
  "expect-sha256": { type: "string" },
  "no-git": { type: "boolean" },
  files: { type: "boolean" },
  finalize: { type: "boolean" },
  ack: { type: "string", multiple: true },
  unset: { type: "string", multiple: true },
  keep: { type: "string", multiple: true },
  unkeep: { type: "string", multiple: true },
  reason: { type: "string" },
  label: { type: "string" },
  message: { type: "string" },
  heading: { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

function parse(args: string[]) {
  return parseArgs({ args, allowPositionals: true, options: OPTIONS });
}

export { parse };

export type Values = ReturnType<typeof parse>["values"];

export type OptionName = keyof typeof OPTIONS;

// A command: what it takes and how it runs. The CLI checks the command
// line against it before running it.
export interface Command {
  name: string;
  // Whether the positional is a document (or documents); otherwise it is
  // the bundle.
  takesDocument: boolean;
  // Positionals allowed after the first one.
  extraPositionals: number | "any";
  // The options it reads, besides --bundle, --help and --version.
  options: readonly OptionName[];
  run: (ctx: Context) => Promise<number>;
}

// What a command is given: the command line, read.
export interface Context {
  command: string;
  dir: string | undefined;
  rest: string[];
  bundleDir: string | undefined;
  values: Values;
}

export class UsageError extends Error {}

// A refusal by the state of the bundle or of a document (ADR-095): exit 1,
// with no usage after the message.
// A refusal by the state of the bundle or a document (ADR-095), with its
// code and action for --format json (ADR-107).
export class RefusedError extends Error {
  readonly refusals: Refusal[];
  constructor(message: string, refusals: Refusal[]) {
    super(message);
    this.refusals = refusals;
  }
}

// A planner's error as the CLI throws it: a usage error, or a refusal.
export function failure(f: Failure): Error {
  return isUsageError(f)
    ? new UsageError(f.error)
    : new RefusedError(f.error, refusalsOf(f));
}

// --at as given, checked, or now in the bundle's time zone (ADR-112),
// in UTC without one. `name` is the option, for the messages (new
// --created-at).
export function atOption(
  given: string | undefined,
  timeZone: string | undefined,
  name = "--at",
): string {
  const at = given ?? zonedSeconds(timeZone);
  const wrong = wrongTime(at, name);
  if (wrong !== null) throw new UsageError(wrong);
  return at;
}

// Reads a file of the bundle at `root`; a file that cannot be read is a
// usage error.
export function readerFor(root: string): (path: string) => string {
  return (p) => {
    try {
      return readFileSync(join(root, p), "utf8");
    } catch (e) {
      throw new UsageError(`cannot read ${p}: ${(e as Error).message}`);
    }
  };
}

// Writes the planned changes in order, when asked and without errors,
// stopping at the first failure. `what` names them in the message.
// The refusal of a write over files changed after they were read.
export function changedRefusal(paths: readonly string[]): RefusedError {
  const message = changedMessage(paths);
  return new RefusedError(
    message,
    paths.map((path) => refusal("changed-after-read", path, message)),
  );
}

// The SHA-256 of what a record was planned from (ADR-130): the texts the
// command read of the document, of the documents its dependency keys name
// (their versions go into dependency_versions), and of every other file
// it writes. A preview tells it, for the write to give back with
// --expect-sha256: a change to any of them in between, a dependency
// recorded anew included, refuses the write. The write itself checks that
// the files it writes are still those texts (ADR-105).
export function readSha256(
  bundle: Bundle,
  documents: readonly string[],
  written: readonly string[] = [],
  // Files outside the documents that are a part of what is recorded, on disk.
  files: readonly string[] = [],
): string {
  const paths = new Set([...documents, ...written]);
  for (const path of documents) {
    const fm = bundle.concepts.get(path)?.frontmatter ?? {};
    for (const key of Object.keys(DEPENDENCY_KEYS)) {
      const value = fm[key];
      for (const target of Array.isArray(value) ? value : [value]) {
        if (typeof target !== "string") continue;
        const resolved = resolvePath(target, path);
        const found = resolved === null ? null : conceptAt(bundle, resolved);
        if (found !== null) paths.add(found);
      }
    }
  }
  const hash = createHash("sha256");
  for (const path of [...paths].sort()) {
    const text = bundle.texts.get(path);
    const own =
      text === undefined
        ? "none"
        : createHash("sha256").update(text, "utf8").digest("hex");
    hash.update(`${path}\n${own}\n`);
  }
  for (const file of files) hash.update(`${fileSha256(file) ?? "none"}\n`);
  return hash.digest("hex");
}

// The value of --expect-sha256: 64 lowercase hexadecimal digits. Not with
// --body-file or --files: readSha256 does not cover the body file or the
// files named, so a change of theirs after the preview would be written.
export function expectedSha256(values: Values): string | undefined {
  const value = values["expect-sha256"];
  if (value === undefined) return undefined;
  for (const other of ["body-file", "files"] as const) {
    if (values[other] !== undefined && values[other] !== false) {
      throw new UsageError(
        `--expect-sha256 does not cover what --${other} gives: run the write without it, or without --${other}`,
      );
    }
  }
  if (!/^[0-9a-f]{64}$/.test(value)) {
    throw new UsageError(
      `--expect-sha256 takes the readSha256 of the preview, 64 lowercase hexadecimal digits, not '${value}'`,
    );
  }
  return value;
}

// With --expect-sha256, the refusal of a write planned from other texts
// than the preview was (ADR-130): a preview and its write are two runs,
// which ADR-105's check within one run does not span. Null when the plan
// read the same, or nothing is expected.
export function expectRefusal(
  read: string,
  expected: string | undefined,
  documents: readonly string[],
): RefusedError | null {
  if (expected === undefined || read === expected) return null;
  return changedRefusal(documents);
}

// Writes nothing if a file changed after the bundle was read (ADR-105).
export async function writeChanges(
  bundle: { root: string; texts: ReadonlyMap<string, string> },
  changes: readonly { path: string; text: string }[],
  write: boolean,
  errors: boolean,
  what = "the changes",
  // Errors of a change the command line asked for, or of records a
  // command makes of the files as they are (stamp, migrate).
  errorsCode: "change-has-errors" | "record-has-errors" = "change-has-errors",
): Promise<{
  written: string[];
  writeError: string | null;
  // What refused the write, with code and action (ADR-107): nothing was
  // written. A failed write is in writeError only.
  refused: Refusal[];
}> {
  const root = bundle.root;
  const written: string[] = [];
  if (!write) return { written, writeError: null, refused: [] };
  if (errors) {
    const message = `${what} would have errors`;
    return {
      written,
      writeError: message,
      refused: [refusal(errorsCode, null, message)],
    };
  }
  const changed = await changedSince(
    root,
    changes.map((c) => c.path),
    bundle.texts,
  );
  // A refusal, not a failed write: nothing was written (ADR-107). With
  // the plan, as a refusal for errors is.
  if (changed.length > 0) {
    const refused = changedRefusal(changed);
    return {
      written,
      writeError: refused.message,
      refused: refused.refusals,
    };
  }
  for (const c of changes) {
    try {
      const full = join(root, c.path);
      // A file to create, as migrate does with adaptrace.yml.
      if (bundle.texts.has(c.path)) await replaceFile(full, c.text);
      else await writeFile(full, c.text);
      written.push(c.path);
    } catch (e) {
      return {
        written,
        writeError: `${c.path}: ${(e as Error).message}`,
        refused: [],
      };
    }
  }
  return { written, writeError: null, refused: [] };
}

// The write of finalize and revoke. The document itself goes first: what it
// does is in effect with that write, and the copies decide nothing (ADR-134).
export async function settle(
  bundle: Bundle,
  change: Written & { copies: Written[] },
  options: {
    write: boolean;
    expected: string | undefined;
    // Other documents, and files, the preview was made from.
    shown?: readonly string[];
    files?: readonly string[];
  },
): Promise<{ result: SettledResult; refused: Refusal[] }> {
  const { write, expected, files = [] } = options;
  const changes = [change, ...change.copies];
  const proposed = proposeFiles(bundle, changes);
  const errors = proposed.newIssues.some((i) => i.severity === "error");
  const shown = [...(options.shown ?? []), ...change.copies.map((c) => c.path)];
  const planRead = readSha256(bundle, [change.path], shown, files);
  const notExpected =
    write && !errors
      ? expectRefusal(planRead, expected, [change.path, ...shown])
      : null;
  const { written, writeError, refused } =
    notExpected === null
      ? await writeChanges(bundle, changes, write, errors, "the change")
      : {
          written: [],
          writeError: notExpected.message,
          refused: notExpected.refusals,
        };
  return {
    result: {
      diffs: proposed.proposals.map((p) => p.diff),
      newIssues: proposed.newIssues,
      errors,
      written,
      writeError,
      readSha256: planRead,
    },
    refused,
  };
}

// Prints the output, as JSON or as text, and tells the exit code.
export function printSettled(
  { result, refused }: Awaited<ReturnType<typeof settle>>,
  output: object | string,
): number {
  console.log(
    typeof output === "string"
      ? output
      : JSON.stringify(withRefused(output, refused), null, 2),
  );
  return result.errors || result.writeError !== null ? 1 : 0;
}

// `older` opens a bundle not migrated to this data format too (formatRefusal).
export async function openBundle(dir: string | undefined, older = false) {
  const root = dir ?? DEFAULT_BUNDLE;
  const info = await stat(root).catch(() => null);
  if (!info?.isDirectory())
    throw new UsageError(`bundle directory '${root}' not found`);
  const refused = formatRefusal(root, older);
  if (refused !== null) throw failure(refused);
  return loadBundle(root);
}

// The documents that cannot be told to need a review or not (ADR-145): they
// are not in the count, so a person is told of them.
export function warnUnknown(unknown: readonly Unknown[]): void {
  for (const { path, reason } of unknown) {
    warn(`${path} cannot be told to need a review or not: ${reason}`);
  }
}

// Of the commands with no such list in their results.
export function warnUntold(bundle: Bundle): void {
  for (const line of untoldLines(bundle)) warn(line);
}

export async function isDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isDirectory() ?? false;
}

export function pickOption(
  name: string,
  value: string | undefined,
  allowed: string[],
): string {
  const picked = value ?? allowed[0];
  if (picked === undefined || !allowed.includes(picked)) {
    throw new UsageError(`${name} must be one of ${allowed.join(", ")}`);
  }
  return picked;
}

export function pickOrder(value: string | undefined): Order {
  return pickOption("--order", value, ["depth", "review"]) as Order;
}

export function pickFormat(
  value: string | undefined,
  allowed: string[],
): string {
  const format = value ?? allowed[0];
  if (format === undefined || !allowed.includes(format)) {
    throw new UsageError(`--format must be one of ${allowed.join(", ")}`);
  }
  return format;
}

// --timeout in milliseconds. setTimeout takes at most 2^31 - 1 ms.
export function parseTimeout(value: string | undefined): number {
  const seconds = Number(value ?? "300");
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 2_147_483) {
    throw new UsageError(
      "--timeout must be a number of seconds between 0 and 2147483",
    );
  }
  return seconds * 1000;
}

export function parseJobs(value: string | undefined): number {
  const jobs = Number(value ?? DEFAULT_JOBS);
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 64) {
    throw new UsageError("--jobs must be a whole number from 1 to 64");
  }
  return jobs;
}

// The path for new is a bundle path, as in propose_document. A path given
// from the current directory (".adaptrace/tasks/x" from the repository)
// would be read as another place in the bundle: when its first directory
// is not in the bundle and it lands elsewhere in the bundle on disk, it is
// refused with the bundle path to give instead.
export async function checkBundlePath(
  root: string,
  arg: string,
): Promise<void> {
  const file = conceptPath(arg);
  if (typeof file !== "string") return;
  // loadBundle does not follow symbolic links to directories, and a file
  // it did not list (a link, a directory) is still taken. A name that
  // differs only in case would be the same entry on macOS and Windows,
  // and the document would be checked under one path and read under
  // another.
  const parts = file.split("/");
  for (let i = 1; i <= parts.length; i++) {
    const part = parts[i - 1] ?? "";
    const names = await readdir(join(root, ...parts.slice(0, i - 1))).catch(
      () => [] as string[],
    );
    if (!names.includes(part)) {
      // macOS may return names in NFD; compare in NFC as well.
      const same = (n: string) => n.normalize("NFC").toLowerCase();
      const other = names.find((n) => same(n) === same(part));
      if (other !== undefined) {
        throw new UsageError(
          `'${file}': '${part}' differs only in case or form from '${other}' in the bundle`,
        );
      }
      break;
    }
    const at = join(root, ...parts.slice(0, i));
    const info = await lstat(at).catch(() => null);
    if (info === null) break;
    if (i === parts.length) {
      throw new UsageError(`'${file}' already exists`);
    }
    if (info.isSymbolicLink()) {
      throw new UsageError(
        `'${file}' is under a symbolic link, which the bundle does not read`,
      );
    }
    if (!info.isDirectory()) {
      throw new UsageError(
        `'${file}' is under '${parts.slice(0, i).join("/")}', a file`,
      );
    }
  }
  const first = parts[0] ?? "";
  if (parts.length < 2 || (await isDirectory(join(root, first)))) return;
  const onDisk = relative(resolve(root), resolve(arg)).split(sep).join("/");
  if (
    onDisk === "" ||
    onDisk === ".." ||
    onDisk.startsWith("../") ||
    isAbsolute(onDisk)
  ) {
    return;
  }
  const meant = onDisk.endsWith(".md") ? onDisk : `${onDisk}.md`;
  if (meant !== file) {
    throw new UsageError(
      `'${arg}' is a bundle path ('${file}'); for the file it names from here, give '${meant}'${isAbsolute(arg) ? "" : `, or '/${file}' to keep it`}`,
    );
  }
}

export const LIST_KEYS = ["tags", "participants"];

// The actor of --by, for a command that records who did it: not guessed.
// `needs` says whom the command asks for.
export function requiredBy(by: string | undefined, needs: string): string {
  if (by === undefined || by.trim() === "") {
    throw new UsageError(`${needs}, such as human:sato`);
  }
  return by;
}

// --set key=value, for new: values are strings, and a key given more than
// once becomes a list. type, title and the dates have their own options.
// A key set to null alone records that there is none (ADR-058, ADR-063),
// except sources: no basis is derived_from=null.
export function parseSet(
  pairs: string[],
  // Keys given with their own options (new): --type, --title and --by.
  own: readonly string[] = [
    "type",
    "title",
    "created",
    "modified",
    "generated",
    "timestamp",
  ],
  // set refuses sources=null itself (planSet), as for MCP's propose_update.
  { keepNullSources = false }: { keepNullSources?: boolean } = {},
): Record<string, unknown> {
  // A Map: a key such as "constructor" must not read Object.prototype.
  const fm = new Map<string, string | string[]>();
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const key = at === -1 ? "" : pair.slice(0, at).trim();
    const value = at === -1 ? "" : pair.slice(at + 1).trim();
    if (key === "" || value === "") {
      throw new UsageError(`--set needs key=value, not '${pair}'`);
    }
    if (own.includes(key)) {
      throw new UsageError(
        `--set cannot give '${key}': use --type, --title or --by`,
      );
    }
    const old = fm.get(key);
    fm.set(
      key,
      old === undefined
        ? value
        : [...(Array.isArray(old) ? old : [old]), value],
    );
  }
  const out: Record<string, unknown> = Object.fromEntries(fm);
  // Keys the schema defines as lists stay lists with one value.
  for (const key of LIST_KEYS) {
    const value = fm.get(key);
    if (typeof value === "string") out[key] = [value];
  }
  // sources is a list of mappings (ADR-058). Each value is a title, such
  // as "RFP v2": what a value names is not guessed. A file for stale to
  // track is written as resource=<path>, and its SHA-256 is recorded with
  // a review (review --files).
  const sources = fm.get("sources");
  if (sources !== undefined) {
    const values = [sources].flat();
    if (!keepNullSources && values.some(isNullText)) {
      throw new UsageError(
        "--set sources=null names no source; to record that there is no basis, give --set derived_from=null",
      );
    }
    out.sources = values.map((v) => ({ title: v }));
  }
  for (const [key, value] of fm) {
    if (key === "sources") continue;
    const values = [value].flat();
    if (values.every(isNullText)) out[key] = null;
    else if (values.some(isNullText)) {
      throw new UsageError(`--set ${key}=null cannot go with other values`);
    }
  }
  return out;
}

export const warn = (m: string) => console.error(`warning: ${m}`);

// The Backlog.md config in --backlog, when the directory is there. The
// default may well be missing; a path given and missing is a slip, so it
// is warned about (ADR-073). A config.yml that cannot be read is warned
// about, and the defaults are used as for a directory without one.
export async function backlogConfig(
  dir: string | undefined,
): Promise<BacklogConfig | undefined> {
  const backlogDir = dir ?? DEFAULT_BACKLOG;
  if (await isDirectory(backlogDir)) {
    return (
      (await readBacklogConfig(backlogDir, warn)) ?? defaultBacklogConfig()
    );
  }
  if (dir !== undefined) {
    warn(
      `--backlog ${dir} is not a directory, so no Backlog.md statuses are used`,
    );
  }
  return undefined;
}

// The state values that mean finished for stale and coverage (ADR-063,
// ADR-073): --done, a comma-separated list, or the defaults, with the
// Backlog.md statuses.
export async function doneStates(
  value: string | undefined,
  dir: string | undefined,
): Promise<FinishedStates> {
  return finishedStates(givenDone(value), await backlogConfig(dir));
}

export function givenDone(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const done = value
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v !== "");
  if (done.length === 0) {
    throw new UsageError("--done needs at least one state value");
  }
  return done;
}

export function llmCommand(value: string | undefined): string | undefined {
  const command = value ?? process.env.ADAPTRACE_LLM;
  return command === undefined || command.trim() === "" ? undefined : command;
}
