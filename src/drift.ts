// Checks on dates that validate adds to the structural ones (ADR-029):
// documents with no date, and content changed without a new date. git is
// read only here, in migrate-dates and in assess, never for the last update
// itself.
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { type Bundle, type Concept, findLine, SKIPPED_DIRS } from "./bundle";
import { DELIMITER, type Frontmatter, parseDocument } from "./frontmatter";
import {
  type ContentHash,
  changedSides,
  conceptHash,
  recordHash,
  sameHash,
} from "./hash";
import { git, hasContentDate, reviewRequests, verifiedRange } from "./history";
import { missingRecommended } from "./propose";
import {
  DATETIME,
  DEPENDENCY_KEY_NAMES,
  RELINKED_KEYS,
  RESERVED_FILENAMES,
  writtenNullKeys,
} from "./schema";
import {
  bodyText,
  CONTENT_KEYS,
  contentKeysChanged,
  targetNames,
} from "./stamps";
import { DATE_ONLY_OCCURRED_AT, type Issue, validate } from "./validate";

// Documents with no date for their content (a readable generated.at or
// timestamp). impact, stale and progress cannot compare them, or, with only
// verified, use the first review for the content. migrate-dates writes one.
export function missingDateIssues(bundle: Bundle): Issue[] {
  return (
    [...bundle.concepts.values()]
      // Not when validate already warns about generated (invalid-generated,
      // or invalid-datetime for an at it cannot read): a person fixes those.
      .filter((c) => !hasContentDate(c) && !generatedWarned(c))
      .map((c) => ({
        severity: "warning" as const,
        code: "missing-generated",
        file: c.path,
        line: 1,
        message:
          "no readable 'generated.at' with the date of the content, so it cannot be compared (for a bundle dated by git, run 'adaptrace migrate-dates' once)",
      }))
  );
}

// Whether validate warns about this document's generated already.
function generatedWarned(concept: Concept): boolean {
  const g = concept.frontmatter.generated as Record<string, unknown> | null;
  if (g === undefined) return false;
  if (g === null || typeof g !== "object" || typeof g.by !== "string") {
    return true;
  }
  // An at that the last update cannot read: the regex, then a real date.
  return (
    g.at !== undefined &&
    !(
      typeof g.at === "string" &&
      DATETIME.test(g.at) &&
      !Number.isNaN(new Date(g.at).getTime())
    )
  );
}

// What a version records: each date on its own, so moving any one forward
// counts, even below another (a generated.at newer than before but older
// than a verified.at).
function recorded(text: string): number[] {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return [];
  const fm = parsed.frontmatter;
  const at = (v: unknown) => {
    if (typeof v !== "string" || !DATETIME.test(v)) return Number.NaN;
    return new Date(v).getTime();
  };
  const g = fm.generated as Record<string, unknown> | null | undefined;
  const content = Math.max(
    ...[at(g?.at), at(fm.timestamp)].filter((d) => !Number.isNaN(d)),
    Number.NEGATIVE_INFINITY,
  );
  // A review older than the content is no review of it.
  const latest =
    verifiedRange({ frontmatter: fm } as Concept)?.latest.at.getTime() ??
    Number.NaN;
  const verified = latest >= content ? latest : Number.NaN;
  return [at(g?.at), at(fm.timestamp), verified];
}

// The body of a version: what follows the frontmatter. Compared as text,
// so git's diff settings (context, drivers) do not matter.
function body(text: string): string {
  const parsed = parseDocument(text);
  if (parsed.ok) return parsed.body;
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  return end === -1 ? text : lines.slice(end + 1).join("\n");
}

// What a change from one version to the next does: which parts of the
// content changed (ADR-063: the body, the title, a dependency key,
// sources), and whether a date was recorded (one of them moved forward). A
// new by, a reformatted block or a removed entry is no record. Nor is a
// review request (ADR-066): nobody checked the content, and it must not
// hide a content change before it or with it. The rewrite it records is
// left out instead: a dependency key changed only as supersede relinks it
// (see relinkOnly). `path` is the document's bundle path in `after`, and
// `beforePath` the one it had in `before`; null for a version outside the
// bundle, whose relative dependencies cannot be resolved as the bundle
// does, so only the other parts are compared.
function classify(
  before: string,
  after: string,
  path: string | null,
  beforePath: string | null,
  superseded: (target: string) => Set<string>,
): { changed: string[]; record: boolean } {
  const was = recorded(before);
  const now = recorded(after);
  const record = now.some(
    (d, i) =>
      !Number.isNaN(d) &&
      (Number.isNaN(was[i] ?? Number.NaN) || d > (was[i] ?? 0)),
  );
  const changed: string[] = [];
  if (bodyText(body(before)) !== bodyText(body(after))) changed.push("body");
  const a = parseDocument(before);
  const b = parseDocument(after);
  // A frontmatter that cannot be read: validate reports it, and only the
  // body is compared.
  if (a.ok && b.ok) {
    for (const key of CONTENT_KEYS) {
      const dependency = (DEPENDENCY_KEY_NAMES as readonly string[]).includes(
        key,
      );
      // Other keys are not resolved from the path.
      const here = path ?? beforePath ?? "";
      if (dependency && (path === null || beforePath === null)) continue;
      if (
        !contentKeysChanged(
          a.frontmatter,
          b.frontmatter,
          path ?? here,
          [key],
          beforePath ?? here,
        )
      ) {
        continue;
      }
      // Only the keys supersede relinks: changes and supersedes it leaves
      // as they are.
      if (
        (RELINKED_KEYS as readonly string[]).includes(key) &&
        relinkOnly(
          targetNames(a.frontmatter?.[key], beforePath ?? here),
          targetNames(b.frontmatter?.[key], here),
          b.frontmatter,
          here,
          superseded,
        )
      ) {
        continue;
      }
      changed.push(key);
    }
  }
  return { changed, record };
}

// Whether a dependency key changed only as supersede relinks it (ADR-065,
// ADR-066, ADR-069): the version after has supersede's review requests
// because of documents among the targets after, each target added is one
// of them, and each target removed is one they supersede (directly or
// through the documents they supersede, as the bundle has them now). A second
// supersede onto the same B adds no request, so the request may be there
// already. supersede always removes the document it replaces, so a change
// that removes none is no relinking. Any other change of the key counts,
// even with a request there.
function relinkOnly(
  before: string[] | null,
  after: string[] | null,
  fm: Frontmatter | null,
  path: string,
  superseded: (target: string) => Set<string>,
): boolean {
  if (before === null || after === null) return false;
  const added = after.filter((t) => !before.includes(t));
  const removed = before.filter((t) => !after.includes(t));
  // Every request supersede left, together: two relinkings of the key in
  // one change (two supersedes, not committed in between) are explained
  // by their two requests.
  const because = new Set<string>();
  for (const r of reviewRequests({ frontmatter: fm ?? {} })) {
    if (r.by !== SUPERSEDE_BY || r.because === null) continue;
    const target = targetNames(r.because, path)?.[0];
    if (target !== undefined && after.includes(target)) because.add(target);
  }
  const replaced = new Set<string>();
  for (const b of because) for (const t of superseded(b)) replaced.add(t);
  return (
    removed.length > 0 &&
    added.every((t) => because.has(t)) &&
    removed.every((t) => replaced.has(t))
  );
}

// The by of the review requests supersede writes.
const SUPERSEDE_BY = "adaptrace/supersede";

// The documents `target` (`/path` without .md) supersedes, directly or
// through the documents it supersedes, as `supersedesOf` reads them (the
// supersedes of a document, resolved, or null when it is not there).
function supersedeChain(
  supersedesOf: (target: string) => string[] | null,
): (target: string) => Set<string> {
  const cache = new Map<string, Set<string>>();
  return (target) => {
    const known = cache.get(target);
    if (known !== undefined) return known;
    const out = new Set<string>();
    const queue = [target];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      for (const t of supersedesOf(current) ?? []) {
        if (t === target || out.has(t)) continue;
        out.add(t);
        queue.push(t);
      }
    }
    cache.set(target, out);
    return out;
  };
}

// As the bundle has them now.
function supersededIn(bundle: Bundle): (target: string) => Set<string> {
  return supersedeChain((target) => {
    const concept = bundle.concepts.get(`${target.slice(1)}.md`);
    return concept === undefined
      ? null
      : targetNames(concept.frontmatter.supersedes, concept.path);
  });
}

// As commit `rev` had them: a document superseded then and moved since
// is still found under the path it had (ADR-069).
function supersededAt(
  bundle: Bundle,
  rev: string,
  prefix: string,
): (target: string) => Set<string> {
  return supersedeChain((target) => {
    const text = git(bundle.root, [
      "show",
      `${rev}:${prefix}${target.slice(1)}.md`,
    ]);
    if (text === null) return null;
    const parsed = parseDocument(text);
    if (!parsed.ok || parsed.frontmatter === null) return null;
    return targetNames(parsed.frontmatter.supersedes, `${target.slice(1)}.md`);
  });
}

// How far back to look for a content change after the last record.
const MAX_COMMITS = 50;

function hasRecord(concept: Concept): boolean {
  const fm = concept.frontmatter;
  return (
    fm.generated !== undefined ||
    fm.timestamp !== undefined ||
    fm.verified !== undefined
  );
}

// The documents of HEAD (paths from the repository's root) deleted or
// moved away in the working tree or the index, not committed yet, with
// their blobs. A move shows as one of these and a document at a path HEAD
// does not have, whether git mv, mv or git add made it.
function uncommittedMoves(bundle: Bundle, prefix: string): Map<string, string> {
  const out = new Map<string, string>();
  const deleted = git(bundle.root, [
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=D",
    "HEAD",
    "--",
  ]);
  for (const path of (deleted ?? "").split("\n")) {
    if (!path.startsWith(prefix) || !path.endsWith(".md")) continue;
    // index.md and log.md are no documents of the bundle.
    if (
      (RESERVED_FILENAMES as readonly string[]).includes(posix.basename(path))
    ) {
      continue;
    }
    // Only what the bundle reads as a document: not under .git or
    // node_modules, and with a frontmatter.
    if (path.split("/").some((part) => SKIPPED_DIRS.has(part))) continue;
    // Still in the working tree (git rm --cached): not deleted.
    if (existsSync(join(bundle.root, path.slice(prefix.length)))) continue;
    const text = git(bundle.root, ["show", `HEAD:${path}`]);
    if (text === null) continue;
    const parsed = parseDocument(text);
    if (!parsed.ok || parsed.frontmatter === null) continue;
    const blob = git(bundle.root, ["rev-parse", `HEAD:${path}`])?.trim();
    if (blob) out.set(path, blob);
  }
  return out;
}

// The path in HEAD (from the repository's root) that the document at
// `file` (bundle path) was moved from without a commit: one of `moves`
// with the same content, as git stores it. Null for none: a document much
// like a deleted one, but not the same, is no move.
function movedFrom(
  bundle: Bundle,
  file: string,
  prefix: string,
  moves: Map<string, string>,
): string | null {
  if (moves.size === 0) return null;
  if (git(bundle.root, ["cat-file", "-e", `HEAD:./${file}`]) !== null) {
    return null;
  }
  const blob = git(bundle.root, ["hash-object", "--", file])?.trim();
  for (const [path, b] of moves) {
    if (b === blob && path !== `${prefix}${file}`) return path;
  }
  return null;
}

// The latest records of a document: the entries of generated and verified
// (and the legacy timestamp, which has no hash) with the latest at. More
// than one when they share it.
export function latestRecords(fm: Frontmatter): unknown[] {
  const at = (v: unknown) =>
    typeof v === "string" && DATETIME.test(v)
      ? new Date(v).getTime()
      : Number.NaN;
  const entries: { at: number; entry: unknown }[] = [];
  const g = fm.generated;
  if (g !== null && typeof g === "object" && !Array.isArray(g)) {
    entries.push({ at: at((g as Record<string, unknown>).at), entry: g });
  }
  if (fm.timestamp !== undefined) {
    entries.push({ at: at(fm.timestamp), entry: fm.timestamp });
  }
  const v = fm.verified;
  for (const e of Array.isArray(v) ? v : v === undefined ? [] : [v]) {
    if (e !== null && typeof e === "object") {
      entries.push({ at: at((e as Record<string, unknown>).at), entry: e });
    }
  }
  const dated = entries.filter((e) => !Number.isNaN(e.at));
  const latest = Math.max(...dated.map((e) => e.at));
  return dated.filter((e) => e.at === latest).map((e) => e.entry);
}

// `stamp` for a new record of a document: one second after its latest
// record when that is not earlier (a record given a later --at, or a
// clock a little ahead elsewhere), so the new record is the only latest
// one and its hash is the one compared. Only within the 10 minutes --at
// allows ahead: a date further on is a mistake, fixed by hand, and the
// stamp stays now rather than carry it on.
// How far ahead of the clock a date may be: another machine's clock.
export const CLOCK_AHEAD_MS = 10 * 60 * 1000;

export function notBeforeLatest<T extends { at: string }>(
  stamp: T,
  doc: Frontmatter | string | null,
): T {
  const fm =
    typeof doc === "string"
      ? (() => {
          const p = parseDocument(doc);
          return p.ok ? p.frontmatter : null;
        })()
      : doc;
  if (fm === null) return stamp;
  const at = latestRecords(fm)
    .map((e) =>
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : e,
    )
    .find((v): v is string => typeof v === "string" && DATETIME.test(v));
  if (at === undefined) return stamp;
  const latest = new Date(at).getTime();
  if (
    latest < new Date(stamp.at).getTime() ||
    latest > Date.now() + CLOCK_AHEAD_MS
  ) {
    return stamp;
  }
  return {
    ...stamp,
    at: new Date(latest + 1000).toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
}

// The hash check of one document (ADR-064, ADR-070). Null when the hash
// cannot settle it and the git check is used: no latest record has a hash
// this version reads, or the content differs from it while a review
// request written before hashes (without one) may explain the change.
// Otherwise the sides changed since the latest record, empty when none:
// the content is the latest record's, or a review request's (Adaptrace
// rewrote it, and nobody changed it since).
export function hashDrift(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): ("frontmatter" | "body")[] | null {
  const recorded: ContentHash[] = [];
  // A latest record without a hash this version reads, beside one with:
  // the content may be what that one recorded, which git can tell.
  let unread = false;
  for (const entry of latestRecords(concept.frontmatter)) {
    const r = recordHash(entry);
    if (r.kind === "hash") recorded.push(r.hash);
    else unread = true;
  }
  const first = recorded[0];
  if (first === undefined) return null;
  const now = conceptHash(concept);
  if (recorded.some((h) => sameHash(h, now))) return [];
  const requests = concept.frontmatter.review_requested;
  let unhashed = unread;
  for (const entry of Array.isArray(requests) ? requests : []) {
    const r = recordHash(entry);
    if (r.kind === "hash" && sameHash(r.hash, now)) return [];
    if (r.kind !== "hash") unhashed = true;
  }
  if (unhashed) return null;
  // The sides changed since the nearest record: against a request, a
  // rewrite by supersede is not reported as a change of the frontmatter.
  let fewest = changedSides(first, now);
  for (const entry of Array.isArray(requests) ? requests : []) {
    const r = recordHash(entry);
    if (r.kind !== "hash") continue;
    const sides = changedSides(r.hash, now);
    if (sides.length < fewest.length) fewest = sides;
  }
  for (const h of recorded) {
    const sides = changedSides(h, now);
    if (sides.length < fewest.length) fewest = sides;
  }
  return fewest;
}

// What to do about a content changed without a record, by the side that
// changed (ADR-078): the frontmatter is changed with commands, and a body
// edited by hand is recorded.
// Without a hash (`hashed` false), only stamp records it: set and review
// need a hash in the record to tell what changed.
// `committed`: the change is in a commit, so undoing it by hand is one
// more change without a record.
function recordAdvice(
  frontmatter: boolean,
  body: boolean,
  hashed = true,
  committed = false,
): string {
  if (!hashed) {
    return frontmatter
      ? `record it with adaptrace stamp (generated); set (for title or sources) and review need the hashes in the record and the review requests first${committed ? ", and undoing the change by hand would be one more change without a record" : ", or undo the change before committing it"}`
      : "record it with adaptrace stamp (--verified when it was only wording)";
  }
  const advice: string[] = [];
  if (frontmatter) {
    advice.push(
      "the frontmatter is changed with commands: undo the change and make it with adaptrace set (title, sources; a source with a resource or url is recorded with stamp), adaptrace link (dependency keys) or adaptrace supersede (supersedes), or record it with adaptrace stamp (generated)",
    );
  }
  if (body) {
    advice.push(
      "record the body edited by hand with adaptrace review (--meaning-changed when the meaning changed) or adaptrace stamp (--verified when it was only wording)",
    );
  }
  // The frontmatter first: review refuses while it changed without a record.
  return advice.join("; then ");
}

// One issue per document whose content changed after its last record. A
// document whose latest record has a hash is checked by it (hashDrift);
// the others by git (gitDriftIssues).
export function driftIssues(
  bundle: Bundle,
  only?: readonly Concept[],
  // Filled with the documents checked by git whose history did not settle
  // it: not in HEAD, or no record within the commits read (backfill).
  unsure?: Set<string>,
): Issue[] {
  const issues: Issue[] = [];
  const byGit: Concept[] = [];
  for (const concept of only ?? bundle.concepts.values()) {
    // A document without any record is reported as missing-generated.
    if (!hasRecord(concept)) continue;
    const sides = hashDrift(concept);
    if (sides === null) {
      byGit.push(concept);
      continue;
    }
    if (sides.length === 0) continue;
    issues.push({
      severity: "warning",
      code: "stale-generated",
      file: concept.path,
      line: 1,
      message: `the content (${sides.map((s) => (s === "frontmatter" ? "frontmatter: title, dependency keys or sources" : s)).join("; ")}) changed after the last record (its sha256) without a new generated or verified: ${recordAdvice(sides.includes("frontmatter"), sides.includes("body"))}; with MCP, ${sides.includes("frontmatter") ? "propose_stamp" : "propose_review (meaningChanged when the meaning changed) or propose_stamp"}; a generated or verified written by hand keeps the old sha256`,
    });
  }
  return [...issues, ...gitDriftIssues(bundle, byGit, unsure)];
}

// One issue per document whose content changed after its last record: walking
// back from the working tree through the commits that touched it, newest
// first, until a change that recorded a newer date. Empty outside git and
// before the first commit. In a shallow clone, where a commit's parent may
// be missing, one note says the check was not made. `only` is the
// documents to check.
function gitDriftIssues(
  bundle: Bundle,
  only: readonly Concept[],
  unsure?: Set<string>,
): Issue[] {
  const issues: Issue[] = [];
  if (only.length === 0) return issues;
  if (git(bundle.root, ["rev-parse", "--git-dir"]) === null) return issues;
  if (git(bundle.root, ["rev-parse", "--verify", "-q", "HEAD"]) === null) {
    return issues;
  }
  const shallow =
    git(bundle.root, ["rev-parse", "--is-shallow-repository"])?.trim() ===
    "true";
  if (shallow) {
    return [
      {
        severity: "warning",
        code: "stale-generated-skipped",
        file: ".",
        message:
          "a shallow clone, so content changed without a new generated is not checked (in CI, check out with fetch-depth: 0)",
      },
    ];
  }
  // Documents git could not read: reported, not taken as fine.
  const failed: string[] = [];
  const superseded = supersededIn(bundle);
  // The bundle's place in the repository, to turn the paths git gives
  // (from the repository's root) into bundle paths.
  const prefix = git(bundle.root, ["rev-parse", "--show-prefix"])?.trim() ?? "";
  // A bundle path for a path from the repository's root; null outside it.
  const inBundle = (p: string) =>
    p.startsWith(prefix) ? p.slice(prefix.length) : null;
  const moves = uncommittedMoves(bundle, prefix);
  for (const concept of only) {
    const file = concept.path;
    let where: string | null = null;
    let what: string[] = [];
    let settled = false;
    // The working tree against HEAD, when git says it changed (git's
    // filters, such as ident, make the raw file differ from the blob).
    // Where it is in HEAD, from the repository's root: moved since without
    // a commit, the path it had there (an exact move only).
    const headPath =
      movedFrom(bundle, file, prefix, moves) ?? `${prefix}${file}`;
    const head = git(bundle.root, ["show", `HEAD:${headPath}`]);
    const dirty =
      headPath !== `${prefix}${file}` ||
      git(bundle.root, ["diff", "--quiet", "HEAD", "--", file]) === null;
    if (head !== null && dirty) {
      const now = readFileSync(join(bundle.root, file), "utf8");
      const c = classify(head, now, file, inBundle(headPath), superseded);
      if (c.record) settled = true;
      else if (c.changed.length > 0) {
        where = "uncommitted changes";
        what = c.changed;
      }
    }
    // Not in HEAD: no history to read (a new document, not committed).
    if (!settled && where === null && head === null) unsure?.add(file);
    if (!settled && where === null && head !== null) {
      // Following renames: each commit names the path it had then, and the
      // path before it for a rename.
      const log = git(bundle.root, [
        "log",
        `-${MAX_COMMITS}`,
        "--follow",
        "--first-parent",
        "--name-status",
        "--format=%x00%H %P",
        "--",
        // From the bundle's root, where git runs: pathspecs are literal.
        posix.relative(prefix.replace(/\/$/, ""), headPath),
      ]);
      if (log === null) {
        failed.push(file);
        continue;
      }
      // Whether the walk reached an answer: a record, a change, or the
      // commit that added the document. Not when it ran out of commits.
      let reached = false;
      for (const entry of log.split("\0").filter((e) => e.trim() !== "")) {
        reached = true;
        const [header, ...rest] = entry.split("\n");
        const [commit, parent] = (header ?? "").trim().split(/\s+/);
        // No parent: the first commit, which added the file with its record.
        if (!commit || !parent) break;
        const status = rest.find((l) => /^[A-Z]/.test(l))?.split("\t") ?? [];
        // Paths from the repository's root: the old one for a rename.
        const newPath = status.at(-1);
        const oldPath = status[0]?.startsWith("R") ? status[1] : newPath;
        if (!newPath || !oldPath) {
          unsure?.add(file);
          break;
        }
        const after = git(bundle.root, ["show", `${commit}:${newPath}`]);
        // Against the first parent. Not there: added here, with its record.
        const before = git(bundle.root, ["show", `${parent}:${oldPath}`]);
        if (before === null) break;
        if (after === null) {
          failed.push(file);
          break;
        }
        // The paths it had in that commit and before it, in the bundle:
        // relative dependencies of each version are resolved from there.
        // What was superseded then, too: a document moved since keeps
        // the path it had in that commit.
        const then = supersededAt(bundle, commit, prefix);
        const c = classify(
          before,
          after,
          inBundle(newPath),
          inBundle(oldPath),
          (t) => new Set([...superseded(t), ...then(t)]),
        );
        if (c.record) break;
        if (c.changed.length > 0) {
          where = `commit ${commit.slice(0, 7)}`;
          what = c.changed;
          break;
        }
        reached = false;
      }
      if (!reached) unsure?.add(file);
    }
    if (where !== null) {
      issues.push({
        severity: "warning",
        code: "stale-generated",
        file,
        line: 1,
        message: `the content (${what.join(", ")}) changed in ${where} without a new generated or verified: ${recordAdvice(
          what.some((w) => w !== "body"),
          what.includes("body"),
          false,
          where.startsWith("commit"),
        )}`,
      });
    }
  }
  if (failed.length > 0) {
    issues.push({
      severity: "warning",
      code: "stale-generated-skipped",
      file: ".",
      message: `git could not read these documents' history, so they were not checked: ${failed.join(", ")}`,
    });
  }
  return issues;
}

// What git has of a document in HEAD: its text there, at its path or at
// the path of an exact move not committed yet (null when HEAD has
// neither: new, untracked, or outside git), and the documents of HEAD
// deleted or moved away without a commit when it is not there (it may be
// one of them, moved and changed; stale-generated follows exact moves
// only, so its history cannot be checked then).
export function headVersion(
  bundle: Bundle,
  path: string,
): { text: string | null; unsure: string[] } {
  const none = { text: null, unsure: [] };
  if (git(bundle.root, ["rev-parse", "--verify", "-q", "HEAD"]) === null) {
    return none;
  }
  const here = git(bundle.root, ["show", `HEAD:./${path}`]);
  if (here !== null) return { text: here, unsure: [] };
  const prefix = git(bundle.root, ["rev-parse", "--show-prefix"])?.trim() ?? "";
  const moves = uncommittedMoves(bundle, prefix);
  const from = movedFrom(bundle, path, prefix, moves);
  if (from !== null) {
    return { text: git(bundle.root, ["show", `HEAD:${from}`]), unsure: [] };
  }
  return {
    text: null,
    unsure: [...moves.keys()].map((p) => p.slice(prefix.length)),
  };
}

// Both checks, for validate.
export function dateIssues(bundle: Bundle): Issue[] {
  return [...missingDateIssues(bundle), ...driftIssues(bundle)];
}

// The recommended keys that documents lack, for validate --strict
// (ADR-057). Drafts and deprecated documents are left out: a draft is
// still being written (a Meeting before the meeting has no occurred_at),
// and a deprecated one is no longer kept up to date.
export function recommendedIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter(
      (c) =>
        c.frontmatter.status !== "draft" &&
        c.frontmatter.status !== "deprecated",
    )
    .flatMap((c) =>
      missingRecommended(
        c.path,
        c.frontmatter,
        false,
        writtenNullKeys(c.frontmatterLines),
      ).map((i) => ({
        ...i,
        line: findLine(c, /^["']?type["']?\s*:/),
      })),
    );
}

// Documents whose latest record has no content hash, for validate
// --strict (ADR-064): stale-generated checks them with git until the hash
// is added. They do not fail --strict while git is checked as well.
export function missingHashIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter((c) => {
      const latest = latestRecords(c.frontmatter);
      return (
        latest.length > 0 && latest.every((e) => recordHash(e).kind === "none")
      );
    })
    .map((c) => ({
      severity: "warning" as const,
      code: "missing-content-hash",
      file: c.path,
      line: 1,
      message: latestRecords(c.frontmatter).some((e) => typeof e !== "object")
        ? "the latest record is the legacy timestamp, with no sha256, so stale-generated checks this document with git (record it with adaptrace stamp, which writes generated with the hash)"
        : "the latest record (generated or verified) has no sha256, so stale-generated checks this document with git (adaptrace stamp --backfill adds it when git shows no missed update; otherwise record it with adaptrace stamp)",
    }));
}

// Whether an issue fails validate --strict (ADR-057): errors, and warnings
// about documents. stale-generated-skipped is about the clone (shallow, or
// git could not compare), and no edit to a document can clear it.
// A broken link in a log.md (at any level) does not fail either: log.md is
// a record, and an old entry may link to a document deleted later. Nor does
// a missing occurred_at: the time of a meeting or a call may be unknown, and
// a guess would be worse (ADR-059). missing-resource still fails: ADR-057
// tells to keep referenced files in the repository.
export function failsStrict(issue: Issue): boolean {
  if (issue.code === "stale-generated-skipped") return false;
  // Not while git checks these documents (ADR-064).
  if (issue.code === "missing-content-hash") return false;
  // A method a later version wrote: git checks it here.
  if (issue.code === "unknown-hash-method") return false;
  if (
    issue.code === "missing-recommended" &&
    issue.message.startsWith("no 'occurred_at':")
  ) {
    return false;
  }
  // Nor the day of a meeting kept without its time (ADR-062).
  if (
    issue.code === "invalid-datetime" &&
    issue.message.startsWith(DATE_ONLY_OCCURRED_AT)
  ) {
    return false;
  }
  return !(
    issue.code === "broken-link" && posix.basename(issue.file) === "log.md"
  );
}

// What the CLI and MCP validate report: the structure, then the dates
// (and with strict, the recommended keys), in one order by file and line.
export function validateAll(
  bundle: Bundle,
  options: { strict?: boolean } = {},
): Issue[] {
  return [
    ...validate(bundle),
    ...dateIssues(bundle),
    ...(options.strict
      ? [...recommendedIssues(bundle), ...missingHashIssues(bundle)]
      : []),
  ].sort(
    // By code point, not locale: the same order on every machine.
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      (a.line ?? 0) - (b.line ?? 0),
  );
}
