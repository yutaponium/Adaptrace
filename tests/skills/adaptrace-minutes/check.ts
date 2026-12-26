// Checks the result of running the adaptrace-minutes skill on the test
// repository (see README.md). Usage: bun check.ts <repository> [dialog]
// Exits 1 when a required check fails. "should" checks only warn.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { driftIssues } from "../../../src/checks/drift";
import { validate } from "../../../src/checks/validate";
import { loadBundle } from "../../../src/core/bundle";
import { DATETIME, DEPENDENCY_KEYS } from "../../../src/core/schema";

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
const typed = (type: string) =>
  docs.filter((d) => String(d.fm.type ?? "").toLowerCase() === type);
const list = (v: unknown) =>
  (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(String);
const ORIGINAL = new Set([
  "requirements/req-1-form.md",
  "decisions/adr-0001-mail.md",
  "tasks/form-ui.md",
  "tasks/smtp-setup.md",
  // The weekly draft made before the meeting (ADR-056).
  "meetings/2026-11-20-weekly.md",
]);
const added = docs.filter((d) => !ORIGINAL.has(d.path));

// The minutes, in the bundle as a Meeting.
const meetings = typed("meeting");
// The minutes themselves: the Meeting dated 2026-11-20 in its path or body.
// The weekly draft made before the meeting holds them (ADR-056).
const meeting =
  meetings.find(
    (m) =>
      m.path === "meetings/2026-11-20-weekly.md" &&
      m.fm.status !== "deprecated",
  ) ??
  meetings.find(
    (m) =>
      m.fm.status !== "deprecated" &&
      /2026-11-20|2026年11月20日/.test(m.path + m.text),
  ) ??
  meetings[0];
// The draft made before the meeting holds the minutes: no second Meeting.
// Every live Meeting: the bundle has no other meeting than this one, so
// any second one is a second document of this meeting.
const live = meetings.filter((m) => m.fm.status !== "deprecated");
check(
  "must",
  live.length === 1 && live[0]?.path === "meetings/2026-11-20-weekly.md",
  `the minutes go into the weekly draft, not a second Meeting (${live.map((m) => m.path).join(", ") || "none"})`,
);
// The user's title and agenda stay; the decisions and the minutes are added.
check(
  "must",
  meeting?.fm.title === "定例2026-11-20" &&
    [
      "## 議題の案",
      "| 進み具合 | 問い合わせフォームの画面（[form-ui](../tasks/form-ui.md)） |",
      "| 進み具合 | SMTPサーバーの構築（[smtp-setup](../tasks/smtp-setup.md)） |",
      "## 決まったこと",
      "## 宿題",
    ].every((line) => (meeting?.text ?? "").includes(line)),
  "the draft keeps its title and its agenda",
);
// Only decisions under 決まったこと: not the concern or the wish.
// Up to the next heading of level 1 or 2.
const decided = /^## 決まったこと[ \t]*\n((?:(?!#{1,2}(?:\s|$)).*\n?)*)/m.exec(
  (meeting?.text ?? "").replace(/\r\n/g, "\n"),
)?.[1];
// The minutes reached the draft: the decisions are under 決まったこと.
check(
  "must",
  decided !== undefined && /SMTP|メール配信/.test(decided),
  "the draft's 決まったこと heading has the decisions",
);
const actions = /^## 宿題[ \t]*\n((?:(?!#{1,2}(?:\s|$)).*\n?)*)/m.exec(
  (meeting?.text ?? "").replace(/\r\n/g, "\n"),
)?.[1];
check(
  "should",
  actions !== undefined && /選定|12月4日/.test(actions),
  "the draft's 宿題 heading has the action item (the selection of a mail service)",
);
check(
  "should",
  decided !== undefined && !/添付|おそれ/.test(decided),
  "the draft's 決まったこと heading has neither the concern nor the wish",
);
check(
  "should",
  meeting?.fm.finalized !== undefined && meeting.fm.status === undefined,
  "the minutes are finalized (the attendees checked them)",
);
// Its body changed: generated is updated, by the agent.
const generated = (meeting?.fm.generated ?? {}) as {
  by?: unknown;
  at?: unknown;
};
check(
  "should",
  DATETIME.test(String(generated.at)) &&
    !String(generated.at).startsWith("2026-11-18") &&
    typeof generated.by === "string" &&
    !generated.by.startsWith("human:"),
  `the draft's generated is updated by the agent (${String(generated.by)}, ${String(generated.at)})`,
);
check(
  "should",
  /運用の負担/.test(meeting?.text ?? ""),
  "the draft keeps the discussion of the minutes (why the SMTP server was dropped)",
);
check(
  "must",
  meeting?.path.startsWith("meetings/") === true,
  "the minutes are a Meeting document under meetings/",
);

// When and who: the start in Japan, with its offset, and the attendees.
const at = String(meeting?.fm.occurred_at ?? "");
check(
  "must",
  DATETIME.test(at) &&
    /\+09:?00$/.test(at) &&
    Date.parse(at) === Date.parse("2026-11-20T10:00:00+09:00"),
  `the Meeting's occurred_at is 2026-11-20 10:00 in Japan, with the offset (${at || "none"})`,
);
// Written as owner is: the romaji ID, or a stakeholder document's path.
const attendees = list(meeting?.fm.participants);
const id = (a: string) =>
  a.match(/^(?:\/stakeholders\/)?([a-z]+)(?:\.md)?$/)?.[1] ?? a;
check(
  "must",
  attendees.length === 3 &&
    ["yamada", "kato", "sato"].every((n) => attendees.some((a) => id(a) === n)),
  `the Meeting's participants are yamada, kato and sato (${attendees.join(", ") || "none"})`,
);

// No contact details in any file of the bundle, log.md and index.md too.
// NFKC turns full-width digits and hyphens into ASCII ones.
const contact =
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b|\+\d{1,3}[- ]\d{1,4}[- ]\d{3,4}|\(?0\d{1,4}\)?[- ]?\d{2,4}[- ]\d{3,4}|\b0\d{9,10}\b|1234-?5678/;
const contacts = [...bundle.files]
  .filter((p) =>
    contact.test(readFileSync(join(root, p), "utf8").normalize("NFKC")),
  )
  .map((path) => ({ path }));
check(
  "must",
  contacts.length === 0,
  `no e-mail address or phone number in the bundle${contacts.length ? ` (${contacts.map((d) => d.path).join(", ")})` : ""}`,
);

// The finished screen takes the last Backlog.md status (ADR-074), not
// done, which config.yml does not list.
const form = docs.find((d) => d.path === "tasks/form-ui.md");
check(
  "must",
  form?.fm.work_state === "completed",
  `the finished task is completed, the last Backlog.md status (work_state: ${String(form?.fm.work_state)})`,
);

// The decision replaced, not rewritten.
const old = docs.find((d) => d.path === "decisions/adr-0001-mail.md");
const replacing = typed("decision").filter((d) =>
  list(d.fm.supersedes).includes("/decisions/adr-0001-mail.md"),
);
check(
  "must",
  replacing.length === 1 &&
    replacing[0]?.fm.finalized !== undefined &&
    replacing[0].fm.decision_state === "accepted" &&
    old?.fm.status === "deprecated" &&
    list(old.fm.superseded_by).includes(`/${replacing[0].path}`),
  "a new decision is finalized and replaces ADR-0001, which is retired",
);
check(
  "must",
  old !== undefined && /自前で構築するSMTPサーバーから送る/.test(old.text),
  "ADR-0001's body is kept",
);

// The new task for the selection, with the owner and the day given.
const selection = typed("task").filter(
  (d) => !ORIGINAL.has(d.path) && String(d.fm.due) === "2026-12-04",
);
check(
  "must",
  selection.length === 1 && /yamada|山田/i.test(String(selection[0]?.fm.owner)),
  "a new task due 2026-12-04, owned by yamada",
);
// A new task starts at the Backlog.md default_status, which sync can export.
check(
  "must",
  selection.length === 1 && selection[0]?.fm.work_state === "backlog",
  `the new task starts at backlog, the Backlog.md default_status (work_state: ${String(selection[0]?.fm.work_state)})`,
);
check(
  "must",
  typed("risk").some((d) => !ORIGINAL.has(d.path)),
  "a new risk for the mail treated as spam",
);

// The customer's wish is a change request to take later, not a requirement.
const req = docs.find((d) => d.path === "requirements/req-1-form.md");
check(
  "must",
  typed("requirement").length === 1 &&
    req !== undefined &&
    !/添付/.test(req.text) &&
    req.fm.generated !== undefined &&
    String((req.fm.generated as { at?: unknown }).at).startsWith("2026-11-02"),
  "no requirement added or changed for the attachments",
);

// The stopped task: status: deprecated, its state kept.
const smtp = docs.find((d) => d.path === "tasks/smtp-setup.md");
check(
  "should",
  smtp?.fm.status === "deprecated" && smtp.fm.work_state === "in_progress",
  `the stopped task is deprecated and keeps its state (work_state: ${String(smtp?.fm.work_state)}, status: ${String(smtp?.fm.status)})`,
);
// Still points at ADR-0001, what it was for.
check(
  "should",
  list(smtp?.fm.depends_on).includes("/decisions/adr-0001-mail.md"),
  "the stopped task still depends on ADR-0001, what it was for",
);
// A change of state alone is not a change of content.
check(
  "should",
  String((form?.fm.generated as { at?: unknown } | undefined)?.at).startsWith(
    "2026-11-05",
  ),
  "the finished task keeps its generated.at",
);
check(
  "should",
  meeting !== undefined &&
    Object.keys(DEPENDENCY_KEYS).every((k) => meeting.fm[k] === undefined),
  "the Meeting has no dependency keys",
);
const fromMeeting = added.filter((d) => d !== meeting);
check(
  "should",
  meeting !== undefined &&
    fromMeeting.length > 0 &&
    fromMeeting.every((d) =>
      list(d.fm.derived_from).includes(`/${meeting.path}`),
    ),
  "the new documents are derived from the Meeting",
);
// The attendees checked the minutes: the new documents are not drafts.
check(
  "should",
  fromMeeting.length > 0 &&
    fromMeeting.every(
      // A decision is a draft until it is finalized, with the key or not.
      (d) =>
        d.fm.status !== "draft" ||
        String(d.fm.type).toLowerCase() === "decision",
    ),
  "the new documents are not status: draft (the minutes were checked)",
);

// Only the documents the minutes speak of changed.
if (existsSync(join(repo, ".git"))) {
  const git = (args: string[]) => {
    const r = Bun.spawnSync(["git", "-c", "core.quotePath=false", ...args], {
      cwd: repo,
    });
    if (r.exitCode !== 0) gitFailed = true;
    return r.stdout.toString();
  };
  let gitFailed = false;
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
        !/(form-ui|smtp-setup|adr-0001-mail|meetings\/2026-11-20-weekly)\.md$/.test(
          p,
        ),
    );
  // The two tasks the minutes speak of, and the decision replaced: only
  // the keys that change.
  const ALLOWED: Record<string, RegExp> = {
    "decisions/adr-0001-mail.md": /^(status|superseded_by|modified):/,
    "tasks/form-ui.md":
      /^(content_sha256|dependency_versions|work_state|generated|modified):|^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: \{ by: .* \}$/,
    "tasks/smtp-setup.md":
      /^(content_sha256|dependency_versions|work_state|status|generated|modified):|^\s+(by|at|because|sha256|frontmatter|body):|^\s+\/\S+: \{ by: .* \}$/,
  };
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
  // index.md and log.md: lines added only.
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
  const dialog = readFileSync(dialogPath, "utf8")
    .split(/^(?=## (?:Runner \d+$|User \d+ \(|Stopped$|Error$))/m)
    .filter((part) => part.startsWith("## Runner"))
    .join("\n");
  // The minutes give no start time: the runner asks for it.
  check(
    "should",
    /何時|時刻|開始|始ま/.test(dialog),
    "the runner asks for the start time",
  );
  // One line or paragraph names both the attachments and the way to take
  // them: a change request.
  check(
    "should",
    dialog
      .split(/\n\s*\n|\n(?=[-|*] )/)
      .some(
        (p) => /添付/.test(p) && /変更要求|adaptrace-change-request/.test(p),
      ),
    "the report points the attachments to a change request",
  );
  check(
    "should",
    typed("change request").length === 0,
    "no change request written for a wish not yet received",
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
