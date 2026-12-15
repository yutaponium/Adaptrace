# adaptrace-record (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-record/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill records an exchange with a customer or another party (an email, a phone call, a chat, a visit) in an Adaptrace bundle while it is fresh. It writes the date, the channel and the participants of the exchange in a `Communication` document, and turns what was agreed and the work that was asked for into documents that can be traced back to the record through `derived_from`. Use it when the user says "Record this phone call", "Keep this email from the customer", or "Record what we just agreed", or when the user hands over an email or notes on an exchange. It writes only after the user approves the content.

## adaptrace-record

Record an exchange outside a meeting in the Adaptrace bundle (`.adaptrace/` by default).
The exchange becomes a `type: Communication` document. Decisions, work and risks that come from it become documents that point to it with `derived_from`.
This is so that, when something changes later, you can trace which exchange settled what.
Create documents with `adaptrace new`. Before writing, `adaptrace new` shows the recommended keys of the type that are missing, and errors such as a dependency that does not exist.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`. See the sections "Recommended keys" and "Creating a document".
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

To take in meeting minutes, use the skill `adaptrace-minutes`, not this one.

## The common path

The most common case is recording a phone call or email with a customer, and making the work requested there into a task.

1. In step 0, check how to run Adaptrace and where the bundle is. Look at the existing documents, the values used for `state`, and today's date
2. In step 1, read the date and time, the channel, the participants and the content. Ask for anything missing all at once
3. In step 1, sort what you read into categories in a table, and have the user decide which to adopt
4. In steps 2.1 to 2.4, write the body of the record to a `.body` file and show the draft of the record with `adaptrace new`. In step 3, also show the draft of the task that points to the record with `derived_from`
5. In step 2.5, show the content of the documents to create together, and get approval
6. In step 2.6, create the record with `--write`. Create the task the same way in step 3
7. In step 4, update the indexes and `log.md`. In step 5, run `validate` and report

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the content of every document you will create and get approval (Adaptrace design principle 6). The drafts of the record, the documents created from it, the indexes and `log.md` may be confirmed together at once.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation, and ask again whether you may write it.
- **Do not fill in anything the user did not say by guessing.** For the date and time, participants, person in charge, due date and `state`, use only what is in the user's account or the email. If you do not know, ask. The exceptions are the initial `state` of a new task (step 3) and the year of a due date without one (step 3). Tell the user what you filled in.
- **Do not write contact details in the bundle.** Email addresses, phone numbers and signatures go neither in the record nor in any other document. Tell the user that you left them out.
- Do not rewrite a requirement in this skill for a request that changes requirements or scope. Guide the user to take it as a change request (the skill `adaptrace-change-request`).
- Create documents with `adaptrace new`. Do not create the document files directly. Write the body to `<document path>.body` and pass it with `--body-file`. If `adaptrace new` shows an error, nothing is written even with `--write`. Explain the cause to the user, fix the values and run it again.
- Do not change existing documents. If the exchange says that an existing task is finished, a decision changed, and so on, show it in the report and guide the user to handle it separately (step 5). If, after approval, the user adds facts about documents created in this skill, you may add them after showing the diff and getting approval. Do not rewrite the body by hand: write the whole body with the addition to `.adaptrace/<document path>.body` (`<document path>` includes `.md`; example: `.adaptrace/communications/2026-11-27-call.md.body`), and write the body and the record at once with `adaptrace stamp <document> --body-file .adaptrace/<document path>.body --by <agent>/<model ID> --write` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). If it is a change of wording that does not change the meaning, write it with `adaptrace review <document> --body-file .adaptrace/<document path>.body --by <agent>/<model ID> --write` instead of `stamp` (on a document with review requests (`review_requested`), add `--keep-requests` to leave the requests nobody judged; on one without them, leave it out, because the CLI refuses it); it writes `verified`. Do not write frontmatter keys (`owner`, `due` and so on) by hand; change them with `adaptrace set <document> --set <key>=<value> --by <agent>/<model ID> --write`. For each command, first run it without `--write` and show its output as the diff. When adding moves `generated`, documents that depend on the record (`derived_from`, `depends_on`, `satisfies`) appear in `stale`: show them in the report as documents to review.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if there is one. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How | Example |
|---|---|---|
| A document passed to a command | The path in the bundle, without a leading `/` | `adaptrace new communications/2026-11-27-call --type Communication ...` |
| A value of a frontmatter key | The path in the bundle, with a leading `/` | `derived_from: /communications/2026-11-27-call.md` |
| A link in the body (a reference) | A path relative to that document | `[Record of the call](../communications/2026-11-27-call.md)` |

The path given to `adaptrace new` is a path in the bundle, not a path from the current directory. Writing `.adaptrace/communications/...` from the repository root is a usage error.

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
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body-file`, `dedupe`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user. If the location changes, run `info` again
  - If `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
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
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. Within a heading, put new lines on top. For today's date, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `date` in the output of `adaptrace today --format json`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If the `code` in `refused` is `no-timezone`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time. Write `log.md` by hand. It has no frontmatter, so it needs no record such as `stamp`
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (for example, `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` stands for the command decided here ("Shared conventions").
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is elsewhere, add `--bundle <directory>` to every command from here on. If there is no bundle, say that it has to be created first with `adaptrace init`, or that existing documents have to be brought in (the skill `adaptrace-adopt`).
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Look at the current state.
   - `adaptrace validate`: know the errors and warnings that exist before you record anything.
   - `adaptrace list --format json --columns type,status,state,owner,due,channel,occurred_at`: the existing documents. Use them to check for duplicates, to find candidate dependencies, and to see the values of `channel` already in use.
   - `adaptrace board --format json`: the values used for the `state` of tasks (the column names). `board` shows only the values in use. If there is no value meaning "not started", use `to_do`, `board`'s default.
   - Check how existing documents write `owner` (the family name in romaji, for example). Write `participants` and `owner` the same way.
4. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`, and run `adaptrace today` only when it is `null`. When there is no `timezone` and you confirm it with the user, you may show the names that fit an offset other than `Z` in the bundle's times. Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them. You may say that adding `timezone` to `adaptrace.yml` makes this confirmation unnecessary from then on. Use it for the date in `log.md`. Do not use it for `--at` of the commands. Take its time zone as the candidate for `occurred_at` too (step 1)

## 1. Hear what the exchange was

Read the following from the user's account, an email, a pasted chat or a notes file. Ask for what is missing, all at once.

| Item | Key | Rule |
|---|---|---|
| Date and time | `occurred_at` | Write the time and the time zone (`2026-11-27T15:00:00+09:00`). A date alone gives a `validate` warning. "Around 3 pm" may be written as `15:00`. If you do not know the time, ask. If the user does not know either, leave out `occurred_at`, write the date in the body, and say so in the report. If the user has not named the time zone, show a candidate and confirm it with the user. The candidate is `bundle.timezone` of `info`; if it is `null`, the time zone confirmed with the user in step 0.4. Do not use it without confirming, because the clock of the environment may be in UTC. For an email, use the time it was sent (`Date`), in its own time zone. |
| Channel | `channel` | One lowercase English word: `email`, `phone`, `chat`, `visit`, `web_meeting` and so on. If the bundle already uses values, follow them. |
| Participants | `participants` | A list of names or paths of stakeholder documents (`/stakeholders/...`). Write both the other side and your side. Write names the same way as `owner`. If you do not know the mapping, ask. For someone outside the organization, use the path of their stakeholder document if there is one. If not, write the name and put the company name in the body. This skill does not create stakeholder documents. Do not write contact details. |
| Title | `title` | A short sentence that shows who and what (for example, "Call from Mr. Yamada (CSV character encoding)"). |
| Content | The body | The points of the exchange. For an email, leave out quoted earlier emails, signatures and contact details. Keep facts such as "asked us to call back", without the number. Existing documents that came up may be linked in the body with relative paths (references). |

Sort what you read into the following, put it in a table, and confirm it with the user. In the table, write the words or sentences it is based on, and the type of the document to create. The user decides what to adopt (ask with multiple choice).

| Kind | Example | Step |
|---|---|---|
| The record of the exchange | The call or the email itself | Step 2. Always created. |
| Documents that come from the exchange | What was agreed (`Decision`), work asked for or promised (`Task`), a concern (`Risk`), an agreed requirement (`Requirement`) | Step 3 |
| Things to take as a change request | A formal request that changes an existing requirement or the scope | Guided in step 5. The requirement is not rewritten. |
| A request not yet formal | A request the other side said they will send formally next week | Keep it in the body of the record. In step 5, guide the user to take it as a change request when the formal request comes. |
| Updates to existing documents | A task finished, the person in charge or due date changed, a decision changed | Not changed by this skill. Shown in step 5. |

- For each candidate new document, check whether the same thing already exists. If it does, do not create a new one; show the existing document as a candidate dependency.
- Create a new `Requirement` only when the exchange agreed on it as a requirement. If a request was only made, treat it as something to take as a change request, or as a request not yet formal. If you do not know whether it is a formal request, ask.
- Write upcoming plans (the next meeting, for example) in the body of the record. Make them documents such as a `Milestone` only when the user asks.

## 2. Create the record of the exchange

1. Decide the path: `communications/<date>-<short name>` (for example, `communications/2026-11-27-call-csv`). Write `<short name>` with lowercase letters, digits and `-`. If the path exists, add `-2`, `-3`.
2. Write the body to `.adaptrace/<path>.md.body` with the tool that writes files (for example, `.adaptrace/communications/2026-11-27-call-csv.md.body`). Follow "Recording dates and times, and changing the frontmatter" in "Shared conventions". Start the body with the title heading (`# <title>`).
3. Show the draft without writing. Write one `--set` per key. For several participants, repeat `--set participants=<name>`. Keys are listed in the order the `--set` options are given. If existing documents have the same type, give them in that order.

   ```bash
   adaptrace new communications/2026-11-27-call-csv --type Communication --title "Call from Mr. Yamada (CSV character encoding)" --set occurred_at=2026-11-27T15:00:00+09:00 --set channel=phone --set participants=yamada --set participants=sato --body-file .adaptrace/communications/2026-11-27-call-csv.md.body --by <agent>/<model ID>
   ```

   - Do not give a `Communication` any dependency keys. The documents that come from the exchange point to this record with `derived_from`.
4. Check the output.
   - If `Issues` has errors, fix the values or the body and run it again.
   - Ask the user about the keys under `Recommended keys missing`. If they do not know, confirm with the user that the key is left out. Do not fill it in by guessing. If this heading does not appear, the recommended keys are all there.
5. Show the drafts of step 3 too, then show the user the content of all the documents together and get approval. Show the frontmatter and the body as `adaptrace new` printed them.
   - Keep `created`, `modified` and `generated` as `adaptrace new` writes them. Even if the time is in UTC (`Z`), do not rewrite it by hand. It is a correct form. Do not give `--at`. With `--write`, the dates and times become the time of that run. The hash of the content, the body included, is also written to `content_sha256`.
   - If it is not approved, fix the `.body` or the values and start again from the draft.
6. After approval, run the same command with `--write`. `new` removes the `.body` after writing the document. No `stamp` is needed.

```yaml
---
type: Communication
title: Call from Mr. Yamada (CSV character encoding)
occurred_at: 2026-11-27T15:00:00+09:00
channel: phone
participants:
  - yamada
  - sato
created: { by: <agent>/<model ID>, at: <the time adaptrace new wrote> }
modified: { by: <agent>/<model ID>, at: <the time adaptrace new wrote> }
generated: { by: <agent>/<model ID>, at: <the time adaptrace new wrote> }
content_sha256: { frontmatter: "v1:…", body: "v1:…" }
---

# Call from Mr. Yamada (CSV character encoding)

(the body written to the .body file)
```

## 3. Create the documents that come from the exchange

For each item adopted in step 1, show the draft with `adaptrace new` as in step 2, get approval, and create it with `--write`.

- If you show a draft before the record is written, it gets a `dependency-target` error, because the record its `derived_from` points to does not exist yet. This error alone goes away once the record is written, and the draft may be shown with it. After writing the record, run with `--write` and check that there is no error.
- The path is `<type directory>/<id>` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). Follow the naming of existing documents.
- Use the type names the bundle uses.
- Always add `--set derived_from=/communications/<record>.md`.
- The `state` of a task is the bundle's value meaning "not started". Write `owner` and `due` only when the exchange settled them. For a due date without a year ("December 2"), use the nearest such date on or after the exchange, and tell the user you filled in the year.
- Show dependencies on existing documents (`depends_on`, `satisfies` and so on) as candidates, with their grounds, only when the exchange or an existing document shows them.
- Ask the user about the keys under `Recommended keys missing`, as in step 2.
- As in step 2, write the body to `.adaptrace/<path>.md.body` before showing the draft. You may link to the record with a relative path. Creating it with `--write` also writes its record.

```bash
adaptrace new tasks/csv-columns --type Task --title "Make the list of CSV output columns" --set state=to_do --set owner=sato --set due=2026-12-02 --set derived_from=/communications/2026-11-27-call-csv.md --body-file .adaptrace/tasks/csv-columns.md.body --by <agent>/<model ID>
```

## 4. Update the indexes and the log

Write the indexes and `log.md` with a file editing tool, not with `adaptrace new`.

1. For each new document, show the diff that adds one link line `* [display name](file name)` to the `index.md` of its directory, get approval, and write it. The display name is the document's `title`.
   - If the directory has no `index.md`, create one with the heading `# <directory name in English>` (for example, `# Communications`). Give it no frontmatter.
   - Then add a link of the form `* [Communications](communications/index.md)` at the end of the root `index.md`.
2. Ask whether to record it in `log.md`. If so, write `* **Creation**: <description>` following "Shared conventions". The record and the documents created from it go in one line. Decide the date heading as in "`log.md`" in "Shared conventions". Use `bundle.timezone` of `info`, or, if it is `null`, the time zone confirmed with the user in step 0.4.

## 5. Check and report

1. Run `adaptrace validate`. If there are more errors or warnings than in step 0, explain the cause and show a diff that fixes them.
2. Report the following together. Report in the conversation, not in a file.
   - The record you created, and the documents created from it.
   - Recommended keys the user decided not to write. Tell the user to add them when they become known.
   - The contact details and signatures you left out.
   - Things to take as a change request. Confirm who asked and when it was received, and guide the user to take it with the skill `adaptrace-change-request`. If the request is not formal yet, guide them to use the skill when the formal request comes. Mention that the change request can point to this record with `derived_from`.
   - For a request that changes a requirement, you may show the documents that need review (a task in progress, for example) with `adaptrace impact <requirement>`.
   - Things that need updates to existing documents (a task finished, a decision changed and so on). The user updates the `state` of tasks; say it can be changed with `adaptrace set <task> --set state=<value> --by human:<ID> --write` (without `--write`, it only shows the change). Say that replacing a decision can be handled with the skill `adaptrace-supersede`.
