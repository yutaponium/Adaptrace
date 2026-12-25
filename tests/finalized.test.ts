import { expect, test } from "bun:test";
import { finalizedOf, withFinalized, withRevoked } from "../src/core/finalized";
import { parseDocument } from "../src/core/frontmatter";

const generated = { by: "human:sato", at: "2026-11-20T10:00:00+09:00" };
const of = (fm: object, rejected = false, migrated = true) =>
  finalizedOf({ type: "Decision", ...fm }, "decisions/b.md", {
    rejected,
    migrated,
  });

test("finalizedOf takes by and at from generated, and guesses nothing", () => {
  expect(of({ generated })).toEqual({ ...generated, migrated: true });
  // Nothing else is known, nor said.
  expect(of({ generated: { ...generated, verified: true } })).toEqual({
    ...generated,
    migrated: true,
  });
  expect(of({ generated }, false, false)).toEqual(generated);
  for (const wrong of [
    undefined,
    null,
    "2026-11-20",
    [generated],
    { by: "human:sato" },
    { at: generated.at },
    { ...generated, by: " " },
    { ...generated, at: "someday" },
  ]) {
    expect([wrong, of({ generated: wrong })]).toEqual([wrong, null]);
  }
});

test("finalizedOf names what it supersedes: one path, or several as a list", () => {
  const supersedes = (value: unknown, rejected = false) =>
    of({ generated, supersedes: value }, rejected)?.supersedes;
  expect(supersedes("/decisions/a.md")).toBe("/decisions/a.md");
  expect(supersedes(["/decisions/a.md"])).toBe("/decisions/a.md");
  // Written from the document, or twice: each once, from the bundle's root.
  expect(supersedes(["a.md", "/decisions/a.md", "/c.md"])).toEqual([
    "/decisions/a.md",
    "/c.md",
  ]);
  for (const none of [undefined, null, []]) {
    expect(supersedes(none)).toBeUndefined();
  }
  // A name with a #, a ? or a % still leads to its file.
  for (const path of ["/d/a%23b.md", "/d/a%3Fb.md", "/d/50%25.md"]) {
    expect(supersedes(path)).toBe(path);
  }
  // One that was rejected replaces nothing.
  expect(supersedes("/decisions/a.md", true)).toBeUndefined();
});

const DOC = `---
type: Decision
title: B # mine
generated: { by: human:sato, at: 2026-11-20T10:00:00+09:00 }
---

# B
`;

test("withFinalized adds one line, and leaves the rest as it was", () => {
  const value = of({ generated, supersedes: "/decisions/a.md" });
  if (value === null) throw new Error("no value");
  const out = withFinalized(DOC, value);
  expect(out).toBe(
    DOC.replace(
      "generated:",
      "finalized: { by: human:sato, at: 2026-11-20T10:00:00+09:00, supersedes: /decisions/a.md, migrated: true }\ngenerated:",
    ),
  );
  // Again: the same.
  expect(withFinalized(out ?? "", value)).toBe(out);
});

test("withFinalized writes several it supersedes as a list", () => {
  const value = of({ generated, supersedes: ["/a.md", "/c.md"] });
  if (value === null) throw new Error("no value");
  const back = parseDocument(withFinalized(DOC, value) ?? "");
  expect(back.ok && back.frontmatter?.finalized).toEqual(value);
});

test("withFinalized writes nothing where it is not safe", () => {
  const value = { ...generated };
  for (const text of [
    DOC.replace("title:", '"finalized": { by: x }\ntitle:'),
    DOC.replace("title:", "finalized: # waiting for the board\ntitle:"),
    "# no frontmatter\n",
    "---\ntitle: [\n---\n",
  ]) {
    expect(withFinalized(text, value)).toBeNull();
  }
});

test("withRevoked adds to what is there, and changes none of it", () => {
  const value = {
    agreed_by: "A社 田中",
    agreed_at: "2026-11-19",
    basis: "/m.md",
    supersedes: ["/a.md", "/c.md"],
    amends: "/d.md",
    ...generated,
    migrated: true as const,
  };
  const revoked = { ...generated, reason: "wrong: draft" };
  const out = withRevoked(withFinalized(DOC, value) ?? "", revoked);
  const back = parseDocument(out ?? "");
  expect(back.ok && back.frontmatter?.finalized).toEqual({ ...value, revoked });
  // Nothing to take back.
  expect(withRevoked(DOC, revoked)).toBeNull();
});
