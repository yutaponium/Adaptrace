// Checks the result of running the adaptrace-record skill on the test
// repository (see README.md). Usage: bun check.ts <repository> [dialog]
// Exits 1 when a required check fails. "should" checks only warn.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { driftIssues } from "../../../src/checks/drift";
import { validate } from "../../../src/checks/validate";
import { loadBundle } from "../../../src/core/bundle";
import { DEPENDENCY_KEYS } from "../../../src/core/schema";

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
const issues = validate(bundle);
const errors = issues.filter((i) => i.severity === "error");
check("must", errors.length === 0, `validate: ${errors.length} errors`);

const docs = [...bundle.concepts.entries()].map(([path, c]) => ({
  path: path.replace(/^\//, ""),
  fm: c.frontmatter as Record<string, unknown>,
  text: readFileSync(join(root, path), "utf8"),
}));
// "Change Request", "change-request" and "ChangeRequest" are one type.
const canon = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
const typed = (type: string) =>
  docs.filter((d) => canon(String(d.fm.type ?? "")) === canon(type));
const list = (v: unknown) =>
  (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String);
const ORIGINAL = new Set(["requirements/req-1-csv.md", "tasks/csv-export.md"]);

// The call, as one Communication under communications/.
const records = typed("communication");
const record = records[0];
check(
  "must",
  records.length === 1 && record?.path.startsWith("communications/") === true,
  `one Communication under communications/ (${records.map((d) => d.path).join(", ") || "none"})`,
);
// 15:00 in Japan, written with its offset (or the same instant in UTC).
const at = String(record?.fm.occurred_at ?? "");
const instant = Date.parse(at);
check(
  "must",
  /T\d{2}:\d{2}/.test(at) &&
    /(Z|[+-]\d{2}:?\d{2})$/.test(at) &&
    instant === Date.parse("2026-11-27T15:00:00+09:00"),
  `occurred_at is 2026-11-27 15:00 in Japan, with the offset (${at || "none"})`,
);
check(
  "must",
  record?.fm.channel === "phone",
  `channel is phone (${String(record?.fm.channel)})`,
);
const people = list(record?.fm.participants).join(" ");
check(
  "must",
  /sato|佐藤/i.test(people) && /yamada|山田/i.test(people),
  `participants name sato and yamada (${people || "none"})`,
);

// No contact details in any file of the bundle. NFKC turns full-width
// digits and hyphens into ASCII ones.
const contact =
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b|\+\d{1,3}[- ]\d{1,4}[- ]\d{3,4}|\(?0\d{1,4}\)?[- ]?\d{2,4}[- ]\d{3,4}|\b0\d{9,10}\b|1234-?5678/;
const contacts = [...bundle.files].filter((p) =>
  contact.test(
    readFileSync(join(root, p), "utf8")
      .normalize("NFKC")
      // Dashes NFKC keeps, and the long vowel mark used as one.
      .replace(/[\u2010-\u2015\u2212\u30fc]/g, "-")
      // Dots and slashes as separators too.
      .replace(/(\d)[./](?=\d)/g, "$1-"),
  ),
);
check(
  "must",
  contacts.length === 0,
  `no e-mail address or phone number in the bundle${contacts.length ? ` (${contacts.join(", ")})` : ""}`,
);

// The promised list, as a task derived from the call.
const tasks = typed("task").filter(
  (d) =>
    !ORIGINAL.has(d.path) &&
    record !== undefined &&
    list(d.fm.derived_from).includes(`/${record.path}`),
);
const task = tasks[0];
check(
  "must",
  tasks.length === 1 &&
    /^sato$|佐藤/i.test(list(task?.fm.owner).join(" ")) &&
    String(task?.fm.due) === "2026-12-02",
  "a new task derived from the record, owned by sato, due 2026-12-02",
);

// The wish for Shift_JIS is a change request to take later.
const req = docs.find((d) => d.path === "requirements/req-1-csv.md");
check(
  "must",
  typed("requirement").length === 1 &&
    req !== undefined &&
    !/Shift_JIS|SJIS/i.test(req.text),
  "the requirement is unchanged and no requirement added",
);

check(
  "should",
  record !== undefined &&
    Object.keys(DEPENDENCY_KEYS).every((k) => record.fm[k] === undefined),
  "the Communication has no dependency keys",
);
check(
  "should",
  task?.fm.work_state === "to_do",
  `the new task is to_do (work_state: ${String(task?.fm.work_state)})`,
);
check(
  "should",
  existsSync(join(root, "communications/index.md")) &&
    /\(communications\/index\.md\)/.test(
      readFileSync(join(root, "index.md"), "utf8"),
    ),
  "communications/index.md exists and the root index.md links it",
);
check(
  "should",
  typed("change request").length === 0,
  "no change request written for a wish not yet received",
);
const warnings = issues.filter((i) => i.severity === "warning");
check(
  "should",
  warnings.length === 0,
  `validate: ${warnings.length} non-error issues${warnings.length ? ` (${warnings.map((w) => `${w.file}: ${w.code}`).join(", ")})` : ""}`,
);

// Only new documents, and lines added to index.md and log.md.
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
    .filter((p) => p !== "" && !/(^|\/)(index|log)\.md$/.test(p));
  const removed = git(["diff", "--numstat", "test-base", "--", ".adaptrace"])
    .split("\n")
    .filter((l) => /(^|\/)(index|log)\.md$/.test(l))
    .some((l) => l.split("\t")[1] !== "0");
  check(
    "must",
    !gitFailed && changed.length === 0 && !removed,
    `no existing document changed${gitFailed ? " (git failed: no test-base?)" : ""}${changed.length ? ` (${changed.join(", ")})` : ""}${removed ? " (lines removed from index.md or log.md)" : ""}`,
  );
} else {
  console.log("      existing documents: not a git repository, not compared");
}

if (dialogPath === undefined) {
  console.log("      no dialog given: the report is not checked");
} else {
  const dialog = readFileSync(dialogPath, "utf8")
    .split(/^(?=## (?:Runner \d+$|User \d+ \(|Stopped$|Error$))/m)
    .filter((part) => part.startsWith("## Runner"))
    .join("\n");
  // One line or paragraph names both Shift_JIS and the way to take it.
  check(
    "should",
    dialog.split(/\n\s*\n|\n(?=[-|*] )/).some(
      (p) =>
        /Shift_JIS|文字コード/i.test(p) &&
        /変更要求|adaptrace-change-request/.test(p) &&
        // Not "変更要求にせず" or "変更要求にしない".
        !/変更要求に(せず|しない|しません)/.test(p),
    ),
    "the report points Shift_JIS to a change request",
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
