# adaptrace-health (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-health/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill goes through the results of a health check of an Adaptrace bundle with the user, one item at a time. It covers the dependency suggestions from `adaptrace health` (dependencies on deprecated documents, redundant dependencies, orphans) and the problems from `adaptrace validate` such as deadlocks and cycles. It decides with the user how to handle each one, shows a diff, and fixes it after approval. Use it when the user says "I want to tidy up the bundle", "Check the dependencies", "Run a health check", or "I want to clear the validate warnings". It writes only after the user approves the diff.

## adaptrace-health

Tidy up the dependencies of the bundle (`.adaptrace/` by default) together with the user.
`adaptrace health` and `adaptrace validate` do the detection. This skill decides with the user how to handle each detected item, and writes only the approved fixes.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## The common path

The most common case is checking the bundle and tidying up the detected items all at once. It applies when there are few items (about 10 or fewer as a guide).

1. Check how to run Adaptrace, where the bundle is, and the version of Adaptrace. Get today's date (step 0)
2. Run `validate`, `health` and `stale` with `--format json`, and keep the results (step 1.1)
3. Count the items in each category and show them as a table (step 1.2)
4. For each item, show the recommended handling and the reason, and ask about the handling of all items at once. Ask for the ID of the person who decides by then too (step 0.4, step 1.3, step 2)
5. For handling that removes a dependency, also ask whether the meaning changes. For handling that adds or repoints a dependency, also ask whether the body still holds under the new dependency (step 2)
6. Show a diff per document, and write after approval. Change dependencies with `link`, and `status` with `set`. Record the items decided to be kept, with the reason, with `health --keep`. A duplicate dependency written twice under the same key is left once with `link --dedupe`
7. Run the three commands again, and compare the results with those of step 1 (step 4.1)
8. Ask whether to record this in `log.md`, and report the results (steps 4.2 and 4.3)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6).
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **None of the `health` items is an error.** If there is a reason to keep something, it may stay as it is. Even when you show a recommendation, the user decides.
- Record an item decided to be kept, with the reason, with `adaptrace health --keep` after the user's approval (ADR-106). The next run of `health` does not ask for the same decision. The record is written in the frontmatter of that item's document (`health_kept`). Do not write it by hand.
- When you add a new dependency, show the basis. The basis is the body of both documents, or the user's explanation. Do not add dependencies by guessing.
- Change only the keys of the items whose handling was decided. Do not rewrite the body. Match the way keys are written (a list or a single value) to that document and the existing documents. For the position of keys, follow "Where a new key goes and how to write it" in "Shared conventions". A list left with one value may stay a list.
- Write a dependency key in the dependent document. For example, for a risk derived from a decision, write `derived_from` in the risk document.
- Do not change `generated` of existing documents. Changing only dependency keys or `status` does not change the meaning of the body. Changing `generated` puts the dependent documents up for review.
- The keys you changed decide how to write and record them
  - Documents where only `status` was changed: do not write them by hand; change them with `adaptrace set <document> --set status=<value> --by human:<ID>`. `set` writes only `modified` ("Recording dates and times, and changing the frontmatter" in "Shared conventions")
  - Documents whose dependencies were changed: do not write them by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). Remove `supersedes` in a cycle with `adaptrace link <document> --remove supersedes=<dependency>` too. `link` adds any key but `supersedes`. A duplicate of a target written twice under the same key is left once with `link --dedupe` ("Redundant dependencies"). When they are only removed ("remove" for redundant dependencies, cycles, deadlocks and dependencies on deprecated documents), `link` only updates `modified` and `content_sha256`. For a `status: draft` document it writes `generated`, so the downstream documents become review targets: say so with the diff. For re-pointed and new dependencies, ask the user whether the body still holds under the new dependency. This skill does not change the body, so if they say the body needs a fix, handle it as when they cannot judge
- Commit and push only when the user asks.
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace impact decisions/adr-0002-db.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `depends_on: /decisions/adr-0002-db.md` |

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
  - Do not write review request (`review_requested`) entries, `content_sha256` or `sha256` by hand, nor delete them by hand
  - In the following situations, read "Recording dates and times, and changing the frontmatter (continued)" in `reference.md` first and follow it: changing `sources` with `set`, adding a source with `resource` or `url`, recording a body the user changed by hand, and `validate` reporting `missing-content-hash` or `unknown-hash-method`
- **The version of Adaptrace** (ADR-115): at the start of the work, run `adaptrace info --format json`, with `--bundle <directory>` when the bundle is not the default `.adaptrace`. If it ends with a usage error or prints no JSON, the version has no `info`: tell the user to update Adaptrace and stop the work before writing any record. Do the same when any of `body-file`, `dedupe`, `log`, `new-at`, `refused-json`, `timezone` and `today` is missing from `features`. Then read `bundle` as follows
  - If `found` is `false`, there is no bundle where it was looked for. If there are `candidates`, show them first and confirm the location of the bundle with the user, even when there is only one candidate. Once settled, give `--bundle <directory>` to every command from then on, and run `info` again. Only when `candidates` is empty, or the user says it is none of them, follow what the skill's steps say to do without a bundle (such as creating one with `init`); without such a step, ask the user where the bundle is
  - If `config` is `ok`, the bundle is migrated. A command refuses a document that does not follow the rules when it writes, and tells what to do
  - If `config` is `ok` and `timezone` is `null`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) before writing any record, as for `no-timezone` in "`log.md`". If the bundle's times have an offset other than `Z`, you may show the names that fit. Also ask whether to write `timezone: <name>` in `adaptrace.yml`. If so, show the diff of the one line to add, get approval, add it with a file writing tool, and run `info` again. `adaptrace.yml` is a setting, not a document, so it needs no record. If not, tell the user that the times the commands write will be in UTC (`Z`) and mix with the existing `+09:00` and so on, which is a correct form, and give `--timezone <name>` to every `today` and `log` from then on
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes (`'`): the description may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the description as `'\''`. Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, run `adaptrace today --format json` with the time zone confirmed in "The version of Adaptrace" as `--timezone`, and decide it by `date`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **The ID of the person who decides**: never decide `human:<ID>` for any `--by` by guessing from the git user name and the like. Where the skill's steps say to show the git author or the like as a proposal, show it as a proposal and get the user's confirmation. Otherwise decide it by asking the user. If the user leaves it to you ("go with your recommendation" and so on), show the `human:<ID>` values in the existing records as candidates and let them choose. If there are none, run neither a preview nor a write until the user decides the ID
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on.
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`. If it is `null`, run `adaptrace today` with the time zone confirmed in "The version of Adaptrace" in "Shared conventions" as `--timezone`. Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them for the time zone. Use it for the heading in `log.md`. Do not use it for `--at` of the commands
4. Ask for the ID of the person who decides the tidying (example: `sato`). Use it for `--by` of `set`, `link`, `review`, `stamp` and `health --keep` (`human:<ID>`). Previews also need `--by`, so ask by the time you ask about the handling in step 2.

## 1. Collect the items and decide the scope

1. Run the following three commands, and keep the results in the conversation so you can compare them in step 4.
   - `adaptrace validate --format json`: an array of errors and warnings, with `severity` (`error` or `warning`) and `code`. Judge whether something is an error by `severity`, not by the exit code.
   - `adaptrace health --format json`: an array of suggestions for tidying dependencies. It has no `severity`, and none of the items is an error. The exit code is always 0. `orphan` has no `line`. `deprecated-target` and `redundant-dependency` have the key of the dependency in question (`kind`) and its target (`to`). `deprecated-target` also has `replacedBy`, and `redundant-dependency` has `via`. Paths in the JSON have no leading `/`. When you write them in frontmatter, add a leading `/`. An item recorded as kept has `kept` (with `reason`, `by`, `at` and so on). A record that matches no suggestion any more is an item with `code` `unmatched-kept`.
   - `adaptrace stale --format json`: documents older than their targets. Use this to spot documents that newly appear after tidying.
2. Count the items in each of the following categories and show them as a table.

   | Category | Items (`code`) | Handling |
   |---|---|---|
   | Errors to fix | `error` from `validate` (`dependency-cycle`, `dependency-target` and so on) | `validate` fails until they are fixed |
   | Deadlocks | `dependency-deadlock` (a `validate` warning) | The documents wait for each other, and neither can start. It is a warning, so `validate` does not fail, but work stops |
   | Dependencies on deprecated documents | `deprecated-target` | Re-point, remove, or keep as history |
   | Redundant dependencies | `redundant-dependency` | Remove, or keep to make the direct relationship explicit |
   | Orphans | `orphan` | Add a dependency, deprecate, or leave as it is |
   | Items recorded as kept | Items with `kept` | Do not ask. Show only the count and the reasons. Decide the handling as for other items only when the user wants to revisit them |
   | Records that match nothing | `unmatched-kept` | A record left after a dependency was removed and the like. Suggest removing it with `--unkeep` (step 3) |
   | Other warnings | `warning` from `validate` other than `dependency-deadlock` | See "Other warnings" below |

3. Do not count the items with `kept`. When `validate` and `health` together have few items (about 10 or fewer as a guide), you may show the recommendations of "2. Decide how to handle each item" for all items at once, and ask about the handling in one go.
4. When there are many items, ask which category to start with, and proceed category by category. The recommended order is the order of the table above. Errors and deadlocks stop work, so deal with them first. You do not have to finish everything in one session.

## 2. Decide how to handle each item

For each item in the category, read the body of the related documents, and ask with a recommended handling and the reason. Even when you ask about several items at once, show a recommendation and the reason for each item. When the handling removes a dependency, also ask whether removing it changes the meaning of the document; if it does, give `--meaning-changed`. When the handling adds or re-points a dependency, also ask whether the body still holds under the new dependency; if it does, give `--reviewed` ("When you change dependencies" in "Shared conventions"). Decide both before showing the preview in step 3. When the handling is to keep ("Keep as history", "keep", "Leave as it is"), ask for the reason in the user's words. When the user leaves the decision to you, show the recommended wording of the reason and get approval. Even after the handling is decided, do not write yet. Show the diffs in step 3.

### Deadlocks (`dependency-deadlock`)

- `message` names the documents waiting for each other and their keys. `blocks` means that the document pointed to cannot start until the document pointing to it is finished.
- When one document points to the same document with both `depends_on` and `blocks`, it is often a mistake. Ask which is the actual order, and suggest removing the other.
- When two or more documents wait for each other, work out from the body and `state` which dependency does not match the actual order of work, and recommend which dependency to remove. If part of the work can start first, also suggest splitting the document.
- Even if one side's `state` is already a "finished" value, so that nothing actually waits, the contradiction in the dependencies remains. Recommend resolving it.

### Cycles (`dependency-cycle`)

- Documents point to each other with the review chain keys (`depends_on`, `derived_from`, `satisfies`) or with `supersedes`.
- Removing any one dependency resolves it. Suggest which one to remove based on the upstream and downstream relationship (from requirements to decisions, from decisions to tasks).

### Dependencies on deprecated documents (`deprecated-target`)

| Handling | When it fits | Change |
|---|---|---|
| Re-point | The dependency is still needed under the replacing document (`replacedBy`) | Change the key's value to the path of the `replacedBy` document. If the same key already has that document, only remove the entry for the deprecated document |
| Remove | It has nothing to do with the replacing document | Delete it from the key. If the key becomes empty, delete the whole key |
| Keep as history | You want to keep pointing to the deprecated document | Do not change the dependency. Record it with `health --keep` |

- When `message` contains a sentence starting with "This document replaces it", this document itself replaces the deprecated document. There is nothing to re-point to, so ask only whether to remove it or keep it as history.
- If `replacedBy` has several entries, ask which one to re-point to. If it is empty, ask the user where to re-point.
- Even when the dependent's `state` is a final value (such as `done`), do not decide the handling from that alone. Ask the user whether the work was redone under the replacing document, and whether the document will still be referred to. If either is so, suggest re-pointing. If neither is, and only what the finished work assumed is to be kept, suggest keeping it as history.
- For a re-pointed document, ask the user before writing whether the body still holds under the new target ("Rules").

### Redundant dependencies (`redundant-dependency`)

- If `via` is empty, the same document is written twice under the same key. Remove the duplicate entry. It cannot be recorded with `health --keep`. Do not use `link --remove`: it removes every entry for that target. Leave only the first entry with `adaptrace link <document> --dedupe <key>=<dependency> --by human:<ID>` (ADR-113). The message of `health` shows this command. The targets do not change, so `link` only updates `modified` and `content_sha256`. As with any other `link`, run it without `--write` to show the diff, and write with `--write` after approval
- If `via` has entries, the target can also be reached through a longer path with the same key. Removing the dependency does not change which documents `impact` reaches when the target changes. However, `stale` compares only with direct targets. After removing it, when the target changes, `stale` first shows the document in the middle of the path as old, and shows this document only after that one is reviewed. Explain this difference to the user.
- If the body refers directly to the content of that target, suggest keeping the dependency to make the direct relationship explicit. If not, suggest removing it. If it is kept, record it with `health --keep`.

### Orphans (`orphan`)

| Handling | When it fits | Change |
|---|---|---|
| Add a dependency | The body or the user's explanation shows a related document | Point to the related document with a suitable key |
| Deprecate | It is no longer needed | Add `status: deprecated` with `adaptrace set` (`--set status=deprecated`). Do not change `state`. If `state` is an "in progress" value, confirm that the work may stop |
| Leave as it is | An independent document that depends on no other document (such as a project-wide policy) | Do not change the document. Record it with `health --keep` |

- Record a stop with `status: deprecated`, not with a `state` value (such as `cancelled`). `state` stays as the progress at the time of deprecation. `list` leaves out `deprecated` documents by default, so it is not shown as in progress. The values of `state` are decided per project, and no value for stopping is defined. With `status: deprecated`, `board`, `list`, `impact` and `stale` treat the document as stopped.
- Do not change the deprecated document's own dependencies (`depends_on` and the like), because they record what the document was for.
- Tasks with `status: deprecated` are not shown in `board`. If the task has a person in charge (`owner`), say in the report that the user should tell them. The agent does not contact them.
- Find candidate dependencies by reading the bodies of documents that seem related. When there are many documents, narrow them down by the types and display names in `nodes` of `adaptrace graph --format json`. Show the basis with each candidate.
- Write the key in the dependent document. If the orphan is downstream (a task, a risk and so on), write it in the orphan. If it is upstream (a requirement, a decision, minutes and so on), write it in the downstream document that depends on it.
- Choosing the key: use `derived_from` if the document was derived from a decision, risk or similar document; `satisfies` if it satisfies a requirement; `depends_on` if it assumes another document's completion or content.

### Other warnings

- `missing-generated`: there is no last update. Do not write a date and time by guessing. In a bundle not migrated yet (no `adaptrace.yml`, or an older `format`), point the user to `adaptrace migrate --write`, which takes the dates and hashes from the git history. To tell whether it is migrated, follow "The version of Adaptrace" in "Shared conventions". If the migration refuses, show the user the message. After the migration, show the advice in the message.
- `stale-generated`: the content (the body, `title`, dependency keys, `sources`) was changed, but neither `generated` nor `verified` was changed. Ask the user whether the meaning was changed. A warning where only the body changed (`body`) is recorded with `adaptrace review <document> --by human:<ID>`: give `--meaning-changed` if the meaning was changed, and leave it out for a wording fix. Without `--because`, `review` settles every review request of the document: for a document with requests, name with `--because` only the documents of the requests the user judged, If no request was judged and only the wording was fixed, give `--keep-requests`; the requests stay. If no request was judged and the meaning was changed, do not use `review`; record it with `adaptrace stamp`, and the requests stay. `review` refuses a warning where the frontmatter changed (`frontmatter`): undo a frontmatter changed by hand and redo it with `set` or `link` ("When the CLI refuses" in the shared conventions). When the user decides to keep the hand edit, record it with `adaptrace stamp`. `stamp` writes `generated`, so the downstream documents become review targets even when only the wording was changed or dependencies were only removed. Tell the user so. Check what changed from the message. The warning names the side that changed (`frontmatter` or `body`). If there is git history, check the changes with `git log -p -- <bundle>/<document>`. Check changes not committed with `git diff HEAD -- <bundle>/<document>`. For warnings where you cannot check what changed, do not suggest `verified`; report them as needing review.
- `missing-content-hash`: a document without `content_sha256`, so missed updates cannot be checked. It fails `--strict`. Do not change documents. Show the advice in the message of `validate`. Use `adaptrace migrate <document> --by` only for documents the user checked are as their records say.
- `unknown-hash-method`: a record a later version wrote. Do not change documents. Point the user to updating Adaptrace.
- For warnings not listed above, show `message` and suggest a fix as a diff.

## 3. Fix

1. Show the diffs of the items whose handling was decided, per document, and write them after approval. Even if the handling was decided in "2. Decide how to handle each item", get approval for the diff separately. Do not add keys that are not in the approved diff.
2. Change only the decided keys. Do not change `generated` (except for `stale-generated` in "Other warnings"). Change dependency keys with `link`, and other keys such as `status` with `set`. Do not write the frontmatter by hand.
3. Record an item decided to be kept with `adaptrace health --keep <document>:<code>=<kind>:/<to> --reason <reason> --by human:<ID>`. For `orphan`, give only `<document>:orphan`. `<document>`, `<code>`, `<kind>` and `<to>` are `file`, `code`, `kind` and `to` in the JSON of `health` from step 1. Add a leading `/` to `to`. One run records one item. Show the diff of a run without `--write` together with the other diffs, and run it with `--write` after approval. Only `health_kept` and `modified` are written, and no dependent is to be reviewed.
4. Remove a record of `unmatched-kept`, after approval to remove it, with `adaptrace health --unkeep <document>:<code>=<kind>:/<to> --by human:<ID> --write`. `message` shows how to name it. Do not give `--reason`.
5. Do not change `index.md` when tidying dependencies. Even if you deprecate a document, keep its link. In `log.md`, only add lines. Do not change existing lines.

## 4. Record and report

1. As in step 1, run `adaptrace validate --format json`, `adaptrace health --format json` and `adaptrace stale --format json`. Compare with the results you kept in step 1. If there are items that were not there in step 1, explain the cause and show a diff that fixes them. Documents that newly appear in `stale` are documents `link` wrote a review request for and the like, and they need review.
2. Ask whether to record this in `log.md`, showing the diff of the line to add. Show the line to add as the preview of `adaptrace log` with the label `Update`, and write it with `--write` after approval ("`log.md`" in "Shared conventions"). After writing, run `adaptrace validate`.
3. After the user answers, report the following together. Report in the conversation, not in a file. Make this report your last reply of the task.
   - For each category, the items fixed and the items recorded as kept.
   - That the items recorded as kept are shown apart under "Kept:", with the reason, the next time `health` runs. Items left as they are without a record are shown again as before.
   - The documents that need review: documents whose target was re-pointed or that got a new dependency, without `--reviewed` (other than `status: draft` documents). They have a review request, so `stale` shows them until they are reviewed. The review can be done with the skill `adaptrace-review`
   - Documents whose redundant dependency was removed: when the target changes, `stale` first shows the document in the middle of the path.
   - The categories not yet handled, and the number of items in each.
   - If a deprecated task has a person in charge (`owner`), that they should be told it was stopped.
