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
- Do not change existing documents. If the exchange says that an existing task is finished, a decision changed, and so on, show it in the report and guide the user to handle it separately (step 5). If, after approval, the user adds facts about documents created in this skill, you may add them after showing the diff and getting approval. Do not rewrite the body by hand: write the current body to `.adaptrace/<document path>.body` with `adaptrace body <document> --write` and add to it (`<document path>` includes `.md`; example: `.adaptrace/communications/2026-11-27-call.md.body`), and write the body and the record at once with `adaptrace stamp <document> --body-file .adaptrace/<document path>.body --by <agent>/<model ID> --write` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). If it is a change of wording that does not change the meaning, write it with `adaptrace review <document> --body-file .adaptrace/<document path>.body --by human:<ID>` instead of `stamp`. Confirm with the user that the meaning does not change; `review` records a review, so `--by` is the `human:<ID>` of the user who confirmed it. Show the preview without `--write`, and add `--write` after approval (on a document with review requests (`review_requested`), add `--keep-requests` to leave the requests nobody judged; on one without them, leave it out, because the CLI refuses it); it writes `verified`. Do not write frontmatter keys (`owner`, `due` and so on) by hand; change them with `adaptrace set <document> --set '<key>=<value>' --by <agent>/<model ID> --write`. For `stamp`, `review` and `set`, first run it without `--write` and show its output as the diff. `body --write` does not change the document, so it may run before the approval. When adding moves `generated`, documents that depend on the record (`derived_from`, `depends_on`, `satisfies`) appear in `stale`: show them in the report as documents to review.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if there is one. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How | Example |
|---|---|---|
| A document passed to a command | The path in the bundle. A leading `/` and `.md` may be there or not; this skill writes it without `/` and with `.md` | `adaptrace new communications/2026-11-27-call.md --type Communication ...` |
| A value of a frontmatter key | The path in the bundle, with a leading `/` | `derived_from: /communications/2026-11-27-call.md` |
| A link in the body (a reference) | A path relative to that document | `[Record of the call](../communications/2026-11-27-call.md)` |

The path given to `adaptrace new` is a path in the bundle, not a path from the current directory. Writing `.adaptrace/communications/...` from the repository root is a usage error.

## Shared conventions

Shared rules of the Adaptrace skills. The rules used only in some situations are in `reference.md` in the folder of this skill (the folder of this SKILL.md) (ADR-117). When a situation the pointers below name comes up, read that section of the file before going on.

- **How to write commands**: in this skill, `adaptrace` stands for the way to run Adaptrace decided in step 0. When you run it, replace `adaptrace` with that command and write it out in full every time (example: `bun ~/tools/adaptrace/src/cli.ts validate`). Write only one command in each run. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`: some environments reject them or ask for approval. Commands that only read (`validate`, `stale`, previews without `--write` and so on) may run in parallel. Do not run commands that write (such as those given `--write`) in parallel. Run them one at a time, and check the result before running the next. When a command fails, the tool result shows the exit code. Read files with a file-reading tool (such as Read), not the shell. Run commands at the root of the repository you are working in, because the default bundle location and the paths you pass are relative to the root. Put free-text values (`--title`, the values of `--set`, `--reason`, `--message` and so on) in single quotes (`'`) (ADR-123): the text may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the value as `'\''`. For `--set`, quote the key too (`--set 'summary=<text>'`)
- **Where the Adaptrace specification and guides are**: they are in the Adaptrace repository, not in the repository you are working in. Look in this order
  1. If Adaptrace runs as `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`
  2. If the `adaptrace` command was installed with `bun add -g`, they are in `~/.bun/install/global/node_modules/adaptrace/docs/` by Bun's default
  3. If you installed this skill as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`)
  4. If none of these exists or you cannot read them, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If you cannot read that either, ask the user instead of guessing
  - When you are unsure about the rules for types, keys or `state` values, read the specification before writing a document
- **`generated.by`**: if the skill's steps have a rule for `by`, follow it (for example, a review record names the person who made the call). Otherwise, a document written by an agent uses `<agent>/<model ID>` (example: `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use only `<agent>` (example: `claude-code`). If the user wants their own name, use `human:<ID>`
- **Dates and times** (ADR-112): the commands write the time of a record as the current time. Do not give `--at`. The commands choose a time after the earlier records. They write it in the time zone of `timezone` in the bundle's `adaptrace.yml`, or in UTC (`Z`) without one. Both are correct forms, so do not rewrite them. Give `--at` only when the skill's steps or this section decide to keep an original time, such as when the first record of a document without records is written with the time its content was written. Then write it in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`)
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): nothing in an existing document is rewritten by hand: the body is passed with `--body-file`, and the frontmatter is changed with commands. The commands write `generated` and `verified`. They write the hash of the content to `content_sha256`, and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. A record written by hand does not change `content_sha256`, so `validate` keeps reporting `stale-generated`. `dependency_versions` records, for each dependency, its version at the last review (ADR-092). Commands write it; it is not in the hash. Do not write it by hand. In each entry, `by` and `at` are the dependency's version, and `of` is the short form of the document's own `content_sha256` when the entry was written. When it shows in a diff, explain it to the user as the record of which version of each dependency the document was reviewed against
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set '<key>=<value>' --unset <key> --by <by>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and add `supersedes` with `adaptrace supersede` and remove it with `adaptrace link --remove`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`); `resource_sha256` is recorded with `review --files`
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
  3. `init` writes the time zone of this machine as `timezone` in `adaptrace.yml`. When you create a bundle with `init`, say so before asking for approval. After creating it, show the user the name in `bundle.timezone` of `info`, and confirm whether it is right before writing any record. You may ask it together with other questions. To use another name, run `adaptrace config --set 'timezone=<name>'`; not to write it, run `adaptrace config --unset timezone`. Run it without `--write` to show the diff, and with `--write` after approval. When it is not written, handle it as "The version of Adaptrace" says for `timezone` being `null`
  4. Decide today's date. While the bundle is not found (`found` is `false`), do not decide it, nor ask for the time zone. Decide it with `info` run again after the location of the bundle is settled or `init` created it. Use `bundle.today` of `info`. If it is `null`, confirm the time zone as "The version of Adaptrace" says, and use `bundle.today` of `info` run again with `--timezone`. You need not run `today`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them for the time zone either. Use today's date for the date in `log.md` and for the judgements the steps of the skill make (due dates and so on). Do not use it for `--at` of the commands
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body`, `body-file`, `config`, `dedupe`, `index`, `log`, `new-at`, `new-files`, `refused-json`, `sync-statuses`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `ok` and `timezone` is `null`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) before writing any record, as for `no-timezone` in "`log.md`". If the bundle's times have an offset other than `Z`, you may show the names that fit. Also ask whether to write it in `adaptrace.yml`. If so, run `adaptrace config --set 'timezone=<name>'` without `--write` to show the diff, and after approval run it with `--write` (ADR-118); `config` replaces an existing line. `adaptrace.yml` is a setting, not a document, so it needs no record. In every skill, this write is an exception to the files "Rules" lets it write; list it among the files written in the report. Then run `info` again. If not, run `adaptrace info --timezone <name> --format json` again; `bundle.today` gives today's date. Tell the user that the times the commands write will be in UTC (`Z`) and mix with the existing `+09:00` and so on, which is a correct form, and give `--timezone <name>` to every `info`, `today` and `log` from then on. Either way, if the name is not accepted, the command refuses it as a usage error: confirm the name with the user again
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - Decide today's date as step 4 of "Preparation" says
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`. Then you need not read `reference.md`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message. But when the steps of the skill say an error of a preview may be shown as a proposal (`dependency-target` in the preview of `new` whose target is not written yet, and so on), follow the steps for that error. You need not read `reference.md`
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Asking whether to record it and approving the line are this one confirmation. When you showed the line together with the diffs of other writes and got approval, run it without `--write` just before writing, and if the line is the one shown, run it with `--write` without asking again. Put the value of `--message` in single quotes ("How to write commands"). Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `info`, `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. Decide today's date as step 4 of "Preparation" says (ADR-114, ADR-115). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **`index.md`**: add the link to a new document to the `index.md` of its directory with `adaptrace index <document>... --format json` (ADR-120). The CLI decides the form and the place of the line, so do not write `index.md` by hand. `index` takes the document's `title` for the display name, so run it after the document is written with `--write`. When you ask approval to create the document, also say that one line with a link will be added to the index. If the directory has no `index.md`, also say that an `index.md` will be made, with its heading (the value given to `--heading`, or the English name of a directory that `init` makes), and that one line with a link to it will be added to the parent's `index.md`. That approval covers these writes too. After creating the document, run `index` without `--write`. If the diff is only what you said, you may run it with `--write` right away, without showing the diff. This comes before any rule elsewhere in the skill (in its rules or its steps) to show a diff and get approval before writing. If the diff has anything you did not say, show the diff and get approval before adding `--write`. If the directory has no `index.md`, `index` makes one with a heading, and adds a link to it to the parent's `index.md`. The heading is the English name (`Requirements` and so on) for a directory that `init` makes (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For any other directory, give `--heading <heading>`; without `--heading`, the command ends with a usage error. Give the heading without `#` (`--heading Stakeholders`). When two or more new `index.md` files would be made, run it once per directory. Documents added to an existing `index.md` may go in the same run. A document listed in `present` of the output already has a link, and nothing was written for it. To remove a link from an index, use `--remove <path>`. If `index` refuses, act as "When the CLI refuses" in `reference.md` says
- **The ID of the person who decides**: for any `--by`, use a `human:<ID>` value only after asking the user or getting the user's confirmation. Do not use a value guessed from the git user name or the existing records without confirmation. Whose ID it is (the person who decided, the user who asked, and so on) and where to show a proposal follow the skill's steps. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Do "Preparation" in "Shared conventions". If there is no bundle, say that it has to be created first with `adaptrace init`, or that existing documents have to be brought in (the skill `adaptrace-adopt`). The time zone confirmed when `bundle.timezone` is `null` is also a candidate for the time zone of `occurred_at` (step 1)
2. Look at the current state.
   - `adaptrace validate`: know the errors and warnings that exist before you record anything.
   - `adaptrace list --format json --columns type,status,state,owner,due,channel,occurred_at`: the existing documents. Use them to check for duplicates, to find candidate dependencies, and to see the values of `channel` already in use.
   - `adaptrace board --format json`: the values used for the `state` of tasks (the column names). `board` shows only the values in use. If there is no value meaning "not started", use `to_do`, `board`'s default.
   - Check how existing documents write `owner` (the family name in romaji, for example). Write `participants` and `owner` the same way.

## 1. Hear what the exchange was

Read the following from the user's account, an email, a pasted chat or a notes file. Ask for what is missing, all at once.

| Item | Key | Rule |
|---|---|---|
| Date and time | `occurred_at` | Write the time and the time zone (`2026-11-27T15:00:00+09:00`). A date alone gives a `validate` warning. "Around 3 pm" may be written as `15:00`. If you do not know the time, ask. If the user does not know either, leave out `occurred_at`, write the date in the body, and say so in the report. If the user has not named the time zone, show a candidate and confirm it with the user. The candidate is `bundle.timezone` of `info`; if it is `null`, the time zone confirmed with the user in step 0.1. Do not use it without confirming, because the clock of the environment may be in UTC. For an email, use the time it was sent (`Date`), in its own time zone. |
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

1. Decide the path: `communications/<date>-<short name>.md` (for example, `communications/2026-11-27-call-csv.md`). Write `<short name>` with lowercase letters, digits and `-`. If the path exists, add `-2`, `-3` after `<short name>` (for example, `communications/2026-11-27-call-csv-2.md`).
2. Write the body to `.adaptrace/<path>.body` with the tool that writes files (for example, `.adaptrace/communications/2026-11-27-call-csv.md.body`). Follow "Recording dates and times, and changing the frontmatter" in "Shared conventions". Start the body with the title heading (`# <title>`).
3. Show the draft without writing. Write one `--set` per key. For several participants, repeat `--set 'participants=<name>'`. Keys are listed in the order the `--set` options are given. If existing documents have the same type, give them in that order.

   ```bash
   adaptrace new communications/2026-11-27-call-csv.md --type Communication --title 'Call from Mr. Yamada (CSV character encoding)' --set occurred_at=2026-11-27T15:00:00+09:00 --set channel=phone --set participants=yamada --set participants=sato --body-file .adaptrace/communications/2026-11-27-call-csv.md.body --by <agent>/<model ID>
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

- If you show a draft before the record is written, it gets a `dependency-target` error, because the record its `derived_from` points to does not exist yet. This error alone goes away once the record is written, and the draft may be shown with it. If the body links to the record, a `broken-link` warning appears for the same reason; the draft may be shown with it too. After writing the record, run with `--write` and check that there is no error.
- The path is `<type directory>/<id>.md` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). Follow the naming of existing documents.
- Use the type names the bundle uses.
- Always add `--set derived_from=/communications/<record>.md`.
- The `state` of a task is the bundle's value meaning "not started". Write `owner` and `due` only when the exchange settled them. For a due date without a year ("December 2"), use the nearest such date on or after the exchange, and tell the user you filled in the year.
- Show dependencies on existing documents (`depends_on`, `satisfies` and so on) as candidates, with their grounds, only when the exchange or an existing document shows them.
- Ask the user about the keys under `Recommended keys missing`, as in step 2.
- As in step 2, write the body to `.adaptrace/<path>.body` before showing the draft. You may link to the record with a relative path. Creating it with `--write` also writes its record.

```bash
adaptrace new tasks/csv-columns.md --type Task --title 'Make the list of CSV output columns' --set state=to_do --set owner=sato --set due=2026-12-02 --set derived_from=/communications/2026-11-27-call-csv.md --body-file .adaptrace/tasks/csv-columns.md.body --by <agent>/<model ID>
```

## 4. Update the indexes and the log

Write the indexes with `adaptrace index` ("`index.md`" in "Shared conventions"). Write `log.md` with `adaptrace log` ("`log.md`" in "Shared conventions").

1. For each new document, add a link to it to the `index.md` of its directory with `adaptrace index`. The display name is the document's `title`.
   - If the directory has no `index.md`, `index` makes it and adds a link to it to the root `index.md` too. For a directory that `init` makes, such as `communications/`, the heading is the English name (`# Communications`). For any other directory, give `--heading <directory name in English>`.
2. Ask whether to record it in `log.md`. If so, use the label `Creation` and write it with `adaptrace log` ("`log.md`" in "Shared conventions"). The record and the documents created from it go in one line.

## 5. Check and report

1. Run `adaptrace validate`. If there are more errors or warnings than in step 0, explain the cause and show a diff that fixes them.
2. Report the following together. Report in the conversation, not in a file.
   - The record you created, and the documents created from it.
   - Recommended keys the user decided not to write. Tell the user to add them when they become known.
   - The contact details and signatures you left out.
   - Things to take as a change request. Confirm who asked and when it was received, and guide the user to take it with the skill `adaptrace-change-request`. If the request is not formal yet, guide them to use the skill when the formal request comes. Mention that the change request can point to this record with `derived_from`.
   - For a request that changes a requirement, you may show the documents that need review (a task in progress, for example) with `adaptrace impact <requirement>`.
   - Things that need updates to existing documents (a task finished, a decision changed and so on). The user updates the `state` of tasks; say it can be changed with `adaptrace set <task> --set 'state=<value>' --by human:<ID> --write` (without `--write`, it only shows the change). Say that replacing a decision can be handled with the skill `adaptrace-supersede`.
