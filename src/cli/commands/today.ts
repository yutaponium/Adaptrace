import { CONFIG_FILE, isTimeZoneName, readConfig } from "../../config";
import { why } from "../../refusal";
import { zonedSeconds, zoneOffset } from "../../stamps";
import {
  type Command,
  type Context,
  DEFAULT_BUNDLE,
  failure,
  isDirectory,
  pickFormat,
  UsageError,
} from "../shared";

// Today's date in the bundle's time zone, or in the one given (ADR-114):
// the date the skills use for log.md headings and due dates, worked out
// as the CLI writes its times, so the two never disagree.
export async function runToday({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const given = values.timezone;
  let timezone: string;
  let source: "--timezone" | typeof CONFIG_FILE;
  if (given !== undefined) {
    if (!isTimeZoneName(given)) {
      throw new UsageError(
        `--timezone takes the IANA name of a time zone, such as Asia/Tokyo or UTC, not '${given}'`,
      );
    }
    timezone = given;
    source = "--timezone";
  } else {
    const root = bundleDir ?? DEFAULT_BUNDLE;
    if (!(await isDirectory(root))) {
      throw new UsageError(`bundle directory '${root}' not found`);
    }
    const config = readConfig(root);
    if (config.state === "invalid") {
      throw failure({
        ...why("invalid-config"),
        error: `${config.message}; fix it by hand`,
      });
    }
    if (config.state === "newer") {
      throw failure({
        ...why("newer-format"),
        error: `${CONFIG_FILE} in ${root} is of a newer data format (${config.format}); update Adaptrace`,
      });
    }
    // today writes nothing: a bundle not migrated yet (no adaptrace.yml)
    // is no reason to migrate it, only to tell the time zone.
    if (config.state === "missing" || config.timezone === undefined) {
      const ask =
        "ask the person for their time zone and give it with --timezone, such as --timezone Asia/Tokyo";
      throw failure({
        ...why("no-timezone"),
        // Only a bundle with adaptrace.yml takes timezone there: one
        // without it gets the file from adaptrace migrate.
        error:
          config.state === "missing"
            ? `${root} has no ${CONFIG_FILE}, so no timezone: ${ask}`
            : `${CONFIG_FILE} in ${root} has no timezone: ${ask}; timezone in ${CONFIG_FILE} settles it for later`,
      });
    }
    timezone = config.timezone;
    source = CONFIG_FILE;
  }
  const now = Date.now();
  const at = zonedSeconds(timezone, now);
  const date = at.slice(0, 10);
  const offset = timezone === "UTC" ? "Z" : (zoneOffset(timezone, now) ?? "Z");
  console.log(
    format === "json"
      ? JSON.stringify({ date, timezone, offset, source }, null, 2)
      : date,
  );
  return 0;
}

export const todayCommand: Command = {
  name: "today",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "timezone"],
  run: runToday,
};
