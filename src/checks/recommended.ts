// The recommended keys a document lacks (ADR-049, ADR-057, ADR-058): a
// check, apart from propose, so that the checks of the bundle read it
// without what proposes documents (ADR-132).
import { isSourceList } from "../core/resource";
import { DATED_KEYS, RECOMMENDED_KEYS } from "../core/schema";
import { canonical } from "../core/spelling";
import type { Issue } from "./validate";

// The keys that name what a document comes from or rests on. Written as
// null, they record that it has none (ADR-058).
const BASIS_KEYS: readonly string[] = ["derived_from", "depends_on"];

function isBasisKey(key: string): boolean {
  return BASIS_KEYS.includes(key);
}

// Keys whose value is null in data that cannot leave a value out (JSON from
// MCP, or --set): there, a null is always written on purpose.
function nullKeys(frontmatter: Record<string, unknown>): Set<string> {
  return new Set(
    Object.keys(frontmatter).filter((k) => frontmatter[k] === null),
  );
}

// An empty string or list is not a value: "owner: ''" records no owner, and
// neither does a list of only empty items ("owner: ['']").
function present(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.some(present);
  return true;
}

// sources names a basis only as a list of mappings, the shape validate
// accepts (invalid-sources otherwise), with an entry that has a non-empty
// resource or title. "sources: {}", "sources: ['RFP']", a list mixing
// both, or "sources: false" names nothing (ADR-058).
function namesSource(value: unknown): boolean {
  const text = (v: unknown) => typeof v === "string" && v.trim() !== "";
  return (
    isSourceList(value) &&
    value.some(
      (e) =>
        typeof e === "object" &&
        e !== null &&
        !Array.isArray(e) &&
        (text((e as Record<string, unknown>).resource) ||
          text((e as Record<string, unknown>).title)),
    )
  );
}

// The recommended keys of its type that a new document lacks (ADR-049).
// Not part of the default validate: only new documents are checked, so
// that a record is complete when it is made, without warnings on existing
// bundles. validate --strict checks existing ones with isNew false
// (ADR-057).
//
// A key written as null ("owner: null") says that the document has no
// value for it, and counts (ADR-058, ADR-063). A key with no value
// ("owner:") also reads as null, but may be left out by mistake, so it does
// not count: the caller passes the keys written as null. sources is the
// exception: no basis is said with derived_from: null.
export function missingRecommended(
  path: string,
  frontmatter: Record<string, unknown>,
  isNew = true,
  explicitNulls: ReadonlySet<string> = nullKeys(frontmatter),
): Issue[] {
  const written = frontmatter.type;
  if (typeof written !== "string") return [];
  // "task" or "change-request" still gets the keys of its type; validate
  // reports the spelling.
  const type = Object.keys(RECOMMENDED_KEYS).find(
    (t) => canonical(t) === canonical(written),
  );
  // Any other type gets the dates only (ADR-063); one written as no type
  // ("" or spaces) gets nothing, as validate reports it.
  if (type === undefined && written.trim() === "") return [];
  const name = type ?? written.trim();
  const issues: Issue[] = [];
  for (const keys of type === undefined
    ? DATED_KEYS
    : (RECOMMENDED_KEYS[type] ?? [])) {
    if (
      keys.some(
        (k) =>
          (k === "sources"
            ? namesSource(frontmatter[k])
            : present(frontmatter[k])) ||
          (k !== "sources" && frontmatter[k] === null && explicitNulls.has(k)),
      )
    ) {
      continue;
    }
    const names = keys.map((k) => `'${k}'`).join(" or ");
    // Only the basis is hinted at: for other keys, the value is to be
    // asked for, and null written only when the user confirms there is none.
    const basis = keys.find(isBasisKey);
    const none = basis === undefined ? "" : `; '${basis}: null' if it has none`;
    issues.push({
      severity: "warning",
      code: "missing-recommended",
      file: path,
      message: `no ${names}: recommended for ${isNew ? "a new" : "a"} ${name}${none}`,
    });
  }
  return issues;
}
