# adaptrace-milestone (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-milestone/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

Before a milestone in an Adaptrace bundle, the skill gathers the material for judging whether it can be met, and decides with the user how to handle the work and requirements left. It shows how the requirements in the scope are covered, the work not done, work that will miss the due date, open change requests that touch the scope, and out-of-date documents. For each item, it decides with the user how to handle it, such as moving work to the next milestone or changing a due date. Use it when the user says "I want to judge the release", "Check whether we make the milestone", or "Sort out the remaining work". People make the judgment. It writes only after the user approves the diff.

## adaptrace-milestone

Before a milestone, gather from the bundle (`.adaptrace/` by default) the material for judging whether it can be met.
For each item left, decide with the user how to handle it, and update the milestone's plan (its scope and due date).
People judge whether the milestone can be met. This skill shows the material and the choices.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`. The rules of `coverage` are there too.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## The common path

The most common case is checking the remaining work before a release, and moving work to the next milestone or changing a due date.

1. Confirm how to run Adaptrace and where the bundle is (steps 0.1 and 0.2). Also confirm the version of Adaptrace and the migration of the bundle ("The version of Adaptrace" in "Shared conventions"). Prepare `validate`, today's date, and the ID of the person who decides (steps 0.3 to 0.5)
2. Identify the milestone, and decide the `state` values that mean done (steps 1.3 to 1.5). Split the `state` values of change requests into open and settled (step 1.6)
3. Gather the material with `coverage`, `conflicts` and `stale` (steps 2.1 to 2.3). Note the work past its due date (step 2.4)
4. Show the material in the table by category. Do not write a recommended judgment (step 3)
5. For each item, ask how to handle it with choices (step 4)
6. Show the decided changes as a diff per document, and write them with `set` and `link` after approval (step 5.1). Check the status after the change with `validate` and `coverage` (steps 5.4 and 5.5)
7. Report the decided handling, the documents changed, and the remaining risks (step 6)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff and get approval (Adaptrace design principle 6).
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **Do not judge yourself whether the milestone can be met.** Show the material and the choices for each item. The user makes the judgment.
- Change only these keys and `log.md`. Do not change other documents or keys. Do not create new documents either.
  - In the milestone documents: `due`, `depends_on`, `blocks`, `state`
  - In work (Task) documents: `due`, `blocks`
  - `log.md`: only add lines
  - In the documents above, the records and review requests `set` and `link` write (the recording rule in "Rules")
- Do not change requirement, decision or change request documents. If a requirement's content or scope needs to change, guide the user to take it in as a change request (skill `adaptrace-change-request`).
- Do not create tasks for a requirement that lacks work. Report that work is missing; the user decides whether to create tasks.
- When you change only dependency keys, `due` or `state`, do not change `generated`. The keys you changed decide how to write and record them
  - Documents where only `due` and `state` were changed: do not write them by hand; change them with `adaptrace set <document> --set due=<date> --set state=<value> --by human:<ID>`, giving only the keys that change. `set` writes only `modified` ("Recording dates and times, and changing the frontmatter" in "Shared conventions")
  - Documents whose dependency keys (`depends_on`, `blocks`) were changed: do not write them by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). When they are only removed, the scope is tidied without a change of meaning, so `link` only updates `modified` and `content_sha256`. For a `status: draft` document it writes `generated`, so the downstream documents become review targets: say so with the diff. For re-pointed and new dependencies (work moved to the next milestone, and the milestone it moved to, and so on), ask the user whether the body still holds under the new dependency. This skill does not change the body, so if they say the body needs a fix, handle it as when they cannot judge
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace coverage --milestone milestones/release-1.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `depends_on: /tasks/login-mfa.md` |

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
  - Do not rewrite the body of an existing document by hand (ADR-111). Write the whole new body to `<document path>.body` beside the document, with the tool that writes files, as in 1 of new documents below. Do not write a frontmatter. Pass that `.body` with `--body-file` to the command that records it: a review with `adaptrace review <document> --body-file <.body path> --by human:<ID>` ("When you record a review" below), and a change that is not a review (an addition to the body in the skill's steps, for example) with `adaptrace stamp <document> --body-file <.body path> --by <by>`. Use the `by` the skill's steps decide for `generated`
    - Run without `--write`, it previews the diff of the body and the record, and changes no document. Get approval on that output, then run it with `--write`. The command writes the body and the record at once, and removes the `.body`. The `.body` may be written before approval
    - If approval is not given, fix the `.body` and preview again, or delete it. This command has not changed the document. But an earlier operation already written (`link` or `set`) stays: tell the user so, and write it in the report. Delete any other `.body` that will not be run with `--write`, such as when a command refuses and it is decided not to run it, and write it in the report. If it says "was not removed", the `.body` changed after it was read; the document is written, so show the `.body` to the user and ask what to do with it
  - Create a new document with `adaptrace new` (ADR-110). Do not create one by writing its frontmatter by hand. Do as follows
    1. Write the body to `<document path>.body` beside the document to create, with the tool that writes files (Write and the like). The name is the document's path including `.md`, followed by `.body` (example: `.adaptrace/tasks/x.md.body`). Write the body's heading too. The `.adaptrace/` in the examples and in the skill's steps is the default location of the bundle; when the bundle is elsewhere, use that directory. Do not write a frontmatter: `new` refuses a file that starts with `---`. It is not `.md`, so `validate` does not take it as a document. It is a file for `new`, not a document, so it may be written before approval
    2. Run `adaptrace new <document path> --type <type> --title <title> --set <key>=<value> --body-file <the .body path> --by <by>` without `--write`. Show its output as the diff and get approval. `<document path>` is the path in the bundle; `--body-file` takes the path from the repository root. Give the dependency keys with `--set` too. Create first the dependencies made in the same work: `new` writes nothing when a dependency does not exist
    3. Once approved, run the same command with `--write`. `new` writes `created`, `modified`, `generated`, `content_sha256` and `dependency_versions`, and removes the `.body`. No `stamp` is needed. If it is not approved, fix the `.body` and start again from the preview. If it is decided not to create the document, delete the `.body`
    - For `--by`, use the value the skill's steps write to `generated`
    - When `new` did not remove the `.body`, it says `was not removed` on standard error. The document is written. Show the `.body` to the user and ask what to do with it
  - For how to write `sources`, recording a body changed by hand, `sources` of `new`, review request entries, changing the body after a command that writes, and `missing-content-hash` and `unknown-hash-method`, follow "Recording dates and times, and changing the frontmatter (continued)" in `reference.md`. Read it when the situation comes up
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body-file`, `dedupe`, `log`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the preview of `link`, read "When you change dependencies" in `reference.md` and follow it. Give the dependency keys of a document made with `new` with `--set` of `new`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the preview of `review`, read "When you record a review" in `reference.md` and follow it
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message
- **Where a new key goes and how to write it**: leave where `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` put keys to the CLI, and do not reorder them by hand. For the order of `--set` and where a key added by hand goes, follow "Where a new key goes and how to write it" in `reference.md`
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes (`'`): the description may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the description as `'\''`. Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `date` in the output of `adaptrace today --format json`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is not there, ask the user. If it is somewhere else, add `--bundle <directory>` to every command from here on
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Run `adaptrace validate` and note the errors and warnings that exist before the judgment
4. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`, and run `adaptrace today` only when it is `null`. When there is no `timezone` and you confirm it with the user, you may show the names that fit an offset other than `Z` in the bundle's times. Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them. You may say that adding `timezone` to `adaptrace.yml` makes this confirmation unnecessary from then on. Use it to tell whether due dates have passed, and for the heading in `log.md`. Do not use it for `--at` of the commands
5. Ask for the ID of the person who decides the handling (example: `sato`). Use it for `--by` of `set` and `link` (`human:<ID>`). It is enough to ask before writing the diffs

## 1. Confirm the milestone

1. `adaptrace list --format json --columns type,state`: the list of documents. Check here the type names (`Milestone`, `Task`, `Change Request` and so on) and the `state` values each type uses. A document whose `state` is an empty string (`""`) has no `state`
2. `adaptrace list --type Milestone --format json --columns state,due`: the list of milestones
3. Find in the list the milestone the user named. If you cannot find it, ask instead of guessing
4. Read the milestone's body. Check its due date (`due`) and `state`. Without `state`, it is not done yet
5. Of the `state` values of Tasks and Milestones checked in step 1.1, decide which mean done. Start from the default values (`done`, `closed`, `implemented`), and add or remove values as follows (ADR-063)
   - If the bundle uses a default value to mean not done, remove it. In a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`, both for removing and for asking the user. For example, `implemented` used for "implemented, waiting for tests" is not done. Check the meaning by reading the bodies of the Tasks and Milestones that use the value. If the bodies do not tell, ask the user
   - If a value outside the default clearly means done by its name (such as `completed`), add it
   - If you are unsure about a value, ask the user
   - If the list becomes empty, `--done` cannot be used, so ask the user for the done values.
   - If Tasks and Milestones use the same value with different meanings, one list cannot judge both correctly. Tell the user and ask which meaning to decide the list by. In the report, say that documents using that value may be judged wrongly. But in a bundle where the Backlog.md item below applies, follow that item for the values in `statuses`: do not ask, and do not write this in the report
   - If the list differs from the default, add `--done <value,...>` to both `coverage` and `stale` from here on. `--done` replaces the default, so list all the values (example: `--done done,closed,completed`). `[--done <list>]` in the commands below is this list
   - `--done` is about the done values of Tasks and Milestones. `stale` uses the list as it is for types other than Task too, so read `done` from `stale` only for Tasks and Milestones. Decide the settled values of change requests (`--settled` of `conflicts`) apart, in step 1.6
   - Whether the bundle is run with Backlog.md is judged by whether `backlog/config.yml` is at the repository root, the directory where the commands run. If the user says it is in another directory, use that directory. Otherwise this item and the items under it do not apply. They also do not apply when `statuses` has no string value, or when the last status is only symbols. They also do not apply when `stale` or `coverage` warns `config.yml could not be read` or `is not a directory`. The first time one of these warnings appears, start again from step 1.5, once. After that, go on without this item, and write the warning in the report. If the user named a directory, keep giving the same `--backlog` value, even when this item does not apply and after starting again. In a bundle run with Backlog.md whose `config.yml` has at least one string value in `statuses`, and whose last status is not only symbols, the done values of Tasks change with them (ADR-073, ADR-074). The last status is finished whatever `--done` says. The ones before it are not finished even in `--done`. Other types do not change
     - In this bundle, decide whether to take a value in `statuses` out of `--done`, or add it, by how Milestones use it only. For Tasks, follow `doneTasks` whatever that decision is. For values in `statuses`, do not ask the user about a difference between Tasks and Milestones. A value no Milestone uses stays as in the default list. Decide values not in `statuses` by how Tasks and Milestones use them, as before. This item comes before the other items
     - Read `config.yml` in the Backlog.md directory, and note the values of `statuses` in order. "Values in `statuses`" in this section means these values and their conversions as `sync` does (`In Progress` becomes `in_progress`). If the directory is not `backlog`, even where a command example does not show it, give `--backlog <directory>` to `coverage` and `stale`
     - Check the done values of Tasks in `doneTasks` of the `coverage` result in step 2.1. Compare the name of the last status and its converted value as one value. Do not write that the last status is added or that the statuses before it are removed; this item already says so. If other values differ from the list decided above, write the values in the report, and that the command results for Tasks follow them. Case and surrounding spaces do not matter
     - If how Tasks use the statuses seems not to match the order in `config.yml` (such as a middle status used to mean finished), write it in the report. This skill neither judges the mismatch nor corrects the results
6. Sort the `state` values of the change requests checked in step 1.1 into undecided (submitted, under review and so on) and settled (approved, rejected and so on), for step 2.2. Ask the user about values whose names do not tell

## 2. Gather the material

1. `adaptrace coverage --milestone <milestone> --format json [--done <list>]`
   - `requirements`: the requirements in the scope and their status in `coverage` (`uncovered`, `open`, `covered`). They are the requirements the milestone waits for directly, and those the work in the scope satisfies with `satisfies`. A satisfier with `counted: false` is another release's work and is not counted. A document that is not work, such as a Decision, has `done: null` and counts as satisfying the requirement if it exists. But a document with `draft: true` (`status: draft`) is not approved, so whatever its type it has `done: false`, and the requirement stays `open`
   - `scope`: the documents in the scope: what the milestone waits for, what is reached from there through what it waits for, and the work that satisfies a requirement. Decisions and the like that the work depends on are in it too, but the walk does not go past them. Tasks and Milestones with `done: false` are the work left. Work with `status: draft` is not approved, so it has `done: false` too. Documents with `done: null` (requirements, decisions) are not work and do not go in the list of work. Work with `late: true` is not done and is due after the milestone
2. Check the open change requests
   - First, decide the list of settled values to pass to `conflicts`. The defaults are `approved`, `accepted`, `rejected`, `deferred`, `implemented`, `closed` and `done`. The list is the defaults, minus the values sorted as undecided in step 1.6, plus the values sorted as settled. For example, if `deferred` is used to mean on hold, it is undecided and is left out of the list. If the list differs from the defaults, add `--settled`. `--settled` replaces the defaults, so list every value in the list
   - `adaptrace conflicts --format json [--settled <list>]`: take the open change requests from `requests`. A change request whose `reach` (impact range) shares even one document with the `scope` or the `requirements` of `coverage`, or includes the milestone itself, touches this milestone. Change requests without `changes` (`unlinked`) and those with `changes: null` (`noChanges`, such as a new feature) cannot be judged, so write them in the report. This skill does not use `pairs` (overlaps between change requests)
3. `adaptrace stale --format json [--done <list>]`: the documents in `stale` that are the milestone itself or are in the `scope` or the `requirements`. Report also the documents in `unknown` (no known date) that are in the scope. A Task or Milestone with `done: true` is finished work. In the report, show it apart from work in progress. For other types, do not read `done` (step 1.5)
4. Note the work in the `scope` that is not done and whose due date is before the date from step 0, as work past its due date. Compare the date of `due` with the date from step 0

## 3. Show the material

Show it in this table. Do not write a recommended judgment. For a category with no items, write "none".

| Category | Item | Content |
|---|---|---|
| Requirements lacking work (`uncovered`) | Requirement | No work satisfies it |
| Requirements not done (`open`) | The requirement and the work not done | Owner and due date of the work |
| Work that misses the due date (`late`, past due) | Work | Due date and owner |
| Other work left | Work | Progress (`state`), owner and due date |
| Open change requests that touch the scope | Change request | Overlapping documents |
| Out-of-date documents | Document | What it is older than. For a review request (`review-requested`), the request's `because` document; without `because`, the request's `by` and `at` |

"Other work left" is the Tasks and Milestones in `scope` with `done: false` that are in no category above. Take the owner and due date of work from `owner` and `due` in `scope`. For work not in `scope` (with `counted: false`), read its document. When one piece of work falls in several categories, show it in each. Show the counts per category. Show also the total of the work left, counting each piece once. The number of days until the milestone's due date is its due date minus today's date.

After that, ask whether to decide how to handle each item. If the user wants only the judgment, skip steps 4 and 5 and report in step 6. In that case, say that no document was changed.

## 4. Decide how to handle each item

For each item, show these choices and ask. You may read the body and add a recommendation with a reason. You may ask about similar items together.

| Handling | When it fits | Change |
|---|---|---|
| Keep as is | It is expected to finish by the due date. Accept it as a risk. For a requirement lacking work, the user plans to create tasks | No change |
| Move the work to another milestone | It will not finish in this release | If the milestone waited for the work with `depends_on`, remove it from this milestone's `depends_on` and add it to the target milestone's `depends_on`. If the work pointed to this milestone with `blocks`, change that `blocks` value to the target milestone, to keep the original form |
| Change a due date | The due date of the work or the milestone can move | Change `due` of the work or the milestone |
| Take a requirement out of the scope | It was decided not to satisfy it in this release | If the milestone points to the requirement directly with `depends_on`, remove it. A requirement shown because work in the scope satisfies it with `satisfies` stays in the scope while that work does. To take it out, move that work. If the requirement was agreed with the customer, guide the user to take it in as a change request first (skill `adaptrace-change-request`) |
| Decide the change request first | An open change request touches the scope | No change. Guide the user to the skill `adaptrace-change-decision` |

- Have the user pick the target milestone from the list in step 1. If there is none, do not create one; write that in the report. Compare the target's `due` with the work's `due`, and if the work still misses the target's due date, say so
- Move only work that the milestone waits for directly with `depends_on`, or whose `blocks` points to the milestone. Before moving it, check in `edges` of `adaptrace graph --format json` whether other work in the scope waits for it (`depends_on` or `blocks`). If so, it stays in the scope even without the direct dependency; say so and ask how to handle it. This skill does not move work waited for through other work. Show through which work it is waited for, using `edges` of `adaptrace graph --format json`, and leave it to the user
- **Confirm with the user before moving work that satisfies a requirement (`satisfies`).** The moved work no longer counts toward this milestone's requirement. When the rest of the work is done, the requirement shows as `covered`, but part of it is not satisfied in this release. If the requirement's scope has to be agreed again with the customer, guide the user to take it in as a change request (skill `adaptrace-change-request`). If the milestone waits for the requirement directly, the moved work still counts, so the requirement stays `open`
- Do not create tasks for a requirement lacking work (`uncovered`). Write in the report that work is missing
- This skill does not decide change requests or change requirements

## 5. Write

1. Show the changes decided in step 4 as a diff per document, and write them after approval
   - Change only the keys decided. Do not change `generated`. Change dependency keys with `link`, and `due` and `state` with `set` ("Rules")
   - `link` keeps a key written as a list as a list when one value is left. It removes the key when it becomes empty, and puts an added value at the end of the list. When one value is added to a document without the key, it writes it on one line, like `depends_on: /tasks/x.md`. Keep `link`'s form even if other milestones use lists
2. When every item is settled and the user judges that the work in the scope is done, ask whether to set the milestone's `state` to a done value. Use the value other Milestones use to show they are done. If there is none, choose from the list decided in step 1.5. If you cannot tell either, ask. Change `state` with `adaptrace set`, and show the output of running it without `--write` as the diff. If the chosen value is not in the list of step 1.5 (such as a value whose meaning differs between Tasks and Milestones), tell the user that `coverage` will treat this Milestone as not done
3. Ask whether to record this in `log.md`. You may ask together with the diff in item 1 of this step. If so, use the label `Update` and write one line for the whole session with `adaptrace log` ("`log.md`" in "Shared conventions"). In the description, write the milestone and the handling that changed something
4. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show a diff that fixes them
5. Run `adaptrace coverage --milestone <milestone> --format json [--done <list>]` again, and check the state after the changes. Check that the moved work has left this milestone's `scope`. If it has not, report the route that remains. Run it for the milestone the work moved to as well, and check that the moved work is in its scope

## 6. Report

Report the following together. Report in the conversation, not in a file.

- What step 1.5 says to write in the report: a `config.yml could not be read` or `is not a directory` warning, the note on a value that Tasks and Milestones use with different meanings, a difference between `doneTasks` and the decided list, and a mismatch between the Backlog.md `statuses` and how Tasks use them
- The milestone and its due date. The counts per requirement status after the changes
- The handling decided for each item, and the documents changed
- The risks left: work kept as is, requirements lacking work, work that misses the due date, requirements whose satisfying work was partly moved
- What people do: decide the open change requests (skill `adaptrace-change-decision`), change requirements (skill `adaptrace-change-request`), create tasks for the missing work
- If it applies, tell the user that a requirement the milestone itself satisfies (`satisfies`) shows as `open` until the milestone's `state` is set to a done value
- The documents that need review: documents where `link` added or re-pointed a dependency without `--reviewed` (other than `status: draft` documents). They have a review request, so `stale` shows them until they are reviewed. The review can be done with the skill `adaptrace-review`
- Errors and warnings from `validate` that increased since step 0
