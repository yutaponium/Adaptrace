// The next command of a refusal (ADR-107), built in one place, so that
// it runs as given: with the bundle it was refused in, and with --no-git
// for a bundle outside git. <you> is what a person decides.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Bundle } from "../core/bundle";
import { readConfig } from "../core/config";
import { pathTo } from "../core/links";

// Whether a .git (a directory, or a file for a worktree) is at `dir` or
// above it.
export function insideRepository(dir: string): boolean {
  let current = resolve(dir);
  for (;;) {
    if (existsSync(join(current, ".git"))) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

// A word of a shell command, quoted when it needs to be.
export function word(text: string): string {
  return /^[\w@%+=:,./-]+$/.test(text)
    ? text
    : `'${text.replaceAll("'", "'\\''")}'`;
}

// A dependency as an option of link takes it, for the shell: the path of a
// document as it is, and one of no document as the frontmatter has it, encoded.
export function linkOption(bundle: Bundle, key: string, path: string): string {
  return word(
    `${key}=${bundle.concepts.has(path) ? `/${path}` : pathTo(path)}`,
  );
}

// migrate on the whole bundle. --no-git is for a bundle outside git (ADR-085):
// it is told only where there is something to migrate, and not for format 1,
// whose migration does not look at git and refuses it.
export function migrateBundleCommand(root: string): string {
  const config = readConfig(root);
  const asks = !(config.state === "ok" && config.format === 1);
  return `adaptrace migrate ${word(root)}${asks && !insideRepository(root) ? " --no-git" : ""}`;
}

// migrate --reviewed on one document, after a person reviewed it whole.
export function migrateReviewedCommand(root: string, path: string): string {
  return `adaptrace migrate ${word(path)} --reviewed --by <you> --bundle ${word(root)}`;
}

// stamp on one document, recording its content as it is.
// The link --dedupe that leaves a repeated dependency once (ADR-113).
export function dedupeCommand(
  root: string,
  path: string,
  key: string,
  target: string,
): string {
  return `adaptrace link ${word(path)} --dedupe ${word(`${key}=/${target}`)} --by <you> --bundle ${word(root)}`;
}

// What ends a document, and what takes a finalize back.
export function cancelCommand(root: string, path: string): string {
  return `adaptrace set ${word(path)} --set status=deprecated --by <you> --bundle ${word(root)}`;
}
// What fixes the content of a draft: what was decided is asked of a person.
export function finalizeCommand(bundle: Bundle, path: string): string {
  const type = bundle.concepts.get(path)?.frontmatter.type;
  const state = isDecided(type) ? " --decision-state <state>" : "";
  return `adaptrace finalize ${word(path)}${state} --by <you> --bundle ${word(bundle.root)}`;
}
// The types finalized with what was decided (ADR-136).
export const isDecided = (type: unknown): boolean =>
  type === "Decision" || type === "Approval";
export function revokeCommand(root: string, path: string): string {
  return `adaptrace revoke ${word(path)} --reason <why> --by <you> --bundle ${word(root)}`;
}

export function stampCommand(root: string, path: string): string {
  return `adaptrace stamp ${word(path)} --by <you> --bundle ${word(root)}`;
}
