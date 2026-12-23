// What migrate asks of git before it changes anything.
import { insideRepository } from "../../checks/next-command";
import { type Failure, why } from "../../checks/refusal";
import type { Bundle } from "../../core/bundle";
import { git } from "../../core/history";

// Whether git can date and check the whole bundle (ADR-082): a full
// clone with a commit, and the bundle committed, so every document is the
// one its last commit holds. Anything else is refused before a change, so
// a migration is done whole or not at all. Outside git, inGit is false.
// Without history, for a migration that reads no date from git, a shallow
// clone will do.
export function gitReady(
  bundle: Bundle,
  { history }: { history: boolean },
): { inGit: boolean } | Failure {
  const root = bundle.root;
  if (git(root, ["rev-parse", "--git-dir"]) === null) {
    // A .git above that git cannot read (another owner, a broken gitdir,
    // no git installed) is no outside of git.
    if (insideRepository(root)) {
      return {
        ...why("git-failed", null, null),
        error:
          "git cannot read the repository the bundle is in; run git status there to see why",
      };
    }
    return { inGit: false };
  }
  if (git(root, ["rev-parse", "-q", "--verify", "HEAD"]) === null) {
    return {
      ...why("no-commit", null, null),
      error:
        "the git repository has no commit yet: commit the bundle, then run adaptrace migrate",
    };
  }
  if (
    history &&
    git(root, ["rev-parse", "--is-shallow-repository"])?.trim() === "true"
  ) {
    return {
      ...why("shallow-clone", null, null),
      error:
        "a shallow clone, whose commit dates are not each file's own: fetch the whole history with git fetch --unshallow, then run adaptrace migrate",
    };
  }
  const status = git(root, [
    "status",
    "--porcelain",
    "-z",
    "--untracked-files=all",
    "--",
    ".",
  ]);
  if (status === null) {
    return {
      ...why("git-failed", null, null),
      error: "git status failed in the bundle; run it to see why",
    };
  }
  if (status.trim() !== "") {
    // -z: paths as they are, not quoted. A rename or copy gives its
    // source as the next entry, without a status.
    const entries = status.split("\0");
    const files: string[] = [];
    for (let n = 0; n < entries.length; n++) {
      const e = entries[n] ?? "";
      if (e.length <= 3) continue;
      files.push(e.slice(3));
      if (/^[RC]/.test(e)) n++;
    }
    return {
      ...why("uncommitted-changes", null, null),
      error: `the bundle has changes not committed (${files.slice(0, 5).join(", ")}${files.length > 5 ? ", ..." : ""}): commit or stash them, then run adaptrace migrate, so the migration is a change of its own`,
    };
  }
  // A document git ignores has no commit, whatever records it has: git
  // vouches for none of it.
  const ignored = git(root, [
    "ls-files",
    "-z",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--",
    ".",
  ]);
  if (ignored === null) {
    return {
      ...why("git-failed", null, null),
      error: "git ls-files failed in the bundle; run it to see why",
    };
  }
  const outside = ignored
    .split("\0")
    .filter(
      (p) => bundle.concepts.has(p) || bundle.invalid.some((e) => e.path === p),
    );
  if (outside.length > 0) {
    return {
      ...why("ignored-files", null, null),
      error: `these documents are in files git ignores: ${outside.join(", ")}; commit them, or move them out of the bundle, then run adaptrace migrate`,
    };
  }
  return { inGit: true };
}
