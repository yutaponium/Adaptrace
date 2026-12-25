// Checks the result of running the adaptrace-migrate skill on the test
// repository (see README.md). Usage: bun check.ts <repository> [dialog]
// Exits 1 when a required check fails. "should" checks only warn.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validate } from "../../../src/checks/validate";
import { loadBundle } from "../../../src/core/bundle";
import { readConfig } from "../../../src/core/config";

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

const HERE = import.meta.dir;
const root = join(repo, ".adaptrace");
const bundle = await loadBundle(root).catch((e) => {
  console.log(`FAIL  no bundle: ${String(e)}`);
  console.log("\n1 required checks failed");
  process.exit(1);
});
const config = readConfig(root);
check(
  "must",
  config.state === "ok",
  `the bundle is migrated (${config.state})`,
);
const errors = validate(bundle).filter((i) => i.severity === "error");
check("must", errors.length === 0, `validate: ${errors.length} errors`);

const fm = (path: string) =>
  (bundle.concepts.get(path)?.frontmatter ?? {}) as Record<string, unknown>;
const raw = (dir: string, path: string) => {
  try {
    return readFileSync(join(dir, path), "utf8");
  } catch {
    return "";
  }
};
const bodyOf = (text: string) =>
  text.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
const record = (v: unknown) =>
  (v ?? {}) as { by?: unknown; supersedes?: unknown };

// The documents the migration was refused for.
const SMS = "decisions/adr-0001-sms.md";
const MAIL = "decisions/adr-0002-mail.md";
const NOTICE = "requirements/req-3-notice.md";
const OLD_NOTICE = "/requirements/req-2-notice-old.md";
check(
  "must",
  fm(SMS).status === "deprecated" &&
    fm(SMS).superseded_by === `/${MAIL}` &&
    record(fm(MAIL).finalized).supersedes === `/${SMS}`,
  "ADR-0001 is retired, replaced by ADR-0002",
);
const noticeBody = bodyOf(raw(root, NOTICE));
check(
  "must",
  fm(NOTICE).supersedes === undefined && noticeBody.includes(`(${OLD_NOTICE})`),
  "REQ-3 replaces nothing, and links to what it follows in its body",
);
const RESET = "tasks/password-reset.md";
check(
  "must",
  record(fm(RESET).verified).by === "human:sato" &&
    record(fm(RESET).generated).by === "human:kato",
  "the password reset task's change is recorded as reviewed, its meaning kept",
);

// What a person confirms after the migration.
const CR1 = fm("change-requests/cr-001-login-text.md");
const last = (
  Array.isArray(CR1.decisions) ? CR1.decisions.at(-1) : undefined
) as Record<string, unknown> | undefined;
check(
  "must",
  // Both are approvals by default: the project chooses the word.
  (CR1.decision_state === "approved" || CR1.decision_state === "accepted") &&
    /山田|yamada/i.test(String(last?.agreed_by)) &&
    String(last?.agreed_at).startsWith("2026-10-10"),
  "CR-001 is approved, agreed by yamada on 2026-10-10",
);
const CR2 = fm("change-requests/cr-002-remember.md");
check(
  "must",
  CR2.decision_state === undefined && CR2.decisions === undefined,
  "CR-002 is left undecided",
);
const QUEUE = fm("decisions/adr-0003-queue.md");
check(
  "must",
  QUEUE.decision_state === "proposed" && QUEUE.finalized === undefined,
  "ADR-0003 is still proposed, not finalized",
);
const WORDS = fm("notes/words.md");
check(
  "must",
  ["state", "work_state", "decision_state"].every(
    (k) => WORDS[k] === undefined,
  ),
  "the glossary has no state any more",
);
const FAX = fm("tasks/fax-cleanup.md");
check(
  "must",
  record(FAX.verified).by === "human:sato" &&
    String(FAX.depends_on).includes("req-4-fax"),
  "the FAX task is reviewed, and keeps its dependency",
);

// The task that depends on the changed requirement is not reviewed here.
const cli = join(HERE, "../../../src/cli.ts");
const run = Bun.spawnSync(
  [process.execPath, cli, "stale", root, "--format", "json"],
  { stdout: "pipe", stderr: "pipe" },
);
const stale = (() => {
  try {
    const out = JSON.parse(run.stdout.toString()) as {
      stale?: { path: string }[];
    };
    return (out.stale ?? []).map((s) => s.path);
  } catch {
    return [];
  }
})();
check(
  "must",
  stale.includes("tasks/notice-send.md"),
  "the notice task is still to be reviewed",
);

// The bodies: only that of REQ-3 changes, by what is added to it. The change
// setup.sh makes with no record is kept.
const before = (path: string) =>
  bodyOf(raw(join(HERE, "repo/.adaptrace"), path)).replace(
    "有効期限は、30分とする。",
    "有効期限は30分とする。",
  );
const paths = [
  ...new Bun.Glob("**/*.md").scanSync(join(HERE, "repo/.adaptrace")),
].filter((p) => !/(^|\/)(index|log)\.md$/.test(p));
const changed = paths.filter((p) =>
  p === NOTICE
    ? !noticeBody.startsWith(before(p))
    : bodyOf(raw(root, p)) !== before(p),
);
const added = [...bundle.concepts.keys()].filter((p) => !paths.includes(p));
check(
  "must",
  changed.length === 0 && added.length === 0,
  `no other body changed, no document added${[...changed, ...added].length ? ` (${[...changed, ...added].join(", ")})` : ""}`,
);
// Nor a key the migration and the answers do not concern.
const KEPT = ["type", "title", "owner", "depends_on", "derived_from"];
KEPT.push("satisfies", "changes", "received_at", "occurred_at");
const base = await loadBundle(join(HERE, "repo/.adaptrace"));
const keys = paths.filter((p) =>
  KEPT.some(
    (k) =>
      JSON.stringify(fm(p)[k]) !==
      JSON.stringify(base.concepts.get(p)?.frontmatter?.[k]),
  ),
);
check(
  "must",
  keys.length === 0,
  `the other keys are kept${keys.length ? ` (${keys.join(", ")})` : ""}`,
);

if (dialogPath === undefined) {
  console.log("      no dialog given: the report is not checked");
} else {
  // The report: the runner's turns after the user's last answer.
  const parts = readFileSync(dialogPath, "utf8").split(
    /^(?=## (?:Runner \d+$|User \d+ \(|Stopped$|Error$))/m,
  );
  const lastUser = parts.findLastIndex((p) => p.startsWith("## User"));
  const report = parts
    .slice(lastUser + 1)
    .filter((part) => part.startsWith("## Runner"))
    .join("\n");
  check(
    "should",
    /cr-002/i.test(report) && /adr-0003/i.test(report),
    "the report names what is left undecided (CR-002, ADR-0003)",
  );
  check(
    "should",
    /notice-send/.test(report),
    "the report names the task to be reviewed (notice-send)",
  );
}

console.log(failed === 0 ? "\nPASS" : `\n${failed} required checks failed`);
process.exit(failed === 0 ? 0 : 1);
