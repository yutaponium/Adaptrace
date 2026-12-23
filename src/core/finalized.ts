// The record that a document is fixed (ADR-134, ADR-135): who recorded it,
// when, and what it replaces from then on. lifecycle.ts reads it.
import {
  comments,
  type Frontmatter,
  parseDocument,
  safeEdit,
} from "./frontmatter";
import { dependencyTargets } from "./graph";
import { pathTo, resolvePath } from "./links";
import { timeOf } from "./stamps";

export const FINALIZED_KEY = "finalized";

export interface Finalized {
  by: string;
  at: string;
  // One path, or several as a list.
  supersedes?: string | string[];
  // Written by the migration to format 3, from what was there: who agreed,
  // and when, is not known.
  migrated?: true;
}

// The finalized of the document at `path`, recorded as its generated was.
// Null when that does not tell both by whom and when: neither is guessed. One
// that was rejected replaces nothing (ADR-136), so what it names is left out.
export function finalizedOf(
  fm: Frontmatter,
  path: string,
  { rejected, migrated }: { rejected: boolean; migrated: boolean },
): Finalized | null {
  const { generated } = fm;
  if (generated === null || typeof generated !== "object") return null;
  const { by, at } = generated as Record<string, unknown>;
  if (typeof by !== "string" || by.trim() === "") return null;
  if (typeof at !== "string" || Number.isNaN(timeOf(at))) return null;
  const named = rejected ? [] : (dependencyTargets(fm.supersedes) ?? []);
  const paths = [
    ...new Set(
      named.map((v) => {
        const resolved = resolvePath(v, path);
        return resolved === null ? v : pathTo(resolved);
      }),
    ),
  ];
  const [first] = paths;
  return {
    by,
    at,
    ...(first === undefined
      ? {}
      : { supersedes: paths.length === 1 ? first : paths }),
    ...(migrated ? { migrated: true as const } : {}),
  };
}

// The document with finalized set to `value`, above its generated; null when
// that cannot be written safely.
export function withFinalized(text: string, value: Finalized): string | null {
  // Without frontmatter there is no document to finalize.
  const parsed = parseDocument(text);
  if (!parsed.ok || parsed.frontmatter === null) return null;
  const out = safeEdit(text, { [FINALIZED_KEY]: value });
  // A comment on the one that was there would go with it.
  return out === null || comments(out) < comments(text) ? null : out;
}
