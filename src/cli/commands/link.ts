import { withRefused } from "../../checks/refusal";
import { bundleTimeZone } from "../../core/config";
import { findConcept } from "../../core/impact";
import {
  type LinkChangeResult,
  linkChangeToJson,
  pushWriteTail,
  writeState,
} from "../../output";
import { type LinkOption, planLink } from "../../records/link";
import { proposeFiles } from "../../records/propose";
import { planReview } from "../../records/review";
import {
  againstDisk,
  bodyFileRefusal,
  readBodyFile,
  removeBodyFile,
  withBody,
} from "../body-file";
import {
  atOption,
  type Command,
  type Context,
  expectedSha256,
  expectRefusal,
  failure,
  openBundle,
  pickFormat,
  readerFor,
  readSha256,
  requiredBy,
  UsageError,
  writeChanges,
} from "../shared";

// link and review: one runner, as they share their options and output (a
// change of one document).
export async function runRecordCommand({
  command: name,
  dir,
  bundleDir,
  values,
}: Context): Promise<number> {
  // Only link and review are sent here.
  const command = name as "link" | "review";
  const format = pickFormat(values.format, ["text", "json"]);
  if (dir === undefined) {
    throw new UsageError(`${command} needs a document`);
  }
  const by = requiredBy(
    values.by,
    `${command} needs --by: who changed or reviewed it`,
  );
  const bundle = await openBundle(bundleDir);
  const at = atOption(values.at, bundleTimeZone(bundle.root));
  const path = findConcept(bundle, dir);
  if (path === null) {
    throw new UsageError(`'${dir}' is not a document in ${bundle.root}`);
  }
  const expected = expectedSha256(values);
  // What the record is planned from, for the write to give back (ADR-130).
  const planRead = command === "review" ? readSha256(bundle, [path]) : null;
  // review takes the new body with --body-file (ADR-111).
  const file =
    values["body-file"] === undefined
      ? null
      : await readBodyFile(bundle, path, values["body-file"]);
  const planned =
    file === null
      ? { bundle, read: readerFor(bundle.root) }
      : withBody(bundle, readerFor(bundle.root), file);
  const read = planned.read;
  const pairs = (name: string, list: string[] = []): LinkOption[] =>
    list.map((v) => {
      const i = v.indexOf("=");
      if (i <= 0 || i === v.length - 1) {
        throw new UsageError(`--${name} takes key=/path, not '${v}'`);
      }
      return { key: v.slice(0, i).trim(), value: v.slice(i + 1).trim() };
    });
  const stamp = { by, at };
  const given = values.at !== undefined;
  const change =
    command === "link"
      ? planLink(
          bundle,
          path,
          pairs("add", values.add),
          pairs("remove", values.remove),
          read,
          stamp,
          {
            reviewed: values.reviewed ?? false,
            meaningChanged: values["meaning-changed"] ?? false,
            ack: values.ack,
            given,
            dedupe: pairs("dedupe", values.dedupe),
          },
        )
      : planReview(planned.bundle, path, values.because ?? [], read, stamp, {
          changed: values["meaning-changed"] ?? false,
          files: values.files ?? false,
          ack: values.ack,
          given,
          keepRequests: values["keep-requests"] ?? false,
        });
  if ("error" in change) throw failure(change);
  const [shown = change] = againstDisk([change], file);
  const set = proposeFiles(bundle, [shown]);
  const errors = set.newIssues.some((i) => i.severity === "error");
  const notExpected =
    values.write && !errors
      ? expectRefusal(planRead ?? "", expected, [path])
      : null;
  const bodyChanged =
    notExpected !== null
      ? { message: notExpected.message, refused: notExpected.refusals }
      : values.write && !errors
        ? await bodyFileRefusal(file)
        : null;
  const outcome =
    bodyChanged === null
      ? await writeChanges(
          bundle,
          [change],
          values.write ?? false,
          errors,
          "the change",
        )
      : {
          written: [],
          writeError: bodyChanged.message,
          refused: bodyChanged.refused,
        };
  const written = outcome.written.length > 0;
  if (written) await removeBodyFile(bundle.root, file);
  const { writeError, refused } = outcome;
  const result = {
    command,
    change,
    diff: set.proposals[0]?.diff ?? "",
    newIssues: set.newIssues,
    errors,
    written,
    writeError,
  } as const;
  console.log(
    format === "json"
      ? JSON.stringify(
          withRefused(
            {
              ...linkChangeToJson(result),
              ...(planRead === null ? {} : { readSha256: planRead }),
            },
            refused,
          ),
          null,
          2,
        )
      : formatLinkChange(result, values.write ?? false),
  );
  return errors || writeError !== null ? 1 : 0;
}

export function formatLinkChange(
  result: LinkChangeResult,
  write: boolean,
): string {
  const c = result.change;
  const state = writeState(result.written ? 1 : 0, 1, write, result.errors);
  const lines: string[] = [`${c.path}  ${c.record}  (${state})`, ""];
  if ("added" in c) {
    for (const a of c.added) lines.push(`  added    ${a.key}: ${a.to}`);
    for (const r of c.removed) lines.push(`  removed  ${r.key}: ${r.from}`);
    for (const d of c.deduped) {
      lines.push(`  deduped  ${d.key}: ${d.to} (left once)`);
    }
    for (const d of c.dropped) {
      lines.push(
        `  settled  the review request because of ${d} (removed with it)`,
      );
    }
    for (const u of c.unreviewed) {
      lines.push(
        `  unreviewed  ${u.dependency} changed since the last review (${u.since.join(", ")}): nothing tells of it once it is removed`,
      );
    }
    for (const what of c.confirm) lines.push(`  confirm  ${what}`);
    if (c.record === "review_requested") {
      lines.push(
        "",
        "Review requests were added: stale lists the document until it is reviewed: record the review with adaptrace review, which settles the requests.",
      );
    }
  } else {
    for (const s of c.settled) {
      lines.push(
        `  settled  ${s === null ? "(a request with no because)" : s}`,
      );
    }
    if (c.kept > 0) lines.push(`  kept     ${c.kept} other request(s)`);
    if ("recorded" in c) {
      for (const k of c.recorded) {
        lines.push(`  recorded ${k}: the SHA-256 of the files as they are now`);
      }
      for (const f of c.unread) {
        lines.push(
          `  unread   ${f}: it cannot be read here, so its SHA-256 was not recorded now`,
        );
      }
    }
  }
  lines.push("");
  if (!result.written) {
    lines.push(...result.diff.split("\n").map((l) => `    ${l}`), "");
  }
  pushWriteTail(lines, result.newIssues, result.writeError);
  return lines.join("\n").trimEnd();
}

export const linkCommand: Command = {
  name: "link",
  takesDocument: true,
  extraPositionals: 0,
  options: [
    "format",
    "at",
    "write",
    "by",
    "add",
    "remove",
    "dedupe",
    "reviewed",
    "meaning-changed",
    "ack",
  ],
  run: runRecordCommand,
};
