import { afterEach, expect, mock, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadBundle } from "../src/bundle";
import { draftDocuments } from "../src/extract";
import { editFrontmatter } from "../src/frontmatter";
import { withBaseline } from "../src/hash";
import { createServer } from "../src/mcp";
import { contentChanged } from "../src/stamps";
import { validate } from "../src/validate";
import { hashRecords } from "./hashed";

// created, modified, and generated moved only by a change of the content
// (ADR-063).

afterEach(() => {
  mock.restore();
});

const GEN = "generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }\n";
const DOC = (fm: string, body = "text") =>
  `---\ntype: Task\ntitle: A\n${fm}---\n\n# A\n\n${body}\n`;

// A bundle of this version's data format (ADR-082).
async function bundle(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-stamps-"));
  for (const [path, text] of Object.entries({
    "adaptrace.yml": "format: 1\n",
    ...files,
  })) {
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
  // A document whose latest record holds the hash of its content, as stamp
  // writes it: a change of the content can be told from it.
  const hashed = (fm: string) => {
    const text = DOC(fm);
    return withBaseline(
      editFrontmatter(text, {
        generated: { by: "human:sato", at: "2026-11-01T10:00:00+09:00" },
      }),
      "tasks/a.md",
    );
  };
  const dir = await bundle({
    "tasks/a.md": hashed("state: to_do\ndepends_on: /tasks/b.md\n"),
    "tasks/b.md": DOC(GEN),
    "tasks/t.md": DOC("state: to_do\ntimestamp: 2026-11-01T10:00:00+09:00\n"),
  });
  const { client, update } = await server(dir);
  try {
    const modified = /\nmodified: \{ by: human:ito, at: [^}]+ \}\n/;
    const kept =
      /\ngenerated: \{ by: human:sato, at: 2026-11-01T10:00:00\+09:00 \}\n/;
    // The state alone: generated stays; modified goes above it.
    const state = await update({ path: "tasks/a.md", set: { state: "done" } });
    expect(state.content).toContain("state: done");
    expect(state.content).toMatch(modified);
    expect(state.content).toMatch(/\nmodified: [^\n]+\ngenerated:/);
    expect(state.content).toMatch(kept);
    // A record given by the caller is refused, as set refuses it.
    for (const [args, says] of [
      [
        { set: { generated: { by: "y", at: "2027-01-01T00:00:00Z" } } },
        "'generated' is a record",
      ],
      [
        { set: { created: { by: "y", at: "2027-01-01T00:00:00Z" } } },
        "'created' is a record",
      ],
      [{ unset: ["modified"] }, "'modified' is a record"],
      [
        { set: { state: "done" }, unset: ["timestamp"] },
        "'timestamp' is a record",
      ],
      [{ set: { review_requested: [] } }, "'review_requested' is a record"],
      [{ set: { resource_sha256: "x" } }, "'resource_sha256' is a record"],
      [{ set: { depends_on: "/tasks/t.md" } }, "use propose_link"],
      [{ unset: ["depends_on"] }, "use propose_link"],
    ] as const) {
      const r = await update({ path: "tasks/a.md", ...args });
      expect(r.isError).toBe(true);
      expect(r.text).toContain(says);
    }
    // The parameters removed in v3.0.0 are no longer read (ADR-076).
    for (const removed of ["review", "resources"]) {
      const r = await update({
        path: "tasks/a.md",
        set: { state: "done" },
        [removed]: true,
      });
      expect(r.isError).toBe(true);
      expect(r.text).toContain(`${removed} was removed in v3.0.0`);
    }
    // false never did anything: it is let through.
    const off = await update({
      path: "tasks/a.md",
      set: { state: "done" },
      review: false,
      resources: false,
    });
    expect(off.isError).toBe(false);
    // A legacy timestamp does not follow the rules (ADR-082): refused,
    // with the way to bring it to them.
    const legacy = await update({ path: "tasks/t.md", set: { state: "done" } });
    expect(legacy.isError).toBe(true);
    expect(legacy.text).toContain("tasks/t.md:");
    expect(legacy.text).toContain("adaptrace migrate <document> --reviewed");
    // A value it has already: nothing to change, so modified stays.
    const same = await update({ path: "tasks/a.md", set: { state: "to_do" } });
    expect(same.isError).toBe(true);
    expect(same.text).toContain("nothing to change");
    // The same body written another way, or an empty one: refused.
    const reflowed = await update({ path: "tasks/a.md", body: "# A\n\ntext" });
    expect(reflowed.isError).toBe(true);
    expect(reflowed.text).toContain("nothing to change");
    const erased = await update({ path: "tasks/a.md", body: "" });
    expect(erased.isError).toBe(true);
    expect(erased.text).toContain("would erase the document");
    // The body, the title, sources: generated moves, with the hash.
    for (const args of [
      { body: "\n# A\n\nnew text\n" },
      { set: { title: "B" } },
      { set: { sources: [{ title: "RFP" }] } },
    ]) {
      const r = await update({ path: "tasks/a.md", ...args });
      expect(r.content).toMatch(
        /\ngenerated: \{ by: human:ito, at: 20\d\d-[^ ]+ \}\n(?:[^\n]*\n)*content_sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \}\n/,
      );
      expect(r.content).toMatch(modified);
    }
    // A record without a hash, or a legacy timestamp, does not follow the
    // rules (ADR-082): a change is refused, with the way to fix it.
    for (const [path, advice] of [
      ["tasks/b.md", "the CLI's adaptrace migrate"],
      ["tasks/t.md", "the CLI's adaptrace migrate <document> --reviewed"],
    ] as const) {
      const r = await update({ path, body: "\n# A\n\nnew\n" });
      expect(r.isError).toBe(true);
      expect(r.text).toContain(advice);
    }
    // A body edited by hand after the record: recorded first.
    await writeFile(
      join(dir, "tasks/a.md"),
      hashed("state: to_do\ndepends_on: /tasks/b.md\n").replace(
        "\ntext\n",
        "\nhand\n",
      ),
    );
    const hand = await update({ path: "tasks/a.md", body: "\n# A\n\nnew\n" });
    expect(hand.isError).toBe(true);
    expect(hand.text).toContain(
      "its body changed after Adaptrace last wrote or recorded it",
    );
    expect(hand.text).toContain(
      "record that first with propose_review or propose_stamp, then call propose_update",
    );
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("propose_update reads ack and sources as the other tools do", async () => {
  const hashed = (fm: string, path: string, at: string) => {
    const text = DOC(fm);
    return withBaseline(
      editFrontmatter(text, { generated: { by: "human:sato", at } }),
      path,
    );
  };
  const dir = await bundle({
    "tasks/a.md": hashed(
      "depends_on: /tasks/b.md\nsources:\n  - { title: RFP, resource: ./rfp.pdf }\n",
      "tasks/a.md",
      "2026-11-01T10:00:00+09:00",
    ),
    // Changed after a: a change of a's content must name it in ack.
    "tasks/b.md": hashed("", "tasks/b.md", "2026-11-02T10:00:00+09:00"),
    "tasks/rfp.pdf": "pdf",
  });
  const { client, update } = await server(dir);
  try {
    const body = { path: "tasks/a.md", body: "\n# A\n\nnew\n" };
    expect((await update(body)).text).toContain("ack");
    // A bundle absolute path, or one without .md, names the document.
    for (const ack of [["/tasks/b.md"], ["tasks/b"], ["tasks/b.md"]]) {
      expect((await update({ ...body, ack })).isError).toBe(false);
    }
    const nope = await update({ ...body, ack: ["nope"] });
    expect(nope.isError).toBe(true);
    expect(nope.text).toContain("nope");
    // sources takes titles; a title there keeps its resource.
    const titles = await update({
      path: "tasks/a.md",
      set: { sources: [" RFP ", { title: "Memo" }] },
      ack: ["/tasks/b.md"],
    });
    expect(titles.content).toContain("resource: ./rfp.pdf");
    expect(titles.content).toContain("Memo");
    for (const sources of [
      [{ title: "RFP", resource: "./new.pdf" }],
      [{ resource: "./x.pdf" }],
      [null],
      ["null"],
      [],
      "RFP",
    ]) {
      const r = await update({ path: "tasks/a.md", set: { sources } });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("sources takes titles");
    }
    // The same body with other spaces around it: nothing to change.
    const spaced = await update({
      path: "tasks/a.md",
      body: "  \n# A\n\ntext  \n",
    });
    expect(spaced.isError).toBe(true);
    expect(spaced.text).toContain("nothing to change");
    // The messages name the parameters, not the CLI's options.
    const both = await update({
      path: "tasks/a.md",
      set: { state: "x" },
      unset: ["state"],
    });
    expect(both.text).toBe("'state' is given to both set and unset");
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
      /\ncreated: \{ by: human:ito, at: (?<at>[^ ]+) \}\nmodified: \{ by: human:ito, at: \k<at> \}\ngenerated: \{ by: human:ito, at: \k<at> \}\ncontent_sha256: \{ frontmatter: "v1:[0-9a-f]{64}", body: "v1:[0-9a-f]{64}" \}\n---/,
    );
    const drafted = draftDocuments(
      await loadBundle(dir),
      "meetings/m.md",
      [{ type: "Task", id: "t", title: "T" }],
      { by: "human:ito", at: "2026-11-05T10:00:00+09:00" },
    );
    const stamp = "{ by: human:ito, at: 2026-11-05T10:00:00+09:00 }";
    expect(drafted.proposals[0]?.content).toContain(
      `created: ${stamp}\nmodified: ${stamp}\ngenerated: ${stamp}\n`,
    );
    expect(drafted.proposals[0]?.content).toContain("\ncontent_sha256: {");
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
    expect(text).toMatch(
      /\nmodified: [^\n]+\ngenerated: [^\n]+\ncontent_sha256: [^\n]+\n---/,
    );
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
  // supersede needs the hash in the new document's record (v3.0.0).
  await hashRecords(dir);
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
