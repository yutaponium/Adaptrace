// migrate-dates (ADR-029, ADR-063): a bundle that relied on git dates gets
// them written into generated once, so it keeps comparing the same way now
// that the git date is no longer read; and every document gets created and
// modified, recommended since ADR-063. Run it once; afterwards update
// generated with the content, and validate warns when that is forgotten.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Bundle } from "./bundle";
import { editFrontmatter } from "./frontmatter";
import {
  firstGitDates,
  git,
  gitDates,
  hasContentDate,
  verifiedRange,
} from "./history";
import { DATETIME } from "./schema";

export interface DateChange {
  path: string;
  before: string;
  text: string;
  // The at written into each key, or null when the key is left as it is.
  at: string | null;
  created: string | null;
  modified: string | null;
}

export interface DateMigration {
  // Documents to get generated, created or modified, with the new text.
  changes: DateChange[];
  // Documents without a date that git has no commit for (new files), or
  // with uncommitted changes, whose content is newer than the last commit.
  uncommitted: string[];
  // Documents whose generated is there but has no readable at, or that
  // have only the legacy timestamp: fixed by hand, so the person in by is
  // kept, and created and modified copy it.
  unreadable: string[];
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

export function migrateDates(bundle: Bundle): DateMigration {
  // missing-generated, and the recommended created and modified. A key
  // written as null or with another value is left to validate.
  const missing = [...bundle.concepts.values()].filter(
    (c) =>
      !hasContentDate(c) ||
      c.frontmatter.created === undefined ||
      c.frontmatter.modified === undefined,
  );
  const result: DateMigration = {
    changes: [],
    uncommitted: [],
    unreadable: [],
    refused: null,
    nothingMissing: missing.length === 0,
  };
  if (missing.length === 0) return result;
  if (git(bundle.root, ["rev-parse", "--git-dir"]) === null) {
    result.refused =
      "not a git repository: write generated, created and modified by hand";
    return result;
  }
  // A shallow clone dates every file by the one commit it has.
  if (
    git(bundle.root, ["rev-parse", "--is-shallow-repository"])?.trim() ===
    "true"
  ) {
    result.refused =
      "a shallow clone, whose commit dates are not each file's own: run it in a full clone";
    return result;
  }
  const dates = gitDates(bundle.root);
  const firsts = firstGitDates(bundle.root);
  for (const concept of missing) {
    const fm = concept.frontmatter;
    const g = fm.generated as Record<string, unknown> | null | undefined;
    // The generated to write, if any, and the one created and modified
    // copy: { by, at } as written, or as this run writes it.
    let generated: Record<string, unknown> | null = null;
    let base: { by: string; at: string };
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
      const date = dates.get(concept.path);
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
    } else if (
      g !== null &&
      typeof g === "object" &&
      !Array.isArray(g) &&
      typeof g.by === "string" &&
      readable(g.at)
    ) {
      base = { by: g.by, at: g.at };
    } else {
      // Only the legacy timestamp: no by to copy.
      result.unreadable.push(concept.path);
      continue;
    }
    // modified: the content's last change, as generated (ADR-063).
    const modified = fm.modified === undefined ? { ...base } : null;
    // created: the first commit, but never after the content's date (a
    // document written before it was committed); one never committed is
    // created when its content was.
    let created: { by: string; at: string } | null = null;
    if (fm.created === undefined) {
      const first = firsts.get(concept.path);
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
    });
  }
  return result;
}
