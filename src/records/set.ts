// set (ADR-078): changes frontmatter keys of a document, so that a person
// edits only the body by hand. A change of the content (title, sources)
// is recorded with generated, any other key with modified only (ADR-063).
// Dependency keys are changed with link and supersede, and the records
// with stamp and review.

import { entryCheck, withErrors } from "../checks/conformance";
import { hashDrift } from "../checks/drift";
import { stampCommand } from "../checks/next-command";
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import {
  comments,
  editFrontmatter,
  frontmatterLines,
  parseDocument,
} from "../core/frontmatter";
import { baselineHash, contentHash, UNSAFE_BASELINE } from "../core/hash";
import { withRecord } from "../core/record-kind";
import { resolveLocal } from "../core/resource";
import { DEPENDENCY_KEYS, isNullText } from "../core/schema";
import { UNSAFE_SEEN } from "../core/seen";
import {
  bodyText,
  contentChanged,
  type Stamp,
  withModified,
} from "../core/stamps";
import { recordStamp } from "./stamp";

export interface SetChange {
  path: string;
  before: string;
  text: string;
  // The record written: generated when the content changed.
  record: "generated" | "modified";
  set: string[];
  unset: string[];
}

// Keys set does not change, with the command that does.
const RECORD_KEYS: Record<string, string> = {
  created: "it is the creation record, which no change rewrites",
  generated: "use adaptrace stamp",
  verified: "use adaptrace review",
  modified: "it is written with every change",
  // Told whatever the bundle's state, as a usage error is (ADR-095): a
  // bundle not migrated yet migrates whole first.
  timestamp:
    "the legacy timestamp is no record of this version: in a bundle not migrated yet, run adaptrace migrate on the whole bundle first; then review the document and run adaptrace migrate <document> --reviewed --by <you>, which removes it",
  review_requested: "use adaptrace review",
  content_sha256:
    "the hash of the content Adaptrace last wrote or recorded, written with every record; use adaptrace stamp or adaptrace review",
  resource_sha256:
    "the hash of the file at its last review; use adaptrace review --files",
  dependency_versions:
    "the versions of the dependencies at the last review (ADR-088); use adaptrace review",
  health_kept:
    "the suggestions of health a person decided to keep (ADR-106); use adaptrace health --keep or --unkeep",
};

// Why `key` cannot be given to set, or null.
export function refusedKey(key: string): string | null {
  if (key === "supersedes") {
    return `'supersedes' is a dependency key: use adaptrace supersede`;
  }
  if (Object.hasOwn(DEPENDENCY_KEYS, key)) {
    return `'${key}' is a dependency key: use adaptrace link`;
  }
  const why = Object.hasOwn(RECORD_KEYS, key) ? RECORD_KEYS[key] : undefined;
  return why === undefined ? null : `'${key}' is a record: ${why}`;
}

// sources takes titles (ADR-058, ADR-078): a source with a file or a URL
// is added by hand and recorded with stamp, and its sha256 is a record.
const SOURCES_TAKE_TITLES =
  "sources takes titles: a list of strings, or of mappings with a title only, none of them null; a source with a resource or url is added by hand and recorded with adaptrace stamp; to remove sources, give --unset sources (derived_from=null, which records that there is no basis, is a dependency key: use adaptrace link)";

// The titles of a sources list given as titles (a string, or a mapping
// with a title only), as {title} mappings; null for any other list.
function sourceTitles(value: unknown): { title: string }[] | null {
  // An empty list names no source either: unset removes them.
  if (!Array.isArray(value) || value.length === 0) return null;
  const titles: { title: string }[] = [];
  for (const v of value) {
    const t =
      typeof v === "string"
        ? v.trim()
        : v !== null &&
            typeof v === "object" &&
            !Array.isArray(v) &&
            Object.keys(v).length === 1 &&
            typeof (v as { title?: unknown }).title === "string"
          ? (v as { title: string }).title.trim()
          : null;
    // "null" names no source: unset removes them.
    if (t === null || t === "" || isNullText(t)) return null;
    titles.push({ title: t });
  }
  return titles;
}

export function planSet(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    set: Record<string, unknown>;
    unset: string[];
    given: boolean;
    // A new body, without frontmatter (MCP's propose_update): a change of
    // the content, recorded with generated.
    body?: string;
  },
): SetChange | Failure {
  let unset = [...new Set(options.unset)];
  let set = options.set;
  // What the command line alone decides comes first, whatever the
  // bundle's state: a usage error (ADR-095).
  for (const key of [...Object.keys(set), ...unset]) {
    const why = refusedKey(key);
    if (why !== null) return usageError(why);
  }
  if (Object.hasOwn(set, "sources")) {
    const titles = sourceTitles(set.sources);
    if (titles === null) return usageError(SOURCES_TAKE_TITLES);
    set = { ...set, sources: titles };
  }
  const both = unset.find((k) => Object.hasOwn(set, k));
  if (both !== undefined) {
    return usageError(`'${both}' is given to both --set and --unset`);
  }
  // One value: a key given twice would be written as a list.
  const listed = ["title", "type"].find(
    (k) =>
      Object.hasOwn(set, k) &&
      (typeof set[k] !== "string" || String(set[k]).trim() === ""),
  );
  if (listed !== undefined) {
    return usageError(
      set[listed] === null || typeof set[listed] === "string"
        ? `'${listed}' cannot be empty or null`
        : `'${listed}' takes one value`,
    );
  }
  if (unset.includes("type")) {
    return usageError("'type' is required by OKF and cannot be removed");
  }
  const body = options.body;
  if (
    Object.keys(set).length === 0 &&
    unset.length === 0 &&
    body === undefined
  ) {
    return usageError("set needs --set key=value or --unset key");
  }
  // An empty body erases the document: no edit means that.
  if (body !== undefined && body.trim() === "") {
    return usageError(
      "an empty body would erase the document; give the new body, or leave it out to change only keys",
    );
  }
  // Then the entry check (ADR-082): a document that follows the rules has
  // a hash in every record, so a change made without one can be told.
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return refused;
  const before = read(path);
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      ...why("unreadable-frontmatter", path, null),
      error: `${path} cannot be read; fix its frontmatter first`,
    };
  }
  const fm = parsed.frontmatter;
  const missing = unset.find((k) => !Object.hasOwn(fm, k));
  if (missing !== undefined) {
    return {
      ...why("no-such-key", path, null),
      error: `${path} has no '${missing}' to remove`,
    };
  }
  // A source already there with the same title keeps what it records
  // (a resource and its sha256, a url): only the list is replaced.
  if (Array.isArray(set.sources) && Array.isArray(fm.sources)) {
    // The title of a source there now: a mapping's title, or the source
    // written as plain text or a number. Null for one without a title (a
    // url or a resource alone), which cannot be named.
    const titleOf = (o: unknown): string | null => {
      if (typeof o === "string" || typeof o === "number") return String(o);
      if (o === null || typeof o !== "object") return null;
      const t = (o as Record<string, unknown>).title;
      return typeof t === "string" ||
        typeof t === "number" ||
        typeof t === "boolean"
        ? String(t)
        : null;
    };
    const old = (fm.sources as unknown[]).map((o, at) => ({ o, at }));
    // Each one is matched once: two with one title stay two.
    const pool = old.filter((x) => titleOf(x.o) !== null);
    const given: unknown[] = (set.sources as { title: string }[]).map((n) => {
      const i = pool.findIndex((x) => titleOf(x.o) === n.title);
      return i === -1 ? n : pool.splice(i, 1)[0]?.o;
    });
    // A source without a title stays where it was: naming the sources
    // there in their order leaves the list as it is.
    for (const x of old) {
      if (titleOf(x.o) === null) {
        given.splice(Math.min(x.at, given.length), 0, x.o);
      }
    }
    set = { ...set, sources: given };
  }
  // The hash of the file at its last review goes with the file it was of:
  // resource removed, or naming another file (the same file written
  // another way is not moved).
  const at = bundle.concepts.get(path);
  const fileOf = (v: unknown) =>
    at === undefined
      ? JSON.stringify(v)
      : (resolveLocal(bundle, at, v) ?? JSON.stringify(v));
  if (
    Object.hasOwn(fm, "resource_sha256") &&
    (unset.includes("resource") ||
      (Object.hasOwn(set, "resource") &&
        fileOf(set.resource) !== fileOf(fm.resource))) &&
    !unset.includes("resource_sha256")
  ) {
    unset = [...unset, "resource_sha256"];
  }
  // A number or a boolean stays one: the text given is read as that type
  // when it can be (3 for priority: 2), as YAML would read it.
  set = Object.fromEntries(
    Object.entries(set).map(([k, v]) => {
      const old = Object.hasOwn(fm, k) ? fm[k] : undefined;
      if (typeof v !== "string") return [k, v];
      // Text with a # is not read as YAML, which would drop it as a comment.
      if (
        (typeof old !== "number" && typeof old !== "boolean") ||
        v.includes("#")
      ) {
        return [k, v];
      }
      let read: unknown;
      try {
        read = Bun.YAML.parse(v);
      } catch {
        return [k, v];
      }
      return [k, typeof read === typeof old ? read : v];
    }),
  );
  // A key given the value it has is no change (a number given as text
  // too): it is not written again, nor reported.
  set = Object.fromEntries(
    Object.entries(set).filter(([k, v]) => {
      if (!Object.hasOwn(fm, k)) return true;
      const old = fm[k];
      if (JSON.stringify(old) === JSON.stringify(v)) return false;
      return !(
        typeof v === "string" &&
        (typeof old === "number" || typeof old === "boolean") &&
        String(old) === v
      );
    }),
  );
  // A body given as it is changes nothing either.
  // (as the hash reads it: blank lines and spaces around it do not count)
  const newBody =
    body === undefined || bodyText(body) === bodyText(parsed.body)
      ? undefined
      : body;
  if (
    Object.keys(set).length === 0 &&
    unset.length === 0 &&
    newBody === undefined
  ) {
    const concept = bundle.concepts.get(path);
    return {
      ...(concept !== undefined &&
      (hashDrift(concept) ?? []).includes("frontmatter")
        ? why("unrecorded-change", path, null)
        : why("nothing-to-change", path, null)),
      error:
        concept !== undefined &&
        (hashDrift(concept) ?? []).includes("frontmatter")
          ? `${path}: nothing to change: it already has these values, but its frontmatter changed after Adaptrace last wrote or recorded it, without a record; record it with adaptrace stamp, or set the keys back to their recorded values`
          : `${path}: nothing to change: it already has these values`,
    };
  }
  // A new key goes above modified and generated, as the skills write
  // one (modified stays just above generated).
  const rewritten = editFrontmatter(
    before,
    set,
    unset,
    newBody,
    "modified" in fm ? "modified" : "generated",
  );
  if (comments(rewritten) < comments(before)) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: the change would remove a comment in the frontmatter; edit it by hand`,
    };
  }
  // What was asked, read back (a quoted key is not edited but added).
  const back = parseDocument(rewritten);
  if (
    !back.ok ||
    back.frontmatter === null ||
    Object.entries(set).some(
      ([k, v]) => JSON.stringify(back.frontmatter?.[k]) !== JSON.stringify(v),
    ) ||
    unset.some(
      (k) => back.frontmatter !== null && Object.hasOwn(back.frontmatter, k),
    )
  ) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: the frontmatter cannot be changed safely (a quoted key, for example); edit it by hand`,
    };
  }
  if (
    JSON.stringify(back.frontmatter) === JSON.stringify(fm) &&
    back.body === parsed.body
  ) {
    return {
      ...why("nothing-to-change", path, null),
      error: `${path}: nothing to change: it already has these values`,
    };
  }
  const concept = bundle.concepts.get(path);
  // A frontmatter set back to what Adaptrace last wrote or recorded
  // (content_sha256, ADR-086), while the body may stay edited (recorded
  // later with review or stamp): undoing a hand edit, with no new
  // generated, modified only.
  const base = baselineHash(fm);
  const now = (f: typeof fm, body: string) =>
    contentHash(f, body, path).frontmatter;
  // A new body is a change of the content whatever the frontmatter does.
  const restored =
    back.body === parsed.body &&
    base.kind === "hash" &&
    base.hash.frontmatter !== now(fm, parsed.body) &&
    base.hash.frontmatter === now(back.frontmatter ?? {}, back.body);
  const changed = !restored && contentChanged(before, rewritten, path);
  // generated would record a content changed earlier without a record as
  // part of this change.
  if (changed) {
    // A new generated over validate's errors would record them as part of
    // the content: they are fixed first.
    if (withErrors(bundle, [path]).length > 0) {
      return {
        ...why("validate-errors", path, null),
        error: `validate reports errors in ${path}; fix them first`,
      };
    }
    // After the entry check, only a document never recorded has no hash
    // to tell a change made without a record by.
    const sides = concept === undefined ? null : hashDrift(concept);
    if (sides === null) {
      return {
        ...why("no-content-record", path, stampCommand(bundle.root, path)),
        error: `${path} has no record of its content (generated, content_sha256); record it with adaptrace stamp, then run set`,
      };
    }
    if (sides.length > 0) {
      // review refuses a frontmatter changed without a record (ADR-078).
      const bodyOnly = !sides.includes("frontmatter");
      return {
        ...why("unrecorded-change", path, null),
        error: bodyOnly
          ? `${path}: its body changed after Adaptrace last wrote or recorded it, without a record; record that first with adaptrace review or adaptrace stamp, then run set`
          : `${path}: its frontmatter changed after Adaptrace last wrote or recorded it, without a record; undo that change, or record it with adaptrace stamp, then run set`,
      };
    }
  }
  // An edit, not a review: the dependencies stay as last reviewed in
  // dependency_versions, so none is hidden and no --ack is asked (ADR-088).
  const timed = recordStamp(path, fm, stamp, options.given, changed);
  if ("error" in timed) return timed;
  let text = rewritten;
  if (changed) {
    // A new generated takes the place of the one there, keeping its other
    // items, as stamp writes it, and of the legacy timestamp.
    // Not its sha256: the hash is kept in content_sha256 (ADR-086).
    const g = fm.generated;
    const { sha256: _, ...kept } =
      g !== null && typeof g === "object" && !Array.isArray(g)
        ? (g as Record<string, unknown>)
        : {};
    text = editFrontmatter(rewritten, { generated: { ...kept, ...timed } }, [
      "timestamp",
    ]);
  }
  // A change of the content is recorded, and written to content_sha256
  // with it; a change of other keys leaves it as it was (ADR-086).
  const edited = changed
    ? withRecord(withModified(text, timed), path, bundle, "edited", fm)
    : { text: withModified(text, timed) };
  if ("error" in edited) {
    return {
      ...why("unsafe-edit", path, null),
      error: `${path}: ${edited.error === "content" ? UNSAFE_BASELINE : UNSAFE_SEEN}`,
    };
  }
  const final = edited.text;
  const unsafe = unsafeResult(before, final, set, unset, changed);
  if (unsafe !== null) {
    return {
      ...why("unsafe-edit", path),
      error: `${path}: ${unsafe}`,
    };
  }
  return {
    path,
    before,
    text: final,
    record: changed ? "generated" : "modified",
    set: Object.keys(set),
    unset,
  };
}

// Why the text written is not what was asked, or null: a comment removed,
// or a key written twice or left (a quoted key is not edited but added,
// and a YAML reader takes the last one).
function unsafeResult(
  before: string,
  text: string,
  set: Record<string, unknown>,
  unset: string[],
  changed: boolean,
): string | null {
  if (comments(text) < comments(before)) {
    return "the change would remove a comment in the frontmatter; edit it by hand";
  }
  const lines = frontmatterLines(text);
  const count = (key: string) =>
    lines.filter((l) => {
      const m = /^(["']?)([^"':]+)\1\s*:/.exec(l);
      return m?.[2] === key;
    }).length;
  const once = [
    ...Object.keys(set),
    "modified",
    ...(changed ? ["generated"] : []),
  ];
  const none = [...unset, ...(changed ? ["timestamp"] : [])];
  const back = parseDocument(text);
  if (
    once.some((k) => count(k) !== 1) ||
    none.some((k) => count(k) !== 0) ||
    !back.ok ||
    back.frontmatter === null ||
    Object.entries(set).some(
      ([k, v]) => JSON.stringify(back.frontmatter?.[k]) !== JSON.stringify(v),
    )
  ) {
    return "the frontmatter cannot be changed safely (a quoted key, for example); edit it by hand";
  }
  return null;
}
