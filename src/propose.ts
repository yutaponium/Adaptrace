import { posix } from "node:path";
import { type Bundle, SKIPPED_DIRS, withFiles } from "./bundle";
import { unifiedDiff } from "./diff";
import { parseDocument, serializeDocument } from "./frontmatter";
import {
  fileSha256,
  isSourceList,
  localResources,
  recordResources,
} from "./resource";
import {
  DATED_KEYS,
  isNullText,
  RECOMMENDED_KEYS,
  RESERVED_FILENAMES,
  writtenNullKeys,
} from "./schema";

export { isNullText, writtenNullKeys };

import { entryCheck, recordsCheck } from "./conformance";
import { contentShapeProblem } from "./hash";
import { withRecord } from "./record-kind";
import { type Failure, usageError, why } from "./refusal";
import { canonical } from "./spelling";
import { newStamps, STAMP_KEYS } from "./stamps";
import { type Issue, validate } from "./validate";

export interface Proposal {
  path: string;
  written: boolean;
  content: string;
  diff: string;
  // Issues on this document after the change.
  issues: Issue[];
  // Issues anywhere in the bundle that the change would add or remove.
  newIssues: Issue[];
  resolvedIssues: Issue[];
}

export interface ProposalSet {
  // Each with the new issues on its own file.
  proposals: Proposal[];
  // Across all the files together, so dependencies between new documents
  // resolve, and issues on other documents show up.
  newIssues: Issue[];
  resolvedIssues: Issue[];
}

const key = (i: Issue) => `${i.severity}|${i.code}|${i.file}|${i.message}`;

// What validate would report if the files had the given text, compared with
// now, as one change. `now` is validate(bundle), when the caller makes
// several proposals on one bundle.
export function proposeFiles(
  bundle: Bundle,
  files: { path: string; before: string; text: string }[],
  now: Issue[] = validate(bundle),
): ProposalSet {
  const after = validate(withFiles(bundle, files));
  const nowKeys = new Set(now.map(key));
  const afterKeys = new Set(after.map(key));
  const newIssues = after.filter((i) => !nowKeys.has(key(i)));
  const resolvedIssues = now.filter((i) => !afterKeys.has(key(i)));
  return {
    proposals: files.map((f) => ({
      path: f.path,
      written: false,
      content: f.text,
      diff: unifiedDiff(f.before, f.text, f.path),
      issues: after.filter((i) => i.file === f.path),
      newIssues: newIssues.filter((i) => i.file === f.path),
      resolvedIssues: resolvedIssues.filter((i) => i.file === f.path),
    })),
    newIssues,
    resolvedIssues,
  };
}

// One file. Its newIssues and resolvedIssues cover the whole bundle, so a
// change that closes a cycle or breaks another document's dependency shows
// up even when the issue is reported on another file.
export function proposal(
  bundle: Bundle,
  path: string,
  before: string,
  text: string,
  now?: Issue[],
): Proposal {
  const set = proposeFiles(bundle, [{ path, before, text }], now);
  const [p] = set.proposals;
  if (p === undefined) throw new Error("unreachable");
  return {
    ...p,
    newIssues: set.newIssues,
    resolvedIssues: set.resolvedIssues,
  };
}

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

// A bundle path for a new or existing concept, or an error message. Taken
// literally: unlike a link, "#", "?" and "%" are not special here.
export function conceptPath(path: string): string | Failure {
  // Bundle paths use "/". A backslash, a drive letter or a ":" (an NTFS
  // stream) would pass the checks below and mean another place on Windows.
  if (path.includes("\\") || path.includes(":")) {
    return usageError(`'${path}' must be a bundle path with '/'`);
  }
  if (path.endsWith("/")) {
    return usageError(`'${path}' is a directory, not a document`);
  }
  const normalized = posix.normalize(path.replace(/^\/+/, ""));
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../")
  ) {
    return usageError(`'${path}' is outside the bundle`);
  }
  const file = normalized.endsWith(".md") ? normalized : `${normalized}.md`;
  // loadBundle does not read these, so a document there would not be seen.
  const skipped = file.split("/").find((part) => SKIPPED_DIRS.has(part));
  if (skipped !== undefined) {
    return usageError(`'${file}' is under ${skipped}/, which is not read`);
  }
  if (
    (RESERVED_FILENAMES as readonly string[]).includes(posix.basename(file))
  ) {
    return usageError(`'${file}' is a reserved OKF file, not a concept`);
  }
  return file;
}

function withoutKeys(
  record: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([k]) => !keys.includes(k)),
  );
}

export interface NewDocumentInput {
  path: string;
  type: string;
  title: string;
  frontmatter?: Record<string, unknown>;
  body?: string;
  // by and at of created, modified and generated.
  by: string;
  at: string;
  // created in place of by and at, when the document was made before its
  // content was last changed (new --created-at, --created-by: ADR-110).
  created?: { by: string; at: string };
  // A preview that writes nothing (new without --write): the bundle's
  // adaptrace.yml is checked only when writing, as extract does.
  preview?: boolean;
  // The SHA-256 of the files named in resource and sources, recorded as
  // they are now (new --files: ADR-122), as review --files records them.
  files?: boolean;
}

export interface NewDocument {
  proposal: Proposal;
  frontmatter: Record<string, unknown>;
  missingRecommended: Issue[];
}

// A new concept document, for propose_document (MCP) and new (CLI): its
// text, the issues validate would report with it, and the recommended keys
// of its type that it lacks. Nothing is written.
export function newDocument(
  bundle: Bundle,
  input: NewDocumentInput,
  now?: Issue[],
): NewDocument | (Failure & { exists?: boolean }) {
  const file = conceptPath(input.path);
  if (typeof file !== "string") return file;
  const type = input.type.trim();
  const title = input.title.trim();
  if (type === "") return usageError("type must not be empty");
  if (title === "") return usageError("title must not be empty");
  if (bundle.files.has(file)) {
    return { ...usageError(`'${file}' already exists`), exists: true };
  }
  const stamps = {
    ...newStamps({ by: input.by, at: input.at }),
    ...(input.created === undefined ? {} : { created: { ...input.created } }),
  };
  const given = {
    // type and title are required and come first; frontmatter cannot
    // override them, nor the dates, and generated replaces any legacy
    // timestamp. A new document is created, modified and generated at
    // once (ADR-063).
    type,
    title,
    ...withoutKeys(input.frontmatter ?? {}, [
      "type",
      "title",
      ...STAMP_KEYS,
      "timestamp",
    ]),
    ...stamps,
  };
  let frontmatter: Record<string, unknown> = given;
  if (input.files) {
    const concept = {
      path: file,
      id: file.replace(/\.md$/, ""),
      frontmatter: given,
      frontmatterLines: [],
      body: "",
      links: [],
    };
    const named = localResources(bundle, concept);
    if (named.length === 0) {
      return {
        ...why("no-local-file", file, null),
        error: `${file} names no local file in resource or sources; leave out --files`,
      };
    }
    const unreadable = named.filter((r) => fileSha256(r.file) === null);
    if (unreadable.length > 0) {
      return {
        ...why("unreadable-file", file, null),
        error: `${file}: ${unreadable.map((r) => r.raw).join(", ")} cannot be read, so its SHA-256 cannot be recorded; fix resource or sources first`,
      };
    }
    // The records go before the dates, as set would place new keys.
    const { created, modified, generated, ...rest } = given as Record<
      string,
      unknown
    >;
    frontmatter = {
      ...rest,
      ...recordResources(bundle, concept),
      created,
      modified,
      generated,
    };
  }
  // A heading is one line, whatever the title holds.
  const heading = title.replace(/\s*\n\s*/g, " ");
  const body = input.body ?? `\n# ${heading}\n`;
  // With the hash of its content in content_sha256 (ADR-086), as the file
  // will read back (line ends and all): the hash does not cover it.
  // Without it when it cannot be written: the entry check below refuses.
  // Its dependencies as they are now, in dependency_versions (ADR-088): it
  // is written against them.
  const serialized = serializeDocument(frontmatter, body);
  // Content keys outside the simple forms get no hash, and no record could
  // follow (ADR-091): told as what to change in the values given.
  const lines = serialized.split("\n");
  const read = parseDocument(serialized);
  const shape = contentShapeProblem(
    lines.slice(1, lines.indexOf("---", 1)),
    read.ok ? read.frontmatter : null,
  );
  if (shape !== null) {
    return usageError(`${file}: ${shape}: change the values given for it`);
  }
  const recorded = withRecord(serialized, file, bundle, "created", null);
  const text = "error" in recorded ? serialized : recorded.text;
  const written = parseDocument(text);
  // The entry check (ADR-082) on the new document as it would be written:
  // a record given with --set must follow the rules too.
  const refused = (input.preview ? recordsCheck : entryCheck)(
    bundle,
    [],
    [{ path: file, text }],
  );
  if (refused !== null) return refused;
  return {
    proposal: proposal(bundle, file, "", text, now),
    frontmatter: (written.ok ? written.frontmatter : null) ?? frontmatter,
    missingRecommended: missingRecommended(file, frontmatter),
  };
}
