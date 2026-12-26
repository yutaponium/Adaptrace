import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import {
  effectLines,
  type RevokeResult,
  revokeToJson,
  settledTail,
  writeState,
} from "../../output";
import { planRevoke } from "../../records/revoke";
import {
  atOption,
  type Command,
  type Context,
  expectedSha256,
  failure,
  openBundle,
  pickFormat,
  printSettled,
  readerFor,
  requiredBy,
  settle,
  UsageError,
} from "../shared";

export async function runRevoke({
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) throw new UsageError("revoke needs a document");
  const by = requiredBy(values.by, "revoke needs --by: who records it");
  if (values.reason === undefined) {
    throw new UsageError(
      "revoke needs --reason: why the finalize is taken back, in one line",
    );
  }
  const expected = expectedSha256(values);
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const change = planRevoke(
    bundle,
    path,
    readerFor(bundle.root),
    { by, at },
    { reason: values.reason, given: values.at !== undefined },
  );
  if ("error" in change) throw failure(change);
  const write = values.write ?? false;
  const settled = await settle(bundle, change, {
    write,
    expected,
    shown: change.others,
  });
  const result = { change, ...settled.result };
  return printSettled(
    settled,
    format === "json" ? revokeToJson(result) : formatRevoke(result, write),
  );
}

function formatRevoke(result: RevokeResult, write: boolean): string {
  const { change, written, errors } = result;
  const { path, revoked } = change;
  const done = written.includes(path);
  return [
    `${path}  revoked  (${writeState(done ? 1 : 0, 1, write, errors)})`,
    "",
    `  reason       ${revoked.reason}`,
    ...effectLines(change.effects),
    ...change.named.map((p) => `  named by     ${p}`),
    ...change.confirm.map((what) => `  confirm      ${what}`),
    "",
    ...settledTail(result, "revoked"),
  ]
    .join("\n")
    .trimEnd();
}

export const revokeCommand: Command = {
  name: "revoke",
  takesDocument: true,
  extraPositionals: 0,
  options: ["format", "at", "write", "by", "reason", "expect-sha256"],
  run: runRevoke,
};
