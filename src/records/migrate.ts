// The date step of migrate (ADR-029, ADR-063, ADR-082): a bundle that relied on git dates gets
// them written into generated once, so it keeps comparing the same way now
// that the git date is no longer read; and every document gets created and
// modified, recommended since ADR-063. Run it once; afterwards update
// generated with the content, and validate warns when that is forgotten.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Bundle } from "../core/bundle";
import { editFrontmatter } from "../core/frontmatter";
import {
  firstGitDate,
  git,
  gitDate,
  hasContentDate,
  verifiedRange,
} from "../core/history";
import { DATETIME } from "../core/schema";

export interface DateChange {
  path: string;
  before: string;
  text: string;
  // The at written into each key, or null when the key is left as it is.
  at: string | null;
  created: string | null;
  modified: string | null;
  // The last commit of a document unchanged since, when `at` is its date:
  // the content is the one that commit holds. Null otherwise.
  commit: string | null;
}

export interface DateMigration {
  // Documents to get generated, created or modified, with the new text.
  changes: DateChange[];
  // Documents without a date that git has no commit for (new files), or
  // with uncommitted changes, whose content is newer than the last commit.
  uncommitted: string[];
  // Documents whose generated is there but has no by or no readable at:
  // fixed by hand, so the person in by is kept, and created and modified
  // copy it.
  unreadable: string[];
  // Documents with only the legacy timestamp: generated is written by hand,
  // since there is no by to copy into created and modified.
  timestampOnly: string[];
  // Why nothing could be taken from git, if so.
  refused: string | null;
  // Every document already has its dates.
  nothingMissing: boolean;
}

function readable(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DATETIME.test(value) &&
    !Number.isNaN(new Date(value).getTime())
  );
}

// The latest of `base` (the content's date) and the verified and
// review_requested entries with a non-empty by and a readable at.
function lastChange(
  fm: Record<string, unknown>,
  base: { by: string; at: string },
): { by: string; at: string } {
  let last = { ...base };
  // Reviews, and rewrites by Adaptrace waiting for one (ADR-065): both
  // changed the document after its content.
  const v = fm.verified;
  const r = fm.review_requested;
  for (const entry of [
    ...(Array.isArray(v) ? v : [v]),
    // A single request written by hand as a mapping is one entry.
    ...(Array.isArray(r) ? r : [r]),
  ]) {
    if (entry === null || typeof entry !== "object") continue;
    const { by, at } = entry as Record<string, unknown>;
    if (typeof by !== "string" || by.trim() === "" || !readable(at)) continue;
    if (new Date(at).getTime() > new Date(last.at).getTime()) {
      last = { by, at };
    }
  }
  return last;
}

export function migrateDates(bundle: Bundle): DateMigration {
  // missing-generated, and the recommended created and modified. A key
  // written as null or with another value is left to validate.
  // Outside git, no document has a commit: a content date cannot be
  // taken, so only created and modified are written, from the records
  // (migrate --no-git, ADR-085); the others are left to a person.
  const inGit = git(bundle.root, ["rev-parse", "--git-dir"]) !== null;
  const missing = [...bundle.concepts.values()]
    .filter((c) => inGit || hasContentDate(c))
    .filter(
      (c) =>
        !hasContentDate(c) ||
        c.frontmatter.created === undefined ||
        c.frontmatter.modified === undefined,
    );
  const result: DateMigration = {
    changes: [],
    uncommitted: [],
    unreadable: [],
    timestampOnly: [],
    refused: null,
    nothingMissing: missing.length === 0,
  };
  if (missing.length === 0) return result;
  // A shallow clone dates every file by the one commit it has.
  if (
    inGit &&
    git(bundle.root, ["rev-parse", "--is-shallow-repository"])?.trim() ===
      "true"
  ) {
    result.refused =
      "a shallow clone, whose commit dates are not each file's own: run it in a full clone";
    return result;
  }
  for (const concept of missing) {
    const fm = concept.frontmatter;
    const g = fm.generated as Record<string, unknown> | null | undefined;
    // The generated to write, if any, and the one created and modified
    // copy: { by, at } as written, or as this run writes it.
    let generated: Record<string, unknown> | null = null;
    let base: { by: string; at: string };
    let commit: string | null = null;
    // A path that is not in HEAD (deleted, then written again without a
    // commit) has no commit of its content: it is dated as one never
    // committed, and no add of the path before is its own.
    let headChecked: boolean | undefined;
    const inHead = () => {
      headChecked ??=
        inGit &&
        git(bundle.root, ["cat-file", "-e", `HEAD:./${concept.path}`]) !== null;
      return headChecked;
    };
    if (!hasContentDate(concept)) {
      // A generated with by and no at gets an at, keeping its other fields;
      // any other generated (no by, an at that cannot be read) is fixed by
      // hand.
      let fields: Record<string, unknown> = { by: "process:git" };
      if (g !== undefined) {
        if (
          g === null ||
          typeof g !== "object" ||
          typeof g.by !== "string" ||
          g.by.trim() === "" ||
          g.at !== undefined
        ) {
          result.unreadable.push(concept.path);
          continue;
        }
        fields = { ...g };
      }
      // The date the last update was taken from until now: the last
      // commit, or, for a document never committed, its first review
      // (ADR-021). A document changed since its last commit has no date to
      // take.
      const date = inHead() ? gitDate(bundle.root, concept.path) : undefined;
      const dirty =
        date !== undefined &&
        git(bundle.root, ["diff", "--quiet", "HEAD", "--", concept.path]) ===
          null;
      const at = dirty
        ? undefined
        : (date?.raw ?? verifiedRange(concept)?.earliest.raw);
      if (at === undefined) {
        result.uncommitted.push(concept.path);
        continue;
      }
      generated = { ...fields, at };
      base = { by: String(fields.by), at };
      commit = date?.commit ?? null;
    } else if (
      g !== null &&
      typeof g === "object" &&
      !Array.isArray(g) &&
      typeof g.by === "string" &&
      g.by.trim() !== "" &&
      readable(g.at)
    ) {
      base = { by: g.by, at: g.at };
    } else if (g === undefined) {
      // Only the legacy timestamp: no by to copy.
      result.timestampOnly.push(concept.path);
      continue;
    } else {
      result.unreadable.push(concept.path);
      continue;
    }
    // modified: the last change written in the document: generated, or a
    // later review in verified (ADR-063, ADR-068).
    // A modified written before is kept, unless the generated this run
    // writes is later: modified is never older than the content.
    const last = lastChange(fm, base);
    const m = fm.modified as Record<string, unknown> | null | undefined;
    const older =
      generated !== null &&
      m !== null &&
      typeof m === "object" &&
      !Array.isArray(m) &&
      readable(m.at) &&
      new Date(m.at).getTime() < new Date(last.at).getTime();
    const modified = fm.modified === undefined || older ? last : null;
    // created: the first commit, but never after the content's date (a
    // document written before it was committed); one never committed is
    // created when its content was.
    let created: { by: string; at: string } | null = null;
    if (fm.created === undefined) {
      const first = inHead()
        ? firstGitDate(bundle.root, concept.path)
        : undefined;
      created =
        first !== undefined && first.at.getTime() < new Date(base.at).getTime()
          ? { by: "process:git", at: first.raw }
          : { ...base };
    }
    const set: Record<string, unknown> = {};
    if (created !== null) set.created = created;
    if (modified !== null) set.modified = modified;
    if (generated !== null) set.generated = generated;
    const before = readFileSync(join(bundle.root, concept.path), "utf8");
    // created and modified above generated, as new documents have them.
    const text = editFrontmatter(before, set, [], undefined, "generated");
    result.changes.push({
      path: concept.path,
      before,
      text,
      at: generated === null ? null : String(generated.at),
      created: created?.at ?? null,
      modified: modified?.at ?? null,
      commit,
    });
  }
  return result;
}
