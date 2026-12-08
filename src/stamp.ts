// stamp (ADR-064, ADR-070): records, for a document a person edited by
// hand, that its content was changed (generated) or reviewed with no
// change of meaning (verified), with the hash of the content as it is now.
// --backfill adds the hash to the latest record of documents written
// before hashes, once git shows their content was not changed after it.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Bundle } from "./bundle";
import { CLOCK_AHEAD_MS, gitDrift, latestRecords } from "./drift";
import {
  addVerified,
  comments,
  editFrontmatter,
  frontmatterLines,
  parseDocument,
} from "./frontmatter";
import { buildGraph, conceptAt } from "./graph";
import { contentHash, recordHash, sameHash, textHashedStamp } from "./hash";
import { git, lastUpdated, reviewRequests } from "./history";
import { stale } from "./impact";
import { resolvePath } from "./links";
import { DATETIME, DEPENDENCY_KEYS } from "./schema";
import { type Stamp, withModified } from "./stamps";
import { validate } from "./validate";

// The time of a latest record of `fm` that a commit of the history (any
// branch) under `root` added or removed, false for none, or null when git
// cannot search. A record written by an adoption is new to it.
function recordTimes(fm: Record<string, unknown>): string[] {
  return latestRecords(fm).flatMap((e) => {
    const at =
      e !== null && typeof e === "object"
        ? (e as Record<string, unknown>).at
        : undefined;
    return typeof at === "string" ? [at] : [];
  });
}

// Whether a commit of the history (any branch) under `root` added or
// removed text matching `pattern`, or null when git cannot search.
function historyHas(root: string, pattern: string[]): boolean | null {
  // The repository's root, as a path from `root`: git() reads pathspecs
  // literally, so ":/" is no magic there.
  const cdup = git(root, ["rev-parse", "--show-cdup"]);
  if (cdup === null) return null;
  const top = cdup.trim() === "" ? "." : cdup.trim();
  const found = git(root, [
    "log",
    "--all",
    // The root commit too, whatever log.showRoot says, and merges.
    "--root",
    "-m",
    // Commits only the reflog holds (a reset), and the raw text, not
    // what a textconv driver shows.
    "--reflog",
    "--no-textconv",
    "--format=%H",
    "-n",
    "1",
    ...pattern,
    "--",
    top,
  ]);
  return found === null ? null : found.trim() !== "";
}

// One search for all the times: in the usual adoption none is found, and
// then each needs no search of its own.
function seedSeen(
  root: string,
  times: string[],
  cache: Map<string, boolean | null>,
): void {
  const fresh = [...new Set(times)].filter((t) => !cache.has(t));
  if (fresh.length === 0) return;
  const alternation = fresh
    .map((t) => t.replace(/[.+*?()|^$\\[\]{}]/g, "\\$&"))
    .join("|");
  if (historyHas(root, ["--pickaxe-regex", `-S(${alternation})`]) === false) {
    for (const t of fresh) cache.set(t, false);
  }
}

// The time of a latest record of `fm` that a commit of the history added
// or removed, false for none, or null when git cannot search. A record
// written by an adoption is new to it.
function recordSeen(
  root: string,
  fm: Record<string, unknown>,
  cache: Map<string, boolean | null>,
): string | false | null {
  for (const at of recordTimes(fm)) {
    let seen = cache.get(at);
    if (seen === undefined) {
      seen = historyHas(root, [`-S${at}`]);
      cache.set(at, seen);
    }
    if (seen === null) return null;
    if (seen) return at;
  }
  return false;
}

// Whether a .git (a directory, or a file for a worktree) is at `dir` or
// above it.
function insideRepository(dir: string): boolean {
  let current = resolve(dir);
  for (;;) {
    if (existsSync(join(current, ".git"))) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

export interface StampChange {
  path: string;
  before: string;
  text: string;
  // The record written, or the one the hash was added to.
  record: "generated" | "verified";
}

export interface StampPlan {
  changes: StampChange[];
  // Documents left as they are, with the reason (backfill).
  skipped: { path: string; reason: string }[];
}

// The documents among `paths` that validate reports an error for: they
// are fixed first, as new and supersede do. A dependency whose document is
// gone is not: the record comes first, and link removes it after (it
// refuses a document changed without a record), as review records it.
export function withErrors(bundle: Bundle, paths: string[]): string[] {
  const errors = new Set(
    validate(bundle)
      .filter((i) => i.severity === "error" && i.code !== "dependency-target")
      .map((i) => i.file),
  );
  // Other dependency-target errors (a URL, a path outside the bundle, a
  // file that is not a document) still stop it.
  for (const u of buildGraph(bundle).unresolved) {
    if (u.kind !== "references" && u.reason !== "missing") errors.add(u.from);
  }
  return paths.filter((p) => errors.has(p));
}

// What stale reads of a bundle, which does not change while it is read.
interface StaleState {
  report: ReturnType<typeof stale>;
  graph: ReturnType<typeof buildGraph>;
  updated: ReturnType<typeof lastUpdated>;
}
const staleStates = new WeakMap<Bundle, StaleState>();

// The dependencies of the document at `path` that changed after it was
// last looked at (older-than-dependency in stale), but for `skip`: a new
// verified would settle them too, though nobody reviewed the document
// against them (ADR-072). So would settle's generated, which is checked
// too; stamp's generated records an edit, and is not. A document with no
// date is older than every dependency that has one.
export function hiddenDependencies(
  bundle: Bundle,
  path: string,
  skip: Iterable<string> = [],
): string[] {
  const left = new Set(skip);
  // Once per bundle: stamp and assess check many documents of one bundle.
  let state = staleStates.get(bundle);
  if (state === undefined) {
    const graph = buildGraph(bundle);
    const updated = lastUpdated(bundle);
    state = { report: stale(bundle, graph, updated), graph, updated };
    staleStates.set(bundle, state);
  }
  const { report, graph, updated } = state;
  // The documents of its review requests: stale lists the document for
  // each while the request is there, so a record now hides none of them.
  const concept = bundle.concepts.get(path);
  if (concept !== undefined) {
    for (const r of reviewRequests(concept)) {
      if (r.because === null) continue;
      const resolved = resolvePath(r.because, path);
      const t = resolved === null ? null : conceptAt(bundle, resolved);
      if (t !== null) left.add(t);
    }
  }
  const found = report.unknown.includes(path)
    ? graph.edges
        .filter(
          (e) =>
            e.from === path &&
            DEPENDENCY_KEYS[e.kind as keyof typeof DEPENDENCY_KEYS]
              ?.propagates === true &&
            updated.has(e.to) &&
            bundle.concepts.get(e.to)?.frontmatter.status !== "deprecated",
        )
        .map((e) => e.to)
    : (report.stale.find((d) => d.path === path)?.reasons ?? [])
        .filter((r) => r.kind === "older-than-dependency")
        .map((r) => r.dependency)
        .filter((d): d is string => d !== undefined);
  return [...new Set(found.filter((d) => !left.has(d)))].sort();
}

// The refusal for hiddenDependencies, or null when there are none.
export function hiddenError(
  bundle: Bundle,
  path: string,
  skip: Iterable<string>,
  option = "--ack",
): string | null {
  const hidden = hiddenDependencies(bundle, path, skip);
  if (hidden.length === 0) return null;
  return `${path} is older than ${hidden.join(", ")}, which it depends on: this record would count as a review of those changes too; review the document against them, then give ${option} for each`;
}

// The time to record at for a document (frontmatter `fm`): not before its
// latest record, nor before modified. Without --at (`given`), one second
// after one a little ahead (another writer moved it there, or a clock
// ahead), as the other writers do.
export function recordStamp(
  path: string,
  fm: Record<string, unknown>,
  stamp: Stamp,
  given: boolean,
): Stamp | { error: string } {
  const latest = Math.max(
    ...[
      ...latestRecords(fm).map((e) =>
        typeof e === "object" && e !== null
          ? (e as Record<string, unknown>).at
          : e,
      ),
      (fm.modified as Record<string, unknown> | null | undefined)?.at,
    ]
      .filter((v): v is string => typeof v === "string" && DATETIME.test(v))
      .map((v) => new Date(v).getTime()),
    Number.NEGATIVE_INFINITY,
  );
  // A date ahead of the clock cannot be passed: --at must not be in the
  // future, so the date itself is fixed first.
  if (latest > Date.now() + CLOCK_AHEAD_MS) {
    return {
      error: `${path} has a record or modified in the future; fix that date by hand first`,
    };
  }
  let docStamp = stamp;
  if (
    !given &&
    latest >= new Date(stamp.at).getTime() &&
    Number.isFinite(latest)
  ) {
    docStamp = {
      ...stamp,
      at: new Date(latest + 1000).toISOString().replace(/\.\d{3}Z$/, "Z"),
    };
  }
  if (new Date(docStamp.at).getTime() < latest) {
    return {
      error: `${path} has a record or modified later than ${stamp.at}; give a later --at`,
    };
  }
  return docStamp;
}

// generated (or, with `verified`, a new entry of verified) for each of
// `paths` (bundle paths), at `stamp`, with the hash of the content as it
// is; modified too (ADR-063). Review requests are left: removing their
// entry settles them (ADR-067).
export function planStamp(
  bundle: Bundle,
  paths: string[],
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    verified?: boolean;
    given?: boolean;
    // Dependencies whose changes the person looked at too (--ack), and
    // false to leave the check to the caller (ADR-072).
    ack?: string[];
    check?: boolean;
    // false: the caller checked the errors of the text it passes.
    errors?: boolean;
  } = {},
): StampPlan | { error: string } {
  const broken = options.errors === false ? [] : withErrors(bundle, paths);
  if (broken.length > 0) {
    return {
      error: `validate reports errors in ${broken.join(", ")}; fix them first`,
    };
  }
  const changes: StampChange[] = [];
  for (const path of [...new Set(paths)]) {
    const before = read(path);
    // Not before the latest record, nor before modified: an older record
    // would not be the latest, so it would settle nothing, and modified
    // would go back.
    const parsed = parseDocument(before);
    let docStamp = stamp;
    if (parsed.ok && parsed.frontmatter !== null) {
      const fm = parsed.frontmatter;
      // generated for a content that has not changed since its record
      // would make what depends on it look out of date for nothing.
      if (!options.verified) {
        // The latest record's hash only: a content that matches a review
        // request (rewritten by supersede) has changed since the record.
        // A latest verified that matches is a review: the meaning change
        // it may have missed is still recorded with generated.
        const now = contentHash(fm, parsed.body, path);
        if (
          latestRecords(fm).some((e) => {
            if (e !== fm.generated) return false;
            const r = recordHash(e);
            return r.kind === "hash" && sameHash(r.hash, now);
          })
        ) {
          return {
            error: `${path}: its content has not changed since its latest record: no record is needed for a change of other keys (set only modified); to record a review, use --verified`,
          };
        }
      }
      const timed = recordStamp(path, fm, stamp, options.given ?? false);
      if ("error" in timed) return timed;
      docStamp = timed;
    }
    // A review moves the document past every dependency: one changed
    // since must have been looked at too (ADR-072).
    if (options.verified && options.check !== false) {
      const refused = hiddenError(bundle, path, options.ack ?? []);
      if (refused !== null) return { error: refused };
    }
    const record = textHashedStamp({ ...docStamp }, before, path);
    if (!("sha256" in record)) {
      return { error: `${path} cannot be read; fix its frontmatter first` };
    }
    let text: string | null;
    if (options.verified) {
      text = addVerified(before, record);
      if (text === null) {
        return {
          error: `${path}: could not add to verified without losing an earlier entry; edit it by hand`,
        };
      }
    } else {
      // A new generated takes the place of the one there, keeping its
      // other items (as supersede does), and of the legacy timestamp.
      const g = parsed.ok ? parsed.frontmatter?.generated : undefined;
      const kept =
        g !== null && typeof g === "object" && !Array.isArray(g)
          ? (g as Record<string, unknown>)
          : {};
      text = editFrontmatter(before, { generated: { ...kept, ...record } }, [
        "timestamp",
      ]);
      if (comments(text) < comments(before)) {
        return {
          error: `${path}: writing generated would remove a comment in the frontmatter; edit it by hand`,
        };
      }
      // One generated, as intended, and no timestamp left (a quoted key is
      // not edited but added again).
      const back = parseDocument(text);
      const keyLines = frontmatterLines(text).filter((l) =>
        /^(["']?)(generated|timestamp)\1\s*:/.test(l),
      ).length;
      if (
        !back.ok ||
        keyLines !== 1 ||
        back.frontmatter?.timestamp !== undefined ||
        JSON.stringify(back.frontmatter?.generated) !==
          JSON.stringify({ ...kept, ...record })
      ) {
        return {
          error: `${path}: generated cannot be written safely (a quoted key, for example); edit it by hand`,
        };
      }
    }
    changes.push({
      path,
      before,
      text: withModified(text, docStamp),
      record: options.verified ? "verified" : "generated",
    });
  }
  return { changes, skipped: [] };
}

// The hash added to the latest record of each document that has none yet
// (ADR-064), when git shows its content was not changed after that record:
// a hash of a content changed without a record would hide that change.
// modified moves too (ADR-063). Refused outside git, before the first
// commit, and where git cannot read the history (a shallow clone).
// `named`: the documents the person named (stamp --backfill <document>...).
// Git checks them where it can; where it cannot (not committed, outside git,
// no record in the commits read), the word of --by that the content is as
// recorded is taken, as an adopted document written by hand needs (it keeps
// the times of its source). The trust is that of stamp: git only keeps out
// the changes it shows. A shallow clone, where git checks nothing, and a
// repository git cannot read are refused.
export function planBackfill(
  bundle: Bundle,
  read: (path: string) => string,
  stamp: Stamp,
  named?: string[],
): StampPlan | { error: string } {
  const inGit =
    git(bundle.root, ["rev-parse", "--verify", "-q", "HEAD"]) !== null;
  // Outside git only when no repository is there: git failing in one (not
  // installed, dubious ownership) is no ground to skip its checks, nor is
  // a HEAD without a commit in a repository with commits (an orphan
  // branch), whose history git could still show.
  if (
    !inGit &&
    (insideRepository(bundle.root) ||
      git(bundle.root, ["rev-parse", "--git-dir"]) !== null)
  ) {
    if (git(bundle.root, ["rev-parse", "--git-dir"]) === null) {
      return {
        error:
          "git cannot read the repository the bundle is in, so whether a content changed after its record cannot be checked; no hash is added",
      };
    }
    const any = git(bundle.root, ["rev-list", "-n", "1", "--all"]);
    if (any === null) {
      return {
        error:
          "git cannot read the repository the bundle is in, so whether a content changed after its record cannot be checked; no hash is added",
      };
    }
    if (any.trim() !== "") {
      return {
        error:
          "HEAD has no commit, but the repository has commits (an orphan branch?), so the history cannot be checked; check out a branch with commits; no hash is added",
      };
    }
  }
  if (!inGit && named === undefined) {
    return {
      error:
        "not in a git repository with a commit, so whether a content changed after its record cannot be checked; name the documents you have checked (adaptrace stamp --backfill <document>... --by <you>), or record each with adaptrace stamp <document>",
    };
  }
  const skipped: { path: string; reason: string }[] = [];
  const seenCache = new Map<string, boolean | null>();
  let seeded = false;
  const pick =
    named === undefined
      ? [...bundle.concepts.values()]
      : [...new Set(named)].flatMap((p) => {
          const c = bundle.concepts.get(p);
          return c === undefined ? [] : [c];
        });
  const candidates = pick.filter((c) => {
    const latest = latestRecords(c.frontmatter);
    if (latest.length === 0) {
      if (named !== undefined) {
        skipped.push({
          path: c.path,
          reason:
            "it has no record with a time to add the hash to: record it with adaptrace stamp",
        });
      }
      return false;
    }
    if (latest.some((e) => recordHash(e).kind !== "none")) {
      if (named !== undefined) {
        skipped.push({
          path: c.path,
          reason: "its latest record has a hash already",
        });
      }
      return false;
    }
    if (latest.some((e) => typeof e !== "object")) {
      skipped.push({
        path: c.path,
        reason:
          "its latest record is the legacy timestamp: record it with adaptrace stamp",
      });
      return false;
    }
    return true;
  });
  const unsure = new Set<string>();
  const drift = inGit ? gitDrift(bundle, candidates, unsure) : [];
  const notChecked = drift.find((i) => i.code === "stale-generated-skipped");
  // In a shallow clone git checks nothing, not even the working tree: the
  // person's word would also go over a change git could show.
  if (notChecked !== undefined) {
    return { error: `${notChecked.message}; no hash is added` };
  }
  const stale = new Set(
    drift.filter((i) => i.code === "stale-generated").map((i) => i.file),
  );
  const changes: StampChange[] = [];
  for (const concept of candidates) {
    if (stale.has(concept.path)) {
      skipped.push({
        path: concept.path,
        reason:
          "stale-generated: its content changed after its latest record; record it with adaptrace stamp (generated, or --verified for wording)",
      });
      continue;
    }
    // A rewrite by supersede from before hashes, not reviewed yet: a hash
    // in its latest record would take the rewrite as recorded, and the
    // request could then be removed without a review (ADR-070).
    // A request that is not a list (written by hand) is not read by the
    // hash check either: the same.
    const requests = concept.frontmatter.review_requested;
    if (
      requests !== undefined &&
      requests !== null &&
      (!Array.isArray(requests) ||
        requests.some((e) => recordHash(e).kind !== "hash"))
    ) {
      skipped.push({
        path: concept.path,
        reason:
          concept.frontmatter.status === "draft"
            ? "it is a draft with a review request without a hash: review it, remove the request, and record it with adaptrace stamp (settle waits for approval)"
            : "it has a review request without a hash: review it, then settle the request with adaptrace settle --changed when the meaning changed; for a wording fix, record it with adaptrace stamp --verified first, then adaptrace settle",
      });
      continue;
    }
    // Named by the person: their word where git cannot tell, only for a
    // record new to git, as an adoption writes it: when the time of its
    // latest record shows in any commit of the bundle's history, it is a
    // recorded document moved, copied or changed, whatever its name, and
    // git could not follow it (ADR-079).
    const vouched = named !== undefined && (!inGit || unsure.has(concept.path));
    if (vouched && inGit) {
      const inHead =
        git(bundle.root, ["cat-file", "-e", `HEAD:./${concept.path}`]) !== null;
      if (!seeded) {
        seeded = true;
        seedSeen(
          bundle.root,
          pick.flatMap((c) => recordTimes(c.frontmatter)),
          seenCache,
        );
      }
      const seen = recordSeen(bundle.root, concept.frontmatter, seenCache);
      if (seen !== false) {
        skipped.push({
          path: concept.path,
          reason:
            seen === null
              ? "git cannot search its history for the record, so whether this is a recorded document moved or changed cannot be told; record it with adaptrace stamp"
              : inHead
                ? "git cannot tell whether its content changed after its latest record (no record in the commits read); check it, then record it with adaptrace stamp"
                : `its record's time (${seen}) is in the git history, so it may be a recorded document moved, copied or changed, which git cannot follow; if you wrote it now with the time of its source (adopted from the same commit as another document), record it with adaptrace stamp --verified, which keeps generated (if it asks for --ack, review the newer dependencies first; do not give --ack without a review); otherwise record it with adaptrace stamp`,
        });
        continue;
      }
    }
    if (unsure.has(concept.path) && !vouched) {
      skipped.push({
        path: concept.path,
        reason:
          "git cannot tell whether its content changed after its latest record (not committed yet, or no record in the commits read); check it, then record it with adaptrace stamp, or, for a document you just wrote with the time of its source, add the hash with adaptrace stamp --backfill <document>... --by <you>",
      });
      continue;
    }
    const before = read(concept.path);
    const parsed = parseDocument(before);
    if (!parsed.ok || parsed.frontmatter === null) {
      skipped.push({ path: concept.path, reason: "cannot be read" });
      continue;
    }
    const fm = parsed.frontmatter;
    const latest = latestRecords(fm);
    const hashed = (e: unknown) =>
      textHashedStamp(e as Record<string, unknown>, before, concept.path);
    // Every latest record: generated and verified at the same instant
    // both get it, or an unhashed one would leave the document unchecked
    // (missing-content-hash).
    const set: Record<string, unknown> = {};
    if (latest.includes(fm.generated)) set.generated = hashed(fm.generated);
    if (
      Array.isArray(fm.verified)
        ? fm.verified.some((e) => latest.includes(e))
        : latest.includes(fm.verified)
    ) {
      set.verified = Array.isArray(fm.verified)
        ? fm.verified.map((e) => (latest.includes(e) ? hashed(e) : e))
        : hashed(fm.verified);
    }
    const key: "generated" | "verified" =
      "generated" in set ? "generated" : "verified";
    const edited = editFrontmatter(before, set);
    // Only when it reads back as intended, and keeps its comments:
    // nothing else lost.
    const back = parseDocument(edited);
    if (
      !back.ok ||
      Object.entries(set).some(
        ([k, v]) => JSON.stringify(back.frontmatter?.[k]) !== JSON.stringify(v),
      ) ||
      comments(edited) < comments(before)
    ) {
      skipped.push({
        path: concept.path,
        reason: `its ${key} cannot be edited safely; edit it by hand`,
      });
      continue;
    }
    // modified does not go back (an --at in the past).
    const m = (fm.modified as Record<string, unknown> | null | undefined)?.at;
    const later =
      typeof m === "string" &&
      DATETIME.test(m) &&
      new Date(m).getTime() > new Date(stamp.at).getTime();
    changes.push({
      path: concept.path,
      before,
      text: later ? edited : withModified(edited, stamp),
      record: key,
    });
  }
  return { changes, skipped };
}
