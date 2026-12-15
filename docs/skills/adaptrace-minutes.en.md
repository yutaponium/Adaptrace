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

1. In step 0, check how to run Adaptrace and where the bundle is. Look at the existing documents, the values used for `state`, and today's date
2. In "Find the document of the same meeting" in step 1, look for a document of the same meeting. If there is a `status: draft` draft, follow "Add to a draft" in step 1
3. If there is no document of the same meeting, show the `new` preview of the minutes document in "Create a new one" in step 1. Create it first, after approval
4. In step 2, sort the content of the minutes into items, and confirm them with the user in a table
5. In step 3, for each adopted item, write the body to a `.body` file, show the `new` preview, and create it after approval. New documents point to the minutes document with `derived_from`. When a decision is replaced, create the documents that depend on the new decision after the replacement ("Replacing a decision" in step 4)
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
- Create a new document with `adaptrace new`. Do not give `--at` ("Recording dates and times, and changing the frontmatter" in "Shared conventions").
- Update `generated` of an existing document only when you change the meaning of its body. Change `state`, `owner`, `due`, `status`, `occurred_at` and `participants` with `adaptrace set`. `set` does not change `generated`; it writes only `modified`. To change the meaning of the body, write the new body to a `.body` and write the body and `generated` with `adaptrace stamp --body-file`. A wording fix that keeps the meaning writes the body and `verified` with `adaptrace review --body-file <.body path> --by human:<ID>`. Confirm with the user that the meaning does not change; `review` records a review, so `--by` is the `human:<ID>` of the user who confirmed it. On a document with review requests (`review_requested`), add `--keep-requests`, so that requests nobody judged are not settled; on a document without them, leave it out, because the CLI refuses it ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). `generated.at` is the last update of the content. Making it newer puts the dependent documents up for review. `adaptrace supersede` updating the `generated.at` of the document it keeps (a new decision, or a minutes document) is the exception.
- **Describe dependencies in sentences, not by key names.** When you confirm something with the user, do not show only key names such as `depends_on`. Write what happens in a sentence, such as "This task will build on the new decision". You may add the key name in parentheses after the sentence.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | The path in the bundle. A leading `/` and `.md` may be there or not; this skill writes it without `/` and with `.md` | `adaptrace impact decisions/adr-0004-stock.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `derived_from: /meetings/2026-05-12-stock.md` |
| A link in the body (reference) | Relative path from that document | `[Stock allocation](../tasks/stock-allocate.md)` |

## Shared conventions

Shared rules of the Adaptrace skills. The rules used only in some situations are in `reference.md` in the folder of this skill (the folder of this SKILL.md) (ADR-117). When a situation the pointers below name comes up, read that section of the file before going on.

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
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and add `supersedes` with `adaptrace supersede` and remove it with `adaptrace link --remove`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`); `resource_sha256` is recorded with `review --files`
  - Do not rewrite the body of an existing document by hand (ADR-111). First write the current body to `<document path>.body` beside the document with `adaptrace body <document> --write` (ADR-119). `body --write` does not change the document, so it may run before the approval; you may tell the user that the document is not changed yet. In that `.body`, change only what is to change, with the tool that edits files (Edit, for example). Do not write the whole body again. Do not write a frontmatter. When the skill's steps or `reference.md` say to write the body of an existing document to `.body`, make it this way too. The `.body` of a new document, and a `.body` made from a file (step 5.2 of adopt, for example), are made by their own steps, not this way. If the body diff in the preview also has a change of only the blank line after the frontmatter or the final newline, that is the form the command writes: go on. If `body` refuses with `body-exists`, a `.body` of earlier work is left: show it to the user and ask whether to give it or remove it. If it refuses with `unsafe-edit`, leave the change of the body to the user. Pass that `.body` with `--body-file` to the command that records it: a review with `adaptrace review <document> --body-file <.body path> --by human:<ID>` ("When you record a review" below), and a change that is not a review (an addition to the body in the skill's steps, for example) with `adaptrace stamp <document> --body-file <.body path> --by <by>`. Use the `by` the skill's steps decide for `generated`
    - Run without `--write`, it previews the diff of the body and the record, and changes no document. Get approval on that output, then run it with `--write`. The command writes the body and the record at once, and removes the `.body`. The `.body` may be written before approval
    - If approval is not given, fix the `.body` and preview again, or delete it. This command has not changed the document. But an earlier operation already written (`link` or `set`) stays: tell the user so, and write it in the report. Delete any other `.body` that will not be run with `--write`, such as when a command refuses and it is decided not to run it, and write it in the report. If it says "was not removed", the `.body` changed after it was read; the document is written, so show the `.body` to the user and ask what to do with it
  - Create a new document with `adaptrace new` (ADR-110). Do not create one by writing its frontmatter by hand. Do as follows
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. The `.adaptrace/` in the examples and in the skill's steps is the default location of the bundle; when the bundle is elsewhere, use that directory. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title <title> --set <key>=<value> --body-file <the .body path> --by <by>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by`, use the value the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
  - Do not write review request (`review_requested`) entries, `content_sha256` or `sha256` by hand, nor delete them by hand
  - In the following situations, read "Recording dates and times, and changing the frontmatter (continued)" in `reference.md` first and follow it: changing `sources` with `set`, adding a source with `resource` or `url`, recording a body the user changed by hand, and `validate` reporting `missing-content-hash` or `unknown-hash-method`
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body`, `body-file`, `config`, `dedupe`, `log`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `ok` and `timezone` is `null`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) before writing any record, as for `no-timezone` in "`log.md`". If the bundle's times have an offset other than `Z`, you may show the names that fit. Also ask whether to write it in `adaptrace.yml`. If so, run `adaptrace config --set timezone=<name>` without `--write` to show the diff, and after approval run it with `--write` (ADR-118); `config` replaces an existing line. `adaptrace.yml` is a setting, not a document, so it needs no record. In every skill, this write is an exception to the files "Rules" lets it write; list it among the files written in the report. Then run `info` again. If not, run `adaptrace info --timezone <name> --format json` again; `bundle.today` gives today's date. Tell the user that the times the commands write will be in UTC (`Z`) and mix with the existing `+09:00` and so on, which is a correct form, and give `--timezone <name>` to every `info`, `today` and `log` from then on. Either way, if the name is not accepted, the command refuses it as a usage error: confirm the name with the user again
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes (`'`): the description may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the description as `'\''`. Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `info`, `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `bundle.today` of `info` run again with `--timezone` in "The version of Adaptrace". Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **The ID of the person who decides**: for any `--by`, use a `human:<ID>` value only after asking the user or getting the user's confirmation. Do not use a value guessed from the git user name or the existing records without confirmation. Whose ID it is (the person who decided, the user who asked, and so on) and where to show a proposal follow the skill's steps. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on. If there is no bundle, tell the user that the existing documents need to be brought in first (skill `adaptrace-adopt`).
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Check the current state.
   - `adaptrace validate`: note the errors and warnings that exist before taking in the minutes.
   - `adaptrace list --format json --columns type,status,state,owner,due,occurred_at,participants`: the existing documents. Use this to check for duplicates and to find the documents to update. Also check how existing `Meeting` documents write `participants`. `list` excludes documents with `status: deprecated`, so run it again with `--status deprecated` and check replaced decisions and similar documents too.
   - `adaptrace board --format json`: the values used for the `state` of tasks (the column names). `board` makes columns only for values in use. Choose the value meaning "not started" from the column names of `board`. If there is none, use `to_do`, a default value of `board`. But in a bundle where the Backlog.md item below applies, the following value comes before the values the bundle uses and `to_do`. Use `default_status` in `config.yml`, converted as `sync` does. When there is no `default_status`, when it is not a string, when it converts to nothing, or when its converted value differs from every converted value of `statuses`, use the first string value of `statuses` that does not convert to nothing, converted by the same rule. This is because `sync` cannot export a value that is not in `statuses`. Do not use `to_do` either unless it is in `statuses`. Decide the value meaning "finished" as follows
     - Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when its last string value converts to nothing by the rule below (a value of only symbols or spaces). Treat values that are not strings as absent. They also do not apply when you cannot read `config.yml`, or cannot read it as YAML; write that in the report. They also do not apply when `board` warns `config.yml could not be read` or `is not a directory`; write the warning in the report. If the user named a directory, give `--backlog <directory>` to `board`, even when this item does not apply
     - In a bundle where the conditions above hold, use the last string value of `statuses`, converted as `sync` does. Convert by lowercasing, turning each run of characters other than letters and digits into `_`, and removing `_` at both ends (`Done` becomes `done`, `Ready for Release` becomes `ready_for_release`). The statuses before it do not make a Task finished, even one named `done` (ADR-074). This item comes before the values the bundle uses and the default of `board`
     - If how Tasks are used seems to differ from the order in `config.yml` (such as a middle status used to mean finished), write it in the report. This skill does not rewrite the `state` of existing Tasks for this reason
     - In other bundles, use the value the bundle uses to mean finished. If there is none, use `done`, a default value of `board`
4. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`. If it is `null`, use `bundle.today` of `info` run again with `--timezone` in "The version of Adaptrace" in "Shared conventions". Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them for the time zone. Use it for the date in `log.md`. Do not use it for `--at` of the commands. Take its time zone as the candidate for `occurred_at` too (step 1)
5. Replace a decision, and a document of the same meeting, with `adaptrace supersede`. Do not rewrite `supersedes` or `status` by hand in its place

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
- Do not write the frontmatter by hand. Change it with `adaptrace set <minutes> --set occurred_at=<datetime> --set participants=<name> --by <agent>/<model ID>`. Give `--set participants=<name>` once for each person. To remove `status`, give `--unset status`. Show the diff as the output of running it without `--write`. `set` writes only `modified`. `set` writes lists over several lines; leave that form even when it differs from the `[...]` of the example.
- Keep the "Participants" section of a `meeting --write` draft as the plan of invitees. Write the actual attendees in the `participants` frontmatter and in the body under the minutes heading.
- Write the current body to `.adaptrace/<minutes path>.body` beside the minutes with `adaptrace body <minutes> --write` (example: `.adaptrace/meetings/2026-11-26-weekly.md.body`), and add to it under the headings. The meaning of the body changes, so write the body and `generated` at once with `adaptrace stamp <minutes> --body-file .adaptrace/<minutes path>.body --by <agent>/<model ID>`. The preview of `stamp` can also run before `set`. At approval, show the output of `stamp --body-file` without `--write` together with the `set` preview, and check in it that the only change to the body is the addition ("Unit of approval" in "Shared conventions"). Once approved, run the `set` above with `--write` first, then run the preview of `stamp` again, compare it with what was approved and run it with `--write`, so that what is written matches the `set` diff shown. Even if a person made the draft, `by` may be the agent; the git history keeps who made it. Do not change the title or the agenda.
- Do not remove the `depends_on` of a `meeting --write` draft or the `supersedes` of a draft made again. This is an exception to the rule of no dependency keys on minutes documents.
- What to add is settled only after "2. Read the minutes and sort them into items". So do not write the draft in this step: show it together with the confirmation of step 2 and the diffs of the documents to create, and write it after approval. Write the `set` and the `stamp` of the draft before any document of "3. Create new documents": the new documents point to the minutes with `derived_from`, so a `stamp` written after them gives the minutes a new version, and the new documents become review targets. Whether to remove `status: draft` may be asked together with the question on whether the minutes are final.

### Replace the draft

Decide which document of the same meeting to keep and which to replace. Do the replacement in this step 1 after approval, before "3. Create new documents", because the new documents point to the kept document. With a draft, keep the minutes document and replace the draft. With two minutes, keep the one the user chose.

- Show the list of changes with `adaptrace supersede <document to replace> <document to keep> --by human:<ID> --format json`, and after approval run it with `--write` instead of `--format json`. Handle errors as in step 2 of "Replacing a decision".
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
- Create it with `adaptrace new` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Give `--type Meeting`, `--title` (the meeting name and date), `--set occurred_at=<datetime>`, and `--set participants=<name>` for each attendee. Do not add dependency keys. Add `--by <agent>/<model ID>`.
- Copy the content of the minutes as it is into the body, written to `.adaptrace/meetings/<file name>.md.body`, but leave out contact details and signatures. Tell the user that you left them out.
- Add a one-line link of the form `* [display name](file name)` to `meetings/index.md`. If `meetings/` does not exist, create `meetings/index.md` and also add a link to it in the root `index.md`.

```bash
adaptrace new meetings/2026-05-12-stock.md --type Meeting --title "Inventory management regular meeting (2026-05-12)" --set occurred_at=2026-05-12T10:00:00+09:00 --set participants=ito --set participants=suzuki --set participants=tanaka --body-file .adaptrace/meetings/2026-05-12-stock.md.body --by <agent>/<model ID>
```

Date, time and attendees:

- `occurred_at` is when the meeting started, with the time and the time zone (`2026-05-12T10:00:00+09:00`). A date alone gives a `validate` warning. If the minutes do not show the time, ask. If the user does not know either, leave out `occurred_at` and say so in the report.
- If neither the minutes nor the user name the time zone, show a candidate and confirm it with the user. The candidate is `bundle.timezone` of `info`; if it is `null`, the time zone confirmed with the user in step 0.4. Where daylight saving time applies, use the offset in effect on the meeting date. Do not use it without confirming, because the clock of the environment may be in UTC.
- `participants` is the list of attendees in the minutes. Write names the same way as `owner` ("伊藤" in the minutes becomes `ito`, for example). For someone who is not in any `owner`, the ID from `human:<ID>` in `generated.by`, without `human:`, may be a candidate, but confirm it with the user. Do not write `human:`. A stakeholder document's path (`/stakeholders/...`) may be used if there is one. If you do not know the mapping, ask. Do not write absentees. Do not write contact details.
- Show the values you filled in (the time, the time zone, the form of names) together with the `new` preview, and get approval.

Create the minutes document first with `--write`, after approval, because the documents created in later steps point to it with `derived_from`. `new` does not write a document that points to a dependency that does not exist. When adding to a draft, however, write it together with the confirmation of step 2, as "Add to a draft" above says.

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

For each adopted item, write the body to `.adaptrace/<path>.body`, show the preview of `adaptrace new`, and create it with `--write` after approval ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Add `--by <agent>/<model ID>`.

- If an item replaces a decision, create the new decision first, and replace it in "Replacing a decision" in step 4. Create the documents that depend on that decision (tasks pointing to the new decision with `depends_on` and the like) after the replacement is written. `supersede` rewrites the new decision's `generated`, so dependents created before it become due for review. Created after it, they record the version after the replacement and are not due for review (ADR-112)
- If the replacement is not to be written (when the new decision waits for confirmation, the user declines the replacement, `supersede` refuses and the cause cannot be removed, and so on), ask the user whether to create the documents that depend on that decision. If so, create them here, and say in the report that a later replacement will make them due for review. If not, delete their `.body` if written, and report them as documents not created

- The path is `<type directory>/<id>.md` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). Follow the naming of the existing documents (if they go up to `adr-0003`, the next is `adr-0004`).
- Use the type names that the bundle uses.
- Give the frontmatter keys with `--set`
  - `--set derived_from=/meetings/<minutes>.md`
  - `status: draft` shows that the content is a proposal not yet settled. If you know that the minutes are final, checked by the attendees, do not add it. If you do not know whether they are final, add it. Use the same rule when the user leaves the decision to you. Remove it after a person checks the content.
  - For the `state` of a task, use the value meaning "not started" decided in step 0.3. In a bundle where the Backlog.md item applies, if this value is the same as the value meaning "finished", ask the user. Write `owner` and `due` only when the minutes state them.
  - Suggest dependencies on existing documents (`depends_on`, `satisfies` and so on) as candidates only when they can be read from the minutes or the body of the existing documents. Show the basis too.
  - Write the `state` of a risk, its probability and its impact only when the minutes state them.
- The body is a summary of the relevant part of the minutes. You may link to the minutes with a relative path.

```bash
adaptrace new tasks/stock-allocation.md --type Task --title "Implement stock allocation per warehouse" --set status=draft --set state=to_do --set owner=ito --set due=2026-05-26 --set derived_from=/meetings/2026-05-12-stock.md --set depends_on=/decisions/adr-0004-stock.md --body-file .adaptrace/tasks/stock-allocation.md.body --by <agent>/<model ID>
```

- When a document created in the same work is a dependency, create the dependency first. In the example above, create `adr-0004-stock` first. A preview whose dependency does not exist yet gets a `dependency-target` error, but it may be shown as the draft. After creating the dependency, run the preview again and check that there is no error.
- Add a one-line link to each new document in the `index.md` of its directory. If you create a new directory, create its `index.md` and also add a link to it in the root `index.md`.

## 4. Update existing documents

For each adopted item, show the diff of the existing document, and write it after approval. Change only what was decided in the minutes.

| Content of the minutes | Update |
|---|---|
| A task was finished, or the person in charge or due date changed | Change `state`, `owner` and `due` of that task with `set`. For a finished task, set `state` to the value meaning finished decided in step 0.3 |
| Work was stopped | Add `status: deprecated` to that task with `set` ("Recording a stop" below) |
| A decision was replaced | Create the new decision document in step 3, and replace with `adaptrace supersede` ("Replacing a decision" below) |
| Part of a decision changed | Do not replace it. Update the body of that decision and write the history. Write the updated body to a `.body`, and write the body and `generated` with `stamp --body-file` |
| A risk went away, or a countermeasure was decided | The `state` (changed with `set`) or body of that risk. If the countermeasure becomes a new task, create it in step 3 |

- Do not change anything other than the keys you change. Update `generated` with `stamp` only when you change the meaning of the body. Change keys with `adaptrace set <document> --set <key>=<value> --by <agent>/<model ID>`. Show the diff as the output of running it without `--write`. `set` writes only `modified` (see "Rules").
- Do not rewrite a requirement here for a decision that changes its content. In step 5, guide the user to make it a change request.

### Replacing a decision

A replacement is a change that drops the old decision for the new one, one or the other. If the minutes read as changing only part of a decision, handle it as "Part of a decision changed" in the table above. If unsure, ask the user.

If this step ends without writing the replacement (when the new decision waits for confirmation in 1, when `supersede` refuses in 2 and the cause cannot be removed, when the user declines the replacement, and so on), follow "If the replacement is not to be written" in step 3, and ask the user whether to create the documents that depend on the new decision.

1. Create the new decision in step 3. Do not write `supersedes` or the keys taken over from the old decision (`satisfies`, `depends_on`, `blocks`). `adaptrace supersede` writes them. Do not create yet the new documents that depend on this decision; create them after the replacement is written and `impact` in step 6 has run (step 8)
   - When you create the new decision with `status: draft` (you do not know whether the minutes are final), ask the user whether to replace now. Replacing deprecates the old decision, and the documents that depended on it then point to a draft decision. If they wait for it to be settled, do not replace, and say so in the report.
2. Run `adaptrace supersede <old decision> <new decision> --by human:<ID> --format json`. It returns the list of changes without writing. Do not give `--at`. From here on, give `supersede` the same `--by` every time
   - For `--by`, use the ID of the person who decided the replacement. Ask for it before this run. When the meeting as a whole decided and no one person did, use the ID of the user who asked to record it. `supersede` also writes this ID to the new decision's `modified.by`. It rewrites the new decision's `generated` at the current time, so `generated.by` becomes this ID too (ADR-100). If you asked for it in "Replace the draft", confirm whether it is the same person. Do not guess it from the git user name or the like. `supersede` refuses to run without `--by`.
   - If `errors` is `true`, explain the cause of the errors in `newIssues`. It cannot be written as it is.
   - If it refuses, judge by `code` of `refused` in the `--format json` output, as "When the CLI refuses" in `reference.md` says. Do not go by the wording of the English message. In this skill, handle these codes as follows
     - `unsafe-edit`: if `path` is `null`, the documents are named in `message`. Have the user fix the frontmatter of those documents by hand. Run the command again after the fix.
     - `unrecorded-change`: the content of the document in `path` changed without a record. If `path` is not the new decision, this skill does not write that document: show the user the change without a record and how to record it, as `record-change-first` in `reference.md` says, and run it again after the user records it. If it is, the new decision's content changed without a record. Confirm the change with the user. After approval, record it with `adaptrace stamp <new decision> --by <by> --write`, and then run it again. For `by`, use the `human:<ID>` of the person who made the change, as the user confirms it, and otherwise the user's `human:<ID>`. A value guessed from the git author and the like is shown as a proposal and used only after the user confirms.
     - `future-date`: the date of the document in `path`, or the date of a record or request, is ahead of now. If `path` is the new decision, it is likely a typo: ask the user for the right date, show the diff that fixes it, and get approval. Do not rewrite other documents: have the user fix them by hand.
     - `invalid-review-requested`: the `review_requested` of that document has the wrong form. Have the user fix it by hand.
   - If you revise the body of the new decision during this intake, write the revised body to `.adaptrace/<new decision path>.body`, and write the body and the record at once with `adaptrace stamp <new decision> --body-file .adaptrace/<new decision path>.body --by <agent>/<model ID>`. Get approval on the preview before adding `--write`. Write it before the replacement.
3. Describe the changes per document in sentences. For example:
   - "The new decision replaces the old one."
   - "The new decision also satisfies requirement X."
   - "The old decision is deprecated. Its body stays."
   - "The new decision's last update (`generated.at`) becomes the time of the replacement." It is the last update of the document's content, not the day of the decision, which can be traced from the minutes' `occurred_at`. Tell the user the difference so they do not confuse the two.
   - "Task A builds on the new decision instead of the old one."
   - "The moved documents get a review request (`review_requested`). They appear in `stale` until the request is settled." This records that Adaptrace rewrote them on its own (ADR-065, ADR-067).
4. Show, as a **reference judgment**, whether the new decision can take over the old one's role. Judge by reading the body of the new decision and the bodies of the documents taken over. Say that the user decides.
   - For each requirement taken over, whether the body of the new decision reads as satisfying it. Quote the basis. If it reads as not satisfying it, say that it is not a replacement as it is, and ask whether to fix the body of the new decision or to drop the replacement.
   - For each moved document (`relinked`), whether it looks still needed under the new decision.
   - Among the documents to be moved, work the minutes decided to stop is stopped instead of moved ("Recording a stop" below). A document whose work goes on but has nothing to do with the new decision may, instead of being moved, have the old decision removed from the key that points to it. Confirm both with the user.
5. After approval, write in this order.
   1. Write the diffs that stop work and remove the old decision. `supersede` does not move `deprecated` documents, so stopped work keeps pointing to the old decision, which records what the work was for. Do not write the removal of the old decision by hand. With the ID asked for in step 2, remove it with `adaptrace link <document> --remove <key>=<old decision> --by human:<ID> --write` ("When you change dependencies" in "Shared conventions"). It only removes, so `link` only updates `modified` and `content_sha256`. If `link` refuses, follow "When the CLI refuses" in "Shared conventions". For stopped documents, write `status: deprecated` with `adaptrace set <document> --set status=deprecated --by <agent>/<model ID> --write`. `set` writes only `modified`. Do not change `state`.
   2. Run `adaptrace supersede <old decision> <new decision> --by human:<ID> --format json` again, and check that the list of changes matches what was approved.
   3. Run `adaptrace supersede <old decision> <new decision> --by human:<ID> --write`. Do not do the replacement by editing the frontmatter yourself; moving links by hand leads to missed ones. If the write fails part way, remove the cause and run the same command again.
6. Run `adaptrace impact <new decision> --format json`. Documents at `depth` 2 or more are affected indirectly, through the moved documents.
7. Report the documents in `review` (To review) and `waiting` (Waiting for), and the documents affected indirectly from 6, in "5. Record and report" as documents to review. The documents in `review` have a review request, so they appear in `stale` until the request is settled. So do the documents judged in step 4 to need no change under the new decision. Reviewing them and recording it with `review` settles the request too, and takes them out. The skill `adaptrace-review` can carry out the review and the record. Report `requests` (Change requests) so that people decide how to handle the change requests. Report the documents in `unreadable`: their frontmatter cannot be read, so whether they point to the old decision could not be checked. If there is `blocking` (Already blocking), ask the user whether those documents were moved by an earlier run that failed part way, and if so report them for review. If an earlier run failed part way, the documents already moved with `depends_on`, `derived_from` or `satisfies` appear in neither `review` nor `blocking`. Find, with `stale --format json`, the documents that have a request whose `by` is `adaptrace/supersede` and whose `because` is the new decision (compare `because` without the leading `/`), show them to the user with the time of the request, and report them the same way.
8. Create the new documents that depend on the new decision in step 3. They are created after `impact` in 6, so that they are not in its results and are not reported for review

### Recording a stop

- Record a stop of work with `status: deprecated`. Write it with `--set status=deprecated` of `adaptrace set`. Do not change `state`. The values of `state` are decided per project, and no value for stopping is defined.
- Do not change the stopped task's own dependencies (`depends_on` and the like) either, because they record what the work was for.
- A stopped task no longer appears in `list`, `board`, `impact` or `stale`. Tell the user so.
- If another document that is not deprecated depends on the stopped task, ask whether to remove that dependency, move it to another document, or keep it as history. In `edges` of `adaptrace graph --format json`, look for edges whose `to` is the stopped task. To remove or re-point, change it with `adaptrace link` ("When you change dependencies" in "Shared conventions").
- If the stopped task makes other documents wait with `blocks`, those documents no longer wait for it (`board`). In `edges`, look for edges whose `from` is the stopped task and whose `kind` is `blocks`, and tell the user which documents it made wait.

## 5. Record and report

1. Ask whether to record this in `log.md`. Write it after all writes are done, so that changes not yet written are not recorded. If you add a record, use the label `Creation` or `Update` and write it with `adaptrace log` ("`log.md`" in "Shared conventions").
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
