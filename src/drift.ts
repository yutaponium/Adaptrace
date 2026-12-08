// Checks on dates that validate adds to the structural ones (ADR-029):
// documents with no date, and content changed without a new date, told by
// the hash in the latest record (ADR-064). A document without one is not
// checked, and validate says so (v3.0.0). git is read only by stamp
// --backfill (gitDrift, below), migrate-dates and assess.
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
import { git, hasContentDate, verifiedRange } from "./history";
import { missingRecommended } from "./propose";
import {
  DATETIME,
  DEPENDENCY_KEY_NAMES,
  RESERVED_FILENAMES,
  writtenNullKeys,
} from "./schema";
import { bodyText, CONTENT_KEYS, contentKeysChanged } from "./stamps";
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
// review request (ADR-066): nobody checked the content. A rewrite by
// supersede counts as a change too: the guess that told it apart was
// removed in v3.0.0 (ADR-070), so such a document is recorded with stamp.
// `path` is the document's bundle path in `after`, and `beforePath` the
// one it had in `before`; null for a version outside the bundle, whose
// relative dependencies cannot be resolved as the bundle does, so only the
// other parts are compared.
function classify(
  before: string,
  after: string,
  path: string | null,
  beforePath: string | null,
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
      changed.push(key);
    }
  }
  return { changed, record };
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

// For stamp --backfill <document> (ADR-079): the documents in HEAD with a
// record that are gone from the working tree without a commit (from the
// repository's root). A document not in HEAD may be one of them, moved and
// changed: git cannot pair them, and the person's word would hide that
// change. A file without a record (one adopted) is none of them.
// Null when git cannot list them: the caller then takes none on the word.
export function recordedGone(bundle: Bundle): string[] | null {
  const prefix =
    git(bundle.root, ["rev-parse", "--show-prefix"])?.trim() ?? null;
  // NUL-separated: git quotes some names even with core.quotePath=false.
  const deleted = git(bundle.root, [
    "diff",
    "-z",
    "--no-renames",
    "--name-only",
    "--diff-filter=D",
    "HEAD",
    "--",
  ]);
  if (deleted === null || prefix === null) return null;
  // Moved without a change: the same content as a document in the working
  // tree, which git pairs (uncommittedMoves).
  const blobs = new Set(
    (
      git(bundle.root, ["hash-object", "--", ...[...bundle.concepts.keys()]]) ??
      ""
    )
      .split("\n")
      .filter((b) => b !== ""),
  );
  return (
    deleted
      .split("\0")
      // What the bundle reads as a document, as uncommittedMoves.
      .filter((path) => path.startsWith(prefix) && path.endsWith(".md"))
      .filter(
        (path) =>
          !(RESERVED_FILENAMES as readonly string[]).includes(
            posix.basename(path),
          ),
      )
      .filter((path) => !path.split("/").some((part) => SKIPPED_DIRS.has(part)))
      .filter(
        (path) => !existsSync(join(bundle.root, path.slice(prefix.length))),
      )
      .filter((path) => {
        const blob = git(bundle.root, ["rev-parse", `HEAD:${path}`])?.trim();
        if (blob !== undefined && blobs.has(blob)) return false;
        const text = git(bundle.root, ["show", `HEAD:${path}`]);
        if (text === null) return false;
        const parsed = parseDocument(text);
        if (!parsed.ok || parsed.frontmatter === null) return false;
        const latest = latestRecords(parsed.frontmatter);
        // A record with a hash: the hash tells a change in a copy of it.
        return (
          latest.length > 0 &&
          latest.every((e) => recordHash(e).kind !== "hash")
        );
      })
  );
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
// cannot settle it, and the document is not checked: no latest record has
// a hash this version reads, or the content differs from it while a review
// request written before hashes (without one) may explain the change.
// Otherwise the sides changed since the latest record, empty when none:
// the content is the latest record's, or a review request's (Adaptrace
// rewrote it, and nobody changed it since).
export function hashDrift(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
): ("frontmatter" | "body")[] | null {
  const recorded: ContentHash[] = [];
  // A latest record without a hash this version reads, beside one with:
  // the content may be what that one recorded, which cannot be told.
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

// One issue per document whose content changed after its last record, by
// the hash in that record (hashDrift). A document the hash cannot check is
// left out: validate reports it as missing-content-hash.
export function driftIssues(
  bundle: Bundle,
  only?: readonly Concept[],
): Issue[] {
  const issues: Issue[] = [];
  for (const concept of only ?? bundle.concepts.values()) {
    // A document without any record is reported as missing-generated.
    if (!hasRecord(concept)) continue;
    const sides = hashDrift(concept);
    if (sides === null) continue;
    if (sides.length === 0) continue;
    issues.push({
      severity: "warning",
      code: "stale-generated",
      file: concept.path,
      line: 1,
      message: `the content (${sides.map((s) => (s === "frontmatter" ? "frontmatter: title, dependency keys or sources" : s)).join("; ")}) changed after the last record (its sha256) without a new generated or verified: ${recordAdvice(sides.includes("frontmatter"), sides.includes("body"))}; with MCP, ${sides.includes("frontmatter") ? "propose_stamp" : "propose_review (meaningChanged when the meaning changed) or propose_stamp"}; a generated or verified written by hand keeps the old sha256`,
    });
  }
  return issues;
}

// Why a command cannot write a new record over `concept` (v3.0.0), or
// null: it has a record, but no hash to tell whether its content changed
// after it, and a new record would take such a change as recorded.
// `then` is what to run after.
export function uncheckedError(
  concept: Pick<Concept, "frontmatter" | "body" | "path">,
  then: string,
): string | null {
  // No record with a time it can read (a date-only generated.at): no
  // latest record to compare with, as for a document without a record.
  // validate reports the time, and supersede writes a readable one over it.
  if (
    !hasRecord(concept as Concept) ||
    latestRecords(concept.frontmatter).length === 0 ||
    hashDrift(concept) !== null
  ) {
    return null;
  }
  return `${concept.path}: its latest record or a review request has no hash, so a change made without a record cannot be told; ${uncheckedAdvice(concept.frontmatter)}, then ${then}`;
}

// For stamp --backfill only (ADR-064): one issue per document whose content
// changed after its last record, walking back from the working tree through
// the commits that touched it, newest first, until a change that recorded a
// newer date. Empty outside git and before the first commit. In a shallow
// clone, where a commit's parent may be missing, one note says the check
// was not made. `only` is the documents to check.
export function gitDrift(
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
          "a shallow clone, so git cannot show whether the content changed after the record (fetch the whole history with git fetch --unshallow, then run again)",
      },
    ];
  }
  // Documents git could not read: reported, not taken as fine.
  const failed: string[] = [];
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
      const c = classify(head, now, file, inBundle(headPath));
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
        const c = classify(before, after, inBundle(newPath), inBundle(oldPath));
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

// The checks on dates, for validate.
export function dateIssues(bundle: Bundle): Issue[] {
  return [
    ...missingDateIssues(bundle),
    ...driftIssues(bundle),
    ...missingHashIssues(bundle),
  ];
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

// What to run so that a document the hash cannot check can be checked:
// stamp --backfill adds a hash only where every latest record is a mapping
// without one and every review request has one (as planBackfill picks its
// documents); otherwise the content is recorded with stamp, or a request
// without a hash settled with a review of the whole document.
function uncheckedAdvice(fm: Frontmatter): string {
  const latest = latestRecords(fm);
  const requests = fm.review_requested;
  const unhashedRequest =
    requests !== undefined &&
    requests !== null &&
    (!Array.isArray(requests) ||
      requests.some((e) => recordHash(e).kind !== "hash"));
  if (latest.some((e) => recordHash(e).kind === "unknown-method")) {
    return "update Adaptrace, or record it with adaptrace stamp";
  }
  if (
    !unhashedRequest &&
    latest.every((e) => typeof e === "object" && recordHash(e).kind === "none")
  ) {
    return "adaptrace stamp --backfill adds the hash when git shows no missed update; otherwise record it with adaptrace stamp";
  }
  if (latest.some((e) => typeof e !== "object")) {
    return "record it with adaptrace stamp, which writes generated with the hash";
  }
  return unhashedRequest
    ? "review it, record it with adaptrace stamp (--verified for a wording fix), then settle its requests with adaptrace settle"
    : "record it with adaptrace stamp (--verified for a wording fix)";
}

// Documents the hash cannot check (ADR-064, v3.0.0): a record, but no
// latest record or review request with a hash this version reads to tell a
// change made without a record. A document whose latest records all use a
// method a later version wrote is reported too, beside unknown-hash-method:
// nothing checks it in this version.
export function missingHashIssues(bundle: Bundle): Issue[] {
  return [...bundle.concepts.values()]
    .filter((c) => {
      const latest = latestRecords(c.frontmatter);
      return (
        latest.length > 0 &&
        // Left to invalid-content-hash, which tells how to fix it.
        !latest.some((e) => recordHash(e).kind === "invalid") &&
        hashDrift(c) === null
      );
    })
    .map((c) => {
      const latest = latestRecords(c.frontmatter);
      const what = latest.some((e) => recordHash(e).kind === "unknown-method")
        ? "the latest record has a sha256 of a method this version does not know"
        : latest.some((e) => typeof e !== "object")
          ? "the latest record is the legacy timestamp, with no sha256"
          : latest.every((e) => recordHash(e).kind === "none")
            ? "the latest record (generated or verified) has no sha256"
            : "a review request or a latest record has no sha256 this version reads, and the content differs from the ones that have one";
      return {
        severity: "warning" as const,
        code: "missing-content-hash",
        file: c.path,
        line: 1,
        message: `${what}, so a change made without a record is not checked (${uncheckedAdvice(c.frontmatter)})`,
      };
    });
}

// Whether an issue fails validate --strict (ADR-057): errors, and warnings
// about documents.
// A broken link in a log.md (at any level) does not fail either: log.md is
// a record, and an old entry may link to a document deleted later. Nor does
// a missing occurred_at: the time of a meeting or a call may be unknown, and
// a guess would be worse (ADR-059). missing-resource still fails: ADR-057
// tells to keep referenced files in the repository.
export function failsStrict(issue: Issue): boolean {
  // A method a later version wrote: no edit here clears it.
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
    ...(options.strict ? recommendedIssues(bundle) : []),
  ].sort(
    // By code point, not locale: the same order on every machine.
    (a, b) =>
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
      (a.line ?? 0) - (b.line ?? 0),
  );
}
