// What the model says of each document of a state, compared with what the
// functions of src/ say (ADR-140).
import {
  destinationOf,
  type Lifecycle,
  phaseOf,
} from "../../src/core/lifecycle";
import { reviewStateOf } from "../../src/core/look";
import { fileOf, idOf } from "./bundle";
import * as M from "./lifecycle";

const STATUS = {
  revoked: "revoked",
  superseded: "superseded",
  cancelled: "cancelled",
  "cancelled-draft": "cancelled draft",
  ended: "ended",
} as const;

// What the model says of each document, and what src/ says.
function model(s: M.State, d: M.Doc) {
  const cls = M.classOf(d);
  return {
    status: M.statusOf(s, d),
    class: cls === "living" ? "living" : "record",
    version: cls === "version",
    leads: Object.keys(s.docs).map((t) => M.follow(s, t, d.id)),
    review: M.stale(s, d).sort(),
    unknown: M.unknown(s, d).sort(),
  };
}
function actual(lc: Lifecycle, s: M.State, d: M.Doc) {
  const path = fileOf(d.id);
  const p = phaseOf(lc, path);
  if (!p.ok) return p;
  const targets = (state: string) =>
    reviewStateOf(lc, path)
      .filter((t) => t.state === state)
      .map((t) => idOf(t.target))
      .sort();
  return {
    status: p.reason === undefined ? p.phase : STATUS[p.reason],
    class: p.class,
    version: p.version,
    leads: Object.keys(s.docs).map((t) =>
      idOf(destinationOf(lc, fileOf(t), path)),
    ),
    review: targets("changed"),
    unknown: targets("unknown"),
  };
}
// The first document they differ on, or null.
export function differs(lc: Lifecycle, s: M.State) {
  for (const d of Object.values(s.docs)) {
    const [want, got] = [model(s, d), actual(lc, s, d)];
    if (!Bun.deepEquals(want, got)) return { id: d.id, want, got };
  }
  return null;
}
