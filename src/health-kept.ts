// What a person decided to keep of health's suggestions (ADR-106): a list
// in the frontmatter of the document the suggestion is about, under
// health_kept. health shows a suggestion that matches a record as kept,
// with its reason, and a record that matches no suggestion any more. The
// records are written with health --keep and --unkeep, not by hand
// (ADR-078). The key is no part of the content hash: writing it moves
// modified only.
import type { Bundle } from "./bundle";
import { entryCheck } from "./conformance";
import {
  comments,
  editFrontmatter,
  type Frontmatter,
  parseDocument,
} from "./frontmatter";
import type { HealthCode, HealthFinding } from "./health";
import { findConcept } from "./impact";
import { type Failure, usageError, why } from "./refusal";
import { DATETIME, DEPENDENCY_KEYS } from "./schema";
import { recordStamp } from "./stamp";
import { type Stamp, withModified } from "./stamps";

export const KEPT_KEY = "health_kept";

// The suggestions a person can keep.
export const KEPT_CODES = [
  "deprecated-target",
  "redundant-dependency",
  "orphan",
] as const satisfies readonly HealthCode[];

type KeptCode = (typeof KEPT_CODES)[number];

export interface Kept {
  code: KeptCode;
  // The dependency key and its target as a bundle absolute path; none for
  // orphan.
  kind?: string;
  to?: string;
  reason: string;
  by: string;
  at: string;
}

const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

function isKept(entry: unknown): entry is Kept {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return false;
  }
  const e = entry as Record<string, unknown>;
  if (!KEPT_CODES.includes(e.code as KeptCode)) return false;
  if (!isText(e.reason) || !isText(e.by)) return false;
  if (typeof e.at !== "string" || !DATETIME.test(e.at)) return false;
  if (e.code === "orphan") return e.kind === undefined && e.to === undefined;
  return (
    typeof e.kind === "string" &&
    Object.hasOwn(DEPENDENCY_KEYS, e.kind) &&
    typeof e.to === "string" &&
    e.to.startsWith("/")
  );
}

// Whether `value` is a list of records in the shape health_kept takes.
export function isKeptList(value: unknown): value is Kept[] {
  return Array.isArray(value) && value.every(isKept);
}

// The records of a document; none when the key is missing or not in its
// shape (validate warns about that).
export function keptOf(fm: Frontmatter | null | undefined): Kept[] {
  const value = fm?.[KEPT_KEY];
  return isKeptList(value) ? value : [];
}

// What a record names: a suggestion's code and, for one about a
// dependency, its key and target.
export interface KeptTarget {
  code: KeptCode;
  kind?: string;
  to?: string;
}

const sameTarget = (a: KeptTarget, b: KeptTarget) =>
  a.code === b.code && a.kind === b.kind && a.to === b.to;

// What a finding names, as a record names it.
// A dependency listed twice is none: the repeated entry says nothing, and
// is removed. Its edge is the same as that of the longer-path suggestion,
// which a record would hide too.
export function targetOf(finding: HealthFinding): KeptTarget | null {
  if (!KEPT_CODES.includes(finding.code as KeptCode)) return null;
  if (isRepeated(finding)) return null;
  const code = finding.code as KeptCode;
  return finding.edge === undefined
    ? { code }
    : { code, kind: finding.edge.kind, to: `/${finding.edge.to}` };
}

export function isRepeated(finding: HealthFinding): boolean {
  return finding.code === "redundant-dependency" && finding.via?.length === 0;
}

export function keptMatches(kept: KeptTarget, finding: HealthFinding): boolean {
  const target = targetOf(finding);
  return target !== null && sameTarget(kept, target);
}

// How --keep and --unkeep name a record, and how health shows one to
// remove: <document>:<code>, with =<key>:<target> for a dependency.
export function keptSpec(file: string, kept: KeptTarget): string {
  const head = `${file}:${kept.code}`;
  return kept.kind === undefined ? head : `${head}=${kept.kind}:${kept.to}`;
}

export interface KeepRequest {
  doc: string;
  target: KeptTarget;
}

// Reads <document>:<code>[=<key>:<target>]. The target is a bundle path
// or a document's ID, resolved when the document is there.
export function parseKeepSpec(
  bundle: Bundle,
  spec: string,
): KeepRequest | { error: string; usage: true } {
  const shape = `give <document>:<code>, with =<key>:<target> for a dependency, such as tasks/a.md:redundant-dependency=depends_on:/decisions/b.md`;
  const eq = spec.indexOf("=");
  const head = eq === -1 ? spec : spec.slice(0, eq);
  const colon = head.lastIndexOf(":");
  if (colon <= 0) return usageError(`'${spec}' names no suggestion: ${shape}`);
  const doc = head.slice(0, colon).trim();
  const code = head.slice(colon + 1).trim();
  if (!KEPT_CODES.includes(code as KeptCode)) {
    return usageError(
      `'${code}' is no suggestion to keep: give one of ${KEPT_CODES.join(", ")}`,
    );
  }
  if (code === "orphan") {
    return eq === -1
      ? { doc, target: { code } }
      : usageError(
          `'${spec}': orphan names no dependency: give <document>:orphan`,
        );
  }
  const tail = eq === -1 ? "" : spec.slice(eq + 1);
  const at = tail.indexOf(":");
  if (at <= 0 || tail.slice(at + 1).trim() === "") {
    return usageError(`'${spec}': ${code} needs the dependency: ${shape}`);
  }
  const kind = tail.slice(0, at).trim();
  if (!Object.hasOwn(DEPENDENCY_KEYS, kind)) {
    return usageError(`'${kind}' is not a dependency key`);
  }
  const raw = tail.slice(at + 1).trim();
  const found = findConcept(bundle, raw);
  const to = `/${(found ?? raw).replace(/^\/+/, "")}`;
  return { doc, target: { code: code as KeptCode, kind, to } };
}

export interface KeptChange {
  path: string;
  before: string;
  text: string;
  record: "modified";
  // The record added, or the one removed.
  kept: Kept;
  action: "keep" | "unkeep";
}

// Adds a record of keeping a suggestion health makes now, or removes one
// (`reason` null). Refuses a suggestion health does not make, one kept
// already, and a record not there.
export function planKept(
  bundle: Bundle,
  findings: readonly HealthFinding[],
  read: (path: string) => string,
  stamp: Stamp,
  options: { spec: string; reason: string | null; given: boolean },
): KeptChange | Failure {
  const request = parseKeepSpec(bundle, options.spec);
  if ("error" in request) return request;
  const path = findConcept(bundle, request.doc);
  if (path === null) {
    return usageError(`'${request.doc}' is not a document in ${bundle.root}`);
  }
  const { target } = request;
  const named = keptSpec(path, target);
  // The entry check (ADR-082), as for any write.
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
  const before = read(path);
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      ...why("fix-by-hand", "unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  const fm = parsed.frontmatter;
  if (fm[KEPT_KEY] !== undefined && !isKeptList(fm[KEPT_KEY])) {
    return {
      ...why("fix-by-hand", "invalid-health-kept", path, null),
      error: `${path}: '${KEPT_KEY}' is not in its shape; fix it by hand first (validate tells what is wrong)`,
    };
  }
  const list = keptOf(fm);
  const index = list.findIndex((k) => sameTarget(k, target));
  const keep = options.reason !== null;
  if (keep && index !== -1) {
    return {
      ...why("nothing-to-do", "already-kept", path, null),
      error: `${named} is kept already`,
    };
  }
  const about = (f: HealthFinding) =>
    f.file === path &&
    f.code === target.code &&
    f.edge?.kind === target.kind &&
    `/${f.edge?.to}` === target.to;
  if (
    keep &&
    !findings.some((f) => f.file === path && keptMatches(target, f))
  ) {
    if (findings.some((f) => about(f) && isRepeated(f))) {
      return {
        ...why("fix-command", "repeated-dependency", path, null),
        error: `${named}: a dependency listed more than once is not kept; remove the repeated entry`,
      };
    }
    return {
      ...why("fix-command", "no-such-suggestion", path, null),
      error: `health makes no suggestion ${named} now; nothing to keep`,
    };
  }
  if (!keep && index === -1) {
    return {
      ...why("nothing-to-do", "no-such-kept", path, null),
      error: `${path} has no record ${named} to remove`,
    };
  }
  const timed = recordStamp(path, fm, stamp, options.given);
  if ("error" in timed) return timed;
  const kept: Kept = keep
    ? {
        ...target,
        reason: options.reason ?? "",
        by: timed.by,
        at: timed.at,
      }
    : (list[index] as Kept);
  const next = keep ? [...list, kept] : list.filter((_, i) => i !== index);
  const edited = editFrontmatter(
    before,
    next.length === 0 ? {} : { [KEPT_KEY]: next },
    next.length === 0 ? [KEPT_KEY] : [],
    undefined,
    "modified" in fm ? "modified" : "generated",
  );
  const text = withModified(edited, timed);
  // What was asked, read back: a comment kept, the list as given.
  const back = parseDocument(text);
  if (
    comments(text) < comments(before) ||
    !back.ok ||
    back.frontmatter === null ||
    JSON.stringify(keptOf(back.frontmatter)) !== JSON.stringify(next)
  ) {
    return {
      ...why("fix-by-hand", "unsafe-edit", path, null),
      error: `${path}: '${KEPT_KEY}' cannot be changed safely; edit it by hand`,
    };
  }
  return {
    path,
    before,
    text,
    record: "modified",
    kept,
    action: keep ? "keep" : "unkeep",
  };
}
