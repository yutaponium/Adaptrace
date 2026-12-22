// Which way of storing the state of a change request can answer what the
// commands ask (ADR-136)? Every history up to a length is tried. When two
// histories store the same values but have different true answers, no code can
// answer from them.
//   bun tests/model/states.ts <longest history>
const EVENTS = ["approve", "reject", "defer", "start", "finish"] as const;
type Event = (typeof EVENTS)[number];
type Values = Partial<Record<Event, string>>;
const DECISION: Values = {
  approve: "approved",
  reject: "rejected",
  defer: "deferred",
};
const WORK: Values = { start: "in_progress", finish: "implemented" };

const last = (history: Event[], values: Values) =>
  history.map((e) => values[e]).findLast((v) => v !== undefined) ?? null;
const state = (history: Event[]) =>
  last(history, { ...DECISION, ...WORK }) ?? "proposed";

export const STORES: Record<string, (history: Event[]) => unknown> = {
  state,
  "state and decisions": (h) => [state(h), h.filter((e) => DECISION[e])],
  "decision_state and work_state": (h) => [
    last(h, DECISION) ?? "proposed",
    last(h, WORK),
  ],
};
export const ASKS: Record<string, (history: Event[]) => boolean> = {
  approved: (h) => last(h, DECISION) === "approved",
  decided: (h) => ![null, "deferred"].includes(last(h, DECISION)),
  finished: (h) => last(h, WORK) === "implemented",
  "under way": (h) => last(h, WORK) === "in_progress",
};

export function histories(longest: number): Event[][] {
  const all: Event[][] = [[]];
  for (const h of all)
    if (h.length < longest) for (const e of EVENTS) all.push([...h, e]);
  return all;
}

// Two histories `store` cannot tell apart though `ask` differs, or null.
export function confused(
  store: (history: Event[]) => unknown,
  ask: (history: Event[]) => boolean,
  all: Event[][],
): [Event[], Event[]] | null {
  const seen = new Map<string, [boolean, Event[]]>();
  for (const h of all) {
    const key = JSON.stringify(store(h));
    const before = seen.get(key);
    if (!before) seen.set(key, [ask(h), h]);
    else if (before[0] !== ask(h)) return [before[1], h];
  }
  return null;
}

if (import.meta.main) {
  const all = histories(Number(process.argv[2] ?? 7));
  console.log(`${all.length} histories`);
  for (const [name, store] of Object.entries(STORES))
    for (const [question, ask] of Object.entries(ASKS)) {
      const pair = confused(store, ask, all);
      const says = pair
        ? `cannot tell: [${pair[0].join(" ")}] / [${pair[1].join(" ")}]`
        : "ok";
      console.log(`  ${name.padEnd(30)} ${question.padEnd(10)} ${says}`);
    }
}
