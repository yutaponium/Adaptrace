# adaptrace-change-decision (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-change-decision/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill records the decision to approve, reject or defer change requests in an Adaptrace bundle. It sets the change request's `state` to a value for the decision, and writes in the body the date of the decision, who decided and the reason. Before recording, it checks the undecided change requests whose impact ranges overlap, and reports them with the steps that follow the record. Use it when the user says "We approved CR-002", "Record the decision on the change request", or "Record the results of the change control meeting". People make the decision; this skill records it. It writes only after the user approves the diff.

## adaptrace-change-decision

Record the decision on change requests (approve, reject, defer) in the change request documents of the bundle (`.adaptrace/` by default).
You can record the decisions on several change requests in one session.
This skill does not review an approved change request (from adding `derived_from` to the starting documents to marking it implemented). Do that with the skill `adaptrace-review`.
The steps fall between "3. Take in a change request" and "4. Once approved, update from upstream" in the Adaptrace guide [Updating PMBOK documents for a change request](../guide/pmbok.en.md) (`docs/guide/pmbok.md`).
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## The common path

The most common case is recording one change request approved at a meeting.

1. Check how to run Adaptrace, where the bundle is, and the version of Adaptrace. Get the list of change requests with `validate` and `list`, and get today's date (step 0)
2. Identify the change request and read its body. Ask together about whichever of the result, the date of the decision, the meeting or the person who decided, and the reason are missing (steps 1.1 to 1.3)
3. Decide the `state` value for approval, matching the existing values. Also decide the settled values to pass to `conflicts` (step 2)
4. Before writing any document, note the overlaps with `conflicts`. Check with `backlinks` in `graph` that no review has started, and check that `changes` is there (step 3)
5. Write the new body to a `.body`, show the `set` preview and the "Decision" heading, and get approval. After approval, run `set` with `--write`, then write the body and `generated` with `stamp --body-file` (step 4)
6. Ask whether to record this in `log.md`, and run `validate` (step 5)
7. Report the decision and the `state` value. Tell the user that the review of the approved change request can go on with the skill `adaptrace-review` (step 6)

This is a guide to the steps, not a rule of its own. When it differs from the steps, follow the steps.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff and get approval (Adaptrace design principle 6).
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it. Do not put choices in the diff; write only what is decided.
- **Do not approve, reject or defer a change request yourself.** Record only the decisions the user tells you. Do not change a change request whose decision you have not been told.
- **Do not write the reason, the date or who decided by guessing.** If you do not know, ask. If the user answers that they do not know, leave that item out and tell them to write it later. Do not write negatives (such as "there are no conditions"). Do not write items the user answered "none" to in your confirming questions either.
- In a change request document, change only `state`, `generated`, `modified`, and the "判断" (decision) heading you add at the end of the body. Change `state` and `status` with `adaptrace set`, and write the body and `generated` with `adaptrace stamp --body-file` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). For a rejection, set `status` to `deprecated`. When approving a change request with `status: draft`, ask the user whether to remove `status` (step 4). When you re-decide a rejected change request, remove `status` or set it back to `draft` (step 4). Do not change `received_at`, `changes`, `requested_by`, or the body as received.
- Do not change other documents (requirements, decisions, tasks, other change requests, `index.md` and so on). Do not create new documents either. The skill `adaptrace-review` adds `derived_from` to the starting documents. If you think a change is needed, write it in the report (for example, when `index.md` lists the states of the change requests).
- People contact the requester. If the user wants, show a draft message in the conversation. Do not write the draft in the bundle.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace progress change-requests/cr-011-csv-export.md` |
| A link in the body | Relative path from that document | `[Change control meeting on November 26](../meetings/2026-11-26.md)` |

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
  - If `found` is `true`, `config` is `missing` and there are `candidates`, the location given may be wrong (a parent of the bundle, a directory inside it, and so on). Before pointing to the migration, show the candidates and confirm the location of the bundle with the user, even when there is only one candidate. If it changes to a candidate, give `--bundle <directory>` to every command from then on, and run `info` again. If the user keeps the location given, go on to the next item
  - If `found` is `true` and `config` is `missing` or `older`, the bundle is not migrated yet. Write nothing, point the user to migrating the whole bundle with the command in `migrate`, and once it is migrated, run `info` again before starting the work. `migrate` refuses a bundle not migrated yet that has changes not committed. If the user does not migrate it, stop the work
  - If `config` is `newer`, the bundle was written by a later version of Adaptrace: tell the user to update Adaptrace and stop the work
  - If `config` is `invalid`, show the user `message`, have them fix `adaptrace.yml` by hand, and run it again
  - For today's date, use `today` ("`log.md`")
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand: change them with `adaptrace link`. Before showing the user a change of dependencies, read "When you change dependencies" in `reference.md` and follow it. Read it first also when the target does not exist yet and you show the diff by hand, as the `link` preview cannot run. Give the dependency keys of a document made with `new` with `--set` of `new`
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID>`. Before showing the user the record of a review, read "When you record a review" in `reference.md` and follow it. Read it first also when the `review` preview cannot run until an earlier operation is written, and you show the command and the record in words
- **When the CLI refuses** (ADR-072, ADR-088, ADR-107): when a command that writes, or its preview, ends with exit code 1 or 2, read "When the CLI refuses" in `reference.md` before dealing with it, and follow it. Do not judge by the wording of the English message
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand, even when the order differs from existing documents. The order of frontmatter keys has no meaning. `new` orders the keys as `type`, `title`, then the `--set` keys. Give the `--set` options in the order of existing documents. If there is no example, follow the order in this skill's examples. Repeating `--set` for a key makes a list; one gives a single value (`tags` and `participants` become lists). For a key added by hand after the document is created (a source with a `resource`, for example), follow the order in existing documents. Leave the form `set` writes as it is
- **`log.md`**: add a line to `log.md` with `adaptrace log --label <label> --message '<description>' --format json` (ADR-116). The CLI places the date heading and the line and decides today's date, so do not write it by hand. First run it without `--write` to show the line to add, and run it with `--write` after approval. Put the value of `--message` in single quotes (`'`): the description may hold `` ` `` or `$`, which the shell replaces inside double quotes. Write a `'` in the description as `'\''`. Once the time zone is confirmed with the user in this run, in step 0 or when `today` or `log` refused, give the same `--timezone` to every later `today` and `log`, the run with `--write` included, without asking again. If `duplicate` in the output is `true`, the same line is already there and nothing was written. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. A document named in the description is a link with a bundle absolute path (`[ADR-001](/decisions/adr-001.md)`). A piece of work is the whole of one run of the skill. Write one line of `Creation` if you created documents, and one line of `Update` if you updated documents, naming the documents in the description. `log.md` has no frontmatter, so it needs no record such as `stamp`. For today's date used in other ways, such as judging due dates, use `bundle.today` of the `info` run in "The version of Adaptrace" (ADR-114, ADR-115). If it is `null`, decide it by `date` in the output of `adaptrace today --format json`. Do not take it from the `date` command, nor from a date the CLI wrote in `Z` (UTC). If `log` or `today` refuses with `no-timezone` as the `code` in `refused`, confirm the user's time zone as an "Area/Location" name (such as `Asia/Tokyo`) and run it again with `--timezone <name>`. If the user answers with an abbreviation or an offset such as `JST` or `+09:00`, do not turn it into a name yourself: show the names that fit and let them choose, as regions with the same offset differ in daylight saving time
- **Report**: in the final report, list the files written, and say that nothing is committed. Commit and push only when the user asks
- **Unit of approval**: the preview of `new` for a new document, and the preview of `review` or `stamp` with `--body-file` for a change of the body of an existing document, show the body too. Get approval once on that output. Show the operations on one document (the `link` preview, and the preview of the body and the record) together, and get approval once. Some previews cannot run until an earlier operation is written (`review --body-file` after `link`, for example). Show such a preview with the earlier one, as the command to run, the content of the `.body`, and what it records (`generated` or `verified`, and the requests settled). Run it after the earlier operation is written; if it matches what was approved apart from the dates, `content_sha256` and `dependency_versions`, run it with `--write` without asking again. If not, show the preview and get approval again. Dates (`at`) that differ between the preview and the write are not a difference. Previews also need `--by`, so settle the ID of the person who decides before showing the first diff

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is not there, ask the user. If it is somewhere else, add `--bundle <directory>` to every command from here on
   - Check the version, the location of the bundle and its migration with `adaptrace info`, as "The version of Adaptrace" in "Shared conventions" says. Run `info` again when the location changes, and when `init` created the bundle or `migrate` migrated it. When the bundle is not found and `info` has `candidates`, show them and confirm before anything else this step says to do (asking the user, creating one with `init`, pointing to the adoption, and so on)
3. Check the current state
   - `adaptrace validate`: note the errors and warnings that exist before recording the decisions
   - `adaptrace list --format json --columns type,state`: the list of documents. Check here the type names for change requests and minutes (`Change Request`, `Meeting` and so on). `list` leaves out documents with `status: deprecated`. If no change request type is found, run the same command with `--status deprecated`, and check the type name of the rejected change requests
   - `adaptrace list --type "<change request type>" --format json --columns state,requested_by,received_at,changes`: the list of change requests
   - A rejected change request has `status: deprecated`, so it is not in the list above. Also get the list of deprecated change requests with the same command and `--status deprecated`. It also holds change requests replaced with `supersede`. A replaced one has an entry whose `kind` is `supersedes` in the `backlinks` of `adaptrace graph --format json`. Of the rest, treat as rejected only those whose `state` is clearly a rejection by its name (`rejected`, `declined`, `却下` and so on). The others (such as one made deprecated while `submitted`) were stopped, by the skill `adaptrace-health` for example; do not count their values as rejection values. If asked to judge a stopped change request, do not record it with this skill, since the user has to decide first whether to undo the stopping. Tell the user so. If unsure, ask the user. Use their `state` values (the values the bundle uses for rejection) in step 2 too. Look there for a change request to judge again as well
4. Decide today's date as in "`log.md`" in "Shared conventions": use `bundle.today` of `info`, and run `adaptrace today` only when it is `null`. When there is no `timezone` and you confirm it with the user, you may show the names that fit an offset other than `Z` in the bundle's times. Times in `Z` were written by the CLI in a bundle without `timezone`, so do not go by them. You may say that adding `timezone` to `adaptrace.yml` makes this confirmation unnecessary from then on. Use it to fill in a missing year and for the heading in `log.md`. Do not use it for `--at` of the commands

## 1. Confirm the decisions

1. Identify the change requests whose decisions you record. If the user named them by number or title, find their paths in the list from step 0. If you cannot find one, ask instead of guessing
2. Read the body of each change request
3. For each change request, confirm the following. If the user's request already says it, use it without asking. Ask about the missing items together. If you do not know the `state` values of step 2 or the ID for `generated.by` of step 4, you may put them in the same question
   - The result: approve, reject or defer. For an approval with conditions, the conditions
   - The date of the decision. If the year is left out, fill in the year of today's date. If the filled-in date is later than today, use the previous year. Tell the user you filled it in and get confirmation
   - The name of the meeting that decided, or who decided. You may write the people the user names (such as the chair). Write a person with the name the user used. Follow the existing "判断" headings for how the meeting is called
   - The reason
   - For a deferral, when or on what condition it is reconsidered
4. Check whether the minutes of the meeting are in the bundle. Look for a document of the minutes type (`Meeting` and so on) in the list from step 0, and match it by date and title. If there is no minutes type or no matching document, do not write a link to the minutes. This skill does not create minutes
5. If a change request's `state` already has a value for a settled decision (approved, rejected and so on), confirm that the decision changes. Even then, do not remove the earlier "判断" heading. Add a new "判断" heading below it

## 2. Decide the `state` values

Each project decides the list of `state` values. There is no configuration file that sets them. This skill does not fix the values either.

1. In the list from step 0, check the `state` values used by the existing change requests, including those of the rejected change requests listed with `--status deprecated`. Sort each value into settled (approved, rejected, deferred, implemented and so on) or undecided (submitted, under review and so on). Ask the user about values whose names do not tell
2. Decide the value for each decision
   - If the existing values include one for approval, rejection or deferral, use it (example: if `declined` is used for rejection, do not use `rejected`)
   - If there is no such value, recommend `approved` (approval), `rejected` (rejection) and `deferred` (deferral), and get the user's confirmation. They are the default values that `conflicts` treats as settled. Even when the user asked you to follow the existing values and there is no such value, recommend these three and get confirmation. The existing values and the recommended values may be mixed
3. Once the values are decided, decide the list of settled values to pass to `conflicts`. The defaults of `conflicts` are `approved`, `accepted`, `rejected`, `deferred`, `implemented`, `closed` and `done`. The list is the defaults, minus the values you sorted as undecided in step 2.1, plus the existing settled values and the values decided this time. If the list differs from the defaults, add `--settled <value,...>` to `conflicts` in step 3. `--settled` replaces the defaults, so list every value in the list

## 3. Before writing, check overlaps and the review status

Run the following **before writing any document**. A change request whose decision is recorded gets a settled value and drops out of `conflicts`. Only for a rejected change request judged again, overlaps can be checked only after writing (1 below). Tell the user so before getting approval of the diff in step 4.

1. `adaptrace conflicts --format json` (with the `--settled` decided in step 2.3): from `pairs`, take the pairs that include a change request you decide this time. Each pair has `a`, `b`, `sharedTargets` (the starting documents both point to with `changes`) and `overlap` (the documents in both impact ranges). If the other request is not one you decide this time, it stays undecided after the decision. Note the pair, `sharedTargets` and `overlap`
   - When you re-decide change requests that already have settled values (except rejected ones with `status: deprecated`; see the next item), run `conflicts` again with a `--settled` that leaves out the current values of all the requests you re-decide. With a settled value, a request is not a subject of `conflicts`. From that result, take the pairs that include a request you re-decide. If the other side is not decided this time and its `state` is in the list of step 2.3, it is already settled, so do not use that pair
   - When you re-decide a rejected change request (`status: deprecated`) as approved or deferred, `conflicts` leaves out deprecated documents, so its overlaps cannot be checked now. After removing `status` or setting it back to `draft` and writing in step 4, run `conflicts` again. For this run, leave the new values (the approved or deferred values) of every change request decided this time out of the `--settled` above, since with a settled value they are not subjects of `conflicts`. From that result, take the pairs that include it. As above, if the other side is not decided this time and its `state` is in the list of step 2.3, it is already settled, so do not use that pair. Report the remaining pairs in step 6
2. In `backlinks` of `adaptrace graph --format json`, look at the key of each change request's path. If there is an item whose `kind` is a review-chain key (`derived_from`, `depends_on`, `satisfies`), from any document, it counts. If there are any, the review has already started. Do not change the body or `generated` of that change request in step 4. If you re-decide that change request as rejected or deferred, note the documents that point to it with `derived_from`, and report them in step 6
3. For each change request you approve, check that it has `changes`. Without `changes` there is no starting document, and the review cannot start with `adaptrace-review`; write that in the report. If `changes` points to a document that does not exist, `validate` in step 0 already shows it as an error. The values of `changes` start with `/`. Remove the leading `/` when you pass them to a command

## 4. Update the change request documents

For each change request, show the diff and get approval before writing. Show the diff of the frontmatter as the output of running `adaptrace set <change request> --set state=<value> --by human:<ID>` without `--write`. When `status` changes, add `--set status=<value>`; to remove it, add `--unset status`. `by` is the same person as in the `generated` item below. Write the whole body, the current body with the "判断" heading added at the end, to `.adaptrace/<change request path>.body` beside the change request (example: `.adaptrace/change-requests/csv-export.md.body`). Do not write a frontmatter. `stamp --body-file` writes the body and `generated` after `set` (the `generated` item below). Make the `.body` by taking the current body from the file as it is; do not retype it. The preview of `stamp` can also run before `set`. At approval, show the output of `stamp --body-file` without `--write` together with the `set` preview, and check in it that the only change to the body is the added "判断" heading ("Unit of approval" in "Shared conventions"). After approval, run `set` with `--write`, run the preview of `stamp` again and compare it with what was approved, then run it with `--write`, in this order, so that what is written matches the preview of `set`.

- Set `state` to the value decided in step 2
- For a rejection, set `status` to `deprecated` (ADR-063). A rejected change request is no longer valid. Write it with `--set status=deprecated` of `set`. Commands such as `coverage` leave out deprecated documents. Keep the rejected value in `state` as the record of the decision. A deferral is decided later, so do not make it deprecated
- When rejecting a change request with `status: draft`, write one sentence, in the body's language, saying it was `status: draft` before the rejection. Always include the text `status: draft`. This is so it can be restored when re-decided. Write it in the "判断" heading; for a change request whose body is not changed (below), write it in the `log.md` line of step 5
- When approving a change request with `status: draft`, ask the user whether to remove the `status` key. Do not write `stable`. `draft` means a document not approved, so keeping it on an approved change request makes the record contradict itself
- To judge a rejected change request (`status: deprecated`) again as approved or deferred, remove the `status` key. Do not write `stable`. But if the "判断" heading or the `log.md` line of the last rejection records that it was `status: draft` before that rejection, do as follows
  - When re-deciding it as deferred, set it back to `status: draft`
  - When re-deciding it as approved, ask the user whether to remove `status`, as for approving a change request with `status: draft` above. If not removed, set it back to `status: draft`
- Add a "判断" (decision) heading at the end of the body. Write the heading in the language of the body (`Decision` for an English body). Write only what you confirmed in step 1. Leave out items you do not know
  - In the first sentence, write when, who and what was decided
  - Write the reason. For an approval with conditions, write the conditions. For a deferral, write when or on what condition it is reconsidered
  - If the minutes of the meeting are a document, link to it from the body with a relative path. Do not make it a dependency such as `derived_from`
- After writing `set`, run `adaptrace stamp <change request> --body-file .adaptrace/<change request path>.body --by human:<ID>` without `--write`, compare it with what was approved, then run it with `--write`. It writes the body and `generated` at once, and removes the `.body`. `--body-file` takes one document, so run it for each change request. Set `by` to the user who asked you to record the decision with this skill (`human:<ID>`). Do so even if someone else, such as the chair, made the decision, because the record writes down the decision the user told you. Follow the existing documents for how the ID is written. If you do not know it, ask. You may overwrite `by` from when the request was taken in; the time it was taken in stays in `received_at`
- For a change request that already had documents pointing to it with a review-chain key in step 3.2, change only `state`, and `status` for a rejection, a re-decision or approving a request with `status: draft`. Do not change the body or `generated`. Do not use `stamp`; change them with `set` alone. `set` writes only `modified`. If the change request's `generated` gets newer, the reviewed starting documents show as out of date. Write the decision in `log.md` in step 5
- Do not change `received_at`, `changes`, `requested_by`, other keys, or the body as received

```markdown
---
type: Change Request
title: 検索結果をCSVで出力できるようにする
state: approved
requested_by: /stakeholders/sales.md
received_at: 2026-11-10T09:30:00+09:00
changes: /requirements/req-7-report.md
generated: { by: human:sato, at: 2026-11-10T09:30:00+09:00 }
content_sha256: { frontmatter: "v1:…", body: "v1:…" }
---

# 検索結果をCSVで出力できるようにする

(The body as received. Do not change it.)

## 判断

2026-11-26の変更管理の会議（議長：田中）で、承認した。営業部門からの要望が多く、出力の機能は既存の帳票の仕組みで作れるため。
```

- The `state` in the example is the value after `set` changes it. The `generated` in the example is still as it was when the request was taken in. The `content_sha256` values, `created` and `modified` are left out. When written with `stamp --body-file`, `generated` becomes the time of writing and the user who asked for the record, and `modified` is updated too

## 5. Record

1. Ask whether to record this in `log.md`. You may ask together with the diffs of step 4. If you did not change the body of a change request in step 4, always record its decision in `log.md`, because `log.md` is the only record of that decision. In that case too, show the diff and get approval
2. If you record it, use the label `Update` and write one line with `adaptrace log` ("`log.md`" in "Shared conventions"). In the description, write the meeting, its date and the decision on each change request. Follow the existing lines, not the example below, for how numbers are written (such as spaces around them) (example: "Recorded the decisions of the change control meeting on November 26: approved cr-011, rejected cr-012"). For a change request whose body you did not change in step 4, write the reason here too
3. If you re-decided a rejected change request as approved or deferred, run `conflicts` again by the rule of step 3.1, and note the pairs that include it. Report them in step 6
4. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show a diff that fixes them. Do not undo what you wrote while you wait for approval of the fix. `validate` does not check the `state` values or the content of the "判断" heading; those are as confirmed in the diffs of step 4

## 6. Report

Report the following together. Report in the conversation, not in a file.

- The decision on each change request and the `state` value written
- Approved change requests
  - The review can proceed with the skill `adaptrace-review`. It starts by adding `derived_from` to the starting documents (the documents `changes` points to)
  - As a guide to the review order, you may show the order list of `adaptrace impact <starting document> --order review` for each starting document. The list does not include the starting document itself; it starts from the document to review after it. At this point, its last line usually says "0 documents to review". That is because the starting documents are not updated yet; it does not mean no review is needed. If it is 0, do not show that line. If it is not 0, some documents are already older than the starting document; show the count and the documents
  - A change request without `changes` needs its starting documents decided before the review starts
- The change requests noted in step 3.1 that stay undecided after the decision. If one overlapped several change requests decided this time, report on each of them
  - If one overlapped an approved change request: the approval changes the overlapping documents, so that change request needs its estimate and judgment redone
  - If one overlapped a rejected change request: that overlap no longer needs attention
  - If one overlapped a deferred change request: it drops out of the overlap check for now, but when the deferred change request is reconsidered, check the overlap again
- Pairs of change requests decided this time
  - Two approved change requests: both change the same documents. The review needs to apply both changes together
  - An approved and a deferred change request: when the deferred change request is reconsidered, the documents that overlapped (the starting documents for `sharedTargets`, or the documents in the impact range if only `overlap`) will already have been changed by the approval
  - A pair with a rejected change request: need not be reported
- When you re-decided a rejected change request: the pairs that include it, noted in step 5.3
- A change request approved but still with `status: draft`. Tell the user that the approval and `draft`, which means a document not approved, contradict each other
- That a rejected change request now has `status: deprecated`, so it no longer appears in the default `adaptrace list`. Links such as those in `change-requests/index.md` may stay
- Any change request found in step 0 whose `state` is a rejected value but has no `status: deprecated` (one not judged this time). Do not change it now; the user decides whether to add it
- When you re-decided a change request whose review had started as rejected or deferred: the documents noted in step 3.2 that point to it with `derived_from`. People decide whether to undo the changes applied. For a rejection, the change request becomes deprecated, so `adaptrace health` shows `deprecated-target` for these documents. People also decide whether to keep or remove the links
- People contact the requesters (`requested_by`) of the rejected or deferred change requests. If the user wants, show a draft message in the conversation
- Errors and warnings from `validate` that increased since step 0
