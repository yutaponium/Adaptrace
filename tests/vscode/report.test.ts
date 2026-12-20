import { describe, expect, test } from "bun:test";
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
  adviceOf,
  bundleRelative,
  marksOf,
  markTooltip,
  parseIssues,
  parseStale,
  parseUnrecorded,
  problemText,
  statusText,
  summarize,
  unrecordedText,
} from "../../editors/vscode/src/report";

const CLI = join(import.meta.dir, "..", "..", "src", "cli.ts");

async function cli(args: string[]): Promise<string> {
  const proc = Bun.spawn(["bun", CLI, ...args], { stdout: "pipe" });
  const out = await new Response(proc.stdout).text();
  await proc.exited;
  return out;
}

describe("parseIssues", () => {
  test("reads what validate --format json prints", async () => {
    const out = await cli([
      "validate",
      join(import.meta.dir, "..", "fixtures", "invalid"),
      "--format",
      "json",
    ]);
    const issues = parseIssues(out);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((i) => i.code === "dependency-cycle")).toBe(true);
  });

  test("keeps a line only when it is one", () => {
    const issues = parseIssues(
      JSON.stringify([
        { severity: "error", code: "a", file: "x.md", line: 3, message: "m" },
        { severity: "warning", code: "b", file: "y.md", line: 0, message: "m" },
      ]),
    );
    expect(issues[0]?.line).toBe(3);
    expect(issues[1]?.line).toBeUndefined();
  });

  test("shows the short line, and the advice apart, only when both are given", () => {
    const issues = parseIssues(
      JSON.stringify([
        {
          severity: "warning",
          code: "stale-generated",
          file: "x.md",
          message: "the content (body) changed: record it",
          summary: "the body changed after its last record",
          advice: "record it",
        },
        // An older CLI, and a short line without its advice.
        { severity: "warning", code: "a", file: "y.md", message: "m" },
        {
          severity: "warning",
          code: "b",
          file: "z.md",
          message: "m",
          summary: "s",
        },
      ]),
    );
    expect(issues.map(problemText)).toEqual([
      "the body changed after its last record",
      "m",
      "m",
    ]);
    expect(issues.map(adviceOf)).toEqual(["record it", undefined, undefined]);
  });

  test("gives the message of what the CLI refused", async () => {
    const out = await cli(["validate", "no-such-bundle", "--format", "json"]);
    expect(() => parseIssues(out)).toThrow(
      "validate refused: bundle directory 'no-such-bundle' not found",
    );
  });

  test("refuses output that is not a list of issues", () => {
    expect(() => parseIssues("{}")).toThrow();
    expect(() => parseIssues("Usage: adaptrace")).toThrow("did not print JSON");
    expect(() => parseIssues(JSON.stringify([{ severity: "info" }]))).toThrow();
  });
});

describe("parseStale", () => {
  test("reads what stale --format json prints", async () => {
    const out = await cli([
      "stale",
      join(import.meta.dir, "..", "fixtures", "review-requested"),
      "--format",
      "json",
    ]);
    const docs = parseStale(out);
    const open = docs.find((d) => d.path === "tasks/open.md");
    expect(open?.done).toBe(false);
    expect(open?.reasons.some((r) => r.startsWith("review requested"))).toBe(
      true,
    );
  });

  test("gives each reason as a line", () => {
    const docs = parseStale(
      JSON.stringify({
        stale: [
          {
            path: "/tasks/t.md",
            done: false,
            reasons: [
              { kind: "older-than-dependency", dependency: "/decisions/d.md" },
              { kind: "resource-changed", resource: "docs/a.pdf" },
            ],
          },
        ],
        unknown: [],
      }),
    );
    expect(docs[0]?.reasons).toEqual([
      "older than /decisions/d.md",
      "its file docs/a.pdf changed",
    ]);
  });
});

test("bundleRelative takes the leading slash off", () => {
  expect(bundleRelative("/decisions/a.md")).toBe("decisions/a.md");
  expect(bundleRelative("decisions/a.md")).toBe("decisions/a.md");
});

describe("summarize and statusText", () => {
  test("counts what is to record apart from the other problems", () => {
    const summary = summarize(
      [
        {
          severity: "warning",
          code: "stale-generated",
          file: "a.md",
          message: "changed: record it; with MCP, propose_stamp",
        },
        { severity: "error", code: "frontmatter", file: "b.md", message: "" },
        {
          severity: "warning",
          code: "missing-generated",
          file: "e.md",
          message:
            "no readable 'generated.at' with the date of the content, so it cannot be compared (record it with 'adaptrace stamp')",
        },
      ],
      [
        { path: "/c.md", done: false, reasons: [] },
        { path: "/d.md", done: true, reasons: [] },
      ],
    );
    expect(summary).toEqual({
      added: 1,
      toRecord: 1,
      stale: 1,
      problems: 1,
      errors: 1,
    });
    expect(statusText(summary)).toBe(
      "$(error) Adaptrace: 1 new, 1 to record, 1 stale, 1 problem",
    );
  });

  test("shows a check when nothing is found", () => {
    expect(statusText(summarize([], []))).toBe("$(check) Adaptrace");
  });
});

describe("marksOf", () => {
  test("marks a document added by hand as new", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-"));
    try {
      cpSync(join(import.meta.dir, "..", "fixtures", "review-requested"), dir, {
        recursive: true,
      });
      writeFileSync(
        join(dir, "tasks", "hand.md"),
        "---\ntype: Task\ntitle: Added by hand\n---\n\nBody\n",
      );
      const issues = parseIssues(
        await cli(["validate", dir, "--format", "json"]),
      );
      const stale = parseStale(await cli(["stale", dir, "--format", "json"]));
      const marks = marksOf(issues, stale);
      expect(marks.get("tasks/hand.md")).toEqual(["added"]);
      expect(marks.get("tasks/open.md")).toEqual(["stale"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("marks a document edited by hand after its record", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-"));
    try {
      cpSync(join(import.meta.dir, "..", "fixtures", "review-requested"), dir, {
        recursive: true,
      });
      await cli([
        "new",
        "tasks/made.md",
        "--type",
        "Task",
        "--title",
        "Made",
        "--bundle",
        dir,
        "--write",
      ]);
      const file = join(dir, "tasks", "made.md");
      writeFileSync(file, `${readFileSync(file, "utf8")}\nEdited by hand.\n`);
      const issues = parseIssues(
        await cli(["validate", dir, "--format", "json"]),
      );
      expect(marksOf(issues, []).get("tasks/made.md")).toEqual(["to-record"]);
      rmSync(join(dir, "adaptrace.yml"));
      const before = parseIssues(
        await cli(["validate", dir, "--format", "json"]),
      );
      expect(
        before.some(
          (i) => i.code === "stale-generated" && i.file === "tasks/made.md",
        ),
      ).toBe(true);
      expect(marksOf(before, []).get("tasks/made.md")).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("marks nothing new in a bundle to migrate: stamp refuses it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-"));
    try {
      cpSync(join(import.meta.dir, "..", "fixtures", "review-requested"), dir, {
        recursive: true,
      });
      rmSync(join(dir, "adaptrace.yml"));
      writeFileSync(
        join(dir, "tasks", "hand.md"),
        "---\ntype: Task\ntitle: Added by hand\n---\n\nBody\n",
      );
      const issues = parseIssues(
        await cli(["validate", dir, "--format", "json"]),
      );
      expect(
        issues.some(
          (i) => i.code === "missing-generated" && i.file === "tasks/hand.md",
        ),
      ).toBe(true);
      const marks = marksOf(issues, []);
      expect(marks.get("tasks/hand.md")).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("puts what to record before what to review, and leaves done ones out", () => {
    const marks = marksOf(
      [
        {
          severity: "warning",
          code: "stale-generated",
          file: "a.md",
          message: "changed: record it; with MCP, propose_stamp",
        },
        {
          severity: "warning",
          code: "stale-generated",
          file: "c.md",
          message: "changed: run adaptrace migrate on the whole bundle first",
        },
        { severity: "error", code: "frontmatter", file: "b.md", message: "" },
      ],
      [
        { path: "/a.md", done: false, reasons: [] },
        { path: "/d.md", done: true, reasons: [] },
      ],
    );
    expect([...marks]).toEqual([["a.md", ["to-record", "stale"]]]);
    expect(markTooltip(["to-record", "stale"]).split("\n")).toHaveLength(2);
  });
});

describe("records (ADR-130)", () => {
  const issue = (code: string, message: string, records?: unknown) => ({
    severity: "warning",
    code,
    file: "tasks/a.md",
    message,
    ...(records === undefined ? {} : { records }),
  });

  test("marks a document by the commands that record it, not by the words", () => {
    const issues = parseIssues(
      JSON.stringify([
        issue("stale-generated", "reworded advice", ["review", "stamp"]),
        issue("missing-generated", "reworded advice", ["stamp"]),
        // A command this version does not know is left out; none left is
        // no record.
        issue("stale-generated", "reworded advice", ["later", "stamp"]),
        issue("stale-generated", "reworded advice", ["later"]),
      ]),
    );
    expect(issues.map((i) => i.records)).toEqual([
      ["review", "stamp"],
      ["stamp"],
      ["stamp"],
      undefined,
    ]);
    expect(marksOf(issues.slice(0, 2), []).get("tasks/a.md")).toEqual([
      "added",
      "to-record",
    ]);
    expect(summarize(issues, []).toRecord).toBe(2);
  });

  test("an older CLI, with no records, is marked by the words of its advice", () => {
    const issues = parseIssues(
      JSON.stringify([
        issue(
          "stale-generated",
          "the body changed (review it; with MCP, propose_review)",
        ),
        issue("stale-generated", "run adaptrace migrate first"),
      ]),
    );
    expect(summarize(issues, []).toRecord).toBe(1);
  });

  test("validate tells the records of a document changed by hand", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-records-"));
    try {
      cpSync(join(import.meta.dir, "..", "fixtures", "supersede"), dir, {
        recursive: true,
      });
      // Its content as its record records: the hash is added.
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
      const issues = parseIssues(
        await cli(["validate", dir, "--format", "json"]),
      );
      const changed = issues.find((i) => i.file === "tasks/sender.md");
      expect(changed?.records).toEqual(["review", "stamp"]);
      expect(marksOf(issues, []).get("tasks/sender.md")).toEqual(["to-record"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("parseUnrecorded", () => {
  const FIXTURE = join(import.meta.dir, "..", "fixtures", "unrecorded");

  test("reads what unrecorded --format json prints", async () => {
    const out = await cli([
      "unrecorded",
      join(FIXTURE, ".adaptrace"),
      "--root",
      FIXTURE,
      "--format",
      "json",
    ]);
    const result = parseUnrecorded(out);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.list.files).toContain("pm/orphan.xlsx");
    expect(result.list.bundleOnly).toBe(false);
    expect(unrecordedText(result)).toBe(
      `$(file) ${result.list.files.length} unrecorded`,
    );
  });

  test("tells a refusal about the list apart from a failure", async () => {
    const dir = mkdtempSync(join(tmpdir(), "adaptrace-vscode-"));
    try {
      cpSync(FIXTURE, dir, { recursive: true });
      writeFileSync(
        join(dir, ".adaptrace", "adaptrace.yml"),
        `${readFileSync(join(dir, ".adaptrace", "adaptrace.yml"), "utf8")}unrecorded_exclude:\n  - "[abc"\n`,
      );
      const out = await cli([
        "unrecorded",
        join(dir, ".adaptrace"),
        "--root",
        dir,
        "--format",
        "json",
      ]);
      const result = parseUnrecorded(out);
      expect(result).toMatchObject({ ok: false, code: "invalid-config" });
      expect(unrecordedText(result)).toBe("$(warning) unrecorded: refused");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    for (const code of ["unreadable-file", "bundle-outside-root"]) {
      expect(
        parseUnrecorded(JSON.stringify({ refused: [{ code, message: "m" }] })),
      ).toEqual({ ok: false, code, message: "m" });
    }
  });

  test("throws on another refusal, on what is not JSON, and on another shape", () => {
    expect(() =>
      parseUnrecorded(
        JSON.stringify({ refused: [{ code: "usage", message: "m" }] }),
      ),
    ).toThrow("unrecorded refused: m");
    expect(() => parseUnrecorded("not json")).toThrow("did not print JSON");
    expect(() => parseUnrecorded(JSON.stringify({ files: [1] }))).toThrow(
      "did not print { root",
    );
  });

  test("hides the item at 0", () => {
    expect(
      unrecordedText({
        ok: true,
        list: { root: "/", files: [], unreadable: [], bundleOnly: false },
      }),
    ).toBeUndefined();
  });
});
