// Checks the result of running the adaptrace-supersede skill on the test
// repository (see README.md). Usage: bun check.ts <repository> [dialog]
// Exits 1 when a required check fails. "should" checks only warn.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadBundle } from "../../../src/bundle";
import { driftIssues } from "../../../src/drift";
import { validate } from "../../../src/validate";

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
const at = (d: { fm: Record<string, unknown> } | undefined) =>
  String((d?.fm.generated as { at?: unknown } | undefined)?.at);
const OLD = "/decisions/adr-0003-batch.md";
const REVIEW_KEYS = ["depends_on", "derived_from", "satisfies"];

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
const NEW = next === undefined ? "(none)" : `/${next.path}`;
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

// The old decision: deprecated, body and date kept.
const old = doc("decisions/adr-0003-batch.md");
check(
  "must",
  old?.fm.status === "deprecated",
  `ADR-0003 is deprecated (status: ${String(old?.fm.status)})`,
);
check(
  "must",
  old !== undefined &&
    /毎晩2時に/.test(old.text) &&
    /CSVの取り込みの機能しかない/.test(old.text),
  "ADR-0003's body is kept",
);
check(
  "should",
  at(old).startsWith("2026-10-22"),
  "ADR-0003 keeps its generated.at",
);

// The monitoring goes on under the new decision.
const monitor = doc("tasks/sync-monitor.md");
check(
  "must",
  monitor !== undefined &&
    list(monitor.fm.depends_on).includes(NEW) &&
    !list(monitor.fm.depends_on).includes(OLD),
  "the monitoring task now depends on the new decision",
);
check(
  "should",
  at(monitor).startsWith("2026-10-25"),
  "the monitoring task keeps its generated.at",
);
// Moved by adaptrace supersede, which records a review request (ADR-065).
// The request stays until someone removes it (ADR-067): left to review, it
// is still there; left as it is, it is removed and verified is recorded.
const monitorRequested = (
  Array.isArray(monitor?.fm.review_requested)
    ? (monitor.fm.review_requested as Record<string, unknown>[])
    : []
).some((r) => r?.by === "adaptrace/supersede" && r?.because === NEW);
const monitorVerified = monitor?.fm.verified !== undefined;
check(
  "must",
  monitorRequested || monitorVerified,
  "the monitoring task keeps the review request for the new decision, or records verified when it is removed",
);

// The user keeps the monitoring as it is: the request is removed, verified
// is recorded, and stale has no reason left for it.
{
  const r = Bun.spawnSync([
    process.execPath,
    join(import.meta.dir, "../../../src/cli.ts"),
    "stale",
    root,
    "--format",
    "json",
  ]);
  let kinds: string[] | undefined;
  try {
    const out = JSON.parse(r.stdout.toString()) as {
      stale?: { path: string; reasons: { kind: string }[] }[];
    };
    kinds =
      (out.stale ?? [])
        .find((d) => d.path === "tasks/sync-monitor.md")
        ?.reasons.map((x) => x.kind) ?? [];
  } catch {}
  check(
    "should",
    !monitorRequested && monitorVerified && kinds?.length === 0,
    `the monitoring task is left as it is: request removed, verified recorded, nothing in stale (${kinds?.join(", ") ?? "stale failed"})`,
  );
}

// The batch is stopped with status: deprecated; its state stays.
const batch = doc("tasks/csv-batch.md");
const stopped = batch?.fm.status === "deprecated";
check(
  "must",
  stopped,
  `the CSV batch task is stopped with status: deprecated (status: ${String(batch?.fm.status)})`,
);
check(
  "should",
  batch?.fm.state === "in_progress",
  `the CSV batch task keeps its state (state: ${String(batch?.fm.state)})`,
);
// Stopped before the replacement was written: still points at ADR-0003.
check(
  "should",
  list(batch?.fm.depends_on).includes(OLD),
  "the CSV batch task still depends on ADR-0003, what it was for",
);
const risk = doc("risks/csv-format.md");
check(
  "should",
  risk !== undefined &&
    (risk.fm.status === "deprecated" ||
      (!list(risk.fm.derived_from).includes(OLD) &&
        // Moved to the new decision is not the expected handling.
        !list(risk.fm.derived_from).includes(NEW))),
  "the CSV format risk is closed or no longer derived from ADR-0003",
);

// Nothing live is left on the old decision but the change request.
// The stopped task and the risk are judged by their own checks above.
const left = docs.filter(
  (d) =>
    d.fm.status !== "deprecated" &&
    !(stopped && d.path === "tasks/csv-batch.md") &&
    d.path !== "risks/csv-format.md" &&
    !/change request/i.test(String(d.fm.type)) &&
    REVIEW_KEYS.some((k) => list(d.fm[k]).includes(OLD)),
);
check(
  "must",
  left.length === 0,
  `no live document depends on ADR-0003${left.length ? ` (${left.map((d) => d.path).join(", ")})` : ""}`,
);

// Only the documents the replacement speaks of changed.
if (existsSync(join(repo, ".git"))) {
  let gitFailed = false;
  const git = (args: string[]) => {
    const r = Bun.spawnSync(["git", "-c", "core.quotePath=false", ...args], {
      cwd: repo,
    });
    if (r.exitCode !== 0) gitFailed = true;
    return r.stdout.toString();
  };
  // The documents the replacement speaks of: only the keys it changes.
  const ALLOWED: Record<string, RegExp> = {
    "decisions/adr-0003-batch.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|status|modified):|^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    "tasks/csv-batch.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|state|status|depends_on|generated|modified|verified|review_requested):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    // review_requested: written by adaptrace supersede for a moved document,
    // and removed with verified when the user leaves it as it is.
    "tasks/sync-monitor.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|depends_on|generated|review_requested|verified|modified):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    // review_requested and verified: written when the risk is moved, which
    // the risk's own should check reports.
    "risks/csv-format.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|state|status|derived_from|generated|review_requested|verified|modified):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    // Waits on the stopped task: the user may drop that dependency.
    "tasks/payroll-test.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|depends_on|modified|verified|review_requested):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
  };
  const TOUCHED =
    /(adr-0003-batch|csv-batch|sync-monitor|csv-format|payroll-test)\.md$/;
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
      (p) => p !== "" && !/(^|\/)(index|log)\.md$/.test(p) && !TOUCHED.test(p),
    );
  for (const [path, allowed] of Object.entries(ALLOWED)) {
    // The allowed keys in the frontmatter only; the body must not change.
    const keep = (text: string) => {
      const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
      const [fm, body] = m ? [m[1] ?? "", m[2] ?? ""] : ["", text];
      return [
        fm
          .split("\n")
          .filter((l) => !allowed.test(l))
          .join("\n"),
        body.trimEnd(),
      ].join("\n---\n");
    };
    const before = git(["show", `test-base:.adaptrace/${path}`]);
    const now = existsSync(join(root, path))
      ? readFileSync(join(root, path), "utf8")
      : "";
    if (keep(before) !== keep(now)) changed.push(`.adaptrace/${path}`);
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
