# adaptrace-minutes (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-minutes/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill reads meeting minutes and turns what was decided, the work that was assigned, and the risks that were found into documents in an Adaptrace bundle. Besides creating new documents, it also updates existing ones, such as the `state` of a finished task or a decision that was replaced. Use it when the user says "Take in these minutes", "Record what we decided in the regular meeting", or "Create tasks from these minutes", or when the user hands over a minutes file or text. It writes only after the user approves the diff.

## adaptrace-minutes

Create documents in the Adaptrace bundle (`.adaptrace/` by default) from minutes, and update existing documents.
First put the minutes in the bundle as a `type: Meeting` document. The documents you create point to it with `derived_from`.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
The specification of the CLI's `adaptrace extract` (the section "Extracting from minutes" in the same file) is also a useful reference for how to create documents.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## The common path

The most common case is taking in a minutes file from outside the bundle and creating new tasks and decisions.

1. In step 0, check how to run Adaptrace and where the bundle is. Look at the existing documents, the values used for `state`, and the current date and time
2. In "Find the document of the same meeting" in step 1, look for a document of the same meeting. If there is a `status: draft` draft, follow "Add to a draft" in step 1
3. If there is no document of the same meeting, show the diff of the minutes document in "Create a new one" in step 1. Write it first, after approval
4. In step 2, sort the content of the minutes into items, and confirm them with the user in a table
5. In step 3, show the diff of a new document for each adopted item, and write it after approval. New documents point to the minutes document with `derived_from`
6. In step 4, change `state` and the like of finished tasks with `set`
7. In step 5, ask whether to record in `log.md`, run `validate`, and report

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6).
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **Do not fill in anything the minutes do not say by guessing.** For the person in charge, due date and `state`, use only what is written in the minutes. If you do not know, ask, or leave it empty.
  - Write the person in charge in the same `owner` format that existing documents use (for example, "Ito" in the minutes becomes `ito`). If you do not know the mapping, ask.
  - For a due date without a year ("June 2"), use the nearest such date on or after the meeting date ("January 15" in a December meeting is in the next year). Note in the confirmation table of step 2 that you filled in the year.
- "We discussed" or "an opinion was raised" in the minutes is not a decision. Separate what was decided from what was not.
- **Do not write contact details in the bundle.** Do not write e-mail addresses, phone numbers or signatures in the minutes document or in any other document.
- For a request that changes requirements or scope, do not rewrite requirements in this skill. Guide the user to accept it as a change request (skill `adaptrace-change-request`).
- For `generated.at` of a new document, use the date and time you got in step 0.
- Update `generated` of an existing document only when you change the meaning of its body. Change `state`, `owner`, `due`, `status`, `occurred_at` and `participants` with `adaptrace set`. `set` does not change `generated`; it writes only `modified`. Write `generated` with `adaptrace stamp` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). `generated.at` is the last update of the content. Making it newer puts the dependent documents up for review. `adaptrace supersede` updating the `generated.at` of the document it keeps (a new decision, or a minutes document) is the exception.
- **Describe dependencies in sentences, not by key names.** When you confirm something with the user, do not show only key names such as `depends_on`. Write what happens in a sentence, such as "This task will build on the new decision". You may add the key name in parentheses after the sentence.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace impact decisions/adr-0004-stock.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `derived_from: /meetings/2026-05-12-stock.md` |
| A link in the body (reference) | Relative path from that document | `[Stock allocation](../tasks/stock-allocate.md)` |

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
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title <title> --set <key>=<value> --body-file <the .body path> --by <by> --at <datetime>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by` and `--at`, use the values the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
    - With `--set`, an entry of `sources` can have only a `title`. A source with a `resource` or `url` is added by hand after the document is created, and recorded with `stamp`
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review`, write the records themselves. If you then change the body by hand, record it as above
  - `missing-content-hash` is a document without `content_sha256`, so a change without a record cannot be checked. It fails `validate --strict`. A document `adaptrace new` created has `content_sha256`. Do not change existing documents: show the user the advice in the message of `validate`. Use the `adaptrace migrate <document> --by` it advises only for documents the user checked are as their records say. An agent does not vouch for documents it did not write. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write `content_sha256` or `sha256` by hand
- **The version of Adaptrace**: if lines starting with `stamp <document>`, `set <document>`, `link <document>`, `review <document>` and `migrate [bundle]` are not all in the command list (`Commands:`) of `adaptrace --help`, tell the user to update Adaptrace and stop the work before writing any record. If there is a bundle, once its location is settled and before writing any document, run `adaptrace migrate --bundle <bundle> --format json` without `--write`. If the JSON it prints has `refused`, follow "When the CLI refuses" below. It refuses, for example, a wrong `--bundle`, or a bundle not migrated yet with changes not committed. Once it is dealt with, check again. If the user does not deal with it, stop the work. If there is no `refused`, read `config` whatever the exit code. If `config` is `null`, the bundle is migrated, and the other keys (`documents`, `remaining` and so on) need not be read: a command refuses a document that does not follow the rules when it writes, and tells what to do. If `config` is not `null`, the bundle is not migrated yet. Then write nothing, point the user to the migration of the whole bundle, and start the work once it is migrated. If the command ends without printing JSON, do not guess the cause: write nothing and show the user the message. The line that starts with `adaptrace:` is enough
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
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on. If there is no bundle, tell the user that the existing documents need to be brought in first (skill `adaptrace-adopt`).
   - Once the bundle is decided, before writing any document, check the version of Adaptrace and the migration of the bundle as "The version of Adaptrace" in "Shared conventions" says
3. Check the current state.
   - `adaptrace validate`: note the errors and warnings that exist before taking in the minutes.
   - `adaptrace list --format json --columns type,status,state,owner,due,occurred_at,participants`: the existing documents. Use this to check for duplicates and to find the documents to update. Also check how existing `Meeting` documents write `participants`. `list` excludes documents with `status: deprecated`, so run it again with `--status deprecated` and check replaced decisions and similar documents too.
   - `adaptrace board --format json`: the values used for the `state` of tasks (the column names). `board` makes columns only for values in use. Choose the value meaning "not started" from the column names of `board`. If there is none, use `to_do`, a default value of `board`. But in a bundle where the Backlog.md item below applies, the following value comes before the values the bundle uses and `to_do`. Use `default_status` in `config.yml`, converted as `sync` does. When there is no `default_status`, when it is not a string, when it converts to nothing, or when its converted value differs from every converted value of `statuses`, use the first string value of `statuses` that does not convert to nothing, converted by the same rule. This is because `sync` cannot export a value that is not in `statuses`. Do not use `to_do` either unless it is in `statuses`. Decide the value meaning "finished" as follows
     - Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when its last string value converts to nothing by the rule below (a value of only symbols or spaces). Treat values that are not strings as absent. They also do not apply when you cannot read `config.yml`, or cannot read it as YAML; write that in the report. They also do not apply when `board` warns `config.yml could not be read` or `is not a directory`; write the warning in the report. If the user named a directory, give `--backlog <directory>` to `board`, even when this item does not apply
     - In a bundle where the conditions above hold, use the last string value of `statuses`, converted as `sync` does. Convert by lowercasing, turning each run of characters other than letters and digits into `_`, and removing `_` at both ends (`Done` becomes `done`, `Ready for Release` becomes `ready_for_release`). The statuses before it do not make a Task finished, even one named `done` (ADR-074). This item comes before the values the bundle uses and the default of `board`
     - If how Tasks are used seems to differ from the order in `config.yml` (such as a middle status used to mean finished), write it in the report. This skill does not rewrite the `state` of existing Tasks for this reason
     - In other bundles, use the value the bundle uses to mean finished. If there is none, use `done`, a default value of `board`
4. Get the current date and time with the time zone, once (for example, with GNU date, `date --iso-8601=seconds`).
5. Check whether `supersede` is in the list of `adaptrace --help`. If not, tell the user to update Adaptrace, and stop. It is used to replace a decision and to replace a document of the same meeting, and which is needed is known only in steps 1 and 2, so check it first. Do not edit `supersedes` or `status` by hand instead.

## 1. Put the minutes in the bundle

You receive the minutes as a `type: Meeting` document in the bundle, as a file outside the bundle, or as text pasted into the conversation.

In every case, as a rule, write the date and time of the meeting (`occurred_at`) and the attendees (`participants`) in the `Meeting` document ("Date, time and attendees" below, which also gives the exceptions).

### Find the document of the same meeting

Whether the minutes are in the bundle or not, first look for a document of the same meeting. A draft made before the meeting is at `meetings/<day planned>-<meeting name>.md` (ADR-056). The skill `adaptrace-weekly` uses `weekly` as the name, and `adaptrace meeting --write` the name the user chose. One meeting gets one document.

1. Decide the meeting day and the meeting name (a short name in lowercase letters, digits and `-`) from the minutes. If the day is not known, ask; do not use today's date. Match the name to the way existing drafts are named.
2. Look for candidates. With `adaptrace list --type Meeting --columns status,occurred_at --format json`, take documents that match either of the following. `list` leaves out `deprecated` documents.
   - The file name starts with `<meeting day>`, because the minutes and the draft may write the meeting's name differently
   - The day of `occurred_at` is the meeting day, so that minutes already taken in are not missed. Compare the day after converting `occurred_at` to the meeting's time zone

   If the minutes being taken in are already a document in the bundle, leave that document itself out of the candidates. Some documents write `type` differently, such as `meeting`, so also look in the `list` result of step 0 for documents whose type is `Meeting` in any case. That result also has `deprecated` documents; do not take them as candidates
3. Show the candidates and ask whether one is the document of the same meeting as these minutes. With one, confirm that it may be used. With several, have the user pick. With none, or if the user says none of them is the same meeting, ask whether a draft was made before the meeting, because a draft named by the day it was made, such as one from `meeting --write` in v1.1.0, cannot be found by name.
4. Handle each result as follows.

| Minutes | Document of the same meeting | Handling |
|---|---|---|
| Outside the bundle | A draft with `status: draft` | Add to the draft ("Add to a draft" below) |
| Outside the bundle | A document without `status: draft` | Minutes may have been taken in already. Show it, and ask whether to add to it or stop. To add, follow "Add to a draft", but do not change `status`. If the headings to add under are missing, ask the user where to write |
| Outside the bundle | None | Create a new minutes document ("Create a new one" below) |
| In the bundle | A draft with `status: draft` | Keep the minutes document and replace the draft ("Replace the draft" below) |
| In the bundle | A document without `status: draft` | There are two minutes of one meeting. Ask the user which to keep, and follow "Replace the draft" |
| In the bundle | None | Use that document ("Use the document in the bundle" below) |

### Add to a draft

- Add the decisions and action items under the draft's headings ("決まったこと" and "宿題", or "Decisions" and "Actions" in a `meeting --write` draft). Keep the heading words as they are. Do not link to the documents created in this intake: they point to the minutes with `derived_from`, and a link to a document not yet written would be broken.
- At the end of the document, make a "議事録" heading (`Minutes` if the draft's headings are in English), and copy the body of the minutes under it, to keep the discussion and the reasons. Leave out the minutes' title line and demote its headings one level. Leave out contact details and signatures, and tell the user so.
- Content that is neither a decision nor an action item (reports, concerns, wishes) stays in the body under the "議事録" heading. Do not put it under the decisions heading.
- If the decisions heading already has content, or there is a "議事録" (`Minutes`) heading, minutes may have been taken in already. Ask before adding.
- Add `occurred_at` and `participants` to the frontmatter. If the minutes are final, also ask whether to remove `status: draft`. To remove it, delete the `status` key; do not write `stable`.
- Do not write the frontmatter by hand. Change it with `adaptrace set <minutes> --set occurred_at=<datetime> --set participants=<name> --by <agent>/<model ID> --at <date and time from step 0>`. Give `--set participants=<name>` once for each person. To remove `status`, give `--unset status`. Show the diff as the output of running it without `--write`. `set` writes only `modified`. `set` writes lists over several lines; leave that form even when it differs from the `[...]` of the example.
- Keep the "Participants" section of a `meeting --write` draft as the plan of invitees. Write the actual attendees in the `participants` frontmatter and in the body under the minutes heading.
- The meaning of the body changes, so after writing the additions, update `generated` with `adaptrace stamp <minutes> --by <agent>/<model ID> --at <date and time from step 0> --write`. Once approved, run the `set` above with `--write` first, then write the addition and run `stamp`, so that what is written matches the `set` diff shown. Even if a person made the draft, `by` may be the agent; the git history keeps who made it. Do not change the title or the agenda.
- Do not remove the `depends_on` of a `meeting --write` draft or the `supersedes` of a draft made again. This is an exception to the rule of no dependency keys on minutes documents.
- What to add is settled only after "2. Read the minutes and sort them into items". So do not write the draft in this step: show it together with the confirmation of step 2 and the diffs of the documents to create, and write it after approval. Whether to remove `status: draft` may be asked together with the question on whether the minutes are final.

### Replace the draft

Decide which document of the same meeting to keep and which to replace. Do the replacement in this step 1 after approval, before "3. Create new documents", because the new documents point to the kept document. With a draft, keep the minutes document and replace the draft. With two minutes, keep the one the user chose.

- Show the list of changes with `adaptrace supersede <document to replace> <document to keep> --at <date and time from step 0> --by human:<ID> --format json`, and after approval run it with `--write` instead of `--format json`. Handle errors as in step 2 of "Replacing a decision".
- For `--by`, use the ID of the person who decided the replacement. Ask for it before the first `supersede` run. Do not guess it from the git user name or the like. `supersede` refuses to run without `--by`.
- The `depends_on` of the replaced document is taken over by the kept document, and the replaced document becomes `deprecated`. The kept document also gets `supersedes`. This is an exception to the rule of no dependency keys; do not remove them.
- New documents point to the kept document with `derived_from`.
- Then also do "Use the document in the bundle" below for the kept document.
- `supersede` makes the kept document's `generated.at` newer, so documents made from it earlier appear in `stale`. Their content did not change; say so in the report.
- The documents that pointed to the replaced document are moved to the kept document and get a review request (`review_requested`; ADR-065). They appear in `stale` with the reason `review-requested` until the request is settled (ADR-067). They were only moved, so if a review finds no change is needed, record it with `adaptrace review <document> --because <kept document>`. That request is settled in the same write, and it writes `verified`. Say in the report that the skill `adaptrace-review` can carry this out.

### Use the document in the bundle

- If it lacks `occurred_at` or `participants`, show a diff that adds them. If `occurred_at` is a date alone, or the people in `participants` differ from the attendees in the minutes (an attendee missing, an absentee listed), show a diff that corrects them. If the same people are only written another allowed way (names or stakeholder document paths), do not change them. If the time is not known, keep the date-only `occurred_at` instead of removing it, and say so in the report.
- Add and correct them with `adaptrace set`. Show the diff and choose `--by` as in "Add to a draft" above.

### Create a new one

- The path is `meetings/<meeting date>-<meeting name>.md`. Write `<meeting name>` briefly in lowercase letters, digits and `-` (`weekly` for a regular meeting, `kickoff` for a kickoff). If a document is at the same path (another meeting's document, or a replaced `deprecated` draft), do not add `-2`; decide another name with the user, so that one meeting gets one document and the record of the replacement stays.
- The frontmatter is `type: Meeting`, `title` (the meeting name and date), `occurred_at`, `participants` and `created`. Do not write `generated`: `stamp` writes it. Do not add dependency keys. After writing, run `adaptrace stamp <minutes> --by <agent>/<model ID> --at <date and time from step 0> --write`.
- Copy the content of the minutes into the body as it is, but leave out contact details and signatures. Tell the user that you left them out.
- Add a one-line link of the form `* [display name](file name)` to `meetings/index.md`. If `meetings/` does not exist, create `meetings/index.md` and also add a link to it in the root `index.md`.

```yaml
---
type: Meeting
title: Inventory management regular meeting (2026-05-12)
occurred_at: 2026-05-12T10:00:00+09:00
participants: [ito, suzuki, tanaka]
created: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

Date, time and attendees:

- `occurred_at` is when the meeting started, with the time and the time zone (`2026-05-12T10:00:00+09:00`). A date alone gives a `validate` warning. If the minutes do not show the time, ask. If the user does not know either, leave out `occurred_at` and say so in the report.
- If neither the minutes nor the user name the time zone, show the time zone of the date and time from step 0 and confirm it with the user. Where daylight saving time applies, use the offset in effect on the meeting date. Do not use it without confirming, because the clock of the environment may be in UTC.
- `participants` is the list of attendees in the minutes. Write names the same way as `owner` ("伊藤" in the minutes becomes `ito`, for example). For someone who is not in any `owner`, the ID from `human:<ID>` in `generated.by`, without `human:`, may be a candidate, but confirm it with the user. Do not write `human:`. A stakeholder document's path (`/stakeholders/...`) may be used if there is one. If you do not know the mapping, ask. Do not write absentees. Do not write contact details.
- Show the values you filled in (the time, the time zone, the form of names) together with the diff of the minutes document, and get approval.

Write the minutes document first, after approval, because the documents created in later steps point to it with `derived_from`. When adding to a draft, however, write it together with the confirmation of step 2, as "Add to a draft" above says.

## 2. Read the minutes and sort them into items

Sort the content of the minutes into one of the following. One remark can produce several items.

| Category | Examples | Step |
|---|---|---|
| New document | What was decided (`Decision`), work that was assigned (`Task`), a risk raised as a concern (`Risk`), a milestone with a fixed date (`Milestone`), an agreed requirement (`Requirement`), acceptance criteria (`Acceptance`) | Step 3 |
| Update to an existing document | A task was finished, the person in charge or due date changed, a decision was replaced, a risk went away | Step 4 |
| Becomes a change request | A request from a customer or user that changes requirements or scope | Guided in step 5 |
| Not made into a document | A report with nothing decided, something still under discussion, small talk | Mentioned in the report only |

- For each candidate new document, check whether an existing document already covers the same thing. If so, do not create a new one. Treat it as an update to the existing document.
- A risk may become a document even without a decision. Treat concerns such as "there is a chance that ..." or "... will probably be needed" as candidate risks.
- Treat action items such as "check ..." or "look into ..." as candidate tasks even when no one is in charge. Leave `owner` empty and ask who is in charge.
- Show the result as a table and confirm it with the user. In the table, write the relevant sentence of the minutes (the basis), the document type, and whether to create or update. Also write the values you filled in (the year, the `owner` format). The user decides which items to adopt (ask with multiple choice).
- If you do not know whether the minutes are final, ask in the same confirmation. It decides whether to add `status: draft` to the new documents (step 3).
- Create a new `Requirement` only when the meeting agreed on it as a requirement. If a request was only raised, treat it as something that becomes a change request.

## 3. Create new documents

For each adopted item, show the diff of the document, and write it after approval.

- The path is `<type directory>/<id>.md` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). Follow the naming of the existing documents (if they go up to `adr-0003`, the next is `adr-0004`).
- Use the type names that the bundle uses.
- Frontmatter
  - `derived_from: /meetings/<minutes>.md`
  - `status: draft` shows that the content is a proposal not yet settled. If you know that the minutes are final, checked by the attendees, do not add it. If you do not know whether they are final, add it. Use the same rule when the user leaves the decision to you. Remove it after a person checks the content.
  - For the `state` of a task, use the value meaning "not started" decided in step 0.3. In a bundle where the Backlog.md item applies, if this value is the same as the value meaning "finished", ask the user. Write `owner` and `due` only when the minutes state them.
  - Suggest dependencies on existing documents (`depends_on`, `satisfies` and so on) as candidates only when they can be read from the minutes or the body of the existing documents. Show the basis too.
  - Write the `state` of a risk, its probability and its impact only when the minutes state them.
- The body is a summary of the relevant part of the minutes. You may link to the minutes with a relative path.

```yaml
---
type: Task
title: Implement stock allocation per warehouse
status: draft
state: to_do
owner: ito
due: 2026-05-26
derived_from: /meetings/2026-05-12-stock.md
depends_on: /decisions/adr-0004-stock.md
created: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

- After writing, run `adaptrace stamp <created document>... --by <agent>/<model ID> --at <date and time from step 0> --write`. The created documents can be passed together.
- Add a one-line link to each new document in the `index.md` of its directory. If you create a new directory, create its `index.md` and also add a link to it in the root `index.md`.

## 4. Update existing documents

For each adopted item, show the diff of the existing document, and write it after approval. Change only what was decided in the minutes.

| Content of the minutes | Update |
|---|---|
| A task was finished, or the person in charge or due date changed | Change `state`, `owner` and `due` of that task with `set`. For a finished task, set `state` to the value meaning finished decided in step 0.3 |
| Work was stopped | Add `status: deprecated` to that task with `set` ("Recording a stop" below) |
| A decision was replaced | Create the new decision document in step 3, and replace with `adaptrace supersede` ("Replacing a decision" below) |
| Part of a decision changed | Do not replace it. Update the body of that decision and write the history. Update `generated` too, with `stamp` |
| A risk went away, or a countermeasure was decided | The `state` (changed with `set`) or body of that risk. If the countermeasure becomes a new task, create it in step 3 |

- Do not change anything other than the keys you change. Update `generated` with `stamp` only when you change the meaning of the body. Change keys with `adaptrace set <document> --set <key>=<value> --by <agent>/<model ID> --at <date and time from step 0>`. Show the diff as the output of running it without `--write`. `set` writes only `modified` (see "Rules").
- Do not rewrite a requirement here for a decision that changes its content. In step 5, guide the user to make it a change request.

### Replacing a decision

A replacement is a change that drops the old decision for the new one, one or the other. If the minutes read as changing only part of a decision, handle it as "Part of a decision changed" in the table above. If unsure, ask the user.

1. Create the new decision in step 3. Do not write `supersedes` or the keys taken over from the old decision (`satisfies`, `depends_on`, `blocks`). `adaptrace supersede` writes them.
   - When you create the new decision with `status: draft` (you do not know whether the minutes are final), ask the user whether to replace now. Replacing deprecates the old decision, and the documents that depended on it then point to a draft decision. If they wait for it to be settled, do not replace, and say so in the report.
2. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --format json`. It returns the list of changes without writing. From here on, give `supersede` the same `--at` and `--by` every time, so that the time in the diffs shown matches what is written, and documents created in the same intake are not marked for review.
   - For `--by`, use the ID of the person who decided the replacement. Ask for it before this run. When the meeting as a whole decided and no one person did, use the ID of the user who asked to record it. `supersede` also writes this ID to the new decision's `modified.by`. Its `generated.by` stays the agent that wrote it, as the replacement uses the same `--at` as the time the new decision was made. If it is refused with `give a later --at` and run again with a later time, `generated.by` becomes this ID too (ADR-100). If you asked for it in "Replace the draft", confirm whether it is the same person. Do not guess it from the git user name or the like. `supersede` refuses to run without `--by`.
   - If it exits with code 1 and says `cannot change the frontmatter of <document> safely`, have the user fix that document's frontmatter by hand. Run the command again after the fix.
   - If `errors` is `true`, explain the cause of the errors in `newIssues`. It cannot be written as it is.
   - If it exits with code 1 with a message ending in `give a later --at`, the new decision or a document it rewrites has a record or request later than `--at`. The message is one of `is before <new decision>'s`, `is <new decision>'s generated.at` and `<document> has a record or request at <datetime>, later than`. Use one second after the date in the message for `--at` from then on. In later steps, replace `--at <date and time from step 0>` with this time too. The same date gives the same error.
   - If it says `was deleted or moved without a commit`, a document was deleted or moved without a commit. Whether the new decision is a moved document cannot be told. Have the user commit, then run it again.
   - If it says `then run again (moving its generated would hide it)`, the new decision's content changed without a record. Confirm the change with the user. After approval, run `adaptrace stamp <new decision> --by <by> --write` without `--at` to record it. From then on, use one second after the `generated.at` that `stamp` wrote for `--at`, and run it again. In later steps, replace `--at <date and time from step 0>` with this time too. For `by`, use the person who made the change if known, and otherwise the user's `human:<ID>`.
   - If it says `is in the future; fix it first`, `has a record in the future` or `has a record or request in the future`, the new decision's date, or the date of a record or request, is ahead of now, likely a typo. Ask the user for the right date, show the diff that fixes it, and get approval.
   - If it says `review_requested in <document> is not a list; fix it first`, the `review_requested` of that document has the wrong form. Have the user fix it by hand.
   - If you revise the body of the new decision during this intake, record it with `adaptrace stamp <new decision> --by <agent>/<model ID> --at <date and time from step 0> --write`. If `--at` was changed by an error above, use that time. The new decision's `generated.at` becomes the same as the `--at` given to `supersede`. It is a revision within the same work, and it keeps the times aligned.
3. Describe the changes per document in sentences. For example:
   - "The new decision replaces the old one."
   - "The new decision also satisfies requirement X."
   - "The old decision is deprecated. Its body stays."
   - "The new decision's last update (`generated.at`) becomes the date and time from step 0." It is the last update of the document's content, not the day of the decision, which can be traced from the minutes' `occurred_at`. Tell the user the difference so they do not confuse the two.
   - "Task A builds on the new decision instead of the old one."
   - "The moved documents get a review request (`review_requested`). They appear in `stale` until the request is settled." This records that Adaptrace rewrote them on its own (ADR-065, ADR-067).
4. Show, as a **reference judgment**, whether the new decision can take over the old one's role. Judge by reading the body of the new decision and the bodies of the documents taken over. Say that the user decides.
   - For each requirement taken over, whether the body of the new decision reads as satisfying it. Quote the basis. If it reads as not satisfying it, say that it is not a replacement as it is, and ask whether to fix the body of the new decision or to drop the replacement.
   - For each moved document (`relinked`), whether it looks still needed under the new decision.
   - Among the documents to be moved, work the minutes decided to stop is stopped instead of moved ("Recording a stop" below). A document whose work goes on but has nothing to do with the new decision may, instead of being moved, have the old decision removed from the key that points to it. Confirm both with the user.
5. After approval, write in this order.
   1. Write the diffs that stop work and remove the old decision. `supersede` does not move `deprecated` documents, so stopped work keeps pointing to the old decision, which records what the work was for. Do not write the removal of the old decision by hand. With the ID asked for in step 2, remove it with `adaptrace link <document> --remove <key>=<old decision> --by human:<ID> --at <date and time from step 0> --write` ("When you change dependencies" in "Shared conventions"). It only removes, so `link` only updates `modified` and `content_sha256`. If `link` refuses, follow "When the CLI refuses" in "Shared conventions". For stopped documents, write `status: deprecated` with `adaptrace set <document> --set status=deprecated --by <agent>/<model ID> --at <date and time from step 0> --write`. `set` writes only `modified`. Do not change `state`.
   2. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --format json` again, and check that the list of changes matches what was approved.
   3. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --write`. Do not do the replacement by editing the frontmatter yourself; moving links by hand leads to missed ones. If the write fails part way, remove the cause and run the same command again.
6. Run `adaptrace impact <new decision> --format json`. Documents at `depth` 2 or more are affected indirectly, through the moved documents.
7. Report the documents in `review` (To review) and `waiting` (Waiting for), and the documents affected indirectly from 6, in "5. Record and report" as documents to review. The documents in `review` have a review request, so they appear in `stale` until the request is settled. So do the documents judged in step 4 to need no change under the new decision. Reviewing them and recording it with `review` settles the request too, and takes them out. The skill `adaptrace-review` can carry out the review and the record. Report `requests` (Change requests) so that people decide how to handle the change requests. Report the documents in `unreadable`: their frontmatter cannot be read, so whether they point to the old decision could not be checked. If there is `blocking` (Already blocking), ask the user whether those documents were moved by an earlier run that failed part way, and if so report them for review. If an earlier run failed part way, the documents already moved with `depends_on`, `derived_from` or `satisfies` appear in neither `review` nor `blocking`. Find, with `stale --format json`, the documents that have a request whose `by` is `adaptrace/supersede` and whose `because` is the new decision (compare `because` without the leading `/`), show them to the user with the time of the request, and report them the same way.

### Recording a stop

- Record a stop of work with `status: deprecated`. Write it with `--set status=deprecated` of `adaptrace set`. Do not change `state`. The values of `state` are decided per project, and no value for stopping is defined.
- Do not change the stopped task's own dependencies (`depends_on` and the like) either, because they record what the work was for.
- A stopped task no longer appears in `list`, `board`, `impact` or `stale`. Tell the user so.
- If another document that is not deprecated depends on the stopped task, ask whether to remove that dependency, move it to another document, or keep it as history. In `edges` of `adaptrace graph --format json`, look for edges whose `to` is the stopped task. To remove or re-point, change it with `adaptrace link` ("When you change dependencies" in "Shared conventions").
- If the stopped task makes other documents wait with `blocks`, those documents no longer wait for it (`board`). In `edges`, look for edges whose `from` is the stopped task and whose `kind` is `blocks`, and tell the user which documents it made wait.

## 5. Record and report

1. Ask whether to record this in `log.md`. Write it after all writes are done, so that changes not yet written are not recorded. If you add a record, write it under today's date heading (`## YYYY-MM-DD`) in the form `* **Creation**: <description>` or `* **Update**: <description>`, newest first.
2. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show a diff that fixes them.
3. Report the following together. Report in the conversation, not in a file.
   - The minutes document, and the documents created and updated.
   - The items not adopted, and the items not made into documents.
   - What becomes a change request. Confirm the requester and the date and time of acceptance, and guide the user to accept it with the skill `adaptrace-change-request`. If the request has not been formally accepted yet, tell the user to use the skill when accepting it.
   - The replaced decision, and the documents that need review (To review and Waiting for in the list of `adaptrace supersede`, and the documents `impact` shows as affected indirectly). Review can be done with the skill `adaptrace-review`, or separately by the user.
   - Change requests that point to the old decision with `changes`. People decide how to handle them.
   - For documents created with `status: draft`, check the content and then remove `status: draft`.
   - `Meeting` documents where `occurred_at` was left out or kept as a date alone, and the time and time zone you filled in
   - What step 0.3 says to write in the report: that `config.yml` could not be read, a `config.yml could not be read` or `is not a directory` warning, and a mismatch between the Backlog.md `statuses` and how Tasks use them
