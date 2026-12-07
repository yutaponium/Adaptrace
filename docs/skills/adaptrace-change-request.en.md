# adaptrace-change-request (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-change-request/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill takes a request received by email or chat as an Adaptrace change request document, and shows the affected documents and any overlapping open change requests. Use it when the user says "Make this request a change request", "I want to take in a change request" or "Look at the impact of this request", or when the user hands over the text of a request or an email file. It writes only after the user approves the diff. It does not decide whether to approve or reject.

## Overview

Create a change request document in an Adaptrace bundle (`.adaptrace/` by default) from the text of a request.
Then show an estimate of the impact and any overlapping open change requests, so that the material for a decision is ready.
Follow "3. Take in a change request" in the Adaptrace guide [Updating PMBOK documents for a change request](../guide/pmbok.en.md) (`docs/guide/pmbok.md`).
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6)
- If the user leaves a decision to you ("whatever you recommend"), that is not approval to write. Show the recommendation as a diff and ask again whether you may write it
- **Do not approve or reject change requests.** Set `state` to the value for "received". People make the decision. The estimates and judgments this skill shows are material for that decision
- Do not guess facts that are not in the request (the requester's organization, the time it was received, the starting documents and so on). If you do not know, ask
- **Do not write contact details in the bundle.** Do not write email addresses, phone numbers or signatures in the change request document or in stakeholder documents
- The impact estimate and the judgments against other change requests are internal analysis. Do not write them in the change request document. Put them in the report to the user. The change request document is a record of the request as received
- Do not change existing documents (other change requests, requirements, decisions and so on). If you think a change is needed, put it in the report
- Commit and push only when the user asks
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle, without a leading `/` | `adaptrace estimate --request change-requests/cr-011-csv-export.md` |
| The value of a frontmatter key | Path inside the bundle, with a leading `/` | `changes: /requirements/req-7-report.md` |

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
- **Dates and times**: write dates and times such as `generated.at` in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives one. Without `--at`, the CLI writes UTC (`Z`); that is a correct form, so do not rewrite it
- **Recording dates and times** (ADR-063, ADR-064): do not write `generated` and `verified` by hand. Write them with `adaptrace stamp`. `stamp` writes the content hash (`sha256`) into the record and also updates `modified`. The hash covers the body, `title`, `sources` and the dependency keys; other keys (`state`, `status`, `owner`, `due`, `stale_after`, assessment keys and so on) are not in it. When you show a diff, add that `stamp` writes `generated` (with `--verified`, a `verified` entry) with `sha256`, and updates `modified`. If you write them by hand, the hash is missing or an old hash remains, and `validate` keeps reporting `stale-generated`
  - When you write or change the content of a document (the body, `title`, `sources`, and the dependency keys of a new document) by hand, run `adaptrace stamp <document>... --by <by> --at <datetime> --write` after you finish writing. It writes `generated`. For `by` and `at`, use the values that the skill's steps decide to write in `generated`
  - For a document you reviewed without changing its content, run it with `--verified`. It adds a record to `verified` and does not change `generated`
  - When you create a new document by hand, write `created: { by, at }` in the frontmatter. Use the same values as those you write in `generated`. Then run `stamp`. `stamp` rewrites the `generated` of the template
  - When you change only keys other than the content (`state`, `owner`, `due`, `status`, `stale_after` and so on), do not use `stamp`. Set only `modified` to `{ by: <by>, at: <datetime> }`. Unless the skill's steps say otherwise, `by` is the same `by` the skill writes in `generated`. If there is no `modified`, add it just before `generated`
  - Do not remove an entry of a review request (`review_requested`) by hand. Settle it with `adaptrace settle`, following "When you settle review requests" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `link` and `settle`, write these themselves. If you change the content by hand after that, run `stamp`
  - If `stamp`, `link` or `settle` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`. It writes the current date and time. If the skill's steps say not to drop `--at`, follow those steps
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change, including errors it already had. Check that document's errors with `adaptrace validate`, and fix any it already had first. If there are none, the change leaves a missing target or makes a cycle: go over the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. If you changed only keys other than the content, update only `modified`. To record a review, run it again with `--verified`
  - If `stamp` refuses with a message ending in `edit it by hand`, the frontmatter has a part `stamp` cannot rewrite safely, such as a comment on a record line or a quoted key. Show that part to the user, have them fix it by hand, then run it again. Do not write `generated` and `verified` by hand in this case either
  - If `stamp` refuses with `--at <datetime> is in the future`, the date given to `--at` is later than now; check the date and time you got. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the correct date with the user, show the diff of the fix, get approval, then run it again
  - Do not change documents because of `missing-content-hash` or `unknown-hash-method` from `validate --strict`. Do not write `sha256` by hand. Documents without a hash can be checked with git
- **The version of Adaptrace**: if `stamp`, `link` or `settle` is not in the list of `adaptrace --help`, tell the user to update Adaptrace and stop before writing any record
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff as the output of running it without `--write`; the `sha256` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`) and `sha256`. If they match, write without asking again; if not, show the preview and get approval again. When a target was created in the same work, or updated in it without `--at`, leave out `--at`, so the record is not earlier than the target's `generated.at`. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace settle <document> --because <dependency added> --changed --by human:<ID>`. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `settle`. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. `link` writes `verified`. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. Removing can also be refused when other dependencies are newer than the document (`is older than` in "When the CLI refuses")
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you settle review requests** (ADR-067, ADR-072): settle the requests of a document you reviewed with `adaptrace settle <document> --by human:<ID> --at <datetime>`. It removes the entries and writes `verified` in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. A preview with `--changed` can only run after the approved body is written: get approval together with the body diff. After writing the body, run the preview, and if it matches what was approved apart from the dates and `sha256`, run it with `--write` without asking again
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, every request is settled
  - When the body was fixed in the review too, give `--changed` after fixing it. It writes `generated` instead of `verified`. With `--changed` too, the other newer dependencies are checked
  - Do not run it for a document the user says they cannot judge, nor for a `status: draft` document. Leave the requests, and report the document as needing review
- **When the CLI refuses** (ADR-072): `stamp --verified`, `link` and `settle` refuse when the record would also settle changes nobody reviewed. `stamp` without `--verified` does not check, so record only after reading the changes of the dependencies. Follow the message
  - `is older than <dependency>, which it depends on`: that dependency is newer than the document too. Writing `verified`, or `generated` with `settle --changed`, would also count as the review against its change. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency the message lists, in addition to the `--ack` already given. If they cannot judge, do not run it, and report the document as needing review
  - `has a review request without a hash`: there is an old review request, and what changed beside it cannot be told. Review the whole document, then settle every request with `settle`, without `--because`; give `--changed` if you fixed the body. If `link` refused, run `link` again after that. If `settle --because` refused, this is all
  - `stale-generated`, `its content changed after its latest record`: the content changed without a record. If `settle` refused and the body was fixed in this skill's review, run it again with `--changed`. Otherwise check with the user what changed, record it with `stamp`, then run it again
  - `its latest record has no hash this version reads`: there is no record with a hash this version reads: no record, an old form of one, or a hash from a later version, which `stamp --backfill` cannot write. Record it with `stamp --verified` if the user confirms the content did not change, otherwise with `stamp`, then run it again
  - `its latest record has no hash` (without `this version reads`): record that document alone, then run it again. If the user confirms the content did not change after its latest record, record it with `adaptrace stamp <document> --verified`; `generated` stays. Only when the content changed, record it with `stamp` without `--verified`; downstream documents become review targets. You may suggest `adaptrace stamp --backfill` for the whole bundle, but it writes every document in the bundle without a hash, so say that documents outside this skill change too, and run it only after approval. For a document it cannot write, check with the user and record it with `stamp`
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the part to the user, and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them, then run it again
  - `is a draft`: for `link`, run it again without `--reviewed`. For `settle`, run it for a `status: draft` document after it is approved. If approving is outside this skill, only report it
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `link` and `settle` write to the CLI; do not reorder them by hand. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. If existing documents write a key as a list, use a list even for one value
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on. If there is no bundle, tell the user that existing documents must be brought in first (the skill `adaptrace-adopt`, or the guide "Bringing Adaptrace into an existing repository")
3. Check the current state
   - `adaptrace validate`: note the errors that exist before taking in the request
   - `adaptrace list --type "Change Request" --format json --columns state,requested_by,received_at,changes`: the existing change requests. Use the type name the bundle uses
   - Also get the list of rejected or stopped change requests with the same command and `--status deprecated`. A rejected change request has `status: deprecated`, so it is not in the list above (ADR-063). Use this list too when you choose the number and when you check for the same request
   - Check the values used for `state` in existing change requests. If the values that mean "settled" (approved, rejected and so on) differ from the defaults of `conflicts` (`approved`, `accepted`, `rejected`, `deferred`, `implemented`, `closed`, `done`), confirm with the user and add `--settled <value,...>` to `conflicts` in step 6
   - `adaptrace list --format json --columns type,side,role`: stakeholder documents (documents whose `type` is `Stakeholder` or that have `side`) and documents that are candidates for starting documents
4. Get the current date and time with a time zone, only once (on GNU date, for example, `date --iso-8601=seconds`). Use this value for `generated.at` of every document created this time

## 1. Read the request

You receive the request as text pasted into the conversation or as a file (such as a saved email).

Read the following, put it in a table, and confirm it with the user.

| Item | Where to read it | If unknown |
|---|---|---|
| What is requested | The body | Ask the user |
| Requester | The sender, the signature, the body | Ask the user |
| Time received | The email's `Date:`, the time of the chat post | Ask the user. Do not use the current time |
| One request or several | The body | If several things are requested, suggest one file each |

- Write the time received in the form `2026-03-04T09:30:00+09:00`. Use the time zone of the email's `Date:` as is
- Check whether an existing change request already asks for the same thing. If one does, ask whether to create a new one or to treat this as a record for the existing change request

## 2. Decide the starting documents

The starting documents are the documents this change request changes directly. Write them in `changes`.

- Read the request and the bodies of the bundle's documents, and list candidates. For each candidate, show the grounds (the sentence in the request and the matching part of the document)
- Include only the documents changed directly. Documents reachable from the starting documents through dependencies (decisions, tasks, risks and so on) are found by `estimate`, so do not include them
- The user decides which starting documents to adopt. Ask with choices (multiple selection)
- If no document in the bundle matches (such as a new requirement), say so. You may take in the change request without `changes`. In that case, `conflicts` reports that it cannot compare this change request

## 3. Identify the requester

Identify the requester with a stakeholder document. In `requested_by`, write the path of that document starting with `/`.
`meeting` uses the `side` of this document to separate the people invited to internal meetings from those invited to meetings with the customer.

- Look for the requester among the existing stakeholder documents. Match by display name (`title`) and organization or department. If you find one, confirm that it is the right document
- If you find none, suggest creating a stakeholder document
  - The path is `stakeholders/<id>.md`. Write `<id>` with lowercase Latin letters, digits and `-`
  - Frontmatter: `type: Stakeholder`, `title` (organization or department, and a name if needed), `side` (`internal` or `customer`), `role` (the role)
  - Always ask the user for `side` and `role`. Do not guess them from the email domain or similar
  - Do not write contact details. Write only the name and role
  - After writing, run `adaptrace stamp <stakeholder document> --by <agent>/<model ID> --at <date and time obtained in step 0> --write` ("Recording dates and times" in "Shared conventions")

```yaml
---
type: Stakeholder
title: Customer B Corp., Accounting Department
side: customer
role: Ordering contact
created: { by: <agent>/<model ID>, at: <date and time obtained in step 0> }
generated: { by: <agent>/<model ID>, at: <date and time obtained in step 0> }
---
```

## 4. Create the change request document

From what has been decided so far, show the diff of the change request document and write it only after approval.

- The path is `change-requests/<number>-<summary>.md`. Number it in line with the existing change requests (if they go up to `cr-010`, the next is `cr-011`). Write `<summary>` briefly with lowercase Latin letters, digits and `-`
- Use the same `type` name as the existing change requests (`Change Request` by default)
- Set `state` to the value that means "received". Use the value the existing change requests use. If there is none, recommend `submitted`
- After writing, run `adaptrace stamp <change request> --by <agent>/<model ID> --at <date and time obtained in step 0> --write` ("Recording dates and times" in "Shared conventions")

```yaml
---
type: Change Request
title: Also allow the monthly report to be exported as CSV
state: submitted
requested_by: /stakeholders/b-corp.md
received_at: 2026-03-04T09:30:00+09:00
changes: /requirements/req-7-report.md
created: { by: <agent>/<model ID>, at: <date and time obtained in step 0> }
generated: { by: <agent>/<model ID>, at: <date and time obtained in step 0> }
---

# Also allow the monthly report to be exported as CSV

## The request

(The key points of the request. Keep the requester's words as much as possible)

## Receipt record

- Received via: email (subject "…")
```

- In the body, write the key points of the request. You may quote the text of the request, but remove contact details and the signature
- Do not write the impact estimate or the judgments against other change requests in the body
- Use a scalar for `changes` with one entry and a block-style list for two or more
- For each new document, add a one-line link of the form `* [display name](file name)` to the `index.md` of its directory. If you create a new directory (such as `stakeholders/`), create its `index.md` and add a link to it in the root `index.md` too
- Ask whether to add one line to `log.md` about taking in the request. If you add it, write it under a heading for today's date (`## YYYY-MM-DD`) in the form `* **Creation**: <description>`, newest first. Write the description in the same language as the bundle's documents

After writing, run `adaptrace validate`. If there are more errors than in step 0, explain the cause and show a diff that fixes them.

## 5. Estimate the impact

Do not run `estimate` for a change request without starting documents (`changes`). `estimate` fails. In that case, report that the affected documents cannot be shown because there are no starting documents, and go to step 6.

1. Of the `state` values of Tasks and Milestones, decide which mean done. `estimate` uses these values to find the finished tasks that would need rework and the milestones whose due dates are affected (ADR-063, ADR-073)
   - Check the `state` values Tasks and Milestones use with `adaptrace list --format json --columns type,state`. A document whose `state` is an empty string (`""`) has no `state`
   - A Milestone with no `state`, and a Milestone with `status: draft`, are judged as not finished, whatever `--done` says. If one waits for a task reached, it is listed among the milestones at risk. Do not use them to decide the finished values. If no Milestone is left to judge from, decide from how the Tasks use the values alone. But in a bundle where the Backlog.md item below applies, values in `statuses` follow that item
   - Start from the default values (`done`, `closed`, `implemented`), and add or remove values as follows
   - If the bundle uses a default value to mean not done, remove it. In a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`, both for removing and for asking the user. For example, `implemented` used for "implemented, waiting for tests" is not done. Check the meaning by reading the bodies of the Tasks and Milestones that use the value. If the bodies do not tell, ask the user
   - If a value outside the default clearly means done by its name (such as `completed`), add it
   - If you are unsure about a value, ask the user
   - If the list becomes empty, `--done` cannot be used, so ask the user for the done values
   - If Tasks and Milestones use the same value with different meanings, one list cannot judge both correctly. Tell the user and ask which meaning to decide the list by. In the report, say that documents using that value may be judged wrongly. But in a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`: do not ask, and do not write this in the report
   - If the list differs from the default, add `--done <value,...>` to `estimate`. `--done` replaces the default, so list all the values (example: `--done done,closed,completed`)
   - These values are apart from the settled values of change requests (`--settled` of `conflicts` in step 6)
   - Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when the last status is only symbols. They also do not apply when you cannot read `config.yml`, or cannot read it as YAML; write that in the report. They also do not apply when `estimate` warns `config.yml could not be read` or `is not a directory`. The first time one of these warnings appears, start again from step 5.1, once. After that, go on without this item, and write the warning in the report. If the user named a directory, keep giving the same `--backlog` value to `estimate`, even when this item does not apply and after starting again. In a bundle run with Backlog.md whose `config.yml` has at least one string value in `statuses`, and whose last status is not only symbols, the done values of Tasks change with them (ADR-073, ADR-074). The last status is finished whatever `--done` says. The ones before it are not finished even in `--done`. Other types do not change
     - In this bundle, decide whether to take a value in `statuses` out of `--done`, or add it, by how Milestones use it only. The Milestones here are the ones the item above keeps for deciding. For Tasks, follow the judgment of `estimate` whatever that decision is. For values in `statuses`, do not ask the user about a difference between Tasks and Milestones. A value no Milestone uses stays as in the default list. Decide values not in `statuses` by how Tasks and Milestones use them, as before. This item comes before the other items
     - Read `config.yml` in the Backlog.md directory, and note the values of `statuses` in order. "Values in `statuses`" in this section means these values and their conversions as `sync` does (`In Progress` becomes `in_progress`). If the directory is not `backlog`, give `--backlog <directory>` to `estimate`
     - If how Tasks are used seems to differ from the order in `config.yml` (such as a middle status used to mean finished), write it in the report. This skill neither judges the difference nor corrects the results
2. Run `adaptrace estimate --request <change request> [--done <value,...>] [--backlog <directory>]`. Starting from the documents in `changes`, it shows the documents reached, the count per type, the people involved, the milestones whose due dates are affected, and the finished tasks that would need rework
3. Read the bodies of the starting documents and the documents reached, and decide the following for each document
   - Whether a review is needed (needed, probably needed, probably not needed), and why
   - If needed, the size (small, medium, large) and a rough effort (person-hours)
   - Keep in the table every finished task that `estimate` shows as reopened (`reopens`). In the reason column, write that `estimate` judged it reopened
     - Even when you judge that it needs no rework, report the `estimate` judgment unchanged. Put your own judgment in the review column. Put its grounds in the reason column
     - When whether it needs rework depends on an assumption not yet decided, write in the effort column the effort if it is reworked. Leave this effort out of the total, and write it separately as effort that changes with the assumption. Once the user decides the assumption in step 4, follow it to decide whether to include the effort in the total
4. Before making the table, confirm the assumptions of the estimate with the user
   - Assumptions are things that affect the estimate but are not written as decided in either the request or the documents. For example, which system or vendor to use, or how much is in scope this time
   - What the documents show to be possible ("the service we use also has that feature" and so on) is not "what has been decided". Show it as an assumption and get confirmation
   - For each assumption, show what you guessed and the grounds, and ask "May I estimate on this assumption?" If the user has not decided, write in the estimate where the effort changes if the assumption changes
5. Put the result in a table. Also write the total effort, the assumptions confirmed, and the assumptions not yet decided

| Document | Review | Size | Rough effort | Reason |
|---|---|---|---|---|
| `requirements/req-7-report.md` | Needed | Small | 1 person-hour | Add CSV to the output formats |

- The estimate is this agent's judgment. In the report, say that it is material for a decision, not a final estimate
- Do not use `--llm`. This agent makes the needed judgments itself

## 6. Check for overlapping change requests

1. Run `adaptrace conflicts --format json` and take the pairs that include this change request. Change requests whose `state` is a settled value (`approved`, `rejected` and so on) are not included
2. For each pair, read the bodies of the two change requests and of the documents both change, and judge the pair as one of these four
   - `conflict`: they cannot both be done
   - `duplicate`: they ask for the same thing (even in different words or from different people)
   - `compatible`: they can both be done
   - `unclear`: the documents alone are not enough to judge
3. For each pair, write the reason and the points to decide in discussion
4. Put the result in a table. Make one row per pair, and write exactly one of the four values in the judgment column

| Pair | Judgment | Reason | Points to decide in discussion |
|---|---|---|---|
| `cr-009` and `cr-011` | conflict | `cr-009` makes the report PDF only; `cr-011` adds CSV | Which one takes priority |

- If there are no overlapping pairs, say so
- A change request without starting documents cannot be checked for overlaps. Report that. `conflicts` shows only documents whose type is `Change Request` as change requests it cannot compare (`unlinked` in the JSON). If the type name differs, they do not appear in `unlinked` either, so do not wrongly report "no overlaps". A change request with `changes: null` (such as a new feature) is in `noChanges`, not `unlinked`. It changes no existing document, so report that overlaps cannot be checked
- The judgment is material for discussion, not a decision

## 7. Report

Report the following together. Report in the conversation; do not write it to a file.

- The documents created (change request, stakeholder) and the result of `validate`
- The starting documents and the impact estimate (the table and total from step 5)
- What step 5.1 says to write in the report: a `config.yml could not be read` or `is not a directory` warning, the note on a value that Tasks and Milestones use with different meanings, and a mismatch between the Backlog.md `statuses` and how Tasks use them
- Overlapping change requests, their judgments, and the points to decide in discussion (step 6)
- What the user decides later (whether to approve, whom to discuss with and so on)

If there are overlapping pairs, ask whether to prepare a discussion meeting. If so:

1. Start with an internal meeting: `adaptrace meeting <this change request> <overlapping change request>... --audience internal`
2. Show the user the candidate participants, the agenda and the `Meeting` draft. If anyone is marked as needing confirmation before being invited, tell the user
3. Ask whether to save the draft as a file, and after approval run the command with `--write`. Treat it as approval only when the user clearly answers "save it as a file". If the user answers "whatever you recommend" or "up to you", show the recommendation and the reason, and ask again
   - `--write` needs the day the meeting is planned for (`--date 2026-12-02`) and the meeting's name (`--name`). When the user says to save it as a file, ask them. Pass a Japanese name (example: 「顧客A様B部会定例」) to `--title`. Use a short name in lowercase letters, digits and `-` for `--name` (example: `a-corp-b-weekly`). If the user answers only with a Japanese name, propose a short name and get it approved with the path in the next preview. A tentative day and name are fine. To change them later, create a new draft and replace the old one with `adaptrace supersede <old draft> <new draft>`. The documents that pointed to the old draft get a review request (`review_requested`) and appear in `stale` until the request is settled. Do not use the skill `adaptrace-supersede`, which is for replacing decisions.
   - Also give `--by <agent>/<model ID>` (`generated.by` in "Shared conventions"). Leave `generated.at` as the CLI writes it (UTC); do not rewrite it by hand.
   - Before `--write`, run the command again with `--date`, `--name` and `--title`, without `--write`. Show the path and the title it will write, and add `--write` after approval. If the path already exists, show that document and ask whether it is for the same meeting. If it is, use it instead of creating a new one. If its `depends_on` does not have this change request, add it with `adaptrace link <that document> --add depends_on=<change request> --by human:<ID>`. `<ID>` is the ID of the person who judges whether it matches the agenda; ask the user. The dependency is new, so follow "When you change dependencies" in "Shared conventions": ask whether the agenda in the body matches it. For a `status: draft` document, do not ask, and run it without `--reviewed`: it is reviewed when it is approved. If it is another meeting, ask for another name.
4. `--write` creates only the `Meeting` draft file. Next, show the following as a diff and write it after approval
   - Add a link to the draft to the `index.md` of the directory where the draft was placed (`meetings/` by default). If the directory is new, create its `index.md` and add a link to it in the root `index.md` too
   - Ask whether to record in `log.md` that the meeting draft was created
   - After adding, run `adaptrace validate`
5. Do not schedule the meeting or send invitations. People do that
