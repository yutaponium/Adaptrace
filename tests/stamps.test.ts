import { afterEach, expect, mock, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadBundle } from "../src/bundle";
import { draftDocuments } from "../src/extract";
import { createServer } from "../src/mcp";
import { contentChanged } from "../src/stamps";
import { validate } from "../src/validate";

// created, modified, and generated moved only by a change of the content
// (ADR-063).

afterEach(() => {
  mock.restore();
});

const GEN = "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n";
const DOC = (fm: string, body = "text") =>
  `---\ntype: Task\ntitle: A\n${fm}---\n\n# A\n\n${body}\n`;

async function bundle(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-stamps-"));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(dir, path, ".."), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

async function server(dir: string) {
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([
    createServer({ bundle: dir, backlog: join(dir, "backlog") }).connect(a),
    client.connect(b),
  ]);
  const update = async (args: Record<string, unknown>) => {
    const result = await client.callTool({
      name: "propose_update",
      arguments: { by: "human:ito", ...args },
    });
    const [first] = result.content as { text: string }[];
    const text = first?.text ?? "";
    return {
      isError: result.isError === true,
      text,
      content: result.isError
        ? ""
        : (JSON.parse(text) as { content: string }).content,
    };
  };
  return { client, update };
}

test("contentChanged reads the body, title, dependency keys and sources only", () => {
  const before = DOC(
    `state: to_do\ndepends_on: /a.md\nsources:\n  - { title: RFP, resource: ../rfp.pdf }\n${GEN}`,
  );
  const same = (from: string, to: string) =>
    contentChanged(before, before.replace(from, to), "tasks/a.md");
  expect(same("state: to_do", "state: done")).toBe(false);
  expect(same(GEN, "")).toBe(false);
  // Written another way, or with blank lines around the body: the same.
  expect(same("depends_on: /a.md", "depends_on: [/a.md]")).toBe(false);
  expect(same("depends_on: /a.md", "depends_on: '/a.md'")).toBe(false);
  expect(same("\n# A\n\ntext\n", "\n\n# A\n\ntext\n\n")).toBe(false);
  // The SHA-256 recorded in sources is a record, not content.
  expect(
    same("resource: ../rfp.pdf }", "resource: ../rfp.pdf, sha256: abc }"),
  ).toBe(false);
  expect(same("title: A", "title: B")).toBe(true);
  expect(same("depends_on: /a.md", "depends_on: /b.md")).toBe(true);
  expect(same("title: RFP", "title: RFP v2")).toBe(true);
  expect(same("text", "other text")).toBe(true);
  // A version that cannot be read counts as changed.
  expect(contentChanged(before, "---\n: :\n---\n", "tasks/a.md")).toBe(true);
  // The same documents in another order, or written relative or without
  // .md, are the same dependency.
  const two = DOC("depends_on:\n  - /tasks/b.md\n  - /decisions/d.md\n");
  for (const other of [
    "depends_on:\n  - /decisions/d.md\n  - /tasks/b.md\n",
    "depends_on:\n  - b.md\n  - ../decisions/d\n",
    "depends_on: [/tasks/b, /decisions/d.md, /tasks/b.md]\n",
  ]) {
    expect(contentChanged(two, DOC(other), "tasks/a.md")).toBe(false);
  }
  expect(
    contentChanged(two, DOC("depends_on: /tasks/b.md\n"), "tasks/a.md"),
  ).toBe(true);
});

test("propose_update moves generated only when the content changes, and modified always", async () => {
  const dir = await bundle({
    "tasks/a.md": DOC(`state: to_do\ndepends_on: /tasks/b.md\n${GEN}`),
    "tasks/b.md": DOC(GEN),
    "tasks/t.md": DOC("state: to_do\ntimestamp: 2026-11-01T10:00:00+09:00\n"),
  });
  const { client, update } = await server(dir);
  try {
    const modified = /\nmodified: \{ by: human:ito, at: [^}]+ \}\n/;
    // The state alone: generated stays; modified goes above it.
    const state = await update({ path: "tasks/a.md", set: { state: "done" } });
    expect(state.content).toContain("state: done");
    expect(state.content).toMatch(modified);
    expect(state.content).toMatch(/\nmodified: [^\n]+\ngenerated:/);
    expect(state.content).toContain(GEN);
    // Nor generated or modified given by the caller.
    const given = await update({
      path: "tasks/a.md",
      set: {
        state: "done",
        generated: { by: "x", at: "2026-12-01T10:00:00+09:00" },
        modified: { by: "x", at: "2026-12-01T10:00:00+09:00" },
      },
      unset: ["generated"],
    });
    expect(given.content).toContain(GEN);
    expect(given.content).toMatch(modified);
    // A timestamp stays when the content does not change, even when asked
    // to go: it is the only date of the content.
    const legacy = await update({
      path: "tasks/t.md",
      set: { state: "done" },
      unset: ["timestamp"],
    });
    expect(legacy.content).toContain("timestamp: 2026-11-01T10:00:00+09:00");
    expect(legacy.content).not.toContain("generated:");
    // A value it has already: nothing to change, so modified stays.
    const same = await update({ path: "tasks/a.md", set: { state: "to_do" } });
    expect(same.isError).toBe(true);
    expect(same.text).toContain("nothing to change");
    // The same body written another way, or an empty one: refused.
    const reflowed = await update({ path: "tasks/b.md", body: "# A\n\ntext" });
    expect(reflowed.isError).toBe(true);
    const erased = await update({ path: "tasks/b.md", body: "" });
    expect(erased.isError).toBe(true);
    // Only the dates: nothing to change.
    for (const args of [
      { set: { generated: { by: "y", at: "2027-01-01T00:00:00Z" } } },
      {
        set: { created: { by: "y", at: "2027-01-01T00:00:00Z" } },
        resources: true,
      },
      { unset: ["modified"] },
    ]) {
      expect((await update({ path: "tasks/a.md", ...args })).isError).toBe(
        true,
      );
    }
    // The body, the title, a dependency key, sources: generated moves.
    for (const args of [
      { body: "\n# A\n\nnew text\n" },
      { set: { title: "B" } },
      { set: { depends_on: "/tasks/t.md" } },
      { unset: ["depends_on"] },
      { set: { sources: [{ title: "RFP" }] } },
    ]) {
      const r = await update({ path: "tasks/a.md", ...args });
      expect(r.content).toMatch(
        /\ngenerated: \{ by: human:ito, at: 20\d\d-[^,]+, sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \} \}\n/,
      );
      expect(r.content).toMatch(modified);
    }
    const reworded = await update({
      path: "tasks/t.md",
      body: "\n# A\n\nnew\n",
    });
    // generated replaces the legacy timestamp, as before.
    expect(reworded.content).not.toContain("timestamp:");
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update with review sets verified and modified, and may fix the wording", async () => {
  const dir = await bundle({
    "tasks/a.md": DOC(
      `${GEN}review_requested:\n  - { by: adaptrace/supersede, at: 2026-11-02T10:00:00+09:00, because: /decisions/new.md }\n`,
    ),
  });
  const { client, update } = await server(dir);
  try {
    const review = await update({ path: "tasks/a.md", review: true });
    expect(review.content).toMatch(
      /\nverified: \{ by: human:ito, at: [^}]+ \}/,
    );
    expect(review.content).toMatch(
      /\nmodified: \{ by: human:ito, at: [^}]+ \}/,
    );
    expect(review.content).toContain(GEN);
    // A wording fix: the body changes, generated stays (ADR-063).
    const worded = await update({
      path: "tasks/a.md",
      review: true,
      body: "\n# A\n\nThe same text, in other words.\n",
      unset: ["review_requested"],
    });
    expect(worded.isError).toBe(false);
    expect(worded.content).toContain("The same text, in other words.");
    expect(worded.content).toContain(GEN);
    expect(worded.content).toMatch(/\nverified: /);
    expect(worded.content).not.toContain("review_requested");
    // An empty body is no wording fix: it would erase the document.
    for (const empty of ["", "  \n"]) {
      const erased = await update({
        path: "tasks/a.md",
        review: true,
        body: empty,
      });
      expect(erased.isError).toBe(true);
    }
    // Still not other keys.
    const state = await update({
      path: "tasks/a.md",
      review: true,
      set: { state: "done" },
    });
    expect(state.isError).toBe(true);
    // Naming the requests but keeping them all: an ordinary edit.
    const kept = await update({
      path: "tasks/a.md",
      set: {
        state: "done",
        review_requested: [
          {
            by: "adaptrace/supersede",
            at: "2026-11-02T10:00:00+09:00",
            because: "/decisions/new.md",
          },
        ],
      },
    });
    expect(kept.isError).toBe(false);
    expect(kept.content).toContain("state: done");
    expect(kept.content).toContain("review_requested:");
    // created is the creation record: an edit does not rewrite it.
    const created = await update({
      path: "tasks/a.md",
      set: { state: "done", created: { by: "x", at: "2020-01-01T00:00:00Z" } },
    });
    expect(created.content).not.toContain("created:");
    // A request is not settled by an edit that changes no content: that
    // records no review (ADR-067).
    const settle = await update({
      path: "tasks/a.md",
      set: { state: "done" },
      unset: ["review_requested"],
    });
    expect(settle.isError).toBe(true);
    expect(settle.text).toContain("changes no content");
    const changed = await update({
      path: "tasks/a.md",
      body: "\n# A\n\nNew meaning.\n",
      unset: ["review_requested"],
    });
    expect(changed.isError).toBe(false);
    expect(changed.content).toMatch(/\ngenerated: \{ by: human:ito/);
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_document and extract write created, modified and generated alike", async () => {
  const dir = await bundle({ "meetings/m.md": DOC(GEN) });
  const { client } = await server(dir);
  try {
    const result = await client.callTool({
      name: "propose_document",
      arguments: {
        path: "tasks/n.md",
        type: "Task",
        title: "N",
        by: "human:ito",
        frontmatter: {
          state: "to_do",
          created: { by: "x", at: "2020-01-01T00:00:00Z" },
        },
      },
    });
    const [first] = result.content as { text: string }[];
    const content = (JSON.parse(first?.text ?? "") as { content: string })
      .content;
    expect(content).toMatch(
      /\ncreated: \{ by: human:ito, at: (?<at>[^ ]+) \}\nmodified: \{ by: human:ito, at: \k<at> \}\ngenerated: \{ by: human:ito, at: \k<at>, sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \} \}\n---/,
    );
    const drafted = draftDocuments(
      await loadBundle(dir),
      "meetings/m.md",
      [{ type: "Task", id: "t", title: "T" }],
      { by: "human:ito", at: "2026-11-05T10:00:00+09:00" },
    );
    const stamp = "{ by: human:ito, at: 2026-11-05T10:00:00+09:00 }";
    expect(drafted.proposals[0]?.content).toContain(
      `created: ${stamp}\nmodified: ${stamp}\ngenerated: ${stamp.slice(0, -2)}, sha256: {`,
    );
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate checks the form of created and modified", async () => {
  const dir = await bundle({
    "tasks/good.md": DOC(
      `created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\nmodified: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n${GEN}`,
    ),
    "tasks/null.md": DOC(`created: null\nmodified: ~\n${GEN}`),
    "tasks/no-at.md": DOC(`created: { by: human:sato }\n${GEN}`),
    "tasks/date.md": DOC(
      `modified: { by: human:sato, at: 2026-11-01 }\n${GEN}`,
    ),
    "tasks/blank.md": DOC(
      `created:\nmodified: { by: '', at: 2026-11-01T10:00:00Z }\n${GEN}`,
    ),
    "tasks/text.md": DOC(`created: 2026-11-01T10:00:00Z\n${GEN}`),
  });
  try {
    const issues = validate(await loadBundle(dir))
      .filter(
        (i) => i.code === "invalid-created" || i.code === "invalid-modified",
      )
      .map((i) => `${i.file} ${i.code}`)
      .sort();
    expect(issues).toEqual([
      "tasks/blank.md invalid-created",
      "tasks/blank.md invalid-modified",
      "tasks/date.md invalid-modified",
      "tasks/no-at.md invalid-created",
      "tasks/text.md invalid-created",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede puts a new modified before a new generated", async () => {
  const { run } = await import("../src/cli");
  const dir = await bundle({
    "decisions/old.md": "---\ntype: Decision\ntitle: Old\n---\n\n# Old\n",
    "decisions/new.md": "---\ntype: Decision\ntitle: New\n---\n\n# New\n",
  });
  try {
    const { spyOn } = await import("bun:test");
    spyOn(console, "log").mockImplementation(() => {});
    await run([
      "supersede",
      "decisions/old.md",
      "decisions/new.md",
      "--bundle",
      dir,
      "--write",
    ]);
    const text = await Bun.file(join(dir, "decisions/new.md")).text();
    expect(text).toMatch(/\nmodified: [^\n]+\ngenerated: [^\n]+\n---/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("supersede --at in the past does not move a later modified back", async () => {
  const { run } = await import("../src/cli");
  const later = "{ by: human:sato, at: 2026-11-20T10:00:00+09:00 }";
  const dir = await bundle({
    "decisions/old.md": `---\ntype: Decision\ntitle: Old\nmodified: ${later}\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# Old\n`,
    "decisions/new.md":
      "---\ntype: Decision\ntitle: New\ngenerated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n---\n\n# New\n",
  });
  try {
    const { spyOn } = await import("bun:test");
    spyOn(console, "log").mockImplementation(() => {});
    await run([
      "supersede",
      "decisions/old.md",
      "decisions/new.md",
      "--bundle",
      dir,
      "--at",
      "2026-11-05T10:00:00+09:00",
      "--write",
    ]);
    const old = await Bun.file(join(dir, "decisions/old.md")).text();
    expect(old).toContain("status: deprecated");
    // The later modified stays whole: who changed it then, and when.
    expect(old).toContain(`\nmodified: ${later}\n`);
    const added = await Bun.file(join(dir, "decisions/new.md")).text();
    expect(added).toMatch(
      /\nmodified: \{ by: [^,]+, at: 2026-11-05T10:00:00\+09:00 \}\n/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
