// set (ADR-078): changes frontmatter keys of a document, so that a person
// edits only the body by hand. A change of the content (title, sources)
// is recorded with generated, any other key with modified only (ADR-063).
// Dependency keys are changed with link and supersede, and the records
// with stamp, settle and review.

import type { Bundle } from "./bundle";
import { entryCheck } from "./conformance";
import { hashDrift, latestRecords } from "./drift";
import {
  comments,
  editFrontmatter,
  frontmatterLines,
  parseDocument,
} from "./frontmatter";
import { contentHash, recordHash, textHashedStamp } from "./hash";
import { resolveLocal } from "./resource";
import { DEPENDENCY_KEYS } from "./schema";
import { hiddenError, recordStamp, withErrors } from "./stamp";
import {
  bodyText,
  contentChanged,
  recordTime,
  type Stamp,
  withModified,
} from "./stamps";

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
  verified: "use adaptrace stamp --verified or adaptrace review",
  modified: "it is written with every change",
  timestamp:
    "review the document and run adaptrace migrate <document> --reviewed --by <you>, which removes it (the legacy timestamp is no record of this version)",
  review_requested: "use adaptrace settle or adaptrace review",
  resource_sha256:
    "the hash of the file at its last review; use adaptrace review --files",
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

export function planSet(
  bundle: Bundle,
  path: string,
  read: (path: string) => string,
  stamp: Stamp,
  options: {
    set: Record<string, unknown>;
    unset: string[];
    given: boolean;
    // Dependencies changed after the document that the person reviewed
    // it against too (--ack).
    ack?: string[];
    // A new body, without frontmatter (MCP's propose_update): a change of
    // the content, recorded with generated.
    body?: string;
  },
): SetChange | { error: string } {
  let unset = [...new Set(options.unset)];
  let set = options.set;
  // The entry check (ADR-082) first: a bundle not migrated yet is told to
  // migrate before a key's own advice, which needs a migrated bundle. A
  // document that follows the rules has a hash in every record, so a
  // change made without one can be told.
  const refused = entryCheck(bundle, [path]);
  if (refused !== null) return { error: refused };
  for (const key of [...Object.keys(set), ...unset]) {
    const why = refusedKey(key);
    if (why !== null) return { error: why };
  }
  const both = unset.find((k) => Object.hasOwn(set, k));
  if (both !== undefined) {
    return { error: `'${both}' is given to both --set and --unset` };
  }
  // One value: a key given twice would be written as a list.
  const listed = ["title", "type"].find(
    (k) =>
      Object.hasOwn(set, k) &&
      (typeof set[k] !== "string" || String(set[k]).trim() === ""),
  );
  if (listed !== undefined) {
    return {
      error:
        set[listed] === null || typeof set[listed] === "string"
          ? `'${listed}' cannot be empty or null`
          : `'${listed}' takes one value`,
    };
  }
  if (unset.includes("type")) {
    return { error: "'type' is required by OKF and cannot be removed" };
  }
  const body = options.body;
  if (
    Object.keys(set).length === 0 &&
    unset.length === 0 &&
    body === undefined
  ) {
    return { error: "set needs --set key=value or --unset key" };
  }
  // An empty body erases the document: no edit means that.
  if (body !== undefined && body.trim() === "") {
    return {
      error:
        "an empty body would erase the document; give the new body, or leave it out to change only keys",
    };
  }
  const before = read(path);
  const parsed = parseDocument(before);
  if (!parsed.ok || parsed.frontmatter === null) {
    return { error: `${path} cannot be read; fix its frontmatter first` };
  }
  const fm = parsed.frontmatter;
  const missing = unset.find((k) => !Object.hasOwn(fm, k));
  if (missing !== undefined) {
    return { error: `${path} has no '${missing}' to remove` };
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
      error:
        concept !== undefined &&
        (hashDrift(concept) ?? []).includes("frontmatter")
          ? `${path}: nothing to change: it already has these values, but its frontmatter changed after its latest record without a record; record it with adaptrace stamp, or set the keys back to their recorded values`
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
      error: `${path}: the frontmatter cannot be changed safely (a quoted key, for example); edit it by hand`,
    };
  }
  if (
    JSON.stringify(back.frontmatter) === JSON.stringify(fm) &&
    back.body === parsed.body
  ) {
    return {
      error: `${path}: nothing to change: it already has these values`,
    };
  }
  // A content set back to what a record or request holds (undoing a hand
  // edit) is no change of the content: modified only.
  const concept = bundle.concepts.get(path);
  // A frontmatter set back to what the latest record holds, while the
  // body may stay edited (recorded later with review or stamp): undoing a
  // hand edit, with no new generated. A review request counts only when
  // no record follows it: a later generated recorded another value.
  const entryTime = (e: unknown): number => {
    const t = recordTime(e);
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  const records = latestRecords(fm);
  const lastRecord = Math.max(
    ...records.map(entryTime),
    Number.NEGATIVE_INFINITY,
  );
  const recorded = [
    ...records,
    ...(Array.isArray(fm.review_requested) ? fm.review_requested : []).filter(
      (e) => entryTime(e) >= lastRecord,
    ),
  ]
    .map(recordHash)
    .flatMap((r) => (r.kind === "hash" ? [r.hash] : []));
  const now = (f: typeof fm, body: string) =>
    contentHash(f, body, path).frontmatter;
  // A new body is a change of the content whatever the frontmatter does.
  const restored =
    back.body === parsed.body &&
    recorded.length > 0 &&
    !recorded.some((h) => h.frontmatter === now(fm, parsed.body)) &&
    recorded.some(
      (h) => h.frontmatter === now(back.frontmatter ?? {}, back.body),
    );
  const changed = !restored && contentChanged(before, rewritten, path);
  // generated would record a content changed earlier without a record as
  // part of this change.
  if (changed) {
    // A new generated over validate's errors would record them as part of
    // the content: they are fixed first.
    if (withErrors(bundle, [path]).length > 0) {
      return { error: `validate reports errors in ${path}; fix them first` };
    }
    // After the entry check, only a document never recorded has no hash
    // to tell a change made without a record by.
    const sides = concept === undefined ? null : hashDrift(concept);
    if (sides === null) {
      return {
        error: `${path} has no record of its content (generated); record it with adaptrace stamp, then run set`,
      };
    }
    if (sides.length > 0) {
      // review refuses a frontmatter changed without a record (ADR-078).
      const bodyOnly = !sides.includes("frontmatter");
      return {
        error: bodyOnly
          ? `${path}: its body changed after its latest record without a record; record that first with adaptrace review or adaptrace stamp, then run set`
          : `${path}: its frontmatter changed after its latest record without a record; undo that change, or record it with adaptrace stamp, then run set`,
      };
    }
  }
  // generated moves the document past every dependency: one changed since
  // must have been looked at too, as for a review (ADR-072).
  if (changed) {
    const hidden = hiddenError(bundle, path, options.ack ?? []);
    if (hidden !== null) return { error: hidden };
  } else if ((options.ack ?? []).length > 0) {
    return {
      error: restored
        ? "the content goes back to what is recorded, so no generated is written: leave out --ack"
        : options.body === undefined
          ? "--ack is for a change of title or sources, which writes generated"
          : "--ack is for a change of title, sources or the body, which writes generated",
    };
  }
  const timed = recordStamp(path, fm, stamp, options.given);
  if ("error" in timed) return timed;
  let text = rewritten;
  if (changed) {
    // A new generated takes the place of the one there, keeping its other
    // items, as stamp writes it, and of the legacy timestamp.
    const g = fm.generated;
    const kept =
      g !== null && typeof g === "object" && !Array.isArray(g)
        ? (g as Record<string, unknown>)
        : {};
    text = editFrontmatter(
      rewritten,
      {
        generated: {
          ...kept,
          ...textHashedStamp({ ...timed }, rewritten, path),
        },
      },
      ["timestamp"],
    );
  }
  const final = withModified(text, timed);
  const unsafe = unsafeResult(before, final, set, unset, changed);
  if (unsafe !== null) return { error: `${path}: ${unsafe}` };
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
