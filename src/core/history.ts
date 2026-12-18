import type { Bundle, Concept } from "./bundle";
import { DATETIME } from "./schema";

// Runs git in `root` with paths printed as is and pathspecs taken literally
// (so "[", "*" and "?" in file names are not globs), and no signature
// lines in log output. Null when git fails or
// is not installed.
export function git(root: string, args: string[]): string | null {
  try {
    const result = Bun.spawnSync(
      [
        "git",
        "-c",
        "core.quotePath=false",
        // Signature lines would mix into log output (log.showSignature).
        "-c",
        "log.showSignature=false",
        // log.follow would follow one path past the history simplification
        // gitDate depends on.
        "-c",
        "log.follow=false",
        // log.showRoot=false would list the first commit with no files.
        "-c",
        "log.showRoot=true",
        // Paths from the repository's root, which the callers expect, even
        // with diff.relative set.
        "-c",
        "diff.relative=false",
        "--literal-pathspecs",
        "-C",
        root,
        ...args,
      ],
      { stdout: "pipe", stderr: "ignore" },
    );
    return result.exitCode === 0 ? result.stdout.toString() : null;
  } catch {
    return null;
  }
}

export type UpdateSource = "generated.at" | "timestamp" | "verified.at";

export interface Updated {
  at: Date;
  source: UpdateSource;
  // The value as written in the frontmatter, with its offset.
  raw: string;
  // The latest verified.at, when it is later than the content's date: the
  // document was reviewed and needed no change (ADR-020).
  reviewed?: { at: Date; raw: string };
}

// When the document was last looked at: the later of its content's last
// change and its latest verified.at. A document is up to date when this is
// not older than the content of what it depends on, so a review that changed
// nothing does not make what depends on it out of date in turn.
export function reviewedAt(updated: Updated): Date {
  return updated.reviewed?.at ?? updated.at;
}

// The earliest and the latest verified.at, from one entry or a list.
export function verifiedRange(concept: Pick<Concept, "frontmatter">): {
  earliest: { at: Date; raw: string };
  latest: { at: Date; raw: string };
} | null {
  const v = concept.frontmatter.verified;
  let range: {
    earliest: { at: Date; raw: string };
    latest: { at: Date; raw: string };
  } | null = null;
  for (const entry of Array.isArray(v) ? v : [v]) {
    if (entry === null || typeof entry !== "object") continue;
    const raw = (entry as Record<string, unknown>).at;
    const at = parseDate(raw);
    if (!at) continue;
    const date = { at, raw: String(raw) };
    if (range === null) range = { earliest: date, latest: date };
    else if (at < range.earliest.at) range.earliest = date;
    else if (at > range.latest.at) range.latest = date;
  }
  return range;
}

// Only full datetimes with a UTC offset, so the result does not depend on the
// machine's time zone. Anything else counts as no date.
function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !DATETIME.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Whether the content itself has a readable date (not only verified).
export function hasContentDate(concept: Concept): boolean {
  return contentDate(concept) !== null;
}

export function contentDate(
  concept: Pick<Concept, "frontmatter">,
): Updated | null {
  const generated = concept.frontmatter.generated as
    | Record<string, unknown>
    | undefined;
  const at = parseDate(generated?.at);
  if (at) return { at, source: "generated.at", raw: String(generated?.at) };
  const timestamp = parseDate(concept.frontmatter.timestamp);
  if (timestamp) {
    return {
      at: timestamp,
      source: "timestamp",
      raw: String(concept.frontmatter.timestamp),
    };
  }
  return null;
}

// Date of the last commit that changed the file, from the file's own
// history: a merge counts when it left the file unlike every parent (a
// conflict settled anew, a file it alone added); a merge that took one
// side's content leaves the date of the commit that wrote it, as a clean
// merge does. Uses the author date, which rebase and cherry-pick keep,
// rather than the committer date. Undefined when no commit has the file or
// the bundle is not in a git repository.
export function gitDate(
  root: string,
  path: string,
): { at: Date; raw: string; commit: string } | undefined {
  const [commit, raw] =
    git(root, ["log", "-1", "--format=%H%x00%aI", "--", path])
      ?.trim()
      .split("\0") ?? [];
  const at = parseDate(raw);
  return at && raw && commit ? { at, raw, commit } : undefined;
}

// Date of the last commit that added the file, by the author date, as
// gitDate and from the file's own history: a path used again after a
// delete is dated from that add. A renamed file counts from the rename
// (renames are not detected, so the new path is added there). Undefined
// when no commit added it or the bundle is not in a git repository. One
// walk per path, not one for the bundle: only the file's own history
// drops a side branch whose add of the path did not survive a merge. A
// merge that settled two adds of the path unlike both keeps both branches:
// the add git lists first (by commit date) is taken. Slower than one walk for the bundle, and run
// only in the first migration.
export function firstGitDate(
  root: string,
  path: string,
): { at: Date; raw: string } | undefined {
  const output = git(root, [
    "log",
    "--no-renames",
    "--diff-filter=A",
    // A file a merge alone added is added there; without this, a merge
    // shows no files. A merge that did not add it is still listed, with
    // no file: the add is the first entry naming one.
    "--cc",
    "--name-only",
    "--format=%x00%aI",
    "--",
    path,
  ]);
  for (const entry of output?.split("\0") ?? []) {
    const [header, ...files] = entry.split("\n");
    if (!files.some((f) => f.trim() !== "")) continue;
    const raw = header?.trim() ?? "";
    const at = parseDate(raw);
    return at ? { at, raw } : undefined;
  }
  return undefined;
}

// When each concept was last updated: generated.at, then the legacy
// timestamp (ADR-029: never the git date, which depends on the clone and on
// when the change is committed). Concepts with neither are left out, unless
// they have verified.
export function lastUpdated(bundle: Bundle): Map<string, Updated> {
  const updated = new Map<string, Updated>();
  for (const concept of bundle.concepts.values()) {
    const u = updatedOf(concept);
    if (u !== null) updated.set(concept.path, u);
  }
  return updated;
}

// When one document was last updated, as lastUpdated reads it, or null
// when it has neither a content date nor verified.
export function updatedOf(
  concept: Pick<Concept, "frontmatter">,
): Updated | null {
  const content = contentDate(concept);
  const verified = verifiedRange(concept);
  if (content) {
    return verified && verified.latest.at > content.at
      ? { ...content, reviewed: verified.latest }
      : content;
  }
  if (verified) {
    // No date for the content at all: the first review stands in for it,
    // so later reviews do not move it.
    return {
      ...verified.earliest,
      source: "verified.at",
      ...(verified.latest.at > verified.earliest.at
        ? { reviewed: verified.latest }
        : {}),
    };
  }
  return null;
}

// A request to review a document that Adaptrace rewrote on its own, such
// as a dependency moved by supersede (ADR-065).
export interface ReviewRequest {
  by: string;
  at: Date;
  raw: string;
  // The document the rewrite came from, as written.
  because: string | null;
}

// The readable entries of review_requested: a list of { by, at, because }.
// validate reports the others (invalid-review-requested).
export function reviewRequests(
  concept: Pick<Concept, "frontmatter">,
): ReviewRequest[] {
  const v = concept.frontmatter.review_requested;
  if (!Array.isArray(v)) return [];
  const requests: ReviewRequest[] = [];
  for (const entry of v) {
    if (entry === null || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const at = parseDate(e.at);
    // As validate reads it: a by that names someone.
    if (!at || typeof e.by !== "string" || e.by.trim() === "") continue;
    requests.push({
      by: e.by,
      at,
      raw: String(e.at),
      because: typeof e.because === "string" ? e.because : null,
    });
  }
  return requests;
}

// The requests not settled yet: every entry there (ADR-067). The person
// who reviews the document removes the entry; a newer generated or
// verified written for another reason does not settle it.
export function openReviewRequests(
  concept: Pick<Concept, "frontmatter">,
): ReviewRequest[] {
  return reviewRequests(concept);
}
