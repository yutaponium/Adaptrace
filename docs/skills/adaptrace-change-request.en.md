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

- **How to write commands**: in this skill, `adaptrace` stands for the way to run Adaptrace decided in step 0. When you run it, replace `adaptrace` with that command and write it out in full every time (example: `bun ~/tools/adaptrace/src/cli.ts validate`). Write only one command in each run. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`: some environments reject them or ask for approval. Commands that only read (`validate`, `stale`, previews without `--write` and so on) may run in parallel. Do not run commands that write (such as those given `--write`) in parallel. Run them one at a time, and check the result before running the next. When a command fails, the tool result shows the exit code. Read files with a file-reading tool (such as Read), not the shell. Run commands at the root of the repository you are working in, because the default bundle location and the paths you pass are relative to the root
- **Where the Adaptrace specification and guides are**: they are in the Adaptrace repository, not in the repository you are working in. Look in this order
  1. If Adaptrace runs as `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`
  2. If the `adaptrace` command was installed with `bun add -g`, they are in `~/.bun/install/global/node_modules/adaptrace/docs/` by Bun's default
  3. If you installed this skill as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`)
  4. If none of these exists or you cannot read them, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If you cannot read that either, ask the user instead of guessing
  - When you are unsure about the rules for types, keys or `state` values, read the specification before writing a document
- **`generated.by`**: if the skill's steps have a rule for `by`, follow it (for example, a review record names the person who made the call). Otherwise, a document written by an agent uses `<agent>/<model ID>` (example: `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use only `<agent>` (example: `claude-code`). If the user wants their own name, use `human:<ID>`
- **Dates and times** (ADR-112): the commands write the time of a record as the current time. Do not give `--at`. The commands choose a time after the earlier records. They write it in the time zone of `timezone` in the bundle's `adaptrace.yml`, or in UTC (`Z`) without one. Both are correct forms, so do not rewrite them. Give `--at` only when the skill's steps or this section decide to keep an original time, such as when the first record of a document without records is written with the time its content was written. Then write it in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`)
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): nothing in an existing document is rewritten by hand: the body is passed with `--body-file`, and the frontmatter is changed with commands. The commands write `generated` and `verified`. They write the hash of the content to `content_sha256`, and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. A record written by hand does not change `content_sha256`, so `validate` keeps reporting `stale-generated`. `dependency_versions` records, for each dependency, its version at the last review (ADR-092). Commands write it; it is not in the hash. Do not write it by hand. In each entry, `by` and `at` are the dependency's version, and `of` is the short form of the document's own `content_sha256` when the entry was written. When it shows in a diff, explain it to the user as the record of which version of each dependency the document was reviewed against
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set <key>=<value> --unset <key> --by <by>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - For `sources`, give `--set sources=<title>` once for each source. It replaces the whole list, and a source with the same title keeps its `resource` and the like. Only a new source with a `resource` or `url` is written by hand and recorded with `stamp`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and add `supersedes` with `adaptrace supersede` and remove it with `adaptrace link --remove`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`); `resource_sha256` is recorded with `review --files`
  - Do not rewrite the body of an existing document by hand (ADR-111). Write the whole new body to `<document path>.body` beside the document, with the tool that writes files, as in 1 of new documents below. Do not write a frontmatter. Pass that `.body` with `--body-file` to the command that records it: a review with `adaptrace review <document> --body-file <.body path> --by human:<ID>` ("When you record a review" below), and a change that is not a review (an addition to the body in the skill's steps, for example) with `adaptrace stamp <document> --body-file <.body path> --by <by>`. Use the `by` the skill's steps decide for `generated`
    - Run without `--write`, it previews the diff of the body and the record, and changes no document. Get approval on that output, then run it with `--write`. The command writes the body and the record at once, and removes the `.body`. The `.body` may be written before approval
    - If approval is not given, fix the `.body` and preview again, or delete it. This command has not changed the document. But an earlier operation already written (`link` or `set`) stays: tell the user so, and write it in the report. Delete any other `.body` that will not be run with `--write`, such as when a command refuses and it is decided not to run it, and write it in the report. If it says "was not removed", the `.body` changed after it was read; the document is written, so show the `.body` to the user and ask what to do with it
    - A body the user changed by hand and left without a record is recorded with `review` or `stamp` without `--body-file`
  - Create a new document with `adaptrace new` (ADR-110). Do not create one by writing its frontmatter by hand. Do as follows
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. The `.adaptrace/` in the examples and in the skill's steps is the default location of the bundle; when the bundle is elsewhere, use that directory. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title <title> --set <key>=<value> --body-file <the .body path> --by <by>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by`, use the value the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
    - With `--set`, an entry of `sources` can have only a `title`. A source with a `resource` or `url` is added by hand after the document is created, and recorded with `stamp`
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review`, write the records themselves. When you then change the body, pass it with `--body-file` too, as above
  - `missing-content-hash` is a document without `content_sha256`, so a change without a record cannot be checked. It fails `validate --strict`. A document `adaptrace new` created has `content_sha256`. Do not change existing documents: show the user the advice in the message of `validate`. Use the `adaptrace migrate <document> --by` it advises only for documents the user checked are as their records say. An agent does not vouch for documents it did not write. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write `content_sha256` or `sha256` by hand
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body-file`, `dedupe`, `log`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID>`. `--add` and `--remove` can be given more than once. Removing alone writes neither `generated` nor `verified`, and tells the dependents nothing. When the user judges that removing changed the meaning of the document, give `--meaning-changed`: `generated` is written, and the dependents are to be reviewed. Show the diff as the output of running it without `--write`; the `content_sha256` and `dependency_versions` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`), `content_sha256` and `dependency_versions`. If they match, write without asking again; if not, show the preview and get approval again. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. For a new document a skill creates, give the dependency keys with `--set` of `new` ("Recording dates and times, and changing the frontmatter" above). The re-pointing that `adaptrace supersede` does itself does not use `link`
  - To re-point, give `--remove` and `--add` in one `link`. It adds a dependency, so `--reviewed` can be given; `--reviewed` is refused only when you only remove
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`. Then write the fixed body to the `.body` and record it with `adaptrace review <document> --because <dependency added> --body-file <.body path> --by human:<ID>`. Give `--meaning-changed` when the meaning of the body changed. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --body-file <.body path> --by <by>` instead of `review`: without `--because`, `review` would also settle the requests to be judged at approval. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. Removing alone is no review: `link` writes neither `verified` nor `generated`, and only updates `modified` and `content_sha256` (ADR-090). The entries left in `dependency_versions` keep their versions, and their `of` moves to the new content. The downstream documents do not become review targets. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. No review of the other dependencies is recorded, so a document `stale` listed stays listed
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. The command decides how to record it from the document's state: `verified` when no change was needed or only the wording was fixed, and `generated` with `--meaning-changed`. It settles the review requests (`review_requested`) in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. When the body was fixed, write the fixed body to the `.body` and pass it with `--body-file` ("Recording dates and times, and changing the frontmatter" above). The preview shows the diff of the body too, so get approval on its output. Give `--ack` only for the dependencies `stale` shows as `older-than-dependency`. A dependency's version changes only with a record that writes `generated`. A review that wrote only `verified` on a dependency with `generated` does not change its version, so that dependency needs no `--ack`
  - Give `--meaning-changed` only when the review changed the meaning of the document: when the body was fixed, and also when the user judges that a change of a dependency changed the meaning with the body as it is (ADR-098). The documents downstream then become due for review. Do not give it when no change was needed or only the wording was fixed
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, all requests are settled
  - To record a document with requests when none of them was judged, run `review` with `--keep-requests`: without it, the unjudged requests would be settled too. `--keep-requests` writes `verified` and leaves the requests. It cannot be used when the meaning of the body changed: record that with `stamp`, passing the `.body` with `--body-file` if the body changed. The requests stay
  - When the files in `resource` and `sources` were reviewed too, give `--files`. It records the current SHA-256 of the files
  - Do not run it for a document the user says they cannot judge. Leave the requests and report it as needing review
  - Record every review with `review`, a wording-only fix included. `stamp` records a change that is not a review, with `generated` (ADR-089)
  - A `status: draft` document can be recorded too. `status` does not change: approval is a separate step, changing `status` with `set`
  - `review` does not refuse a body changed by hand without a record: it records it as a wording fix with `verified`, or with `generated` when `--meaning-changed` is given. Even for a document whose body this skill did not change, check its `stale-generated` with `adaptrace validate` first. The result of a run at the start of the work is enough: the documents written after it are recorded by this skill. If the body changed, show what changed, ask the user whether the meaning changed, and then decide on `--meaning-changed`
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): judge the reason for a refusal and what to do by `refused` in the output of `--format json`, not by the wording of the English message
  - If a command that writes (a command with `--write`, and its preview) ends with exit code 1 or 2, run the same command again without `--write` and with `--format json`. It writes nothing, so it may be run again. For a preview already run with `--format json`, read its output
  - Each entry of `refused` has `path` (the document refused; `null` for a reason not about a document), `code` (the reason), `action` (the kind of remedy), `message` (the same sentence as on standard error) and `command` (the command to run next; `null` when none is settled). When there is `refused`, nothing was written. Deal with each entry when there are several
  - `command` starts with `adaptrace` and names the bundle refused with `--bundle`. To run it, replace `adaptrace` as in "How to write commands". `<you>` is a value a person decides: use the `human:<ID>` confirmed with the user. Run `command` only when the handling below says to run it
  - If a run with `--write` refused and the preview run again has no `refused`, a file changed after it was read, or writing failed partway. Deal with it as `retry`. If it fails again, show the user the message, report the documents written, and stop the work
  - If no JSON is printed, Adaptrace is old, or it ended for a reason other than a refusal. Do not guess the cause: show the user the lines that start with `adaptrace:`
  - Deal with each `action` as below. For an `action` not here, show the user `message` and stop the work
    - `fix-command`: the command was given wrongly. Fix it as `message` says and run it again. If you cannot tell how, show the user `message` and ask. Deal with these `code`s as follows
      - `at-before-record`: the document has a record later than `--at`. It happens only when `--at` is given. If the skill's steps have a rule for this refusal, follow it. Otherwise run it again without `--at`
      - `change-has-errors`, `errors-with-change`: the document has `validate` errors after the change. It also shows for errors that were there already. Check that document's errors with `adaptrace validate`; if they were there already, fix them first. If not, the change removes a target or makes a cycle: review the change with the user
      - `draft-not-reviewed`: the document has `status: draft`. For `link`, run it again without `--reviewed`
    - `retry`: a file changed after it was read and before it was written (ADR-105). Run the preview again without `--write`. If it is the same as approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the new preview and get approval again
    - `ack-dependency`: that dependency changed after the document was last reviewed. The record would also mark that dependency's change as reviewed. Only the commands that record a review (`review`, `link --reviewed`, `migrate --reviewed`) refuse for this. `stamp` and `set` record an edit, so they do not check it. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency in `message`, in addition to the `--ack` already given. If they cannot judge, do not run it; report the document as needing review
    - `record-change-first`: the content changed without a record. Ask the user what changed. Undo a frontmatter changed by hand, then change it with `set` or `link`. Record a body changed by hand with `review` or `stamp`, then run `set` or the other command again. Otherwise, record it with the command `message` names, and run it again
    - `stamp-first`: `link` or `set` refused a document whose content nobody has recorded. `command` is the `stamp` of that document. Show the content to the user and ask whether it may be recorded. Once approved, record it with `stamp`, then run the same command again (ADR-090). Give that `stamp` no `--body-file`: it records the body as it is. Pass the `.body` of a new body to the recording command after it. For `--by`, use the person or agent who wrote the content: `human:<ID>` for a person, the form in "`generated.by`" for an agent. If you cannot tell, ask the user when you ask for approval; offer a git user name or the like only as a suggestion to confirm, never use it unconfirmed. If the user does not know either, use the approver's `human:<ID>`. For `--at`, use when the content was written if known; otherwise leave it out. `stamp` writes `generated`, so the dependents become review targets. But for a document written by hand with no `content_sha256`, the dependents that have a record and no entry for it get its version: their files change too, and they do not become review targets (ADR-103). See which in the output of `stamp` without `--write` (the `dependency_versions` lines). Writing those dependents is part of the `stamp`, even when they are not among the documents the skill may change. When you ask for approval, say which it is and name the dependents written
    - `ask-person`: have the user choose between the remedies in `message`. `command` is `null`. For `review-without-record`, `review` and `link --reviewed` write no `verified` in a document without a record. If the meaning of the body changed, run it again with `--meaning-changed`. If not, write `generated` with `stamp` first, then run it again without `--meaning-changed`. Give that `stamp` no `--body-file`: it records the body as it is. Pass the `.body` to the `review` run again. Choose `--at` as in the steps of the skill `adaptrace-review`
    - `migrate-document`: a record or a review request does not follow the rules of this version (the entry check, ADR-082). Do not change the document: show the user the advice in `message`. Run `adaptrace migrate <document> --by` only when `message` advises it and the user checked that the content is as its record says. Otherwise, the user reviews the whole document, and it is recorded with `adaptrace migrate <document> --reviewed --by <the user>`. A `command`, if any, has this form. Add `--meaning-changed` when the meaning changed. Record it, then run the command again
    - `migrate-bundle`: the bundle is not migrated to the data format of this version yet. `adaptrace migrate --write` on the whole bundle rewrites many documents, so the agent does not run it. Show `command` and point the user to the migration, and run the command again after it
    - `update-adaptrace`: a later version of Adaptrace wrote the bundle or the document. Do not change the documents or `adaptrace.yml`: tell the user to update Adaptrace
    - `fix-by-hand`: show the place to the user, have them fix it by hand, and run it again. If a comment or quotes in the frontmatter cause it (`unsafe-edit`), have the user remove them. Do not write `generated` or `verified` by hand even then. For `future-date`, a record or `modified` of the document is later than now: confirm the right datetime with the user, show the fix as a diff, get approval, and run it again. For `validate-errors`, fix those errors first
    - `nothing-to-do`: nothing needs to change. Write nothing and go on. Check that nothing was given wrongly. For `no-change-since-record` (`stamp`), the content has not changed since the latest record: change the keys outside the content with `set`; for a record of a review, use `review`. For `nothing-to-change` (`set`), the values given are the same as the current ones: check the keys and values to change
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes (`'`): the description may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the description as `'\''`. Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `date` in the output of `adaptrace today --format json`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on. If there is no bundle, tell the user that existing documents must be brought in first (the skill `adaptrace-adopt`, or the guide "Bringing Adaptrace into an existing repository")
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Check the current state
   - `adaptrace validate`: note the errors that exist before taking in the request
   - `adaptrace list --type "Change Request" --format json --columns state,requested_by,received_at,changes`: the existing change requests. Use the type name the bundle uses
   - Also get the list of rejected or stopped change requests with the same command and `--status deprecated`. A rejected change request has `status: deprecated`, so it is not in the list above (ADR-063). Use this list too when you choose the number and when you check for the same request
   - Check the values used for `state` in existing change requests. If the values that mean "settled" (approved, rejected and so on) differ from the defaults of `conflicts` (`approved`, `accepted`, `rejected`, `deferred`, `implemented`, `closed`, `done`), confirm with the user and add `--settled <value,...>` to `conflicts` in step 6
   - `adaptrace list --format json --columns type,side,role`: stakeholder documents (documents whose `type` is `Stakeholder` or that have `side`) and documents that are candidates for starting documents
4. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`, and run `adaptrace today` only when it is `null`. When there is no `timezone` and you confirm it with the user, you may show the names that fit an offset other than `Z` in the bundle's times. Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them. You may say that adding `timezone` to `adaptrace.yml` makes this confirmation unnecessary from then on. Use it for the heading in `log.md`. Do not use it for `--at` of the commands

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
  - Create it with `adaptrace new` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Give `--type Stakeholder`, `--title` (organization or department, and a name if needed), `--set side=<internal or customer>` and `--set role=<the role>`
  - Always ask the user for `side` and `role`. Do not guess them from the email domain or similar
  - Do not write contact details. Write only the name and role
  - The body may be the heading alone. Then give no `--body-file`: `new` writes the heading of `title`
  - Give `--by <agent>/<model ID>`. Show the output of running it without `--write` as the diff, and run it with `--write` after approval
  - The change request points to this stakeholder document with `requested_by`, so write this document first. `new` does not check that the target of `requested_by` exists. Before writing the change request, check that the path given to `requested_by` is that of a document in the `list` of step 0, or of the document written here

```bash
adaptrace new stakeholders/b-corp --type Stakeholder --title "Customer B Corp., Accounting Department" --set side=customer --set role="Ordering contact" --by <agent>/<model ID>
```

## 4. Create the change request document

From what has been decided so far, create the change request document with `adaptrace new` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Write the body to `.adaptrace/change-requests/<file name>.md.body`, and show the output of running it without `--write` as the diff. Run it with `--write` only after approval.

- The path is `change-requests/<number>-<summary>.md`. Number it in line with the existing change requests (if they go up to `cr-010`, the next is `cr-011`). Write `<summary>` briefly with lowercase Latin letters, digits and `-`
- Use the same `type` name as the existing change requests (`Change Request` by default)
- Set `state` to the value that means "received". Use the value the existing change requests use. If there is none, recommend `submitted`
- Give `--by <agent>/<model ID>`

```bash
adaptrace new change-requests/cr-011-report-csv --type "Change Request" --title "Also allow the monthly report to be exported as CSV" --set state=submitted --set requested_by=/stakeholders/b-corp.md --set received_at=2026-03-04T09:30:00+09:00 --set changes=/requirements/req-7-report.md --body-file .adaptrace/change-requests/cr-011-report-csv.md.body --by <agent>/<model ID>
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
- With two or more starting points, repeat `--set changes=<starting point>` for each. `new` writes them as a list
- For each new document, add a one-line link of the form `* [display name](file name)` to the `index.md` of its directory. If you create a new directory (such as `stakeholders/`), create its `index.md` and add a link to it in the root `index.md` too
- Ask whether to add one line to `log.md` about taking in the request. If you add it, use the label `Creation` and write it with `adaptrace log` ("`log.md`" in "Shared conventions"). Write the description in the same language as the bundle's documents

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
     - In this bundle, decide whether to take a value in `statuses` out of `--done`, or add it, by how Milestones use it only. The Milestones here do not include Milestones with no `state` or with `status: draft`. For Tasks, follow the judgment of `estimate` whatever that decision is. For values in `statuses`, do not ask the user about a difference between Tasks and Milestones. A value no Milestone uses stays as in the default list. Decide values not in `statuses` by how Tasks and Milestones use them, as before. This item comes before the other items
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
   - `--write` needs the day the meeting is planned for (`--date 2026-12-02`) and the meeting's name (`--name`). When the user says to save it as a file, ask them. Pass a Japanese name (example: 「顧客A様B部会定例」) to `--title`. Use a short name in lowercase letters, digits and `-` for `--name` (example: `a-corp-b-weekly`). If the user answers only with a Japanese name, propose a short name and get it approved with the path in the next preview. A tentative day and name are fine. To change them later, create a new draft and replace the old one with `adaptrace supersede <old draft> <new draft> --by <agent>/<model ID>`. Use the same `by` as the draft's `generated.by` (as in the skill `adaptrace-weekly`). `supersede` refuses to run without it. The documents that pointed to the old draft get a review request (`review_requested`) and appear in `stale` until the request is settled. Do not use the skill `adaptrace-supersede`, which is for replacing decisions.
   - Also give `--by <agent>/<model ID>` (`generated.by` in "Shared conventions"). Leave `generated.at` as the CLI writes it; do not rewrite it by hand.
   - Before `--write`, run the command again with `--date`, `--name` and `--title`, without `--write`. Show the path and the title it will write, and add `--write` after approval. If the path already exists, show that document and ask whether it is for the same meeting. If it is, use it instead of creating a new one. If its `depends_on` does not have this change request, add it with `adaptrace link <that document> --add depends_on=<change request> --by human:<ID>`. `<ID>` is the ID of the person who judges whether it matches the agenda; ask the user. The dependency is new, so follow "When you change dependencies" in "Shared conventions": ask whether the agenda in the body matches it. For a `status: draft` document, do not ask, and run it without `--reviewed`: it is reviewed when it is approved. If it is another meeting, ask for another name.
4. `--write` creates only the `Meeting` draft file. Next, show the following as a diff and write it after approval
   - Add a link to the draft to the `index.md` of the directory where the draft was placed (`meetings/` by default). If the directory is new, create its `index.md` and add a link to it in the root `index.md` too
   - Ask whether to record in `log.md` that the meeting draft was created
   - After adding, run `adaptrace validate`
5. Do not schedule the meeting or send invitations. People do that
