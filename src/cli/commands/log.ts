import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CONFIG_FILE, FORMAT, isTimeZoneName, readConfig } from "../../config";
import { LOG_FILE, LOG_LABEL, planLog } from "../../log";
import { migrateBundleCommand } from "../../next-command";
import { why } from "../../refusal";
import { zonedDate } from "../../stamps";
import { changedSince, createNew } from "../../write-check";
import {
  type Command,
  type Context,
  changedRefusal,
  DEFAULT_BUNDLE,
  failure,
  isDirectory,
  pickFormat,
  UsageError,
} from "../shared";

// Adds a line to log.md under today's heading (ADR-116). A preview
// without --write.
export async function runLog({ bundleDir, values }: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const label = values.label;
  const message = values.message?.trim();
  if (label === undefined || message === undefined) {
    throw new UsageError("log needs --label and --message");
  }
  if (!LOG_LABEL.test(label)) {
    throw new UsageError(
      `--label takes one word of letters, such as Creation or Update, not '${label}'`,
    );
  }
  if (message === "" || /[\r\n]/.test(message)) {
    throw new UsageError("--message takes one line of text that is not empty");
  }
  const given = values.timezone;
  if (given !== undefined && !isTimeZoneName(given)) {
    throw new UsageError(
      `--timezone takes the IANA name of a time zone, such as Asia/Tokyo or UTC, not '${given}'`,
    );
  }
  const root = bundleDir ?? DEFAULT_BUNDLE;
  if (!(await isDirectory(root))) {
    throw new UsageError(`bundle directory '${root}' not found`);
  }
  // As the commands that write documents: not in a bundle not migrated.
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
  if (config.state === "missing" || config.format < FORMAT) {
    const command = migrateBundleCommand(root);
    throw failure({
      ...why(
        config.state === "missing" ? "no-config" : "older-format",
        null,
        command,
      ),
      error: `${root} is not migrated to this version yet: run ${command}`,
    });
  }
  const timezone = given ?? config.timezone;
  if (timezone === undefined) {
    throw failure({
      ...why("no-timezone"),
      error: `${CONFIG_FILE} in ${root} has no timezone: ask the person for their time zone and give it with --timezone, such as --timezone Asia/Tokyo; timezone in ${CONFIG_FILE} settles it for later`,
    });
  }
  const date = zonedDate(timezone, new Date());
  const full = join(root, LOG_FILE);
  const before = await readFile(full, "utf8").catch(
    (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") return null;
      throw new UsageError(`cannot read ${LOG_FILE}: ${e.message}`);
    },
  );
  const plan = planLog(before, date, label, message);
  const write = values.write === true && !plan.duplicate;
  if (write) {
    const baseline = new Map<string, string>();
    if (before !== null) baseline.set(LOG_FILE, before);
    const changed = await changedSince(root, [LOG_FILE], baseline);
    if (changed.length > 0) throw changedRefusal(changed);
    if (before === null) {
      if ((await createNew(full, plan.text)) === "exists") {
        throw changedRefusal([LOG_FILE]);
      }
    } else {
      await writeFile(full, plan.text);
    }
  }
  const result = {
    path: LOG_FILE,
    date,
    line: plan.line,
    newFile: plan.newFile,
    newHeading: plan.newHeading,
    duplicate: plan.duplicate,
    written: write,
  };
  if (format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const state = plan.duplicate
      ? "already there"
      : write
        ? "written"
        : "preview: add --write to write it";
    const where = plan.newHeading ? `new heading ## ${date}` : `## ${date}`;
    console.log(`${LOG_FILE}  ${where}  (${state})\n${plan.line}`);
  }
  return 0;
}

export const logCommand: Command = {
  name: "log",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "timezone", "write", "label", "message"],
  run: runLog,
};
