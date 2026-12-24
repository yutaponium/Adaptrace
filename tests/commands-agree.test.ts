// What a command does to a document is what judge() allows (SC-005): in every
// state of a document, for every operation the commands have, the CLI and the
// MCP server refuse the same, with the same code, or do it.
import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { type Details, judge, type Operation } from "../src/checks/actions";
import { run } from "../src/cli";
import { loadBundle } from "../src/core/bundle";
import { editFrontmatter, serializeDocument } from "../src/core/frontmatter";
import { copiesOf, lifecycle } from "../src/core/lifecycle";
import { createServer } from "../src/mcp";
import { inTools } from "../src/mcp/words";
import { asked } from "./ask";
import { baselined } from "./hashed";
import { type Docs, OTHERS, STATES, type State, stamp } from "./states";

const T = "d/t.md";
const root = await mkdtemp(join(tmpdir(), "adaptrace-agree-"));
afterEach(() => mock.restore());
afterAll(() => rm(root, { recursive: true, force: true }));

// Edited after its record, by hand: the body, or the title.
type Edited = "body" | "title";

// The documents of a state on disk, each recorded as it is.
async function bundleOf(name: string, docs: Docs, edited?: Edited) {
  const dir = join(root, `${name}-${edited ?? "as recorded"}`);
  const all: Docs = { ...OTHERS, ...docs };
  for (const [path, fm] of Object.entries(all)) {
    let text = baselined(
      serializeDocument(
        { title: path, ...fm, generated: stamp(2) },
        "\nThe text.\n",
      ),
      path,
    );
    if (path === T && edited === "body") {
      text = text.replace("The text", "Another text");
    }
    if (path === T && edited === "title") {
      text = editFrontmatter(text, { title: "Another" });
    }
    await mkdir(join(dir, dirname(path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  await writeFile(join(dir, "adaptrace.yml"), "format: 3\ntimezone: UTC\n");
  return dir;
}

interface Case<O extends Operation = Operation> {
  operation: O;
  details: Details[O];
  edited?: Edited;
  // The command line after the document, and the tool with its arguments.
  command: string;
  args: string[];
  tool: string;
  input: Record<string, unknown>;
  // Refusals that are no matter of the state of the document, by which judge()
  // does not answer.
  other?: string[];
}
const review = (
  details: Details["review"],
  edited?: Edited,
  other?: string[],
): Case<"review"> => ({
  operation: "review",
  details: {
    bodyChanged: edited === "body",
    frontmatterChanged: edited === "title",
    ...details,
  },
  edited,
  command: "review",
  args: details.meaningChanged ? ["--meaning-changed"] : [],
  tool: "propose_review",
  input: { meaningChanged: details.meaningChanged ?? false },
  other,
});
const stamped = (edited?: Edited, other?: string[]): Case<"stamp"> => ({
  operation: "stamp",
  details: { bodyChanged: edited === "body" },
  edited,
  command: "stamp",
  args: [],
  tool: "propose_stamp",
  input: {},
  other,
});
const link = (
  operation: "link-add" | "link-remove",
  key: Details["link-add"]["key"],
  target: string,
  other?: string[],
): Case => {
  const adds = operation === "link-add";
  return {
    operation,
    details: { key, target },
    command: "link",
    args: [adds ? "--add" : "--remove", `${key}=${target}`],
    tool: "propose_link",
    input: { [adds ? "add" : "remove"]: [{ key, to: target }] },
    other,
  };
};
const set = (key: string, value?: unknown, other?: string[]): Case<"set"> => ({
  operation: "set",
  details: value === undefined ? { key } : { key, value },
  command: "set",
  args:
    value === undefined
      ? ["--unset", key]
      : [
          "--set",
          `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`,
        ],
  tool: "propose_update",
  input: value === undefined ? { unset: [key] } : { set: { [key]: value } },
  other,
});

const CASES: Record<string, Case> = {
  review: review({}),
  "review of an edited body": review({}, "body"),
  "review of another meaning": review({ meaningChanged: true }, "body"),
  "review of an edited title": review({}, "title", ["unrecorded-change"]),
  stamp: stamped(undefined, ["no-change-since-record"]),
  "stamp of an edited body": stamped("body"),
  "stamp of an edited title": stamped("title"),
  "link --add depends_on": link("link-add", "depends_on", "/d/item.md"),
  "link --add derived_from": link("link-add", "derived_from", "/d/decision.md"),
  "link --add satisfies": link("link-add", "satisfies", "/d/item.md"),
  "link --add changes": link("link-add", "changes", "/d/item.md"),
  "link --add supersedes": link("link-add", "supersedes", "/d/decision.md"),
  "link --add amends": link("link-add", "amends", "/d/decision.md"),
  "link --remove": link("link-remove", "depends_on", "/d/item.md", [
    "no-such-dependency",
  ]),
  "set owner": set("owner", "sato"),
  "set title": set("title", "Another"),
  "set sources": set("sources", [{ title: "RFP" }]),
  "set resource": set("resource", "https://example.com/x.pdf"),
  "set decision_state": set("decision_state", "accepted"),
  "set work_state": set("work_state", "done"),
  "set type": set("type", "Task"),
  "set status=deprecated": set("status", "deprecated"),
  "set status=draft": set("status", "draft"),
  "set --unset status": set("status"),
};

interface Said {
  code: string | null;
  message: string | null;
}
async function cli(dir: string, c: Case): Promise<Said> {
  const out: string[] = [];
  spyOn(console, "log").mockImplementation((t) => void out.push(String(t)));
  spyOn(console, "error").mockImplementation(() => {});
  const code = await run([
    ...[c.command, T, ...c.args, "--by", "human:sato"],
    ...["--bundle", dir, "--format", "json"],
  ]);
  mock.restore();
  const refused = JSON.parse(out.join("\n")).refused?.[0];
  if (refused === undefined && code !== 0) throw new Error(out.join("\n"));
  return {
    code: refused?.code ?? null,
    message: refused?.message ?? null,
  };
}
async function tool(client: Client, c: Case): Promise<Said> {
  const named = c.tool === "propose_stamp" ? { paths: [T] } : { path: T };
  const result = (await client.callTool({
    name: c.tool,
    arguments: { ...named, ...c.input, by: "human:sato" },
  })) as { isError?: boolean; content: { text: string }[] };
  if (!result.isError) return { code: null, message: null };
  const [message, json] = result.content.map((x) => x.text);
  if (json === undefined) throw new Error(message);
  const [refused] = JSON.parse(json).refused;
  return { code: refused.code, message: refused.message };
}

test.each(Object.keys(STATES) as State[])(
  "every operation on a document that is %s",
  async (state) => {
    const wrong: unknown[] = [];
    let refused = 0;
    let done = 0;
    for (const edited of [undefined, "body", "title"] as const) {
      const dir = await bundleOf(state, STATES[state], edited);
      const lc = lifecycle(await loadBundle(dir));
      const client = new Client({ name: "test", version: "0" });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await createServer({ bundle: dir, backlog: "none" }).connect(a);
      await client.connect(b);
      for (const [name, c] of Object.entries(CASES)) {
        if (c.edited !== edited) continue;
        const { refusal } = judge(lc, T, c.operation, c.details as never);
        const code = refusal?.code ?? null;
        // Of a command line that is wrong whatever the document is (usage),
        // set tells before it reads one, and names none.
        const message = code === "usage" ? null : (refusal?.message ?? null);
        for (const [who, said] of [
          ["cli", await cli(dir, c)],
          ["mcp", await tool(client, c)],
        ] as const) {
          const same =
            said.code === code &&
            (message === null ||
              said.message === (who === "cli" ? message : inTools(message)));
          if (same) continue;
          if (code === null && c.other?.includes(said.code ?? "")) continue;
          wrong.push({ name, who, want: { code, message }, said });
        }
        if (code === null) done++;
        else refused++;
      }
      await client.close();
    }
    expect(wrong).toEqual([]);
    expect(done + refused).toBe(Object.keys(CASES).length);
    // At least a key that is not content may be changed, and the type never.
    expect(done).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  },
);

// health --keep and --unkeep write a key that is no content: no phase refuses
// them, and the copies are put right as by any command that writes (ADR-134).
test.each(Object.keys(STATES) as State[])(
  "health --unkeep of a document that is %s",
  async (state) => {
    const kept = [
      {
        code: "orphan",
        reason: "on purpose",
        by: "human:sato",
        at: stamp(3).at,
      },
    ];
    const docs: Docs = STATES[state];
    const dir = await bundleOf(`${state}, kept`, {
      ...docs,
      [T]: { ...docs[T], health_kept: kept } as Docs[string],
    });
    const { code, err } = await asked([
      ...["health", dir, "--unkeep", `${T}:orphan`],
      ...["--by", "human:sato", "--write"],
    ]);
    expect([code, err]).toEqual([0, ""]);
    const bundle = await loadBundle(dir);
    expect(bundle.concepts.get(T)?.frontmatter.health_kept).toBeUndefined();
    const copies = copiesOf(lifecycle(bundle), T);
    expect(copies.ok && copies.differences).toEqual([]);
    expect(bundle.concepts.get(T)?.frontmatter.superseded_by).toBe(
      state === "superseded" ? "/n.md" : undefined,
    );
  },
);

// An import changes a task as set and link do: what judge() refuses is left
// out, with its reason.
test.each([
  ["a draft", { status: "draft" }, true],
  ["in use", {}, true],
  ["cancelled", { status: "deprecated" }, false],
])(
  "sync imports a title into a task that is %s: %p",
  async (name, more, may) => {
    const dir = await bundleOf(`sync, ${name}`, {
      [T]: { type: "Task", work_state: "to_do" },
    });
    const backlog = join(dir, "backlog");
    const sync = () => asked(["sync", dir, "--backlog", backlog, "--write"]);
    await mkdir(join(backlog, "tasks"), { recursive: true });
    await writeFile(
      join(backlog, "config.yml"),
      'project_name: "x"\nstatuses: ["To Do", "In Progress", "Done"]\ntask_prefix: "back"\n',
    );
    expect((await sync()).code).toBe(0);
    const doc = join(dir, T);
    await writeFile(doc, editFrontmatter(await readFile(doc, "utf8"), more));
    const [file = ""] = await readdir(join(backlog, "tasks"));
    const task = join(backlog, "tasks", file);
    await writeFile(
      task,
      (await readFile(task, "utf8")).replace(/^title: .*$/m, "title: Another"),
    );
    const bundle = await loadBundle(dir);
    const { refusal } = judge(lifecycle(bundle), T, "set", {
      key: "title",
      value: "Another",
    });
    expect(refusal === undefined).toBe(may);
    const { json } = await sync();
    const told = (json.errors as { path: string; message: string }[]).map(
      (e) => e.message,
    );
    expect(told).toEqual(
      refusal === undefined ? [] : [`not imported: ${refusal.message}`],
    );
    const now = (await loadBundle(dir)).concepts.get(T)?.frontmatter.title;
    expect(now).toBe(may ? "Another" : T);
  },
);

// validate advises no command that the document would be refused by: its
// records are those that record it.
test.each(Object.keys(STATES) as State[])(
  "validate names what records an edit of a document that is %s",
  async (state) => {
    for (const edited of ["body", "title"] as const) {
      const dir = await bundleOf(`${state}, told`, STATES[state], edited);
      const { json } = await asked(["validate", dir]);
      const issue = (
        json as { code: string; file: string; records?: string[] }[]
      ).find((i) => i.code === "stale-generated" && i.file === T);
      expect(issue).toBeDefined();
      const works: string[] = [];
      for (const command of ["review", "stamp"]) {
        const by = ["--by", "human:sato", "--bundle", dir];
        const { code } = await asked([command, T, ...by]);
        if (code === 0) works.push(command);
      }
      expect([edited, issue?.records ?? []]).toEqual([edited, works]);
    }
  },
);
