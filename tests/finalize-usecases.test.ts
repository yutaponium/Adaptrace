// The use cases 15 to 21 of docs/spec/lifecycle.md, each from the first
// command to the last (SC-002): what the document says to run can be run.
import { expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateAll } from "../src/checks/drift";
import { loadBundle } from "../src/core/bundle";
import { asked } from "./ask";
import { frontmatter, kit, phaseIn, toReview } from "./settled";

const { root } = kit("usecases");
const DECISION = ["--type", "Decision", "--set", "decision_state=proposed"];
const OK = ["--decision-state", "accepted"];
const WHY = ["--reason", "finalized by mistake"];

// A bundle, and what runs a command in it: a minute later each time, as each
// record is after the one before.
function project(name: string) {
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, "adaptrace.yml"), "format: 3\ntimezone: UTC\n");
  let minute = 0;
  const run = async (command: string, ...more: string[]) => {
    const at = new Date(Date.UTC(2026, 0, 5, 9, minute++)).toISOString();
    const words = [...command.split(" "), ...more, "--by", "human:sato"];
    const { code, json } = await asked([
      ...[...words, "--at", at, "--bundle", dir, "--write"],
    ]);
    expect([command, code, json.refused]).toEqual([command, 0, undefined]);
    return json;
  };
  const decide = async (path: string, ...more: string[]) => {
    await run(`new ${path}`, "--title", path, ...DECISION, ...more);
    return run(`finalize ${path}`, ...OK);
  };
  const phases = async (...paths: string[]) =>
    Object.fromEntries(
      await Promise.all(
        paths.map(async (p) => [p, await phaseIn(dir, `${p}.md`)]),
      ),
    );
  // Nothing is left to put right.
  const clean = async () =>
    expect(
      validateAll(await loadBundle(dir)).filter((i) => i.code !== "orphan"),
    ).toEqual([]);
  return { dir, run, decide, phases, clean };
}

test("15: minutes are kept, and a decision is made on them", async () => {
  const { dir, run, phases, clean } = project("15");
  await run("new m/weekly --type Meeting --title Weekly --finalize");
  const from = ["--set", "derived_from=/m/weekly.md"];
  await run("new d/one --title One", ...DECISION, ...from);
  await run("finalize d/one", ...OK, "--basis", "m/weekly.md");
  expect(await phases("m/weekly", "d/one")).toEqual({
    "m/weekly": "fixed",
    "d/one": "fixed",
  });
  expect(frontmatter(dir, "d/one.md").finalized).toMatchObject({
    basis: "/m/weekly.md",
  });
  await clean();
});

test("16: a decision is replaced, and what rests on it is reviewed", async () => {
  const { dir, run, decide, phases, clean } = project("16");
  await decide("d/one");
  await run("new t/task --type Requirement --title Task");
  await run("link t/task --add depends_on=/d/one.md --reviewed");
  expect(await toReview(dir)).toEqual([]);
  await decide("d/two", "--set", "supersedes=/d/one.md");
  expect(await toReview(dir)).toEqual(["t/task.md"]);
  await run("review t/task --ack /d/one.md");
  expect(await toReview(dir)).toEqual([]);
  expect(await phases("d/one", "d/two", "t/task")).toEqual({
    "d/one": "superseded",
    "d/two": "fixed",
    "t/task": "updating",
  });
  await clean();
});

test("17: a proposal is rejected", async () => {
  const { run, decide, phases, clean } = project("17");
  await decide("d/one");
  const names = ["--set", "supersedes=/d/one.md"];
  await run("new d/two --title Two", ...DECISION, ...names);
  await run("finalize d/two --decision-state rejected");
  expect(await phases("d/one", "d/two")).toEqual({
    "d/one": "fixed",
    "d/two": "fixed",
  });
  await clean();
});

test("18: a part of a decision is changed", async () => {
  const { dir, decide, phases, clean } = project("18");
  await decide("d/one");
  await decide("d/two", "--set", "amends=/d/one.md");
  expect(await phases("d/one", "d/two")).toEqual({
    "d/one": "fixed",
    "d/two": "fixed",
  });
  expect(frontmatter(dir, "d/one.md").amended_by).toEqual(["/d/two.md"]);
  await clean();
});

test("19: a proposal is withdrawn, and made again", async () => {
  const { run, phases, clean } = project("19");
  await run("new d/one --title One", ...DECISION);
  await run("set d/one --set status=deprecated");
  expect(await phases("d/one")).toEqual({ "d/one": "cancelled-draft" });
  await run("set d/one --unset status");
  await run("finalize d/one", ...OK);
  expect(await phases("d/one")).toEqual({ "d/one": "fixed" });
  await clean();
});

test("20: a decision is no longer needed", async () => {
  const { run, decide, phases, clean } = project("20");
  await decide("d/one");
  await run("set d/one --set status=deprecated");
  expect(await phases("d/one")).toEqual({ "d/one": "cancelled" });
  await clean();
});

test("21: a decision finalized by mistake is taken back", async () => {
  const { run, decide, phases, clean } = project("21");
  await decide("d/one");
  await decide("d/two", "--set", "supersedes=/d/one.md");
  // Cancelled first or not, it is the same.
  await run("set d/two --set status=deprecated");
  await run("revoke d/two", ...WHY);
  await decide("d/three", "--set", "supersedes=/d/one.md");
  await run("revoke d/three", ...WHY);
  expect(await phases("d/one", "d/two", "d/three")).toEqual({
    "d/one": "fixed",
    "d/two": "revoked",
    "d/three": "revoked",
  });
  await clean();
});
