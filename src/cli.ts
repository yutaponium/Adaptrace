#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
} from "node:path";
import { parseArgs } from "node:util";
import pkg from "../package.json";
import { assessContext } from "./assess";
import {
  applySync,
  type BacklogConfig,
  type Direction,
  finishedConfig,
  finishedStates,
  loadBacklog,
  loadBacklogConfig,
  nowIso,
  planSync,
  resolveTaskSides,
} from "./backlog";
import { board } from "./board";
import { loadBundle } from "./bundle";
import {
  changedBy,
  conflicts,
  conflictsContext,
  type JudgedPair,
  judgePairs,
  SETTLED_STATES,
} from "./conflicts";
import { coverage, isWorkType } from "./coverage";
import { failsStrict, validateAll } from "./drift";
import { estimate, estimateContext, size } from "./estimate";
import { extract, extractContext, writeDrafts } from "./extract";
import { buildGraph } from "./graph";
import { health } from "./health";
import { lastUpdated } from "./history";
import {
  byReviewOrder,
  findConcept,
  impact,
  type Order,
  stale,
} from "./impact";
import { init } from "./init";
import { ackedDocuments, type LinkOption, planLink, planSettle } from "./link";
import { DEFAULT_COLUMNS, list, realDay, UPDATED } from "./list";
import { assess, DEFAULT_JOBS } from "./llm";
import {
  type Audience,
  buildInvitationPrompt,
  customerView,
  draftInvitation,
  meetingDraft,
  meetingPlan,
} from "./meeting";
import { migrateDates } from "./migrate";
import {
  assessToJson,
  estimateToJson,
  extractToJson,
  formatAssess,
  formatBoard,
  formatConflicts,
  formatCoverage,
  formatEstimate,
  formatExtract,
  formatHealth,
  formatImpact,
  formatIssues,
  formatLinkChange,
  formatList,
  formatMeeting,
  formatNew,
  formatProgress,
  formatStale,
  formatStamp,
  formatSupersede,
  formatSync,
  graphToJson,
  graphToMermaid,
  healthToJson,
  impactToJson,
  linkChangeToJson,
  listToJson,
  progressToJson,
  staleToJson,
  stampToJson,
  supersedeToJson,
  syncToJson,
} from "./output";
import { progress } from "./progress";
import { conceptPath, isNullText, newDocument, proposeFiles } from "./propose";
import { resourceStates } from "./resource";
import { DATETIME, type FinishedStates, LIFECYCLE_STATUSES } from "./schema";
import { planBackfill, planStamp } from "./stamp";
import { planSupersede } from "./supersede";

const DEFAULT_BUNDLE = ".adaptrace";
const DEFAULT_BACKLOG = "backlog";

const USAGE = `Usage: adaptrace <command> [options]

Commands:
  init [bundle]       Create a bundle (index.md, log.md, a folder per type); never overwrites
  validate [bundle]   Check OKF conformance and dependencies (default bundle: ${DEFAULT_BUNDLE}),
                      and dates: documents without generated, content changed without a
                      new generated or verified (by the hash in the record, or
                      in git for a record without one); --strict also checks the
                      recommended keys of each type and fails on warnings
  migrate-dates [bundle]
                      Once, for a bundle dated by git: write each undated document's last
                      commit date into generated, and created (its first commit) and
                      modified (generated, or a later review) where missing (shows the plan;
                      --write applies)
  graph [bundle]      Print the dependency graph
  impact <document>   List documents to review when <document> changes
  assess <document>   Show what changed for each direct dependent of <document>;
                      with --llm, judge whether each needs an update and propose one
  extract <meeting>   Draft decisions, tasks, requirements and risks from meeting notes
                      with --llm (shows them; --write creates the new files)
  estimate [<document>...]
                      What changing the documents would reach: tasks, owners, finished
                      work to reopen, milestones at risk; with --llm, size and effort.
                      Without documents, from what --request names in changes
  stale [bundle]      List documents older than what they depend on, whose files (resource,
                      sources) changed, are missing or have no sha256 recorded, rewritten
                      by Adaptrace with a review request left (review_requested), or past
                      stale_after
  health [bundle]     Suggestions to tidy the dependencies: live documents that depend on
                      deprecated ones, dependencies already reached through others, and
                      documents with no dependency to or from a live one
  progress <request>  For a change request, which documents it reaches are reviewed, can
                      be reviewed now, or wait for others upstream; exits 1 until all are
                      (0 when no document depends on it yet)
  sync [bundle]       Convert Tasks to and from Backlog.md (shows the plan; --write applies)
  board [bundle]      Show Tasks as a kanban board, grouped by state
  meeting <request>...
                      Prepare the meeting that settles change requests: participants, agenda
                      and a Meeting draft (--write creates it at meetings/<date>-<name>.md, with
                      --date and --name); with --llm, the points to
                      decide and an invitation. --audience internal (default) | customer
  conflicts [bundle]  Change requests not yet decided whose changes reach the same documents
                      (they name what they change in changes); with --llm, whether each
                      pair conflicts, duplicates, is compatible or is unclear
  coverage [bundle]   For each Requirement, the live documents that satisfy it and whether
                      the Tasks and Milestones among them are done (uncovered, open,
                      covered); with --milestone, only its scope: what it waits for
                      through depends_on and blocks, followed on through its work, and
                      what that work satisfies
  list [bundle]       A table of documents (a register or a log): --type, --state, --status
                      filter; --columns picks the frontmatter keys; deprecated ones are
                      left out unless --status is given
  new <path>          Draft a new document with --type, --title and --set key=value: shows
                      it, its issues and the recommended keys of its type it lacks;
                      --write creates it (not when it would have errors)
  supersede <old> <new>
                      Replace <old> with <new>: <new> supersedes <old> and takes over what
                      it satisfies, depends on and blocks; <old> becomes deprecated; live
                      documents that point at <old> point at <new> (shows the changes;
                      --write applies them, not when they would have errors)
  stamp <document>... Record that the content was changed (generated) or, with --verified,
                      reviewed with no change of meaning, with the hash of the content as it
                      is now; modified too (shows the changes; --write applies them)
  stamp --backfill [bundle]
                      Add the hash of the content to the latest record of each document
                      without one, where git shows the content did not change after it
                      (shows the changes; --write applies them)
  link <document>     Change the dependencies of <document> with --add and --remove
                      (key=/path): a new dependency gets a review request, or, with
                      --reviewed, a review (verified); removing alone is recorded with
                      verified; a draft gets generated (shows the change; --write applies it)
  settle <document>   Settle the review requests of <document> (--because picks them):
                      remove their entries and record the review with verified, or with
                      generated with --changed (shows the change; --write applies it)
  mcp [bundle]        Run an MCP server over stdio for AI agents (read and propose only)

Options:
  --format <format>   validate, impact, assess, extract, stale, health, sync, migrate-dates,
                      new, supersede, stamp, link, settle: text | json
                      (default text)
                      graph: mermaid | json (default mermaid)
                      board, estimate, progress: text | markdown | json (default text)
                      list: text | markdown | csv | json (default text)
                      conflicts, meeting, coverage: text | markdown | json (default text)
  --backlog <dir>     sync, board, estimate, stale, coverage, mcp: the Backlog.md directory
                      (default ${DEFAULT_BACKLOG})
  --direction <dir>   sync: both | import | export (default both)
  --write             sync: write the changes instead of only showing them
                      extract, meeting, new: create the drafted files
                      migrate-dates: write generated, created and modified into the documents
                      supersede, stamp, link, settle: write the changes
  --verified          stamp: add an entry to verified instead of a new generated
  --backfill          stamp: add the hash to the latest record of documents without one
  --add <key=/path>   link: a dependency to add (depends_on, derived_from, satisfies,
                      blocks, changes); can be given more than once
  --remove <key=/path>
                      link: a dependency to remove; can be given more than once
  --reviewed          link: the person judged that the body still holds under the new
                      dependencies: verified instead of a review request
  --because <doc>     settle: only the requests because of this document (default all)
  --changed           settle: the body was changed in the review: generated, not verified
  --ack <doc>         stamp --verified, link, settle: a dependency that changed after the
                      document, whose change the person reviewed too; without it, a record
                      that would count as a review of such a change is refused
  --resolve <side>    sync: settle conflicts with adaptrace | backlog; or <task>=<side> for
                      one linked task (a bundle path or a Backlog.md id), one side per task
  --strict            validate: also report the recommended keys of each type that live
                      documents (not draft or deprecated) lack, and exit 1 on any
                      warning, not only on errors (except stale-generated-skipped,
                      which is about the clone, broken links in log.md, an
                      occurred_at that is missing or has only a date, and
                      missing-content-hash and unknown-hash-method, checked with git)
  --references        graph: include body links as untyped edges
  --link-base <url>   board, estimate, progress, list, conflicts, meeting, coverage --format markdown: link titles to <url> + path
  --request <doc>     estimate: the change request, given to the LLM as the reason; without
                      documents, the change starts from what it names in changes
  --type <type>       list: only documents of this type (exact match)
                      coverage: the type of the requirements (default Requirement)
                      new: the type of the new document
  --set <key=value>   new: a frontmatter key; a key given more than once becomes a list;
                      key=null records that there is none (no basis: derived_from=null);
                      sources=<value> adds a source with that title (a file to
                      track is a resource, written by hand)
  --body-file <file>  new: the body ('-' reads stdin; default a heading with the title)
  --milestone <doc>   coverage: only the requirements and work in the scope of this Milestone
  --done <states>     coverage, stale, board, estimate: comma-separated state values that
                      mean done, in any case, in place of done, closed, implemented.
                      For Tasks, when config.yml in --backlog lists statuses, the last one
                      is added (as sync writes it and as named) and the ones before it
                      are taken out, with --done too (not when the last converts to
                      nothing)
                      (default done,closed,implemented)
  --state <state>     list: only documents in this state
  --status <status>   list: only documents with this status (draft | stable | deprecated)
  --columns <keys>    list: comma-separated frontmatter keys ("generated.by" reads a nested
                      key; "updated" is the last update) (default type,state,owner,due,updated)
  --sort <key>        list: sort by this column (numbers as numbers, empty values last)
  --audience <who>    meeting: internal (the team, first) | customer (with the customer)
  --settled <states>  conflicts: comma-separated state values that mean a request is decided,
                      in any case (default approved,accepted,rejected,deferred,implemented,
                      closed,done)
  --order <order>     impact, estimate: depth (nearest first) | review (upstream first, so
                      each document is reviewed once, after what it depends on) (default depth)
  --title <title>     init: the title in index.md (default: the current directory's name)
                      new: the title of the new document
                      meeting: the title of the Meeting draft, such as the meeting's name
  --date <day>        meeting: the day the meeting is planned for (needed with --write)
  --name <name>       meeting: the meeting's name in the path, lowercase letters, digits and '-'
                      (needed with --write); a change of day or name is a new draft that
                      supersedes the old one
  --llm <command>     assess, extract, estimate, conflicts, meeting: a command that reads a prompt on
                      stdin and prints a JSON answer (default: $ADAPTRACE_LLM). Nothing is
                      written without --write (extract and meeting), nor drafts
                      that would have errors
  --all               assess: also dependents that are not older than <document>
  --by <actor>        extract, meeting, new: by of created, modified and generated
                      assess: by of modified, and of generated or verified
                      (default adaptrace/<version>)
                      supersede: by of modified, and generated.by of the new document when
                      it has none
                      stamp: by of the record and of modified (needed, except with
                      --backfill: by of modified)
                      link, settle: by of the record and of modified (needed)
  --at <datetime>     supersede: generated.at of the new document and modified.at of each one
                      written, with a UTC offset (default now, in UTC)
                      stamp, link, settle: at of the record and of modified (default now,
                      in UTC)
  --jobs <n>          assess, estimate, conflicts, meeting: LLM calls at a time (default 4; 1 runs
                      them one by one)
  --timeout <sec>     assess, extract, estimate, conflicts, meeting: time limit for each --llm call
                      (default 300)
  --bundle <dir>      The bundle directory (default ${DEFAULT_BUNDLE}). For
                      validate, graph, stale, health and stamp --backfill it can also
                      be given as [bundle]
  -h, --help          Show this help
  -v, --version       Show the version`;

class UsageError extends Error {}

// --at as given, checked, or now in UTC.
function atOption(given: string | undefined): string {
  const at = given ?? nowIso(new Date());
  if (
    !DATETIME.test(at) ||
    !realDay(at) ||
    // No 24:00 or 60 minutes: written as given, it would read as another time.
    !/T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]([01]\d|2[0-3]):?[0-5]\d)$/.test(
      at,
    ) ||
    Number.isNaN(new Date(at).getTime())
  ) {
    throw new UsageError(
      `--at must be a date and time with a UTC offset, such as 2026-11-30T10:00:00+09:00`,
    );
  }
  // Not in the future: a typo there would keep documents stale until that
  // day. A few minutes of clock difference are allowed.
  if (new Date(at).getTime() > Date.now() + 10 * 60 * 1000) {
    throw new UsageError(`--at ${at} is in the future`);
  }
  return at;
}

async function openBundle(dir: string | undefined) {
  const root = dir ?? DEFAULT_BUNDLE;
  const info = await stat(root).catch(() => null);
  if (!info?.isDirectory())
    throw new UsageError(`bundle directory '${root}' not found`);
  return loadBundle(root);
}

async function isDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null))?.isDirectory() ?? false;
}

function pickOption(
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

function pickOrder(value: string | undefined): Order {
  return pickOption("--order", value, ["depth", "review"]) as Order;
}

function pickFormat(value: string | undefined, allowed: string[]): string {
  const format = value ?? allowed[0];
  if (format === undefined || !allowed.includes(format)) {
    throw new UsageError(`--format must be one of ${allowed.join(", ")}`);
  }
  return format;
}

// --timeout in milliseconds. setTimeout takes at most 2^31 - 1 ms.
function parseTimeout(value: string | undefined): number {
  const seconds = Number(value ?? "300");
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 2_147_483) {
    throw new UsageError(
      "--timeout must be a number of seconds between 0 and 2147483",
    );
  }
  return seconds * 1000;
}

// YYYY-MM-DD in the local time zone, for the log.md heading.
function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseJobs(value: string | undefined): number {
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
async function checkBundlePath(root: string, arg: string): Promise<void> {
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

const LIST_KEYS = ["tags", "participants"];

// --set key=value, for new: values are strings, and a key given more than
// once becomes a list. type, title and the dates have their own options.
// A key set to null alone records that there is none (ADR-058, ADR-063),
// except sources: no basis is derived_from=null.
function parseSet(pairs: string[]): Record<string, unknown> {
  // A Map: a key such as "constructor" must not read Object.prototype.
  const fm = new Map<string, string | string[]>();
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    const key = at === -1 ? "" : pair.slice(0, at).trim();
    const value = at === -1 ? "" : pair.slice(at + 1).trim();
    if (key === "" || value === "") {
      throw new UsageError(`--set needs key=value, not '${pair}'`);
    }
    if (
      [
        "type",
        "title",
        "created",
        "modified",
        "generated",
        "timestamp",
      ].includes(key)
    ) {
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
  // track is written as a resource by hand or with propose_update, which
  // also records its SHA-256.
  const sources = fm.get("sources");
  if (sources !== undefined) {
    const values = [sources].flat();
    if (values.some(isNullText)) {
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

const warn = (m: string) => console.error(`warning: ${m}`);

// The Backlog.md config in --backlog, when the directory is there. The
// default may well be missing; a path given and missing is a slip, so it
// is warned about (ADR-073). `load` reads config.yml.
async function backlogConfig(
  dir: string | undefined,
  load: (
    root: string,
  ) => Promise<BacklogConfig | undefined> = loadBacklogConfig,
): Promise<BacklogConfig | undefined> {
  const backlogDir = dir ?? DEFAULT_BACKLOG;
  if (await isDirectory(backlogDir)) return await load(backlogDir);
  if (dir !== undefined) {
    warn(
      `--backlog ${dir} is not a directory, so no Backlog.md statuses are used`,
    );
  }
  return undefined;
}

// The state values that mean finished for stale and coverage (ADR-063,
// ADR-073): --done, a comma-separated list, or the defaults, with the
// Backlog.md statuses; a config.yml that cannot be read is warned about.
async function doneStates(
  value: string | undefined,
  dir: string | undefined,
): Promise<FinishedStates> {
  return finishedStates(
    givenDone(value),
    await backlogConfig(dir, (root) => finishedConfig(root, warn)),
  );
}

function givenDone(value: string | undefined): string[] | undefined {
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

function llmCommand(value: string | undefined): string | undefined {
  const command = value ?? process.env.ADAPTRACE_LLM;
  return command === undefined || command.trim() === "" ? undefined : command;
}

export async function run(args: string[]): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        format: { type: "string" },
        at: { type: "string" },
        date: { type: "string" },
        name: { type: "string" },
        references: { type: "boolean" },
        strict: { type: "boolean" },
        bundle: { type: "string" },
        backlog: { type: "string" },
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
        verified: { type: "boolean" },
        backfill: { type: "boolean" },
        add: { type: "string", multiple: true },
        remove: { type: "string", multiple: true },
        reviewed: { type: "boolean" },
        because: { type: "string", multiple: true },
        changed: { type: "boolean" },
        ack: { type: "string", multiple: true },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
    const [command, dir, ...rest] = positionals;
    if (values.version) {
      console.log(pkg.version);
      return 0;
    }
    if (values.help || command === undefined) {
      console.log(USAGE);
      return 0;
    }
    if (
      rest.length > (command === "supersede" ? 1 : 0) &&
      command !== "estimate" &&
      command !== "meeting" &&
      command !== "stamp"
    ) {
      throw new UsageError(
        `unexpected argument '${rest[command === "supersede" ? 1 : 0]}'`,
      );
    }
    // These take a document (or documents) as their positional; the others
    // take the bundle.
    const takesDocument =
      command === "impact" ||
      command === "assess" ||
      command === "extract" ||
      command === "estimate" ||
      command === "progress" ||
      command === "meeting" ||
      command === "new" ||
      command === "supersede" ||
      command === "stamp" ||
      command === "link" ||
      command === "settle";
    if (!takesDocument && dir !== undefined && values.bundle !== undefined) {
      throw new UsageError(
        "give the bundle either as [bundle] or --bundle, not both",
      );
    }
    const bundleDir = takesDocument ? values.bundle : (values.bundle ?? dir);
    if (command !== "meeting" && values.audience !== undefined) {
      throw new UsageError("--audience is only for meeting");
    }
    if (command !== "conflicts" && values.settled !== undefined) {
      throw new UsageError("--settled is only for conflicts");
    }
    if (command !== "coverage" && values.milestone !== undefined) {
      throw new UsageError("--milestone is only for coverage");
    }
    if (
      command !== "coverage" &&
      command !== "stale" &&
      command !== "board" &&
      command !== "estimate" &&
      values.done !== undefined
    ) {
      throw new UsageError(
        "--done is only for coverage, stale, board and estimate",
      );
    }
    if (
      command !== "list" &&
      command !== "coverage" &&
      command !== "new" &&
      values.type !== undefined
    ) {
      throw new UsageError("--type is only for list, coverage and new");
    }
    if (command !== "new") {
      for (const name of ["set", "body-file"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for new`);
        }
      }
    }
    if (command !== "meeting") {
      for (const name of ["date", "name"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for meeting`);
        }
      }
    }
    if (command !== "validate" && values.strict !== undefined) {
      throw new UsageError("--strict is only for validate");
    }
    if (
      command !== "supersede" &&
      command !== "stamp" &&
      command !== "link" &&
      command !== "settle" &&
      values.at !== undefined
    ) {
      throw new UsageError(
        "--at is only for supersede, stamp, link and settle",
      );
    }
    for (const [name, only] of [
      ["add", ["link"]],
      ["remove", ["link"]],
      ["reviewed", ["link"]],
      ["because", ["settle"]],
      ["changed", ["settle"]],
      ["ack", ["stamp", "link", "settle"]],
    ] as const) {
      if (
        values[name] !== undefined &&
        !(only as readonly string[]).includes(command)
      ) {
        throw new UsageError(`--${name} is only for ${only.join(", ")}`);
      }
    }
    if (values.ack !== undefined && command === "stamp" && !values.verified) {
      throw new UsageError("--ack is for stamp --verified");
    }
    if (command !== "stamp") {
      for (const name of ["verified", "backfill"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for stamp`);
        }
      }
    }
    if (command !== "list") {
      for (const name of ["state", "status", "columns", "sort"] as const) {
        if (values[name] !== undefined) {
          throw new UsageError(`--${name} is only for list`);
        }
      }
    }

    if (command === "validate") {
      const format = pickFormat(values.format, ["text", "json"]);
      const bundle = await openBundle(bundleDir);
      // The structure, then the dates (missing, or not updated with the
      // content), which need git (ADR-029). With --strict, the recommended
      // keys too, and a warning fails (ADR-057).
      const strict = values.strict ?? false;
      const issues = validateAll(bundle, { strict });
      console.log(
        format === "json"
          ? JSON.stringify(issues, null, 2)
          : formatIssues(issues, bundle),
      );
      return issues.some(
        (i) => i.severity === "error" || (strict && failsStrict(i)),
      )
        ? 1
        : 0;
    }
    if (command === "graph") {
      const format = pickFormat(values.format, ["mermaid", "json"]);
      const bundle = await openBundle(bundleDir);
      const graph = buildGraph(bundle);
      const references = values.references ?? false;
      console.log(
        format === "json"
          ? JSON.stringify(graphToJson(bundle, graph, references), null, 2)
          : graphToMermaid(bundle, graph, references),
      );
      return 0;
    }
    if (command === "impact") {
      const format = pickFormat(values.format, ["text", "json"]);
      const order = pickOrder(values.order);
      if (dir === undefined) throw new UsageError("impact needs a document");
      const bundle = await openBundle(bundleDir);
      const target = findConcept(bundle, dir);
      if (target === null) {
        throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
      }
      const report = impact(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        target,
      );
      if (order === "review") report.affected = byReviewOrder(report.affected);
      console.log(
        format === "json"
          ? JSON.stringify(impactToJson(report), null, 2)
          : formatImpact(report, order),
      );
      return 0;
    }
    if (command === "assess") {
      const format = pickFormat(values.format, ["text", "json"]);
      if (dir === undefined) throw new UsageError("assess needs a document");
      const timeout = parseTimeout(values.timeout);
      const jobs = parseJobs(values.jobs);
      const bundle = await openBundle(bundleDir);
      const target = findConcept(bundle, dir);
      if (target === null) {
        throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
      }
      const ctx = await assessContext(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        target,
        { all: values.all ?? false },
      );
      const command = llmCommand(values.llm);
      const assessments =
        command === undefined
          ? null
          : await assess(bundle, ctx, {
              command,
              by: values.by ?? `adaptrace/${pkg.version}`,
              now: nowIso(new Date()),
              timeoutMs: timeout,
              jobs,
            });
      console.log(
        format === "json"
          ? JSON.stringify(assessToJson(ctx, assessments), null, 2)
          : formatAssess(ctx, assessments),
      );
      return assessments?.some(
        (a) => a.judgment === null || (a.error && a.proposal === null),
      )
        ? 1
        : 0;
    }
    if (command === "extract") {
      const format = pickFormat(values.format, ["text", "json"]);
      if (dir === undefined) throw new UsageError("extract needs a meeting");
      const timeout = parseTimeout(values.timeout);
      const llm = llmCommand(values.llm);
      if (llm === undefined) {
        throw new UsageError(
          "extract needs --llm <command> (or ADAPTRACE_LLM); agents can use the MCP tool extract_context",
        );
      }
      const bundle = await openBundle(bundleDir);
      const meeting = findConcept(bundle, dir);
      if (meeting === null) {
        throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
      }
      const outcome = await extract(
        bundle,
        await extractContext(bundle, meeting),
        {
          command: llm,
          by: values.by ?? `adaptrace/${pkg.version}`,
          now: nowIso(new Date()),
          timeoutMs: timeout,
        },
      );
      if (!outcome.ok) {
        console.error(`adaptrace: ${outcome.error}`);
        return 1;
      }
      const write = values.write
        ? await writeDrafts(bundle.root, outcome.result)
        : null;
      console.log(
        format === "json"
          ? JSON.stringify(
              extractToJson(meeting, outcome.result, write),
              null,
              2,
            )
          : formatExtract(meeting, outcome.result, write),
      );
      // Like validate: errors the drafts would bring, links that had to be
      // removed, or files not written.
      const errors = outcome.result.newIssues.some(
        (i) => i.severity === "error",
      );
      const dropped = outcome.result.dropped.length > 0;
      return errors || dropped || (write?.failed.length ?? 0) > 0 ? 1 : 0;
    }
    if (command === "estimate") {
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      const order = pickOrder(values.order);
      if (dir === undefined && values.request === undefined) {
        throw new UsageError(
          "estimate needs the documents the change starts from, or --request with a change request that names them in changes",
        );
      }
      const timeout = parseTimeout(values.timeout);
      const jobs = parseJobs(values.jobs);
      const bundle = await openBundle(bundleDir);
      const find = (arg: string) => {
        const found = findConcept(bundle, arg);
        if (found === null) {
          throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
        }
        return found;
      };
      const request =
        values.request === undefined ? null : find(values.request);
      // Without starting documents, the request's changes (ADR-023).
      const targets =
        dir === undefined && request !== null
          ? changedBy(buildGraph(bundle), request)
          : [...new Set([dir ?? "", ...rest].map(find))];
      if (targets.length === 0) {
        throw new UsageError(
          `${request} names no documents in changes; give the documents the change starts from`,
        );
      }
      const report = estimate(bundle, buildGraph(bundle), targets, {
        request,
        done: finishedStates(
          givenDone(values.done),
          await backlogConfig(values.backlog),
        ),
      });
      if (order === "review") report.items = byReviewOrder(report.items);
      const llm = llmCommand(values.llm);
      const sizes =
        llm === undefined
          ? null
          : await size(await estimateContext(bundle, report), {
              command: llm,
              timeoutMs: timeout,
              jobs,
            });
      console.log(
        format === "json"
          ? JSON.stringify(estimateToJson(report, sizes), null, 2)
          : formatEstimate(
              report,
              sizes,
              format === "markdown",
              values["link-base"],
              order,
            ),
      );
      return sizes?.items.some((i) => i.sizing === null) ? 1 : 0;
    }
    if (command === "progress") {
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      if (dir === undefined) {
        throw new UsageError("progress needs the change request");
      }
      const bundle = await openBundle(bundleDir);
      const request = findConcept(bundle, dir);
      if (request === null) {
        throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
      }
      const report = progress(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        request,
      );
      console.log(
        format === "json"
          ? JSON.stringify(progressToJson(report), null, 2)
          : formatProgress(report, format === "markdown", values["link-base"]),
      );
      return report.done ? 0 : 1;
    }
    if (command === "init") {
      const root = bundleDir ?? DEFAULT_BUNDLE;
      const info = await stat(root).catch(() => null);
      if (info !== null && !info.isDirectory()) {
        throw new UsageError(`'${root}' is not a directory`);
      }
      const result = await init(root, {
        title: values.title ?? basename(resolve(".")),
        today: localDate(new Date()),
      });
      for (const p of result.created) console.log(`created ${join(root, p)}`);
      for (const p of result.skipped) console.log(`exists  ${join(root, p)}`);
      return 0;
    }
    if (command === "migrate-dates") {
      const format = pickFormat(values.format, ["text", "json"]);
      const bundle = await openBundle(bundleDir);
      const plan = migrateDates(bundle);
      const set = proposeFiles(bundle, plan.changes);
      const failed: string[] = [];
      if (values.write) {
        for (const p of set.proposals) {
          try {
            await writeFile(join(bundle.root, p.path), p.content);
            p.written = true;
          } catch (e) {
            failed.push(`${p.path}: ${(e as Error).message}`);
          }
        }
      }
      if (format === "json") {
        console.log(
          JSON.stringify(
            {
              documents: plan.changes.map((c, n) => ({
                path: c.path,
                at: c.at,
                created: c.created,
                modified: c.modified,
                written: set.proposals[n]?.written ?? false,
              })),
              uncommitted: plan.uncommitted,
              unreadable: plan.unreadable,
              timestampOnly: plan.timestampOnly,
              refused: plan.refused,
              failed,
            },
            null,
            2,
          ),
        );
      } else {
        const lines: string[] = [];
        if (plan.nothingMissing) {
          lines.push(
            "Every document already has generated (or timestamp), created and modified.",
          );
        } else if (plan.refused !== null) {
          lines.push(`Nothing written: ${plan.refused}.`);
        } else if (plan.changes.length === 0) {
          lines.push("No document gets a date written.");
        } else {
          lines.push(
            `${plan.changes.length} ${plan.changes.length === 1 ? "document gets" : "documents get"} dates${values.write ? "" : " (not written; --write writes them)"}: generated, the date its last update was taken from until now; created, its first commit unless later than generated; modified, the latest of generated and the entries in verified and review_requested:`,
            "",
          );
          for (const p of set.proposals) {
            lines.push(`${p.path}${p.written ? " (written)" : ""}`);
            if (!values.write)
              lines.push(...p.diff.split("\n").map((l) => `  ${l}`));
          }
        }
        if (plan.uncommitted.length > 0) {
          lines.push(
            "",
            `Not committed, or changed since the last commit, so no date to take (commit them and run again, or write generated by hand): ${plan.uncommitted.join(", ")}`,
          );
        }
        if (plan.unreadable.length > 0) {
          lines.push(
            "",
            `generated is not a mapping with by and a readable at (fix it by hand): ${plan.unreadable.join(", ")}`,
          );
        }
        if (plan.timestampOnly.length > 0) {
          lines.push(
            "",
            `Only the legacy timestamp, so no by for created and modified (write generated: { by, at } by hand, then run again): ${plan.timestampOnly.join(", ")}`,
          );
        }
        for (const f of failed) lines.push(`error: ${f}`);
        console.log(lines.join("\n"));
      }
      return failed.length > 0 || plan.refused !== null ? 1 : 0;
    }
    if (command === "stale") {
      const format = pickFormat(values.format, ["text", "json"]);
      const done = await doneStates(values.done, values.backlog);
      const bundle = await openBundle(bundleDir);
      const report = stale(
        bundle,
        buildGraph(bundle),
        lastUpdated(bundle),
        new Date(),
        resourceStates(bundle),
        done,
      );
      console.log(
        format === "json"
          ? JSON.stringify(staleToJson(report), null, 2)
          : formatStale(report),
      );
      return 0;
    }
    if (command === "health") {
      const format = pickFormat(values.format, ["text", "json"]);
      const bundle = await openBundle(bundleDir);
      const findings = health(bundle, buildGraph(bundle));
      console.log(
        format === "json"
          ? JSON.stringify(healthToJson(findings), null, 2)
          : formatHealth(findings),
      );
      return 0;
    }
    if (command === "sync") {
      const format = pickFormat(values.format, ["text", "json"]);
      const direction = pickOption("--direction", values.direction, [
        "both",
        "import",
        "export",
      ]);
      // --resolve <side> for every conflict, or <task>=<side> for one task
      // (a bundle path or a Backlog.md id); it may be given several times.
      type Side = "adaptrace" | "backlog";
      let resolveAll: Side | undefined;
      const entries: [string, Side][] = [];
      for (const raw of values.resolve ?? []) {
        const value = raw.trim();
        const eq = value.lastIndexOf("=");
        if (eq === -1) {
          const side = pickOption("--resolve", value, [
            "adaptrace",
            "backlog",
          ]) as Side;
          if (resolveAll !== undefined && resolveAll !== side) {
            throw new UsageError("--resolve <side> is given both ways");
          }
          resolveAll = side;
          continue;
        }
        const task = value.slice(0, eq).trim();
        const side = pickOption("--resolve", value.slice(eq + 1).trim(), [
          "adaptrace",
          "backlog",
        ]) as Side;
        if (task === "") throw new UsageError(`--resolve ${value}: no task`);
        entries.push([task, side]);
      }
      const bundle = await openBundle(bundleDir);
      const backlogDir = values.backlog ?? DEFAULT_BACKLOG;
      if (!(await isDirectory(backlogDir))) {
        throw new UsageError(`Backlog.md directory '${backlogDir}' not found`);
      }
      const backlog = await loadBacklog(backlogDir);
      // Each named task must be linked on both sides, with one side only:
      // a typo or a contradiction would otherwise go unnoticed.
      // A path may be written as ./tasks/a.md, /tasks/a.md or with the
      // bundle directory in front (.adaptrace/tasks/a.md).
      const bundlePrefix = `${posix.normalize(bundle.root.split(sep).join("/")).replace(/\/+$/, "")}/`;
      const keyOf = (task: string) => {
        const path = posix.normalize(task.split(sep).join("/"));
        const inBundle = path.startsWith(bundlePrefix)
          ? path.slice(bundlePrefix.length)
          : path;
        return inBundle.replace(/^(\.\/)+/, "").replace(/^\/+/, "");
      };
      const resolveTasks = resolveTaskSides(
        bundle,
        backlog,
        entries.map(([task, side]) => [keyOf(task), side]),
      );
      if (!(resolveTasks instanceof Map)) {
        throw new UsageError(resolveTasks.error);
      }
      const plan = planSync(bundle, backlog, {
        direction: direction as Direction,
        resolve: resolveAll,
        resolveTasks,
        generatedBy: `adaptrace/${pkg.version}`,
      });
      const write = values.write ?? false;
      if (write) await applySync(plan, bundle.root, backlogDir);
      console.log(
        format === "json"
          ? JSON.stringify(syncToJson(plan, write), null, 2)
          : formatSync(plan, write),
      );
      const problems = plan.actions.some((a) =>
        ["conflict", "missing", "unmapped-state", "duplicate-link"].includes(
          a.kind,
        ),
      );
      return problems || plan.errors.length > 0 ? 1 : 0;
    }
    if (command === "board") {
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      const bundle = await openBundle(bundleDir);
      const config = await backlogConfig(values.backlog);
      const columns = board(
        bundle,
        buildGraph(bundle),
        config,
        finishedStates(givenDone(values.done), config).tasks,
      );
      console.log(
        format === "json"
          ? JSON.stringify({ columns }, null, 2)
          : formatBoard(columns, format === "markdown", values["link-base"]),
      );
      return 0;
    }
    if (command === "coverage") {
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      const done = await doneStates(values.done, values.backlog);
      const bundle = await openBundle(bundleDir);
      let milestone: string | undefined;
      if (values.milestone !== undefined) {
        const found = findConcept(bundle, values.milestone);
        if (found === null) {
          throw new UsageError(
            `'${values.milestone}' is not a document in ${bundle.root}`,
          );
        }
        const fm = bundle.concepts.get(found)?.frontmatter;
        if (fm?.type !== "Milestone" || fm.status === "deprecated") {
          throw new UsageError(
            `'${values.milestone}' is not a live Milestone (type: Milestone, not deprecated)`,
          );
        }
        milestone = found;
      }
      const type = values.type?.trim();
      if (type === "") throw new UsageError("--type needs a type");
      if (type !== undefined && isWorkType(type)) {
        throw new UsageError(
          `--type ${type}: Tasks and Milestones are work, not requirements`,
        );
      }
      const report = coverage(bundle, buildGraph(bundle), {
        milestone,
        types: type === undefined ? undefined : [type],
        done,
      });
      console.log(
        format === "json"
          ? JSON.stringify(report, null, 2)
          : formatCoverage(report, format === "markdown", values["link-base"]),
      );
      return 0;
    }
    if (command === "conflicts") {
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      const settled =
        values.settled === undefined
          ? SETTLED_STATES
          : values.settled
              .split(",")
              .map((v) => v.trim())
              .filter((v) => v !== "");
      if (settled.length === 0) {
        throw new UsageError("--settled needs at least one state value");
      }
      const timeout = parseTimeout(values.timeout);
      const jobs = parseJobs(values.jobs);
      const bundle = await openBundle(bundleDir);
      const report = conflicts(bundle, buildGraph(bundle), settled);
      const llm = llmCommand(values.llm);
      const judged =
        llm === undefined || report.pairs.length === 0
          ? llm === undefined
            ? null
            : []
          : await judgePairs(await conflictsContext(bundle, report), {
              command: llm,
              timeoutMs: timeout,
              jobs,
            });
      console.log(
        format === "json"
          ? JSON.stringify(
              {
                ...report,
                pairs: report.pairs.map((p) => {
                  const j = judged?.find((x) => x.a === p.a && x.b === p.b);
                  return j === undefined
                    ? p
                    : {
                        ...p,
                        judgment: j.judgment,
                        ...(j.error ? { error: j.error } : {}),
                      };
                }),
              },
              null,
              2,
            )
          : formatConflicts(
              bundle,
              report,
              format === "markdown",
              values["link-base"],
              judged,
            ),
      );
      return judged?.some((j) => j.judgment === null) ? 1 : 0;
    }
    if (command === "meeting") {
      // --write needs the day planned and a name: the minutes find the
      // draft by meetings/<date>-<name>.md. A tentative name is fine; a
      // change is a new draft that supersedes the old one.
      const meetingDate = values.date;
      const meetingName = values.name;
      if (
        meetingDate !== undefined &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate) || !realDay(meetingDate))
      ) {
        throw new UsageError("--date must be a day, such as 2026-12-02");
      }
      if (
        meetingName !== undefined &&
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meetingName)
      ) {
        throw new UsageError(
          "--name must be lowercase letters, digits and '-', such as a-corp-b-weekly",
        );
      }
      if ((meetingDate === undefined) !== (meetingName === undefined)) {
        throw new UsageError("give --date and --name together");
      }
      if (values.title !== undefined && values.title.trim() === "") {
        throw new UsageError("--title must not be empty");
      }
      if (values.title !== undefined && /[\r\n]/.test(values.title.trim())) {
        throw new UsageError("--title must be one line");
      }
      if (
        values.write &&
        (meetingDate === undefined || meetingName === undefined)
      ) {
        throw new UsageError(
          "meeting --write needs --date (the day planned) and --name (the meeting's name)",
        );
      }
      const format = pickFormat(values.format, ["text", "markdown", "json"]);
      const audience = pickOption("--audience", values.audience, [
        "internal",
        "customer",
      ]) as Audience;
      if (dir === undefined) {
        throw new UsageError("meeting needs the change requests to settle");
      }
      const timeout = parseTimeout(values.timeout);
      const jobs = parseJobs(values.jobs);
      const bundle = await openBundle(bundleDir);
      const requests = [...new Set([dir, ...rest])].map((arg) => {
        const found = findConcept(bundle, arg);
        if (found === null) {
          throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
        }
        return found;
      });
      // The draft's path, if the meeting already has a document there
      // (any case): its real name, from the bundle.
      const takenPath =
        meetingDate !== undefined && meetingName !== undefined
          ? ([...bundle.files].find(
              (f) =>
                f.toLowerCase() ===
                `meetings/${meetingDate}-${meetingName}.md`.toLowerCase(),
            ) ?? null)
          : null;
      const takenMessage =
        takenPath === null
          ? null
          : bundle.concepts.get(takenPath)?.frontmatter.status === "deprecated"
            ? `${takenPath} already exists and is deprecated (replaced); give another --name`
            : `${takenPath} already exists; if it is the same meeting, use it; otherwise give another --date or --name (a moved meeting gets a new draft that supersedes the old one)`;
      const graph = buildGraph(bundle);
      // The full plan is for judging; what is shown, written or given to
      // the LLM for the invitation is the view (ADR-025).
      const plan = meetingPlan(bundle, graph, [...new Set(requests)], audience);
      const view = customerView(plan);
      // A taken path refuses --write: say so before any LLM call, with the
      // plan, in the same shape as the usual output.
      if (values.write && takenMessage !== null) {
        const refused = {
          plan: view,
          // Shown under "Meeting draft" in the text output.
          exists: takenMessage,
          judged: null,
          decide: [],
          invitation: null,
          draft: null,
          writeError: takenMessage,
        };
        if (format === "json") {
          console.log(JSON.stringify(refused, null, 2));
        } else {
          console.log(
            formatMeeting(
              bundle,
              refused,
              format === "markdown",
              values["link-base"],
            ),
          );
          console.error(`adaptrace: ${takenMessage}`);
        }
        return 1;
      }
      const llm = llmCommand(values.llm);
      let judged: JudgedPair[] | null = null;
      let invitation: Awaited<ReturnType<typeof draftInvitation>> | null = null;
      // For the customer, no pair judging: its points come from texts that
      // carry internal analysis. The invitation lists points from the
      // requests alone.
      if (llm !== undefined && audience === "internal") {
        const report = {
          requests: plan.requests.filter((r) => r.targets.length > 0),
          pairs: plan.pairs,
          unlinked: [],
          noChanges: [],
        };
        judged = await judgePairs(await conflictsContext(bundle, report), {
          command: llm,
          timeoutMs: timeout,
          jobs,
        });
      }
      const decide = [
        ...new Set((judged ?? []).flatMap((j) => j.judgment?.decide ?? [])),
      ];
      if (llm !== undefined) {
        // For the customer, no request texts: a body may name internal
        // documents in more ways than can be removed. Titles only.
        const texts: Record<string, string> = {};
        if (audience === "internal") {
          for (const r of view.requests) {
            texts[r.path] = await readFile(join(bundle.root, r.path), "utf8");
          }
        }
        invitation = await draftInvitation(
          buildInvitationPrompt(view, texts, decide),
          { command: llm, timeoutMs: timeout },
        );
      }
      const now = new Date();
      let draft = meetingDraft(view, {
        today: localDate(now),
        by: values.by ?? `adaptrace/${pkg.version}`,
        now: nowIso(now),
        decide,
        date: meetingDate,
        name: meetingName,
        title: values.title?.trim(),
      });
      const taken = new Set([...bundle.files].map((f) => f.toLowerCase()));
      // The same meeting already has a document: not a second one. A
      // meeting moved to another day or renamed gets a new draft, and the
      // old one is replaced with supersede.
      const exists = takenMessage;
      if (meetingDate === undefined || meetingName === undefined) {
        // Never over an existing file, in any case: -2, -3, ...
        for (let n = 2; taken.has(draft.path.toLowerCase()); n++) {
          draft = {
            ...draft,
            path: draft.path.replace(/(-\d+)?\.md$/, `-${n}.md`),
          };
        }
      }
      // No diff against a taken path: the draft would not be written there.
      const proposed =
        exists === null
          ? proposeFiles(bundle, [
              { path: draft.path, before: "", text: draft.text },
            ])
          : undefined;
      // The draft shows every new issue, also those reported on another
      // document (a cycle), as new does; but not to the customer, who must
      // not see internal documents (ADR-025): their own file's only.
      const proposal = proposed?.proposals[0] && {
        ...proposed.proposals[0],
        newIssues:
          audience === "customer"
            ? proposed.proposals[0].newIssues
            : proposed.newIssues,
      };
      // A taken path stopped --write above; a preview only shows it.
      let writeError: string | null = null;
      // As new, supersede and extract: a draft with errors is not written.
      // All new issues, not only those on the draft's own file: a cycle is
      // reported on another document.
      const draftErrors =
        proposed?.newIssues.some((i) => i.severity === "error") ?? false;
      // Errors only on other documents (a cycle through them) are fixed
      // there, not in the draft; the customer is not shown them.
      const ownErrors =
        proposed?.proposals[0]?.newIssues.some((i) => i.severity === "error") ??
        false;
      const elsewhere = draftErrors && !ownErrors;
      const errorNote = elsewhere
        ? `the draft would bring errors on other documents${audience === "customer" ? "; run with --audience internal to see them" : ""}`
        : "the draft would have errors; fix them first";
      if (!values.write && elsewhere && audience === "customer") {
        console.error(`adaptrace: ${errorNote}`);
      }
      if (values.write && proposal && draftErrors) {
        writeError = errorNote;
      } else if (values.write && proposal) {
        const full = join(bundle.root, draft.path);
        try {
          await mkdir(dirname(full), { recursive: true });
          await writeFile(full, draft.text, { flag: "wx" });
          proposal.written = true;
        } catch (e) {
          writeError = (e as Error).message;
        }
      }
      const result = {
        plan: view,
        exists: values.write ? null : exists,
        // Reasons are internal analysis: for the customer, only failures.
        judged: audience === "customer" ? null : judged,
        decide,
        invitation,
        draft: proposal ?? null,
        writeError,
      };
      console.log(
        format === "json"
          ? JSON.stringify(result, null, 2)
          : formatMeeting(
              bundle,
              result,
              format === "markdown",
              values["link-base"],
            ),
      );
      const failed =
        judged?.some((j) => j.judgment === null) ||
        (invitation !== null && invitation.invitation === null) ||
        writeError !== null;
      return failed ? 1 : 0;
    }
    if (command === "new") {
      const format = pickFormat(values.format, ["text", "json"]);
      if (dir === undefined) throw new UsageError("new needs a path");
      const type = values.type;
      if (type === undefined) throw new UsageError("new needs --type");
      const title = values.title;
      if (title === undefined) throw new UsageError("new needs --title");
      const frontmatter = parseSet(values.set ?? []);
      const bodyFile = values["body-file"];
      const raw =
        bodyFile === undefined
          ? undefined
          : bodyFile === "-"
            ? await Bun.stdin.text()
            : await readFile(bodyFile, "utf8").catch(() => {
                throw new UsageError(`cannot read --body-file '${bodyFile}'`);
              });
      // The frontmatter is written with LF and no BOM; so is the body.
      const body = raw?.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      const bundle = await openBundle(bundleDir);
      await checkBundlePath(bundle.root, dir);
      const drafted = newDocument(bundle, {
        path: dir,
        type,
        title,
        frontmatter,
        body,
        by: values.by ?? `adaptrace/${pkg.version}`,
        at: nowIso(new Date()),
      });
      if ("error" in drafted) throw new UsageError(drafted.error);
      const { proposal } = drafted;
      // Errors anywhere the new document causes them: a cycle it closes is
      // reported on another document.
      const errors = proposal.newIssues.some((i) => i.severity === "error");
      let writeError: string | null = null;
      if (values.write && errors) {
        writeError = "the document would have errors";
      } else if (values.write) {
        const full = join(bundle.root, proposal.path);
        // The directories this write would make, deepest first.
        const missing: string[] = [];
        for (let d = dirname(full); !(await isDirectory(d)); d = dirname(d)) {
          missing.push(d);
        }
        try {
          await mkdir(dirname(full), { recursive: true });
          await writeFile(full, proposal.content, { flag: "wx" });
          proposal.written = true;
        } catch (e) {
          writeError = (e as Error).message;
          // Leave no empty directory behind; rmdir keeps one that is not.
          for (const d of missing) await rmdir(d).catch(() => {});
        }
      }
      const result = {
        ...proposal,
        missingRecommended: drafted.missingRecommended,
        writeError,
      };
      console.log(
        format === "json"
          ? JSON.stringify(result, null, 2)
          : formatNew(result, values.write ?? false, errors),
      );
      return errors || writeError !== null ? 1 : 0;
    }
    if (command === "supersede") {
      const format = pickFormat(values.format, ["text", "json"]);
      const newArg = rest[0];
      if (dir === undefined || newArg === undefined) {
        throw new UsageError("supersede needs the old and the new document");
      }
      const bundle = await openBundle(bundleDir);
      const found = (arg: string) => {
        const path = findConcept(bundle, arg);
        if (path === null) {
          throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
        }
        return path;
      };
      // The time written in the new document: --at, so that the preview and
      // the write agree, in the time zone the caller uses; or now in UTC.
      const at = atOption(values.at);
      const oldPath = found(dir);
      const newPath = found(newArg);
      // Only the documents it changes are read.
      const plan = planSupersede(
        bundle,
        oldPath,
        newPath,
        (p) => {
          try {
            return readFileSync(join(bundle.root, p), "utf8");
          } catch (e) {
            throw new UsageError(`cannot read ${p}: ${(e as Error).message}`);
          }
        },
        {
          by: values.by ?? `adaptrace/${pkg.version}`,
          at,
          given: values.at !== undefined,
        },
      );
      if ("error" in plan) throw new UsageError(plan.error);
      const set = proposeFiles(bundle, plan.changes);
      const errors = set.newIssues.some((i) => i.severity === "error");
      const written: string[] = [];
      let writeError: string | null = null;
      if (values.write && errors) {
        writeError = "the changes would have errors";
      } else if (values.write) {
        for (const c of plan.changes) {
          try {
            await writeFile(join(bundle.root, c.path), c.text);
            written.push(c.path);
          } catch (e) {
            writeError = `${c.path}: ${(e as Error).message}`;
            break;
          }
        }
      }
      const result = {
        plan,
        diffs: set.proposals.map((p) => p.diff),
        newIssues: set.newIssues,
        errors,
        written,
        writeError,
      };
      console.log(
        format === "json"
          ? JSON.stringify(supersedeToJson(result), null, 2)
          : formatSupersede(result, values.write ?? false, errors),
      );
      return errors || writeError !== null ? 1 : 0;
    }
    if (command === "stamp") {
      const format = pickFormat(values.format, ["text", "json"]);
      const backfill = values.backfill ?? false;
      const docs = dir === undefined ? [] : [dir, ...rest];
      // With --backfill, the one positional is the bundle, as validate's.
      if (
        backfill &&
        (docs.length > 1 || (docs.length === 1 && values.bundle !== undefined))
      ) {
        throw new UsageError(
          "stamp --backfill takes the bundle as [bundle] or --bundle, and no document",
        );
      }
      const stampRoot = backfill && docs.length === 1 ? dir : bundleDir;
      if (backfill && values.verified) {
        throw new UsageError("give --backfill or --verified, not both");
      }
      if (!backfill && docs.length === 0) {
        throw new UsageError("stamp needs a document, or --backfill");
      }
      // The person who changed or reviewed the content: not guessed.
      if (!backfill && (values.by === undefined || values.by.trim() === "")) {
        throw new UsageError(
          "stamp needs --by: who changed or reviewed the content, such as human:sato",
        );
      }
      const at = atOption(values.at);
      const bundle = await openBundle(stampRoot);
      const read = (p: string) => {
        try {
          return readFileSync(join(bundle.root, p), "utf8");
        } catch (e) {
          throw new UsageError(`cannot read ${p}: ${(e as Error).message}`);
        }
      };
      if (values.by !== undefined && values.by.trim() === "") {
        throw new UsageError("--by must not be empty");
      }
      const by = values.by ?? `adaptrace/${pkg.version}`;
      const plan = backfill
        ? planBackfill(bundle, read, { by, at })
        : planStamp(
            bundle,
            docs.map((arg) => {
              const path = findConcept(bundle, arg);
              if (path === null) {
                throw new UsageError(
                  `'${arg}' is not a document in ${bundle.root}`,
                );
              }
              return path;
            }),
            read,
            { by, at },
            {
              verified: values.verified ?? false,
              given: values.at !== undefined,
              ack: (() => {
                const acked = ackedDocuments(bundle, values.ack ?? []);
                if ("error" in acked) throw new UsageError(acked.error);
                return acked;
              })(),
            },
          );
      if ("error" in plan) throw new UsageError(plan.error);
      const set = proposeFiles(bundle, plan.changes);
      const errors = set.newIssues.some((i) => i.severity === "error");
      const written: string[] = [];
      let writeError: string | null = null;
      if (values.write && errors) {
        writeError = "the changes would have errors";
      } else if (values.write) {
        for (const c of plan.changes) {
          try {
            await writeFile(join(bundle.root, c.path), c.text);
            written.push(c.path);
          } catch (e) {
            writeError = `${c.path}: ${(e as Error).message}`;
            break;
          }
        }
      }
      const result = {
        plan,
        backfill,
        diffs: set.proposals.map((p) => p.diff),
        newIssues: set.newIssues,
        errors,
        written,
        writeError,
      };
      console.log(
        format === "json"
          ? JSON.stringify(stampToJson(result), null, 2)
          : formatStamp(result, values.write ?? false, errors),
      );
      return errors || writeError !== null ? 1 : 0;
    }
    if (command === "link" || command === "settle") {
      const format = pickFormat(values.format, ["text", "json"]);
      if (dir === undefined) {
        throw new UsageError(`${command} needs a document`);
      }
      if (values.by === undefined || values.by.trim() === "") {
        throw new UsageError(
          `${command} needs --by: who changed or reviewed it, such as human:sato`,
        );
      }
      const at = atOption(values.at);
      const bundle = await openBundle(bundleDir);
      const path = findConcept(bundle, dir);
      if (path === null) {
        throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
      }
      const read = (p: string) => {
        try {
          return readFileSync(join(bundle.root, p), "utf8");
        } catch (e) {
          throw new UsageError(`cannot read ${p}: ${(e as Error).message}`);
        }
      };
      const pairs = (name: string, list: string[] = []): LinkOption[] =>
        list.map((v) => {
          const i = v.indexOf("=");
          if (i <= 0 || i === v.length - 1) {
            throw new UsageError(`--${name} takes key=/path, not '${v}'`);
          }
          return { key: v.slice(0, i).trim(), value: v.slice(i + 1).trim() };
        });
      const stamp = { by: values.by, at };
      const given = values.at !== undefined;
      const change =
        command === "link"
          ? planLink(
              bundle,
              path,
              pairs("add", values.add),
              pairs("remove", values.remove),
              read,
              stamp,
              { reviewed: values.reviewed ?? false, ack: values.ack, given },
            )
          : planSettle(bundle, path, values.because ?? [], read, stamp, {
              changed: values.changed ?? false,
              ack: values.ack,
              given,
            });
      if ("error" in change) throw new UsageError(change.error);
      const set = proposeFiles(bundle, [change]);
      const errors = set.newIssues.some((i) => i.severity === "error");
      let written = false;
      let writeError: string | null = null;
      if (values.write && errors) {
        writeError = "the change would have errors";
      } else if (values.write) {
        try {
          await writeFile(join(bundle.root, change.path), change.text);
          written = true;
        } catch (e) {
          writeError = `${change.path}: ${(e as Error).message}`;
        }
      }
      const result = {
        command,
        change,
        diff: set.proposals[0]?.diff ?? "",
        newIssues: set.newIssues,
        errors,
        written,
        writeError,
      } as const;
      console.log(
        format === "json"
          ? JSON.stringify(linkChangeToJson(result), null, 2)
          : formatLinkChange(result, values.write ?? false),
      );
      return errors || writeError !== null ? 1 : 0;
    }
    if (command === "list") {
      const format = pickFormat(values.format, [
        "text",
        "markdown",
        "csv",
        "json",
      ]);
      const columns =
        values.columns === undefined
          ? undefined
          : values.columns.split(",").map((c) => c.trim());
      if (columns?.some((c) => c === "")) {
        throw new UsageError("--columns needs comma-separated keys");
      }
      const fixed = columns?.find((c) => c === "path" || c === "title");
      if (fixed !== undefined) {
        throw new UsageError(`--columns: '${fixed}' is always shown`);
      }
      const twice = columns?.find((c, i) => columns.indexOf(c) !== i);
      if (twice !== undefined) {
        throw new UsageError(`--columns: '${twice}' is given twice`);
      }
      const sort = values.sort?.trim();
      if (sort === "") throw new UsageError("--sort needs a key");
      if (values.status !== undefined) {
        pickOption("--status", values.status, [...LIFECYCLE_STATUSES]);
      }
      const bundle = await openBundle(bundleDir);
      // Git is read only when the last update is shown or sorted on.
      const needsUpdated =
        sort === UPDATED || (columns ?? DEFAULT_COLUMNS).includes(UPDATED);
      const report = list(
        bundle,
        needsUpdated ? lastUpdated(bundle) : new Map(),
        {
          type: values.type,
          state: values.state,
          status: values.status,
          columns,
          sort,
        },
      );
      if (
        sort !== undefined &&
        !["path", "title", UPDATED].includes(sort) &&
        report.rows.length > 0 &&
        !report.rows.some((r) => r.sortKeyFound)
      ) {
        console.error(
          `adaptrace: warning: no document has a value for --sort ${sort}`,
        );
      }
      if (format === "csv") {
        // Every line ends with CRLF, the last one too (RFC 4180): console.log
        // adds the LF. Not process.stdout.write, which a pipe may not take
        // in full before the process exits. The BOM lets spreadsheets (Excel
        // in Japanese in particular) read UTF-8.
        console.log(`\uFEFF${formatList(report, "csv")}\r`);
        return 0;
      }
      console.log(
        format === "json"
          ? JSON.stringify(listToJson(report), null, 2)
          : formatList(
              report,
              format as "text" | "markdown",
              values["link-base"],
            ),
      );
      return 0;
    }
    if (command === "mcp") {
      // Starts without the bundle: the plugin runs it in every project, and
      // the tools report a missing bundle (ADR-060).
      const bundle = bundleDir ?? DEFAULT_BUNDLE;
      const { serve } = await import("./mcp");
      await serve({ bundle, backlog: values.backlog ?? DEFAULT_BACKLOG });
      return 0;
    }
    throw new UsageError(`unknown command '${command}'`);
  } catch (e) {
    if (
      e instanceof UsageError ||
      (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")
    ) {
      console.error(`adaptrace: ${(e as Error).message}\n\n${USAGE}`);
      return 2;
    }
    throw e;
  }
}

if (import.meta.main) {
  process.exit(await run(process.argv.slice(2)));
}
