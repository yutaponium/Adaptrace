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

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff and get approval (Adaptrace design principle 6).
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it. Do not put choices in the diff; write only what is decided.
- **Do not approve, reject or defer a change request yourself.** Record only the decisions the user tells you. Do not change a change request whose decision you have not been told.
- **Do not write the reason, the date or who decided by guessing.** If you do not know, ask. If the user answers that they do not know, leave that item out and tell them to write it later. Do not write negatives (such as "there are no conditions"). Do not write items the user answered "none" to in your confirming questions either.
- In a change request document, change only `state`, `generated`, `modified`, and the "判断" (decision) heading you add at the end of the body. Change `state` and `status` with `adaptrace set`, and write `generated` with `adaptrace stamp` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). For a rejection, set `status` to `deprecated`. When approving a change request with `status: draft`, ask the user whether to remove `status` (step 4). When you re-decide a rejected change request, remove `status` or set it back to `draft` (step 4). Do not change `received_at`, `changes`, `requested_by`, or the body as received.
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

Rules shared by the Adaptrace skills.

- **How to write commands**: in this skill, `adaptrace` stands for the way to run Adaptrace decided in step 0. When you run it, replace `adaptrace` with that command and write it out in full every time (example: `bun ~/tools/adaptrace/src/cli.ts validate`). Run one command at a time. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`: some environments reject them or ask for approval. When a command fails, the tool result shows the exit code. Read files with a file-reading tool (such as Read), not the shell. Run commands at the root of the repository you are working in, because the default bundle location and the paths you pass are relative to the root
- **Where the Adaptrace specification and guides are**: they are in the Adaptrace repository, not in the repository you are working in. Look in this order
  1. If Adaptrace runs as `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`
  2. If the `adaptrace` command was installed with `bun add -g`, they are in `~/.bun/install/global/node_modules/adaptrace/docs/` by Bun's default
  3. If you installed this skill as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`)
  4. If none of these exists or you cannot read them, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If you cannot read that either, ask the user instead of guessing
  - When you are unsure about the rules for types, keys or `state` values, read the specification before writing a document
- **`generated.by`**: if the skill's steps have a rule for `by`, follow it (for example, a review record names the person who made the call). Otherwise, a document written by an agent uses `<agent>/<model ID>` (example: `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use only `<agent>` (example: `claude-code`). If the user wants their own name, use `human:<ID>`
- **Dates and times**: write dates and times such as `generated.at` in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives one. Without `--at`, the CLI writes UTC (`Z`); that is a correct form, so do not rewrite it
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): in an existing document, only the body is written by hand. The frontmatter is changed with commands. The commands write `generated` and `verified` with the hash of the content (`sha256`), and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. Written by hand, a record has no hash or an old one, and `validate` keeps reporting `stale-generated`
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set <key>=<value> --unset <key> --by <by> --at <datetime>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - For `sources`, give `--set sources=<title>` once for each source. It replaces the whole list, and a source with the same title keeps its `resource` and the like. Only a new source with a `resource` or `url` is written by hand and recorded with `stamp`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and `supersedes` with `adaptrace supersede`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`); `resource_sha256` is recorded with `review --files`
  - After changing the body of an existing document by hand, record it when you finish. Record a review with `adaptrace review`, as in "When you record a review" below. A change that is not a review (an addition to the body in the skill's steps, for example) is recorded with `adaptrace stamp <document>... --by <by> --at <datetime> --write`, which writes `generated`. Use the `by` and `at` the skill's steps decide for `generated`
  - When you create a new document by hand, write its frontmatter by hand too. Write `created: { by, at }` with the same values as the `--by` and `--at` you give `stamp`. Do not write `generated` or `modified`. Then run `stamp`, which writes `generated` with the hash and `modified`. A `generated` written by hand has no hash, and `stamp` refuses the document in the entry check. When the skill's steps write `generated` by hand to keep the original time, follow those steps
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link`, `review` and `settle`, write the records themselves. If you then change the body by hand, record it as above
  - If `stamp`, `set`, `link` or `review` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`; it writes the current time. But if the skill's steps say not to drop `--at`, follow them
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change. It also shows for errors that were there already. Check that document's errors with `adaptrace validate`; if they were there already, fix them first. If not, the change removes a target or makes a cycle: review the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. Change the keys outside the content with `set`. For a record of a review, use `review`
  - If `set` refuses with `nothing to change`, the values given are the same as the current ones. Check the keys and values to change
  - If a command refuses with a message ending in `edit it by hand`, the frontmatter has something the command cannot rewrite safely, such as a comment on a record's line or a quoted key. Show it to the user, have them fix it by hand, and run it again. Do not write `generated` or `verified` by hand even then
  - If it refuses with `--at <datetime> is in the future`, the datetime given to `--at` is later than now: check the datetime you took. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the right datetime with the user, show the fix as a diff, get approval, and run it again
  - `missing-content-hash` is a document whose record has no hash, so a change without a record cannot be checked. It fails `validate --strict`. For a document whose `generated` this skill wrote by hand in this run, and whose hashed content has not changed since, add the hash with `adaptrace migrate <document> --by <by> --write`. The time of `generated` does not change, and `modified` is updated to the current time. If the output of `migrate` lists a document under `Still not following the rules after this`, show the user its reason and advice. Treat a document written in an earlier run as an existing document. A document `adaptrace new` created has a hash. For a document whose original dates the skill's steps keep, follow those steps. Do not change existing documents: show the user the advice in the message of `validate`. Use the `adaptrace migrate <document> --by` it advises only for documents the user checked are as their records say. An agent does not vouch for documents it did not write. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write a `sha256` by hand
- **The version of Adaptrace**: if the lines `stamp <document>`, `set <document>`, `link <document>`, `review <document>` and `migrate [bundle]` are not all in the command list (`Commands:`) of `adaptrace --help`, tell the user to update Adaptrace and stop the work before writing any record. If there is a bundle, once its location is settled and before writing any document, run `adaptrace migrate --bundle <bundle> --format json` without `--write`. If `config` in the output is not `null`, the bundle is not migrated yet. Then write nothing, point the user to the migration of the whole bundle, and start the work once it is migrated. If the command refuses, do not guess the cause: show the user the message and stop the work
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff as the output of running it without `--write`; the `sha256` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`) and `sha256`. If they match, write without asking again; if not, show the preview and get approval again. When a target was created in the same work, or updated in it without `--at`, leave out `--at`, so the record is not earlier than the target's `generated.at`. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace review <document> --because <dependency added> --by human:<ID>`. Give `--meaning-changed` when the meaning of the body changed. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `review`: without `--because`, `review` would also settle the requests to be judged at approval. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. `link` writes `verified`. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. Removing can also be refused when other dependencies are newer than the document (`is older than` in "When the CLI refuses")
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID> --at <datetime>`. The command decides how to record it from the document's state: `verified` when no change was needed or only the wording was fixed, and `generated` with `--meaning-changed`. It settles the review requests (`review_requested`) in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. When the body was fixed, the preview cannot run until the approved body is written: get approval together with the body's diff. After writing the body, run the preview; if it matches what was approved apart from the dates and `sha256`, run it with `--write` without asking again
  - Give `--meaning-changed` only when the review changed the meaning of the body. The documents downstream then become due for review. Do not give it when no change was needed or only the wording was fixed
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, all requests are settled
  - To record a document with requests when none of them was judged, do not use `review`: without `--because`, it would settle the unjudged requests too. Record it with `stamp` when the meaning of the body changed, or with `stamp --verified` when it did not. The requests stay
  - When the files in `resource` and `sources` were reviewed too, give `--files`. It records the current SHA-256 of the files
  - Do not run it for a document the user says they cannot judge. Leave the requests and report it as needing review
  - `settle` and `stamp --verified` still work, but record reviews with `review`: the command decides how to record from the document's state (ADR-077). Use `settle` only when a message points to it
  - A `status: draft` document can be recorded too. `status` does not change: approval is a separate step, changing `status` with `set`
  - `review` does not refuse a body changed by hand without a record: it records it as a wording fix with `verified`, or with `generated` when `--meaning-changed` is given. Even for a document whose body this skill did not change, check its `stale-generated` with `adaptrace validate` first. The result of a run at the start of the work is enough: the documents written after it are recorded by this skill. If the body changed, show what changed, ask the user whether the meaning changed, and then decide on `--meaning-changed`
- **When the CLI refuses** (ADR-072): `review`, `stamp --verified`, `link` and `set` (when it changes `title` or `sources`) refuse when the record would also cover a change nobody reviewed. `stamp` without `--verified` does not check this, so record with it only after reading the changes of the dependencies. Follow the message, as below
  - `is older than <dependency>, which it depends on`: that dependency is newer than the document too. The record would also mark that dependency's change as reviewed. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency in the message, in addition to the `--ack` already given. If they cannot judge, do not run it; report the document as needing review
  - `has a review request without a hash`: there is an old review request, and what changed beside it cannot be told. Review the whole document, record it with the command the message names, and run it again
  - `stale-generated`, `its content changed after its latest record`, `its body changed after`, `its frontmatter changed after`, `its title, dependency keys or sources changed`: the content changed without a record. Ask the user what changed. Undo a frontmatter changed by hand, then change it with `set` or `link`. Record a body changed by hand with `review` or `stamp`, then run `set` or the other command again. Otherwise, record it with the command the message names, and run it again
  - `its latest record has no hash`, `its latest record is the legacy timestamp`, `has no by, or no at`, `a sha256 that is not valid`, `a review request that cannot be read`, `review_requested is not a list`: a record or a review request does not follow the rules of this version (the entry check, ADR-082). Do not change the document: show the user the advice in the message. Run `adaptrace migrate <document> --by` only when the message advises it and the user checked that the content is as its record says. Otherwise, the user reviews the whole document, and it is recorded with `adaptrace migrate <document> --reviewed --by <the user>`, with `--meaning-changed` when the meaning changed. Record it, then run the command again
  - `has no adaptrace.yml`, `adaptrace.yml has format … older than`, `the bundle is not migrated yet`: the bundle is not migrated to the data format of this version yet. `adaptrace migrate --write` on the whole bundle rewrites many documents, so the agent does not run it. Point the user to the migration, and run the command again after it
  - `newer than` (the `format` of `adaptrace.yml`), `a hash of a method a later version wrote`: a later version of Adaptrace wrote the bundle or the document. Do not change the documents or `adaptrace.yml`: tell the user to update Adaptrace
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the place to the user and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them and run it again
  - `is a draft`: for `link`, run it again without `--reviewed`
  - `has no record of its content (generated)`: `review` writes no `verified` in a document without a record. If the meaning of the body changed, run it again with `--meaning-changed`. If not, write `generated` with `stamp` first, then run it again without `--meaning-changed`. Choose `--at` as in the steps of the skill `adaptrace-review`
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. For a key written by hand, if existing documents write it as a list, use a list even for one value; leave the form `set` writes as it is
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is not there, ask the user. If it is somewhere else, add `--bundle <directory>` to every command from here on
3. Check the current state
   - `adaptrace validate`: note the errors and warnings that exist before recording the decisions
   - `adaptrace list --format json --columns type,state`: the list of documents. Check here the type names for change requests and minutes (`Change Request`, `Meeting` and so on). `list` leaves out documents with `status: deprecated`. If no change request type is found, run the same command with `--status deprecated`, and check the type name of the rejected change requests
   - `adaptrace list --type "<change request type>" --format json --columns state,requested_by,received_at,changes`: the list of change requests
   - A rejected change request has `status: deprecated`, so it is not in the list above. Also get the list of deprecated change requests with the same command and `--status deprecated`. It also holds change requests replaced with `supersede`. A replaced one has an entry whose `kind` is `supersedes` in the `backlinks` of `adaptrace graph --format json`. Of the rest, treat as rejected only those whose `state` is clearly a rejection by its name (`rejected`, `declined`, `却下` and so on). The others (such as one made deprecated while `submitted`) were stopped, by the skill `adaptrace-health` for example; do not count their values as rejection values. If asked to judge a stopped change request, do not record it with this skill, since the user has to decide first whether to undo the stopping. Tell the user so. If unsure, ask the user. Use their `state` values (the values the bundle uses for rejection) in step 2 too. Look there for a change request to judge again as well
4. Get the current date and time with the time zone, once (for example, with GNU date, `date --iso-8601=seconds`). Use this value for `generated.at` of every document you update this time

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

For each change request, show the diff and get approval before writing. Show the diff of the frontmatter as the output of running `adaptrace set <change request> --set state=<value> --by human:<ID> --at <date and time from step 0>` without `--write`. When `status` changes, add `--set status=<value>`; to remove it, add `--unset status`. `by` is the same person as in the `generated` item below. The diff of the body shows the "判断" heading you add. You may leave out the body that does not change. `stamp` writes `generated` after you write the body (the `generated` item below). Say so in one sentence in the diff. After approval, run `set` with `--write`, write the body, then run `stamp`, in this order, so that what is written matches the preview of `set`.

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
- After writing the body, write `generated` with `adaptrace stamp <change request>... --by human:<ID> --at <date and time from step 0> --write`. Change requests with the same `by` can be passed together. Set `by` to the user who asked you to record the decision with this skill (`human:<ID>`). Do so even if someone else, such as the chair, made the decision, because the record writes down the decision the user told you. Follow the existing documents for how the ID is written. If you do not know it, ask. You may overwrite `by` from when the request was taken in; the time it was taken in stays in `received_at`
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
---

# 検索結果をCSVで出力できるようにする

(The body as received. Do not change it.)

## 判断

2026-11-26の変更管理の会議（議長：田中）で、承認した。営業部門からの要望が多く、出力の機能は既存の帳票の仕組みで作れるため。
```

- The `state` in the example is the value after `set` changes it. The `generated` in the example is still as it was when the request was taken in. When you run `stamp` after writing, `generated` becomes the date and time from step 0 and the user who asked for the record, and `modified` is written too

## 5. Record

1. Ask whether to record this in `log.md`. You may ask together with the diffs of step 4. If you did not change the body of a change request in step 4, always record its decision in `log.md`, because `log.md` is the only record of that decision. In that case too, show the diff and get approval
2. If you record it, write one line `* **Update**: <description>` under the date heading of today (the day of the work) (`## YYYY-MM-DD`). In the description, write the meeting, its date and the decision on each change request. Follow the existing lines, not the example below, for how numbers are written (such as spaces around them) (example: "Recorded the decisions of the change control meeting on November 26: approved cr-011, rejected cr-012"). For a change request whose body you did not change in step 4, write the reason here too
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
