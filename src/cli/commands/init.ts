import { stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { bundleTimeZone, isTimeZoneName } from "../../core/config";
import { zonedDate } from "../../core/time";
import { init } from "../../records/init";
import {
  type Command,
  type Context,
  DEFAULT_BUNDLE,
  UsageError,
} from "../shared";

export async function runInit({ bundleDir, values }: Context): Promise<number> {
  const root = bundleDir ?? DEFAULT_BUNDLE;
  const info = await stat(root).catch(() => null);
  if (info !== null && !info.isDirectory()) {
    throw new UsageError(`'${root}' is not a directory`);
  }
  // The machine's time zone goes into a new adaptrace.yml (ADR-112); the
  // log.md heading follows the bundle's own when it has one.
  const machine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timezone =
    typeof machine === "string" && isTimeZoneName(machine)
      ? machine
      : undefined;
  const result = await init(root, {
    title: values.title ?? basename(resolve(".")),
    today: zonedDate(bundleTimeZone(root) ?? timezone, new Date()),
    timezone,
  });
  for (const p of result.created) console.log(`created ${join(root, p)}`);
  for (const p of result.skipped) console.log(`exists  ${join(root, p)}`);
  if (result.unmigrated) {
    console.log(
      `not created ${join(root, "adaptrace.yml")}: the bundle was there already; run adaptrace migrate to bring it to the data format of this version`,
    );
  }
  return 0;
}

export const initCommand: Command = {
  name: "init",
  takesDocument: false,
  extraPositionals: 0,
  options: ["title"],
  run: runInit,
};
