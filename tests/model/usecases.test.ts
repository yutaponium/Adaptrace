import { expect, test } from "bun:test";
import * as M from "./lifecycle";
import { type Command, TRANSITIONS } from "./transitions";
import { CASES } from "./usecases";

const used = new Set<string>();
for (const [name, { steps, end }] of Object.entries(CASES))
  test(name, () => {
    let s: M.State = { docs: {}, clock: 1 };
    for (const [command, id, run] of steps) {
      const d = s.docs[id];
      if (d) used.add([M.classOf(d), M.statusOf(s, d), command].join(", "));
      const r = run(s);
      expect([command, id, r.ok ? "" : r.why]).toEqual([command, id, ""]);
      s = M.apply(s, r);
    }
    const now = Object.keys(end).map((id) => [
      id,
      M.statusOf(s, s.docs[id] as M.Doc),
    ]);
    expect(Object.fromEntries(now)).toEqual(end);
    for (const d of Object.values(s.docs))
      if (M.phase(s, d) === "updating") expect(M.stale(s, d)).toEqual([]);
  });

test("every change of status serves a use case", () => {
  const unused = Object.entries(TRANSITIONS).flatMap(([cls, rows]) =>
    Object.entries(rows).flatMap(([status, row]) =>
      Object.entries(row as Partial<Record<Command, M.Status>>)
        .filter(([, next]) => next !== status)
        .map(([command]) => [cls, status, command].join(", "))
        .filter((k) => !used.has(k)),
    ),
  );
  expect(unused).toEqual([]);
});
