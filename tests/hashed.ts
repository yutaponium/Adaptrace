// A test helper: adds the content hash to the latest records of the
// documents of a bundle copied for a test, as stamp --backfill does, but
// without the git check. Since v3.0.0, commands that write a record refuse
// a document whose latest record has no hash (the fixtures were written
// before hashes).
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { planBackfill, planVouched } from "../src/backfill";
import { loadBundle } from "../src/bundle";
import { run } from "../src/cli";
import { formatStamp } from "../src/cli/commands/stamp";
import {
  atOption,
  openBundle,
  readerFor,
  UsageError,
  writeChanges,
} from "../src/cli/shared";
import { latestRecords } from "../src/drift";
import { editFrontmatter, parseDocument } from "../src/frontmatter";
import { recordHash, textHashedStamp } from "../src/hash";
import { findConcept } from "../src/impact";
import { stampToJson } from "../src/output";
import { proposeFiles } from "../src/propose";
import { planStamp } from "../src/stamp";

// `only` picks the documents (bundle paths); default all. With `again`, a
// hash there is replaced with the one of the content now, as for a fixture
// edited by the test before it runs the command.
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
    if (latest.length === 0) continue;
    if (latest.some((e) => typeof e !== "object")) continue;
    if (!again && latest.some((e) => recordHash(e).kind !== "none")) continue;
    const hashed = (e: unknown) =>
      textHashedStamp(e as Record<string, unknown>, before, c.path);
    const set: Record<string, unknown> = {};
    if (latest.includes(fm.generated)) set.generated = hashed(fm.generated);
    const v = fm.verified;
    if (
      Array.isArray(v) ? v.some((e) => latest.includes(e)) : latest.includes(v)
    ) {
      set.verified = Array.isArray(v)
        ? v.map((e) => (latest.includes(e) ? hashed(e) : e))
        : hashed(v);
    }
    // A review request among the latest records takes the hash as well.
    const r = fm.review_requested;
    if (Array.isArray(r) && r.some((e) => latest.includes(e))) {
      set.review_requested = r.map((e) => (latest.includes(e) ? hashed(e) : e));
    }
    writeFileSync(file, editFrontmatter(before, set));
  }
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
    const bundle = await openBundle(asBundle ? docs[0] : bundleDir);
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
    const stamp = { by: by ?? "adaptrace/test", at: atOption(atGiven) };
    // Named: on the word of --by, without git (ADR-085).
    const plan =
      paths === undefined
        ? planBackfill(bundle, readerFor(bundle.root), stamp)
        : planVouched(bundle, paths, readerFor(bundle.root), stamp);
    if ("error" in plan) throw new UsageError(plan.error);
    const set = proposeFiles(bundle, plan.changes);
    const errors = set.newIssues.some((i) => i.severity === "error");
    const { written, writeError } = await writeChanges(
      bundle.root,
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
