// The next command of a refusal (ADR-107), built in one place, so that
// it runs as given: with the bundle it was refused in, and with --no-git
// for a bundle outside git. <you> is what a person decides.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { readConfig } from "../core/config";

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

// migrate on the whole bundle. --no-git is for the first migration of a
// bundle outside git, the one with no adaptrace.yml: a migrated bundle
// refuses it (ADR-085).
export function migrateBundleCommand(root: string): string {
  const noGit = readConfig(root).state === "missing" && !insideRepository(root);
  return `adaptrace migrate ${word(root)}${noGit ? " --no-git" : ""}`;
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

export function stampCommand(root: string, path: string): string {
  return `adaptrace stamp ${word(path)} --by <you> --bundle ${word(root)}`;
}
