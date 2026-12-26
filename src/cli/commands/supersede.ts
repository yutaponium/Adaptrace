import { findConcept } from "../../core/impact";
import { refuseSupersede } from "../../records/supersede";
import {
  type Command,
  type Context,
  failure,
  openBundle,
  pickFormat,
  UsageError,
} from "../shared";

export async function runSupersede({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  pickFormat(values.format, ["text", "json"]);
  const newArg = rest[0];
  if (dir === undefined || newArg === undefined) {
    throw new UsageError("supersede needs the old and the new document");
  }
  const bundle = await openBundle(bundleDir);
  const [oldPath = dir, newPath = newArg] = [dir, newArg].map((arg) => {
    const path = findConcept(bundle, arg);
    if (path === null) {
      throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
    }
    return path;
  });
  throw failure(refuseSupersede(bundle, oldPath, newPath));
}

export const supersedeCommand: Command = {
  name: "supersede",
  takesDocument: true,
  extraPositionals: 1,
  options: ["format", "at", "write", "by"],
  run: runSupersede,
};
