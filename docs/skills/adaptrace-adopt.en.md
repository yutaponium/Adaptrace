# adaptrace-adopt (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-adopt/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill brings files of an existing repository into an Adaptrace bundle, selects candidate dependencies, and writes them to the frontmatter in a conversation with the user. Use it when the user says "I want to manage this file with Adaptrace", "I want to add dependencies" or "I want to start using Adaptrace", or when the user names files or directories to manage. It writes only after the user approves the diff.

## Overview

Bring the given files into an Adaptrace bundle (`.adaptrace/` by default) and add dependencies.
Follow steps 4 and 5 of the Adaptrace guide [Bringing Adaptrace into an existing repository](../guide/adoption.en.md) (`docs/guide/adoption.md`).
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## The common path

The most common case is moving Markdown documents from outside the bundle into an existing bundle and adding dependencies.

1. Confirm how to run Adaptrace and where the bundle is (steps 0.1 and 0.3). Also confirm the version of Adaptrace and the migration of the bundle ("The version of Adaptrace" in "Shared conventions"). Check the current state with `validate --strict` and `list` (step 0.4)
2. For each document, ask whether to "move it into the bundle" or "place a stand-in document" (step 1)
3. Decide the frontmatter, such as the type, `title` and `owner`. Propose the dates and authors given to `new` (`--at`, `--by`, `--created-at`, `--created-by`) from the Git history of the original file (step 2)
4. Select candidate dependencies, show them in a table, and ask which to adopt (steps 3 and 4). If dependencies are added to existing documents, ask for the ID of the person who judges them (step 0.7)
5. For each file, show the `new` command to run and the diff of the body, and write after approval. Put the body in `<document path>.body` and create the document with `new --body-file` (items 1 to 7 of step 5)
6. Ask whether to `git add` (item 8 of step 5). Check the result with `validate --strict`, `stale` and `impact` ("After writing" in step 5)
7. Report the documents brought in, the dependencies added, and what the user decides later (step 6)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval. Do not write changes that were not approved (Adaptrace design principle 6)
- Do not guess the owner (`owner`), dates and times, or `state`. If the document does not say, ask the user. If nobody knows, leave the field out
- Change only the given files and the target documents of approved dependencies. If you want to change any other file, ask first
- Do not write contact details (email addresses, phone numbers) or secrets in the frontmatter
- Commit and push only when the user asks
- In steps 1 to 4, only make a plan. Do not change files (except `init` in step 0). Do all writing together in step 5. Write the `<document path>.body` files that hold the bodies in step 5 too, after approval. This rule takes precedence over the shared conventions, which let a `.body` be written before approval
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer
- If the user leaves a decision to you ("whatever you recommend"), show the recommended value and the reason in the diff, and get approval. What may be left to you is a choice: the type, the dependency key, whether to remove lines from the body, and the vocabulary of values used for `state`. Facts are not written by guessing even when left to you. Facts are `owner`, `participants`, whether there is a basis, and the state of the document (such as whether it is finished). If they are not known, leave them out and report them as what the user decides later. Dates and times taken from the Git history or the date of the minutes, and a `by` proposed from the Git author by the rules of step 2 and confirmed, are not guesses, so write them. When step 2 says to ask, such as for a shared account, ask even when the decision is left to you
- If a value changes after approval, at the user's request or by the rule above, show the changed parts and get approval again

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle, without a leading `/` | `adaptrace impact requirements/req-1-mfa.md` |
| The value of a dependency key | Path inside the bundle, with a leading `/` | `satisfies: /requirements/req-1-mfa.md` |
| The value of `resource` | Path relative to the stand-in document, starting with `./` or `../` | `resource: ../../pm/schedule.xlsx` |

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
- **Dates and times**: write dates and times such as `generated.at` in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives one. Without `--at`, the CLI writes UTC (`Z`); that is a correct form, so do not rewrite it. The `--at <datetime>` in the command examples of this section shows how to give a date and time. Whether to give it, and which one, follows the steps of the skill. When the steps say not to give `--at`, leave it out of the examples too
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): in an existing document, only the body is written by hand. The frontmatter is changed with commands. The commands write `generated` and `verified`. They write the hash of the content to `content_sha256`, and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. A record written by hand does not change `content_sha256`, so `validate` keeps reporting `stale-generated`. `dependency_versions` records, for each dependency, its version at the last review (ADR-092). Commands write it; it is not in the hash. Do not write it by hand. In each entry, `by` and `at` are the dependency's version, and `of` is the short form of the document's own `content_sha256` when the entry was written. When it shows in a diff, explain it to the user as the record of which version of each dependency the document was reviewed against
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set <key>=<value> --unset <key> --by <by> --at <datetime>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - For `sources`, give `--set sources=<title>` once for each source. It replaces the whole list, and a source with the same title keeps its `resource` and the like. Only a new source with a `resource` or `url` is written by hand and recorded with `stamp`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and add `supersedes` with `adaptrace supersede` and remove it with `adaptrace link --remove`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`); `resource_sha256` is recorded with `review --files`
  - After changing the body of an existing document by hand, record it when you finish. Record a review with `adaptrace review`, as in "When you record a review" below. A change that is not a review (an addition to the body in the skill's steps, for example) is recorded with `adaptrace stamp <document>... --by <by> --at <datetime> --write`, which writes `generated`. Use the `by` and `at` the skill's steps decide for `generated`
  - Create a new document with `adaptrace new` (ADR-110). Do not create one by writing its frontmatter by hand. Do as follows
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. The `.adaptrace/` in the examples and in the skill's steps is the default location of the bundle; when the bundle is elsewhere, use that directory. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title <title> --set <key>=<value> --body-file <the .body path> --by <by> --at <datetime>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by` and `--at`, use the values the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
    - With `--set`, an entry of `sources` can have only a `title`. A source with a `resource` or `url` is added by hand after the document is created, and recorded with `stamp`
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review`, write the records themselves. If you then change the body by hand, record it as above
  - `missing-content-hash` is a document without `content_sha256`, so a change without a record cannot be checked. It fails `validate --strict`. A document `adaptrace new` created has `content_sha256`. Do not change existing documents: show the user the advice in the message of `validate`. Use the `adaptrace migrate <document> --by` it advises only for documents the user checked are as their records say. An agent does not vouch for documents it did not write. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write `content_sha256` or `sha256` by hand
- **The version of Adaptrace**: if lines starting with `stamp <document>`, `set <document>`, `link <document>`, `review <document>` and `migrate [bundle]` are not all in the command list (`Commands:`) of `adaptrace --help`, tell the user to update Adaptrace and stop the work before writing any record. Do the same when no line of the option list starts with `--created-at`: that version cannot create new documents with `new`. If there is a bundle, once its location is settled and before writing any document, run `adaptrace migrate --bundle <bundle> --format json` without `--write`. If the JSON it prints has `refused`, follow "When the CLI refuses" below. It refuses, for example, a wrong `--bundle`, or a bundle not migrated yet with changes not committed. Once it is dealt with, check again. If the user does not deal with it, stop the work. If there is no `refused`, read `config` whatever the exit code. If `config` is `null`, the bundle is migrated, and the other keys (`documents`, `remaining` and so on) need not be read: a command refuses a document that does not follow the rules when it writes, and tells what to do. If `config` is not `null`, the bundle is not migrated yet. Then write nothing, point the user to the migration of the whole bundle, and start the work once it is migrated. If the command ends without printing JSON, do not guess the cause: write nothing and show the user the message. The line that starts with `adaptrace:` is enough
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Removing alone writes neither `generated` nor `verified`, and tells the dependents nothing. When the user judges that removing changed the meaning of the document, give `--meaning-changed`: `generated` is written, and the dependents are to be reviewed. Show the diff as the output of running it without `--write`; the `content_sha256` and `dependency_versions` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`), `content_sha256` and `dependency_versions`. If they match, write without asking again; if not, show the preview and get approval again. When a target was created in the same work, or updated in it without `--at`, leave out `--at`, so the record is not earlier than the target's `generated.at`. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. For a new document a skill creates, give the dependency keys with `--set` of `new` ("Recording dates and times, and changing the frontmatter" above). The re-pointing that `adaptrace supersede` does itself does not use `link`
  - To re-point, give `--remove` and `--add` in one `link`. It adds a dependency, so `--reviewed` can be given; `--reviewed` is refused only when you only remove
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace review <document> --because <dependency added> --by human:<ID>`. Give `--meaning-changed` when the meaning of the body changed. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `review`: without `--because`, `review` would also settle the requests to be judged at approval. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. Removing alone is no review: `link` writes neither `verified` nor `generated`, and only updates `modified` and `content_sha256` (ADR-090). The entries left in `dependency_versions` keep their versions, and their `of` moves to the new content. The downstream documents do not become review targets. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. No review of the other dependencies is recorded, so a document `stale` listed stays listed
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID> --at <datetime>`. The command decides how to record it from the document's state: `verified` when no change was needed or only the wording was fixed, and `generated` with `--meaning-changed`. It settles the review requests (`review_requested`) in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. When the body was fixed, the preview cannot run until the approved body is written: get approval together with the body's diff. After writing the body, run the preview; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. Give `--ack` only for the dependencies `stale` shows as `older-than-dependency`. A dependency's version changes only with a record that writes `generated`. A review that wrote only `verified` on a dependency with `generated` does not change its version, so that dependency needs no `--ack`
  - Give `--meaning-changed` only when the review changed the meaning of the document: when the body was fixed, and also when the user judges that a change of a dependency changed the meaning with the body as it is (ADR-098). The documents downstream then become due for review. Do not give it when no change was needed or only the wording was fixed
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, all requests are settled
  - To record a document with requests when none of them was judged, run `review` with `--keep-requests`: without it, the unjudged requests would be settled too. `--keep-requests` writes `verified` and leaves the requests. It cannot be used when the meaning of the body changed: record that with `stamp`. The requests stay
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
      - `at-before-record`: the document has a record later than `--at`. Run it again without `--at`; it writes the current time. But if the skill's steps say not to drop `--at`, follow them
      - `change-has-errors`, `errors-with-change`: the document has `validate` errors after the change. It also shows for errors that were there already. Check that document's errors with `adaptrace validate`; if they were there already, fix them first. If not, the change removes a target or makes a cycle: review the change with the user
      - `draft-not-reviewed`: the document has `status: draft`. For `link`, run it again without `--reviewed`
    - `retry`: a file changed after it was read and before it was written (ADR-105). Run the preview again without `--write`. If it is the same as approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the new preview and get approval again
    - `ack-dependency`: that dependency changed after the document was last reviewed. The record would also mark that dependency's change as reviewed. Only the commands that record a review (`review`, `link --reviewed`, `migrate --reviewed`) refuse for this. `stamp` and `set` record an edit, so they do not check it. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency in `message`, in addition to the `--ack` already given. If they cannot judge, do not run it; report the document as needing review
    - `record-change-first`: the content changed without a record. Ask the user what changed. Undo a frontmatter changed by hand, then change it with `set` or `link`. Record a body changed by hand with `review` or `stamp`, then run `set` or the other command again. Otherwise, record it with the command `message` names, and run it again
    - `stamp-first`: `link` or `set` refused a document whose content nobody has recorded. `command` is the `stamp` of that document. Show the content to the user and ask whether it may be recorded. Once approved, record it with `stamp`, then run the same command again (ADR-090). For `--by`, use the person or agent who wrote the content: `human:<ID>` for a person, the form in "`generated.by`" for an agent. If you cannot tell, ask the user when you ask for approval; offer a git user name or the like only as a suggestion to confirm, never use it unconfirmed. If the user does not know either, use the approver's `human:<ID>`. For `--at`, use when the content was written if known; otherwise leave it out. `stamp` writes `generated`, so the dependents become review targets. But for a document written by hand with no `content_sha256`, the dependents that have a record and no entry for it get its version: their files change too, and they do not become review targets (ADR-103). See which in the output of `stamp` without `--write` (the `dependency_versions` lines). Writing those dependents is part of the `stamp`, even when they are not among the documents the skill may change. When you ask for approval, say which it is and name the dependents written
    - `ask-person`: have the user choose between the remedies in `message`. `command` is `null`. For `review-without-record`, `review` and `link --reviewed` write no `verified` in a document without a record. If the meaning of the body changed, run it again with `--meaning-changed`. If not, write `generated` with `stamp` first, then run it again without `--meaning-changed`. Choose `--at` as in the steps of the skill `adaptrace-review`
    - `migrate-document`: a record or a review request does not follow the rules of this version (the entry check, ADR-082). Do not change the document: show the user the advice in `message`. Run `adaptrace migrate <document> --by` only when `message` advises it and the user checked that the content is as its record says. Otherwise, the user reviews the whole document, and it is recorded with `adaptrace migrate <document> --reviewed --by <the user>`. A `command`, if any, has this form. Add `--meaning-changed` when the meaning changed. Record it, then run the command again
    - `migrate-bundle`: the bundle is not migrated to the data format of this version yet. `adaptrace migrate --write` on the whole bundle rewrites many documents, so the agent does not run it. Show `command` and point the user to the migration, and run the command again after it
    - `update-adaptrace`: a later version of Adaptrace wrote the bundle or the document. Do not change the documents or `adaptrace.yml`: tell the user to update Adaptrace
    - `fix-by-hand`: show the place to the user, have them fix it by hand, and run it again. If a comment or quotes in the frontmatter cause it (`unsafe-edit`), have the user remove them. Do not write `generated` or `verified` by hand even then. For `future-date`, a record or `modified` of the document is later than now: confirm the right datetime with the user, show the fix as a diff, get approval, and run it again. For `validate-errors`, fix those errors first
    - `nothing-to-do`: nothing needs to change. Write nothing and go on. Check that nothing was given wrongly. For `no-change-since-record` (`stamp`), the content has not changed since the latest record: change the keys outside the content with `set`; for a record of a review, use `review`. For `nothing-to-change` (`set`), the values given are the same as the current ones: check the keys and values to change
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. Within a heading, put new lines on top. Decide today's date in the user's time zone, not from a date the CLI wrote in `Z` (UTC). Write `log.md` by hand. It has no frontmatter, so it needs no record such as `stamp`
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: for a new document, the preview of `new` shows the body too, so get approval once on its output. Show the operations on one document (the `link` preview, the body diff, and the record with `review` or `stamp`) together, and get approval once. The record's preview cannot run before the body is written, so show the command to run and what it records (`generated` or `verified`, and the requests settled). Compare the preview run after writing the body with what was approved, as "When you record a review" says. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Ask whether to create a working branch. If the adoption goes into one PR, the team can review it more easily
3. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If there is none, ask whether you may create it with `adaptrace init --title "<project name>"`. `init` creates only the skeleton of the bundle, so you may run it without waiting for step 5. An existing bundle without `adaptrace.yml`, or with an older `format` in it, is not migrated yet (`validate` does not tell; check it as "The version of Adaptrace" in "Shared conventions" says): before writing documents, point the user to `adaptrace migrate --write` on the whole bundle, and do not go on to step 1 until it is migrated. The migration refuses a bundle with changes not committed, so it is hard to run after the documents are written. In a bundle not migrated yet, `link` and the other commands that write records refuse too. If the user decides not to migrate, tell them this skill cannot adopt the files, and stop
   - Once the bundle is decided, before writing any document, check the version of Adaptrace and the migration of the bundle as "The version of Adaptrace" in "Shared conventions" says
4. Check the current state. Both commands fail if there is no bundle, so run them after `init`
   - `adaptrace validate --strict`: note the errors and warnings that exist before the adoption, so that you can later tell them apart from new ones. If warnings make the exit code 1, carry on
   - `adaptrace list --format json --columns type,state,owner,depends_on,derived_from,satisfies`: the existing documents, types and dependencies. From here on, the documents listed here are called "existing documents". A new bundle has no existing documents
5. Use the type names the bundle already uses. If the bundle was made from the PMBOK templates, use those type names
6. Write the paths of documents passed to commands as paths inside the bundle (`requirements/mfa.md`). Paths outside the bundle are not accepted
7. Ask for the ID of the person who judges the dependencies of existing documents (example: `sato`). Use it for `--by` of `link` (`human:<ID>`). If no dependency is added to existing documents, there is no need to ask. In a new bundle (no existing documents), do not ask here. If a `link` is needed after writing, ask then. The user decides the ID. Even when the decision is left to you, do not guess it from the Git user name or the like

## 1. Decide how to bring in each file

Decide how to bring in each given file. If a directory or glob is given, list the target files and confirm them with the user. To list files and search for text, use the agent's search tools (Glob, Grep and so on), not shell commands.

| File | How to bring it in |
|---|---|
| Inside the bundle, with frontmatter | Leave as is. Go to step 3 |
| Inside the bundle, without frontmatter | Add frontmatter |
| Markdown outside the bundle | Ask whether to "move it into the bundle" or "place a stand-in document" |
| Non-Markdown outside the bundle (Excel, MS Project, PDF and so on) | Place a stand-in document |

When you ask, include these guidelines.

- Move it into the bundle: for documents that will keep being updated in Markdown. After the move, the document in the bundle is the original
- Place a stand-in document: for documents whose original lives in another tool or a wiki, files read by other systems, and non-Markdown files

If one file contains several requirements or decisions, suggest splitting them into one file each. Dependencies are added per document, so splitting lets you follow the impact in finer detail. The user decides whether to split.

If minutes or notes contain decisions, action items or risks, suggest creating a `Decision`, `Task` or `Risk` document for each.

- The created documents point to the minutes with `derived_from`
- If the minutes give the owner and due date of an action item, write them in `owner` and `due`
- Make the body of a created document a quote of the relevant part of the minutes and a link to the minutes. Do not add what the minutes do not say
- If the user can use an LLM command, you may create drafts with `adaptrace extract <minutes> --llm "<command>"`. `extract` does not write unless `--write` is given. However, `extract` accepts only documents inside the bundle. If the minutes are not in the bundle yet, first write only the adoption of the minutes in step 5, then use `extract`
- Bring in the minutes themselves as a `type: Meeting` document

The created documents are often connected to requirements and decisions. For example, an action item Task points to a requirement with `satisfies`, and a risk points to a decision with `depends_on`. Remember to include them when you select candidate dependencies (step 3).

## 2. Create the frontmatter

Decide the values of the frontmatter for each document. The documents are created with `adaptrace new` in step 5 ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Do not write the frontmatter by hand.

```bash
adaptrace new requirements/mfa --type Requirement --title "Add MFA to login" --set owner=sato --set derived_from=null --body-file .adaptrace/requirements/mfa.md.body --at 2026-11-10T10:00:00+09:00 --by human:sato --created-at 2026-09-01T10:00:00+09:00 --created-by human:tanaka
```

- The values in the example: use for `type` the names the bundle uses. Take `title` from the heading or content of the body. Write `owner` only when the document says so; otherwise ask. `derived_from=null` is an example for when the user confirmed there is no basis
- Give the dependency keys with `--set` too, as paths inside the bundle starting with `/`. For several targets, repeat `--set` for each; `new` makes a list
- Give the `--set` options in the order `state`, `owner`, dependency keys, `resource` and so on. `new` writes `created`, `modified` and `generated` after them

- For `type`, list candidates from the body and let the user choose. The type names used for PMBOK (`Schedule Baseline`, `Cost Baseline`, `WBS` and so on) are in the table in "Choose the types" of Adaptrace's guide `docs/guide/pmbok.md`. The `type` of the documents in the template `examples/pmbok/standard/` is also a model. If neither can be read, do not guess the type name; ask the user. The template is in `examples/pmbok/standard/` of the Adaptrace repository. Find it as for the specification in "Shared conventions". On GitHub it is at `https://github.com/yutaponium/Adaptrace/tree/v<version>/examples`. If it cannot be read, ask the user for the directory and file names too
- For `title`, use the heading of the original document as is. If the original document has an ID (REQ-1, ADR-0001 and so on), keep it in `title` too
- Write `state` (progress) for the types whose recommended keys include `state`: Task, Risk, Decision and Change Request. For other types such as Milestone, write it too if the original document records progress, since `coverage` and `board` read it. If the original document does not give it, ask for the value
  - For a Decision, write the state of the decision (`proposed`, `accepted` and so on). If the original document gives it (such as the "Status" field of an ADR), copy that value
  - If the bundle already uses values, use the same ones. Otherwise, recommend `to_do`, `in_progress` and `done` for Task, because `adaptrace board` shows these values as columns
  - For Tasks, the following item comes before the item above. Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when its last string value converts to nothing by the rule below (a value of only symbols or spaces). Treat values that are not strings as absent. They also do not apply when you cannot read `config.yml`, or cannot read it as YAML; write that in the report
    - In a bundle where the conditions above hold, recommend for Tasks the values of `statuses` converted as `sync` does. Convert by lowercasing, turning each run of characters other than letters and digits into `_`, and removing `_` at both ends (`In Progress` becomes `in_progress`). For a finished Task, use the last string value, converted. The statuses before it do not make a Task finished, even one named `done` (ADR-074). For a Task not started yet, recommend `default_status` in `config.yml`, converted by the same rule. When there is no `default_status`, when it is not a string, when it converts to nothing, or when its converted value differs from every converted value of `statuses`, recommend the first string value of `statuses` that does not convert to nothing, converted by the same rule. This is because `sync` cannot export a value that is not in `statuses`. Do not use `to_do` either unless it is in `statuses`. If the value decided this way is the same as the value for a finished Task, ask the user
    - Example: with `statuses: [Backlog, In Progress, Done]` and `default_status: Backlog`, a Task not started yet gets `backlog`, a Task in progress `in_progress`, and a finished Task `done`
    - If the original document seems to use a middle status to mean finished, do not write it as it is; confirm with the user. Write it in the report too
    - If any existing Task from step 0.4 seems to use a middle status to mean finished, write it in the report. This skill does not rewrite it. Under ADR-074 that Task is not finished
  - The values for Risk and other types are up to the project. Show candidates (`open`, `closed` and so on) and ask
- Check the recommended keys of each type in the "Recommended keys" table of the specification (`docs/spec/schema.md`), and include them in the diff. Without them, `validate --strict` shows `missing-recommended`. Do not fill in values by guessing
  - Meeting: propose `occurred_at` from the date of the minutes and `participants` from the attendees. If the minutes have no attendees, do not guess from the names in the body; ask the user. If it is not known, do not write it. If the minutes give no time, ask the user too; if it is not known, write the date only
  - Communication: write `occurred_at` and `participants` by the same rules as Meeting. Propose `channel` from the medium (mail, chat and so on)
  - Task, Risk: ask for `owner`. If the user confirms there is no owner, write `owner: null`
  - Requirement, Decision: write the basis with one of `derived_from`, `depends_on` and `sources`. If the user confirms there is no document or material it is based on, write `derived_from: null`. Ask whether there is a basis in step 4, together with the dependency candidates. `satisfies` does not count as the basis of a Decision ("Choosing the key" in step 3)
  - Change Request: write `received_at`, `requested_by`, `changes` and `state`. For a change request that changes no existing document, write `changes: null` after the user confirms
- Recommend writing `owner` as an ID in Latin letters. The user decides whether to write it as a name in kanji
- A person named in minutes or notes is not necessarily the owner. It may be the speaker or the person who filed it. Always confirm before making them the `owner`
- If a date has no year or time, show a value filled in from the context of the document (such as the date of the minutes) and get confirmation
- Give `--at` the date and time of the last update of the content, with a time zone. `new` writes `generated` and `modified` with it
  - Moved documents and split documents: the date of the last commit that changed the original file (`git log -1 --format=%aI -- <original path>`). The content has not changed, so if you use the adoption time, you lose which documents are newer. Use the current time only if the original file already had uncommitted changes before the adoption started
  - Newly created documents (stand-in documents, documents created from minutes): the current time. Get it only once at the start of the adoption, and use the same value for all documents newly created this time. If you get it per document, a target becomes a few seconds newer and `stale` reports the document as older. On GNU date, for example, get it with `date --iso-8601=seconds`. Use the form `2026-11-25T10:00:00+09:00`
- `--by` shows the person or system that wrote the content. `new` writes it as the `by` of `generated` and `modified`
  - Moved documents and split documents: a person wrote the content, so suggest `human:<id>` from the author of the last commit that changed the original file (`git log -1 --format=%an -- <original path>`), and get confirmation. Use lowercase Latin letters, digits and `-` for `<id>`. If the author name contains spaces or Japanese, or it is a shared account, ask the user
  - Newly created documents: a value that shows an agent created it ("Shared conventions", `generated.by`)
- Write only the lifecycle (`draft`, `stable`, `deprecated`) in `status`. Write progress in `state`
- `--created-at` and `--created-by` show when the document came into being and who created it. `new` writes them to `created`. Without them, `created` takes the values of `--at` and `--by`
  - Moved documents and split documents: the date and author of the first commit of the original file. Suggest them from the last line of `git log --diff-filter=A --format="%aI %an" -- <original path>`, following the same rules as `--by`. If they are the same as `--at` and `--by`, they may be left out. If the original file is not committed yet, nothing is printed: leave them out
  - Newly created documents: leave them out
- `new` writes `modified` too, with the values of `--at` and `--by`. For moved and split documents, it is the date and author of the last commit (ADR-110)
- `new` also writes the content hash (`content_sha256`). Use neither `adaptrace stamp <document>` nor `adaptrace migrate <document> --by` after writing. `stamp` would set the time of the record to now. Adding a source with a `resource` or `url` needs `stamp`, as the shared conventions say: tell the user the record's time becomes now, and get approval

### Location and file names

- Put documents in the directory for their type (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For a type that `init` does not create, if the PMBOK template (`examples/pmbok/standard/`) has a document of the same type, use the name of its directory (`schedule/` for `Schedule Baseline`). Otherwise, create a directory named after the type in lowercase, with spaces as `-` (`glossary/` for `Glossary`)
- Write file names with lowercase Latin letters, digits and `-`. If the original document has an ID, put it at the start (`req-1-mfa.md`, `adr-0001-idp.md`). Start minutes with the date (`2026-11-10-weekly.md`). If there is no ID, propose a short English name from the title and show it in the diff. A document of a type the project has only one of may use the file name in the PMBOK template (`schedule-baseline.md` for `Schedule Baseline`, `wbs.md` for `WBS`). Do not use this rule for the numbered samples of the template (`req-001.md`, `dec-001.md` and so on) or for types with several files (`Management Plan`)
- A split document does not take the path of its original file. The original stays until step 5.4, and `new` refuses an existing path
- For each new document, add a one-line link to the `index.md` of its directory. If you create a new directory, create its `index.md` and add a link to it in the root `index.md` too. Write the link line in the same form as the root `index.md`: `* [display name](file name)`. Match the heading of the directory's `index.md` to the existing `index.md` files of the bundle. When the directory name follows the template, use the heading of the template's `index.md`. But if the existing headings are in English, use an English heading for what the directory holds (`# Schedule` for `schedule/`). For a type not in the template, use the English type name in the plural if the existing headings are in English (`# Glossaries`, after `# Decisions`), and a Japanese heading if they are in Japanese. Use the same heading as the display name of the link in the root `index.md`. Include both in the diff of step 5

### When moving a document into the bundle

- Keep the body of the original document as is. In split documents, make the heading of that entry the top level (`#`). Ask the user whether to remove from the body the information moved to the frontmatter (such as "Owner: Sato")
- If the original file has a frontmatter, ask the user which keys to keep, and give them with `--set`. Remove the frontmatter from the `.body`: `new` refuses a `.body` that starts with `---`
- A `--set` value is only a string or `null`. Show the user any key in a form `--set` cannot give, such as a nested mapping, and ask what to do with it. Write it in the report too
- Changes to the body made for the adoption, such as changing heading levels or removing lines moved to the frontmatter, are treated as changes that do not change the meaning. Keep `--at` at the original date and time. Show the changed parts in the diff of step 5 and get approval. Do not make changes that alter the meaning of the body during the adoption
- When you move one file as a whole, make the file that holds the body with `cp <original path> <bundle>/<document path>.body` (example: `cp docs/mfa.md .adaptrace/requirements/mfa.md.body`). It copies the content without changing a single character. Leave the original where it is, and delete it after the documents are written (step 5.4). If the work stops, the original is still there
- The exception is a file in the bundle without a frontmatter, taken in at the same path. `new` refuses the path of an existing file, so in step 5.1, move it to `<document path>.body` with `git mv`
- Only a file that Git tracks and that has no uncommitted changes can be taken in at the same path. Check that `git ls-files -- <path>` prints the path and `git status --porcelain -- <path>` prints nothing. This is so that stopping can return it to the committed content with `git restore`. When reading the file to build the adoption plan, note its `git hash-object --no-filters -- <path>` value. In this skill, always run `git hash-object` with `--no-filters`. The `.gitattributes` filters depend on the path, so without it the same content may give different values at the original path and at the `.body`
- Do not take in at the same path a file Git does not track, or one with uncommitted changes. Ask the user whether to commit it first, or to copy it with `cp` to another path and take that in
- Git decides whether it is a move from how similar the contents are. A short document, where the frontmatter lines are many compared with the body, is often seen as a deletion and an addition. Check the result after the `git add` of step 5.8 with `git diff --cached -M --stat`, and include it in the report. If the user decides not to `git add`, say in the report that the result was not checked
- When you split a file or leave a pointer at the original location, Git does not treat it as a move. Tell the user that the history stays at the original path
- If you do not leave a pointer at the original location of a split file, delete the original file with `git rm`. If the same content stays in two places, only one gets updated and they drift apart. Include the deletion in the diff of step 5 and get approval
- Ask whether to leave a file at the original location that points to the new location. If you leave one, keep the original heading and replace the body with the pointer (example: "This document has moved to [.adaptrace/requirements/](../.adaptrace/requirements/index.md)."). For a split file, list every document it was split into (example: "The content of this document has been split into the following documents." followed by one line with a link per document)
- Search the repository for links to the original file or directory and sentences that contain its path with the search tool, and tell the user as a list. Include mentions of a directory such as `docs/adr/`. The user decides whether to rewrite them
- If a directory becomes empty after the move, tell the user

### When placing a stand-in document

- Create the stand-in document in the directory for its type. In the body, briefly write where the original file is and what document it is
- Point to the original file with `resource`. **The path is relative to the stand-in document and starts with `./` or `../`**
- Get the SHA-256 to record by running `adaptrace stale --format json` after writing the stand-in document. Among the reasons (`reasons`) for that document, take the `current` value of the one whose `kind` is `resource-unrecorded`, and write it to `resource_sha256`. You may treat this addition as approved together with the diff of the stand-in document. Write "The SHA-256 is recorded after writing" in the diff
- Why use the value from `stale`: for text files, it computes the hash with CRLF line endings treated as LF, so it can differ from the value of `sha256sum`
- Write `resource_sha256` by hand, after creating the document with `new`, only in the stand-in documents this skill newly creates. "Record it with `review --files`" in "Shared conventions" is the rule for existing documents. `resource_sha256` is not part of the content hash, so it needs no record such as `stamp`
- Give `resource` with `--set resource=<path>`. A source written with `--set sources=<title>` becomes an entry with only a `title`
- If `stale` reports `resource-missing`, the path is wrong or the file cannot be read. Check the path and tell the user

```bash
adaptrace new requirements/requirements-spec --type Requirement --title "Member site requirements specification" --set resource=../../docs/requirements.md --set "sources=Customer RFP" --body-file .adaptrace/requirements/requirements-spec.md.body --at 2026-11-25T10:00:00+09:00 --by claude-code/claude-opus-5-5
```

- `sources=Customer RFP` is an example of a basis in material outside the bundle. After writing, write the 64 hex digits that `stale` reported to `resource_sha256`

## 3. Select candidate dependencies

For each document brought in, select candidate dependencies. Decide by reading the body and the bodies of the candidate targets.

### Choosing the key

Write dependencies from the downstream document to the upstream document. The test is: "If the target changes, should this document be reviewed?"

| Key | Meaning | Example |
|---|---|---|
| `derived_from` | Made from the target's content | Acceptance criteria → requirement, a decision created from minutes → minutes, a decision made from a requirement → requirement |
| `satisfies` | Exists to satisfy the target (a requirement) | Task → requirement, a design decision to realize a requirement → requirement |
| `depends_on` | Assumes the target | Risk → decision, schedule → task |

The recommended keys of the specification do not count `satisfies` as the basis of a Decision. With `satisfies` alone pointing to a requirement, `validate --strict` shows `missing-recommended`. A decision that realizes a requirement points to it with `satisfies`, and to the same requirement with `derived_from` as its basis. Without `satisfies`, `adaptrace coverage` shows the requirement as not satisfied. A decision only made from a requirement, without realizing it, gets `derived_from` alone.

The following keys do not propagate reviews. Suggest them only when the body or the user's explanation gives clear grounds.

- `supersedes`: this document replaced the target's decision
- `blocks`: this document is holding up the target's work
- `changes`: a change request changes the target document

### Finding candidates

- Candidate targets are the existing documents in the bundle and the documents brought in this time
- Use clues such as links in the body, document IDs (ADR-012, REQ-3 and so on), shared terms, and phrases like "based on" or "assuming"
- You often cannot read the original file of a stand-in document (Excel and so on). In that case, do not guess candidates. Ask the user: "Which documents, when changed, mean this file should be reviewed?" For a schedule, tasks and the WBS are candidates
- Also look for candidates in the other direction: existing documents (those listed by `list` in step 0) that should depend on the new document. Writing these changes existing documents, so show them separately

### What not to suggest

- Anything that creates a cycle. In the plan that combines this time's candidates with the dependencies that already exist, if this document can be reached from the target, making the target a dependency creates a cycle. `adaptrace impact` works only on documents already in the bundle, so decide for documents not yet brought in based on the plan. `validate` after writing does the final check for cycles
- Anything already covered transitively. If A depends on B and B depends on C, you normally do not add A to C. However, use only existing dependencies and dependencies the user has decided to adopt for this judgment. Do not judge something "already covered" through a candidate that is not decided yet
- Do not connect documents just because they seem related, even across types. For example, suggest that a task assumes a design decision only when the body gives grounds
- Anything that is only "related", where a change to the target would not mean reviewing this document. Too many connections make almost every document a review target after a single change. If you only want to refer to it, use a link in the body

## 4. Decide with the user

For each document, show the candidates in a table.

| Candidate | Key | Grounds | Likelihood |
|---|---|---|---|
| `/decisions/auth-provider.md` | `depends_on` | The body says "assuming we use IdP-X" | High |
| `/requirements/mfa.md` | `satisfies` | The title and acceptance criteria match | Medium |

- In the grounds, write a short quote from the body or the clue
- Order candidates from most likely, up to about five per document
- The questions of steps 1 to 4 may be asked together. Ask about four questions at a time at most. If no dependency is added to existing documents and there are few candidates, the adoption of step 4 and the diffs of step 5 may be shown at once. When adding to existing documents, first ask whether to use `--reviewed` ("When you change dependencies" in "Shared conventions")
- Ask which to adopt with choices (multiple selection). If there are many choices, split them over several questions. For documents with few candidates, ask about several documents in one question to reduce back-and-forth
- For a candidate where the key is unclear, also ask which key to use
- Also accept dependencies the user names that are not among the candidates. Check that these do not create a cycle either

## 5. Show the diff, then write

Show what was decided for each file, and write only after approval. Show a document to create as the `new` command to run and its body. Show changes to the body of a moved document as a diff from the original file. Say also that `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`. The preview of `new` cannot run before the `.body` is in place, nor for a document whose dependency does not exist yet. So get approval on the planned command and body.

After approval, write in this order.

1. Copy the body of each document moved as a whole to `<document path>.body` with `cp` ("When moving a document into the bundle"). Leave the originals where they are until 4. Before any other file, check again all the files taken in at the same path. Check with `git ls-files` and `git status --porcelain` that Git tracks them and they have no uncommitted changes, and that their `git hash-object` values are the ones noted. If the user edited one after the approval, the approved body changes no longer fit its content, and the `git restore` on stopping may discard the edits. If any check fails, copy and move nothing, stop the work ("When the work stops partway" below), and ask the user whether to build the plan again. If all pass, move each to `<document path>.body` with `git mv`. Right after the move, the value of the `.body` should be the one noted. If not, treat it as edited by the user
2. Write the bodies to the `.body` files. In a copied `.body` and a `.body` moved with `git mv`, make the approved changes to the body (heading levels, removing the lines moved to the frontmatter or the original frontmatter) with the tool that edits files. Write the `.body` of split and newly created documents with the tool that writes files. Before changing a `.body` moved with `git mv`, check that its value is the one last noted. If not, the user has edited it: do not change it, and stop the work. After changing it, note its value again. This is so that 3 and stopping can check whether the user edited it
3. Create the documents with `adaptrace new`, dependencies first: `new` refuses a dependency that does not exist. For each document, first run it without `--write` and compare it with what was approved. If it is the same apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again
   - When approval is not given, or `new` refuses and it is decided not to create the document, delete that document's `.body` (the shared conventions). The original is still there. But a `.body` moved from a file in the bundle is the user's original file: first check that the `git hash-object` value of the `.body` is the one last noted. If not, the user has edited it: do not move it back; leave it as it is, leave it to the user, and say so in the report. If it is, do not delete it; move it back to its original path with `git mv <document path>.body <original path>`, and return it to the committed content with `git restore --source=HEAD --staged --worktree -- <original path>`
4. Delete each original made into documents with `git rm`, or rewrite it into a pointer ("When moving a document into the bundle"). Run `git rm` once for each original: given several paths, it deletes none of them when one is refused. Delete a file Git does not track with `rm`. Do not delete a file taken in at the same path: that path is now the document. Keep the originals not made into documents. If `git rm` refuses because of uncommitted changes, keep that original, without `-f`. Whether the changes are in the documents is not known, so leave its deletion to the user and say so in the report
5. Write the dependencies of existing documents. Do not write them by hand; make them with `adaptrace link` (the rules below)
6. Update `index.md` and `log.md`
7. Record the SHA-256 of stand-in documents with the value from `stale` ("When placing a stand-in document")
8. Ask whether to `git add` the files this skill created or changed. The recommendation is to add them. They are the files `init` created in step 0, the newly created files, the moved documents, the documents given frontmatter, the existing documents given dependencies with `link`, the updated `index.md` and `log.md`, and the original files left with a pointer. Do not name the originals deleted in 4: `git rm` has staged their deletion, and Git sees each with its new document as a move. An untracked file deleted with `rm` has no record in Git. Without adding, tell the user that only the deletions stay staged. For a file in the bundle moved to a `.body` with `git mv`, name both the document path and the `.body` path. `git mv` staged the move to the `.body`, so tell the user that without adding, a move to a `.body` that no longer exists stays. Add the files one by one by name. Do not use `git add -A` or `git add .`, which would also stage other work in progress. If the checks after writing change a file with `set` or `link`, ask whether to `git add` that file again

When the work stops partway (anywhere in 1 to 8):

- Do not do the remaining steps. Do not delete originals not yet deleted
- Delete the `.body` files not yet made documents. But handle a `.body` moved from a file in the bundle as 3 says. If the user has not edited it, move it back to its original path with `git mv` and return it to the committed content with `git restore`
- If documents were already made, ask whether to `git add` them, as in 8. Name only the files already written. For a document taken in at the same path, name its `.body` path too, since the move to the `.body` staged by `git mv` remains
- In the report, say which steps were done and which remain. Also name the `.body` files deleted, the files moved back to their original paths, and the `.body` files not moved back because the user had edited them. Also name the originals whose content is now in two places, the documents not in `index.md`, and the deletions and moves left staged

Rules for writing:

- Write the values of dependency keys as paths inside the bundle starting with `/`
- When you add dependencies to an existing document, do not change `generated`, because the meaning of the body has not changed. Add them with `adaptrace link`, following "When you change dependencies" in "Shared conventions". The new documents they point at were created in 3, so `link` passes its checks
- Ask whether to add one line to `log.md` about the adoption. If you add it, write it under a heading for today's date (`## YYYY-MM-DD`), newest first. Use the form `* **Creation**: <description>`. The `**Initialization**` line that `init` writes is in English, but write the description in the same language as the body of the bundle's documents, not in English

After writing, run the following.

1. `adaptrace validate --strict`: run it after recording the SHA-256, and compare with step 0
   - New errors: explain the cause and show a diff that fixes them
   - New `missing-recommended`: list the documents and keys in the report. If the values are known, decide with the user whether to fill them in. Write `owner` and the like with `adaptrace set`. Of the basis keys, write `derived_from` and `depends_on` pointing to documents with `adaptrace link --add`. Ask first whether to use `--reviewed`, as in "When you change dependencies" in "Shared conventions". Settle `sources` and a `null` dependency key (`derived_from: null`, `depends_on: null`, `changes: null`) in the diffs of step 5. If they are still missing after writing, report them as what the user decides later. Writing `sources` with `set` moves `generated` to the current time, so the original date is lost, and the dependents become due for review. No command writes `null` to an existing document. The `missing-recommended` of `occurred_at` and the `invalid-datetime` of a date-only `occurred_at` do not change the exit code
   - Warnings left for recommended keys whose values the user has not decided, with exit code 1, are a normal result. Write the remaining warnings in the report, and if CI runs `validate --strict`, say that it fails until the values are filled in
2. `adaptrace stale`: if documents are reported as older because of the new dependencies, tell the user. This is because the target is newer. Report the documents other than those recorded with `link --reviewed` in step 5 as needing review
3. Pick one upstream document, run `adaptrace impact <document> --order review`, and check with the user that the listed documents are as intended. `needs review` appears only on documents older than that document, so "0 documents to review" is not a problem. What you check is which documents are listed

## 6. Report

Finally, report the following together.

- The documents brought in (moved, given a stand-in document, given frontmatter)
- The dependencies added, and the candidates not adopted
- The results of `validate` and `stale`
- What the user decides later (documents with no owner, links at the original location and so on)
- What step 2 says to write in the report: that `config.yml` could not be read, and a mismatch between the Backlog.md `statuses` and how the imported or existing Tasks use them
- If the project uses Backlog.md (the `backlog/config.yml` of step 2) and Tasks were brought in, propose exporting them to Backlog.md with `adaptrace sync`. This skill does not run `sync`
- That the adopted documents were created with `new`, so their records have the content hash, and missed updates can be checked

If the user wants to see a diagram of the dependencies, show the output of `adaptrace graph --format mermaid`.
