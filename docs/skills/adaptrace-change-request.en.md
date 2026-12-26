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

## The common path

The most common case is taking in one request received by email or chat as a change request.

1. Check how to run Adaptrace, where the bundle is, and the version of Adaptrace. Check the current state with `validate` and `list`, and get today's date (step 0)
2. Read the request, and confirm what it asks for, who requested it and when it was received, as a table (step 1)
3. List candidate starting documents with their grounds, and let the user choose (step 2)
4. Look for the stakeholder document for the requester. If there is none, suggest creating one (step 3)
5. Create the change request document with `new`. Show the preview, and write it with `--write` after approval. Add a link to `index.md` (step 4)
6. Estimate the impact with `estimate`. Decide the done values, and confirm the assumptions of the estimate with the user (steps 5.1 to 5.4)
7. Check overlapping change requests with `conflicts`, and judge each pair (step 6)
8. Report the results. If there are overlapping pairs, ask whether to prepare a meeting to discuss them (step 7)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6)
- If the user leaves a decision to you ("whatever you recommend"), that is not approval to write. Show the recommendation as a diff and ask again whether you may write it
- **Do not approve or reject change requests.** Set `decision_state` to the value for "received". People make the decision. The estimates and judgments this skill shows are material for that decision
- Do not guess facts that are not in the request (the requester's organization, the time it was received, the starting documents and so on). If you do not know, ask
- **Do not write contact details in the bundle.** Do not write email addresses, phone numbers or signatures in the change request document or in stakeholder documents
- The impact estimate and the judgments against other change requests are internal analysis. Do not write them in the change request document. Put them in the report to the user. The change request document is a record of the request as received
- Do not change existing documents (other change requests, requirements, decisions and so on). If you think a change is needed, put it in the report
- Commit and push only when the user asks
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer

## How to write paths

| Where | How to write | Example |
| --- | --- | --- |
| A document passed to a command | The path in the bundle. A leading `/` and `.md` may be there or not; this skill writes it without `/` and with `.md` | `adaptrace estimate --request change-requests/cr-011-csv-export.md` |
| The value of a frontmatter key | Path inside the bundle, with a leading `/` | `changes: /requirements/req-7-report.md` |

## Shared conventions

Shared rules of the Adaptrace skills. The rules used only in some situations are in `reference.md` in the folder of this skill (the folder of this SKILL.md) (ADR-117). When a situation the pointers below name comes up, read that section of the file before going on.

- **How to write commands**: in this skill, `adaptrace` stands for the way to run Adaptrace decided in step 0. When you run it, replace `adaptrace` with that command and write it out in full every time (example: `bun ~/tools/adaptrace/src/cli.ts validate`). Write only one command in each run. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`: some environments reject them or ask for approval. Commands that only read (`validate`, `stale`, previews without `--write` and so on) may run in parallel. Do not run commands that write (such as those given `--write`) in parallel. Run them one at a time, and check the result before running the next. When a command fails, the tool result shows the exit code. Read files with a file-reading tool (such as Read), not the shell. Run commands at the root of the repository you are working in, because the default bundle location and the paths you pass are relative to the root. Put free-text values (`--title`, the values of `--set`, `--reason`, `--message` and so on) in single quotes (`'`) (ADR-123): the text may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the value as `'\''`. For `--set`, quote the key too (`--set 'summary=<text>'`)
- **Where the Adaptrace specification and guides are**: they are in the Adaptrace repository, not in the repository you are working in. Look in this order
  1. If Adaptrace runs as `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`
  2. If the `adaptrace` command was installed with `bun add -g`, they are in `~/.bun/install/global/node_modules/adaptrace/docs/` by Bun's default
  3. If you installed this skill as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`)
  4. If none of these exists or you cannot read them, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If you cannot read that either, ask the user instead of guessing
  - When you are unsure about the rules for types, keys, or the values of `work_state` and `decision_state`, read the specification before writing a document
- **`generated.by`**: if the skill's steps have a rule for `by`, follow it (for example, a review record names the person who made the call). Otherwise, a document written by an agent uses `<agent>/<model ID>` (example: `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use only `<agent>` (example: `claude-code`). If the user wants their own name, use `human:<ID>`
- **Dates and times** (ADR-112): the commands write the time of a record as the current time. Do not give `--at`. The commands choose a time after the earlier records. They write it in the time zone of `timezone` in the bundle's `adaptrace.yml`, or in UTC (`Z`) without one. Both are correct forms, so do not rewrite them. Give `--at` only when the skill's steps or this section decide to keep an original time, such as when the first record of a document without records is written with the time its content was written. Then write it in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`)
- **Progress and the state of a decision** (ADR-136): the progress of work goes in `work_state`, and the state of a decision in `decision_state`. `work_state` is for a Task, an Issue, a Risk, a Milestone and carrying out a change request. `decision_state` is for a Decision, an Approval and the decision on a change request. The `state` of v3.x is not read; where one is left, `validate` warns with `legacy-state`
- **Documents of the types that are not rewritten** (ADR-134, ADR-135, ADR-138): a document of a type such as a decision (Decision) or minutes (Meeting) is a draft until its content is finalized. Neither the body nor the `title` of a finalized document can change. A new document replaces the whole of it (`supersedes`) or amends a part (`amends`)
  - A new document is a draft even without `status: draft`. The CLI refuses to remove `status` from one that has `status: draft`. Check the phase and what can be done with `adaptrace show <document>`
  - Where a rule about `link`, `review`, `stamp` or `progress` says "a document with `status: draft`", it includes these documents that are not finalized
  - When a draft decision has an approved or rejected value such as `decision_state: accepted`, `validate` warns with `decision-state-mismatch`. The warning goes once the decision is finalized. Tell the user that it stays until then, and do not remove the value
  - Finalize with `adaptrace finalize <document> --by human:<ID>`. For a decision (Decision) or an approval (Approval), also give `--decision-state <value>`. **Finalize only after the user has approved both the content of the document and what finalizing does.** Approval to create the document, or an answer such as "whatever you recommend", is not approval to finalize. Do it in this order
    1. Ask the user who agreed, on what day, and which document shows it (such as the minutes), and pass only what is known with `--agreed-by`, `--agreed-at` and `--basis`. `--agreed-by` is the name or the `human:<ID>` of who decided, or the name of the meeting; if one person decided alone, write that person. None can be added after the document is finalized. Do not fill them in by guessing. When you asked and the user has none, you may finalize with it still shown in `confirm`
    2. Run it without `--write` and tell the result in sentences: that the body and the `title` cannot change once finalized, the documents it retires (`retires`), those it amends (`amends`), those that come up for review (`to review`), the dependencies of the old document that are not taken over (`left out`), other drafts aimed at the same document (`also a draft`), what to confirm (`confirm`), and every other line shown before the diff
    3. After approval, run the same command with `--write`. If it is not approved, leave the document as a draft and say so in the report
  - A replacement or an amendment takes effect when the new document is finalized. Until then the old document stays in effect, and its dependents do not change. Do not change `status` by hand instead. To replace a decision or amend a part of it, guide the user to the skill `adaptrace-supersede`. If the skill's steps have a rule, follow it
  - Take back a finalize done by mistake with `adaptrace revoke <document> --reason '<reason>' --by human:<ID>`. Ask the user for the reason. Tell every line the preview shows before the diff, such as the documents in effect again (`restores`) and those that still point to the revoked document (`named by`), and add `--write` after approval. A revoked document cannot be made a draft again. If the decision has only changed, do not revoke it; replace it with a new document
  - If `validate` reports `competing-decisions`, several decisions compete. Do not decide which one to keep, and recommend none. Show the records and commands that `adaptrace show <document>` lists, and have the person in a position to decide choose
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): nothing in an existing document is rewritten by hand: the body is passed with `--body-file`, and the frontmatter is changed with commands. The commands write `generated` and `verified`. They write the hash of the content to `content_sha256`, and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`work_state`, `decision_state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. A record written by hand does not change `content_sha256`, so `validate` keeps reporting `stale-generated`. `dependency_versions` records, for each dependency, its version at the last review (ADR-092). Commands write it; it is not in the hash. Do not write it by hand. In each entry, `by` and `at` are the dependency's version, and `of` is the short form of the document's own `content_sha256` when the entry was written. When it shows in a diff, explain it to the user as the record of which version of each dependency the document was reviewed against
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set '<key>=<value>' --unset <key> --by <by>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and write `supersedes` and `amends` with `--set` of `new` in a new document, or add them to an existing draft with `adaptrace link`; remove them with `adaptrace link --remove`. Change the `decision_state` of a change request with `adaptrace decide` (its value at creation is written with `--set` of `new`). `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`, `decisions`, `finalized`); `resource_sha256` is recorded with `review --files`
  - Do not rewrite the body of an existing document by hand (ADR-111). First write the current body to `<document path>.body` beside the document with `adaptrace body <document> --write` (ADR-119). `body --write` does not change the document, so it may run before the approval; you may tell the user that the document is not changed yet. In that `.body`, change only what is to change, with the tool that edits files (Edit, for example). Do not write the whole body again. Do not write a frontmatter. When the skill's steps or `reference.md` say to write the body of an existing document to `.body`, make it this way too. The `.body` of a new document, and a `.body` made from a file (step 5.2 of adopt, for example), are made by their own steps, not this way. If the body diff in the preview also has a change of only the blank line after the frontmatter or the final newline, that is the form the command writes: go on. If `body` refuses with `body-exists`, a `.body` of earlier work is left: show it to the user and ask whether to give it or remove it. If it refuses with `unsafe-edit`, leave the change of the body to the user. Pass that `.body` with `--body-file` to the command that records it: a review with `adaptrace review <document> --body-file <.body path> --by human:<ID>` ("When you record a review" below), and a change that is not a review (an addition to the body in the skill's steps, for example) with `adaptrace stamp <document> --body-file <.body path> --by <by>`. Use the `by` the skill's steps decide for `generated`
    - Run without `--write`, it previews the diff of the body and the record, and changes no document. Get approval on that output, then run it with `--write`. The command writes the body and the record at once, and removes the `.body`. The `.body` may be written before approval
    - If approval is not given, fix the `.body` and preview again, or delete it. This command has not changed the document. But an earlier operation already written (`link` or `set`) stays: tell the user so, and write it in the report. Delete any other `.body` that will not be run with `--write`, such as when a command refuses and it is decided not to run it, and write it in the report. If it says "was not removed", the `.body` changed after it was read; the document is written, so show the `.body` to the user and ask what to do with it
  - Create a new document with `adaptrace new` (ADR-110). Do not create one by writing its frontmatter by hand. Do as follows
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. The `.adaptrace/` in the examples and in the skill's steps is the default location of the bundle; when the bundle is elsewhere, use that directory. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title '<title>' --set '<key>=<value>' --body-file <the .body path> --by <by>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by`, use the value the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
  - Do not write review request (`review_requested`) entries, `content_sha256` or `sha256` by hand, nor delete them by hand
  - In the following situations, read "Recording dates and times, and changing the frontmatter (continued)" in `reference.md` first and follow it: changing `sources` with `set`, adding a source with `resource` or `url`, recording a body the user changed by hand, and `validate` reporting `missing-content-hash` or `unknown-hash-method`
- **Preparation**: do the following at the start of step 0 of each skill. If step 0 of the skill has another rule, follow it
  1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("How to write commands")
  2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on. Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found, first follow what "The version of Adaptrace" says about `candidates`. Then follow what step 0 of the skill says to do when there is no bundle. If step 0 says nothing, ask the user where the bundle is
  3. `init` writes the time zone of this machine as `timezone` in `adaptrace.yml`. When you create a bundle with `init`, say so before asking for approval. After creating it, show the user the name in `bundle.timezone` of `info`, and ask whether it is right as a question before writing any record, and get the answer. Mentioning the name in a report does not count as confirming it. You may ask it together with other questions. To use another name, run `adaptrace config --set 'timezone=<name>'`; not to write it, run `adaptrace config --unset timezone`. Run it without `--write` to show the diff, and with `--write` after approval. When it is not written, handle it as "The version of Adaptrace" says for `timezone` being `null`
  4. Decide today's date. While the bundle is not found (`found` is `false`), do not decide it, nor ask for the time zone. Decide it with `info` run again after the location of the bundle is settled or `init` created it. Use `bundle.today` of `info`. If it is `null`, confirm the time zone as "The version of Adaptrace" says, and use `bundle.today` of `info` run again with `--timezone`. You need not run `today`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them for the time zone either. Use today's date for the date in `log.md` and for the judgements the steps of the skill make (due dates and so on). Do not use it for `--at` of the commands
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body`, `body-file`, `config`, `decide`, `dedupe`, `finalize`, `index`, `log`, `new-at`, `new-files`, `refused-json`, `revoke`, `show`, `split-state`, `sync-statuses`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `ok` and `timezone` is `null`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) before writing any record, as for `no-timezone` in "`log.md`". If the bundle's times have an offset other than `Z`, you may show the names that fit. Also ask whether to write it in `adaptrace.yml`. If so, run `adaptrace config --set 'timezone=<name>'` without `--write` to show the diff, and after approval run it with `--write` (ADR-118); `config` replaces an existing line. `adaptrace.yml` is a setting, not a document, so it needs no record. In every skill, this write is an exception to the files "Rules" lets it write; list it among the files written in the report. Then run `info` again. If not, run `adaptrace info --timezone <name> --format json` again; `bundle.today` gives today's date. Tell the user that the times the commands write will be in UTC (`Z`) and mix with the existing `+09:00` and so on, which is a correct form, and give `--timezone <name>` to every `info`, `today` and `log` from then on. Either way, if the name is not accepted, the command refuses it as a usage error: confirm the name with the user again
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the skill `adaptrace-migrate` (if it is not installed, show the command in `migrate`), and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - Decide today's date as step 4 of "Preparation" says
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`. Then you need not read `reference.md`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message. But when the steps of the skill say an error of a preview may be shown as a proposal (`dependency-target` in the preview of `new` whose target is not written yet, and so on), follow the steps for that error. You need not read `reference.md`
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `sync`, `stamp`, `set`, `link`, `review` and `decide` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Asking whether to record it and approving the line are this one confirmation. When you showed the line together with the diffs of other writes and got approval, run it without `--write` just before writing, and if the line is the one shown, run it with `--write` without asking again. Put the value of `--message` in single quotes ("How to write commands"). Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `info`, `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. Decide today's date as step 4 of "Preparation" says (ADR-114, ADR-115). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **`index.md`**: add the link to a new document to the `index.md` of its directory with `adaptrace index <document>... --format json` (ADR-120). The CLI decides the form and the place of the line, so do not write `index.md` by hand. `index` takes the document's `title` for the display name, so run it after the document is written with `--write`. When you ask approval to create the document, also say that one line with a link will be added to the index. If the directory has no `index.md`, also say that an `index.md` will be made, with its heading (the value given to `--heading`, or the English name of a directory that `init` makes), and that one line with a link to it will be added to the parent's `index.md`. That approval covers these writes too. After creating the document, run `index` without `--write`. If the diff is only what you said, you may run it with `--write` right away, without showing the diff. This comes before any rule elsewhere in the skill (in its rules or its steps) to show a diff and get approval before writing. If the diff has anything you did not say, show the diff and get approval before adding `--write`. If the directory has no `index.md`, `index` makes one with a heading, and adds a link to it to the parent's `index.md`. The heading is the English name (`Requirements` and so on) for a directory that `init` makes (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For any other directory, give `--heading <heading>`; without `--heading`, the command ends with a usage error. Give the heading without `#` (`--heading Stakeholders`). When two or more new `index.md` files would be made, run it once per directory. Documents added to an existing `index.md` may go in the same run. A document listed in `present` of the output already has a link, and nothing was written for it. To remove a link from an index, use `--remove <path>`. If `index` refuses, act as "When the CLI refuses" in `reference.md` says
- **The ID of the person who decides**: for any `--by`, use a `human:<ID>` value only after asking the user or getting the user's confirmation. Do not use a value guessed from the git user name or the existing records without confirmation. Whose ID it is (the person who decided, the user who asked, and so on) and where to show a proposal follow the skill's steps. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Do "Preparation" in "Shared conventions". If there is no bundle, tell the user that existing documents must be brought in first (the skill `adaptrace-adopt`, or the guide "Bringing Adaptrace into an existing repository")
2. Check the current state
   - `adaptrace validate`: note the errors that exist before taking in the request
   - `adaptrace list --type "Change Request" --format json --columns decision_state,requested_by,received_at,changes`: the existing change requests. If the bundle has change requests under another name (such as `change request`), run it with that name too
   - Also get the list of cancelled change requests with the same command and `--status deprecated`. A rejected change request is not deprecated, so it is in the list above. Use this list too when you choose the number and when you check for the same request
   - Check the values used for `decision_state` in existing change requests. `conflicts` treats a value that looks settled (approved, rejected and so on) as undecided when it is neither a default (`accepted`, `approved`, `rejected`, `deferred`) nor in `decision_states` of `adaptrace.yml`. Confirm its meaning with the user and add `--settled <value,...>` to `conflicts` in step 6. `--settled` replaces the defaults and `decision_states`, so list every settled value
   - `adaptrace list --format json --columns type,side,role`: stakeholder documents (documents whose `type` is `Stakeholder` or that have `side`) and documents that are candidates for starting documents

## 1. Read the request

You receive the request as text pasted into the conversation or as a file (such as a saved email).

Read the following, put it in a table, and confirm it with the user.

| Item | Where to read it | If unknown |
| --- | --- | --- |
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
  - Create it with `adaptrace new` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Give `--type Stakeholder`, `--title` (organization or department, and a name if needed), `--set 'side=<internal or customer>'` and `--set 'role=<the role>'`
  - Always ask the user for `side` and `role`. Do not guess them from the email domain or similar
  - Do not write contact details. Write only the name and role
  - The body may be the heading alone. Then give no `--body-file`: `new` writes the heading of `title`
  - Give `--by <agent>/<model ID>`. Show the output of running it without `--write` as the diff, and run it with `--write` after approval
  - The change request points to this stakeholder document with `requested_by`, so write this document first. `new` does not check that the target of `requested_by` exists. Before writing the change request, check that the path given to `requested_by` is that of a document in the `list` of step 0, or of the document written here

```bash
adaptrace new stakeholders/b-corp.md --type Stakeholder --title 'Customer B Corp., Accounting Department' --set side=customer --set 'role=Ordering contact' --by <agent>/<model ID>
```

## 4. Create the change request document

From what has been decided so far, create the change request document with `adaptrace new` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Write the body to `.adaptrace/change-requests/<file name>.md.body`, and show the output of running it without `--write` as the diff. Run it with `--write` only after approval.

- The path is `change-requests/<number>-<summary>.md`. Number it in line with the existing change requests (if they go up to `cr-010`, the next is `cr-011`). Write `<summary>` briefly with lowercase Latin letters, digits and `-`
- Use `Change Request` as the `type`: `decide`, which records the decision, accepts this name only. If the existing change requests use another name, tell the user, and write it in the report. This skill does not change the name in existing documents
- Set `decision_state` to the value that means "received". Use the value the existing change requests use. If there is none, recommend `submitted`
- Give `--by <agent>/<model ID>`

```bash
adaptrace new change-requests/cr-011-report-csv.md --type "Change Request" --title 'Also allow the monthly report to be exported as CSV' --set decision_state=submitted --set requested_by=/stakeholders/b-corp.md --set received_at=2026-03-04T09:30:00+09:00 --set changes=/requirements/req-7-report.md --body-file .adaptrace/change-requests/cr-011-report-csv.md.body --by <agent>/<model ID>
```

An example of the body written to `.adaptrace/change-requests/cr-011-report-csv.md.body`:

```markdown
# Also allow the monthly report to be exported as CSV

## The request

(The key points of the request. Keep the requester's words as much as possible)

## Receipt record

- Received via: email (subject "…")
```

- In the body, write the key points of the request. You may quote the text of the request, but remove contact details and the signature
- Do not write the impact estimate or the judgments against other change requests in the body
- With two or more starting points, repeat `--set 'changes=<starting point>'` for each. `new` writes them as a list
- After creating each new document, add a link to it to the `index.md` of its directory with `adaptrace index` ("`index.md`" in "Shared conventions"). For a new directory (such as `stakeholders/`), give its heading with `--heading`
- Ask whether to add one line to `log.md` about taking in the request. If you add it, use the label `Creation` and write it with `adaptrace log` ("`log.md`" in "Shared conventions"). Write the description in the same language as the bundle's documents

After writing, run `adaptrace validate`. If there are more errors than in step 0, explain the cause and show a diff that fixes them.

## 5. Estimate the impact

Do not run `estimate` for a change request without starting documents (`changes`). `estimate` fails. In that case, report that the affected documents cannot be shown because there are no starting documents, and go to step 6.

1. Of the `work_state` values of Tasks and Milestones, decide which mean done. `estimate` uses these values to find the finished tasks that would need rework and the milestones whose due dates are affected (ADR-063, ADR-073)
   - Check the `work_state` values Tasks and Milestones use with `adaptrace list --format json --columns type,work_state`. A document whose `work_state` is an empty string (`""`) has no `work_state`
   - A Milestone with no `work_state`, and a Milestone with `status: draft`, are judged as not finished, whatever `--done` says. If one waits for a task reached, it is listed among the milestones at risk. Do not use them to decide the finished values. If no Milestone is left to judge from, decide from how the Tasks use the values alone. But in a bundle where the Backlog.md item below applies, values in `statuses` follow that item
   - Start from the default values (`done`, `closed`, `implemented`), and add or remove values as follows
   - If the bundle uses a default value to mean not done, remove it. In a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`, both for removing and for asking the user. For example, `implemented` used for "implemented, waiting for tests" is not done. Check the meaning by reading the bodies of the Tasks and Milestones that use the value. If the bodies do not tell, ask the user
   - If a value outside the default clearly means done by its name (such as `completed`), add it
   - If you are unsure about a value, ask the user
   - If the list becomes empty, `--done` cannot be used, so ask the user for the done values
   - If Tasks and Milestones use the same value with different meanings, one list cannot judge both correctly. Tell the user and ask which meaning to decide the list by. In the report, say that documents using that value may be judged wrongly. But in a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`: do not ask, and do not write this in the report
   - If the list differs from the default, add `--done <value,...>` to `estimate`. `--done` replaces the default, so list all the values (example: `--done done,closed,completed`)
   - These values are apart from the settled values of change requests (`--settled` of `conflicts` in step 6)
   - Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when the last status is only symbols. They also do not apply when you cannot read `config.yml`, or cannot read it as YAML; write that in the report. They also do not apply when `estimate` warns `config.yml could not be read` or `is not a directory`. The first time one of these warnings appears, start again from step 5.1, once. After that, go on without this item, and write the warning in the report. If the user named a directory, keep giving the same `--backlog` value to `estimate`, even when this item does not apply and after starting again. In a bundle run with Backlog.md whose `config.yml` has at least one string value in `statuses`, and whose last status is not only symbols, the done values of Tasks change with them (ADR-073, ADR-074). The last status is finished whatever `--done` says. The ones before it are not finished even in `--done`. Other types do not change
     - In this bundle, decide whether to take a value in `statuses` out of `--done`, or add it, by how Milestones use it only. The Milestones here do not include Milestones with no `work_state` or with `status: draft`. For Tasks, follow the judgment of `estimate` whatever that decision is. For values in `statuses`, do not ask the user about a difference between Tasks and Milestones. A value no Milestone uses stays as in the default list. Decide values not in `statuses` by how Tasks and Milestones use them, as before. This item comes before the other items
     - Read `config.yml` in the Backlog.md directory, and note the values of `statuses` in order. "Values in `statuses`" in this section means these values and their conversions as `sync` does (`In Progress` becomes `in_progress`). If the directory is not `backlog`, give `--backlog <directory>` to `estimate`
     - If how Tasks are used seems to differ from the order in `config.yml` (such as a middle status used to mean finished), write it in the report. This skill neither judges the difference nor corrects the results
2. Run `adaptrace estimate --request <change request> [--done <value,...>] [--backlog <directory>]`. Starting from the documents in `changes`, it shows the documents reached, the count per type, the people involved, the milestones whose due dates are affected, and the finished tasks that would need rework
3. Read the bodies of the starting documents and the documents reached, and decide the following for each document
   - Whether a review is needed (needed, probably needed, probably not needed), and why
   - If needed, the size (small, medium, large) and a rough effort (person-hours)
   - Keep in the table every finished task that `estimate` shows as reopened (`reopens`). In the reason column, write that `estimate` judged it reopened
     - Even when you judge that it needs no rework, report the `estimate` judgment unchanged. Put your own judgment in the review column. Put its grounds in the reason column. Write 0 person-hours as the effort
     - When whether it needs rework depends on an assumption not yet decided, write it, like the other documents, as a place where the effort changes with the assumption
4. Before making the table, confirm the assumptions of the estimate with the user
   - Assumptions are things that affect the estimate but are not written as decided in either the request or the documents. For example, which system or vendor to use, or how much is in scope this time
   - What the documents show to be possible ("the service we use also has that feature" and so on) is not "what has been decided". Show it as an assumption and get confirmation
   - For each assumption, show what you guessed and the grounds, and ask "May I estimate on this assumption?" If the user has not decided, write in the estimate where the effort changes if the assumption changes
5. Put the result in a table. Also write the total effort, the assumptions confirmed, and the assumptions not yet decided

| Document | Review | Size | Rough effort | Reason |
| --- | --- | --- | --- | --- |
| `requirements/req-7-report.md` | Needed | Small | 1 person-hour | Add CSV to the output formats |

- The estimate is this agent's judgment. In the report, say that it is material for a decision, not a final estimate
- Do not use `--llm`. This agent makes the needed judgments itself

## 6. Check for overlapping change requests

1. Run `adaptrace conflicts --format json` and take the pairs that include this change request. Change requests whose `decision_state` is a settled value (`approved`, `rejected` and so on) are not included
2. For each pair, read the bodies of the two change requests and of the documents both change, and judge the pair as one of these four
   - `conflict`: they cannot both be done
   - `duplicate`: they ask for the same thing (even in different words or from different people)
   - `compatible`: they can both be done
   - `unclear`: the documents alone are not enough to judge
3. For each pair, write the reason and the points to decide in discussion
4. Put the result in a table. Make one row per pair, and write exactly one of the four values in the judgment column

| Pair | Judgment | Reason | Points to decide in discussion |
| --- | --- | --- | --- |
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
   - `--write` needs the day the meeting is planned for (`--date 2026-12-02`) and the meeting's name (`--name`). When the user says to save it as a file, ask them. Pass a Japanese name (example: 「顧客A様B部会定例」) to `--title`. Use a short name in lowercase letters, digits and `-` for `--name` (example: `a-corp-b-weekly`). If the user answers only with a Japanese name, propose a short name and get it approved with the path in the next preview. A tentative day and name are fine. To change them later, create a new draft and cancel the old one with `adaptrace set <old draft> --set status=deprecated --by <agent>/<model ID>` (as in the skill `adaptrace-weekly`). The documents that pointed to the old draft appear in `stale` until they are reviewed or re-pointed. Do not use the skill `adaptrace-supersede`, which is for replacing decisions.
   - Also give `--by <agent>/<model ID>` (`generated.by` in "Shared conventions"). Leave `generated.at` as the CLI writes it; do not rewrite it by hand.
   - Before `--write`, run the command again with `--date`, `--name` and `--title`, without `--write`. Show the path and the title it will write, and add `--write` after approval. If the path already exists, show that document and ask whether it is for the same meeting. If it is, use it instead of creating a new one. If its `depends_on` does not have this change request, add it with `adaptrace link <that document> --add depends_on=<change request> --by human:<ID>`. `<ID>` is the ID of the person who judges whether it matches the agenda; ask the user. The dependency is new, so follow "When you change dependencies" in "Shared conventions": ask whether the agenda in the body matches it. For a `status: draft` document, do not ask, and run it without `--reviewed`: it is reviewed when it is approved. If it is another meeting, ask for another name.
4. `--write` creates only the `Meeting` draft file. Next, show the following as a diff and write it after approval
   - Add a link to the draft to the `index.md` of the directory where the draft was placed (`meetings/` by default) with `adaptrace index <draft>` ("`index.md`" in "Shared conventions")
   - Ask whether to record in `log.md` that the meeting draft was created
   - After adding, run `adaptrace validate`
5. Do not schedule the meeting or send invitations. People do that
