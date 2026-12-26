// supersede (ADR-053) wrote a replacement by itself. In format 3 a document
// replaces another when its supersedes is finalized (ADR-134), so the command
// is refused, with what to do instead for each thing it was used for (ADR-138):
// a finalized document is replaced by finalizing a new one, one kept up to date
// is edited, and a mere change of name is no replacement.
import { judge, judgeNow } from "../checks/actions";
import { finalizeCommand, linkOption, word } from "../checks/next-command";
import { type Failure, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { lifecycle, phaseOf, targetsOf } from "../core/lifecycle";
import { pathTo } from "../core/links";

const RENAME =
  "To change only its name or its date, replace nothing: moving a document comes with a later version of Adaptrace";

export function refuseSupersede(
  bundle: Bundle,
  oldPath: string,
  newPath: string,
): Failure {
  const lc = lifecycle(bundle);
  const is = phaseOf(lc, oldPath);
  const refused = judge(lc, oldPath, "supersede-target").refusal;
  if (refused !== undefined) {
    const kept = is.ok && is.class === "living";
    return {
      // What cannot be told of a document is to be fixed first.
      ...why(
        is.ok ? "phase-not-allowed" : is.problem.code,
        oldPath,
        refused.command,
      ),
      error: kept ? `${refused.message}. ${RENAME}` : refused.message,
    };
  }
  // The next version replaces a version, and snapshot, which makes one, is not
  // there yet.
  if (lc.facts.get(oldPath)?.version) {
    return {
      ...why("phase-ask-person", oldPath, null),
      error: `${oldPath}: is a version, which only the next version replaces, made with snapshot, which comes with a later version of Adaptrace; to change a part of it now, finalize a new document that names it in amends, with adaptrace finalize`,
    };
  }
  const { command, how } = byFinalize(bundle, oldPath, newPath);
  return {
    ...why("phase-not-allowed", oldPath, command),
    error: `${oldPath}: supersede no longer replaces a document; it is replaced when a new document that names it in supersedes is finalized: ${how}. ${RENAME}`,
  };
}

// The commands that replace `old`, by `path` where it is a draft that may.
function byFinalize(
  bundle: Bundle,
  old: string,
  path: string,
): { command: string | null; how: string } {
  const lc = lifecycle(bundle);
  const concept = bundle.concepts.get(path);
  const finalize = finalizeCommand(bundle, path);
  const may = judgeNow(lc, path, "finalize").verdict !== "refused";
  const named =
    concept !== undefined &&
    targetsOf(bundle, concept, "supersedes").includes(old);
  // What it amends would be retired with `old`, and it with that.
  const [amends] =
    concept === undefined ? [] : targetsOf(bundle, concept, "amends");
  const chain = new Set<string>();
  for (let at = amends; at !== undefined && !chain.has(at); ) {
    chain.add(at);
    at = lc.facts.get(at)?.amends ?? undefined;
  }
  const remove =
    amends !== undefined && chain.has(old)
      ? [`--remove ${linkOption(bundle, "amends", amends)}`]
      : [];
  if (may && named && remove.length === 0) {
    return { command: finalize, how: `${path} names it, so run ${finalize}` };
  }
  const add = judge(lc, path, "link-add", { key: "supersedes", target: old });
  if (may && (named ? remove.length > 0 : add.verdict !== "refused")) {
    const link = [
      `adaptrace link ${word(path)}`,
      ...(named ? [] : [`--add ${linkOption(bundle, "supersedes", old)}`]),
      ...remove,
      `--by <you> --bundle ${word(bundle.root)}`,
    ].join(" ");
    return { command: link, how: `run ${link}, then ${finalize}` };
  }
  const type = String(bundle.concepts.get(old)?.frontmatter.type);
  const made = `adaptrace new <path> --type ${word(type)} --title <title> --set ${word(`supersedes=${pathTo(old)}`)} --by <you> --bundle ${word(bundle.root)}`;
  return {
    command: null,
    how: `${path} cannot be that document, so make one with ${made}, then finalize it with adaptrace finalize`,
  };
}
