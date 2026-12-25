// show and read_document tell the same of a document (FR-027): its phase, and
// what may be done to it.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { judgeNow, OPERATIONS } from "../src/checks/actions";
import { formatShow } from "../src/cli/commands/show";
import { loadBundle } from "../src/core/bundle";
import { lifecycle } from "../src/core/lifecycle";
import { inTools, toolCommand } from "../src/mcp/words";
import { asked, putDocs, tools } from "./ask";
import { OTHERS, STATES, type State, stamp } from "./states";

const T = "d/t.md";
const root = mkdtempSync(join(tmpdir(), "adaptrace-show-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

// No command does them yet: each is told of with its command.
const LATER = ["revoke", "snapshot-source", "move"];

test.each(Object.keys(STATES) as State[])(
  "a document that is %s, by the command and the tool",
  async (state) => {
    const dir = join(root, state.replaceAll(" ", "-"));
    const docs = { ...OTHERS, ...STATES[state] };
    putDocs(
      dir,
      Object.fromEntries(
        Object.entries(docs).map(([p, fm]) => [
          p,
          { ...fm, generated: stamp(2) },
        ]),
      ),
    );
    const cli = await asked(["show", T, "--bundle", dir]);
    expect(cli.code).toBe(0);
    const server = await tools(dir);
    const mcp = await server.call("read_document", { path: T });
    await server.close();
    // The tool names the tools where the command names the commands.
    const words = (value: unknown): unknown =>
      JSON.parse(JSON.stringify(value), (key, v) =>
        typeof v !== "string"
          ? v
          : key === "command"
            ? toolCommand(v)
            : inTools(v),
      );
    expect(mcp.json).toEqual(words(cli.json));

    const lc = lifecycle(await loadBundle(dir));
    expect(Object.keys(cli.json.actions)).toEqual(
      OPERATIONS.filter((o) => !LATER.includes(o)),
    );
    for (const [name, a] of Object.entries(cli.json.actions)) {
      const { verdict, conditions, refusal } = judgeNow(
        lc,
        T,
        name as (typeof OPERATIONS)[number],
      );
      expect(a).toEqual({
        verdict,
        conditions,
        ...(refusal === undefined ? {} : { refusal }),
      });
    }
    const text = formatShow(cli.json);
    expect(text).toContain(`phase    ${cli.json.lifecycle.phase}`);
    expect(text).toContain("The text.");
  },
);

test("a document whose phase cannot be told is shown with why", async () => {
  const dir = join(root, "wrong");
  putDocs(dir, {
    [T]: { type: "Decision", finalized: true, generated: stamp(2) },
  });
  const { code, json } = await asked(["show", T, "--bundle", dir]);
  expect(code).toBe(0);
  expect(json.lifecycle.problem.code).toBe("record-to-fix");
  expect(json.actions.review).toMatchObject({
    verdict: "refused",
    refusal: { code: "record-to-fix" },
  });
});

test("show needs a document of the bundle", async () => {
  const dir = join(root, "none");
  putDocs(dir, { [T]: { type: "Decision" } });
  const { code, err } = await asked(["show", "d/none.md", "--bundle", dir]);
  expect(code).not.toBe(0);
  expect(err).toContain("d/none.md");
});
