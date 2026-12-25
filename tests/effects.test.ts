// effectsOf tells what a write does to the other documents: only what differs
// between the bundle before and after it (SC-004).
import { expect, test } from "bun:test";
import { withFiles } from "../src/core/bundle";
import type { Frontmatter } from "../src/core/frontmatter";
import { serializeDocument } from "../src/core/frontmatter";
import { lifecycle, phaseOf } from "../src/core/lifecycle";
import { type Effects, effectsOf } from "../src/records/effects";
import { migrated } from "./hashed";
import { over } from "./model/bundle";
import { type Docs, fin, item, off, record, stamp } from "./states";

const NONE: Effects = {
  retired: [],
  restored: [],
  cancelledAgain: [],
  amended: [],
  noLongerAmended: [],
  toReview: [],
};
const OLD = { ...record, ...fin() };
const USER = { ...item, depends_on: "/old.md" };
const by = (key: string, to: string | string[]) => ({
  before: { ...record, [key]: to },
  after: { ...record, [key]: to, ...fin({ [key]: to }) },
});
const revoked = (key: string, to: string) => ({
  before: { ...record, [key]: to, ...fin({ [key]: to }) },
  after: {
    ...record,
    [key]: to,
    ...fin({ [key]: to, revoked: { ...stamp(11), reason: "x" } }),
  },
});
const toReview = [{ path: "user.md", dependencies: ["old.md"] }];
const superseded = { path: "old.md", reason: "superseded" as const };
const ended = (path: string) => ({ path, reason: "ended" as const });
const AMENDS = by("amends", "/old.md").after;

const CASES: [
  string,
  { before: Frontmatter; after: Frontmatter },
  Docs,
  Partial<Effects>,
][] = [
  [
    "replaces one",
    by("supersedes", "/old.md"),
    { "old.md": OLD, "user.md": USER },
    { retired: [superseded], toReview },
  ],
  [
    "replaces several",
    by("supersedes", ["/old.md", "/b.md"]),
    { "old.md": OLD, "b.md": OLD, "user.md": USER },
    {
      retired: [{ path: "b.md", reason: "superseded" }, superseded],
      toReview,
    },
  ],
  [
    "amends one",
    by("amends", "/old.md"),
    { "old.md": OLD, "user.md": USER },
    { amended: ["old.md"], toReview },
  ],
  [
    "amends an amendment",
    by("amends", "/a.md"),
    { "old.md": OLD, "a.md": AMENDS, "user.md": USER },
    { amended: ["a.md"], toReview },
  ],
  [
    "replaces one that was amended",
    by("supersedes", "/old.md"),
    { "old.md": OLD, "a.md": AMENDS, "user.md": USER },
    { retired: [ended("a.md"), superseded], toReview },
  ],
  [
    "is rejected",
    { before: by("supersedes", "/old.md").before, after: { ...OLD } },
    { "old.md": OLD, "user.md": USER },
    {},
  ],
  [
    "is a replacement taken back",
    revoked("supersedes", "/old.md"),
    { "old.md": OLD, "user.md": USER },
    // Reviewed as replaced, and seen as it was before that now.
    { restored: [{ path: "old.md", phase: "fixed" }], toReview },
  ],
  [
    "is a replacement of what a person cancelled, taken back",
    revoked("supersedes", "/old.md"),
    { "old.md": { ...OLD, ...off } },
    { cancelledAgain: ["old.md"] },
  ],
  [
    "is an amendment taken back",
    revoked("amends", "/old.md"),
    { "old.md": OLD, "user.md": USER },
    { noLongerAmended: ["old.md"], toReview },
  ],
];

test.each(CASES)("a document that %s", (_, { before, after }, docs, told) => {
  const files = (own: Frontmatter) =>
    Object.entries({ ...docs, "t.md": own }).map(([path, fm]) => ({
      path,
      text: serializeDocument(
        { title: path, ...fm, generated: stamp(2) },
        "\nThe text.\n",
      ),
    }));
  const was = withRecords(files(before));
  const text = files(after).find((f) => f.path === "t.md")?.text ?? "";
  const is = withFiles(was, [{ path: "t.md", text }]);
  const effects = effectsOf(was, is, "t.md");
  expect(effects).toEqual({ ...NONE, ...told });
  // As the phases of the bundle it leaves are.
  const lc = lifecycle(is);
  for (const r of effects.retired) {
    expect(phaseOf(lc, r.path)).toMatchObject({
      phase: "retired",
      reason: r.reason,
    });
  }
  // Nothing written, nothing done.
  expect(effectsOf(was, was, "t.md")).toEqual(NONE);
});
function withRecords(files: { path: string; text: string }[]) {
  return migrated(over({}).bundle, files);
}
