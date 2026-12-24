import { unrecorded } from "../../analysis/unrecorded";
import { formatUnrecorded, unrecordedToJson } from "../../output";
import {
  type Command,
  type Context,
  failure,
  isDirectory,
  openBundle,
  pickFormat,
  UsageError,
} from "../shared";

// The files no document names (specs/002-unrecorded-files): exits 0 with
// the list, whatever it holds; 1 only when what to leave out cannot be
// read (FR-005a).
export async function runUnrecorded({
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (values.root !== undefined && !(await isDirectory(values.root))) {
    throw new UsageError(`--root '${values.root}' is not a directory`);
  }
  const bundle = await openBundle(bundleDir, true);
  const result = unrecorded(bundle, values.root);
  if ("error" in result) throw failure(result);
  console.log(
    format === "json"
      ? JSON.stringify(unrecordedToJson(result), null, 2)
      : formatUnrecorded(result),
  );
  return 0;
}

export const unrecordedCommand: Command = {
  name: "unrecorded",
  takesDocument: false,
  extraPositionals: 0,
  options: ["format", "root"],
  run: runUnrecorded,
};
