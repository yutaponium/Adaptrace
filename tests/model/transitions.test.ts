import { expect, test } from "bun:test";
import * as M from "./lifecycle";
import { COMMANDS, type Command, TRANSITIONS } from "./transitions";

type Step = (s: M.State) => M.Result;
const add =
  (id: string, kind: M.Kind, extra: Partial<M.Doc> = {}): Step =>
  (s) =>
    M.create(s, { ...M.blank(id, kind, s.clock), ...extra });
const set =
  (id: string, to: "deprecated" | "draft" | null): Step =>
  (s) =>
    M.setStatus(s, id, to);
const fin =
  (id: string): Step =>
  (s) =>
    M.finalize(s, id, "accepted");
const snap =
  (id: string): Step =>
  (s) =>
    M.snapshot(s, id, false);
const revoke =
  (id: string): Step =>
  (s) =>
    M.revoke(s, id);

// A bundle with the document "t" in each status, and "o" to link it to.
const base = [add("o", "work"), add("i", "item")];
const record = [
  ...base,
  add("a", "decision"),
  fin("a"),
  add("t", "decision", { deps: ["o"], amends: "a" }),
];
const replacing = [
  ...base,
  add("t", "decision", { deps: ["o"] }),
  fin("t"),
  add("n", "decision", { supersedes: ["t"] }),
  fin("n"),
];
const version = [...base, snap("t")];
const MAKE: Record<M.Class, Partial<Record<M.Status, Step[]>>> = {
  living: {
    draft: [...base, add("t", "work", { deps: ["o"], statusDraft: true })],
    updating: [...base, add("t", "work", { deps: ["o"] })],
    cancelled: [
      ...base,
      add("t", "work", { deps: ["o"] }),
      set("t", "deprecated"),
    ],
  },
  record: {
    draft: record,
    "cancelled draft": [...record, set("t", "deprecated")],
    fixed: [...record, fin("t")],
    cancelled: [...record, fin("t"), set("t", "deprecated")],
    superseded: replacing,
    ended: [
      ...record,
      fin("t"),
      add("n", "decision", { supersedes: ["a"] }),
      fin("n"),
    ],
    revoked: [...record, fin("t"), revoke("t")],
  },
  version: {
    draft: version,
    "cancelled draft": [...version, set("t", "deprecated")],
    fixed: [...version, fin("t")],
    cancelled: [...version, fin("t"), set("t", "deprecated")],
    superseded: [...version, fin("t"), snap("n"), fin("n")],
    revoked: [...version, fin("t"), revoke("t")],
  },
};
const RUN: Record<Command, Step> = {
  review: (s) => M.review(s, "t", false),
  "review --meaning-changed": (s) => M.review(s, "t", true),
  "link --add": (s) => M.link(s, "t", "i"),
  "link --remove": (s) => M.link(s, "t", "o", true),
  "set status=deprecated": set("t", "deprecated"),
  "set status=draft": set("t", "draft"),
  "set --unset status": set("t", null),
  // Only a version is made again: another document of that name is in the way.
  snapshot: snap("t"),
  finalize: fin("t"),
  revoke: revoke("t"),
};

// The graphs people read say the same as the table.
test("the graphs of the specification show every change of status", async () => {
  const spec = await Bun.file("docs/spec/lifecycle.md").text();
  const graphs = spec.split("```mermaid").slice(1);
  const drawn = graphs.map((g) =>
    (g.split("```")[0] as string)
      .split("\n")
      .map((l) => /^ +(\w+) --> (\w+): (\w.*)$/.exec(l))
      .filter((m) => m !== null)
      .map((m) => `${m[1]} ${m[3]} ${m[2]}`.replaceAll("_", " "))
      .sort(),
  );
  const changes = (...classes: M.Class[]) =>
    [
      ...new Set(
        classes.flatMap((cls) =>
          Object.entries(TRANSITIONS[cls]).flatMap(([from, row]) =>
            Object.entries(row)
              .filter(([, to]) => to !== from)
              .map(([command, to]) => `${from} ${command} ${to}`),
          ),
        ),
      ),
    ].sort();
  expect(drawn).toEqual([changes("living"), changes("record", "version")]);
});

for (const cls of ["living", "record", "version"] as const) {
  test(`every status of a ${cls} document is tried`, () => {
    expect(Object.keys(MAKE[cls])).toEqual(Object.keys(TRANSITIONS[cls]));
  });
  for (const [status, steps] of Object.entries(MAKE[cls]))
    for (const command of COMMANDS)
      test(`${cls}, ${status}: ${command}`, () => {
        let s: M.State = { docs: {}, clock: 1 };
        for (const step of steps) {
          const r = step(s);
          expect(r).toMatchObject({ ok: true });
          s = M.apply(s, r);
        }
        const now = (s: M.State) => M.statusOf(s, s.docs.t as M.Doc);
        expect<string>(now(s)).toBe(status);
        const r = RUN[command](s);
        const next = TRANSITIONS[cls][status as M.Status]?.[command];
        expect(r.ok ? now(M.apply(s, r)) : "refused").toBe(next ?? "refused");
      });
}
