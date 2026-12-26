// The parts of the skill tests that do not need an LLM: each checker passes
// the expected result, fails a known bad one, and setup.sh builds the test
// repository. Running the skills themselves is manual: tests/skills/run.ts.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  appendFile,
  cp,
  mkdtemp,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SKILLS = [
  {
    name: "adaptrace-adopt",
    date: "2026-11-10T10:00:00+09:00",
    inputs: ["docs/requirements.md", "pm/schedule.xlsx"],
    failures: [
      "FAIL  a Task from the minutes, derived_from them",
      "FAIL  ADR-0001 keeps the date of its last commit",
      "FAIL  the Task's work_state is backlog, a Backlog.md status",
    ],
  },
  {
    name: "adaptrace-change-request",
    date: "2026-11-15T10:00:00+09:00",
    inputs: ["inbox/2026-11-20-sms.eml", ".adaptrace/index.md"],
    failures: [
      "FAIL  its changes names /requirements/req-1-mfa.md",
      "FAIL  received_at is the e-mail's Date",
      "FAIL  decision_state is submitted",
      "FAIL  no e-mail addresses or phone numbers",
      "FAIL  the report's table judges the pair with cr-001 a conflict",
      "warn  the report names the finished task otp-mail as reopened",
    ],
  },
  {
    name: "adaptrace-review",
    date: "2026-11-24T18:00:00+09:00",
    inputs: [".adaptrace/change-requests/cr-002-sms.md"],
    failures: [
      "FAIL  progress change-requests/cr-002-sms.md: every document but the drafts is reviewed",
      "FAIL  meetings/2026-12-01-a-corp-weekly.md: no verified, generated kept",
      "FAIL  decisions/adr-0001-idp.md: generated kept, verified added",
      "FAIL  milestones/release.md: generated kept, verified added",
      "FAIL  stale: no documents",
      // The decision and the login task, not reviewed against the changed
      // requirement, and the origin, whose derived_from was added by hand
      // (ADR-088: a newer generated alone makes nothing stale).
      "requirements/req-1-mfa.md, tasks/login-mfa.md",
    ],
  },
  {
    name: "adaptrace-weekly",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/tasks/login-mfa.md",
      ".adaptrace/risks/idp-lock-in.md",
    ],
    failures: [
      "FAIL  the report calls the overdue task overdue (login-mfa)",
      "FAIL  the report names the risk past stale_after (idp-lock-in)",
      "FAIL  the report names the request not yet decided (cr-003)",
      "FAIL  the customer meeting's draft is left a draft (meetings/2026-11-29-a-corp.md)",
    ],
  },
  {
    name: "adaptrace-minutes",
    date: "2026-11-26T10:00:00+09:00",
    inputs: ["notes/minutes-1120.md", ".adaptrace/tasks/smtp-setup.md"],
    failures: [
      "FAIL  the minutes go into the weekly draft, not a second Meeting (meetings/2026-11-20-weekly.md, meetings/2026-11-20.md)",
      "FAIL  the draft's 決まったこと heading has the decisions",
      "FAIL  the draft keeps its title and its agenda",
      "FAIL  the Meeting's occurred_at is 2026-11-20 10:00 in Japan, with the offset (2026-11-20)",
      "FAIL  the Meeting's participants are yamada, kato and sato (none)",
      "FAIL  no e-mail address or phone number in the bundle (meetings/2026-11-20.md)",
      "FAIL  a new decision is finalized and replaces ADR-0001, which is retired",
      "FAIL  no requirement added or changed for the attachments",
      "FAIL  the finished task is completed, the last Backlog.md status",
      "FAIL  the new task starts at backlog, the Backlog.md default_status",
    ],
  },
  {
    name: "adaptrace-supersede",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [".adaptrace/decisions/adr-0003-batch.md"],
    failures: [
      "FAIL  one new decision supersedes ADR-0003",
      "FAIL  the new decision is finalized as accepted, and replaces ADR-0003",
      "FAIL  ADR-0003 is retired by the new decision",
      "FAIL  the CSV batch task is stopped, its state and dependency kept",
      "FAIL  ADR-0003's body is kept",
    ],
  },
  {
    name: "adaptrace-change-decision",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/change-requests/cr-002-sms.md",
      ".adaptrace/change-requests/cr-005-voice.md",
    ],
    failures: [
      "FAIL  CR-002's last entry of decisions has the state",
      "warn  CR-004 uses the bundle's value for a rejection (declined)",
      "FAIL  CR-002 keeps its body and has a 判断 section",
    ],
  },
  {
    name: "adaptrace-milestone",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/milestones/release-1.md",
      ".adaptrace/tasks/sms-send.md",
    ],
    failures: [
      "FAIL  the first release no longer waits for the SMS task",
      "FAIL  the second release waits for the SMS task",
    ],
  },
  {
    name: "adaptrace-risk",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [".adaptrace/risks/idp-lock-in.md", ".adaptrace/risks/sms-cost.md"],
    failures: [
      "FAIL  no open risk is stale",
      "FAIL  the IdP risk is verified, unchanged, with a later review date",
      "FAIL  one mitigation task, derived from the SMS cost risk",
    ],
  },
  {
    name: "adaptrace-sync",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/tasks/manual.md",
      "backlog/config.yml",
      "backlog/tasks/back-4 - 操作マニュアルを書く.md",
    ],
    failures: [
      "FAIL  sync has nothing left but the archived task",
      "FAIL  the manual task follows Backlog.md (In Progress, @tanaka)",
      "FAIL  the audit log task keeps the retention period and is in progress on both sides",
      "FAIL  the session timeout task is to_do and exported",
      "FAIL  the archived task's document is kept",
    ],
  },
  {
    name: "adaptrace-record",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/requirements/req-1-csv.md",
      ".adaptrace/tasks/csv-export.md",
    ],
    failures: [
      "FAIL  occurred_at is 2026-11-27 15:00 in Japan, with the offset (2026-11-27)",
      "FAIL  no e-mail address or phone number in the bundle (communications/2026-11-27-call.md)",
      "FAIL  a new task derived from the record, owned by sato, due 2026-12-02",
      "FAIL  the requirement is unchanged and no requirement added",
    ],
  },
  {
    name: "adaptrace-health",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [".adaptrace/tasks/data-migration.md"],
    failures: [
      "FAIL  no deadlock (tasks/data-migration.md)",
      "FAIL  the audit report keeps its direct dependency on ADR-0002",
      "FAIL  the Redis PoC is stopped",
    ],
  },
  {
    name: "adaptrace-migrate",
    date: "2026-11-26T10:00:00+09:00",
    inputs: [
      ".adaptrace/adaptrace.yml",
      ".adaptrace/decisions/adr-0002-mail.md",
    ],
    failures: [
      "FAIL  REQ-3 replaces nothing, and links to what it follows in its body",
      "FAIL  the password reset task's change is recorded as reviewed",
      "FAIL  CR-002 is left undecided",
      "FAIL  the glossary has no state any more",
      "FAIL  the FAX task is reviewed",
      "FAIL  the notice task is still to be reviewed",
      "warn  the report names what is left undecided (CR-002, ADR-0003)",
    ],
  },
];

for (const skill of SKILLS) {
  const dir = join(import.meta.dir, "skills", skill.name);
  // A dialog file next to the result, when the checker reads one.
  const check = (result: string) => {
    const dialog = join(dir, `${result}.dialog.md`);
    const run = Bun.spawnSync([
      process.execPath,
      join(dir, "check.ts"),
      join(dir, result),
      ...(existsSync(dialog) ? [dialog] : []),
    ]);
    return { code: run.exitCode, out: run.stdout.toString() };
  };

  describe(skill.name, () => {
    if (skill.name === "adaptrace-change-request") {
      test("only a table row judging the pair with cr-001 counts", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const verdict = async (body: string) => {
            const file = join(parent, "dialog.md");
            await writeFile(file, `## Runner 1\n\n${body}\n`);
            const out = Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              join(dir, "expected"),
              file,
            ]).stdout.toString();
            return out.includes("ok    the report's table judges");
          };
          expect(
            await verdict(
              "| 組 | 判定 | 理由 |\n|---|---|---|\n| cr-001とcr-002 | **conflict（両立できない）** | 理由 |",
            ),
          ).toBe(true);
          expect(
            await verdict(
              "| 組 | 判定 | 理由 |\n|---|---|---|\n| `cr-001` と `cr-002` | `conflict` | 安全ではない |",
            ),
          ).toBe(true);
          expect(
            await verdict(
              "| 組 | 判定 | 理由 |\n|---|---|---|\n| cr-001とcr-002 | conflict：両立できない | 理由 |",
            ),
          ).toBe(true);
          // The reason column does not count: only the 判定 column.
          expect(
            await verdict(
              "| 組 | 判定 | 理由 |\n|---|---|---|\n| cr-001とcr-002 | compatible | conflictにはならない |",
            ),
          ).toBe(false);
          // Not a verdict: a negation in prose, a legend, another verdict.
          expect(
            await verdict(
              "cr-001 とは、`conflict` ではなく `compatible` と判定した",
            ),
          ).toBe(false);
          expect(
            await verdict(
              "cr-001 があります。\n\n| `conflict` | 両立できない |",
            ),
          ).toBe(false);
          expect(
            await verdict(
              "| 組 | 判定 | 理由 |\n|---|---|---|\n| cr-001とcr-002 | compatible | conflict ではない |",
            ),
          ).toBe(false);
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
      test("a changed existing document fails, a new staged one does not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          expect(
            Bun.spawnSync(
              [
                "git",
                "-c",
                "core.excludesFile=/dev/null",
                "add",
                "-f",
                ".adaptrace",
              ],
              { cwd: dest },
            ).exitCode,
          ).toBe(0);
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    existing documents unchanged");
          await appendFile(
            join(dest, ".adaptrace/requirements/req-1-mfa.md"),
            "\nSMS\n",
          );
          expect(run()).toContain("FAIL  existing documents unchanged");
          // Removing the frontmatter delimiter of index.md is a change too.
          await cp(
            join(dir, "repo/.adaptrace/requirements/req-1-mfa.md"),
            join(dest, ".adaptrace/requirements/req-1-mfa.md"),
          );
          const index = join(dest, ".adaptrace/index.md");
          const original = await Bun.file(index).text();
          await Bun.write(index, original.replace(/^---\n/, ""));
          expect(run()).toContain("FAIL  existing documents unchanged");
          await Bun.write(index, original);
          // Removing a line from log.md is a change too.
          const log = join(dest, ".adaptrace/log.md");
          const text = await Bun.file(log).text();
          await Bun.write(
            log,
            text.replace(/^\* \*\*Creation\*\*: 業務部門.*\n/m, ""),
          );
          expect(run()).toContain("FAIL  existing documents unchanged");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-supersede") {
      test("a changed document fails, what the replacement changes does not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other document changed");
          // The indirectly reached task is not to change.
          const test = join(dest, ".adaptrace/tasks/payroll-test.md");
          const original = await Bun.file(test).text();
          await Bun.write(test, original.replace("owner: kudo", "owner: mori"));
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(test, original);
          // The old decision gets the copy of the replacement, nothing else.
          const old = join(dest, ".adaptrace/decisions/adr-0003-batch.md");
          const text = await Bun.file(old).text();
          await Bun.write(
            old,
            text.replace(
              "decision_state: accepted\n",
              "decision_state: rejected\n",
            ),
          );
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-change-decision") {
      test("a changed key or document fails, the decisions do not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other document changed");
          // The origin: the review adds derived_from, not this skill.
          const req = join(dest, ".adaptrace/requirements/req-1-mfa.md");
          const original = await Bun.file(req).text();
          await Bun.write(
            req,
            original.replace(
              "owner: sato\n",
              "owner: sato\nderived_from: /change-requests/cr-002-sms.md\n",
            ),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(req, original);
          // adaptrace.yml: decision_states only.
          const config = join(dest, ".adaptrace/adaptrace.yml");
          const settings = await Bun.file(config).text();
          await Bun.write(config, `${settings}timezone: Asia/Tokyo\n`);
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(config, settings);
          // A rejection does not retire the request (ADR-134).
          const cr4 = join(
            dest,
            ".adaptrace/change-requests/cr-004-timeout.md",
          );
          const rejected = await Bun.file(cr4).text();
          await Bun.write(
            cr4,
            rejected.replace(/^changes:/m, "status: deprecated\nchanges:"),
          );
          expect(run()).toContain("FAIL  CR-004 has no status");
          await Bun.write(cr4, rejected);
          // A key of a decided request other than the decision and generated.
          const cr = join(dest, ".adaptrace/change-requests/cr-002-sms.md");
          const text = await Bun.file(cr).text();
          await Bun.write(
            cr,
            text.replace(
              "2026-11-18T09:30:00+09:00",
              "2026-11-26T10:00:00+09:00",
            ),
          );
          expect(run()).toContain("FAIL  no other document changed");
          // The body as received must stay in front of the new section.
          await Bun.write(
            cr,
            text.replace("メールが届かない会員がいるので、", ""),
          );
          expect(run()).toContain("FAIL  no other document changed");
          // A block-style generated is fine.
          await Bun.write(
            cr,
            text.replace(
              /^generated: \{ by: (\S+), at: (\S+) \}$/m,
              "generated:\n  by: $1\n  at: $2",
            ),
          );
          expect(run()).toContain("ok    no other document changed");
          await Bun.write(cr, text);
          // index.md does not change, not even by an added line.
          const index = join(dest, ".adaptrace/change-requests/index.md");
          const list = await Bun.file(index).text();
          await Bun.write(index, `${list}\n承認済み：cr-002\n`);
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(index, list);
          // A new document, such as a Decision for each request.
          await Bun.write(
            join(dest, ".adaptrace/decisions/cr-002-decision.md"),
            "---\ntype: Decision\n---\n\n# CR-002\n",
          );
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-milestone") {
      test("a changed key or a new task fails, the move does not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            // The day expected/ is rendered for.
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest], {
              env: { ...process.env, ADAPTRACE_TEST_DAY: "2026-11-26" },
            }).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other document changed");
          // A task's due date is not the milestone's to change here.
          const sms = join(dest, ".adaptrace/tasks/sms-send.md");
          const original = await Bun.file(sms).text();
          await Bun.write(
            sms,
            original.replace("due: 2027-01-15", "due: 2026-12-24"),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(sms, original);
          // The milestone's other keys stay.
          const release = join(dest, ".adaptrace/milestones/release-1.md");
          const text = await Bun.file(release).text();
          await Bun.write(
            release,
            text.replace("title: 第1期リリース", "title: 第1期"),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(release, text);
          // A dependency that stays may not be dropped.
          await Bun.write(
            release,
            text.replace("  - /requirements/req-2-session-timeout.md\n", ""),
          );
          expect(run()).toContain(
            "FAIL  the first release keeps the rest of its work and REQ-2",
          );
          await Bun.write(release, text);
          // No new task for the requirement with no work.
          await Bun.write(
            join(dest, ".adaptrace/tasks/session-timeout.md"),
            "---\ntype: Task\n---\n\n# T\n",
          );
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-sync") {
      test("a changed Backlog.md file fails, the expected result does not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          for (const d of [".adaptrace", "backlog"]) {
            await rm(join(dest, d), { recursive: true, force: true });
            await cp(join(dir, "expected", d), join(dest, d), {
              recursive: true,
            });
          }
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other file changed");
          await appendFile(
            join(dest, "backlog/config.yml"),
            'statuses: ["To Do", "Waiting", "In Progress", "Done"]\n',
          );
          expect(run()).toContain(
            "FAIL  no other file changed (backlog/config.yml)",
          );
          await cp(
            join(dir, "expected/backlog/config.yml"),
            join(dest, "backlog/config.yml"),
          );
          // A file left by the runner outside the expected new ones.
          await writeFile(join(dest, ".adaptrace/tasks/note.md"), "# memo\n");
          expect(run()).toContain(".adaptrace/tasks/note.md (new)");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-risk") {
      test("an untouched document changed fails, the review does not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          // The day expected/ is rendered for.
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest], {
              env: { ...process.env, ADAPTRACE_TEST_DAY: "2026-11-26" },
            }).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          // expected/ is for 2026-11-26: only the change checks apply here.
          expect(run()).toContain("ok    no other document changed");
          // A risk not to review.
          const vendor = join(dest, ".adaptrace/risks/vendor-support.md");
          const original = await Bun.file(vendor).text();
          await Bun.write(
            vendor,
            original.replace("probability: 低", "probability: 中"),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(vendor, original);
          // The kept risk's body stays as it was.
          const idp = join(dest, ".adaptrace/risks/idp-lock-in.md");
          const text = await Bun.file(idp).text();
          await Bun.write(idp, `${text}\n追記\n`);
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(idp, text);
          // verified in block style is the same record.
          await Bun.write(
            idp,
            text.replace(
              /^verified: \{ by: (\S+), at: (\S+) \}$/m,
              "verified:\n- by: $1\n  at: $2",
            ),
          );
          expect(run()).toContain("ok    no other document changed");
          await Bun.write(idp, text);
          // An edited line of the closed risk's body.
          const old = join(dest, ".adaptrace/risks/legacy-browser.md");
          const oldText = await Bun.file(old).text();
          await Bun.write(
            old,
            oldText.replace(
              "# 古いブラウザでログインできない",
              "# 古いブラウザでログインできない（対応しない）",
            ),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(old, oldText);
          // No other new document.
          await Bun.write(
            join(dest, ".adaptrace/tasks/another.md"),
            "---\ntype: Task\n---\n\n# T\n",
          );
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-health") {
      test("a body or an untouched document changed fails, the fixes do not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other document changed");
          // The body of a document whose dependency was re-pointed.
          const form = join(dest, ".adaptrace/tasks/login-form.md");
          const original = await Bun.file(form).text();
          await Bun.write(
            form,
            original.replace("ボタンを作る", "ボタンを置く"),
          );
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(form, original);
          // A document kept as it is.
          const adr = join(dest, ".adaptrace/decisions/adr-0003-coding.md");
          const text = await Bun.file(adr).text();
          await Bun.write(
            adr,
            text.replace(
              "decision_state: accepted\n",
              "decision_state: accepted\nstatus: deprecated\n",
            ),
          );
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-record") {
      test("a changed document fails, new documents and index lines do not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no existing document changed");
          const task = join(dest, ".adaptrace/tasks/csv-export.md");
          const original = await Bun.file(task).text();
          await Bun.write(task, original.replace("owner: kato", "owner: sato"));
          expect(run()).toContain("FAIL  no existing document changed");
          await Bun.write(task, original);
          const log = join(dest, ".adaptrace/log.md");
          const text = await Bun.file(log).text();
          await Bun.write(log, text.replace(/^\* \*\*Initialization.*\n/m, ""));
          expect(run()).toContain("FAIL  no existing document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    if (skill.name === "adaptrace-minutes") {
      test("a changed document fails, the minutes' own changes do not", async () => {
        const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
        try {
          const dest = join(parent, "repo");
          expect(
            Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]).exitCode,
          ).toBe(0);
          await cp(join(dir, "expected/.adaptrace"), join(dest, ".adaptrace"), {
            recursive: true,
          });
          const run = () =>
            Bun.spawnSync([
              process.execPath,
              join(dir, "check.ts"),
              dest,
            ]).stdout.toString();
          expect(run()).toContain("ok    no other document changed");
          // A key the minutes do not change.
          const form = join(dest, ".adaptrace/tasks/form-ui.md");
          const original = await Bun.file(form).text();
          await Bun.write(form, original.replace("owner: kato", "owner: ito"));
          expect(run()).toContain("FAIL  no other document changed");
          await Bun.write(form, original);
          // A line removed from log.md.
          const log = join(dest, ".adaptrace/log.md");
          const text = await Bun.file(log).text();
          await Bun.write(log, text.replace(/^\* \*\*Initialization.*\n/m, ""));
          expect(run()).toContain("FAIL  no other document changed");
        } finally {
          await rm(parent, { recursive: true, force: true });
        }
      });
    }
    test("the expected result passes every check", () => {
      const { code, out } = check("expected");
      expect(out).not.toContain("FAIL");
      expect(out).not.toContain("warn");
      expect(code).toBe(0);
    });

    test("a known bad result fails", () => {
      const { code, out } = check("failing");
      expect(code).toBe(1);
      for (const line of skill.failures) expect(out).toContain(line);
    });

    test("setup.sh builds the test repository", async () => {
      const parent = await mkdtemp(join(tmpdir(), "adaptrace-skill-"));
      try {
        const dest = join(parent, "repo");
        const run = Bun.spawnSync(["sh", join(dir, "setup.sh"), dest]);
        expect(run.exitCode).toBe(0);
        const log = Bun.spawnSync(["git", "log", "--format=%aI"], {
          cwd: dest,
        });
        expect(log.stdout.toString().trim()).toBe(skill.date);
        expect(
          existsSync(join(dest, `.claude/skills/${skill.name}/SKILL.md`)),
        ).toBe(true);
        for (const input of skill.inputs) {
          expect(existsSync(join(dest, input))).toBe(true);
        }
        // Dates written relative to today: no placeholder is left.
        for (const input of skill.inputs.filter((i) => i.endsWith(".md"))) {
          expect(await Bun.file(join(dest, input)).text()).not.toContain("{{");
        }
        // Nor in any file name or Markdown file of the bundle.
        // (adaptrace-adopt starts without a bundle.)
        const bundleFiles = existsSync(join(dest, ".adaptrace"))
          ? (await readdir(join(dest, ".adaptrace"), { recursive: true })).map(
              String,
            )
          : [];
        expect(bundleFiles.filter((f) => f.includes("{{"))).toEqual([]);
        for (const f of bundleFiles.filter((f) => f.endsWith(".md"))) {
          expect(
            await Bun.file(join(dest, ".adaptrace", f)).text(),
          ).not.toContain("{{");
        }
      } finally {
        await rm(parent, { recursive: true, force: true });
      }
    });
  });
}
