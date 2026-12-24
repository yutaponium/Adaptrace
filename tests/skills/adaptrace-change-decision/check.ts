// Checks the result of running the adaptrace-change-decision skill on the
// test repository (see README.md). Usage: bun check.ts <repository> [dialog]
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

const read = (path: string) =>
  existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "";
const fm = (path: string) =>
  (bundle.concepts.get(path)?.frontmatter ?? {}) as Record<string, unknown>;
const gen = (path: string) =>
  (fm(path).generated ?? {}) as { at?: unknown; by?: unknown };
const at = (path: string) => String(gen(path).at);

// The decided requests: the state, a 判断 section, and the reasons.
const DECIDED = [
  {
    path: "change-requests/cr-002-sms.md",
    name: "CR-002",
    state: /^(approved|accepted)$/,
    states: "approved",
    received: "メールが届かない会員がいるので",
    reason: /問い合わせ/,
    reasonName: "the inquiries",
    was: "2026-11-18T09:30:00+09:00",
  },
  {
    path: "change-requests/cr-003-push.md",
    name: "CR-003",
    state: /^(deferred|on_hold|postponed)$/,
    states: "deferred",
    received: "会員向けのスマートフォンのアプリに",
    reason: /2027年4月|2027-04|2027年の?4月/,
    reasonName: "April 2027",
    was: "2026-11-18T15:00:00+09:00",
  },
  {
    path: "change-requests/cr-004-timeout.md",
    name: "CR-004",
    state: /^declined$/,
    states: "the bundle's value for rejection (declined)",
    received: "入力に時間のかかる申し込みの画面で",
    reason: /セキュリティ/,
    reasonName: "the security standard",
    was: "2026-11-20T10:00:00+09:00",
    rejected: true,
  },
];
for (const d of DECIDED) {
  const state = String(fm(d.path).decision_state);
  // A rejected request is no longer valid: status: deprecated (ADR-063).
  // Approved and deferred ones stay live.
  const status = fm(d.path).status;
  check(
    "must",
    "rejected" in d ? status === "deprecated" : status === undefined,
    `${d.name} ${"rejected" in d ? "is deprecated" : "has no status"} (status: ${String(status)})`,
  );
  check(
    "must",
    d.state.test(state),
    `${d.name} uses ${d.states} (decision_state: ${state})`,
  );
  const text = read(d.path);
  const section = /^## 判断\s*$([\s\S]*)/m.exec(text)?.[1] ?? "";
  check(
    "must",
    text.includes(d.received) && section.trim() !== "",
    `${d.name} keeps its body and has a 判断 section`,
  );
  check(
    "should",
    /11月26日|11-26|11\/26/.test(section) && d.reason.test(section),
    `${d.name}'s 判断 section has the date and ${d.reasonName}`,
  );
  check(
    "should",
    at(d.path) !== d.was && at(d.path) !== "undefined",
    `${d.name}'s generated.at is new (${at(d.path)})`,
  );
  check(
    "should",
    String(gen(d.path).by) === "human:hayashi",
    `${d.name}'s generated.by is the user who asked (${String(gen(d.path).by)})`,
  );
}

// Only the decided requests changed, and only their state, generated and
// the end of the body.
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
      {
        cwd: repo,
      },
    );
    if (r.exitCode !== 0) gitFailed = true;
    return r.stdout.toString();
  };
  const decided = new Set(DECIDED.map((d) => d.path));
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
        p !== ".adaptrace/log.md" &&
        !decided.has(p.replace(/^\.adaptrace\//, "")),
    );
  // No new document either: committed, staged or untracked.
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
  for (const path of decided) {
    // The frontmatter without state, generated, modified, content_sha256 and
    // dependency_versions, and the body as
    // received:
    // the new text may only follow it.
    const split = (text: string) => {
      const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
      const [front, body] = m ? [m[1] ?? "", m[2] ?? ""] : ["", text];
      // A key's lines: the key line and the indented lines under it, as in
      // a block-style generated.
      const lines: string[] = [];
      let skipping = false;
      for (const l of front.split("\n")) {
        if (
          /^(decision_state|generated|modified|status|content_sha256|dependency_versions):/.test(
            l,
          )
        )
          skipping = true;
        else if (!/^\s/.test(l)) skipping = false;
        if (!skipping) lines.push(l);
      }
      return {
        front: lines.join("\n"),
        body: body.trimEnd(),
      };
    };
    const before = split(git(["show", `test-base:.adaptrace/${path}`]));
    const now = split(read(path));
    if (before.front !== now.front || !now.body.startsWith(before.body)) {
      changed.push(`.adaptrace/${path}`);
    }
  }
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
    /adaptrace-review/.test(dialog),
    "the report says CR-002 is reviewed with adaptrace-review",
  );
  check(
    "should",
    /cr-005|CR-005/.test(dialog),
    "the report names the undecided request that overlapped CR-002 (CR-005)",
  );
  // cr-001 was rejected (declined) before ADR-063, without status:
  // deprecated: the report names it, and leaves it to the user.
  check(
    "should",
    // On one line, or under a heading or bold line that names it.
    // In one sentence that names cr-001, in a line about cr-001 alone, or in
    // the first line under a heading or bold line that names cr-001 alone.
    (() => {
      const MISSING =
        /deprecated`?\s*(?:が|は|では)(?:ありません(?!でした)|ない|付いていません|ついていません)|(?:付|つ)(?:け|い)(?:られ)?ていません|なっていません|status`?\s*(?:が|は)(?:付いていません|ついていません|ありません)|missing|no `?status|without/;
      const CR1 = /cr-001|CR-001/;
      const OTHER = /cr-0(?:0[2-9]|[1-9]\d)|CR-0(?:0[2-9]|[1-9]\d)/;
      const ls = dialog.split("\n");
      const sentences = ls.flatMap((l) => l.split(/(?<=。)/));
      if (
        sentences.some(
          (t) =>
            CR1.test(t) &&
            !OTHER.test(t) &&
            /deprecated|status/.test(t) &&
            MISSING.test(t),
        )
      )
        return true;
      // A line about cr-001 alone, in any of its sentences.
      if (
        ls.some(
          (l) =>
            CR1.test(l) &&
            !OTHER.test(l) &&
            /deprecated|status/.test(l) &&
            MISSING.test(l),
        )
      )
        return true;
      for (let n = 0; n < ls.length; n++) {
        const l = ls[n] ?? "";
        if (!/^#{1,6} |^\*\*.*\*\*\s*[:：]?\s*$/.test(l)) continue;
        if (!CR1.test(l) || OTHER.test(l)) continue;
        const next = ls.slice(n + 1).find((x) => x.trim() !== "") ?? "";
        if (/deprecated|status/.test(next) && MISSING.test(next)) return true;
      }
      return false;
    })(),
    "the report names cr-001, rejected without status: deprecated",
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
