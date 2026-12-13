// Two-way conversion between Adaptrace Task concepts and Backlog.md tasks
// (ADR-011). Backlog.md is read and written as files only (ADR-002).

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import {
  type Backlog,
  type BacklogConfig,
  type BacklogTask,
  MAPPED_KEYS,
  normalizeBody,
  normalizeId,
  SAFE_ID,
  slug,
  strings,
  type TaskView,
} from "./backlog-files";
import { serialize } from "./backlog-yaml";
import { type Bundle, type Concept, withFiles } from "./bundle";
import { adviceOf, formIssueOf } from "./conformance";
import { hashDrift, staleGenerated } from "./drift";
import { firstVersionDependents } from "./first-version";
import { type Frontmatter, parseDocument } from "./frontmatter";
import { BASELINE_KEY, contentHash, hashable } from "./hash";
import { resolvePath } from "./links";
import {
  dependencyChangeKind,
  type RecordKind,
  seenModeOf,
  writesGenerated,
} from "./record-kind";
import { usageError } from "./refusal";
import { DEPENDENCY_KEY_NAMES, writtenNullKeys } from "./schema";
import { hasRecord, nextSeen, propagatingTargets, SEEN_KEY } from "./seen";
import { recordStamp } from "./stamp";
import {
  bodyText,
  CONTENT_KEYS,
  contentKeysChanged,
  isoSeconds,
  newStamps,
  STAMP_KEYS,
} from "./stamps";

interface LinkInfo {
  id: string;
  sync: string | null;
  fields: Record<string, unknown>;
  unmappedDependencies: string[];
}

function linkInfo(concept: Concept): LinkInfo | null {
  const raw = concept.frontmatter.backlog;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const b = raw as Record<string, unknown>;
  if (typeof b.id !== "string" || b.id.trim() === "") return null;
  return {
    id: b.id,
    sync: typeof b.sync === "string" ? b.sync : null,
    fields:
      b.fields !== null && typeof b.fields === "object"
        ? { ...(b.fields as Record<string, unknown>) }
        : {},
    unmappedDependencies: strings(b.unmapped_dependencies).map(normalizeId),
  };
}

function isTask(concept: Concept): boolean {
  return concept.frontmatter.type === "Task";
}

// Adaptrace task path -> Backlog.md id, for the tasks that are linked, and
// the paths of tasks that share a backlog.id with another task.
function linkedIds(bundle: Bundle): {
  ids: Map<string, string>;
  duplicates: Map<string, string[]>;
} {
  const ids = new Map<string, string>();
  const byId = new Map<string, string[]>();
  for (const concept of bundle.concepts.values()) {
    const link = isTask(concept) ? linkInfo(concept) : null;
    if (!link) continue;
    const id = normalizeId(link.id);
    ids.set(concept.path, id);
    byId.set(id, [...(byId.get(id) ?? []), concept.path]);
  }
  const duplicates = new Map<string, string[]>();
  for (const [id, paths] of byId) {
    if (paths.length > 1) {
      duplicates.set(id, paths);
      for (const path of paths) ids.delete(path);
    }
  }
  return { ids, duplicates };
}

// Per-task sides for --resolve: each key (a bundle path or a Backlog.md id)
// must name a task linked on both sides, and a task may get one side only.
// Returns the sides by bundle path, or an error message.
export function resolveTaskSides(
  bundle: Bundle,
  backlog: Backlog,
  entries: [string, "adaptrace" | "backlog"][],
): Map<string, "adaptrace" | "backlog"> | { error: string } {
  const { ids, duplicates } = linkedIds(bundle);
  const pathById = new Map([...ids].map(([path, id]) => [id, path]));
  const sides = new Map<string, "adaptrace" | "backlog">();
  for (const [key, side] of entries) {
    const duplicated = [...duplicates].find(
      ([id, paths]) => id === normalizeId(key) || paths.includes(key),
    );
    if (duplicated) {
      return {
        error: `--resolve ${key}=${side}: backlog.id ${duplicated[0]} is shared by ${duplicated[1].join(", ")}; give each Task its own`,
      };
    }
    const path = ids.has(key) ? key : pathById.get(normalizeId(key));
    // A key that names nothing at all is a typo on the command line: a
    // usage error (ADR-095). One that names a document or a Backlog.md
    // task not linked is refused by the state of the two sides.
    const id = normalizeId(key);
    if (
      path === undefined &&
      !bundle.concepts.has(key) &&
      !backlog.tasks.has(id) &&
      !backlog.archived.has(id)
    ) {
      return usageError(
        `--resolve ${key}=${side}: names no document in the bundle and no Backlog.md task`,
      );
    }
    if (path === undefined) {
      return {
        error: `--resolve ${key}=${side}: not a Task linked to a Backlog.md task (by its path or backlog.id)`,
      };
    }
    if (backlog.archived.has(ids.get(path) ?? "")) {
      return {
        error: `--resolve ${key}=${side}: ${path} links to ${ids.get(path)}, which is archived in Backlog.md; there is nothing to resolve`,
      };
    }
    if (!backlog.tasks.has(ids.get(path) ?? "")) {
      return {
        error: `--resolve ${key}=${side}: ${path} links to ${ids.get(path)}, which is not in Backlog.md`,
      };
    }
    const before = sides.get(path);
    if (before !== undefined && before !== side) {
      return usageError(
        `--resolve ${key}=${side}: ${path} is already given ${before}`,
      );
    }
    sides.set(path, side);
  }
  return sides;
}

function adaptraceView(
  concept: Concept,
  link: LinkInfo | null,
  ids: Map<string, string>,
): TaskView {
  const fm = concept.frontmatter;
  const dependencies = new Set(link?.unmappedDependencies ?? []);
  for (const target of strings(fm.depends_on)) {
    const path = resolvePath(target, concept.path);
    const id =
      path === null ? undefined : (ids.get(path) ?? ids.get(`${path}.md`));
    if (id) dependencies.add(id);
  }
  return {
    title: typeof fm.title === "string" ? fm.title : "",
    state: typeof fm.state === "string" ? fm.state : null,
    tags: strings(fm.tags).sort(),
    dependencies: [...dependencies].sort(),
    body: normalizeBody(concept.body),
    fields: link?.fields ?? {},
  };
}

function backlogView(task: BacklogTask): TaskView {
  const fm = task.frontmatter;
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fm)) {
    if (!MAPPED_KEYS.has(key)) fields[key] = value;
  }
  return {
    title: typeof fm.title === "string" ? fm.title : "",
    state: typeof fm.status === "string" ? slug(fm.status) : null,
    tags: strings(fm.labels).sort(),
    dependencies: strings(fm.dependencies).map(normalizeId).sort(),
    body: normalizeBody(task.body),
    fields,
  };
}

// `value` with the keys of each object sorted, so equal views compare equal
// as JSON. (stamps.ts has its own canonical, a string for the hash.)
function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map((k) => [k, withSortedKeys((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

function viewHash(view: TaskView): string {
  return createHash("sha256")
    .update(JSON.stringify(withSortedKeys(view)))
    .digest("hex")
    .slice(0, 16);
}

function changedFields(a: TaskView, b: TaskView): string[] {
  return (Object.keys(a) as (keyof TaskView)[]).filter(
    (k) =>
      JSON.stringify(withSortedKeys(a[k])) !==
      JSON.stringify(withSortedKeys(b[k])),
  );
}

export type SyncAction =
  | { kind: "export-new"; adaptrace: string; id: string; backlogPath: string }
  | {
      kind: "export";
      adaptrace: string;
      id: string;
      backlogPath: string;
      fields: string[];
    }
  | { kind: "import-new"; adaptrace: string; id: string; backlogPath: string }
  | {
      kind: "import";
      adaptrace: string;
      id: string;
      backlogPath: string;
      fields: string[];
    }
  | { kind: "link"; adaptrace: string; id: string; backlogPath: string }
  | {
      kind: "conflict";
      adaptrace: string;
      id: string;
      backlogPath: string;
      fields: string[];
    }
  | { kind: "missing"; adaptrace: string; id: string }
  | {
      kind: "archived";
      adaptrace: string;
      id: string;
      backlogPath: string;
      // The Adaptrace side changed since the last sync: never exported.
      changed: boolean;
    }
  | { kind: "duplicate-link"; adaptrace: string; id: string; others: string[] }
  | {
      kind: "pending";
      adaptrace: string;
      id: string;
      backlogPath: string;
      side: "adaptrace" | "backlog";
      fields: string[];
    }
  | { kind: "unmapped-state"; adaptrace: string; state: string }
  // A document that depends on a task getting its first version in this
  // run takes it (ADR-102).
  | { kind: "first-version"; adaptrace: string; of: string };

export interface SyncPlan {
  actions: SyncAction[];
  inSync: number;
  errors: { path: string; message: string }[];
  // Internal: what to write for each action, filled by planSync.
  writes: Write[];
}

export type Direction = "both" | "import" | "export";

interface Write {
  // Relative to the bundle root ("adaptrace") or the Backlog.md root.
  side: "adaptrace" | "backlog";
  path: string;
  frontmatter: Frontmatter;
  body: string;
  // How an Adaptrace write is recorded (record-kind.ts), for an import
  // into an existing task; others are edits or new documents.
  kind?: RecordKind;
  // An import into a draft: the dependencies new to it are taken at their
  // version now, as link takes them (ADR-096).
  draft?: true;
  // The text to write as it is: a dependent taking the first version of a
  // task (ADR-102), edited in place, not serialized.
  text?: string;
}

// A dependency value as compared: its path from the bundle root, without
// .md. Null for one that cannot be resolved.
function targetName(value: string, from: string): string | null {
  const resolved = resolvePath(value, from);
  return resolved === null
    ? null
    : posix.normalize(resolved).replace(/\.md$/, "");
}

// The depends_on entries an import adds (as written, /tasks/x.md) and the
// targets it removes (as targetName gives them).
function dependsOnChange(
  before: Frontmatter,
  after: Frontmatter,
  path: string,
): { added: string[]; removed: Set<string> } {
  const names = (fm: Frontmatter) =>
    new Set(
      strings(fm.depends_on)
        .map((v) => targetName(v, path))
        .filter((v) => v !== null),
    );
  const had = names(before);
  const has = names(after);
  const added = strings(after.depends_on).filter((v) => {
    const t = targetName(v, path);
    return t !== null && !had.has(t);
  });
  return {
    added: [...new Set(added)],
    removed: new Set([...had].filter((t) => !has.has(t))),
  };
}

// How an import into an existing task is recorded (ADR-096). A change of
// the title or the body is an edit, which moves generated, as before. A
// change of depends_on alone is recorded as link records it, from the
// same table: a review request for each dependency added, or, for
// removing alone, modified and content_sha256 only; a draft's, with
// generated.
export function importKind(
  before: Frontmatter,
  after: Frontmatter,
  path: string,
  bodyChanged: boolean,
): RecordKind {
  const others = CONTENT_KEYS.filter((k) => k !== "depends_on");
  if (bodyChanged || contentKeysChanged(before, after, path, others)) {
    return "edited";
  }
  const { added, removed } = dependsOnChange(before, after, path);
  if (added.length === 0 && removed.size === 0) return "edited";
  return dependencyChangeKind({
    draft: before.status === "draft",
    added: added.length > 0,
  });
}

function statusFor(state: string | null, config: BacklogConfig): string | null {
  if (state === null) return config.defaultStatus;
  return config.statuses.find((s) => slug(s) === state) ?? null;
}

function titleForFilename(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#%]+/g, " ")
    .trim()
    .replace(/\s+/g, "-");
  return cleaned === "" ? "untitled" : cleaned.slice(0, 80);
}

function nextIds(backlog: Backlog): () => string {
  const prefix = backlog.config.prefix;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}-(\\d+)$`, "i");
  let max = 0;
  const taken = [
    ...[...backlog.tasks.values()].map((t) => t.id),
    ...backlog.reservedIds,
  ];
  for (const id of taken) {
    const n = pattern.exec(id)?.[1];
    if (n !== undefined) max = Math.max(max, Number(n));
  }
  return () => `${prefix.toUpperCase()}-${++max}`;
}

function backlogFrontmatter(
  base: Frontmatter,
  id: string,
  view: TaskView,
  status: string,
  now: Date,
): Frontmatter {
  const fm: Frontmatter = {};
  // Keep the existing key order, then add what is missing.
  for (const key of Object.keys(base)) {
    if (MAPPED_KEYS.has(key) || key in view.fields) fm[key] = base[key];
  }
  Object.assign(fm, view.fields, {
    id,
    title: view.title,
    status,
    labels: view.tags,
    dependencies: view.dependencies,
    updated_date: isoSeconds(now),
  });
  const ordered: Frontmatter = { id, title: view.title, status };
  for (const [k, v] of Object.entries(fm)) if (!(k in ordered)) ordered[k] = v;
  return ordered;
}

// review_requested as an import into an existing task leaves it, as link
// writes it (ADR-072, ADR-096): a request for each dependency added when
// the kind is a review request, and none left for a dependency removed
// that no dependency key names any more. Undefined when it stays as it
// is; null when none is left.
function withImportRequests(
  before: Frontmatter,
  after: Frontmatter,
  path: string,
  kind: RecordKind,
  by: string,
  at: string,
): unknown[] | null | undefined {
  const { added, removed } = dependsOnChange(before, after, path);
  const had = Array.isArray(before.review_requested)
    ? (before.review_requested as unknown[])
    : [];
  const named = new Set(
    DEPENDENCY_KEY_NAMES.flatMap((key) =>
      strings(after[key]).map((v) => targetName(v, path)),
    ),
  );
  const kept = had.filter((e) => {
    const because =
      e !== null && typeof e === "object" && !Array.isArray(e)
        ? (e as Record<string, unknown>).because
        : undefined;
    if (typeof because !== "string") return true;
    const t = targetName(because, path);
    return t === null || !removed.has(t) || named.has(t);
  });
  const fresh =
    kind === "requested" ? added.map((because) => ({ by, at, because })) : [];
  if (kept.length === had.length && fresh.length === 0) return undefined;
  const out = [...kept, ...fresh];
  return out.length === 0 ? null : out;
}

function adaptraceFrontmatter(
  base: Frontmatter,
  conceptPath: string,
  view: TaskView,
  id: string,
  sync: string,
  pathsById: Map<string, string>,
  generatedBy: string,
  now: Date,
  // A new document (created, modified and generated), one whose content
  // Backlog.md may have changed (generated when it did), or one that only
  // records the sync (modified only). ADR-063.
  write:
    | { kind: "new"; body: string }
    | { kind: "import"; bodyChanged: boolean; body: string }
    | {
        kind: "record";
      },
  // Keys written as null in the file (not those left with no value).
  nulls: ReadonlySet<string> = new Set(),
): Frontmatter {
  const fm: Frontmatter = { ...base, type: "Task", title: view.title };
  // The file is written anew, where a key left with no value would come
  // out as "key: null", a null written on purpose (ADR-063). Drop it.
  for (const key of Object.keys(fm)) {
    if (fm[key] === null && !nulls.has(key)) delete fm[key];
  }
  // A key written as null (ADR-063) stays null when Backlog.md has no
  // value; one left with no value is dropped, as before.
  const keepNull = (key: string) => base[key] === null && nulls.has(key);
  if (view.state !== null) fm.state = view.state;
  else if (!keepNull("state")) delete fm.state;
  if (view.tags.length > 0) fm.tags = view.tags;
  else if (!keepNull("tags")) delete fm.tags;
  // depends_on: keep entries that are not linked Backlog.md tasks, then add
  // the Backlog.md dependencies that have an Adaptrace task.
  const linked = new Set(pathsById.values());
  const kept = strings(base.depends_on).filter((t) => {
    const p = resolvePath(t, conceptPath);
    return p === null || !(linked.has(p) || linked.has(`${p}.md`));
  });
  const unmapped: string[] = [];
  const mapped: string[] = [];
  for (const dep of view.dependencies) {
    const path = pathsById.get(dep);
    if (path) mapped.push(`/${path}`);
    else unmapped.push(dep);
  }
  const dependsOn = [...kept, ...mapped];
  if (dependsOn.length > 0) fm.depends_on = dependsOn;
  else if (!keepNull("depends_on")) delete fm.depends_on;
  const backlog: Record<string, unknown> = { id, sync };
  if (Object.keys(view.fields).length > 0) backlog.fields = view.fields;
  if (unmapped.length > 0) backlog.unmapped_dependencies = unmapped;
  fm.backlog = backlog;
  // As stamp, set, link and review choose it (ADR-080): after the latest
  // record and modified. planSync leaves out a task dated in the future
  // (leftOut) before it gets here.
  const timed = recordStamp(
    conceptPath,
    base,
    { by: generatedBy, at: isoSeconds(now) },
    false,
  );
  if ("error" in timed) throw new Error(timed.error);
  const stamp = timed;
  if (write.kind === "new") {
    // A new document: the dates last, in their order.
    for (const key of STAMP_KEYS) delete fm[key];
    Object.assign(fm, newStamps(stamp));
    fm.generated = stamp;
    fm[BASELINE_KEY] = contentHash(fm, write.body, conceptPath);
    delete fm.timestamp;
    return fm;
  }
  // An import changes the content when the title, the body or depends_on
  // changes: content_sha256 takes it. generated is written as the table
  // says for the kind (ADR-096).
  const content =
    write.kind === "import" &&
    (write.bodyChanged || contentKeysChanged(base, fm, conceptPath));
  const kind =
    write.kind === "import"
      ? importKind(base, fm, conceptPath, write.bodyChanged)
      : "edited";
  if (write.kind === "import") {
    const requests = withImportRequests(
      base,
      fm,
      conceptPath,
      kind,
      generatedBy,
      stamp.at,
    );
    if (requests === null) delete fm.review_requested;
    else if (requests !== undefined) {
      if ("review_requested" in fm || !("generated" in fm)) {
        fm.review_requested = requests;
      } else {
        // A new key goes above generated, as link adds it.
        const keys = Object.entries(fm);
        for (const [key] of keys) delete fm[key];
        for (const [key, value] of keys) {
          if (key === "generated") fm.review_requested = requests;
          fm[key] = value;
        }
      }
    }
  }
  const record = (out: Frontmatter) => {
    if (!content || write.kind !== "import") return;
    if (writesGenerated(kind, true)) {
      out.generated = stamp;
      delete out.timestamp;
    }
    out[BASELINE_KEY] = contentHash(out, write.body, conceptPath);
  };
  // The keys stay where they are; a new modified goes above generated, as
  // editFrontmatter places it, and a new generated last.
  if ("modified" in fm || !("generated" in fm)) {
    fm.modified = stamp;
    record(fm);
    return fm;
  }
  record(fm);
  const placed: Frontmatter = {};
  for (const [key, value] of Object.entries(fm)) {
    if (key === "generated") placed.modified = stamp;
    placed[key] = value;
  }
  return placed;
}

// Decides, per task, which side changed since the last sync (by comparing
// each side's view with the hash recorded in backlog.sync) and what to write.
export function planSync(
  bundle: Bundle,
  backlog: Backlog,
  options: {
    direction?: Direction;
    // Settles conflicts in favor of one side; without it they are reported.
    resolve?: "adaptrace" | "backlog";
    // Per task, by bundle path (tasks/a.md) or Backlog.md id (back-7); it
    // comes before resolve.
    resolveTasks?: Map<string, "adaptrace" | "backlog">;
    now?: Date;
    generatedBy: string;
    tasksDir?: string;
  },
): SyncPlan {
  const direction = options.direction ?? "both";
  // The side a conflict on this task is settled to, if any.
  const byId = new Map(
    [...(options.resolveTasks ?? [])].map(([k, v]) => [normalizeId(k), v]),
  );
  const sideFor = (path: string, id: string) =>
    options.resolveTasks?.get(path) ??
    byId.get(normalizeId(id)) ??
    options.resolve;
  const now = options.now ?? new Date();
  const tasksDir = options.tasksDir ?? "tasks";
  const plan: SyncPlan = {
    actions: [],
    inSync: 0,
    errors: [...backlog.errors],
    writes: [],
  };
  const { ids, duplicates } = linkedIds(bundle);
  for (const [id, paths] of duplicates) {
    for (const path of paths) {
      plan.actions.push({
        kind: "duplicate-link",
        adaptrace: path,
        id,
        others: paths.filter((p) => p !== path),
      });
    }
  }
  const duplicated = new Set([...duplicates.values()].flat());
  const nextId = nextIds(backlog);
  // Backlog.md id -> Adaptrace path, including tasks this run will create.
  const pathsById = new Map<string, string>();
  for (const [path, id] of ids) pathsById.set(id, path);
  const imports: BacklogTask[] = [];
  for (const [key, task] of backlog.tasks) {
    if (pathsById.has(key) || duplicates.has(key)) continue;
    if (direction === "export") continue;
    let path = `${tasksDir}/${task.id.toLowerCase()}.md`;
    for (let n = 2; bundle.concepts.has(path); n++) {
      path = `${tasksDir}/${task.id.toLowerCase()}-${n}.md`;
    }
    pathsById.set(key, path);
    imports.push(task);
  }
  // A task with a record or modified in the future gets no new record: it
  // is left out, with the reason, until that date is fixed by hand
  // (ADR-080). Checked only where a record would be written.
  const leftOutPaths = new Set<string>();
  const leftOut = (path: string, fm: Frontmatter): boolean => {
    // A task that does not follow the rules is left out too (ADR-082):
    // only that task, not the whole run.
    const issue = bundle.concepts.has(path)
      ? formIssueOf(bundle, path)
      : undefined;
    if (issue !== undefined) {
      if (!leftOutPaths.has(path)) {
        leftOutPaths.add(path);
        plan.errors.push({
          path,
          message: `${issue.reason}; ${adviceOf(issue)}`,
        });
      }
      return true;
    }
    const timed = recordStamp(
      path,
      fm,
      { by: options.generatedBy, at: isoSeconds(now) },
      false,
    );
    if (!("error" in timed)) return false;
    if (!leftOutPaths.has(path)) {
      leftOutPaths.add(path);
      plan.errors.push({ path, message: timed.error });
    }
    return true;
  };
  // Ids for Adaptrace tasks that will be exported for the first time.
  const exportIds = new Map<string, string>();
  const prefixOk = SAFE_ID.test(`${backlog.config.prefix}-1`);
  if (!prefixOk) {
    plan.errors.push({
      path: "config.yml",
      message: `task_prefix '${backlog.config.prefix}' must be letters, digits, '.', '_' or '-'; new tasks are not exported`,
    });
  }
  if (direction !== "import" && prefixOk) {
    for (const concept of bundle.concepts.values()) {
      if (!isTask(concept) || linkInfo(concept)) continue;
      // A task whose state has no status is skipped, so it gets no id.
      const state = concept.frontmatter.state;
      if (
        statusFor(typeof state === "string" ? state : null, backlog.config) ===
        null
      ) {
        continue;
      }
      // No id for a task left out: others would depend on it in Backlog.md.
      if (leftOut(concept.path, concept.frontmatter)) continue;
      const id = nextId();
      exportIds.set(concept.path, id);
      ids.set(concept.path, normalizeId(id));
      pathsById.set(normalizeId(id), concept.path);
    }
  }

  const exportTo = (
    concept: Concept,
    original: TaskView,
    id: string,
    existing: BacklogTask | null,
    fields: string[],
  ) => {
    const status = statusFor(original.state, backlog.config);
    if (status === null) {
      plan.actions.push({
        kind: "unmapped-state",
        adaptrace: concept.path,
        state: original.state ?? "",
      });
      return;
    }
    if (leftOut(concept.path, concept.frontmatter)) return;
    // Write both sides from the same view, so the next run sees them in sync:
    // a missing state becomes the default status, and a new task records the
    // created_date that Backlog.md keeps.
    const view: TaskView = {
      ...original,
      state: slug(status),
      fields:
        existing === null && original.fields.created_date === undefined
          ? { ...original.fields, created_date: isoSeconds(now) }
          : original.fields,
    };
    const backlogPath =
      existing?.path ??
      `tasks/${id.toLowerCase()} - ${titleForFilename(view.title)}.md`;
    plan.actions.push(
      existing
        ? { kind: "export", adaptrace: concept.path, id, backlogPath, fields }
        : { kind: "export-new", adaptrace: concept.path, id, backlogPath },
    );
    plan.writes.push({
      side: "backlog",
      path: backlogPath,
      frontmatter: backlogFrontmatter(
        existing?.frontmatter ?? {},
        id,
        view,
        status,
        now,
      ),
      body: view.body,
    });
    plan.writes.push({
      side: "adaptrace",
      path: concept.path,
      frontmatter: adaptraceFrontmatter(
        concept.frontmatter,
        concept.path,
        view,
        id,
        viewHash(view),
        pathsById,
        options.generatedBy,
        now,
        { kind: "record" },
        writtenNullKeys(concept.frontmatterLines),
      ),
      body: concept.body,
    });
  };

  const importFrom = (
    task: BacklogTask,
    view: TaskView,
    path: string,
    base: Frontmatter,
    isNew: boolean,
    fields: string[],
    nulls: ReadonlySet<string> = new Set(),
    // The body there now, for a document that exists.
    bodyBefore = "",
  ) => {
    if (!isNew && leftOut(path, base)) return;
    const frontmatter = adaptraceFrontmatter(
      base,
      path,
      view,
      task.id,
      viewHash(view),
      pathsById,
      options.generatedBy,
      now,
      isNew
        ? { kind: "new", body: `\n${view.body}\n` }
        : {
            kind: "import",
            bodyChanged: bodyText(bodyBefore) !== bodyText(view.body),
            body: `\n${view.body}\n`,
          },
      nulls,
    );
    // A content changed without a record would be taken into the new
    // content_sha256 as if Adaptrace wrote it: as set, an import that
    // changes the content of such a task is left out, --resolve backlog
    // too (ADR-087). One that only takes the content back to what was
    // recorded takes nothing in.
    const concept = isNew ? undefined : bundle.concepts.get(path);
    if (
      concept !== undefined &&
      frontmatter[BASELINE_KEY] !== base[BASELINE_KEY] &&
      (hashDrift(concept) ?? []).length > 0 &&
      (
        hashDrift({
          path,
          frontmatter: { ...frontmatter, [BASELINE_KEY]: base[BASELINE_KEY] },
          body: `\n${view.body}\n`,
        }) ?? []
      ).length > 0
    ) {
      const issue = staleGenerated(bundle, concept);
      if (!leftOutPaths.has(path)) {
        leftOutPaths.add(path);
        plan.errors.push({
          path,
          message: `not imported: it would take a change made without a record into content_sha256; undo that change, or record it, then run sync again${issue === undefined ? "" : `: ${issue.message}`}`,
        });
      }
      return;
    }
    // A change of depends_on alone is recorded as link records it
    // (ADR-096), and refused where link refuses it: a review request, or
    // removing alone, needs a record of the content before, so the change
    // can be told from one made without a record.
    const kind = isNew
      ? undefined
      : importKind(
          base,
          frontmatter,
          path,
          bodyText(bodyBefore) !== bodyText(view.body),
        );
    const draft = concept !== undefined && base.status === "draft";
    if (
      concept !== undefined &&
      (kind === "requested" || kind === "unlinked") &&
      (hashDrift(concept) === null ||
        (kind === "unlinked" && !hasRecord(concept)))
    ) {
      if (!leftOutPaths.has(path)) {
        leftOutPaths.add(path);
        plan.errors.push({
          path,
          message: `not imported: its dependencies changed, which is recorded ${kind === "requested" ? "with a review request" : "as an edit"} as link records it, but it has no record of its content (generated, content_sha256); record it with adaptrace stamp first, then run sync again`,
        });
      }
      return;
    }
    // No v1 hash for content keys outside the simple forms (ADR-091), as
    // the other commands write none: such a task is left out.
    if (
      frontmatter[BASELINE_KEY] !== undefined &&
      (isNew || frontmatter[BASELINE_KEY] !== base[BASELINE_KEY]) &&
      !hashable(serialize(frontmatter, `\n${view.body}\n`, "adaptrace"))
    ) {
      if (!leftOutPaths.has(path)) {
        leftOutPaths.add(path);
        plan.errors.push({
          path,
          message:
            "not imported: its content keys would not be in the simple forms (non-json-content), which content_sha256 is defined for; fix them on either side, then run sync again",
        });
      }
      return;
    }
    plan.actions.push(
      isNew
        ? {
            kind: "import-new",
            adaptrace: path,
            id: task.id,
            backlogPath: task.path,
          }
        : {
            kind: "import",
            adaptrace: path,
            id: task.id,
            backlogPath: task.path,
            fields,
          },
    );
    plan.writes.push({
      side: "adaptrace",
      path,
      frontmatter,
      body: `\n${view.body}\n`,
      ...(kind === undefined ? {} : { kind }),
      ...(draft ? { draft } : {}),
    });
  };

  for (const concept of bundle.concepts.values()) {
    if (!isTask(concept)) continue;
    if (duplicated.has(concept.path)) continue;
    const link = linkInfo(concept);
    if (link === null) {
      const id = exportIds.get(concept.path);
      if (id !== undefined) {
        exportTo(concept, adaptraceView(concept, null, ids), id, null, []);
      } else if (
        direction !== "import" &&
        prefixOk &&
        !leftOutPaths.has(concept.path)
      ) {
        const state = concept.frontmatter.state;
        plan.actions.push({
          kind: "unmapped-state",
          adaptrace: concept.path,
          state: typeof state === "string" ? state : "",
        });
      }
      continue;
    }
    const task = backlog.tasks.get(normalizeId(link.id));
    // Archived in Backlog.md: reported, but not a problem.
    const archivedPath =
      task === undefined
        ? backlog.archived.get(normalizeId(link.id))
        : undefined;
    if (archivedPath !== undefined) {
      plan.actions.push({
        kind: "archived",
        adaptrace: concept.path,
        id: link.id,
        backlogPath: archivedPath,
        changed: viewHash(adaptraceView(concept, link, ids)) !== link.sync,
      });
      continue;
    }
    if (task === undefined) {
      plan.actions.push({
        kind: "missing",
        adaptrace: concept.path,
        id: link.id,
      });
      continue;
    }
    const mine = adaptraceView(concept, link, ids);
    const theirs = backlogView(task);
    const mineHash = viewHash(mine);
    const theirsHash = viewHash(theirs);
    if (mineHash === theirsHash) {
      if (link.sync === mineHash) {
        plan.inSync++;
      } else if (!leftOut(concept.path, concept.frontmatter)) {
        // Same content on both sides but no record of it: just record it.
        plan.actions.push({
          kind: "link",
          adaptrace: concept.path,
          id: task.id,
          backlogPath: task.path,
        });
        plan.writes.push({
          side: "adaptrace",
          path: concept.path,
          frontmatter: adaptraceFrontmatter(
            concept.frontmatter,
            concept.path,
            mine,
            task.id,
            mineHash,
            pathsById,
            options.generatedBy,
            now,
            { kind: "record" },
            writtenNullKeys(concept.frontmatterLines),
          ),
          body: concept.body,
        });
      }
      continue;
    }
    const fields = changedFields(mine, theirs);
    const mineChanged = link.sync !== mineHash;
    const theirsChanged = link.sync !== theirsHash;
    const canExport = direction !== "import";
    const canImport = direction !== "export";
    const pending = (side: "adaptrace" | "backlog") =>
      plan.actions.push({
        kind: "pending",
        adaptrace: concept.path,
        id: task.id,
        backlogPath: task.path,
        side,
        fields,
      });
    if (mineChanged && !theirsChanged) {
      if (canExport) exportTo(concept, mine, task.id, task, fields);
      else pending("adaptrace");
    } else if (theirsChanged && !mineChanged && !canImport) {
      pending("backlog");
    } else if (theirsChanged && !mineChanged) {
      importFrom(
        task,
        theirs,
        concept.path,
        concept.frontmatter,
        false,
        fields,
        writtenNullKeys(concept.frontmatterLines),
        concept.body,
      );
    } else if (
      mineChanged &&
      theirsChanged &&
      sideFor(concept.path, task.id) === "adaptrace" &&
      canExport
    ) {
      exportTo(concept, mine, task.id, task, fields);
    } else if (
      mineChanged &&
      theirsChanged &&
      sideFor(concept.path, task.id) === "backlog" &&
      canImport
    ) {
      importFrom(
        task,
        theirs,
        concept.path,
        concept.frontmatter,
        false,
        fields,
        writtenNullKeys(concept.frontmatterLines),
        concept.body,
      );
    } else if (mineChanged && theirsChanged) {
      plan.actions.push({
        kind: "conflict",
        adaptrace: concept.path,
        id: task.id,
        backlogPath: task.path,
        fields,
      });
    }
  }
  for (const task of imports) {
    const path = pathsById.get(normalizeId(task.id));
    if (path === undefined) continue;
    importFrom(task, backlogView(task), path, {}, true, []);
  }
  leaveOutDependents(plan, leftOutPaths, (p) => bundle.concepts.has(p));
  withSeenWrites(bundle, plan.writes);
  withFirstVersionDependents(bundle, plan, {
    by: options.generatedBy,
    at: isoSeconds(options.now ?? new Date()),
  });
  return plan;
}

// The documents that depend on a task getting its first version in this
// run, with no entry for it, take that version (ADR-102).
function withFirstVersionDependents(
  bundle: Bundle,
  plan: SyncPlan,
  stamp: { by: string; at: string },
): void {
  for (;;) {
    const own = plan.writes.filter((w) => w.side === "adaptrace");
    if (own.length === 0) return;
    const texts = new Map(
      own.map((w) => [
        w.path,
        w.text ?? serialize(w.frontmatter, w.body, "adaptrace"),
      ]),
    );
    const dependents = firstVersionDependents(
      bundle,
      withFiles(
        bundle,
        [...texts].map(([path, text]) => ({ path, text })),
      ),
      [...texts.keys()],
      stamp,
      (p) => texts.get(p) ?? readFileSync(posix.join(bundle.root, p), "utf8"),
    );
    if ("error" in dependents) {
      // The whole record is refused (ADR-102): the tasks that would give
      // the first version are not imported, so a later run gives it.
      const out = new Set(dependents.of);
      for (const p of out) {
        plan.errors.push({
          path: p,
          message: `not imported: ${dependents.error}`,
        });
      }
      plan.writes = plan.writes.filter(
        (w) => w.side !== "adaptrace" || !out.has(w.path),
      );
      plan.actions = plan.actions.filter(
        (a) =>
          !(
            (a.kind === "import" || a.kind === "import-new") &&
            out.has(a.adaptrace)
          ),
      );
      leaveOutDependents(plan, out, (p) => bundle.concepts.has(p));
      // Those tasks had no version, so an entry for one in another write
      // was taken from this run's: it goes with the import.
      for (const w of plan.writes) {
        if (w.side !== "adaptrace") continue;
        const seen = w.frontmatter[SEEN_KEY];
        if (seen === null || typeof seen !== "object" || Array.isArray(seen)) {
          continue;
        }
        // An entry it had before this run stays as it was.
        const had = bundle.concepts.get(w.path)?.frontmatter[SEEN_KEY];
        const was =
          had !== null && typeof had === "object" && !Array.isArray(had)
            ? (had as Record<string, unknown>)
            : {};
        const kept = Object.fromEntries(
          Object.entries(seen).flatMap(([k, v]) =>
            !out.has(k.replace(/^\//, ""))
              ? [[k, v]]
              : Object.hasOwn(was, k)
                ? [[k, was[k]]]
                : [],
          ),
        );
        if (Object.keys(kept).length === 0) delete w.frontmatter[SEEN_KEY];
        else w.frontmatter[SEEN_KEY] = kept;
      }
      continue;
    }
    for (const d of dependents) {
      const write = own.find((w) => w.path === d.path);
      if (write !== undefined) {
        // Written in this run: the entry goes into its frontmatter.
        const parsed = parseDocument(d.text);
        if (parsed.ok && parsed.frontmatter !== null) {
          write.frontmatter[SEEN_KEY] = parsed.frontmatter[SEEN_KEY];
          write.frontmatter.modified = parsed.frontmatter.modified;
        }
        continue;
      }
      const concept = bundle.concepts.get(d.path);
      if (concept === undefined) continue;
      plan.writes.push({
        side: "adaptrace",
        path: d.path,
        frontmatter: concept.frontmatter,
        body: concept.body,
        text: d.text,
      });
      plan.actions.push({
        kind: "first-version",
        adaptrace: d.path,
        of: d.dependency,
      });
    }
    return;
  }
}

// A new task left out takes out the imports that would depend on it
// (ADR-091): they would name a document this run does not write. Today no
// new import is left out (Adaptrace writes any title in the simple forms),
// so this keeps the plan whole if one ever is.
export function leaveOutDependents(
  plan: SyncPlan,
  leftOutPaths: Set<string>,
  exists: (path: string) => boolean,
): void {
  const missing = new Set([...leftOutPaths].filter((p) => !exists(p)));
  for (let more = missing.size > 0; more; ) {
    more = false;
    for (const w of plan.writes) {
      if (w.side !== "adaptrace" || leftOutPaths.has(w.path)) continue;
      const on = strings(w.frontmatter.depends_on).find((t) =>
        missing.has(t.replace(/^\//, "")),
      );
      if (on === undefined) continue;
      leftOutPaths.add(w.path);
      if (!exists(w.path)) missing.add(w.path);
      plan.errors.push({
        path: w.path,
        message: `not imported: it would depend on ${on}, which is not imported in this run; fix that task, then run sync again`,
      });
      more = true;
    }
  }
  if (missing.size === 0) return;
  plan.writes = plan.writes.filter(
    (w) => w.side !== "adaptrace" || !leftOutPaths.has(w.path),
  );
  plan.actions = plan.actions.filter(
    (a) =>
      !(
        (a.kind === "import" || a.kind === "import-new") &&
        leftOutPaths.has(a.adaptrace)
      ),
  );
}

// dependency_versions in each Adaptrace document sync writes (ADR-088), from
// the bundle as these writes leave it, so a new task depending on another
// new one gets its version. sync reviews nothing: a task it imports into
// keeps its entries (but for dependencies it no longer has), as an edit,
// a review request or removing alone keeps them (ADR-096), and a new one
// is taken as written against its dependencies now.
function withSeenWrites(bundle: Bundle, writes: Write[]): void {
  const own = writes.filter((w) => w.side === "adaptrace");
  const after = withFiles(
    bundle,
    own.map((w) => ({
      path: w.path,
      text: serialize(w.frontmatter, w.body, "adaptrace"),
    })),
  );
  for (const w of own) {
    const before = bundle.concepts.get(w.path)?.frontmatter ?? null;
    const next = nextSeen(
      w.frontmatter,
      w.path,
      after,
      seenModeOf(
        before === null ? "created" : (w.kind ?? "edited"),
        before,
        // A draft's new dependencies, as link takes them (ADR-096): those
        // it did not follow under another key before, read from the bundle
        // as the sync leaves it, so a task imported in this run counts.
        w.draft && before !== null
          ? (() => {
              const had = new Set(propagatingTargets(after, before, w.path));
              return propagatingTargets(after, w.frontmatter, w.path).filter(
                (t) => !had.has(t),
              );
            })()
          : [],
      ),
    );
    // In its place, or last, as the other commands add a key.
    if (Object.keys(next).length === 0) delete w.frontmatter[SEEN_KEY];
    else w.frontmatter[SEEN_KEY] = next;
  }
}

export async function applySync(
  plan: SyncPlan,
  bundleRoot: string,
  backlogRoot: string,
): Promise<void> {
  for (const write of plan.writes) {
    const root = write.side === "adaptrace" ? bundleRoot : backlogRoot;
    await Bun.write(
      posix.join(root, write.path),
      write.text ?? serialize(write.frontmatter, write.body, write.side),
    );
  }
}
