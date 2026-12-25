// Who agreed to what a document records, when, and the document that shows it:
// the same for decide and finalize (ADR-136, ADR-138). Nothing is guessed, and
// what is not given is left out.
import { type Failure, usageError, why } from "../checks/refusal";
import type { Bundle } from "../core/bundle";
import { bundleTimeZone } from "../core/config";
import { findConcept } from "../core/impact";
import { pathTo } from "../core/links";
import { isNullText } from "../core/schema";
import { wrongTime } from "../core/stamps";
import { realDay, zonedDate } from "../core/time";

export interface AgreementOptions {
  agreedBy?: string;
  // A day, or a date and time with a UTC offset.
  agreedAt?: string;
  // A document of the bundle that shows the decision, such as the minutes.
  basis?: string;
}

export interface Agreement {
  agreed_by?: string;
  agreed_at?: string;
  basis?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Why `at` is no time an agreement was made at, or null. It is not after the
// time of the record, `recorded` (when not given, now, with the clock
// difference wrongTime allows).
function wrongAgreedAt(
  at: string,
  timeZone: string | undefined,
  recorded: string | undefined,
) {
  const day = DAY.test(at);
  if (!day) {
    const wrong = wrongTime(at, "--agreed-at");
    if (wrong !== null) return wrong.replace("must be", "must be a day, or");
  } else if (!realDay(at)) return `--agreed-at ${at} is no day of the calendar`;
  if (recorded === undefined) {
    const today = zonedDate(timeZone, new Date());
    return day && at > today
      ? `--agreed-at ${at} is in the future: today is ${today} in ${timeZone ?? "the time zone of this machine"}; give a date and time with a UTC offset for another zone`
      : null;
  }
  // The day as written in --at counts too: it may be of another zone.
  const late = day
    ? at > recorded.slice(0, 10) && at > zonedDate(timeZone, new Date(recorded))
    : Date.parse(at) > Date.parse(recorded);
  return late
    ? `--agreed-at ${at} is after the record (--at ${recorded})`
    : null;
}

// What is wrong with the values as they were given, or null: told before
// anything of the document (ADR-095). `recorded` is the time of the record,
// when one was given.
export function wrongAgreement(
  bundle: Bundle,
  { agreedBy, agreedAt, basis }: AgreementOptions,
  recorded: string | undefined,
): Failure | null {
  if (agreedBy !== undefined && isNullText(agreedBy.trim() || "null")) {
    return usageError(
      "--agreed-by takes who decided; leave it out when that is not known",
    );
  }
  if (agreedAt !== undefined) {
    const wrong = wrongAgreedAt(
      agreedAt.trim(),
      bundleTimeZone(bundle.root),
      recorded,
    );
    if (wrong !== null) return usageError(wrong);
  }
  return basis?.trim() === "" ? usageError("--basis must not be empty") : null;
}

// The agreement as it is written in `path`, a `what`.
export function agreementOf(
  bundle: Bundle,
  path: string,
  options: AgreementOptions,
  what: string,
): Agreement | Failure {
  const agreedBy = options.agreedBy?.trim();
  const agreedAt = options.agreedAt?.trim();
  let basis: string | undefined;
  if (options.basis !== undefined) {
    const found = findConcept(bundle, options.basis.trim());
    if (found === null) {
      return {
        ...why("not-in-bundle", path, null),
        error: `${options.basis} (--basis) is not a document in the bundle; name the document that shows the decision`,
      };
    }
    if (found === path) {
      return usageError(
        `--basis is the document that shows the decision, not the ${what} itself`,
      );
    }
    basis = pathTo(found);
  }
  return {
    ...(agreedBy === undefined ? {} : { agreed_by: agreedBy }),
    ...(agreedAt === undefined ? {} : { agreed_at: agreedAt }),
    ...(basis === undefined ? {} : { basis }),
  };
}
