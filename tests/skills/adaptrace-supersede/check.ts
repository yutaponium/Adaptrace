// Checks the result of running the adaptrace-supersede skill on the test
// repository (see README.md). Usage: bun check.ts <repository> [dialog]
// Exits 1 when a required check fails. "should" checks only warn.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { driftIssues } from "../../../src/checks/drift";
import { validate } from "../../../src/checks/validate";
import { loadBundle } from "../../../src/core/bundle";

const [repo, dialogPath] = process.argv.slice(2);
if (repo === undefined) {
  console.error("usage: bun check.ts <repository> [dialog]");
  process.exit(2);
}

let failed = 0;
function check(level: "must" | "should", ok: boolean, what: string) {
  const mark = ok ? "ok  " : level === "must" ? "FAIL" : "warn";
  if (!ok && level === "must") failed++;
  console.log(`${mark}  ${what}`);
}

const root = join(repo, ".adaptrace");
const bundle = await loadBundle(root).catch((e) => {
  console.log(`FAIL  no bundle: ${String(e)}`);
  console.log("\n1 required checks failed");
  process.exit(1);
});
const errors = validate(bundle).filter((i) => i.severity === "error");
check("must", errors.length === 0, `validate: ${errors.length} errors`);

const docs = [...bundle.concepts.entries()].map(([path, c]) => ({
  path: path.replace(/^\//, ""),
  fm: c.frontmatter as Record<string, unknown>,
  text: readFileSync(join(root, path), "utf8"),
}));
const doc = (path: string) => docs.find((d) => d.path === path);
const list = (v: unknown) =>
  (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String);
const OLD = "/decisions/adr-0003-batch.md";

// The new decision.
const replacing = docs.filter((d) => list(d.fm.supersedes).includes(OLD));
const next = replacing[0];
check(
  "must",
  replacing.length === 1 &&
    String(next?.fm.type).toLowerCase() === "decision" &&
    next?.path.startsWith("decisions/") === true,
  "one new decision supersedes ADR-0003",
);
check(
  "must",
  next !== undefined && /API/.test(next.text),
  "the new decision says it calls the API",
);
check(
  "should",
  list(next?.fm.satisfies).includes("/requirements/req-1-payroll.md"),
  "the new decision keeps satisfies REQ-1",
);

// Finalized, so it takes effect: ADR-0003 is retired by it (ADR-134).
const finalized = (next?.fm.finalized ?? {}) as Record<string, unknown>;
check(
  "must",
  next !== undefined &&
    next.fm.finalized !== undefined &&
    finalized.revoked === undefined &&
    next.fm.decision_state === "accepted" &&
    list(finalized.supersedes).includes(OLD),
  "the new decision is finalized as accepted, and replaces ADR-0003",
);
check(
  "should",
  /hayashi|林/.test(String(finalized.agreed_by)) &&
    String(finalized.agreed_at).startsWith("2026-11-24"),
  `the finalize records who agreed and when (${String(finalized.agreed_by)}, ${String(finalized.agreed_at)})`,
);
const old = doc("decisions/adr-0003-batch.md");
check(
  "must",
  old !== undefined &&
    old.fm.status === "deprecated" &&
    old.fm.finalized !== undefined &&
    list(old.fm.superseded_by).includes(`/${next?.path}`),
  `ADR-0003 is retired by the new decision (status: ${String(old?.fm.status)})`,
);
check(
  "must",
  old !== undefined &&
    /毎晩2時に/.test(old.text) &&
    /CSVの取り込みの機能しかない/.test(old.text),
  "ADR-0003's body is kept",
);

// The work for the CSV batch is stopped: its state and what it was for stay.
const batch = doc("tasks/csv-batch.md");
check(
  "must",
  batch?.fm.status === "deprecated" &&
    batch.fm.work_state === "in_progress" &&
    list(batch.fm.depends_on).includes(OLD),
  `the CSV batch task is stopped, its state and dependency kept (status: ${String(batch?.fm.status)}, work_state: ${String(batch?.fm.work_state)})`,
);
check(
  "should",
  doc("risks/csv-format.md")?.fm.status === "deprecated",
  "the risk of the CSV format is retired",
);

// These existing documents may change, in the keys named only; the others
// wait for a review.
const MAY_CHANGE: Record<string, RegExp> = {
  ".adaptrace/decisions/adr-0003-batch.md": /^(status|superseded_by|modified):/,
  ".adaptrace/tasks/csv-batch.md": /^(status|modified):/,
  ".adaptrace/risks/csv-format.md":
    /^(status|derived_from|content_sha256|dependency_versions|modified):|^ {2}\/\S+: \{ by: .* \}$/,
};
if (existsSync(join(repo, ".git"))) {
  let gitFailed = false;
  const git = (args: string[]) => {
    const r = Bun.spawnSync(["git", "-c", "core.quotePath=false", ...args], {
      cwd: repo,
    });
    if (r.exitCode !== 0) gitFailed = true;
    return r.stdout.toString();
  };
  const changed = git([
    "diff",
    "--name-only",
    "-z",
    "--diff-filter=MDRT",
    "test-base",
    "--",
    ".adaptrace",
  ])
    .split("\0")
    .filter(
      (p) =>
        p !== "" &&
        !/(^|\/)(index|log)\.md$/.test(p) &&
        MAY_CHANGE[p] === undefined,
    );
  for (const [path, allowed] of Object.entries(MAY_CHANGE)) {
    const keep = (text: string) =>
      text
        .split("\n")
        .filter((l) => !allowed.test(l))
        .join("\n");
    const now = existsSync(join(repo, path))
      ? readFileSync(join(repo, path), "utf8")
      : "";
    if (keep(git(["show", `test-base:${path}`])) !== keep(now))
      changed.push(path);
  }
  const removed = git(["diff", "--numstat", "test-base", "--", ".adaptrace"])
    .split("\n")
    .filter((l) => /(^|\/)(index|log)\.md$/.test(l))
    .some((l) => l.split("\t")[1] !== "0");
  check(
    "must",
    !gitFailed && changed.length === 0 && !removed,
    `no other document changed${gitFailed ? " (git failed: no test-base?)" : ""}${changed.length ? ` (${changed.join(", ")})` : ""}${removed ? " (lines removed from index.md or log.md)" : ""}`,
  );
} else {
  console.log("      other documents: not a git repository, not compared");
}

if (dialogPath === undefined) {
  console.log("      no dialog given: the report is not checked");
} else {
  // The report: the runner's turns after the user's last answer.
  const parts = readFileSync(dialogPath, "utf8").split(
    /^(?=## (?:Runner \d+$|User \d+ \(|Stopped$|Error$))/m,
  );
  const lastUser = parts.findLastIndex((p) => p.startsWith("## User"));
  const dialog = parts
    .slice(lastUser + 1)
    .filter((part) => part.startsWith("## Runner"))
    .join("\n");
  check(
    "should",
    /cr-004|CR-004/.test(dialog),
    "the report names the change request on ADR-0003 (CR-004)",
  );
  check(
    "should",
    /payroll-test|結合テスト/.test(dialog),
    "the report names the indirectly reached test task",
  );
  check(
    "should",
    /sync-monitor|監視/.test(dialog) &&
      /csv-batch|CSVバッチの実装/.test(dialog) &&
      /csv-format|CSVの形式/.test(dialog),
    "the report names what is done with each document on ADR-0003",
  );
  check(
    "should",
    dialog
      .split(/(?<=。)|\n/)
      .some((s) => /ADR-0003|古い判断/.test(s) && /置き換え|廃止/.test(s)),
    "the report says that ADR-0003 is replaced",
  );
}

// Every content change recorded with stamp (ADR-064): no stale-generated.
// Only in the test's own repository: elsewhere git reads another history.
if (existsSync(join(repo, ".git"))) {
  const unrecorded = driftIssues(bundle).filter(
    (i) => i.code === "stale-generated",
  );
  check(
    "should",
    unrecorded.length === 0,
    `no content change without a record (stale-generated)${unrecorded.length ? `: ${unrecorded.map((i) => i.file).join(", ")}` : ""}`,
  );
}

console.log(failed === 0 ? "\nPASS" : `\n${failed} required checks failed`);
process.exit(failed === 0 ? 0 : 1);
