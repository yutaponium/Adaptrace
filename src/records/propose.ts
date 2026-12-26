import { posix } from "node:path";
import { COMPETING_CODE } from "../checks/lifecycle-check";
import { missingRecommended } from "../checks/recommended";
import { type Bundle, SKIPPED_DIRS, withFiles } from "../core/bundle";
import { unifiedDiff } from "../core/diff";
import { parseDocument, serializeDocument } from "../core/frontmatter";
import { lifecycle } from "../core/lifecycle";
import { competingIn, competingOf } from "../core/look";
import { fileSha256, localResources, recordResources } from "../core/resource";
import {
  isNullText,
  RESERVED_FILENAMES,
  writtenNullKeys,
} from "../core/schema";

export { isNullText, writtenNullKeys };

import { entryCheck, recordsCheck } from "../checks/conformance";
import { type Failure, usageError, why } from "../checks/refusal";
import { resourceInBundle } from "../checks/resource-target";
import { refusedInNew } from "../checks/set-keys";
import { type Issue, validate } from "../checks/validate";
import { contentShapeProblem } from "../core/hash";
import { withRecord } from "../core/record-kind";
import { newStamps, STAMP_KEYS } from "../core/stamps";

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

// The documents decisions compete about in a new way in `after`, or with a
// candidate more. One candidate less gives the error another text, and is a
// step to settle it.
function competingMore(before: Bundle, after: Bundle): Set<string> {
  // One that a decision had settled is not new when that is revoked.
  const had = competingIn(lifecycle(before));
  return new Set(
    competingOf(lifecycle(after))
      .filter((c) => {
        const was = had.find((h) => h.of === c.of && h.kind === c.kind);
        return !c.candidates.every((p) => was?.candidates.includes(p));
      })
      .map((c) => c.of),
  );
}

// What validate would report if the files had the given text, compared with
// now, as one change. `now` is validate(bundle), when the caller makes
// several proposals on one bundle.
export function proposeFiles(
  bundle: Bundle,
  files: { path: string; before: string; text: string }[],
  now: Issue[] = validate(bundle),
): ProposalSet {
  const changed = withFiles(bundle, files);
  const after = validate(changed);
  const nowKeys = new Set(now.map(key));
  const afterKeys = new Set(after.map(key));
  const grown = competingMore(bundle, changed);
  const newIssues = after.filter(
    (i) =>
      !nowKeys.has(key(i)) && (i.code !== COMPETING_CODE || grown.has(i.file)),
  );
  // With a candidate less, the same competition is told in other words.
  const kindOf = (i: Issue) => `${i.file}|${i.message.split(":")[0]}`;
  const left = new Set(
    after.filter((i) => i.code === COMPETING_CODE).map(kindOf),
  );
  const resolvedIssues = now.filter(
    (i) =>
      !afterKeys.has(key(i)) &&
      (i.code !== COMPETING_CODE || !left.has(kindOf(i))),
  );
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
  // "any": those there are, as new --finalize does.
  files?: boolean | "any";
}

export interface NewDocument {
  proposal: Proposal;
  frontmatter: Record<string, unknown>;
  missingRecommended: Issue[];
  // What a person is to know before the write: with a finalize alone.
  confirm?: string[];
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
  for (const key of Object.keys(input.frontmatter ?? {})) {
    const no = refusedInNew(key);
    if (no !== null) return usageError(no);
  }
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
  const concept = {
    path: file,
    id: file.replace(/\.md$/, ""),
    frontmatter: given,
    frontmatterLines: [],
    body: "",
    links: [],
  };
  const inside = resourceInBundle(bundle, concept, false);
  if (inside !== null) return inside;
  if (input.files) {
    const named = localResources(bundle, concept);
    if (named.length === 0 && input.files !== "any") {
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
