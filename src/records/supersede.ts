// supersede (ADR-053) wrote a replacement by itself. In format 3 a document
// replaces another when its supersedes is finalized (ADR-134), so the command
// is refused, with what to do instead for each thing it was used for (ADR-138):
// a finalized document is replaced by finalizing a new one, one kept up to date
// is edited, and a mere change of name is no replacement.
import { judge } from "../checks/actions";
import { linkOption, word } from "../checks/next-command";
import { type Failure, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { lifecycle, phaseOf } from "../core/lifecycle";
import { pathTo } from "../core/links";

const RENAME =
  "To change only its name or its date, replace nothing: moving a document comes with a later version of Adaptrace";

// Of the old document alone. Whether a draft may replace it is not foretold:
// link, new and finalize each tell what is in the way, and what to do.
export function refuseSupersede(bundle: Bundle, oldPath: string): Failure {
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
  const type = String(bundle.concepts.get(oldPath)?.frontmatter.type);
  const by = `--by <you> --bundle ${word(bundle.root)}`;
  const link = `adaptrace link <draft> --add ${linkOption(bundle, "supersedes", oldPath)} ${by}`;
  const made = `adaptrace new <path> --type ${word(type)} --title <title> --set ${word(`supersedes=${pathTo(oldPath)}`)} --body-file <file> ${by}`;
  return {
    ...why("phase-not-allowed", oldPath, null),
    error: `${oldPath}: supersede no longer replaces a document; it is replaced when a draft that names it in supersedes is finalized: name it in a draft with ${link}, or make one with ${made}, then, once its text says what is to hold from now on, as it cannot change after, finalize the draft with adaptrace finalize, which shows first what that does. ${RENAME}`,
  };
}
