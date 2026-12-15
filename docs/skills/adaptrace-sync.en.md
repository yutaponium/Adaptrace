# adaptrace-sync (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-sync/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill syncs the tasks in an Adaptrace bundle with the tasks in Backlog.md using adaptrace sync. Before writing, it shows the changes and the problems (conflicts changed on both sides, tasks not found in Backlog.md, states with no Backlog.md status, duplicated backlog.id) item by item, and decides with the user how to handle them, such as which side to keep. Use it when the user says "I want to sync with Backlog.md", "Bring in the changes from Backlog.md", or "sync reported a conflict". People make the judgment. It writes only after the user approves.

## adaptrace-sync

It syncs the Tasks in the bundle (by default `.adaptrace/`) with the tasks in Backlog.md (by default `backlog/`) using `adaptrace sync`.
`sync` copies content from the side that changed to the side that did not, and reports a task changed on both sides as a conflict.
This skill shows the `sync` plan item by item, and decides with the user how to handle conflicts and other problems before writing.
The exact rules for keys and commands are in "Converting to and from Backlog.md" in Adaptrace's `docs/spec/schema.md`. How to use it is in `docs/guide/backlog-md.md`.
All of these are in the Adaptrace repository; how to find them is in "Shared conventions" below. Read them when unsure about a step.

## The common path

The most common case is syncing tasks changed on both sides, and aligning each conflicting task to one side.

1. Confirm how to run Adaptrace, where the bundle is, and the Backlog.md directory (steps 0.1 to 0.3). Also confirm the version of Adaptrace and the migration of the bundle ("The version of Adaptrace" in "Shared conventions"). Run `validate` (step 0.5)
2. Run `adaptrace sync --format json` without `--write`, and show the plan in a table split into changes and problems (steps 1.1 and 1.2)
3. For each conflict, show the values of both sides, and ask which side to keep. Tell the user that the changes on the side not chosen are lost ("Conflicts" in step 2)
4. Run it again without `--write` with the decided `--resolve`, and check the plan (step 3.2)
5. Show the command and the plan, get approval, and run it with `--write` (steps 3.3 and 3.4)
6. Run `sync`, `validate` and `stale`, and check the result (steps 3.6 to 3.8)
7. Report the tasks exported, the tasks imported, and the side kept for each conflict (step 4)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change files before the user approves.** `sync` writes only with `--write`. Before running it with `--write`, show the command and the plan without `--write`, and get approval. When editing a document, show the diff and get approval (Adaptrace design principle 6)
- If the user leaves a decision to you ("go with your recommendation"), that is not approval to write. Show what you recommend and ask again whether to write it
- **Do not decide yourself which side a conflict keeps.** Show both sides; the user decides. Tell the user that the changes on the side not chosen are lost
- Change only the following. Do not change other documents
  - The Adaptrace Task documents and the Backlog.md task files that `sync --write` writes
  - The keys and body of Adaptrace Task documents decided with the user in step 2
  - `log.md`: only add lines
- **Do not change Backlog.md files (including `config.yml`) except through `sync --write`.** A manual change disagrees with the hash in `backlog.sync` and becomes a conflict on the next `sync`. Tell the user what to change on the Backlog.md side
- Do not edit `backlog.sync` or `backlog.fields` by hand
- Do not delete documents. Only when the user says so explicitly, show the diff and delete
- Commit and push only when the user asks
- When asking the user, use a tool that asks with choices (AskUserQuestion) if there is one. If not, show numbered choices in text and wait for the answer

## How to write paths

| Where | How | Example |
|---|---|---|
| A document passed to a command | The path in the bundle. A leading `/` may be there or not; the value of `--resolve` needs `.md`. This skill writes it without `/` and with `.md` | `adaptrace sync --resolve tasks/manual.md=backlog` |
| The value of a frontmatter key | The path inside the bundle, with a leading `/` | `depends_on: /tasks/login-mfa.md` |
| A Backlog.md task | The path inside the `--backlog` directory | `tasks/back-12 - 設計書を書く.md` |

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
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body`, `body-file`, `config`, `dedupe`, `index`, `log`, `new-at`, `new-files`, `refused-json`, `sync-statuses`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `ok` and `timezone` is `null`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) before writing any record, as for `no-timezone` in "`log.md`". If the bundle's times have an offset other than `Z`, you may show the names that fit. Also ask whether to write it in `adaptrace.yml`. If so, run `adaptrace config --set 'timezone=<name>'` without `--write` to show the diff, and after approval run it with `--write` (ADR-118); `config` replaces an existing line. `adaptrace.yml` is a setting, not a document, so it needs no record. In every skill, this write is an exception to the files "Rules" lets it write; list it among the files written in the report. Then run `info` again. If not, run `adaptrace info --timezone <name> --format json` again; `bundle.today` gives today's date. Tell the user that the times the commands write will be in UTC (`Z`) and mix with the existing `+09:00` and so on, which is a correct form, and give `--timezone <name>` to every `info`, `today` and `log` from then on. Either way, if the name is not accepted, the command refuses it as a usage error: confirm the name with the user again
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes ("How to write commands"). Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `info`, `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `bundle.today` of `info` run again with `--timezone` in "The version of Adaptrace". Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **`index.md`**: add the link to a new document to the `index.md` of its directory with `adaptrace index <document>... --format json` (ADR-120). The CLI decides the form and the place of the line, so do not write `index.md` by hand. `index` takes the document's `title` for the display name, so run it after the document is written with `--write`. When you ask approval to create the document, also say that one line with a link will be added to the index. If the directory has no `index.md`, also say that an `index.md` will be made, with its heading (the value given to `--heading`, or the English name of a directory that `init` makes), and that one line with a link to it will be added to the parent's `index.md`. That approval covers these writes too. After creating the document, run `index` without `--write`. If the diff is only what you said, you may run it with `--write` right away, without showing the diff. This comes before any rule elsewhere in the skill (in its rules or its steps) to show a diff and get approval before writing. If the diff has anything you did not say, show the diff and get approval before adding `--write`. If the directory has no `index.md`, `index` makes one with a heading, and adds a link to it to the parent's `index.md`. The heading is the English name (`Requirements` and so on) for a directory that `init` makes (`requirements/`, `decisions/`, `tasks/`, `risks/`, `meetings/`, `communications/`). For any other directory, give `--heading <heading>`; without `--heading`, the command ends with a usage error. Give the heading without `#` (`--heading Stakeholders`). When two or more new `index.md` files would be made, run it once per directory. Documents added to an existing `index.md` may go in the same run. A document listed in `present` of the output already has a link, and nothing was written for it. To remove a link from an index, use `--remove <path>`. If `index` refuses, act as "When the CLI refuses" in `reference.md` says
- **The ID of the person who decides**: for any `--by`, use a `human:<ID>` value only after asking the user or getting the user's confirmation. Do not use a value guessed from the git user name or the existing records without confirmation. Whose ID it is (the person who decided, the user who asked, and so on) and where to show a proposal follow the skill's steps. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (for example `bun ~/tools/adaptrace/src/cli.ts`). From here on, the command decided here is written `adaptrace` ("Shared conventions")
2. Check where the bundle is. By default it is `.adaptrace/` at the repository root. If it is not there, ask the user. If it is elsewhere, add `--bundle <directory>` to every later command
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Check the Backlog.md directory. By default it is `backlog/` at the repository root, with `config.yml` in it. If it is not there, ask the user. If it is elsewhere, add `--backlog <directory>` to every later `sync`
4. The Backlog.md statuses and the `state` each maps to are in `statuses` of the plan of `sync --format json` (ADR-122). Do not read `config.yml` to convert them yourself
5. Run `adaptrace validate` and note the errors and warnings that exist before the sync
6. When the user wants one direction only, add `--direction import` (import only) or `--direction export` (export only) to every later `sync`. Changes on the excluded side are shown as `pending` and not written. New tasks on the excluded side (new Backlog.md tasks with `--direction export`, Tasks not linked to Backlog.md with `--direction import`) do not appear in the plan. Say so in the report too
7. If a dependency key is to be changed, ask for the ID of the person who judges it (example: `sato`). Use it for `--by` of `link` (`human:<ID>`)

## 1. Show the plan

1. Run `adaptrace sync --format json`, without `--write`. Even with exit code 1, the plan is printed. The `kind` in `actions` is the plan for each task
2. Show the plan in a table, split into changes and problems. `inSync` is the number of tasks already in sync

| `kind` | Meaning | Class |
|---|---|---|
| `export-new` | Creates the Adaptrace task in Backlog.md. An id is assigned | Change |
| `export` | Writes what changed in Adaptrace to Backlog.md | Change |
| `import-new` | Creates the Backlog.md task in Adaptrace (`tasks/<id>.md`) | Change |
| `import` | Brings what changed in Backlog.md into Adaptrace | Change |
| `link` | Both sides have the same content; only the link record is written | Change |
| `conflict` | Both sides changed since the last sync | Problem |
| `unmapped-state` | Backlog.md has no status for the `state`, so it cannot be exported | Problem |
| `missing` | The task with the `backlog.id` is not in Backlog.md. It was deleted or moved back to drafts (`drafts/`) | Problem |
| `archived` | The task with the `backlog.id` was archived in Backlog.md (`archive/tasks/` or `archive/drafts/`). Nothing is written | Notice |
| `duplicate-link` | Two or more Tasks have the same `backlog.id`. This often happens when a document is copied | Problem |
| `pending` | A change on the side excluded by `--direction` | On hold |

   - The table columns are the task (`adaptrace`), the id (`id`), the Backlog.md file (`backlogPath`) and the fields that changed (`fields`). Leave a cell empty when the `kind` has no such value
   - The field names are `title`, `state`, `tags`, `dependencies` (the `depends_on` to tasks), `body` and `fields`. `body` is the body, including the heading line at the top (`# <title>`). If the title changed and the heading too, `body` shows as changed as well. `fields` are keys with no Adaptrace counterpart, such as `assignee` and `priority`. The plan does not say which key differs, so compare the keys in the Backlog.md file with `backlog.fields` in the Adaptrace document and show them
   - For `import` and `export`, read the Adaptrace document and the Backlog.md file, and show the values before and after for the fields that changed. For `import-new` and `export-new`, show the title, status, assignee (`assignee`) and labels
   - If there are `errors`, show the file and the message. They are unreadable Backlog.md files or a wrong `task_prefix`. Tell the user to fix them on the Backlog.md side. One that starts with `not imported` is a task not imported because of a change made without a record in the Adaptrace document. Decide how to handle it in "Task not imported for a change without a record" in step 2. But one that contains `its dependencies changed` is a task with no record, whose change of dependencies could not be recorded as `link` records it (ADR-096). Show the user the advice in the message. One that starts with `the sync would bring this error` is an error the bundle would have after the sync (a cycle from Backlog.md dependencies, for example). As it is, `--write` refuses with `change-has-errors` and writes nothing. Show the user the tasks that cause it, have them fix the dependencies on the Backlog.md or Adaptrace side, and preview again
   - `archived` is not a problem, so you need not ask how to handle it. The Adaptrace document is not changed, and `sync` writes nothing. Show the Backlog.md file (`backlogPath`) and the `state` of the Adaptrace document. If `changed` is `true`, the Adaptrace document changed since the last sync. Tell the user that the change is not exported to Backlog.md. To have it in Backlog.md, tell the user to restore the task from the archive in Backlog.md. Only when the user says they want to change the document's `state` or body, show the diff and change it ("Rules for editing documents" in step 2). The next `sync` reports it as `archived` again, but the exit code stays 0.
3. If there are no problems, go to step 3. `pending` and `archived` are not problems

## 2. Decide how to handle the problems

For each problem, show the material and ask how to handle it. You may add a recommendation and the reason. Decide all the problems before going to step 3.

### Conflicts (`conflict`)

1. Read the Adaptrace document and the Backlog.md file (`backlogPath`)
2. For each field that differs (`fields`), show the current values on both sides side by side. When the bodies differ, show the lines that differ. Backlog.md's `status` corresponds to Adaptrace's `state`; `labels` to `tags`; `dependencies` to `depends_on`
3. If there is git history, you may check with `git log -p -- <file>` what changed on each side. If you cannot, show only the current values and do not claim which side is newer
4. Ask how to handle it

| Handling | Change |
|---|---|
| Keep the Backlog.md side | Add `--resolve <task>=backlog`. The changes on the Adaptrace side are lost. If the Adaptrace document has a change made without a record, `sync` does not import it (see "Task not imported for a change without a record" below) |
| Keep the Adaptrace side | Add `--resolve <task>=adaptrace`. The changes on the Backlog.md side are lost |
| Keep the changes of both | Write the Backlog.md changes to keep into the Adaptrace document, then add `--resolve <task>=adaptrace`. Decide what to write with the user, field by field. Do not write it by hand; use the commands in the rules for editing documents below: the body with `stamp --body-file`, `title`, `state` and `tags` with `set`, and `depends_on` with `link`. Only `title`, `state`, `tags`, `depends_on` and the body can be kept. Items in `fields` (`assignee` and so on) are in `backlog.fields`, which is not edited by hand, so this handling cannot keep them. To keep a change in `fields`, keep the Backlog.md side, or tell the user to set it again on the Backlog.md side after the sync |
| Do not settle it now | Add no `--resolve`. It stays a conflict and the next `sync` reports it again |

- Write `<task>` as the path inside the bundle (`tasks/manual.md`) or the Backlog.md id (`back-3`). The id is not case-sensitive. Add one `--resolve` per task
- Use the global `--resolve adaptrace` or `--resolve backlog` only when the user decides to settle every conflict to the same side

### Task not imported for a change without a record (`not imported` in `errors`)

The title, body, dependency keys or `sources` of the Adaptrace document changed without a record. Even with `--resolve backlog`, `sync` does not import into this task anything that changes its content. Importing it would treat that change as recorded (ADR-087).
Check that document's `stale-generated` with `adaptrace validate <bundle> --format json`, and show which side changed (frontmatter or body). If there is git history, you may show the change with `git diff -- <document>`. Ask how to handle it.

- Keep the change made by hand: record it, with `adaptrace stamp` or `adaptrace review` as the message advises ("Shared conventions"). After recording, start again from step 1. If it is a conflict, decide its handling again
- Drop the change and keep the Backlog.md side: tell the user to undo it themselves. This skill does not drop changes with `git checkout` or the like. After it is undone, start again from step 1
- Do not import it now: leave it as it is. The next `sync` reports it again, and the exit code is 1

### State with no status (`unmapped-state`)

Show the `state` value (`state`), and the statuses in `statuses` of the plan with the `state` each maps to (step 0.4), and ask how to handle it.
Show `linked` of the item. If it is `false`, the task is not in Backlog.md yet. Changing `state` makes it `export-new`, and a task with a new id is created in Backlog.md. Say so when asking how to handle it.

- Change the Adaptrace `state` to a value that matches a status: the user decides the value. Change only the document's `state`
- Add a status to Backlog.md: tell the user to add it on the Backlog.md side. This skill does not change `config.yml`. After it is added, start again from step 1
- Do not export it now: leave it. The next `sync` reports it again

### Task not found (`missing`)

Check whether a task with the same id is in Backlog.md's `backlog/drafts/`, and show it. `sync` does not convert draft tasks. Archived tasks are `archived`, and tasks in `backlog/completed/` are converted, so neither becomes `missing`. Ask how to handle it.

- Restore it on the Backlog.md side: tell the user to restore it on the Backlog.md side. After that, start again from step 1
- Keep the Adaptrace document: change nothing. `sync` reports this task every time, with exit code 1. Setting the lifecycle key `status` to `deprecated` still keeps it reported
- Delete the Adaptrace document: only when the user says so explicitly. Before deleting, check with `backlinks` from `adaptrace graph --format json` which documents point to it, and show them. If any do, deleting it causes `validate` errors
- Delete `backlog` and export it as a new task: delete it with `adaptrace set <task> --unset backlog --by <agent>/<model ID>`. The next `sync` creates a task with a new id in Backlog.md

### Duplicated `backlog.id` (`duplicate-link`)

Read the documents with the same id (`adaptrace` and `others`) and show how they differ. Ask the user which one is the original that matches the Backlog.md task. Delete `backlog` from the documents that are not the original, with `adaptrace set <task> --unset backlog --by <agent>/<model ID>`. They are exported as new tasks by the next `sync`. For documents not to export, decide with the user whether to delete them.

### Rules for editing documents

- Change only the keys and body decided in the handling. Do not move keys
- Do not write frontmatter keys by hand; change them with `adaptrace set <task> --set '<key>=<value>' --unset <key> --by <agent>/<model ID>` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Show the diff as the output of running it without `--write`. For keys that are not content alone, such as `state` and `backlog`, `set` writes only `modified`. Changing `title` writes `generated`. Do not rewrite the body by hand. Write the current body to `.adaptrace/<task path>.body` with `adaptrace body <task> --write` and change it, and show the preview of `adaptrace stamp <task> --body-file <.body path> --by <agent>/<model ID>` as the diff. After approval, run it with `--write`, which writes the body and `generated` at once (ADR-111). Do not write dependency keys (`depends_on` and so on) by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions")
- After you edit a document, `sync` treats the task as changed on the Adaptrace side. A task in conflict stays a conflict unless you add `--resolve <task>=adaptrace`

## 3. Write

1. If step 2 decided edits to documents, show the diff for each document and write after approval. The user choosing a value among choices is not approval. With the diff, show how the `sync` plan will look after the edit (it becomes `export-new`, the conflict is settled to the Adaptrace side, and so on)
2. Run `adaptrace sync --format json` with the decided `--resolve` and without `--write`. Check that the plan matches the decided handling. Check the `kind` and `fields` of the tasks whose handling was decided, and the tasks that get a new id. Check that no problem remains other than those decided in step 2 as "do not settle it now" or "keep"
3. Show the command to run and its plan (what is exported, imported and created) and get approval
4. Run it with `--write`. Use the same `--resolve` as in step 3.2. If problems were left, the exit code is 1 even after writing. `written` only shows that `--write` was given. If the exit code is 0 or 1, JSON is printed and there is no `refused`, it wrote. If there is `refused`, nothing was written; follow "When the CLI refuses" in `reference.md`. With `change-has-errors`, the bundle after the sync would have errors (a cycle from Backlog.md dependencies, for example), shown in `errors` of the preview. Show the user the tasks that cause it, have them fix the dependencies on the Backlog.md or Adaptrace side, and start again from step 3. If it stops with an error and prints no JSON, only some files may have been written. Check the state in step 3.6 and tell the user
   - `sync` rewrites the frontmatter of the tasks it writes in its own style (a one-line `{ ... }` or `[...]` becomes several lines, and so on). Tasks whose body or title was imported get `generated`, and imported tasks get `modified`, with `adaptrace/<version>` and a time in the time zone of `timezone` in `adaptrace.yml`, or in UTC. A task whose dependencies alone were imported gets, instead of `generated`, a review request (`review_requested`) about each dependency added, by `adaptrace/<version>` (ADR-096). These are how `sync` works; do not change them
   - The Backlog.md file name does not change when the title changes
5. Ask once, at the end, whether to record it in `log.md`. You may ask together with step 3.3. If adding, use the label `Update` and write the whole sync in one line with `adaptrace log` ("`log.md`" in "Shared conventions"). If you imported new tasks from Backlog.md, also write a line with the label `Creation`, below the `Update` line: write the `Creation` line first, as a new line goes on top. Show the lines before writing them
6. Run `adaptrace sync --format json` again and check that no changes are left and that the only problems are the ones the user decided to leave
7. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show a diff to fix them
8. Run `adaptrace stale --format json`. Tasks whose body or title was imported get a newer `generated`, so documents that depend on them show as "older than a dependency". Tasks where only `state` and the like were imported change only `modified`, so they do not show. Nor do the documents that depend on a task whose dependencies alone were imported; a task that got a dependency added shows itself, with its review request. Even when documents show, if the imported change is small, it does not always mean the content needs review. Write those documents and the imported fields in the report

## 4. Report

Report the following together. Report in the conversation; do not write it to a file.

- The tasks exported and imported. The tasks newly created and the ids assigned
- For each conflict, the side kept and the changes lost
- The problems left (conflicts not settled, tasks not found and so on), and that `sync` reports them again
- The tasks archived in Backlog.md (`archived`)
- What the user does on the Backlog.md side (adding a status, restoring a task and so on)
- Tasks newly imported from Backlog.md. They have no link to requirements (`satisfies`), so the PM adds it if needed
- Documents that depend on imported tasks and show in `stale`. Whether they need review can be checked with the skill `adaptrace-review`
- `validate` errors and warnings added since step 0
