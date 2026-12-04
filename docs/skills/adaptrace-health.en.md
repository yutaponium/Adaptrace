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

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6).
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **None of the `health` items is an error.** If there is a reason to keep something, it may stay as it is. Even when you show a recommendation, the user decides.
- When you add a new dependency, show the basis. The basis is the body of both documents, or the user's explanation. Do not add dependencies by guessing.
- Change only the keys of the items whose handling was decided. Do not rewrite the body. Match the way keys are written (a list or a single value, the order of keys) to that document and the existing documents. A list left with one value may stay a list.
- Write a dependency key in the dependent document. For example, for a risk derived from a decision, write `derived_from` in the risk document.
- Do not change `generated` of existing documents. Changing only dependency keys or `status` does not change the meaning of the body. Changing `generated` puts the dependent documents up for review.
- The keys you changed decide how to write and record them
  - Documents where only `status` was changed: write it by hand, and update only `modified`, with the date and time from step 0 ("Recording dates and times" in "Shared conventions")
  - Documents whose dependencies were changed: do not write them by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). `link` cannot change `supersedes`: only when removing `supersedes` in a cycle, write it by hand and record it with `stamp --verified`. A duplicate of a target written twice under the same key is also removed by hand ("Redundant dependencies"). Use the date and time from step 0 for `--at`. When they are only removed ("remove" for redundant dependencies, cycles, deadlocks and dependencies on deprecated documents), `link` writes `verified`. For a `status: draft` document it writes `generated`, so the downstream documents become review targets: say so with the diff. For re-pointed and new dependencies, ask the user whether the body still holds under the new dependency. This skill does not change the body, so if they say the body needs a fix, handle it as when they cannot judge
- Commit and push only when the user asks.
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace impact decisions/adr-0002-db.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `depends_on: /decisions/adr-0002-db.md` |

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
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on.
3. Get the current date and time with a time zone, only once (for example, with GNU date, `date --iso-8601=seconds`). Use it for `modified`, and for `--at` of `link` and `stamp`.
4. Ask for the ID of the person who decides the tidying (example: `sato`). Use it for `--by` of `link` and `stamp`, and `by` of `modified` (`human:<ID>`). It is enough to ask before writing the first diff.

## 1. Collect the items and decide the scope

1. Run the following three commands, and keep the results in the conversation so you can compare them in step 4.
   - `adaptrace validate --format json`: an array of errors and warnings, with `severity` (`error` or `warning`) and `code`. Judge whether something is an error by `severity`, not by the exit code.
   - `adaptrace health --format json`: an array of suggestions for tidying dependencies. It has no `severity`, and none of the items is an error. The exit code is always 0. `orphan` has no `line`. `deprecated-target` and `redundant-dependency` have the key of the dependency in question (`kind`) and its target (`to`). `deprecated-target` also has `replacedBy`, and `redundant-dependency` has `via`. Paths in the JSON have no leading `/`. When you write them in frontmatter, add a leading `/`.
   - `adaptrace stale --format json`: documents older than their targets. Use this to spot documents that newly appear after tidying.
2. Count the items in each of the following categories and show them as a table.

   | Category | Items (`code`) | Handling |
   |---|---|---|
   | Errors to fix | `error` from `validate` (`dependency-cycle`, `dependency-target` and so on) | `validate` fails until they are fixed |
   | Deadlocks | `dependency-deadlock` (a `validate` warning) | The documents wait for each other, and neither can start. It is a warning, so `validate` does not fail, but work stops |
   | Dependencies on deprecated documents | `deprecated-target` | Re-point, remove, or keep as history |
   | Redundant dependencies | `redundant-dependency` | Remove, or keep to make the direct relationship explicit |
   | Orphans | `orphan` | Add a dependency, deprecate, or leave as it is |
   | Other warnings | `warning` from `validate` other than `dependency-deadlock` | See "Other warnings" below |

3. When `validate` and `health` together have few items (about 10 or fewer as a guide), you may show the recommendations of "2. Decide how to handle each item" for all items at once, and ask about the handling in one go.
4. When there are many items, ask which category to start with, and proceed category by category. The recommended order is the order of the table above. Errors and deadlocks stop work, so deal with them first. You do not have to finish everything in one session.

## 2. Decide how to handle each item

For each item in the category, read the body of the related documents, and ask with a recommended handling and the reason. Even when you ask about several items at once, show a recommendation and the reason for each item. Even after the handling is decided, do not write yet. Show the diffs in step 3.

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
| Keep as history | You want to keep pointing to the deprecated document | No change |

- When `message` contains a sentence starting with "This document replaces it", this document itself replaces the deprecated document. There is nothing to re-point to, so ask only whether to remove it or keep it as history.
- If `replacedBy` has several entries, ask which one to re-point to. If it is empty, ask the user where to re-point.
- For a re-pointed document, ask the user before writing whether the body still holds under the new target ("Rules").

### Redundant dependencies (`redundant-dependency`)

- If `via` is empty, the same document is written twice under the same key. Remove the duplicate entry. Do not use `link --remove`: it removes every entry for that target. Show the diff, and after approval remove only the duplicate by hand. The targets and the content hash do not change, so do not use `stamp`; set only `modified` to `{ by: human:<ID>, at: <datetime from step 0> }`.
- If `via` has entries, the target can also be reached through a longer path with the same key. Removing the dependency does not change which documents `impact` reaches when the target changes. However, `stale` compares only with direct targets. After removing it, when the target changes, `stale` first shows the document in the middle of the path as old, and shows this document only after that one is reviewed. Explain this difference to the user.
- If the body refers directly to the content of that target, suggest keeping the dependency to make the direct relationship explicit. If not, suggest removing it.

### Orphans (`orphan`)

| Handling | When it fits | Change |
|---|---|---|
| Add a dependency | The body or the user's explanation shows a related document | Point to the related document with a suitable key |
| Deprecate | It is no longer needed | Add `status: deprecated`. Do not change `state`. If `state` is an "in progress" value, confirm that the work may stop |
| Leave as it is | An independent document that depends on no other document (such as a project-wide policy) | No change |

- Record a stop with `status: deprecated`, not with a `state` value (such as `cancelled`). `state` stays as the progress at the time of deprecation. `list` leaves out `deprecated` documents by default, so it is not shown as in progress. The values of `state` are decided per project, and no value for stopping is defined. With `status: deprecated`, `board`, `list`, `impact` and `stale` treat the document as stopped.
- Do not change the deprecated document's own dependencies (`depends_on` and the like), because they record what the document was for.
- Tasks with `status: deprecated` are not shown in `board`. If the task has a person in charge (`owner`), say in the report that the user should tell them. The agent does not contact them.
- Find candidate dependencies by reading the bodies of documents that seem related. When there are many documents, narrow them down by the types and display names in `nodes` of `adaptrace graph --format json`. Show the basis with each candidate.
- Write the key in the dependent document. If the orphan is downstream (a task, a risk and so on), write it in the orphan. If it is upstream (a requirement, a decision, minutes and so on), write it in the downstream document that depends on it.
- Choosing the key: use `derived_from` if the document was derived from a decision, risk or similar document; `satisfies` if it satisfies a requirement; `depends_on` if it assumes another document's completion or content.

### Other warnings

- `missing-generated`: there is no last update. Do not write a date and time by guessing. To migrate from the git history, point the user to `adaptrace migrate-dates`. Running `adaptrace stamp --backfill --write` after the migration adds the content hash to the records.
- `stale-generated`: the content (the body, `title`, dependency keys, `sources`) was changed, but neither `generated` nor `verified` was changed. If the meaning was changed, record `generated` with `adaptrace stamp`. If only the wording was changed or dependencies were only removed, record `verified` with it. Ask the user which. Check what changed from the message. A hash-checked warning names the side that changed (`frontmatter` or `body`). A git-checked warning names the commit (`changed in commit <sha>`); check it with `git show <sha> -- <bundle>/<document>`. Check changes not committed with `git diff HEAD -- <bundle>/<document>`. For warnings where you cannot check what changed, do not suggest `verified`; report them as needing review.
- `missing-content-hash`, `unknown-hash-method`: warnings about the form of the records, shown only with `--strict`. Do not change documents. If there are many `missing-content-hash`, point the user to `adaptrace stamp --backfill --write`.
- For warnings not listed above, show `message` and suggest a fix as a diff.

## 3. Fix

1. Show the diffs of the items whose handling was decided, per document, and write them after approval. Even if the handling was decided in "2. Decide how to handle each item", get approval for the diff separately. Do not add keys that are not in the approved diff.
2. Change only the decided keys. Do not change `generated` (except for `stale-generated` in "Other warnings"). Change dependency keys with `link`; for other keys, record them after writing as described in "Rules".
3. Do not change `index.md` when tidying dependencies. Even if you deprecate a document, keep its link. In `log.md`, only add lines. Do not change existing lines.

## 4. Record and report

1. Run `adaptrace validate`, `adaptrace health` and `adaptrace stale`. Compare with the results you kept in step 1. If there are items that were not there in step 1, explain the cause and show a diff that fixes them. Documents that newly appear in `stale` are documents `link` wrote a review request for and the like, and they need review.
2. Ask whether to record this in `log.md`, showing the diff of the line to add. Write it under today's date heading (`## YYYY-MM-DD`) in the form `* **Update**: <description>`. Headings are in newest-first order, so if there is no heading for today, create it above the existing date headings (`## YYYY-MM-DD`). Do not put it above the file's title (`# ...`). If the heading already exists, add the line at the top of it. After writing, run `adaptrace validate`.
3. After the user answers, report the following together. Report in the conversation, not in a file. Make this report your last reply of the task.
   - For each category, the items fixed and the items left as they are.
   - That the items left as they are will be shown again the next time `health` runs.
   - The documents that need review: documents whose target was re-pointed or that got a new dependency, without `--reviewed` (other than `status: draft` documents). They have a review request, so `stale` shows them until they are reviewed. The review can be done with the skill `adaptrace-review`
   - Documents whose redundant dependency was removed: when the target changes, `stale` first shows the document in the middle of the path.
   - The categories not yet handled, and the number of items in each.
   - If a deprecated task has a person in charge (`owner`), that they should be told it was stopped.
