// A test helper: adds content_sha256 to the documents of a bundle copied
// for a test, as migrate's hash step does, but without the git check.
// Since v3.0.0, commands that write a record refuse a document with a
// record but no content_sha256 (the fixtures were written before it).
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "../src/cli";
import { formatStamp } from "../src/cli/commands/stamp";
import {
  atOption,
  openBundle,
  readerFor,
  UsageError,
  writeChanges,
} from "../src/cli/shared";
import { type Bundle, loadBundle, withFiles } from "../src/core/bundle";
import { parseDocument } from "../src/core/frontmatter";
import { baselineHash, HASH_METHOD, withBaseline } from "../src/core/hash";
import { latestRecords } from "../src/core/record-read";
import { planBackfill, planVouched } from "../src/records/migrate/format1";

// withBaseline, for a text the test knows it can take.
export function baselined(
  text: string,
  path: string,
  method = HASH_METHOD,
): string {
  const out = withBaseline(text, path, method);
  if (out === null) throw new Error(`cannot write content_sha256 in ${path}`);
  return out;
}

import { reviewedAt, updatedOf } from "../src/core/history";
import { findConcept } from "../src/core/impact";
import { lifecycle } from "../src/core/lifecycle";
import { entryOf, type LookEntry, lookOf, viewed } from "../src/core/look";
import {
  ownOf,
  SEEN_KEY,
  seenKey,
  type Version,
  writeSeen,
} from "../src/core/version";
import { stampToJson } from "../src/output";
import { proposeFiles } from "../src/records/propose";
import { planStamp } from "../src/records/stamp";

// `only` picks the documents (bundle paths); default all. Each document
// with a record gets content_sha256, the hash of its content now (ADR-086).
// With `again`, one there is replaced with the one of the content now, as
// for a fixture edited by the test before it runs the command.
export async function hashRecords(
  dir: string,
  only: (path: string) => boolean = () => true,
  again = false,
): Promise<void> {
  const bundle = await loadBundle(dir);
  for (const c of bundle.concepts.values()) {
    if (!only(c.path)) continue;
    const file = join(bundle.root, c.path);
    const before = readFileSync(file, "utf8");
    const parsed = parseDocument(before);
    if (!parsed.ok || parsed.frontmatter === null) continue;
    const fm = parsed.frontmatter;
    const latest = latestRecords(fm);
    if (latest.length === 0 && fm.review_requested === undefined) continue;
    if (latest.some((e) => typeof e !== "object")) continue;
    if (!again && baselineHash(fm).kind !== "none") continue;
    writeFileSync(file, baselined(before, c.path));
  }
  await seenRecords(dir);
}

// A test helper: adds dependency_versions to each document with a record that
// has none: an entry for each dependency not newer than the document, so a
// fixture's documents are to be reviewed as their dates tell.
export async function seenRecords(dir: string): Promise<void> {
  const bundle = await loadBundle(dir);
  for (const [path, text] of seenTexts(bundle, (p) =>
    readFileSync(join(bundle.root, p), "utf8"),
  )) {
    writeFileSync(join(bundle.root, path), text);
  }
}

// The same in memory: the bundle with content_sha256 in each document with
// a record that has none (the hash of its content now), then
// dependency_versions from the dates, as a migrated bundle has them.
// `files` replace or add documents first, as withFiles does.
export function migrated(
  loaded: Bundle,
  files: { path: string; text: string }[] = [],
): Bundle {
  const bundle = files.length > 0 ? withFiles(loaded, files) : loaded;
  const given = new Map(files.map((f) => [f.path, f.text]));
  const hashed: { path: string; text: string }[] = [];
  const disk = (p: string) =>
    given.get(p) ?? readFileSync(join(bundle.root, p), "utf8");
  for (const c of bundle.concepts.values()) {
    const fm = c.frontmatter;
    if (baselineHash(fm).kind !== "none") continue;
    const latest = latestRecords(fm);
    if (latest.length === 0 && fm.review_requested === undefined) continue;
    if (latest.some((e) => typeof e !== "object")) continue;
    const out = withBaseline(disk(c.path), c.path);
    if (out !== null) hashed.push({ path: c.path, text: out });
  }
  const next = withFiles(bundle, hashed);
  const texts = new Map(hashed.map((h) => [h.path, h.text]));
  return withFiles(
    next,
    [...seenTexts(next, (p) => texts.get(p) ?? disk(p))].map(
      ([path, text]) => ({ path, text }),
    ),
  );
}

function seenTexts(
  bundle: Bundle,
  read: (path: string) => string,
): Map<string, string> {
  const out = new Map<string, string>();
  const lc = lifecycle(bundle);
  for (const c of bundle.concepts.values()) {
    if (Object.hasOwn(c.frontmatter, SEEN_KEY)) continue;
    const own = updatedOf(c);
    if (own === null) continue;
    const next: Record<string, LookEntry> = {};
    for (const { target, follow, through } of viewed(lc, c)) {
      const to = bundle.concepts.get(through.at(-1) ?? target);
      const at = to === undefined ? null : updatedOf(to);
      if (at !== null && reviewedAt(own) < at.at) continue;
      const told = lookOf(lc, target, c.path, follow);
      const entry = told.ok ? entryOf(told.look, ownOf(c.frontmatter)) : null;
      if (entry !== null) next[seenKey(target)] = entry;
    }
    if (Object.keys(next).length === 0) continue;
    const text = writeSeen(read(c.path), next, undefined);
    if (text === null) throw new Error(`cannot write ${SEEN_KEY} in ${c.path}`);
    out.set(c.path, text);
  }
  return out;
}

// A test helper: records the documents as stamp does, without the entry
// check (ADR-082), for a fixture written before hashes. A test of a
// command itself runs it on documents brought to the rules this way.
export async function stampFixture(
  dir: string,
  paths: string[],
  stamp: { by: string; at: string },
  options: { verified?: boolean } = {},
): Promise<void> {
  const bundle = await loadBundle(dir);
  const plan = planStamp(
    bundle,
    paths,
    (p) => readFileSync(join(bundle.root, p), "utf8"),
    stamp,
    { verified: options.verified ?? false, given: true, errors: false },
  );
  if ("error" in plan) throw new Error(plan.error);
  for (const c of plan.changes) {
    writeFileSync(join(bundle.root, c.path), c.text);
  }
}

// A test helper: runs `stamp --backfill` as the CLI did before v3.0.0
// (ADR-082 moved it into migrate), so the checks of planBackfill, which
// migrate uses, keep their tests. Other arguments go to the CLI.
export async function runWithBackfill(argv: string[]): Promise<number> {
  if (argv[0] !== "stamp" || !argv.includes("--backfill")) return run(argv);
  const rest = argv.slice(1).filter((a) => a !== "--backfill");
  const value = (flag: string) => {
    const i = rest.indexOf(flag);
    if (i === -1) return undefined;
    const v = rest[i + 1];
    rest.splice(i, 2);
    return v;
  };
  const bundleDir = value("--bundle");
  const by = value("--by");
  const atGiven = value("--at");
  const format = value("--format") ?? "text";
  const write = rest.includes("--write");
  const docs = rest.filter((a) => a !== "--write");
  try {
    const isDir = (p: string) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    };
    const asBundle =
      docs.length === 1 && bundleDir === undefined && isDir(docs[0] ?? "");
    const named = !asBundle && docs.length > 0;
    if (named && (by === undefined || by.trim() === "")) {
      throw new UsageError("stamp --backfill <document>... needs --by");
    }
    const bundle = await openBundle(asBundle ? docs[0] : bundleDir, true);
    const paths = named
      ? docs.map((arg) => {
          const path = findConcept(bundle, arg);
          if (path === null) {
            throw new UsageError(
              `'${arg}' is not a document in ${bundle.root}`,
            );
          }
          return path;
        })
      : undefined;
    const stamp = {
      by: by ?? "adaptrace/test",
      at: atOption(atGiven, undefined),
    };
    // Named: on the word of --by, without git (ADR-085).
    const plan =
      paths === undefined
        ? planBackfill(bundle, readerFor(bundle.root), stamp)
        : planVouched(bundle, paths, readerFor(bundle.root), stamp);
    if ("error" in plan) throw new UsageError(plan.error);
    const set = proposeFiles(bundle, plan.changes);
    const errors = set.newIssues.some((i) => i.severity === "error");
    const { written, writeError } = await writeChanges(
      bundle,
      plan.changes,
      write,
      errors,
    );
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
        ? JSON.stringify(stampToJson(result), null, 2)
        : formatStamp(result, write, errors),
    );
    return errors || writeError !== null ? 1 : 0;
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(`adaptrace: ${e.message}`);
      return 2;
    }
    throw e;
  }
}

// A test helper: the document with dependency_versions set to `entries`
// (ADR-092), each written for the content it records now, as a review
// writes it. A null version leaves the entry out.
export function withEntries(
  text: string,
  entries: Record<string, Version | null>,
): string {
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) throw new Error("entries");
  const own = ownOf(parsed.frontmatter);
  const next: Record<string, LookEntry> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (v !== null) next[k] = own === null ? { ...v } : { ...v, of: own };
  }
  const out = writeSeen(text, next, parsed.frontmatter[SEEN_KEY]);
  if (out === null) throw new Error("entries");
  return out;
}
