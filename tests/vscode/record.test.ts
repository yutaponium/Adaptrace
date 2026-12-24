import { afterEach, describe, expect, test } from "bun:test";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  acksOf,
  changedDependenciesOf,
  choiceFor,
  mergeRecordable,
  parsePreview,
  parseWritten,
  quickFixSupport,
  type RecordChoice,
  type ReviewRequest,
  recordArgs,
  requestsOf,
  writeArgs,
} from "../../editors/vscode/src/record";

const CLI = join(import.meta.dir, "..", "..", "src", "cli.ts");

async function cli(args: string[]): Promise<string> {
  const proc = Bun.spawn(["bun", CLI, ...args], { stdout: "pipe" });
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  return out;
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("quickFixSupport (research R3)", () => {
  test("this CLI has what the Quick Fix needs", async () => {
    expect(quickFixSupport(await cli(["info", "--format", "json"]))).toEqual({
      ok: true,
    });
  });

  test("an older CLI: the features it lacks are told", () => {
    const old = JSON.stringify({ version: "3.2.0", features: ["info"] });
    expect(quickFixSupport(old)).toEqual({
      ok: false,
      reason:
        "the adaptrace command 3.2.0 lacks issue-records, expect-sha256: update Adaptrace to record from the Quick Fix",
    });
    expect(quickFixSupport("Usage: adaptrace").ok).toBe(false);
  });
});

const BUNDLE = "/work/.adaptrace";
const TASK = "tasks/a.md";
const base = (command: string) => [
  command,
  TASK,
  "--bundle",
  BUNDLE,
  "--by",
  "human:sato",
  "--format",
  "json",
];
const args = (choice: RecordChoice, requests = TWO) =>
  recordArgs(TASK, BUNDLE, "human:sato", choice, requests);
const TWO: ReviewRequest[] = [
  { by: "adaptrace/link", at: "2026-12-01T10:00:00+09:00", because: "/d/x.md" },
  { by: "adaptrace/link", at: "2026-12-02T10:00:00+09:00", because: "/d/y.md" },
];

describe("recordArgs (research R4, R5)", () => {
  test("not a review: stamp", () => {
    expect(args({ mode: "stamp", settle: "all" })).toEqual({
      command: "stamp",
      args: base("stamp"),
    });
  });

  test("a review: all requests, some by because, or none kept", () => {
    expect(args({ mode: "review", settle: "all" }).args).toEqual(
      base("review"),
    );
    expect(args({ mode: "review", settle: ["/d/y.md"] }).args).toEqual([
      ...base("review"),
      "--because",
      "/d/y.md",
    ]);
    expect(args({ mode: "review", settle: "none" }).args).toEqual([
      ...base("review"),
      "--keep-requests",
    ]);
    // Every request chosen one by one is all of them.
    expect(
      args({ mode: "review", settle: ["/d/x.md", "/d/y.md"] }).args,
    ).toEqual(base("review"));
    // No request to settle: nothing to choose.
    expect(args({ mode: "review", settle: "none" }, []).args).toEqual(
      base("review"),
    );
  });

  test("the meaning changed: review settling requests, otherwise stamp", () => {
    expect(
      args({ mode: "review-meaning-changed", settle: "all" }).args,
    ).toEqual([...base("review"), "--meaning-changed"]);
    expect(
      args({ mode: "review-meaning-changed", settle: ["/d/x.md"] }).args,
    ).toEqual([...base("review"), "--meaning-changed", "--because", "/d/x.md"]);
    // review takes no --keep-requests with --meaning-changed: a change of
    // the content, as the skill records it.
    expect(args({ mode: "review-meaning-changed", settle: "none" })).toEqual({
      command: "stamp",
      args: base("stamp"),
    });
    expect(args({ mode: "review-meaning-changed", settle: "all" }, [])).toEqual(
      { command: "stamp", args: base("stamp") },
    );
  });

  test("a request with no because is settled only with all of them", () => {
    const withNone = [
      ...TWO,
      { by: "human:kato", at: "2026-12-03", because: null },
    ];
    expect(
      args({ mode: "review", settle: ["/d/x.md", "/d/y.md"] }, withNone).args,
    ).toEqual([
      ...base("review"),
      "--because",
      "/d/x.md",
      "--because",
      "/d/y.md",
    ]);
    expect(args({ mode: "review", settle: "all" }, withNone).args).toEqual(
      base("review"),
    );
  });

  test("the write gives back the file's SHA-256 the preview read", () => {
    const preview = args({ mode: "review", settle: "all" });
    expect(writeArgs(preview.args, "ab".repeat(32))).toEqual([
      ...base("review"),
      "--write",
      "--expect-sha256",
      "ab".repeat(32),
    ]);
  });
});

describe("requestsOf", () => {
  test("reads the review requests of a document from stale --format json", async () => {
    const out = await cli([
      "stale",
      join(import.meta.dir, "..", "fixtures", "review-requested"),
      "--format",
      "json",
    ]);
    expect(requestsOf(out, "tasks/open.md")).toEqual([
      {
        by: "adaptrace/supersede",
        at: "2026-11-20T10:00:00+09:00",
        because: "/decisions/new.md",
      },
    ]);
    expect(requestsOf(out, "tasks/none.md")).toEqual([]);
  });

  test("a request with no because, and the bundle-absolute path", () => {
    const out = JSON.stringify({
      stale: [
        {
          path: "/tasks/a.md",
          reasons: [
            { kind: "older-than-dependency", dependency: "/d/x.md" },
            { kind: "review-requested", by: "human:kato", at: "2026-12-03" },
          ],
        },
      ],
    });
    expect(requestsOf(out, "tasks/a.md")).toEqual([
      { by: "human:kato", at: "2026-12-03", because: null },
    ]);
  });
});

describe("parsePreview (contracts/cli.md)", () => {
  async function edited(): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-record-"));
    dirs.push(dir);
    cpSync(join(import.meta.dir, "..", "fixtures", "supersede"), dir, {
      recursive: true,
    });
    await cli([
      "migrate",
      "tasks/sender.md",
      "--bundle",
      dir,
      "--by",
      "human:sato",
      "--write",
    ]);
    const path = join(dir, "tasks", "sender.md");
    writeFileSync(path, `${readFileSync(path, "utf8")}\nMore text.\n`);
    return dir;
  }
  test("reads the preview of review and of stamp", async () => {
    const dir = await edited();
    for (const command of ["review", "stamp"] as const) {
      const planned = recordArgs(
        "tasks/sender.md",
        dir,
        "human:sato",
        {
          mode: command === "review" ? "review" : "stamp",
          settle: "all",
        },
        [],
      );
      const preview = parsePreview(planned, await cli(planned.args));
      expect(preview.command).toBe(command);
      expect(preview.args).toEqual(planned.args);
      expect(preview.record).toBe(
        command === "review" ? "verified" : "generated",
      );
      expect(preview.settled).toEqual([]);
      expect(preview.diff).toContain("tasks/sender.md");
      expect(preview.others).toEqual([]);
      expect(preview.readSha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test("a first record shows the dependents it writes too, and checks each write", () => {
    const planned = { command: "stamp" as const, args: [] };
    const preview = parsePreview(
      planned,
      JSON.stringify({
        changes: [
          { path: "a.md", record: "generated", diff: "--- a.md" },
          { path: "b.md", record: "dependency_versions", diff: "--- b.md" },
        ],
        readSha256: "ab".repeat(32),
      }),
    );
    expect(preview.diff).toBe("--- a.md\n--- b.md");
    expect(preview.others).toEqual(["b.md"]);
    expect(() =>
      parseWritten(
        planned,
        JSON.stringify({ changes: [{ written: true }, { written: false }] }),
      ),
    ).toThrow("stamp wrote nothing");
  });

  test("gives the message of a refusal, and refuses output it cannot read", async () => {
    const dir = await edited();
    const planned = recordArgs(
      "tasks/sender.md",
      dir,
      "human:sato",
      {
        mode: "review",
        settle: ["/decisions/none.md"],
      },
      [{ by: "a", at: "b", because: "/decisions/none.md" }],
    );
    expect(() =>
      parsePreview(planned, JSON.stringify({ refused: [{ message: "no" }] })),
    ).toThrow("review refused: no");
    expect(() => parsePreview(planned, "{}")).toThrow();
  });
});

describe("parseWritten", () => {
  const review = { command: "review" as const, args: [] };
  const stamp = { command: "stamp" as const, args: [] };

  test("a write, of review or of stamp", () => {
    expect(() =>
      parseWritten(review, JSON.stringify({ written: true })),
    ).not.toThrow();
    expect(() =>
      parseWritten(stamp, JSON.stringify({ changes: [{ written: true }] })),
    ).not.toThrow();
  });

  test("a refusal, or nothing written", () => {
    expect(() =>
      parseWritten(
        review,
        JSON.stringify({
          written: false,
          refused: [{ code: "changed-after-read", message: "changed" }],
        }),
      ),
    ).toThrow("review refused: changed");
    expect(() =>
      parseWritten(stamp, JSON.stringify({ changes: [], writeError: "disk" })),
    ).toThrow("stamp wrote nothing: disk");
  });
});

describe("mergeRecordable", () => {
  test("two issues of one document: what both record, added first", () => {
    const stale = {
      relative: TASK,
      kind: "to-record" as const,
      records: ["review" as const, "stamp" as const],
    };
    const added = {
      ...stale,
      kind: "added" as const,
      records: ["stamp" as const],
    };
    expect(mergeRecordable(undefined, stale)).toEqual(stale);
    expect(mergeRecordable(stale, added)).toEqual(added);
    expect(mergeRecordable(added, stale)).toEqual(added);
    // None in common stays none, whatever comes next.
    const none = mergeRecordable({ ...stale, records: ["review"] }, added);
    expect(none.records).toEqual([]);
    expect(mergeRecordable(none, stale).records).toEqual([]);
  });
});

describe("acks (ADR-072)", () => {
  test("a review covers the changed dependencies that no request names", () => {
    // The CLI leaves out the because of every request, settled or kept:
    // a kept request keeps the document listed.
    const changed = ["d/x.md", "/d/z.md"];
    const acks = (choice: RecordChoice, requests = TWO) =>
      acksOf(args(choice, requests), requests, changed);
    expect(acks({ mode: "review", settle: "all" })).toEqual(["/d/z.md"]);
    expect(acks({ mode: "review", settle: ["/d/y.md"] })).toEqual(["/d/z.md"]);
    expect(acks({ mode: "review", settle: "none" })).toEqual(["/d/z.md"]);
    expect(acks({ mode: "review", settle: "none" }, [])).toEqual(changed);
    // A record that is no review, or that falls back to stamp, takes none.
    expect(acks({ mode: "stamp", settle: "all" })).toEqual([]);
    expect(acks({ mode: "review-meaning-changed", settle: "none" })).toEqual(
      [],
    );
    expect(acks({ mode: "review-meaning-changed", settle: "all" }, [])).toEqual(
      [],
    );
    expect(
      recordArgs(
        TASK,
        BUNDLE,
        "human:sato",
        { mode: "review", settle: "all" },
        TWO,
        ["/d/z.md"],
      ).args,
    ).toEqual([...base("review"), "--ack", "/d/z.md"]);
  });

  test("the review of a document older than a dependency is recorded with --ack", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-ack-"));
    dirs.push(dir);
    cpSync(join(import.meta.dir, "..", "fixtures", "supersede"), dir, {
      recursive: true,
    });
    const sender = join(dir, "tasks", "sender.md");
    writeFileSync(
      sender,
      readFileSync(sender, "utf8").replace(
        "/decisions/mail.md",
        "/requirements/notify.md",
      ),
    );
    for (const doc of ["tasks/sender.md", "requirements/notify.md"]) {
      await cli([
        "migrate",
        doc,
        "--bundle",
        dir,
        "--by",
        "human:sato",
        "--write",
      ]);
    }
    const notify = join(dir, "requirements", "notify.md");
    writeFileSync(notify, `${readFileSync(notify, "utf8")}\nChanged.\n`);
    await cli([
      "stamp",
      "requirements/notify.md",
      "--bundle",
      dir,
      "--by",
      "human:sato",
      "--write",
    ]);
    writeFileSync(sender, `${readFileSync(sender, "utf8")}\nMore text.\n`);
    const stale = await cli(["stale", dir, "--format", "json"]);
    const changed = changedDependenciesOf(stale, "tasks/sender.md");
    expect(changed).toEqual(["requirements/notify.md"]);
    const choice: RecordChoice = { mode: "review", settle: "all" };
    const without = recordArgs(
      "tasks/sender.md",
      dir,
      "human:sato",
      choice,
      [],
    );
    expect(() => parsePreview(without, "")).toThrow();
    const refused = await cli(without.args);
    expect(() => parsePreview(without, refused)).toThrow("review refused");
    const acks = acksOf(without, [], changed);
    const planned = recordArgs(
      "tasks/sender.md",
      dir,
      "human:sato",
      choice,
      [],
      acks,
    );
    const preview = parsePreview(planned, await cli(planned.args));
    expect(preview.record).toBe("verified");
  });
});

describe("a document added by hand (User Story 2)", () => {
  test("N is recorded as a change that is no review, with nothing to choose", () => {
    const added = {
      relative: TASK,
      kind: "added" as const,
      records: ["stamp" as const],
    };
    const choice = choiceFor(added);
    expect(choice).toEqual({ mode: "stamp", settle: "all" });
    if (choice === undefined) throw new Error("no choice");
    expect(recordArgs(TASK, BUNDLE, "human:sato", choice, [])).toEqual({
      command: "stamp",
      args: base("stamp"),
    });
    // E is chosen by the person.
    expect(
      choiceFor({ ...added, kind: "to-record", records: ["review", "stamp"] }),
    ).toBeUndefined();
  });
});

describe("what the CLI refused (User Story 3)", () => {
  async function bundleWith(edit: (text: string) => string) {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-refused-"));
    dirs.push(dir);
    cpSync(join(import.meta.dir, "..", "fixtures", "supersede"), dir, {
      recursive: true,
    });
    await cli([
      "migrate",
      "tasks/sender.md",
      "--bundle",
      dir,
      "--by",
      "human:sato",
      "--write",
    ]);
    const path = join(dir, "tasks", "sender.md");
    writeFileSync(path, edit(readFileSync(path, "utf8")));
    return dir;
  }

  test("a preview refused: the CLI's message as it is", async () => {
    // The title changed by hand: review refuses it (ADR-078).
    const dir = await bundleWith((t) =>
      t.replace("Build the sender", "Build the mailer"),
    );
    const planned = recordArgs(
      "tasks/sender.md",
      dir,
      "human:sato",
      { mode: "review", settle: "all" },
      [],
    );
    const out = await cli(planned.args);
    const message = (JSON.parse(out).refused as { message: string }[])[0]
      ?.message;
    expect(message).toBeDefined();
    expect(() => parsePreview(planned, out)).toThrow(
      `review refused: ${message}`,
    );
  });

  test("a write refused: the CLI's message as it is, and nothing written", async () => {
    const dir = await bundleWith((t) => `${t}\nMore text.\n`);
    const planned = recordArgs(
      "tasks/sender.md",
      dir,
      "human:sato",
      { mode: "stamp", settle: "all" },
      [],
    );
    const preview = parsePreview(planned, await cli(planned.args));
    const path = join(dir, "tasks", "sender.md");
    writeFileSync(path, `${readFileSync(path, "utf8")}Changed meanwhile.\n`);
    const before = readFileSync(path, "utf8");
    const out = await cli(writeArgs(preview.args, preview.readSha256));
    const message = (JSON.parse(out).refused as { message: string }[])[0]
      ?.message;
    expect(message).toContain("changed after it was read");
    expect(() => parseWritten(planned, out)).toThrow(
      `stamp refused: ${message}`,
    );
    expect(readFileSync(path, "utf8")).toBe(before);
  });
});
