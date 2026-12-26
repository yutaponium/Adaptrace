// What the tests of finalize and revoke share: bundles whose documents are
// recorded and reviewed, and what the commands leave in them.
import { afterAll, expect } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REFUSAL_CODES, type RefusalCode } from "../src/checks/refusal";
import { loadBundle } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { parseDocument } from "../src/core/frontmatter";
import { buildGraph } from "../src/core/graph";
import { stale } from "../src/core/impact";
import { lifecycle, phaseOf } from "../src/core/lifecycle";
import { resourceStates } from "../src/core/resource";
import { type Answer, asked, putDocs } from "./ask";
import { hashRecords } from "./hashed";
import { type Docs, stamp } from "./states";

const T = "d/t.md";
export const BY = ["--by", "human:sato", "--at", stamp(20).at];
export const ACCEPTED = ["--decision-state", "accepted"];
export const read = (dir: string, path = T) =>
  readFileSync(join(dir, path), "utf8");
export const frontmatter = (dir: string, path = T): Frontmatter => {
  const parsed = parseDocument(read(dir, path));
  return (parsed.ok ? parsed.frontmatter : null) ?? {};
};
export const all = (dir: string) =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .map((p) => [p, readFileSync(p, "utf8")]),
  );
export const phaseIn = async (dir: string, path = T) => {
  const is = phaseOf(lifecycle(await loadBundle(dir)), path);
  return is.ok ? (is.reason ?? is.phase) : is.problem.code;
};
export const toReview = async (dir: string) => {
  const bundle = await loadBundle(dir);
  return stale(
    bundle,
    buildGraph(bundle),
    new Map(),
    new Date(stamp(20).at),
    resourceStates(bundle),
  )
    .stale.map((s) => s.path)
    .sort();
};
// Runs a command as a refusal or a preview gives it.
export async function runs(command: string): Promise<Answer> {
  const [, ...args] = command
    .replace("<you>", "human:sato")
    .replace("<why>", "mistake")
    .split(" ");
  const answer = await asked([...args, "--write"]);
  expect(answer.json?.refused).toBeUndefined();
  expect(answer.code).toBe(0);
  return answer;
}

// A directory of its own for a test file, gone after it.
export function kit(name: string) {
  const root = mkdtempSync(join(tmpdir(), `adaptrace-${name}-`));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  let made = 0;
  return {
    root,
    // Each document recorded on the first day, with what it rests on as
    // reviewed.
    async bundleOf(docs: Docs, files: Record<string, string> = {}) {
      const dir = join(root, String(made++));
      putDocs(
        dir,
        Object.fromEntries(
          Object.entries(docs).map(([p, fm]) => [
            p,
            { created: stamp(1), generated: stamp(2), ...fm },
          ]),
        ),
      );
      for (const [p, text] of Object.entries(files)) {
        writeFileSync(join(dir, p), text);
      }
      await hashRecords(dir);
      return dir;
    },
    // Refused for this alone, with nothing written.
    async refusedOnly(
      dir: string,
      codes: RefusalCode[],
      act: () => Promise<Answer>,
    ): Promise<Answer> {
      const before = all(dir);
      const answer = await act();
      expect(
        answer.json?.refused?.map((r: { code: string }) => r.code),
      ).toEqual(codes);
      for (const r of answer.json.refused) {
        expect(r.action).toBe(REFUSAL_CODES[r.code as RefusalCode]);
      }
      expect(answer.code).toBe(codes[0] === "usage" ? 2 : 1);
      expect(all(dir)).toEqual(before);
      return answer;
    },
  };
}
