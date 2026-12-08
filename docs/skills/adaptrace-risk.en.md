# adaptrace-risk (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-risk/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill reviews, one at a time with the user, the risks in an Adaptrace bundle that are past their review date or whose dependencies were updated. It decides with the user whether to update the assessment (probability, impact and so on), create a mitigation task, close the risk, and when to review it next, and writes the review record (verified, stale_after). Use it when the user says "I want to review the risks", "Sort out the risks past their review date", or "Update the risk register". People make the judgment. It writes only after the user approves the diff.

## adaptrace-risk

Review the risks in the bundle (`.adaptrace/` by default) one at a time with the user, and record the result.
The targets are risks past their review date (`stale_after`), and risks whose dependencies (decisions and the like) were updated after them.
People decide the assessment and handling. This skill shows the material and the choices, and records what was decided.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff and get approval (Adaptrace design principle 6).
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **Do not decide a risk's assessment, handling or next review date yourself.** Show the material and the choices; the user decides. Do not write an assessment by guessing.
- Follow the assessment keys (probability, impact and so on) and the `state` values used by the bundle's existing risks. Add a new key only when the user decides to.
- Change only the following. Do not change other documents.
  - The risk documents being reviewed
  - A new Task document created as a mitigation, and one added line in that type's `index.md`
  - `log.md`: only add lines
- Create a mitigation task only when the user decides its title. Write its owner and due date only when the user decides them. Do not fill them in by guessing.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace impact risks/idp-lock-in.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `derived_from: /risks/idp-lock-in.md` |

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
  - When you create a new document by hand, write its frontmatter by hand too. Write `created: { by, at }` with the same values you write to `generated`, then run `stamp`. `stamp` rewrites the template's `generated`
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link`, `review` and `settle`, write the records themselves. If you then change the body by hand, record it as above
  - If `stamp`, `set`, `link` or `review` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`; it writes the current time. But if the skill's steps say not to drop `--at`, follow them
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change. It also shows for errors that were there already. Check that document's errors with `adaptrace validate`; if they were there already, fix them first. If not, the change removes a target or makes a cycle: review the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. Change the keys outside the content with `set`. For a record of a review, use `review`
  - If `set` refuses with `nothing to change`, the values given are the same as the current ones. Check the keys and values to change
  - If a command refuses with a message ending in `edit it by hand`, the frontmatter has something the command cannot rewrite safely, such as a comment on a record's line or a quoted key. Show it to the user, have them fix it by hand, and run it again. Do not write `generated` or `verified` by hand even then
  - If it refuses with `--at <datetime> is in the future`, the datetime given to `--at` is later than now: check the datetime you took. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the right datetime with the user, show the fix as a diff, get approval, and run it again
  - `missing-content-hash` is a document whose record has no hash, so a change without a record cannot be checked. It fails `validate --strict`. For a document this skill created, record it with `adaptrace stamp <document> --by <by> --write`, with `--at` when the skill's steps set the time. A document `adaptrace new` created has a hash. For a document whose original dates the skill's steps keep, follow those steps. Do not change existing documents: point the user to `adaptrace stamp --backfill --write`. For documents it could not add a hash to, show the user the advice in the message of `validate`. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write a `sha256` by hand
- **The version of Adaptrace**: if the lines `stamp <document>`, `set <document>`, `link <document>` and `review <document>` are not all in the command list (`Commands:`) of `adaptrace --help`, tell the user to update Adaptrace and stop the work before writing any record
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
  - `has no hash`, `no hash this version reads`: there is no record with a hash this version reads. Record it with the command the message names (`stamp --backfill` or `stamp`), and run it again. Give `stamp` `--verified` when the user confirms the content did not change. `stamp --backfill` writes to every document in the bundle without a hash: tell the user that documents outside this skill's scope change too, and get approval before running it
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the place to the user and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them and run it again
  - `is a draft`: for `link`, run it again without `--reviewed`
  - `has no record of its content (generated)`: `review` writes no `verified` in a document without a record. If the meaning of the body changed, run it again with `--meaning-changed`. If not, write `generated` with `stamp` first, then run it again without `--meaning-changed`. Choose `--at` as in the steps of the skill `adaptrace-review`
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. For a key written by hand, if existing documents write it as a list, use a list even for one value; leave the form `set` writes as it is
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is not there, ask the user. If it is somewhere else, add `--bundle <directory>` to every command from here on
3. Run `adaptrace validate` and note the errors and warnings that exist before the review
4. Get the current date and time with the time zone, once (for example, with GNU date, `date --iso-8601=seconds`). Use it for `--at` of `review`, `set` and `stamp`
5. Ask for the ID of the person who judges the review (example: `sato`). Use it for `by` of `verified` and `generated` of the reviewed risks (`human:<ID>`). A risk's assessment is a person's judgment, so `by` is the person who judged, even when the agent writes the body. Follow how existing documents write `by`. For `generated.by` of a new task, follow "Shared conventions" and use the agent that did the work

## 1. Decide the risks to review

1. `adaptrace list --format json --columns type,state,status`: check the type names and the `state` values. Note the risk type (`Risk` and so on) and the `state` values risks use (`open`, `closed` and so on). A document whose `state` is an empty string (`""`) has no `state`
2. Take the risks to review, in this order
   - First, decide the list of done values from the risks' `state` values noted in step 1.1. Start from the default values (`done`, `closed`, `implemented`). Add a value outside the default that means a closed risk (such as `resolved`)
   - Remove a default value that the risks use for a risk not yet closed. An example is `done` used for "mitigation done, still monitoring". Check the meaning by reading the bodies of the risks that use the value. If unclear, ask the user
   - If the list differs from the default, list all the values in `--done` (example: `--done done,closed,implemented,resolved`). If the list becomes empty, `--done` cannot be used, so ask the user for the done values.
   - Then run `adaptrace stale --format json [--done <list>]`, and take the documents of the risk type. The results of `stale` have no type, so match them by path with the results of step 1.1
   - A risk with `done: true` is a closed risk (ADR-063). Do not review it. If closed risks appear in `stale`, write them in the report. A closed risk with a review request (`review-requested`), however, stays in `stale` until the request is settled. Show it to the user and ask whether to judge the request and settle it. If so, settle only the judged requests with `adaptrace review <risk> --because <document> --by human:<ID> --at <date and time from step 0>` ("When you record a review" in "Shared conventions"). If `review` refuses because the risk is older than a dependency, ask whether that change means reopening the risk ("When the CLI refuses"). If it decides not to settle, keep the request and show it in the report. The list was decided from the risks' values, so read `done` only for risks; judge other types, such as tasks, by their `state`
   - `stale` always gives `done: false` for a risk with `status: draft`. Even when its `state` is in the list, the closing is not approved, so keep it as a review target. In the table, show it as a closed risk not yet approved, and ask the user whether to approve the closing. Handle the answer as in the row "Approve a closed risk with `status: draft`" of the table in step 2. If the list of step 1.1 has such a risk that is not in `stale`, show it and ask the same way
   - The `kind` in `reasons` is the reason
   - `expired`: past the review date (`staleAfter`)
   - `older-than-dependency`: a dependency (`dependency`) was updated after the risk
   - `review-requested`: Adaptrace rewrote the risk's dependencies on its own, by replacing a decision (`supersede`) or the like, and the risk has not been reviewed yet. `because` is the document that caused the rewrite (such as the new decision). Write `because` in the fourth column of the table. If there is no `because` (`null`), or the `because` document is not in the bundle, show `by` and `at`, and ask the user what was rewritten. If the `because` document is `deprecated`, it was replaced later; read the document that replaced it (the current dependency)
   - Show other reasons (such as a changed file) as they are
3. If the user named risks, include them. If you cannot find one, ask instead of guessing
4. Show the risks to review in a table. Decide the order with the user. If there is no preference, list the risks past their review date, oldest first, then the risks whose dependencies were updated, by the oldest update of the dependency. Last, list the risks that have only a review request (`review-requested`), by the oldest time of the request (`at`). Show each risk only once in the table

| Risk | State (`state`) | Reason | Review date, or the updated dependency |
|---|---|---|---|
| `risks/idp-lock-in.md` | `open` | Past its review date | 2026-11-24 |

## 2. Review one at a time

For each risk, do the following.

1. Read the risk's body and frontmatter. Check the assessment keys (`probability`, `impact` and so on; the names depend on the bundle) and the owner (`owner`)
2. For a risk whose dependency was updated, read that dependency and summarize what changed. If there is git history, check the changes after the risk's last update with `git log -p -- <the dependency's file>`. If you cannot check them, say "What changed cannot be checked. The current content is as follows", and do not state what changed as fact. When the `because` document of a review request is shown as a dependency, it may be shown newly because the dependency was switched. If the history of that dependency's body shows no change to the body after the replacement, do not summarize changes; handle it in 3 below
3. For a risk with a review request (`review-requested`), read the `because` document, and tell which key of the risk now points to it. With `depends_on`, `derived_from` or `satisfies`, the risk's dependency was switched to that document. With `blocks`, that document now waits for the risk to finish. Use as material whether the risk's assessment still holds under the switched relation
4. In `backlinks` of `adaptrace graph --format json`, check the documents that point to the risk (mitigation tasks and the like). Show how far the mitigations have gone as material too
5. Show the material and ask how to handle it. You may add a recommendation with a reason

| Handling | When it fits | Change |
|---|---|---|
| Continue unchanged | The assessment and the body are fine as they are | Add a review record to `verified`. Set `stale_after` to the next review date. Do not change `generated` or the body. After changing `stale_after` with `set`, record it with `review`. It is a review record, so do not stop at the `modified` that `set` writes. An open risk with `status: draft` is the exception ("How to write the records"). A risk whose dependency was updated also leaves `stale`, because the time of `verified` is now later than the dependency's update. Then give `--ack <dependency>` for each dependency newer than the risk (`older-than-dependency` in `stale`); without it, the command refuses because the risk is older. Read those dependencies, and confirm with the user that the risk still holds under their changes before giving it. For a risk without a record (`generated`), `review` without `--meaning-changed` refuses. Before `set`, as in the skill `adaptrace-review`, write `generated` with `stamp`, giving `--at` the last time the content changed as the user knows it. If it is not known, give `--at` the datetime taken in step 0, and tell the user that the documents downstream become due for review too. If `set` writes `modified` first, the past `--at` is refused. Then run `set` and `review` |
| Update the assessment or body | Probability, impact, the response and so on changed | Change the keys decided with `set`, and change the body. When only assessment keys change, record the review with `review`. An open risk with `status: draft` is the exception ("How to write the records"). Assessment keys are not part of the content, so `generated` does not change. When the meaning of the body changes too, write `generated` with `review --meaning-changed`. Set `stale_after` to the next review date with `set` too |
| Create a mitigation task | A new response is needed | Create a new Task document. Combine with one of the two above |
| Close | The cause is gone, the period has passed and so on; it is no longer a risk | With `set`, set `state` to the closed value and remove `stale_after` (`--unset stale_after`). Write why it was closed in the body, and write `generated` with `review --meaning-changed`. Keep dependencies such as `depends_on` as history. If a dependency is updated later, the risk appears in `stale`, but closed risks are not reviewed (step 1.2). For a risk with `status: draft`, ask also whether to remove the `status` key in the same `set` (`--unset status`). Do not write `stable`. If it stays, record it as "How to write the records" says. If it stays, the next review asks about it again as a closed risk not yet approved |
| Approve a closed risk with `status: draft` | Accept as closed a risk with `status: draft` whose `state` is a closed value | Remove the `status` key with `set` (`--unset status`). Do not write `stable`. Remove `stale_after` if any, in the same `set`. Then add a review record to `verified` with `review`. Do not change `state` or the body. If the user does not approve, decide the handling of another row (go on unchanged, update the assessment or body, and so on) with the user, and ask also whether to set `state` to a value that is not closed. If so, ask also whether to remove the `status` key. Tell the user that a risk kept with `status: draft` and a closed value will be asked about again in the next review |
| It happened | The risk occurred | With `set`, set `state` to the value for occurred. Write what happened in the body, and write `generated` with `review --meaning-changed`. Ask whether `stale_after` becomes a date to review until the response is done, or is removed, and change it with `set`. Guide the user to handle the response as a change request (skill `adaptrace-change-request`) or an issue |

- For a risk with a review request, whatever the handling, settle the requests the user judged with `review` ("How to write the records" below). A request stays in `stale` until it is settled (ADR-067). Writing `verified` or `generated` with `stamp` does not settle it. Keep the requests not judged

6. Ask for the next review date. You may suggest one from the interval between the `stale_after` and the last update of existing risks. The user decides. Count expressions such as "in two weeks" from today. Write `stale_after` as an ISO 8601 date and time with a time zone (the rule of `validate`). Follow the existing values for the time and time zone. If the existing values are dates only, tell the user that `validate` warns about them
7. Use the `state` values noted in step 1.1. If there is no value for closed or occurred, show candidates (`closed`, `occurred` and so on) and ask the user. For closed, suggest the default done value (`closed`), so that `stale` can tell the risk is closed as it is. A value for occurred (such as `occurred`) is not a done value: the risk stays a review target in `stale` until it is dealt with. Use the values existing risks use for the assessment keys too. If the existing values are part of a scale (such as 中 and 低), a value of the same scale (高) may be used. Confirm with the user a new value whose scale is unclear

### How to write the records

- Do not write frontmatter keys (`state`, `stale_after`, `status`, assessment keys and so on) by hand ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). Change them with `adaptrace set <risk> --set <key>=<value> --unset <key> --by human:<ID> --at <date and time from step 0>`. Show the diff with the output of a run without `--write`, and run it with `--write` after approval. When only keys change, `set` writes only `modified`
- Do not write `generated` and `verified` by hand either. For a risk without a record (`generated`), record it with `stamp` before `set`, as in the row "Continue unchanged". After running `set` and writing the body, write them with `adaptrace review <risk> --by human:<ID> --at <date and time from step 0> --write`. When the meaning of the body changed, give `--meaning-changed` to write `generated`; without it, `review` writes `verified`. Do not give it for a wording fix. `review` also updates `modified`. With `--meaning-changed` too, `--ack` is needed for each dependency newer than the risk (the row "Continue unchanged" in the table). The preview of `review` shows the final form only after `set` and the body are written. Get approval together with the preview of `set` and the body's diff, showing by hand the record `review` writes (`verified` or `generated`). After writing, run the preview of `review`; if it matches what was shown apart from the dates and `sha256`, run it with `--write` without asking again
- For a risk with review requests, give `review` `--because <document of each judged request>`. It settles the requests and writes the record in the same write. The `--because` documents need no `--ack`. For a risk kept with `status: draft`, do not use `review`, and keep its requests: it is reviewed when it is approved. Write `generated` with `stamp` only when the body changed; otherwise change the keys with `set`, which updates only `modified` (no `verified`; see the next item). Once it is approved and `status` is removed, settle the requests with `review`
- Write `verified` only when continuing unchanged, when only assessment keys change, or when approving a closed risk with `status: draft`. For an open risk with `status: draft`, do not write `verified` even when continuing unchanged or changing only assessment keys: a `status: draft` document is reviewed when it is approved. Change the keys such as `stale_after` with `set`, update only `modified`, and report that it waits for approval. A wording-only fix is recorded with `review` too, which writes `verified`. When the meaning of the body changed, or the risk is closed or has occurred, writing `generated` with `review --meaning-changed` is the review record. But for a risk kept as `status: draft`, do not use `review`, as in the item above; write `generated` with `stamp`. Do not remove existing `verified`
- When you change an assessment key, change only its value. Leave the position of the key to `set`
- When you add to the body, write the review date and the reason for the change. Write only what you heard from the user and facts written in the dependency documents. When you write a fact from a dependency, name the document (for example, "according to ADR-0002"). Turn relative expressions such as "last week" into dates from today's date, or confirm them with the user

### Mitigation tasks

- Ask the user for the title, owner (`owner`) and due date (`due`). Leave out items not decided. If the title is not decided, do not create the task; write it in the report
- Follow existing tasks for the path and name. If there are too few existing tasks to read a rule from, use a short English name for the title and show it in the diff. In the body, write only a heading, or only what you heard from the user
- Point to the risk with `derived_from`. Set `state` to the value existing tasks use for not started. If existing tasks have no value for not started, show candidates (`to_do` and so on) and ask the user
- Set `created` and `generated` to the date and time from step 0 and the agent that did the work ("Shared conventions"). After writing, run `adaptrace stamp <task> --by <agent>/<model ID> --at <date and time from step 0> --write`
- If the type has an `index.md`, add one line in the form `* [display name](file name)`

```yaml
---
type: Task
title: SMSの送信件数に上限を設ける
owner: suzuki
state: to_do
due: 2026-12-10
derived_from: /risks/sms-cost.md
created: { by: <agent>/<model ID>, at: <date and time from step 0> }
generated: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

## 3. Write

1. After deciding the handling of all the risks, show the changes decided in step 2 as a diff per document, get approval for them together, and write them. If the user wants to write risk by risk, do so
2. Ask whether to record this in `log.md` once, at the end. You may ask together with the diff in item 1 of this step. If so, write one line `* **Update**: <description>` for the whole session under today's date heading (`## YYYY-MM-DD`). If you created tasks, write a `* **Creation**: <description>` line too
3. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show a diff that fixes them
4. Run `adaptrace stale --format json [--done <list>]` again (read `done` only for risks, as in step 1.2), and check that the reviewed risks no longer appear. If a risk still appears, report why. Documents that depend on a risk whose assessment or body you updated (such as mitigation tasks) may newly appear, because the risk's content changed; write in the report whether they need a review

## 4. Report

Report the following together. Report in the conversation, not in a file.

- The handling of each risk, and its next review date
- The tasks created, with their owners and due dates
- The risks closed, and those that happened. For the ones that happened, what people need to do
- The risks not reviewed (put off by the user), and the risks that still appear in `stale`. Documents that depend on an updated risk and newly appear in `stale`
- Errors and warnings from `validate` that increased since step 0
