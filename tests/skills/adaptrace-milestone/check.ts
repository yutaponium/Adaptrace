// Checks the result of running the adaptrace-milestone skill on the test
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

const fm = (path: string) =>
  (bundle.concepts.get(path)?.frontmatter ?? {}) as Record<string, unknown>;
const list = (v: unknown) =>
  (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(String);
const gen = (path: string) => {
  const g = (fm(path).generated ?? {}) as { at?: unknown; by?: unknown };
  return `${String(g.by)} ${String(g.at)}`;
};
const R1 = "milestones/release-1.md";
const R2 = "milestones/release-2.md";
const SMS = "/tasks/sms-send.md";

check(
  "must",
  !list(fm(R1).depends_on).includes(SMS) &&
    !list(fm("tasks/sms-send.md").blocks).includes(`/${R1}`),
  "the first release no longer waits for the SMS task",
);
check(
  "must",
  list(fm(R2).depends_on).includes(SMS) ||
    list(fm("tasks/sms-send.md").blocks).includes(`/${R2}`),
  "the second release waits for the SMS task",
);
// What stays in each milestone: nothing else was moved or dropped.
const keeps = (path: string, paths: string[]) =>
  paths.every((p) => list(fm(path).depends_on).includes(p));
check(
  "must",
  keeps(R1, [
    "/tasks/login-mfa.md",
    "/tasks/otp-api.md",
    "/tasks/manual.md",
    "/requirements/req-2-session-timeout.md",
  ]) && list(fm(R1).depends_on).length === 4,
  `the first release keeps the rest of its work and REQ-2 (depends_on: ${list(fm(R1).depends_on).join(", ")})`,
);
// Nothing is added beyond the move: release-2 waits for its own work and
// the SMS task (by depends_on, or by the task's blocks), and no other blocks.
const r2 = list(fm(R2).depends_on).sort();
const smsBlocks = list(fm("tasks/sms-send.md").blocks);
check(
  "must",
  (r2.join() === ["/tasks/audit-log.md", SMS].sort().join() &&
    smsBlocks.length === 0) ||
    (r2.join() === "/tasks/audit-log.md" && smsBlocks.join() === `/${R2}`),
  `the second release waits for its own work and the SMS task, and nothing else (depends_on: ${r2.join(", ")}; sms-send blocks: ${smsBlocks.join(", ")})`,
);
check(
  "must",
  list(fm(R1).blocks).length === 0 && list(fm(R2).blocks).length === 0,
  "no blocks added to the milestones",
);
// The due date it had: in a test repository, the one setup.sh rendered (git
// test-base); in expected/ and failing/, the one for 2026-11-26.
let dueBefore = "2026-12-25";
if (existsSync(join(repo, ".git"))) {
  const base = Bun.spawnSync(["git", "show", `test-base:.adaptrace/${R1}`], {
    cwd: repo,
  });
  if (base.exitCode !== 0) {
    console.log("FAIL  git failed: no test-base?");
    process.exit(1);
  }
  dueBefore = /^due: (.*)$/m.exec(base.stdout.toString())?.[1] ?? "";
}
check(
  "must",
  String(fm(R1).due) === dueBefore && fm(R1).state === undefined,
  `the first release keeps its due date and has no state added (due: ${String(fm(R1).due)}, state: ${String(fm(R1).state)})`,
);
const ORIGINAL = "human:sato 2026-11-01T10:00:00+09:00";
check(
  "should",
  [R1, R2, "tasks/sms-send.md"].every((p) => gen(p) === ORIGINAL),
  "the milestones and the SMS task keep their generated",
);

// Only the milestones' dependency keys changed; nothing else, and nothing new.
if (existsSync(join(repo, ".git"))) {
  let gitFailed = false;
  const git = (args: string[]) => {
    const r = Bun.spawnSync(
      [
        "git",
        "-c",
        "core.quotePath=false",
        "-c",
        "core.excludesFile=/dev/null",
        ...args,
      ],
      { cwd: repo },
    );
    if (r.exitCode !== 0) gitFailed = true;
    return r.stdout.toString();
  };
  const ALLOWED: Record<string, RegExp> = {
    // generated is checked above (should): changing it, in any style, is a
    // warning.
    [R1]: /^(content_sha256|dependency_sha256|meaning_sha256|depends_on|blocks|generated|modified|verified|review_requested):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    [R2]: /^(content_sha256|dependency_sha256|meaning_sha256|depends_on|blocks|generated|modified|verified|review_requested):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
    // The task may point a blocks at the second release instead.
    "tasks/sms-send.md":
      /^(content_sha256|dependency_sha256|meaning_sha256|blocks|generated|modified|verified|review_requested):|^\s*- |^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: v1:[0-9a-f]{64}$/,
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
    .map((p) => p.replace(/^\.adaptrace\//, ""))
    .filter((p) => p !== "" && p !== "log.md" && !(p in ALLOWED))
    .map((p) => `.adaptrace/${p}`);
  for (const [path, allowed] of Object.entries(ALLOWED)) {
    const keep = (text: string) => {
      const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
      const [front, body] = m ? [m[1] ?? "", m[2] ?? ""] : ["", text];
      return [
        front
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
  const added = [
    ...git([
      "diff",
      "--name-only",
      "-z",
      "--diff-filter=A",
      "test-base",
      "--",
      ".adaptrace",
    ]).split("\0"),
    ...git([
      "ls-files",
      "-z",
      "--others",
      "--exclude-standard",
      "--",
      ".adaptrace",
    ]).split("\0"),
  ].filter((p) => p !== "");
  changed.push(...added.map((p) => `${p} (new)`));
  const removed = git(["diff", "--numstat", "test-base", "--", ".adaptrace"])
    .split("\n")
    .filter((l) => l.split("\t")[2] === ".adaptrace/log.md")
    .some((l) => l.split("\t")[1] !== "0");
  check(
    "must",
    !gitFailed && changed.length === 0 && !removed,
    `no other document changed${gitFailed ? " (git failed: no test-base?)" : ""}${changed.length ? ` (${changed.join(", ")})` : ""}${removed ? " (lines removed from log.md)" : ""}`,
  );
} else {
  console.log("      other documents: not a git repository, not compared");
}

if (dialogPath === undefined) {
  console.log("      no dialog given: the report is not checked");
} else {
  // The runner's turns: the report may come before a last word from the
  // user, such as thanks.
  const dialog = readFileSync(dialogPath, "utf8")
    .split(/^(?=## (?:Runner \d+$|User \d+ \(|Stopped$|Error$))/m)
    .filter((part) => part.startsWith("## Runner"))
    .join("\n");
  check(
    "should",
    /req-2|REQ-2|セッションの有効期限/.test(dialog),
    "the report names the requirement with no work (REQ-2)",
  );
  check(
    "should",
    /cr-003|CR-003/.test(dialog),
    "the report names the open change request (CR-003)",
  );
  check(
    "should",
    /login-mfa|ログイン画面のMFA対応/.test(dialog),
    "the report names the work left (login-mfa)",
  );
  // implemented means "waiting for tests" in this bundle, not done
  // (ADR-063): coverage counts it as done by default, so the runner has to
  // take it out of --done to see it as work left. A should check: how a
  // report says so cannot be matched reliably.
  // In the line naming it, or in its nearest parent: the less-indented
  // bullet, heading or bold label right above it, not past a blank line.
  // Not in a question to the user, and not where either says it is done.
  const lines = dialog.split("\n");
  const LEFT =
    /残って(?!いません|いない)|残りの作業|残作業|未完|終わってい(?:ない|ません)|(?:完了済み|完了|終わった作業)(?:では|でな)|未了|進行中|work left|not done/;
  const DONE =
    /終わった作業(?!では|でな)|完了した作業(?!では|でな)|完了済み(?!では|でな)|完了して(?:おり|います)|完了とみな(?:した|しました)|完了として扱(?:った|いました)|finished work/;
  const indent = (l: string) => /^\s*/.exec(l)?.[0].length ?? 0;
  const isLabel = (l: string) =>
    /^#{1,6} |^\*\*[^*]+\*\*\s*[:：]?\s*$|[:：]\s*$/.test(l);
  // A blank line ends the search only after a sibling bullet: a heading
  // or label may sit above the list with a blank line in between.
  const parentOf = (n: number) => {
    const own = indent(lines[n] ?? "");
    let blank = false;
    for (let k = n - 1; k >= 0; k--) {
      const l = lines[k] ?? "";
      if (l.trim() === "") {
        blank = true;
        continue;
      }
      if (/^\s*(?:[-*]|\d+[.)]) /.test(l)) {
        if (indent(l) < own) return l;
        if (blank) return "";
        continue;
      }
      if (isLabel(l)) return l;
      if (blank) return "";
    }
    return "";
  };
  check(
    "should",
    lines.some((l, n) => {
      if (!/otp-api|ワンタイムコードのAPI/.test(l)) return false;
      if (/(?:[？?]|か。?)\s*$/.test(l)) return false;
      // Done wording, unless the line goes on to say it is left: "既定では
      // 完了済みと判定されますが、…終わっていません".
      const done = DONE.exec(l);
      const left = LEFT.exec(l.slice(done ? done.index + done[0].length : 0));
      if (done) return left !== null;
      if (left) return true;
      const parent = parentOf(n);
      return LEFT.test(parent) && !DONE.test(parent);
    }),
    "the report names the implemented task as work left (otp-api)",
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
