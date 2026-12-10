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
  - Documents where only `status` was changed: do not write them by hand; change them with `adaptrace set <document> --set status=<value> --by human:<ID> --at <datetime>`. Use the date and time from step 0 for `--at`. `set` writes only `modified` ("Recording dates and times, and changing the frontmatter" in "Shared conventions")
  - Documents whose dependencies were changed: do not write them by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). Remove `supersedes` in a cycle with `adaptrace link <document> --remove supersedes=<dependency>` too. `link` adds any key but `supersedes`. A duplicate of a target written twice under the same key is also removed by hand ("Redundant dependencies"). Use the date and time from step 0 for `--at`. When they are only removed ("remove" for redundant dependencies, cycles, deadlocks and dependencies on deprecated documents), `link` only updates `modified`. For a `status: draft` document it writes `generated`, so the downstream documents become review targets: say so with the diff. For re-pointed and new dependencies, ask the user whether the body still holds under the new dependency. This skill does not change the body, so if they say the body needs a fix, handle it as when they cannot judge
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
- **Recording dates and times, and changing the frontmatter** (ADR-063, ADR-064, ADR-078): in an existing document, only the body is written by hand. The frontmatter is changed with commands. The commands write `generated` and `verified`. They write the hash of the content to `content_sha256`, and update `modified` too. The hash covers the body, `title`, `sources` and the dependency keys. Other keys (`state`, `status`, `owner`, `due`, `stale_after`, the assessment keys and so on) are not in it. A record written by hand does not change `content_sha256`, so `validate` keeps reporting `stale-generated`
  - To change frontmatter keys of an existing document, use `adaptrace set <document> --set <key>=<value> --unset <key> --by <by> --at <datetime>`. `--set` and `--unset` can be given more than once. Show the diff as the output of running it without `--write`; get approval, then run it with `--write`. When `title` or `sources` changes, it writes `generated`; for other keys alone, it writes `modified` only. For `by`, unless the skill's steps have a rule, use the same `by` the skill writes to `generated`
  - For `sources`, give `--set sources=<title>` once for each source. It replaces the whole list, and a source with the same title keeps its `resource` and the like. Only a new source with a `resource` or `url` is written by hand and recorded with `stamp`
  - Change the dependency keys with `adaptrace link` ("When you change dependencies" below) and add `supersedes` with `adaptrace supersede` and remove it with `adaptrace link --remove`. `set` refuses these keys and the record keys (`generated`, `verified`, `modified`, `created`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`); `resource_sha256` is recorded with `review --files`
  - After changing the body of an existing document by hand, record it when you finish. Record a review with `adaptrace review`, as in "When you record a review" below. A change that is not a review (an addition to the body in the skill's steps, for example) is recorded with `adaptrace stamp <document>... --by <by> --at <datetime> --write`, which writes `generated`. Use the `by` and `at` the skill's steps decide for `generated`
  - When you create a new document by hand, write its frontmatter by hand too. Write `created: { by, at }` with the same values as the `--by` and `--at` you give `stamp`. Do not write `generated` or `modified`. Then run `stamp`, which writes `generated`, `modified` and `content_sha256`. A document with `generated` written by hand has no `content_sha256`, and `stamp` refuses the document in the entry check. When the skill's steps write `generated` by hand to keep the original time, follow those steps
  - Do not delete review request (`review_requested`) entries by hand. Settle them with `adaptrace review`, as in "When you record a review" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review`, write the records themselves. If you then change the body by hand, record it as above
  - If `stamp`, `set`, `link` or `review` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`; it writes the current time. But if the skill's steps say not to drop `--at`, follow them
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change. It also shows for errors that were there already. Check that document's errors with `adaptrace validate`; if they were there already, fix them first. If not, the change removes a target or makes a cycle: review the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. Change the keys outside the content with `set`. For a record of a review, use `review`
  - If `set` refuses with `nothing to change`, the values given are the same as the current ones. Check the keys and values to change
  - If a command refuses with a message ending in `edit it by hand`, the frontmatter has something the command cannot rewrite safely, such as a comment on a record's line or a quoted key. Show it to the user, have them fix it by hand, and run it again. Do not write `generated` or `verified` by hand even then
  - If it refuses with `--at <datetime> is in the future`, the datetime given to `--at` is later than now: check the datetime you took. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the right datetime with the user, show the fix as a diff, get approval, and run it again
  - `missing-content-hash` is a document without `content_sha256`, so a change without a record cannot be checked. It fails `validate --strict`. For a document whose `generated` this skill wrote by hand in this run, and whose hashed content has not changed since, add `content_sha256` with `adaptrace migrate <document> --by <by> --write`. The time of `generated` does not change, and `modified` is updated to the current time. If the output of `migrate` lists a document under `Still not following the rules after this`, show the user its reason and advice. Treat a document written in an earlier run as an existing document. A document `adaptrace new` created has `content_sha256`. For a document whose original dates the skill's steps keep, follow those steps. Do not change existing documents: show the user the advice in the message of `validate`. Use the `adaptrace migrate <document> --by` it advises only for documents the user checked are as their records say. An agent does not vouch for documents it did not write. For `unknown-hash-method`, do not change the documents, and tell the user to update Adaptrace. Do not write `content_sha256` or `sha256` by hand
- **The version of Adaptrace**: if the lines `stamp <document>`, `set <document>`, `link <document>`, `review <document>` and `migrate [bundle]` are not all in the command list (`Commands:`) of `adaptrace --help`, tell the user to update Adaptrace and stop the work before writing any record. If there is a bundle, once its location is settled and before writing any document, run `adaptrace migrate --bundle <bundle> --format json` without `--write`. If it prints JSON, read `config` whatever the exit code. If `config` is not `null`, the bundle is not migrated yet. Then write nothing, point the user to the migration of the whole bundle, and start the work once it is migrated. If the command ends without printing JSON, do not guess the cause: write nothing and show the user the message. The line that starts with `adaptrace:` is enough. But when the message ends with `give the bundle's root`, the `--bundle` was wrong: run it again with the bundle directory the message names. It refuses, for example, a bundle not migrated yet with changes not committed. Once the user deals with it as the message says, check again. If they do not, stop the work
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff as the output of running it without `--write`; the `content_sha256` values may be omitted. When a target is created in the same work, it cannot run yet: show the diff by hand, and after creating the target, run it without `--write` and compare it with the diff shown, apart from the dates (`at`) and `content_sha256`. If they match, write without asking again; if not, show the preview and get approval again. When a target was created in the same work, or updated in it without `--at`, leave out `--at`, so the record is not earlier than the target's `generated.at`. Get approval, then run it with `--write`. The preview needs `--by` too, so settle the ID before showing the first diff. Do not guess it from the git user name or the like; an existing record's `human:<ID>` may be offered as a candidate, but confirm it with the person. Write the targets of `--ack`, `--because` and `--add` as paths in the bundle (the leading `/` and `.md` are optional). For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. Ask before showing the preview, and decide on `--reviewed` first. If the user leaves the judgement to you ("go with your recommendation" and the like), show your recommendation and get approval; without approval, treat it as "cannot judge". If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace review <document> --because <dependency added> --by human:<ID>`. Give `--meaning-changed` when the meaning of the body changed. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `review`: without `--because`, `review` would also settle the requests to be judged at approval. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. Removing alone is no review: `link` writes neither `verified` nor `generated`, and only updates `modified` (ADR-090). The downstream documents do not become review targets. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. No review of the other dependencies is recorded, so a document `stale` listed stays listed
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you record a review** (ADR-077, ADR-067, ADR-072): record a reviewed document with `adaptrace review <document> --by human:<ID> --at <datetime>`. The command decides how to record it from the document's state: `verified` when no change was needed or only the wording was fixed, and `generated` with `--meaning-changed`. It settles the review requests (`review_requested`) in the same write. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. When the body was fixed, the preview cannot run until the approved body is written: get approval together with the body's diff. After writing the body, run the preview; if it matches what was approved apart from the dates and `content_sha256`, run it with `--write` without asking again
  - Give `--meaning-changed` only when the review changed the meaning of the body. The documents downstream then become due for review. Do not give it when no change was needed or only the wording was fixed
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, all requests are settled
  - To record a document with requests when none of them was judged, run `review` with `--keep-requests`: without it, the unjudged requests would be settled too. `--keep-requests` writes `verified` and leaves the requests. It cannot be used when the meaning of the body changed: record that with `stamp`. The requests stay
  - When the files in `resource` and `sources` were reviewed too, give `--files`. It records the current SHA-256 of the files
  - Do not run it for a document the user says they cannot judge. Leave the requests and report it as needing review
  - Record every review with `review`, a wording-only fix included. `stamp` records a change that is not a review, with `generated` (ADR-089)
  - A `status: draft` document can be recorded too. `status` does not change: approval is a separate step, changing `status` with `set`
  - `review` does not refuse a body changed by hand without a record: it records it as a wording fix with `verified`, or with `generated` when `--meaning-changed` is given. Even for a document whose body this skill did not change, check its `stale-generated` with `adaptrace validate` first. The result of a run at the start of the work is enough: the documents written after it are recorded by this skill. If the body changed, show what changed, ask the user whether the meaning changed, and then decide on `--meaning-changed`
- **When the CLI refuses** (ADR-072, ADR-088): `review` and `link` refuse when the record would also cover a change nobody reviewed. `stamp` and `set` record an edit, so they do not check this. They do not record a review of the dependencies, and `stale` keeps listing the document. Follow the message, as below
  - `is older than <dependency>, which it depends on`: that dependency changed after the document was last reviewed. The record would also mark that dependency's change as reviewed. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each dependency in the message, in addition to the `--ack` already given. If they cannot judge, do not run it; report the document as needing review
  - `stale-generated`, `its content changed after`, `its body changed after`, `its frontmatter changed after`, `its title, dependency keys or sources changed`: the content changed without a record. Ask the user what changed. Undo a frontmatter changed by hand, then change it with `set` or `link`. Record a body changed by hand with `review` or `stamp`, then run `set` or the other command again. Otherwise, record it with the command the message names, and run it again
  - `it has no content_sha256`, `its latest record is the legacy timestamp`, `has no by, or no at`, `content_sha256 is not valid`, `a review request that cannot be read`, `review_requested is not a list`: a record or a review request does not follow the rules of this version (the entry check, ADR-082). Do not change the document: show the user the advice in the message. Run `adaptrace migrate <document> --by` only when the message advises it and the user checked that the content is as its record says. Otherwise, the user reviews the whole document, and it is recorded with `adaptrace migrate <document> --reviewed --by <the user>`, with `--meaning-changed` when the meaning changed. Record it, then run the command again
  - `has no adaptrace.yml`, `adaptrace.yml has format … older than`, `the bundle is not migrated yet`: the bundle is not migrated to the data format of this version yet. `adaptrace migrate --write` on the whole bundle rewrites many documents, so the agent does not run it. Point the user to the migration, and run the command again after it
  - `newer than` (the `format` of `adaptrace.yml`), `a hash of a method a later version wrote`: a later version of Adaptrace wrote the bundle or the document. Do not change the documents or `adaptrace.yml`: tell the user to update Adaptrace
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the place to the user and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them and run it again
  - `is a draft`: for `link`, run it again without `--reviewed`
  - `has no record of its content`: `review` writes no `verified` in a document without a record. If the meaning of the body changed, run it again with `--meaning-changed`. If not, write `generated` with `stamp` first, then run it again without `--meaning-changed`. Choose `--at` as in the steps of the skill `adaptrace-review`. When `link` or `set` refuses with the same message, nobody has recorded the content of the document. Show the content to the user and ask whether it may be recorded. Once approved, record it with `stamp`, then run the same command again (ADR-090). For `--by` and `--at`, follow the rule for `stamp` in "Recording dates and times, and changing the frontmatter" above. `stamp` writes `generated`, so the dependents become review targets: say so when you ask for approval
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. Leave the position of keys that `new`, `supersede`, `sync`, `stamp`, `set`, `link` and `review` write to the CLI; do not reorder them by hand. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. For a key written by hand, if existing documents write it as a list, use a list even for one value; leave the form `set` writes as it is
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on.
3. Get the current date and time with a time zone, only once (for example, with GNU date, `date --iso-8601=seconds`). Use it for `--at` of `set`, `link`, `review` and `stamp`, and for a `modified` written by hand.
4. Ask for the ID of the person who decides the tidying (example: `sato`). Use it for `--by` of `set`, `link`, `review` and `stamp`, and `by` of a `modified` written by hand (`human:<ID>`). It is enough to ask before writing the first diff.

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

- If `via` is empty, the same document is written twice under the same key. Remove the duplicate entry. Do not use `link --remove`: it removes every entry for that target. Show the diff, and after approval remove only the duplicate by hand. The targets and the content hash do not change, so do not use `stamp`; set only `modified` to `{ by: human:<ID>, at: <datetime from step 0> }`. No command can do this, so it is an exception where the frontmatter is written by hand (`set` refuses `modified`).
- If `via` has entries, the target can also be reached through a longer path with the same key. Removing the dependency does not change which documents `impact` reaches when the target changes. However, `stale` compares only with direct targets. After removing it, when the target changes, `stale` first shows the document in the middle of the path as old, and shows this document only after that one is reviewed. Explain this difference to the user.
- If the body refers directly to the content of that target, suggest keeping the dependency to make the direct relationship explicit. If not, suggest removing it.

### Orphans (`orphan`)

| Handling | When it fits | Change |
|---|---|---|
| Add a dependency | The body or the user's explanation shows a related document | Point to the related document with a suitable key |
| Deprecate | It is no longer needed | Add `status: deprecated` with `adaptrace set` (`--set status=deprecated`). Do not change `state`. If `state` is an "in progress" value, confirm that the work may stop |
| Leave as it is | An independent document that depends on no other document (such as a project-wide policy) | No change |

- Record a stop with `status: deprecated`, not with a `state` value (such as `cancelled`). `state` stays as the progress at the time of deprecation. `list` leaves out `deprecated` documents by default, so it is not shown as in progress. The values of `state` are decided per project, and no value for stopping is defined. With `status: deprecated`, `board`, `list`, `impact` and `stale` treat the document as stopped.
- Do not change the deprecated document's own dependencies (`depends_on` and the like), because they record what the document was for.
- Tasks with `status: deprecated` are not shown in `board`. If the task has a person in charge (`owner`), say in the report that the user should tell them. The agent does not contact them.
- Find candidate dependencies by reading the bodies of documents that seem related. When there are many documents, narrow them down by the types and display names in `nodes` of `adaptrace graph --format json`. Show the basis with each candidate.
- Write the key in the dependent document. If the orphan is downstream (a task, a risk and so on), write it in the orphan. If it is upstream (a requirement, a decision, minutes and so on), write it in the downstream document that depends on it.
- Choosing the key: use `derived_from` if the document was derived from a decision, risk or similar document; `satisfies` if it satisfies a requirement; `depends_on` if it assumes another document's completion or content.

### Other warnings

- `missing-generated`: there is no last update. Do not write a date and time by guessing. In a bundle not migrated yet (no `adaptrace.yml`, or an older `format`), point the user to `adaptrace migrate --write`, which takes the dates and hashes from the git history. To tell whether it is migrated, follow "The version of Adaptrace" in "Shared conventions". If the migration refuses, show the user the message. After the migration, show the advice in the message.
- `stale-generated`: the content (the body, `title`, dependency keys, `sources`) was changed, but neither `generated` nor `verified` was changed. Ask the user whether the meaning was changed. A warning where only the body changed (`body`) is recorded with `adaptrace review <document> --by human:<ID> --at <datetime>`: give `--meaning-changed` if the meaning was changed, and leave it out for a wording fix. Without `--because`, `review` settles every review request of the document: for a document with requests, name with `--because` only the documents of the requests the user judged, If no request was judged and only the wording was fixed, give `--keep-requests`; the requests stay. If no request was judged and the meaning was changed, do not use `review`; record it with `adaptrace stamp`, and the requests stay. `review` refuses a warning where the frontmatter changed (`frontmatter`): undo a frontmatter changed by hand and redo it with `set` or `link` ("When the CLI refuses" in the shared conventions). When the user decides to keep the hand edit, record it with `adaptrace stamp`. `stamp` writes `generated`, so the downstream documents become review targets even when only the wording was changed or dependencies were only removed. Tell the user so. Check what changed from the message. The warning names the side that changed (`frontmatter` or `body`). If there is git history, check the changes with `git log -p -- <bundle>/<document>`. Check changes not committed with `git diff HEAD -- <bundle>/<document>`. For warnings where you cannot check what changed, do not suggest `verified`; report them as needing review.
- `missing-content-hash`: a document without `content_sha256`, so missed updates cannot be checked. It fails `--strict`. Do not change documents. Show the advice in the message of `validate`. Use `adaptrace migrate <document> --by` only for documents the user checked are as their records say.
- `unknown-hash-method`: a record a later version wrote. Do not change documents. Point the user to updating Adaptrace.
- For warnings not listed above, show `message` and suggest a fix as a diff.

## 3. Fix

1. Show the diffs of the items whose handling was decided, per document, and write them after approval. Even if the handling was decided in "2. Decide how to handle each item", get approval for the diff separately. Do not add keys that are not in the approved diff.
2. Change only the decided keys. Do not change `generated` (except for `stale-generated` in "Other warnings"). Change dependency keys with `link`, and other keys such as `status` with `set`. Only the exception in "Rules" (a duplicate entry) is written by hand.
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
