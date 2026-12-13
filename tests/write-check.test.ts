// A write checks that nothing changed after the bundle was read (ADR-105).
import { afterEach, expect, test } from "bun:test";
import {
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBundle } from "../src/bundle";
import { RefusedError, writeChanges } from "../src/cli/shared";
import { changedSince } from "../src/write-check";

const dirs: string[] = [];

afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "adaptrace-write-check-"));
  dirs.push(dir);
  await cp("tests/fixtures/supersede", dir, { recursive: true });
  return dir;
}

const firstDoc = (texts: ReadonlyMap<string, string>) => {
  const path = [...texts.keys()].find(
    (p) =>
      p.endsWith(".md") && !p.endsWith("index.md") && !p.endsWith("log.md"),
  );
  if (path === undefined) throw new Error("no document in the fixture");
  return path;
};

test("writes when nothing changed after the bundle was read", async () => {
  const dir = await fixture();
  const bundle = await loadBundle(dir);
  const path = firstDoc(bundle.texts);
  const text = `${bundle.texts.get(path)}\nAdded.\n`;
  const out = await writeChanges(bundle, [{ path, text }], true, false);
  expect(out).toEqual({ written: [path], writeError: null, refused: [] });
  expect(await readFile(join(dir, path), "utf8")).toBe(text);
});

test("writes nothing when a planned file changed after it was read", async () => {
  const dir = await fixture();
  const bundle = await loadBundle(dir);
  const [a, b] = [...bundle.texts.keys()].filter(
    (p) =>
      p.endsWith(".md") && !p.endsWith("index.md") && !p.endsWith("log.md"),
  );
  if (a === undefined || b === undefined)
    throw new Error("two documents needed");
  // Another command, or a person, saves b after the bundle was read.
  const edited = `${bundle.texts.get(b)}\nSaved by hand.\n`;
  await writeFile(join(dir, b), edited);
  // A refusal to run again (ADR-107), not a failed write.
  const refused = await writeChanges(
    bundle,
    [
      { path: a, text: "planned a\n" },
      { path: b, text: "planned b\n" },
    ],
    true,
    false,
  ).catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(RefusedError);
  expect((refused as RefusedError).message).toContain(b);
  expect((refused as RefusedError).message).toContain("ADR-105");
  expect((refused as RefusedError).refusals).toMatchObject([
    { path: b, code: "changed-after-read", action: "retry" },
  ]);
  // Neither file is written: a is as read, b keeps the edit.
  expect(await readFile(join(dir, a), "utf8")).toBe(bundle.texts.get(a) ?? "");
  expect(await readFile(join(dir, b), "utf8")).toBe(edited);
});

test("a file saved back to what was read counts as unchanged", async () => {
  const dir = await fixture();
  const bundle = await loadBundle(dir);
  const path = firstDoc(bundle.texts);
  const was = bundle.texts.get(path) ?? "";
  await writeFile(join(dir, path), `${was}x`);
  await writeFile(join(dir, path), was);
  expect(await changedSince(dir, [path], bundle.texts)).toEqual([]);
});

test("a file to create must still be missing", async () => {
  const dir = await fixture();
  const bundle = await loadBundle(dir);
  const path = "tasks/new-one.md";
  expect(await changedSince(dir, [path], bundle.texts)).toEqual([]);
  await writeFile(join(dir, path), "made in between\n");
  const refused = await writeChanges(
    bundle,
    [{ path, text: "planned\n" }],
    true,
    false,
  ).catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(RefusedError);
  expect((refused as RefusedError).message).toContain(path);
  expect(await readFile(join(dir, path), "utf8")).toBe("made in between\n");
});

test("a deleted file counts as changed", async () => {
  const dir = await fixture();
  const bundle = await loadBundle(dir);
  const path = firstDoc(bundle.texts);
  await rm(join(dir, path));
  expect(await changedSince(dir, [path], bundle.texts)).toEqual([path]);
});

test("a symlinked adaptrace.yml is read, so writing it is not refused", async () => {
  const dir = await fixture();
  const shared = join(dir, "..", `shared-${Date.now()}.yml`);
  dirs.push(shared);
  await writeFile(shared, await readFile(join(dir, "adaptrace.yml"), "utf8"));
  await rm(join(dir, "adaptrace.yml"));
  await symlink(shared, join(dir, "adaptrace.yml"));
  const bundle = await loadBundle(dir);
  expect(bundle.files.has("adaptrace.yml")).toBe(false);
  expect(await changedSince(dir, ["adaptrace.yml"], bundle.texts)).toEqual([]);
});
