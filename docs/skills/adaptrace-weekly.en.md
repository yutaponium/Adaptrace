# adaptrace-weekly (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-weekly/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

Before a regular meeting, the skill sums up from an Adaptrace bundle the tasks with near due dates, waiting tasks, documents that need review, risks past their review date, and the status of change requests, and shows a draft agenda. Use it when the user says "I want to prepare for the regular meeting", "Sum up this week's status" or "Make the agenda for the regular meeting". It does not change documents other than minutes drafts. It creates a minutes draft only after the user approves. When the regular meeting moves to another day, it replaces the old draft with `supersede`.

## Overview

Before a regular meeting, sum up the status of the bundle (`.adaptrace/` by default) and show a draft agenda.
Follow "Regular status checks" in the Adaptrace guide [Using Adaptrace for project management](../guide/project-management.en.md) (`docs/guide/project-management.md`).
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## Rules

- **Do not change documents.** Show the problems you find as agenda items, and point to how to fix them (the skill or command to use next). The user does the fixing separately
- Write only the minutes draft (a `type: Meeting` document), and the `index.md` and `log.md` that point to it. For each, show the diff and get approval before writing
- As an exception, when the regular meeting moves to another day, replace the old draft with `adaptrace supersede` ("If you create a minutes draft" below). If the list of changes reaches documents other than meeting drafts (such as a task pointing to the old draft), do not write: show those documents to the user and ask what to do. If the replacement is dropped, also ask whether to keep or delete the new draft
- If the user leaves a decision to you ("whatever you recommend"), that is not approval to write. Show the recommendation as a diff and ask again whether you may write it
- Do not guess why a task is late or what is happening with the owner. Show only what the documents say
- Commit and push only when the user asks
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer

## Shared conventions

Rules shared by the Adaptrace skills.

- **How to write commands**: in this skill, `adaptrace` stands for the way to run Adaptrace decided in step 0. When you run it, replace `adaptrace` with that command and write it out in full every time (example: `bun ~/tools/adaptrace/src/cli.ts validate`). Run one command at a time. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`: some environments reject them or ask for approval. When a command fails, the tool result shows the exit code. Read files with a file-reading tool (such as Read), not the shell. Run commands at the root of the repository you are working in, because the default bundle location and the paths you pass are relative to the root
- **Where the Adaptrace specification and guides are**: they are in the Adaptrace repository, not in the repository you are working in. Look in this order
  1. If Adaptrace runs as `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`
  2. If the `adaptrace` command was installed with `bun add -g`, they are in `~/.bun/install/global/node_modules/adaptrace/docs/` by Bun's default
  3. If you installed this skill as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`)
  4. If none of these exists or you cannot read them, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If you cannot read that either, ask the user instead of guessing
  - When you are unsure about the rules for types, keys or `state` values, read the specification before writing a document
- **`generated.by`**: if the skill's steps have a rule for `by`, follow it (for example, a review record names the person who made the call). Otherwise, a document written by an agent uses `<agent>/<model ID>` (example: `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use only `<agent>` (example: `claude-code`). If the user wants their own name, use `human:<ID>`
- **Dates and times**: write dates and times such as `generated.at` in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives one
- **Recording dates and times** (ADR-063, ADR-064): do not write `generated` and `verified` by hand. Write them with `adaptrace stamp`. `stamp` writes the content hash (`sha256`) into the record and also updates `modified`. If you write them by hand, the hash is missing or an old hash remains, and `validate` keeps reporting `stale-generated`
  - When you write or change the content of a document (the body, `title`, `sources`, and the dependency keys of a new document) by hand, run `adaptrace stamp <document>... --by <by> --at <datetime> --write` after you finish writing. It writes `generated`. For `by` and `at`, use the values that the skill's steps decide to write in `generated`
  - For a document you reviewed without changing its content, run it with `--verified`. It adds a record to `verified` and does not change `generated`
  - When you create a new document by hand, write `created: { by, at }` in the frontmatter. Use the same values as those you write in `generated`. Then run `stamp`. `stamp` rewrites the `generated` of the template
  - When you change only keys other than the content (`state`, `owner`, `due`, `status`, `stale_after` and so on), do not use `stamp`. Set only `modified` to `{ by: <by>, at: <datetime> }`. If there is no `modified`, add it just before `generated`
  - Do not remove an entry of a review request (`review_requested`) by hand. Settle it with `adaptrace settle`, following "When you settle review requests" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede` and `sync`, write these themselves. If you change the content by hand after that, run `stamp`
  - If `stamp`, `link` or `settle` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`. It writes the current date and time. If the skill's steps say not to drop `--at`, follow those steps
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change, including errors it already had. Check that document's errors with `adaptrace validate`, and fix any it already had first. If there are none, the change leaves a missing target or makes a cycle: go over the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. If you changed only keys other than the content, update only `modified`. To record a review, run it again with `--verified`
  - If `stamp` refuses with a message ending in `edit it by hand`, the frontmatter has a part `stamp` cannot rewrite safely, such as a comment on a record line or a quoted key. Show that part to the user, have them fix it by hand, then run it again. Do not write `generated` and `verified` by hand in this case either
  - If `stamp` refuses with `--at <datetime> is in the future`, the date given to `--at` is later than now; check the date and time you got. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the correct date with the user, show the diff of the fix, get approval, then run it again
  - Do not change documents because of `missing-content-hash` or `unknown-hash-method` from `validate --strict`. Do not write `sha256` by hand. Documents without a hash can be checked with git
- **The version of Adaptrace**: if `stamp`, `link` or `settle` is not in the list of `adaptrace --help`, tell the user to update Adaptrace and stop before writing any record
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff, get approval, then run it with `--write`. For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace settle <document> --because <dependency added> --changed --by human:<ID>`. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `settle`. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. `link` writes `verified`. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. Removing can also be refused when other dependencies are newer than the document (`is older than` in "When the CLI refuses")
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you settle review requests** (ADR-067, ADR-072): settle the requests of a document you reviewed with `adaptrace settle <document> --by human:<ID> --at <datetime>`. It removes the entries and writes `verified` in the same write. Show the diff, get approval, then run it with `--write`
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, every request is settled
  - When the body was fixed in the review too, give `--changed` after fixing it. It writes `generated` instead of `verified`. With `--changed` too, the other newer dependencies are checked
  - Do not run it for a document the user says they cannot judge, nor for a `status: draft` document. Leave the requests, and report the document as needing review
- **When the CLI refuses** (ADR-072): `stamp --verified`, `link` and `settle` refuse when the record would also settle changes nobody reviewed. Follow the message
  - `is older than <dependency>, which it depends on`: that dependency is newer than the document too. Writing `verified`, or `generated` with `settle --changed`, would also count as the review against its change. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each. If they cannot judge, do not run it, and report the document as needing review
  - `has a review request without a hash`: there is an old review request, and what changed beside it cannot be told. Review the whole document, then settle every request with `settle`, without `--because`; give `--changed` if you fixed the body. If `link` refused, run `link` again after that. If `settle --because` refused, this is all
  - `stale-generated`, `its content changed after its latest record`: the content changed without a record. If `settle` refused and the body was fixed in this skill's review, run it again with `--changed`. Otherwise check with the user what changed, record it with `stamp`, then run it again
  - `its latest record has no hash this version reads`: there is no record with a hash this version reads: no record, an old form of one, or a hash from a later version, which `stamp --backfill` cannot write. Record it with `stamp --verified` if the user confirms the content did not change, otherwise with `stamp`, then run it again
  - `its latest record has no hash` (without `this version reads`): record that document alone, then run it again. If the user confirms the content did not change after its latest record, record it with `adaptrace stamp <document> --verified`; `generated` stays. Only when the content changed, record it with `stamp` without `--verified`; downstream documents become review targets. You may suggest `adaptrace stamp --backfill` for the whole bundle, but it writes every document in the bundle without a hash, so say that documents outside this skill change too, and run it only after approval. For a document it cannot write, check with the user and record it with `stamp`
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the part to the user, and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them, then run it again
  - `is a draft`: for `link`, run it again without `--reviewed`. For `settle`, run it for a `status: draft` document after it is approved. If approving is outside this skill, only report it
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. If existing documents write a key as a list, use a list even for one value
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on
3. Get today's date. Use the same time zone as the dates in the bundle (for example, if the dates use `+09:00`, `TZ=Asia/Tokyo date +%F`). If setting an environment variable is refused, convert the result of `date --iso-8601=seconds` to the bundle's time zone. Do not use `date --date='TZ="Asia/Tokyo" now'`, which does not change the time zone of the output. If the time zone differs, due-date judgments shift by one day
4. Get the current date and time once, in the same time zone as 3 (for example, `TZ=Asia/Tokyo date --iso-8601=seconds`; if refused, convert as in 3). Use it for the draft's `generated.at` and for `--at` of `supersede`
5. Ask for the date of the next regular meeting, and wait for the answer before going to step 1. If the user says they do not know, use the date 7 days from today. The period up to this date is called "until the next regular meeting"

## 1. Collect the status

Run the following commands. None of them write.

| What to check | Command |
|---|---|
| Broken targets, cycles, deadlocks, date warnings | `adaptrace validate --format json` |
| Documents older than their targets, documents with a review request, documents past their review date (`stale_after`) | `adaptrace stale --format json [--done <values>]`. The `--done` values come from `board` and the list of Milestones below, so run it after them |
| Tasks by `state`, and waiting tasks | `adaptrace board --format json` |
| Due dates of tasks and milestones | `adaptrace list --type Task --columns state,owner,due --format json`, `adaptrace list --type Milestone --columns state,due --format json` |
| Status of change requests | `adaptrace list --type "Change Request" --columns state,received_at --format json` |
| Progress of change requests under review | `adaptrace progress <change request>` for each change request that is approved but not yet implemented |
| Overlapping open change requests | `adaptrace conflicts --format json` |

- Use the type names the bundle uses. If there are no `Milestone` or `Change Request` documents, skip that row
- Leave finished tasks out of the due-date judgments. Decide which `state` means finished from the column names of `board` (`done`, `closed`, `implemented`, `completed` and so on). If unsure, ask the user. Treat a milestone without `state` as not finished
- Decide the `state` of change requests from the values used in existing change requests. As a guide: approved is `approved` and `accepted`; implemented is `implemented`, `closed` and `done`; open is anything else (such as `submitted`); settled with no review needed is `rejected` and `deferred`
- Sort the reasons from `stale --format json` (`reasons[].kind`) into these categories. `older-than-dependency`, `resource-changed`, `resource-unrecorded`, `resource-missing` and `review-requested` go to "documents that need review". `expired` goes to "documents past their review date". `unknown` documents (last update not known) go to "bundle problems"
- A Task or Milestone with `done: true` in `stale` is finished work (ADR-063). Put it under "Finished work" in the table of categories. Judge this before the categories by reason (`reasons[].kind`): a finished one goes here even when it is `expired`. Decide the done values of `stale` from the values of Tasks and Milestones. Start from the default (`done`, `closed`, `implemented`). From the column names of `board` and the `state` of `list --type Milestone`, add the values that mean finished and are not in the default. Remove a default value that Tasks or Milestones use to mean not finished. If documents use a default value, read their bodies to check its meaning. Treat a removed value as not finished in "finished tasks" above as well, so the two judgments agree. If unsure, ask the user. If the list becomes empty, `--done` cannot be used, so ask the user for the done values. If Tasks and Milestones use the same value with different meanings, one list cannot judge both correctly, so ask the user which meaning to decide it by. Read `done` from `stale` only for Tasks and Milestones; judge other types by their `state`. A Risk whose `state` shows it is closed is not a review target, so put it under "Finished work". Judge whether it is closed as the skill `adaptrace-risk` does: for a Risk that uses a default value (such as `done`), read its body to check whether the value means closed or still monitored. Put other types, such as change requests and Decisions, in a category by their reason. But a document with `status: draft` is not approved as closed, so put it in a category by its reason, not under "Finished work". Judge from `board`, then run `stale`. If the list is the default, do not add `--done`. Otherwise list all the values in `--done`, which replaces the default
- From `conflicts --format json`, put only `pairs` (overlapping pairs) on the agenda. `unlinked` (change requests without starting documents) goes to "bundle problems"
- `progress` returns exit code 1 until the review is finished. An exit code of 1 midway is normal
- A document that `progress` shows as "a draft (status: draft)" (`draft: true` with `--format json`) is not approved, and a review does not settle it. When a meeting draft points at a change request, it stays `to review` until the minutes of that meeting are taken in. Documents downstream of a draft also stay `waiting` for it; `progress` shows them with "waits for a draft". For the number reviewed, take all the documents `progress` lists as the whole, and add how many of the rest are drafts or wait for a draft (example: "1 of 3 reviewed; 1 of the other 2 is a meeting draft"). These two numbers are on the last line of `progress` ("Left until the drafts are approved or deprecated")
- `noChanges` in `conflicts` (change requests with `changes: null`, such as a new feature) is not a missing link, so do not put it in "bundle problems"

## 2. Put together the draft agenda

Put the collected results in a table with the following categories. For any category with no entries, write "None".

| Category | What to show | Next action |
|---|---|---|
| Overdue | Tasks and milestones whose due date is before today and that are not finished | Ask the owner about the status |
| Due before the next regular meeting | Tasks and milestones due between today and the next regular meeting | Ask the owner about the outlook |
| Waiting tasks | Tasks with `waitingFor` in `board`, and what they wait for | Move what they wait for forward first |
| Documents that need review | Older documents from `stale` that are not finished work (older than their target, the file changed, a review request) | The skill `adaptrace-review`, or `adaptrace impact <target> --order review`. For a review request, use the `because` document instead of the target. When passing it to a command, drop the leading `/` of `because`. When there is no `because`, or that document is not in the bundle, do not run `impact`; show the request's `by` and `at`. A request stays until the reviewer settles it with `settle` |
| Finished work | Tasks and Milestones with `done: true` in `stale`, and closed Risks, older than their target and so on | Check with the owner whether the work needs reopening, or the closing needs another look. Also say that a document with a review request (`review-requested`) stays in `stale` until the request is settled with `settle` |
| Documents past their review date | Documents from `stale` past `stale_after` (risks and so on) | Review the content. If it changed, record `generated`; if not, record `verified`, with `adaptrace stamp` ("Recording dates and times" in "Shared conventions"). Also move `stale_after` to the next review date. Otherwise it is shown as expired again at the next regular meeting |
| Change requests under review | Change requests that are approved but not yet implemented, and the number reviewed in `progress` | Continue with the skill `adaptrace-review` |
| Open change requests | Change requests that were received but not settled, and the date received | Decide where the decision is made. If there are overlaps, `adaptrace meeting` |
| Overlapping change requests | Pairs from `conflicts` | Prepare a discussion meeting (`adaptrace meeting`) |
| Bundle problems | Errors and warnings from `validate` (`missing-generated`, `stale-generated` and so on) | Fix them as the warnings say. Suggest `verified` for `stale-generated` only when you can check what changed and the user judges that the meaning did not change. For a warning where dependency keys changed, judge not by the meaning but by asking the user whether the body still holds under the new dependency. Otherwise, report it as needing review, and say the review can go on with the skill `adaptrace-review` |

- In each row, write the document's path and display name, and the owner (`owner`) if there is one
- For due dates, also write how many days from today (or how many days overdue)
- Use the order of the table above. Show overdue items first

## 3. Report

1. Show the draft agenda in the conversation. Start with one line that sums up the count per category
2. Ask whether to create a minutes draft

If you create a minutes draft:

- The path is `meetings/<date of the next regular meeting>-weekly.md` (ADR-056). When minutes are taken in (the skill `adaptrace-minutes`), the draft of the same meeting is looked for at this path
- If the same path already exists, do not add `-2`, so that one meeting gets one document. If that document is `status: draft` and its decisions heading ("決まったこと", or "Decisions" in a `meeting --write` draft) is empty, it is the draft of the same regular meeting: ask whether to show a diff that updates its agenda or to leave it. When updating the agenda, after writing, also update `generated` with `adaptrace stamp <draft> --by <agent>/<model ID> --at <date and time from step 0> --write`. If decisions are written, or there is a "議事録" heading ("Minutes" in a draft with English headings), minutes were taken in already: do not change its agenda; show it and ask what to do. If it is `status: deprecated`, it is an old draft that was replaced. Show the document that points to it with `supersedes` (the document that replaced it). If that replacing document is a minutes document, the minutes were taken in already: ask whether to make a new draft. When making a new draft, decide another name with the user. Otherwise, if it is not `status: draft`, minutes may have been taken in already: show it and ask what to do
- Only when the user says that the same regular meeting moved to another day, create a draft with the new date and replace the old draft. Making the draft for next week's meeting is not a move. Do not replace a past meeting's draft, which may still be waiting for its minutes. Do not rename the file. Do not use the skill `adaptrace-supersede`, which is for replacing decisions
  1. Check that `supersede` is in the list of `adaptrace --help`. If not, tell the user to update Adaptrace, and do not write the new draft either, so that two drafts of one meeting are not left.
  2. Find the old draft among the `status: draft` documents of `adaptrace list --type Meeting --columns status --format json`, and confirm it with the user. Take only this regular meeting's drafts as candidates. A draft whose title or name shows another meeting (such as a meeting with the customer made by `meeting --write`) is not a candidate. If you cannot tell, ask the user. Write the draft with the new date first, by the rules above. If a `status: draft` draft is already at the path of the new date, show it and ask whether it is the same meeting's draft. If so, use it as the new draft and do not write one. If not, decide another name with the user, because it is a draft for another meeting or a draft replaced before. Show the diff, write it after approval, and add its line to `meetings/index.md`. `supersede` cannot run without the new draft. Tell the user at this point that the old draft will be replaced; the list of changes of the replacement comes in 3
  3. Run `adaptrace supersede <old draft> <new draft> --at <date and time from step 0> --format json`, show the list of changes, and get approval. The new draft gets `supersedes`, an exception to the rule of no dependency keys
  4. After approval, run the same command with `--write` instead of `--format json`. Ask whether to record the replacement in `log.md` as `* **Update**: <description>`. If `supersede` exits with code 2 and says `cannot change the frontmatter of <document> safely`, have the user fix that document by hand. If the message ends in `give a later --at`, use one second after the new draft's date in the message for `--at`. The same date gives the same error. If it says `was deleted or moved without a commit`, a document was deleted or moved without a commit. Have the user commit, then run it again. If it says `then run again (moving its generated would hide it)`, the new draft's content changed without a record. Confirm the change with the user, and after approval run `adaptrace stamp <new draft> --by <by> --write` without `--at`. Use one second after the `generated.at` that `stamp` wrote for `--at`, and run it again. If it says `is in the future` or `has a record in the future`, confirm the new draft's date with the user and fix it. If it says `review_requested in <document> is not a list`, have the user fix the form of that document's `review_requested` by hand. When the write succeeds, the documents that pointed to the old draft get a review request (`review_requested`) and appear in `stale` until the request is settled; say so in the report. If they cannot be handled, or the user declines the replacement, ask whether to keep or delete the new draft written in 2 (if deleted, also remove its line from `meetings/index.md`), and say that keeping it leaves two drafts of one meeting
- Frontmatter

```yaml
---
type: Meeting
title: Regular meeting 2026-12-03
status: draft
created: { by: <agent>/<model ID>, at: <date and time from step 0> }
generated: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

- The body is the draft agenda table and empty headings "決まったこと" (decisions) and "宿題" (action items). The skill writes these Japanese headings as they are. Write links to documents as relative paths such as `../tasks/login-mfa.md`. Do not add dependency keys, because the minutes need no review when the documents on the agenda change
- Add a one-line link of the form `* [display name](file name)` to `meetings/index.md`. If there is no `meetings/`, create `meetings/index.md` and add a link to it in the root `index.md` too
- Ask whether to record it in `log.md`. If you add it, write it under a heading for today's date (`## YYYY-MM-DD`) in the form `* **Creation**: <description>`, newest first
- Show the diff, and write only after approval. After writing, run `adaptrace stamp <draft> --by <agent>/<model ID> --at <date and time from step 0> --write`, then run `adaptrace validate`
