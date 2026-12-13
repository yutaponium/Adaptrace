// Before a command writes the files it planned, each must still hold what
// it held when the plan was made (ADR-105): a file read then must have the
// same content, and a file to create must still be missing. Otherwise the
// write would erase a change made in between, by another command or by
// hand. Content is compared, not dates. A change in the short time between
// this check and the write is not caught: no lock is taken, as editors do
// not honour one.
import { readFile } from "node:fs/promises";
import { posix } from "node:path";

// The paths, of those given, whose content is no longer what `baseline`
// holds for them; a path missing from `baseline` is one to create, and is
// listed if it exists now.
export async function changedSince(
  root: string,
  paths: readonly string[],
  baseline: ReadonlyMap<string, string>,
): Promise<string[]> {
  const changed: string[] = [];
  for (const path of paths) {
    const now = await readFile(posix.join(root, path), "utf8").catch(
      (e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? null : undefined),
    );
    const was = baseline.get(path) ?? null;
    if (now === undefined || now !== was) changed.push(path);
  }
  return changed;
}

export function changedMessage(paths: readonly string[]): string {
  return `${paths.join(", ")} changed after it was read, so nothing was written; run the command again (ADR-105)`;
}
