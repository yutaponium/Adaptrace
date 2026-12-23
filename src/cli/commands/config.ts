import { join } from "node:path";
import { why } from "../../checks/refusal";
import { changedSince } from "../../checks/write-check";
import {
  CONFIG_FILE,
  isTimeZoneName,
  planTimezone,
  readConfigFile,
} from "../../core/config";
import { unifiedDiff } from "../../core/diff";
import { replaceFile } from "../../core/write-file";
import { migratedConfig } from "../config-check";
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

// The keys config changes: format is migrate's.
const KEYS = ["timezone"];

// Sets or removes the timezone of adaptrace.yml (ADR-118). A preview
// without --write.
export async function runConfig({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  const sets = (values.set ?? []).map((s) => s.trim());
  const unsets = (values.unset ?? []).map((k) => k.trim());
  if (sets.length + unsets.length !== 1) {
    throw new UsageError(
      "config takes one --set timezone=<name> or --unset timezone",
    );
  }
  const [given] = sets;
  const key =
    given === undefined ? unsets[0] : given.slice(0, given.indexOf("="));
  if (given !== undefined && !given.includes("=")) {
    throw new UsageError(`--set takes <key>=<value>, not '${given}'`);
  }
  if (key === undefined || !KEYS.includes(key.trim())) {
    throw new UsageError(
      `config changes only ${KEYS.join(", ")}, not '${key ?? ""}' (format is written by adaptrace migrate)`,
    );
  }
  const value =
    given === undefined ? null : given.slice(given.indexOf("=") + 1).trim();
  if (value !== null && !isTimeZoneName(value)) {
    throw new UsageError(
      `timezone takes the IANA name of a time zone, such as Asia/Tokyo or UTC, not '${value}'`,
    );
  }
  const root = bundleDir ?? DEFAULT_BUNDLE;
  if (!(await isDirectory(root))) {
    throw new UsageError(`bundle directory '${root}' not found`);
  }
  // The settings checked from the text the change is made to.
  const read = readConfigFile(root);
  migratedConfig(root, read.config);
  const full = join(root, CONFIG_FILE);
  const before = read.text ?? "";
  const plan = planTimezone(before, value);
  if ("error" in plan) {
    throw failure({ ...why("invalid-config"), error: plan.error });
  }
  const write = values.write === true && plan.changed;
  if (write) {
    const changed = await changedSince(
      root,
      [CONFIG_FILE],
      new Map([[CONFIG_FILE, before]]),
    );
    if (changed.length > 0) throw changedRefusal(changed);
    await replaceFile(full, before, plan.text);
  }
  const diff = unifiedDiff(before, plan.text, CONFIG_FILE);
  const result = {
    path: CONFIG_FILE,
    key: "timezone",
    before: plan.before,
    after: plan.after,
    changed: plan.changed,
    diff,
    written: write,
  };
  if (format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const state = !plan.changed
      ? "already so; nothing to write"
      : write
        ? "written"
        : "preview: add --write to write it";
    console.log(
      `${CONFIG_FILE}  timezone: ${plan.before ?? "(none)"} -> ${plan.after ?? "(none)"}  (${state})${diff === "" ? "" : `\n${diff.replace(/\n$/, "")}`}`,
    );
  }
  return 0;
}

export const configCommand: Command = {
  name: "config",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "set", "unset", "write"],
  run: runConfig,
};
