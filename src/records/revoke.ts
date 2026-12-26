// revoke (ADR-138): takes the finalize of a document back. That it did, who
// did it and why is written in that document, and nothing of its finalized is
// lost; what it replaced and amended is as it was before with this one write.
// The copies in the old documents follow, and decide nothing (ADR-134).
import { entryCheck, recordsCheck } from "../checks/conformance";
import { cancelCommand, word } from "../checks/next-command";
import { type Failure, usageError, why } from "../checks/refusal";
import { type Bundle, withFiles } from "../core/bundle";
import { FINALIZED_KEY, type Finalized, withRevoked } from "../core/finalized";
import { parseDocument } from "../core/frontmatter";
import { dependencyTargets } from "../core/graph";
import {
  amendedBy,
  documentAt,
  isAlsoCancelled,
  type Lifecycle,
  lifecycle,
  phaseOf,
  targetsOf,
} from "../core/lifecycle";
import { type Competing, competingOf } from "../core/look";
import { DEPENDENCY_KEYS } from "../core/schema";
import { type Stamp, withModified } from "../core/stamps";
import { type Effects, effectsOf } from "./effects";
import { copied, copiesIn, permitted, type Written } from "./permit";
import { unsafeResult } from "./set";
import { recordStamp } from "./stamp";

export interface RevokeOptions {
  reason: string;
  // Whether the time of the record was given.
  given: boolean;
}

export interface RevokeChange extends Written {
  revoked: NonNullable<Finalized["revoked"]>;
  // The old documents, each with its copies put right.
  copies: Written[];
  effects: Effects;
  // The documents in use that name it as a dependency.
  named: string[];
  confirm: string[];
  // The others that replaced or amended the old documents: they decide too
  // whether each is in effect again.
  others: string[];
}

export function planRevoke(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: RevokeOptions,
): RevokeChange | Failure {
  const reason = options.reason.trim();
  if (reason === "") return usageError("--reason must not be empty");
  if (/[\r\n]/.test(reason)) return usageError("--reason must be one line");
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
  // A change without a record is no reason to refuse: what is broken can be
  // revoked as well, and validate goes on telling of the change.
  const allowed = permitted(bundle, path, "revoke", undefined);
  if ("error" in allowed) return allowed;
  const before = read(path);
  const start = copied(bundle, path, before);
  if (typeof start !== "string") return start;
  const parsed = parseDocument(start);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      ...why("unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  const fm = parsed.frontmatter;
  const timed = recordStamp(path, fm, stamp, options.given);
  if ("error" in timed) return timed;
  const revoked = { by: timed.by, at: timed.at, reason };
  const settled = withRevoked(start, revoked);
  const text = settled === null ? null : withModified(settled, timed);
  const finalized = fm[FINALIZED_KEY] as Finalized;
  const unsafe =
    text === null
      ? "finalized cannot be written safely"
      : unsafeResult(
          before,
          text,
          { [FINALIZED_KEY]: { ...finalized, revoked } },
          [],
          false,
        );
  if (text === null || unsafe !== null) {
    return {
      ...why("unsafe-edit", path, null),
      // Not written by hand: revoke is what checks it.
      error: `${path}: ${(unsafe ?? "").replace("; edit it by hand", "")}; move a comment to a line of its own, or write the keys plainly, then run revoke again`,
    };
  }
  const main = { path, before, text };
  const after = withFiles(bundle, [main]);
  const [was, is] = [lifecycle(bundle), lifecycle(after)];
  const old = [finalized.supersedes, finalized.amends]
    .flatMap((v) => dependencyTargets(v) ?? [])
    .flatMap((v) => documentAt(bundle, v, path) ?? []);
  const effects = effectsOf(bundle, after, path);
  const all = copiesIn(
    is,
    [...new Set(old)].sort(),
    read,
    "What this document did to it is taken back all the same",
  );
  // Nothing is written where the records are broken (ADR-082), which is no
  // reason to keep in effect what was finalized by mistake.
  const broken = all.copies.flatMap(({ path: at }) => {
    const failed = recordsCheck(bundle, [at]);
    return failed === null ? [] : [{ path: at, message: failed.error }];
  });
  const copies = all.copies.filter(
    (c) => !broken.some((r) => r.path === c.path),
  );
  const confirm = [
    ...all.confirm,
    ...broken.map(
      (r) =>
        `The copies in ${r.path} are left as they are, which decides nothing: ${r.message}`,
    ),
  ];
  return {
    ...main,
    revoked,
    copies,
    effects,
    named: namedBy(after, is, path),
    others: [
      ...new Set(
        old.flatMap((o) => [
          ...(was.replacers.get(o) ?? []),
          ...amendedBy(was, o),
        ]),
      ),
    ].filter((p) => p !== path),
    confirm: [
      ...bothActs(was, is, path),
      ...competeAgain(was, is).map(
        (c) =>
          `${c.of} ${
            c.kind === "replaces-revoked"
              ? `was revoked, and is replaced by ${c.candidates.join(" and ")} all the same once this is revoked: validate fails until that is settled. See what to run`
              : `is replaced by ${c.candidates.join(" and ")}, which compete again once this is revoked: validate fails until one of them is chosen. Compare them`
          } after this with adaptrace show ${word(c.of)} --bundle ${word(bundle.root)}`,
      ),
      ...effects.restored.map(
        (r) =>
          `${r.path} is in effect again. Whether a person had cancelled it as well cannot always be told: if it is not to be in effect, cancel it after this with ${cancelCommand(bundle.root, r.path)}`,
      ),
      ...confirm,
    ],
  };
}

// The competitions that what is revoked had settled, or kept a candidate out
// of.
export function competeAgain(was: Lifecycle, is: Lifecycle): Competing[] {
  return competingOf(is).filter(
    (c) =>
      !competingOf(was).some(
        (w) =>
          w.of === c.of && c.candidates.every((p) => w.candidates.includes(p)),
      ),
  );
}

// What `path` replaced and a person cancelled too, where that can be told:
// both hold, and neither is taken for the right one (ADR-143).
function bothActs(was: Lifecycle, is: Lifecycle, path: string): string[] {
  return [...was.replacers.keys()]
    .filter((old) => was.replacers.get(old)?.includes(path))
    .filter((old) => isAlsoCancelled(was, old))
    .sort()
    .map((old) => {
      const others = is.replacers.get(old) ?? [];
      return `${old} was cancelled by a person, and replaced by ${path} too: ${
        others.length === 0
          ? "it stays cancelled"
          : `it is still replaced by ${others.join(", ")}`
      }`;
    });
}

function namedBy(bundle: Bundle, lc: Lifecycle, path: string): string[] {
  return [...bundle.concepts.values()]
    .filter((c) => {
      const is = phaseOf(lc, c.path);
      return (
        c.path !== path &&
        !(is.ok && is.phase === "retired") &&
        Object.keys(DEPENDENCY_KEYS).some((key) =>
          targetsOf(bundle, c, key).includes(path),
        )
      );
    })
    .map((c) => c.path)
    .sort();
}
