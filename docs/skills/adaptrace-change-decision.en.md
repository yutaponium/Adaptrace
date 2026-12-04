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
- In a change request document, change only `state`, `generated`, `modified`, and the "判断" (decision) heading you add at the end of the body. Write `generated` with `adaptrace stamp` ("Recording dates and times" in "Shared conventions"). For a rejection, set `status` to `deprecated`. When approving a change request with `status: draft`, ask the user whether to remove `status` (step 4). When you re-decide a rejected change request, remove `status` or set it back to `draft` (step 4). Do not change `received_at`, `changes`, `requested_by`, or the body as received.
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
- **Recording dates and times** (ADR-063, ADR-064): do not write `generated` and `verified` by hand. Write them with `adaptrace stamp`. `stamp` writes the content hash (`sha256`) into the record and also updates `modified`. The hash covers the body, `title`, `sources` and the dependency keys; other keys (`state`, `status`, `owner`, `due`, `stale_after`, assessment keys and so on) are not in it. When you show a diff, add that `stamp` writes `generated` (with `--verified`, a `verified` entry) with `sha256`, and updates `modified`. If you write them by hand, the hash is missing or an old hash remains, and `validate` keeps reporting `stale-generated`
  - When you write or change the content of a document (the body, `title`, `sources`, and the dependency keys of a new document) by hand, run `adaptrace stamp <document>... --by <by> --at <datetime> --write` after you finish writing. It writes `generated`. For `by` and `at`, use the values that the skill's steps decide to write in `generated`
  - For a document you reviewed without changing its content, run it with `--verified`. It adds a record to `verified` and does not change `generated`
  - When you create a new document by hand, write `created: { by, at }` in the frontmatter. Use the same values as those you write in `generated`. Then run `stamp`. `stamp` rewrites the `generated` of the template
  - When you change only keys other than the content (`state`, `owner`, `due`, `status`, `stale_after` and so on), do not use `stamp`. Set only `modified` to `{ by: <by>, at: <datetime> }`. Unless the skill's steps say otherwise, `by` is the same `by` the skill writes in `generated`. If there is no `modified`, add it just before `generated`
  - Do not remove an entry of a review request (`review_requested`) by hand. Settle it with `adaptrace settle`, following "When you settle review requests" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `link` and `settle`, write these themselves. If you change the content by hand after that, run `stamp`
  - If `stamp`, `link` or `settle` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`. It writes the current date and time. If the skill's steps say not to drop `--at`, follow those steps
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change, including errors it already had. Check that document's errors with `adaptrace validate`, and fix any it already had first. If there are none, the change leaves a missing target or makes a cycle: go over the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. If you changed only keys other than the content, update only `modified`. To record a review, run it again with `--verified`
  - If `stamp` refuses with a message ending in `edit it by hand`, the frontmatter has a part `stamp` cannot rewrite safely, such as a comment on a record line or a quoted key. Show that part to the user, have them fix it by hand, then run it again. Do not write `generated` and `verified` by hand in this case either
  - If `stamp` refuses with `--at <datetime> is in the future`, the date given to `--at` is later than now; check the date and time you got. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the correct date with the user, show the diff of the fix, get approval, then run it again
  - Do not change documents because of `missing-content-hash` or `unknown-hash-method` from `validate --strict`. Do not write `sha256` by hand. Documents without a hash can be checked with git
- **The version of Adaptrace**: if `stamp`, `link` or `settle` is not in the list of `adaptrace --help`, tell the user to update Adaptrace and stop before writing any record
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff as the output of running it without `--write`; the `sha256` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`) and `sha256`. If they match, write without asking again; if not, show the preview and get approval again. When a target was created in the same work, or updated in it without `--at`, leave out `--at`, so the record is not earlier than the target's `generated.at`. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace settle <document> --because <dependency added> --changed --by human:<ID>`. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `settle`. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. `link` writes `verified`. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. Removing can also be refused when other dependencies are newer than the document (`is older than` in "When the CLI refuses")
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you settle review requests** (ADR-067, ADR-072): settle the requests of a document you reviewed with `adaptrace settle <document> --by human:<ID> --at <datetime>`. It removes the entries and writes `verified` in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. A preview with `--changed` can only run after the approved body is written: get approval together with the body diff. After writing the body, run the preview, and if it matches what was approved apart from the dates and `sha256`, run it with `--write` without asking again
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, every request is settled
  - When the body was fixed in the review too, give `--changed` after fixing it. It writes `generated` instead of `verified`. With `--changed` too, the other newer dependencies are checked
  - Do not run it for a document the user says they cannot judge, nor for a `status: draft` document. Leave the requests, and report the document as needing review
- **When the CLI refuses** (ADR-072): `stamp --verified`, `link` and `settle` refuse when the record would also settle changes nobody reviewed. `stamp` without `--verified` does not check, so record only after reading the changes of the dependencies. Follow the message
  - `is older than <dependency>, which it depends on`: that dependency is newer than the document too. Writing `verified`, or `generated` with `settle --changed`, would also count as the review against its change. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency the message lists, in addition to the `--ack` already given. If they cannot judge, do not run it, and report the document as needing review
  - `has a review request without a hash`: there is an old review request, and what changed beside it cannot be told. Review the whole document, then settle every request with `settle`, without `--because`; give `--changed` if you fixed the body. If `link` refused, run `link` again after that. If `settle --because` refused, this is all
  - `stale-generated`, `its content changed after its latest record`: the content changed without a record. If `settle` refused and the body was fixed in this skill's review, run it again with `--changed`. Otherwise check with the user what changed, record it with `stamp`, then run it again
  - `its latest record has no hash this version reads`: there is no record with a hash this version reads: no record, an old form of one, or a hash from a later version, which `stamp --backfill` cannot write. Record it with `stamp --verified` if the user confirms the content did not change, otherwise with `stamp`, then run it again
  - `its latest record has no hash` (without `this version reads`): record that document alone, then run it again. If the user confirms the content did not change after its latest record, record it with `adaptrace stamp <document> --verified`; `generated` stays. Only when the content changed, record it with `stamp` without `--verified`; downstream documents become review targets. You may suggest `adaptrace stamp --backfill` for the whole bundle, but it writes every document in the bundle without a hash, so say that documents outside this skill change too, and run it only after approval. For a document it cannot write, check with the user and record it with `stamp`
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the part to the user, and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them, then run it again
  - `is a draft`: for `link`, run it again without `--reviewed`. For `settle`, run it for a `status: draft` document after it is approved. If approving is outside this skill, only report it
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `link` and `settle` write to the CLI; do not reorder them by hand. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. If existing documents write a key as a list, use a list even for one value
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

For each change request, show the diff and get approval before writing. The diff shows the lines you change (`state`, and `status` when it changes) and the "判断" heading you add. You may leave out the body that does not change. `stamp` writes `generated` and `modified` after you write (the `generated` item below). Say so in one sentence in the diff.

- Set `state` to the value decided in step 2
- For a rejection, set `status` to `deprecated` (ADR-063). A rejected change request is no longer valid. If there is a `status` key, change its value; if not, write it on the line after `state`. Commands such as `coverage` leave out deprecated documents. Keep the rejected value in `state` as the record of the decision. A deferral is decided later, so do not make it deprecated
- When rejecting a change request with `status: draft`, write one sentence, in the body's language, saying it was `status: draft` before the rejection. Always include the text `status: draft`. This is so it can be restored when re-decided. Write it in the "判断" heading; for a change request whose body is not changed (below), write it in the `log.md` line of step 5
- When approving a change request with `status: draft`, ask the user whether to remove the `status` key. Do not write `stable`. `draft` means a document not approved, so keeping it on an approved change request makes the record contradict itself
- To judge a rejected change request (`status: deprecated`) again as approved or deferred, remove the `status` key. Do not write `stable`. But if the "判断" heading or the `log.md` line of the last rejection records that it was `status: draft` before that rejection, do as follows
  - When re-deciding it as deferred, set it back to `status: draft`
  - When re-deciding it as approved, ask the user whether to remove `status`, as for approving a change request with `status: draft` above. If not removed, set it back to `status: draft`
- Add a "判断" (decision) heading at the end of the body. Write the heading in the language of the body (`Decision` for an English body). Write only what you confirmed in step 1. Leave out items you do not know
  - In the first sentence, write when, who and what was decided
  - Write the reason. For an approval with conditions, write the conditions. For a deferral, write when or on what condition it is reconsidered
  - If the minutes of the meeting are a document, link to it from the body with a relative path. Do not make it a dependency such as `derived_from`
- After writing the diff, write `generated` with `adaptrace stamp <change request>... --by human:<ID> --at <date and time from step 0> --write`. Change requests with the same `by` can be passed together. Set `by` to the user who asked you to record the decision with this skill (`human:<ID>`). Do so even if someone else, such as the chair, made the decision, because the record writes down the decision the user told you. Follow the existing documents for how the ID is written. If you do not know it, ask. You may overwrite `by` from when the request was taken in; the time it was taken in stays in `received_at`
- For a change request that already had documents pointing to it with a review-chain key in step 3.2, change only `state`, and `status` for a rejection, a re-decision or approving a request with `status: draft`. Do not change the body or `generated`. Do not use `stamp`; set only `modified` to `{ by: human:<ID>, at: <date and time from step 0> }`. If the change request's `generated` gets newer, the reviewed starting documents show as out of date. Write the decision in `log.md` in step 5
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

- The `generated` in the example is still as it was when the request was taken in. When you run `stamp` after writing, `generated` becomes the date and time from step 0 and the user who asked for the record, and `modified` is written too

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
