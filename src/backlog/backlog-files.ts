// Backlog.md as files (ADR-002, ADR-011): its config.yml and its task
// files, read into the shapes sync and board compare.
import { readdir, readFile } from "node:fs/promises";
import { posix } from "node:path";
import { type Frontmatter, parseDocument } from "../core/frontmatter";
import { DONE_STATES, type FinishedStates } from "../core/schema";

// Backlog.md keys that map onto Adaptrace keys. Every other Backlog.md key is
// carried in the Adaptrace frontmatter under backlog.fields.
export const MAPPED_KEYS = new Set([
  "id",
  "title",
  "status",
  "labels",
  "dependencies",
  "updated_date",
]);

const TASK_DIRS = ["tasks", "completed"];
// Not synced, but their IDs are taken.
const RESERVED_DIRS = ["drafts", "archive/tasks", "archive/drafts"];
// A Backlog.md id becomes part of a file name, so it must be a plain name.
export const SAFE_ID = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;

export interface BacklogConfig {
  statuses: string[];
  defaultStatus: string;
  prefix: string;
  // false when the statuses are the defaults, not read from config.yml.
  statusesRead?: boolean;
}

export interface BacklogTask {
  // Path relative to the Backlog.md directory, e.g. "tasks/back-1 - X.md".
  path: string;
  id: string;
  frontmatter: Frontmatter;
  body: string;
}

export interface Backlog {
  root: string;
  config: BacklogConfig;
  tasks: Map<string, BacklogTask>; // by normalized id
  // Normalized ids in drafts and archives, which new ids must not reuse.
  reservedIds: Set<string>;
  // Archived tasks (archive/tasks, archive/drafts): normalized id -> path.
  archived: Map<string, string>;
  errors: { path: string; message: string }[];
  // What each task file held when it was read, so that sync can check
  // nothing changed before it writes (ADR-105).
  texts: Map<string, string>;
}

// The fields both sides share, in one comparable shape. A task is in sync
// when both sides produce the same view.
export interface TaskView {
  title: string;
  state: string | null;
  tags: string[];
  dependencies: string[]; // Backlog.md IDs, normalized
  body: string;
  fields: Record<string, unknown>;
}

export function normalizeId(id: string): string {
  return id.trim().toUpperCase();
}

// "In Progress" -> "in_progress". Used to map Backlog.md statuses to state.
export function slug(status: string): string {
  return status
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
}

// The state values that mean finished (ADR-063, ADR-073, ADR-074): the
// ones given with --done, or the defaults. For Tasks, the Backlog.md
// statuses in config.yml change them: the ones before the last are taken
// out, with --done too, and the last is added, both as sync writes it and
// as config.yml names it. When the last converts to nothing (only
// symbols), the statuses are not used. The default statuses (no
// config.yml) change nothing.
export function finishedStates(
  given: readonly string[] | undefined,
  config?: BacklogConfig,
): FinishedStates {
  const all = [...(given ?? DONE_STATES)];
  const names =
    config !== undefined && config.statusesRead !== false
      ? config.statuses
      : [];
  const lastName = names.at(-1) ?? "";
  const last = slug(lastName);
  // A last status that converts to nothing matches no state: the
  // statuses are not used at all.
  if (last === "") return { all, tasks: all };
  // A middle status that converts to nothing matches no state either, so it
  // takes nothing out (not a given value that is only symbols).
  const middle = new Set(
    names
      .slice(0, -1)
      .map(slug)
      .filter((s) => s !== ""),
  );
  const tasks = all.filter((d) => !middle.has(slug(d)));
  // Compared as isDoneState compares, without case or surrounding spaces.
  for (const v of [last, lastName.trim()]) {
    if (!tasks.some((d) => d.trim().toLowerCase() === v.toLowerCase())) {
      tasks.push(v);
    }
  }
  return { all, tasks };
}

// loadBacklogConfig for the commands that only read the statuses (stale,
// coverage, board, estimate): a config.yml that cannot be read is warned
// about and left out, so a stray backlog directory does not stop them.
export async function readBacklogConfig(
  root: string,
  warn: (message: string) => void,
): Promise<BacklogConfig | undefined> {
  try {
    // loadBacklogConfig takes a config.yml it cannot read for a missing
    // one; only a missing one is quiet here.
    await readFile(posix.join(root, "config.yml"), "utf8").catch(
      (e: { code?: string }) => {
        if (e.code !== "ENOENT") throw e;
      },
    );
    return await loadBacklogConfig(root);
  } catch (e) {
    warn(
      `${posix.join(root, "config.yml")} could not be read, so its statuses are not used: ${e instanceof Error ? e.message : String(e)}`,
    );
    return undefined;
  }
}

export function strings(value: unknown): string[] {
  if (typeof value === "string") return value === "" ? [] : [value];
  return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
}

export function normalizeBody(body: string): string {
  return body.replace(/^\n+/, "").replace(/\s+$/, "");
}

// The config Backlog.md uses when there is no config.yml.
export function defaultBacklogConfig(): BacklogConfig {
  return {
    statuses: ["To Do", "In Progress", "Done"],
    defaultStatus: "To Do",
    prefix: "task",
    statusesRead: false,
  };
}

async function loadBacklogConfig(root: string): Promise<BacklogConfig> {
  const config = defaultBacklogConfig();
  const text = await readFile(posix.join(root, "config.yml"), "utf8").catch(
    () => null,
  );
  if (text !== null) {
    const raw = (Bun.YAML.parse(text) ?? {}) as Record<string, unknown>;
    const statuses = strings(raw.statuses);
    if (statuses.length > 0) {
      config.statuses = statuses;
      config.statusesRead = true;
    }
    if (typeof raw.default_status === "string") {
      config.defaultStatus = raw.default_status;
    }
    if (typeof raw.task_prefix === "string") config.prefix = raw.task_prefix;
  }
  return config;
}

export async function loadBacklog(root: string): Promise<Backlog> {
  const config = await loadBacklogConfig(root);
  const backlog: Backlog = {
    root,
    config,
    tasks: new Map(),
    reservedIds: new Set(),
    archived: new Map(),
    errors: [],
    texts: new Map(),
  };
  // A task in drafts/ is not archived, even if an archived copy is left.
  const drafts = new Set<string>();
  for (const dir of RESERVED_DIRS) {
    const names = await readdir(posix.join(root, dir)).catch(() => []);
    for (const name of names.sort()) {
      if (!name.endsWith(".md")) continue;
      const parsed = parseDocument(
        await readFile(posix.join(root, dir, name), "utf8"),
      );
      const id = parsed.ok ? parsed.frontmatter?.id : undefined;
      if (typeof id !== "string") continue;
      backlog.reservedIds.add(normalizeId(id));
      const key = normalizeId(id);
      if (dir === "drafts") drafts.add(key);
      else if (!backlog.archived.has(key)) {
        backlog.archived.set(key, `${dir}/${name}`);
      }
    }
  }
  for (const key of drafts) backlog.archived.delete(key);
  for (const dir of TASK_DIRS) {
    const names = await readdir(posix.join(root, dir)).catch(() => []);
    for (const name of names.sort()) {
      if (!name.endsWith(".md") || name.toLowerCase() === "readme.md") continue;
      const path = `${dir}/${name}`;
      const text = await readFile(posix.join(root, path), "utf8");
      backlog.texts.set(path, text);
      const parsed = parseDocument(text);
      if (!parsed.ok || parsed.frontmatter === null) {
        backlog.errors.push({
          path,
          message: parsed.ok ? "missing frontmatter" : parsed.error,
        });
        continue;
      }
      const id = parsed.frontmatter.id;
      if (typeof id !== "string" || id.trim() === "") {
        backlog.errors.push({ path, message: "missing 'id'" });
        continue;
      }
      if (!SAFE_ID.test(id.trim())) {
        backlog.errors.push({
          path,
          message: `id '${id}' must be letters, digits, '.', '_' or '-'`,
        });
        continue;
      }
      const key = normalizeId(id);
      if (backlog.tasks.has(key)) {
        backlog.errors.push({ path, message: `duplicate id '${id}'` });
        continue;
      }
      backlog.tasks.set(key, {
        path,
        id,
        frontmatter: parsed.frontmatter,
        body: parsed.body,
      });
    }
  }
  return backlog;
}
