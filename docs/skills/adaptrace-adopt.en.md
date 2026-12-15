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
- In steps 1 to 4, only make a plan. Do not change files, except `init` in step 0 and writing `timezone` in `adaptrace.yml` with approval in step 0. Do all writing together in step 5. Write the `<document path>.body` files that hold the bodies in step 5 too, after approval. This rule takes precedence over the shared conventions, which let a `.body` be written before approval
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer
- If the user leaves a decision to you ("whatever you recommend"), show the recommended value and the reason in the diff, and get approval. What may be left to you is a choice: the type, the dependency key, whether to remove lines from the body, and the vocabulary of values used for `state`. Facts are not written by guessing even when left to you. Facts are `owner`, `participants`, whether there is a basis, and the state of the document (such as whether it is finished). If they are not known, leave them out and report them as what the user decides later. Dates and times taken from the Git history or the date of the minutes, and a `by` proposed from the Git author by the rules of step 2 and confirmed, are not guesses, so write them. When step 2 says to ask, such as for a shared account, ask even when the decision is left to you
- If a value changes after approval, at the user's request or by the rule above, show the changed parts and get approval again

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | The path in the bundle. A leading `/` and `.md` may be there or not; this skill writes it without `/` and with `.md` | `adaptrace impact requirements/req-1-mfa.md` |
| The value of a dependency key | Path inside the bundle, with a leading `/` | `satisfies: /requirements/req-1-mfa.md` |
| The value of `resource` | Path relative to the stand-in document, starting with `./` or `../` | `resource: ../../pm/schedule.xlsx` |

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
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body`, `body-file`, `config`, `dedupe`, `index`, `log`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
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
- **`index.md`**: add the link to a new document to the `index.md` of its directory with `adaptrace index <document>... --format json` (ADR-120). The CLI decides the form and the place of the line, so do not write `index.md` by hand. `index` takes the document's `title` for the display name, so run it after the document is written with `--write`. When you ask approval to create the document, also say that one line with a link will be added to the index. If the directory has no `index.md`, also say that an `index.md` with a heading will be made, and that one line with a link to it will be added to the parent's `index.md`. That approval covers these writes too. After creating the document, run `index` without `--write`. If the diff is only what you said, you may run it with `--write` right away, without showing the diff. This comes before any rule elsewhere in the skill (in its rules or its steps) to show a diff and get approval before writing. If the diff has anything you did not say, show the diff and get approval before adding `--write`. If the directory has no `index.md`, `index` makes one with a heading, and adds a link to it to the parent's `index.md`. The heading is the English name (`Requirements` and so on) for a directory that `init` makes (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For any other directory, give `--heading <heading>`; without `--heading`, the command ends with a usage error. Give the heading without `#` (`--heading Stakeholders`). When two or more new `index.md` files would be made, run it once per directory. A document listed in `present` of the output already has a link, and nothing was written for it. To remove a link from an index, use `--remove <path>`. If `index` refuses, act as "When the CLI refuses" in `reference.md` says
- **The ID of the person who decides**: for any `--by`, use a `human:<ID>` value only after asking the user or getting the user's confirmation. Do not use a value guessed from the git user name or the existing records without confirmation. Whose ID it is (the person who decided, the user who asked, and so on) and where to show a proposal follow the skill's steps. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Ask whether to create a working branch. If the adoption goes into one PR, the team can review it more easily
3. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If there is none, show `candidates` of `info` first ("The version of Adaptrace" in "Shared conventions"). If there are none, or it is none of them, ask whether you may create it with `adaptrace init --title "<project name>"`. `init` creates only the skeleton of the bundle, so you may run it without waiting for step 5. An existing bundle whose `bundle.config` in `info` is `missing` or `older` is not migrated yet (`validate` does not tell; "The version of Adaptrace" in "Shared conventions"): before writing documents, point the user to migrating the whole bundle with the command in `bundle.migrate`, and do not go on to step 1 until it is migrated. The migration refuses a bundle with changes not committed, so it is hard to run after the documents are written. In a bundle not migrated yet, `link` and the other commands that write records refuse too. If the user decides not to migrate, tell them this skill cannot adopt the files, and stop
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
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
adaptrace new requirements/mfa.md --type Requirement --title "Add MFA to login" --set owner=sato --set derived_from=null --body-file .adaptrace/requirements/mfa.md.body --at 2026-11-10T10:00:00+09:00 --by human:sato --created-at 2026-09-01T10:00:00+09:00 --created-by human:tanaka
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
- Give `--at` the date and time of the last update of the content, with a time zone. `new` writes `generated` and `modified` with it. This adoption keeps the original times, so it is an exception to the rule of not giving `--at` ("Dates and times" in "Shared conventions")
  - Moved documents and split documents: the date of the last commit that changed the original file (`git log -1 --format=%aI -- <original path>`). The content has not changed, so if you use the adoption time, you lose which documents are newer. Only if the original file already had uncommitted changes before the adoption started, use the current time, without `--at`
  - Newly created documents (stand-in documents, documents created from minutes): do not give `--at`. `new` writes the current time
- `--by` shows the person or system that wrote the content. `new` writes it as the `by` of `generated` and `modified`
  - Moved documents and split documents: a person wrote the content, so suggest `human:<id>` from the author of the last commit that changed the original file (`git log -1 --format=%an -- <original path>`), and get confirmation. Use lowercase Latin letters, digits and `-` for `<id>`. If the author name contains spaces or Japanese, or it is a shared account, ask the user
  - Newly created documents: a value that shows an agent created it ("Shared conventions", `generated.by`)
- Write only the lifecycle (`draft`, `stable`, `deprecated`) in `status`. Write progress in `state`
- `--created-at` and `--created-by` show when the document came into being and who created it. `new` writes them to `created`. Without them, `created` takes the values of `--at` and `--by`
  - Moved documents and split documents: the date and author of the first commit of the original file. Suggest them from the last line of `git log --diff-filter=A --format="%aI %an" -- <original path>`, following the same rules as `--by`. If they are the same as `--at` and `--by`, they may be left out. If the original file is not committed yet, nothing is printed: leave them out. If a rebase or similar has made the first commit's date later than `--at`, `new` refuses. Then suggest leaving them out so that they take the values of `--at` and `--by`, confirm with the user, and write it in the report
  - Newly created documents: leave them out
- `new` writes `modified` too, with the values of `--at` and `--by`. For moved and split documents, it is the date and author of the last commit (ADR-110)
- `new` also writes the content hash (`content_sha256`). Use neither `adaptrace stamp <document>` nor `adaptrace migrate <document> --by` after writing. `stamp` would set the time of the record to now. Adding a source with a `resource` or `url` needs `stamp`, as the shared conventions say: tell the user the record's time becomes now, and get approval

### Location and file names

- Put documents in the directory for their type (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For a type that `init` does not create, if the PMBOK template (`examples/pmbok/standard/`) has a document of the same type, use the name of its directory (`schedule/` for `Schedule Baseline`). Otherwise, create a directory named after the type in lowercase, with spaces as `-` (`glossary/` for `Glossary`)
- Write file names with lowercase Latin letters, digits and `-`. If the original document has an ID, put it at the start (`req-1-mfa.md`, `adr-0001-idp.md`). Start minutes with the date (`2026-11-10-weekly.md`). If there is no ID, propose a short English name from the title and show it in the diff. A document of a type the project has only one of may use the file name in the PMBOK template (`schedule-baseline.md` for `Schedule Baseline`, `wbs.md` for `WBS`). Do not use this rule for the numbered samples of the template (`req-001.md`, `dec-001.md` and so on) or for types with several files (`Management Plan`)
- A split document does not take the path of its original file. The original stays until step 5.4, and `new` refuses an existing path
- In step 5.6, add a link to each new document to the `index.md` of its directory with `adaptrace index` ("`index.md`" in "Shared conventions"). For a new directory, `index` makes its `index.md` and adds a link to it to the root `index.md` too. Give its heading without `#` with `--heading <heading>` (`--heading Schedule`), matching the existing `index.md` files of the bundle. When the directory name follows the template, use the heading of the template's `index.md`. But if the existing headings are in English, use an English heading for what the directory holds (`# Schedule` for `schedule/`). For a type not in the template, use the English type name in the plural if the existing headings are in English (`# Glossaries`, after `# Decisions`), and a Japanese heading if they are in Japanese. `index` uses the same heading as the display name of the link in the root `index.md`. Include the heading in the diff of step 5 for approval

### When moving a document into the bundle

- Keep the body of the original document as is. In split documents, make the heading of that entry the top level (`#`). Ask the user whether to remove from the body the information moved to the frontmatter (such as "Owner: Sato")
- If the original file has a frontmatter, ask the user which keys to keep, and give them with `--set`. Remove the frontmatter from the `.body`: `new` refuses a `.body` that starts with `---`
- A `--set` value is only a string or `null`. Numbers and booleans become strings (`priority: 2` becomes `priority: "2"`). An empty value cannot be given. A list with one item becomes a value that is not a list, except for `tags` and `participants`. Show the user such keys, and any key in a form `--set` cannot give, such as a nested mapping, and ask what to do with them. Write them in the report too
- Changes to the body made for the adoption, such as changing heading levels or removing lines moved to the frontmatter, are treated as changes that do not change the meaning. Keep `--at` at the original date and time. Show the changed parts in the diff of step 5 and get approval. Do not make changes that alter the meaning of the body during the adoption
- When you move one file as a whole, make the file that holds the body with `cp <original path> <bundle>/<document path>.body` (example: `cp docs/mfa.md .adaptrace/requirements/mfa.md.body`). It copies the content without changing a single character. Leave the original where it is, and delete it after the documents are written (step 5.4). If the work stops, the original is still there
- When reading the originals to build the adoption plan, note the `git hash-object --no-filters -- <original path>` value of every one of them: files moved as a whole, files split, and files taken in at the same path. This value is used to check that the approved plan fits the current content, and that the user has not edited a file before it is deleted. In this skill, always run `git hash-object` with `--no-filters`. The `.gitattributes` filters depend on the path, so without it the same content may give different values at the original path and at the `.body`
- The exception is a file in the bundle without a frontmatter, taken in at the same path. `new` refuses the path of an existing file, so in step 5.1, move it to `<document path>.body` with `git mv`
- Only a file that Git tracks and that has no uncommitted changes can be taken in at the same path. Check that `git ls-files -- <path>` prints the path and `git status --porcelain -- <path>` prints nothing. This is so that stopping can return it to the committed content with `git restore`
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
adaptrace new requirements/requirements-spec.md --type Requirement --title "Member site requirements specification" --set resource=../../docs/requirements.md --set "sources=Customer RFP" --body-file .adaptrace/requirements/requirements-spec.md.body --by claude-code/claude-opus-5-5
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

1. Before copying or moving anything, check again that the `git hash-object` value of every original to be taken in is the one noted. For files taken in at the same path, also check with `git ls-files` and `git status --porcelain` that Git tracks them and they have no uncommitted changes. If the user edited one after the approval, the approved body changes and the `--at` date no longer fit its content, and the `git restore` on stopping may discard the edits. If any check fails, copy and move nothing, stop the work ("When the work stops partway" below), and ask the user whether to build the plan again. If all pass, copy the body of each document moved as a whole to `<document path>.body` with `cp` ("When moving a document into the bundle"), and move each file taken in at the same path to `<document path>.body` with `git mv`. Leave the other originals where they are until 4. Right after the move, the value of the `.body` should be the one noted. If not, treat it as edited by the user
2. Write the bodies to the `.body` files. In a copied `.body` and a `.body` moved with `git mv`, make the approved changes to the body (heading levels, removing the lines moved to the frontmatter or the original frontmatter) with the tool that edits files. Write the `.body` of split and newly created documents with the tool that writes files. Before changing a `.body` moved with `git mv`, check that its value is the one last noted. If not, the user has edited it: do not change it, and stop the work. After changing it, note its value again. This is so that 3 and stopping can check whether the user edited it
3. Create the documents with `adaptrace new`, dependencies first: `new` refuses a dependency that does not exist. For each document, first run it without `--write` and compare it with what was approved. If it is the same apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again
   - When approval is not given, or `new` refuses and it is decided not to create the document, delete that document's `.body` (the shared conventions). The original is still there. But a `.body` moved from a file in the bundle is the user's original file: first check that the `git hash-object` value of the `.body` is the one last noted. If not, the user has edited it: do not move it back; leave it as it is, leave it to the user, and say so in the report. If it is, do not delete it; move it back to its original path with `git mv <document path>.body <original path>`, and return it to the committed content with `git restore --source=HEAD --staged --worktree -- <original path>`
4. Delete each original made into documents with `git rm`, or rewrite it into a pointer ("When moving a document into the bundle"). Before that, check that the original's `git hash-object --no-filters` value is the one noted. If it differs, the user edited it after the check: neither delete nor rewrite it; keep it and say so in the report. Run `git rm` once for each original: given several paths, it deletes none of them when one is refused. Delete a file Git does not track with `rm`. Do not delete a file taken in at the same path: that path is now the document. Keep the originals not made into documents. If `git rm` refuses because of uncommitted changes, delete it with `git rm -f` only when both of these hold. It is an original moved as a whole. The staged content is the same as the committed content or the working-tree content: `git diff --cached --quiet -- <original path>` or `git diff --quiet -- <original path>` succeeds. Then the value is the same, so the working-tree content is in the document, and `-f` loses nothing. A split file may lose changes in parts not made into documents. Staged content that differs from both is lost with `-f`. If either does not hold, keep it without `-f`, leave its deletion to the user, and say so in the report
5. Write the dependencies of existing documents. Do not write them by hand; make them with `adaptrace link` (the rules below)
6. Update `index.md` and `log.md`
7. Record the SHA-256 of stand-in documents with the value from `stale` ("When placing a stand-in document")
8. Ask whether to `git add` the files this skill created or changed. The recommendation is to add them. They are the files `init` created in step 0, the newly created files, the moved documents, the documents given frontmatter, the existing documents given dependencies with `link`, the updated `index.md` and `log.md`, the existing `adaptrace.yml` given `timezone` in step 0, and the original files left with a pointer. Do not name the originals deleted in 4: `git rm` has staged their deletion, and Git sees each with its new document as a move. An untracked file deleted with `rm` has no record in Git. Without adding, tell the user that only the deletions stay staged. For a file in the bundle moved to a `.body` with `git mv`, name both the document path and the `.body` path. `git mv` staged the move to the `.body`, so tell the user that without adding, a move to a `.body` that no longer exists stays. Add the files one by one by name. Do not use `git add -A` or `git add .`, which would also stage other work in progress. If the checks after writing change a file with `set` or `link`, ask whether to `git add` that file again

When the work stops partway (anywhere in 1 to 8):

- Do not do the remaining steps. Do not delete originals not yet deleted
- Delete the `.body` files not yet made documents. But handle a `.body` moved from a file in the bundle as 3 says. If the user has not edited it, move it back to its original path with `git mv` and return it to the committed content with `git restore`
- If documents were already made, ask whether to `git add` them, as in 8. Name only the files already written. For a document taken in at the same path, name its `.body` path too, since the move to the `.body` staged by `git mv` remains
- In the report, say which steps were done and which remain. Also name the `.body` files deleted, the files moved back to their original paths, and the `.body` files not moved back because the user had edited them. Also name the originals whose content is now in two places, the documents not in `index.md`, and the deletions and moves left staged

Rules for writing:

- Write the values of dependency keys as paths inside the bundle starting with `/`
- When you add dependencies to an existing document, do not change `generated`, because the meaning of the body has not changed. Add them with `adaptrace link`, following "When you change dependencies" in "Shared conventions". The new documents they point at were created in 3, so `link` passes its checks
- Ask whether to add one line to `log.md` about the adoption. If you add it, use the label `Creation` and write it with `adaptrace log` ("`log.md`" in "Shared conventions"). The `**Initialization**` line that `init` writes is in English, but write the description in the same language as the body of the bundle's documents, not in English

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
