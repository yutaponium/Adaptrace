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

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff and get approval (Adaptrace design principle 6).
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **Do not judge yourself whether the milestone can be met.** Show the material and the choices for each item. The user makes the judgment.
- Change only these keys and `log.md`. Do not change other documents or keys. Do not create new documents either.
  - In the milestone documents: `due`, `depends_on`, `blocks`, `state`
  - In work (Task) documents: `due`, `blocks`
  - `log.md`: only add lines
  - `modified` of the documents above, and the records and review requests `link` writes (the recording rule in "Rules")
- Do not change requirement, decision or change request documents. If a requirement's content or scope needs to change, guide the user to take it in as a change request (skill `adaptrace-change-request`).
- Do not create tasks for a requirement that lacks work. Report that work is missing; the user decides whether to create tasks.
- When you change only dependency keys, `due` or `state`, do not change `generated`. The keys you changed decide how to write and record them
  - Documents where only `due` and `state` were changed: write them by hand, and update only `modified`, with the date and time from step 0 ("Recording dates and times" in "Shared conventions")
  - Documents whose dependency keys (`depends_on`, `blocks`) were changed: do not write them by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). Use the date and time from step 0 for `--at`. When they are only removed, the scope is tidied without a change of meaning, so `link` writes `verified`. For a `status: draft` document it writes `generated`, so the downstream documents become review targets: say so with the diff. For re-pointed and new dependencies (work moved to the next milestone, and the milestone it moved to, and so on), ask the user whether the body still holds under the new dependency. This skill does not change the body, so if they say the body needs a fix, handle it as when they cannot judge
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace coverage --milestone milestones/release-1.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `depends_on: /tasks/login-mfa.md` |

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
3. Run `adaptrace validate` and note the errors and warnings that exist before the judgment
4. Get the current date with the time zone, once (for example, with GNU date, `date --iso-8601=seconds`). Use it to tell whether due dates have passed, for the heading in `log.md`, and for `modified` and `--at` of `link`
5. Ask for the ID of the person who decides the handling (example: `sato`). Use it for `--by` of `link` and `by` of `modified` (`human:<ID>`). It is enough to ask before writing the diffs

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
   - `requirements`: the requirements in the scope and their status (`uncovered`, `open`, `covered`). They are the requirements the milestone waits for directly, and those the work in the scope satisfies with `satisfies`. A satisfier with `counted: false` is another release's work and is not counted. A document that is not work, such as a Decision, has `done: null` and counts as satisfying the requirement if it exists. But a document with `draft: true` (`status: draft`) is not approved, so whatever its type it has `done: false`, and the requirement stays `open`
   - `scope`: the documents in the scope: what the milestone waits for, what is reached from there through what it waits for, and the work that satisfies a requirement. Decisions and the like that the work depends on are in it too, but the walk does not go past them. Tasks and Milestones with `done: false` are the work left. Work with `status: draft` is not approved, so it has `done: false` too. Documents with `done: null` (requirements, decisions) are not work and do not go in the list of work. Work with `late: true` is not done and is due after the milestone
2. Check the open change requests
   - First, decide the list of settled values to pass to `conflicts`. The defaults are `approved`, `accepted`, `rejected`, `deferred`, `implemented`, `closed` and `done`. The list is the defaults, minus the values sorted as undecided in step 1.6, plus the values sorted as settled. For example, if `deferred` is used to mean on hold, it is undecided and is left out of the list. If the list differs from the defaults, add `--settled`. `--settled` replaces the defaults, so list every value in the list
   - `adaptrace conflicts --format json [--settled <list>]`: take the open change requests from `requests`. A change request whose `reach` (impact range) shares even one document with the `scope` or the `requirements` of `coverage`, or includes the milestone itself, touches this milestone. Change requests without `changes` (`unlinked`) and those with `changes: null` (`noChanges`, such as a new feature) cannot be judged, so write them in the report. This skill does not use `pairs` (overlaps between change requests)
3. `adaptrace stale --format json [--done <list>]`: the documents in `stale` that are the milestone itself or are in the `scope` or the `requirements`. Report also the documents in `unknown` (no known date) that are in the scope. A Task or Milestone with `done: true` is finished work. In the report, show it apart from work in progress. For other types, do not read `done` (step 1.5)
4. Note the work in the `scope` that is not done and whose due date is before the date from step 0, as work past its due date. Compare the date of `due` with the date part of the date and time from step 0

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
   - Change only the keys decided. Do not change `generated`. Change dependency keys with `link`; for other keys, record them after writing as described in "Rules"
   - `link` keeps a key written as a list as a list when one value is left. It removes the key when it becomes empty, and puts an added value at the end of the list. When one value is added to a document without the key, it writes it on one line, like `depends_on: /tasks/x.md`. Keep `link`'s form even if other milestones use lists
2. When every item is settled and the user judges that the work in the scope is done, ask whether to set the milestone's `state` to a done value. Use the value other Milestones use to show they are done. If there is none, choose from the list decided in step 1.5. If you cannot tell either, ask. If the chosen value is not in the list of step 1.5 (such as a value whose meaning differs between Tasks and Milestones), tell the user that `coverage` will treat this Milestone as not done
3. Ask whether to record this in `log.md`. You may ask together with the diff in item 1 of this step. If so, write one line `* **Update**: <description>` for the whole session under today's date heading (`## YYYY-MM-DD`). In the description, write the milestone and the handling that changed something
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
