import { lstatSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pkg from "../../../package.json";
import {
  conflictsContext,
  type JudgedPair,
  judgePairs,
} from "../../analysis/conflicts";
import type { MeetingResult } from "../../analysis/meeting";
import {
  type Audience,
  buildInvitationPrompt,
  customerView,
  draftInvitation,
  meetingDraft,
  meetingPlan,
} from "../../analysis/meeting";
import { entryCheck } from "../../checks/conformance";
import {
  type Refusal,
  refusal,
  refusalsOf,
  withRefused,
} from "../../checks/refusal";
import { createNew } from "../../checks/write-check";
import type { Bundle } from "../../core/bundle";
import { bundleTimeZone } from "../../core/config";
import { buildGraph } from "../../core/graph";
import { findConcept } from "../../core/impact";
import { isRetired } from "../../core/lifecycle";
import { withRecordedDependencies } from "../../core/record-kind";
import { code, oneLine, safeWords } from "../../core/text";
import { realDay, zonedDate, zonedSeconds } from "../../core/time";
import { fence } from "../../llm/llm";
import { docLink, indent, plural, title } from "../../output";
import { proposeFiles } from "../../records/propose";
import {
  type Command,
  type Context,
  failure,
  llmCommand,
  openBundle,
  parseJobs,
  parseTimeout,
  pickFormat,
  pickOption,
  UsageError,
  warnUntold,
} from "../shared";

export async function runMeeting({
  dir,
  rest,
  bundleDir,
  values,
}: Context): Promise<number> {
  // --write needs the day planned and a name: the minutes find the
  // draft by meetings/<date>-<name>.md. A tentative name is fine; a
  // change is a new draft, and the old one is cancelled.
  const meetingDate = values.date;
  const meetingName = values.name;
  if (
    meetingDate !== undefined &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate) || !realDay(meetingDate))
  ) {
    throw new UsageError("--date must be a day, such as 2026-12-02");
  }
  if (
    meetingName !== undefined &&
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meetingName)
  ) {
    throw new UsageError(
      "--name must be lowercase letters, digits and '-', such as a-corp-b-weekly",
    );
  }
  if ((meetingDate === undefined) !== (meetingName === undefined)) {
    throw new UsageError("give --date and --name together");
  }
  if (values.title !== undefined && values.title.trim() === "") {
    throw new UsageError("--title must not be empty");
  }
  if (values.title !== undefined && /[\r\n]/.test(values.title.trim())) {
    throw new UsageError("--title must be one line");
  }
  if (
    values.write &&
    (meetingDate === undefined || meetingName === undefined)
  ) {
    throw new UsageError(
      "meeting --write needs --date (the day planned) and --name (the meeting's name)",
    );
  }
  const format = pickFormat(values.format, ["text", "markdown", "json"]);
  const audience = pickOption("--audience", values.audience, [
    "internal",
    "customer",
  ]) as Audience;
  if (dir === undefined) {
    throw new UsageError("meeting needs the change requests to settle");
  }
  // The drafts' records name --by: a blank one is a usage error, before
  // any LLM call, not a draft refused for its records.
  if (values.by !== undefined && values.by.trim() === "") {
    throw new UsageError("--by must not be empty");
  }
  const timeout = parseTimeout(values.timeout);
  const jobs = parseJobs(values.jobs);
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  const requests = [...new Set([dir, ...rest])].map((arg) => {
    const found = findConcept(bundle, arg);
    if (found === null) {
      throw new UsageError(`'${arg}' is not a document in ${bundle.root}`);
    }
    return found;
  });
  // The draft's path, if the meeting already has a document there
  // (any case): its real name, from the bundle.
  const takenPath =
    meetingDate !== undefined && meetingName !== undefined
      ? ([...bundle.files].find(
          (f) =>
            f.toLowerCase() ===
            `meetings/${meetingDate}-${meetingName}.md`.toLowerCase(),
        ) ?? null)
      : null;
  const takenMessage =
    takenPath === null
      ? null
      : isRetired(bundle, takenPath)
        ? `${takenPath} already exists and is deprecated (replaced); give another --name`
        : `${takenPath} already exists; if it is the same meeting, use it; otherwise give another --date or --name (a moved meeting gets a new draft, and the old one is cancelled with adaptrace set --set status=deprecated)`;
  const graph = buildGraph(bundle);
  // The full plan is for judging; what is shown, written or given to
  // the LLM for the invitation is the view (ADR-025).
  const plan = meetingPlan(bundle, graph, [...new Set(requests)], audience);
  const view = customerView(plan);
  // The entry check (ADR-082) on the bundle before any LLM call, as
  // extract does; the draft itself is checked before it is written.
  if (values.write) {
    const refused = entryCheck(bundle, []);
    if (refused !== null) throw failure(refused);
  }
  // A taken path refuses --write: say so before any LLM call, with the
  // plan, in the same shape as the usual output.
  if (values.write && takenMessage !== null) {
    const refused = {
      plan: view,
      // Shown under "Meeting draft" in the text output.
      exists: takenMessage,
      judged: null,
      decide: [],
      invitation: null,
      draft: null,
      writeError: takenMessage,
    };
    if (format === "json") {
      // The refusal's code and action too (ADR-107).
      const why = refusal("path-taken", takenPath, takenMessage);
      console.log(JSON.stringify(withRefused(refused, [why]), null, 2));
    } else {
      console.log(
        formatMeeting(
          bundle,
          refused,
          format === "markdown",
          values["link-base"],
        ),
      );
      console.error(`adaptrace: ${takenMessage}`);
    }
    return 1;
  }
  const llm = llmCommand(values.llm);
  let judged: JudgedPair[] | null = null;
  let invitation: Awaited<ReturnType<typeof draftInvitation>> | null = null;
  // For the customer, no pair judging: its points come from texts that
  // carry internal analysis. The invitation lists points from the
  // requests alone.
  if (llm !== undefined && audience === "internal") {
    const report = {
      requests: plan.requests.filter((r) => r.targets.length > 0),
      pairs: plan.pairs,
      unlinked: [],
      noChanges: [],
    };
    judged = await judgePairs(await conflictsContext(bundle, report), {
      command: llm,
      timeoutMs: timeout,
      jobs,
    });
  }
  const decide = [
    ...new Set((judged ?? []).flatMap((j) => j.judgment?.decide ?? [])),
  ];
  if (llm !== undefined) {
    // For the customer, no request texts: a body may name internal
    // documents in more ways than can be removed. Titles only.
    const texts: Record<string, string> = {};
    if (audience === "internal") {
      for (const r of view.requests) {
        texts[r.path] = await readFile(join(bundle.root, r.path), "utf8");
      }
    }
    invitation = await draftInvitation(
      buildInvitationPrompt(view, texts, decide),
      { command: llm, timeoutMs: timeout },
    );
  }
  const now = new Date();
  const timeZone = bundleTimeZone(bundle.root);
  let draft = meetingDraft(view, {
    today: zonedDate(timeZone, now),
    by: values.by ?? `adaptrace/${pkg.version}`,
    now: zonedSeconds(timeZone, now),
    decide,
    date: meetingDate,
    name: meetingName,
    title: values.title?.trim(),
  });
  const taken = new Set([...bundle.files].map((f) => f.toLowerCase()));
  // The same meeting already has a document: not a second one. A
  // meeting moved to another day or renamed gets a new draft, and the
  // old one is cancelled.
  const exists = takenMessage;
  if (meetingDate === undefined || meetingName === undefined) {
    // Never over an existing file, in any case: -2, -3, ... Nor over
    // a path the bundle does not list but the disk has (a link or a
    // directory), or running it again would meet the same path.
    const onDisk = (p: string) => {
      try {
        lstatSync(join(bundle.root, p));
        return true;
      } catch {
        return false;
      }
    };
    for (
      let n = 2;
      taken.has(draft.path.toLowerCase()) || onDisk(draft.path);
      n++
    ) {
      draft = {
        ...draft,
        path: draft.path.replace(/(-\d+)?\.md$/, `-${n}.md`),
      };
    }
  }
  // The requests as they are now, in dependency_versions (ADR-088).
  draft = {
    ...draft,
    text:
      withRecordedDependencies(
        draft.text,
        draft.path,
        bundle,
        "created",
        null,
      ) ?? draft.text,
  };
  // No diff against a taken path: the draft would not be written there.
  const proposed =
    exists === null
      ? proposeFiles(bundle, [
          { path: draft.path, before: "", text: draft.text },
        ])
      : undefined;
  // The draft shows every new issue, also those reported on another
  // document (a cycle), as new does; but not to the customer, who must
  // not see internal documents (ADR-025): their own file's only.
  const proposal = proposed?.proposals[0] && {
    ...proposed.proposals[0],
    newIssues:
      audience === "customer"
        ? proposed.proposals[0].newIssues
        : proposed.newIssues,
  };
  // A taken path stopped --write above; a preview only shows it.
  let writeError: string | null = null;
  // As new and extract: a draft with errors is not written.
  // All new issues, not only those on the draft's own file: a cycle is
  // reported on another document.
  const draftErrors =
    proposed?.newIssues.some((i) => i.severity === "error") ?? false;
  // Errors only on other documents (a cycle through them) are fixed
  // there, not in the draft; the customer is not shown them.
  const ownErrors =
    proposed?.proposals[0]?.newIssues.some((i) => i.severity === "error") ??
    false;
  const elsewhere = draftErrors && !ownErrors;
  const errorNote = elsewhere
    ? `the draft would bring errors on other documents${audience === "customer" ? "; run with --audience internal to see them" : ""}`
    : "the draft would have errors; fix them first";
  if (!values.write && elsewhere && audience === "customer") {
    console.error(`adaptrace: ${errorNote}`);
  }
  // The entry check (ADR-082) on the draft as it would be written.
  const refused =
    values.write && proposal
      ? entryCheck(
          bundle,
          [],
          [{ path: draft.path, text: draft.text, from: "draft" }],
        )
      : null;
  // What refused the draft, with code and action (ADR-107).
  const refusedList: Refusal[] = [];
  if (values.write && proposal && draftErrors) {
    writeError = errorNote;
    refusedList.push(refusal("draft-has-errors", draft.path, errorNote));
  }
  if (refused !== null) {
    writeError ??= refused.error;
    refusedList.push(...refusalsOf(refused));
  }
  if (writeError === null && values.write && proposal) {
    const full = join(bundle.root, draft.path);
    try {
      if ((await createNew(full, draft.text)) === "created") {
        proposal.written = true;
      } else {
        writeError = `${draft.path} already exists`;
        // Made in between: refused as a taken path is (--write needs
        // --date and --name, so the person named it).
        refusedList.push(refusal("path-taken", draft.path, writeError));
      }
    } catch (e) {
      writeError = (e as Error).message;
    }
  }
  const result = {
    plan: view,
    exists: values.write ? null : exists,
    // Reasons are internal analysis: for the customer, only failures.
    judged: audience === "customer" ? null : judged,
    decide,
    invitation,
    draft: proposal ?? null,
    writeError,
  };
  console.log(
    format === "json"
      ? JSON.stringify(
          // A refusal of the draft's records, with its code and action
          // (ADR-107).
          withRefused(result, refusedList),
          null,
          2,
        )
      : formatMeeting(
          bundle,
          result,
          format === "markdown",
          values["link-base"],
        ),
  );
  const failed =
    judged?.some((j) => j.judgment === null) ||
    (invitation !== null && invitation.invitation === null) ||
    writeError !== null;
  return failed ? 1 : 0;
}

export function formatMeeting(
  bundle: Bundle,
  result: MeetingResult,
  markdown: boolean,
  linkBase?: string,
): string {
  const { plan } = result;
  const c = (t: string) => (markdown ? code(t) : t);
  const words = (t: string) => safeWords(t, markdown);
  // For the customer, no links: they would point into the repository.
  const name = (p: string) =>
    plan.audience === "customer"
      ? words(title(bundle, p))
      : markdown
        ? oneLine(docLink(title(bundle, p), p, linkBase))
        : p;
  const bullet = markdown ? "- " : "  ";
  const lines: string[] = [];
  const heading = (t: string) => {
    if (lines.length > 0) lines.push("");
    lines.push(markdown ? `## ${t}` : t);
    if (markdown) lines.push("");
  };
  lines.push(
    markdown
      ? `# Meeting to settle change requests (${plan.audience})`
      : `Meeting to settle change requests (${plan.audience})`,
  );
  heading("Change requests");
  for (const r of plan.requests) {
    // A request that is decided or deprecated is said so: settling it
    // again may not be what is meant.
    const status = [
      r.deprecated ? "deprecated" : null,
      r.decision_state ? `decision_state ${r.decision_state}` : null,
      r.work_state ? `work_state ${r.work_state}` : null,
    ]
      .filter((x) => x !== null)
      .join(", ");
    const by =
      r.requestedBy.length > 0
        ? `, requested by ${r.requestedBy.map((p) => `${words(p.name)} (${p.side})`).join(", ")}`
        : "";
    // The documents it changes are internal: not in the customer's view.
    const changes =
      plan.audience === "customer"
        ? ""
        : r.targets.length > 0
          ? `; changes ${r.targets.map(c).join(", ")}`
          : r.named
            ? "; changes only deprecated or missing documents"
            : "; names nothing it changes (changes)";
    lines.push(
      `${bullet}${name(r.path)}${status ? ` (${words(status)})` : ""}${by}${changes}`,
    );
  }
  heading("Participants");
  if (plan.participants.length === 0) {
    lines.push(
      plan.unconfirmed.length > 0 || plan.unresolved.length > 0
        ? `${bullet}None known to be internal: see below.`
        : `${bullet}None found: no owner or requested_by.`,
    );
  }
  for (const p of plan.participants) {
    lines.push(
      `${bullet}${words(p.name)} (${p.side})${p.roles.length > 0 ? `: ${p.roles.map(words).join("; ")}` : ""}`,
    );
  }
  if (plan.unconfirmed.length > 0) {
    lines.push(
      `${bullet}Check before inviting (side unknown: a name only, or no Stakeholder document with side): ${plan.unconfirmed.map((p) => words(p.name)).join(", ")}`,
    );
  }
  if (plan.unresolved.length > 0) {
    lines.push(
      `${bullet}Not found, or not a Stakeholder document: ${plan.unresolved.map(c).join(", ")}`,
    );
  }
  heading("Agenda");
  if (plan.audience === "internal") {
    if (plan.pairs.length === 0) {
      lines.push(`${bullet}The requests do not reach the same documents.`);
    }
    for (const pair of plan.pairs) {
      const shared =
        pair.sharedTargets.length > 0
          ? `both change ${pair.sharedTargets.map(c).join(", ")}; `
          : "";
      lines.push(
        `${bullet}${c(pair.a)} and ${c(pair.b)}: ${shared}both reach ${plural(pair.overlap.length, "document")}`,
      );
      const j = result.judged?.find((x) => x.a === pair.a && x.b === pair.b);
      if (j?.judgment) {
        lines.push(
          `${markdown ? "  - " : "    "}LLM: ${j.judgment.verdict}: ${words(j.judgment.reason)}`,
        );
      } else if (j) {
        lines.push(
          `${markdown ? "  - " : "    "}LLM: error: ${words(j.error ?? "")}`,
        );
      }
    }
    if (plan.baselines.length > 0) {
      lines.push(
        `${bullet}Baselines reached (the change control board approves changes to them): ${plan.baselines.map(c).join(", ")}`,
      );
    }
  } else {
    lines.push(
      `${bullet}Internal analysis is left out: share only the requests and what the customer is asked to decide.`,
    );
  }
  for (const d of result.decide) lines.push(`${bullet}To decide: ${words(d)}`);
  if (result.invitation !== null) {
    heading("Invitation (LLM draft)");
    const inv = result.invitation.invitation;
    if (inv === null) {
      lines.push(`${bullet}error: ${words(result.invitation.error ?? "")}`);
    } else {
      // Each line without control characters (an LLM wrote it).
      const body = inv.body
        .split(/\r?\n/)
        .map((l) => oneLine(l))
        .join("\n");
      if (markdown) {
        // As text to copy, not as Markdown to render.
        lines.push(`Subject: ${words(inv.subject)}`, "", fence(body));
      } else {
        lines.push(
          `  Subject: ${oneLine(inv.subject)}`,
          "",
          ...indent(body, "  "),
        );
      }
    }
  }
  heading("Meeting draft");
  const d = result.draft;
  if (d !== null) {
    lines.push(
      `${bullet}${c(d.path)}${d.written ? " (written)" : result.writeError ? ` (not written: ${words(result.writeError)})` : result.exists ? ` (${words(result.exists)})` : " (not written; --write creates it)"}`,
    );
    if (!markdown) lines.push(...indent(d.diff, "    "));
    for (const i of d.newIssues) {
      lines.push(`${bullet}${i.severity} ${c(i.file)}  ${words(i.message)}`);
    }
  } else if (result.exists) {
    lines.push(`${bullet}${words(result.exists)}`);
  }
  lines.push(
    "",
    "Material for the meeting, not a decision. Scheduling and sending invitations are left to people.",
  );
  return lines.join("\n");
}

export const meetingCommand: Command = {
  name: "meeting",
  takesDocument: true,
  extraPositionals: "any",
  options: [
    "format",
    "date",
    "name",
    "write",
    "link-base",
    "llm",
    "by",
    "timeout",
    "title",
    "audience",
    "jobs",
  ],
  run: runMeeting,
};
