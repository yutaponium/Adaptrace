// Switches off each rule of the model in turn, and tells whether the walks
// notice: a check that notices nothing proves nothing (ADR-140).
//   bun tests/model/mutants.ts <part> <parts>
import { off } from "./lifecycle";
import { run, walk } from "./walk";

// Noticed within some hundreds of walks.
export const FREQUENT = [
  "standing",
  "own-amendment",
  "amend-look",
  "by-difference",
  "fixed-content",
  "unfinished",
  "forced",
  "approved",
  "settle-first",
  "follow",
  "status-copy",
  "cycle",
  "class",
  "ends-with",
  "ends-itself",
  "reviewed-first",
  "no-version",
  "no-record",
  "each-replaced",
  "keep-cancelled",
  "old-refused",
  "old-untold",
];
// Noticed by few walks in thousands: lifecycle.test.ts tests each directly.
export const RARE = [
  "decision-only",
  "member-approved",
  "draft-item",
  "member-draft",
  "amended-since",
  "member-of-version",
];

// The violation the first of `walks` walks finds without `rule`, or null.
export function noticed(rule: string, walks: number): string | null {
  off.add(rule);
  try {
    for (let n = 1; n <= walks; n++) {
      const log = walk(n, 30);
      if (log) return log.at(-1) ?? null;
    }
    return null;
  } finally {
    off.delete(rule);
  }
}

if (import.meta.main) {
  const part = Number(process.argv[2] ?? 0);
  const parts = Number(process.argv[3] ?? 1);
  for (const [i, rule] of [...FREQUENT, ...RARE].entries()) {
    if (i % parts !== part) continue;
    off.add(rule);
    const found = [...run(6000, 30)].sort((a, b) => b[1].n - a[1].n);
    off.delete(rule);
    const walks = found.reduce((sum, [, f]) => sum + f.n, 0);
    console.log(
      `${rule.padEnd(18)} ${found[0] ? `${found[0][0]} (${walks} walks)` : "NOT NOTICED"}`,
    );
  }
}
