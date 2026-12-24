// A document d/t.md in every state there is (ADR-134), for the tests that ask
// about each: what judge() says, and what the commands do.
import type { Frontmatter } from "../src/core/frontmatter";

export type Docs = Record<string, Frontmatter>;
export const stamp = (day: number) => ({
  by: "human:sato",
  at: `2026-01-${String(day).padStart(2, "0")}T10:00:00+09:00`,
});
export const DAY = 10;
export const fin = (more: Frontmatter = {}) => ({
  finalized: { ...stamp(DAY), ...more },
});
export const off = { status: "deprecated" };
export const item: Frontmatter = { type: "Requirement" };
export const record: Frontmatter = { type: "Decision" };
export const version: Frontmatter = { type: "Requirement", snapshot: {} };
export const request: Frontmatter = { type: "Change Request" };

// A document t.md in every state there is, among others it may name.
export const OTHERS: Docs = {
  "d/item.md": item,
  "d/decision.md": { ...record, ...fin(), created: stamp(1) },
  "d/version.md": { ...version, ...fin() },
};
export const amends = { amends: "/d/decision.md" };
export const STATES = {
  draft: { "d/t.md": { ...item, status: "draft" } },
  updating: { "d/t.md": item },
  cancelled: { "d/t.md": { ...item, ...off } },
  "record draft": { "d/t.md": record },
  fixed: { "d/t.md": { ...record, ...fin() } },
  "record cancelled draft": { "d/t.md": { ...record, ...off } },
  "record cancelled": { "d/t.md": { ...record, ...fin(), ...off } },
  superseded: {
    "d/t.md": { ...record, ...fin() },
    "n.md": { ...record, ...fin({ supersedes: "/d/t.md" }) },
  },
  ended: {
    "d/t.md": { ...record, ...amends, ...fin(amends) },
    "d/decision.md": { ...record, ...fin(), ...off },
  },
  revoked: {
    "d/t.md": { ...record, ...fin({ revoked: { ...stamp(11), reason: "x" } }) },
  },
  "version draft": { "d/t.md": version },
  "version fixed": { "d/t.md": { ...version, ...fin() } },
  "version cancelled": { "d/t.md": { ...version, ...fin(), ...off } },
} satisfies Record<string, Docs>;
export type State = keyof typeof STATES;
