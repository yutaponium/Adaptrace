# adaptrace-supersede (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-supersede/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill replaces a decision (Decision) in an Adaptrace bundle with a new decision. It creates the new decision document, and with `adaptrace supersede` sets the old decision to `status: deprecated` and moves the documents that pointed to the old decision to the new one. It shows, as a reference judgment, whether the new decision can take over the old one's role. It reviews the moved documents and decides with the user which work that is no longer needed to stop. Use it when the user says "I want to replace this decision", "Swap out this ADR", or "We changed direction, so deprecate the previous decision". It writes only after the user approves the diff.

## adaptrace-supersede

Replace a decision in the bundle (`.adaptrace/` by default) with a new decision.
Do not rewrite the body of the old decision. Create a new decision document instead, so that the decision before the replacement and its reasons remain as a document.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6).
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation as a diff, and ask again whether you may write it.
- **Do not rewrite the body of the old decision.** In the old decision, change only `status`.
- **Do not write the reasons for the new decision or the other options considered by guessing.** Ask the user. If they do not know, leave that heading empty and tell them to fill it in later.
- Update `generated` of an existing document only when you change the meaning of its body. Change `status` with `adaptrace set`. `set` does not change `generated`; it writes only `modified`. Do not write dependency keys by hand; change them with `adaptrace link` ("When you change dependencies" in "Shared conventions"). For "Remove" in step 3, `link` writes `verified`, because the meaning has not changed. Write `generated` and `verified` with `stamp`, `link` and `review` ("Recording dates and times, and changing the frontmatter" in "Shared conventions"). `adaptrace supersede` updating the new decision's `generated.at` is the exception, because the new decision takes over the old one's role.
- **Describe dependencies in sentences, not by key names.** When you confirm something with the user, do not show only key names such as `depends_on`. Write what happens in a sentence, such as "This task will build on the new decision". You may add the key name in parentheses after the sentence.
- If the content of a requirement needs to change, do not rewrite the requirement here. Guide the user to accept it as a change request (skill `adaptrace-change-request`).
- Commit and push only when the user asks.
- Show diffs per document. You may show the diffs of several documents together and get approval once. In that case too, list which documents you will write and confirm the list.
- When the user leaves an undecided matter to you ("whatever you recommend"), show your recommendation as a proposal. Do not write it in the body as something decided.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle. No leading `/` | `adaptrace impact decisions/adr-0012-cache.md` |
| The value of a frontmatter key | Path inside the bundle. With a leading `/` | `supersedes: /decisions/adr-0012-cache.md` |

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

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, the command decided here is written as `adaptrace` ("Shared conventions").
   - If any of `supersede`, `stamp`, `set`, `link` and `review` is not in the list of `adaptrace --help`, tell the user to update Adaptrace, and stop the work.
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is elsewhere, add `--bundle <directory>` to every command from here on.
3. Run `adaptrace validate`, and note the errors and warnings that exist before the replacement.
4. Get the current date and time with the time zone, once (example: with GNU date, `date --iso-8601=seconds`). Use it for `generated.at` of new documents and for `--at` of `adaptrace supersede`. The exceptions are `link` in step 4.4 and `review` in step 4.5: run them without `--at`, and they write the current date and time
5. Ask for the ID of the person who decided the replacement (example: `hayashi`). Use it as `human:<ID>` for `--by` of `supersede`, `set`, `link` and `review`. The preview of `supersede` in step 3.1 needs it too, so settle it here. Do not guess it from the git user name or the like.

## 1. Confirm the old decision and the new decision

1. Identify the decision to replace. When the user names it by name or number, look in `nodes` of `adaptrace graph --format json` for documents whose `type` is a decision (`Decision`, `decision`, `ADR`, or whatever name the bundle uses), and confirm the path. `list --type` matches the type name exactly and also leaves out `status: deprecated` documents, so do not use it here.
2. Read the body of the old decision.
3. Make sure it is a replacement, not an update. A replacement is a change that drops the old decision for the new one, one or the other. If only part of the decision changes, it fits better to update the body of the old decision and write the history. If the user's explanation reads as a partial change, show the difference and ask which to do. If it is an update, end this skill's steps here, show the diff of the update, and get approval.
4. Check whether the new decision already exists. In `edges` of `adaptrace graph --format json`, look for a document that points to the old decision with `supersedes`. If there is one, use it as the new decision, and skip creating it in step 2.
5. If the new decision does not exist yet, ask the user about its content. If it already exists, skip these questions.
   - What it changes to (the decision)
   - Why it changes (the reasons)
   - Other options considered
   - When and where it was decided (the path of the meeting minutes document, if any)

## 2. Create the new decision document

Show the diff, and write after approval.

- Match the path and name to the existing decisions (if there are up to `adr-0012`, the next is `adr-0013`).
- Match `type` and `state` to the values the existing decisions use.
- Do not write `supersedes` or the keys taken over from the old decision (`satisfies`, `depends_on`, `blocks`). `adaptrace supersede --write` in step 4 writes them.
- If it was decided at a meeting, you may point to the minutes document with `derived_from`.
- Use the headings "Decision", "Reasons" and "Other options considered" in the body. Write only what you heard from the user.
- Write when and where it was decided in the first sentence of "Decision" (example: "Decided at the design meeting on 2026-04-08"). If there is a minutes document, link to it from the body with a relative path.
- When the user says part of the decision is not decided yet, add the heading "Open questions", and write only the matters the user named. If the user asks to leave the heading empty, do so.
- Show the title and file name of the new decision in the diff, and get the user's confirmation. The title is the substance of the decision, so do not settle it by guessing.
- Before writing, tell the user that in step 4 `adaptrace supersede` will set the old decision to `deprecated` and move the documents that depended on it. After writing the new decision, show the list of those changes and get approval again.

```yaml
---
type: Decision
title: ADR-0013 Store sessions in the database
state: accepted
created: { by: <agent>/<model ID>, at: <date and time from step 0> }
generated: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

- After writing, run `adaptrace stamp <new decision> --by <agent>/<model ID> --at <date and time from step 0> --write`.
- For the new document, add a one-line link `* [display name](file name)` to `decisions/index.md`. Do not delete or change the old decision's line.

## 3. Check the changes of the replacement

1. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --format json`. It returns the list of changes without writing. From here on, give `supersede` the same `--at` and `--by` every time, so that the time and the recorder in the diffs shown match what is written. Without `--by`, `modified.by` becomes `adaptrace/<version>`.
   - If it exits with code 2 and says `cannot change the frontmatter of <document> safely`, have the user fix that document's frontmatter by hand. You may propose the fix, but write it only after approval. Run the command again after the fix.
   - If `errors` is `true`, explain the cause of the errors in `newIssues`. It cannot be written as it is.
   - If it exits with code 2 with a message ending in `give a later --at`, the new decision or a document it rewrites has a record or request later than `--at`. The message is one of `is before <new decision>'s`, `is <new decision>'s generated.at` and `<document> has a record or request at <datetime>, later than`. Use one second after the date in the message for `--at` from then on. In later steps, replace `--at <date and time from step 0>` with this time too. The same date gives the same error.
   - If it says `was deleted or moved without a commit`, a document was deleted or moved without a commit. Whether the new decision is a moved document cannot be told. Have the user commit, then run it again.
   - If it says `then run again (moving its generated would hide it)`, the new decision's content changed without a record. Confirm the change with the user. After approval, run `adaptrace stamp <new decision> --by <by> --write` without `--at` to record it. From then on, use one second after the `generated.at` that `stamp` wrote for `--at`, and run it again. In later steps, replace `--at <date and time from step 0>` with this time too. For `by`, use the person who made the change if known, and otherwise the user's `human:<ID>`.
   - If it says `is in the future; fix it first`, `has a record in the future` or `has a record or request in the future`, the new decision's date, or the date of a record or request, is ahead of now, likely a typo. Ask the user for the right date, show the diff that fixes it, and get approval.
   - If it says `review_requested in <document> is not a list; fix it first`, the `review_requested` of that document has the wrong form. Have the user fix it by hand. You may propose the fix, but write it only after approval.
   - If you revise the body of the new decision during this work, record it with `adaptrace stamp <new decision> --by <agent>/<model ID> --at <date and time from step 0> --write`. If `--at` was changed by an error above, use that time. The new decision's `generated.at` becomes the same as the `--at` given to `supersede`. It is a revision within the same work, and it keeps the times aligned.
2. Describe the changes per document in sentences. Add the key names in parentheses after the sentences.
   - The new decision: "The new decision replaces the old one (`supersedes`)". For each value in `inherited`, write "The new decision also satisfies requirement X (`satisfies`)", "The new decision also builds on Y (`depends_on`)", or "Z cannot proceed until the new decision is done (`blocks`)".
   - Show the values in `notInherited` with the reason they are not taken over. The values in `dropped` remove the old decision from keys of the new decision that pointed to it; `supersedes` records the replacement instead.
   - The new decision's last update (`generated.at`) becomes the date and time from step 0. It is the last update of the document's content, not the day of the decision, which is in the first sentence of the body. Tell the user the difference so they do not confuse the two.
   - The old decision: "The old decision is deprecated (`status: deprecated`). Its body stays."
   - Documents moved (`relinked`): "Task A builds on the new decision instead of the old one (`depends_on`)", "Risk B arises from the new decision (`derived_from`)", "C satisfies the new decision instead of the old one (`satisfies`)", "The new decision cannot proceed until D is done (`blocks`)".
   - Say that a review request is recorded on the moved documents (`review_requested`; ADR-065, ADR-067). It records that Adaptrace rewrote them on its own. Moved documents, whatever the key, appear in `stale` until the request is settled with `review`. Writing `verified` or `generated` with `stamp` does not settle the request. A document with a value in `requested` and `requestAdded` set to `false` already has a request about the same new decision, so no new one is recorded. That request came from an earlier run, or from an earlier, different replacement. No request is recorded on a document whose `requested` is `null` (the new decision and the old decision).
3. Show, as a **reference judgment**, whether the new decision can take over the old one's role. Judge by reading the body of the new decision and the bodies of the documents taken over.
   - For each requirement taken over (`satisfies`), whether the body of the new decision reads as satisfying it. Quote the part of the body that is the basis.
   - For each moved document, whether it looks still needed or no longer needed under the new decision.
   - Say that it is a reference judgment and that the user decides.
   - If the new decision reads as not satisfying a requirement taken over, say that it is not a replacement as it is. Ask whether to fix the body of the new decision, or to drop the replacement and update the old decision.
4. Decide, **before writing**, how to handle each document to be moved (a document with `relinked`) and each document in `waiting` (Waiting for), one by one. With the reference judgment from 3, ask which of these to do.

   | Handling | When it fits | Change |
   |---|---|---|
   | Review | Still needed under the new decision, but the body assumes the old decision | Moved only. Report it as a document to review in "6. Record and report" |
   | Leave | Still needed under the new decision, and the body does not need to change | Moved. After the write, remove this replacement's review request and add `verified` (step 4.5) |
   | Stop | Work for the old decision that is no longer needed; for a risk, one that no longer exists under the new decision | Add `status: deprecated`. Not moved |
   | Remove | The work goes on but has nothing to do with the new decision; for example, its origin (`derived_from`) should not move to the new decision | Remove the old decision from the key that points to it. Not moved |

   - Record stopping with `status: deprecated`. Do not change `state`. The values of `state` are decided per project, and no value for stopping is defined. Do not change the stopped document's own dependencies (`depends_on` and the like) either, because they record what the work was for. `supersede` does not move `deprecated` documents, so a stopped document keeps pointing to the old decision.
   - A stopped document no longer appears in `list`, `board`, `impact` or `stale`. Tell the user so.
   - If another document that is not deprecated depends on the stopped document, ask whether to remove that dependency, move it to another document, or keep it as history. If kept, `adaptrace health` keeps showing it as a dependency on a deprecated document (`deprecated-target`). Find those documents in `edges` of `adaptrace graph --format json`, as edges whose `to` is the stopped document.
   - If the stopped document makes other documents wait with `blocks`, those documents no longer wait for it (`board`). In `edges` of `adaptrace graph --format json`, look for edges whose `from` is the stopped document and whose `kind` is `blocks`, and tell the user which documents it made wait. If they should wait for other work, ask whether to write that dependency.
   - If the stopped work has a person in charge (`owner`), say in the report that they should be told. Stopped work no longer appears in `board`, so they might not notice.
   - If a document in `waiting` is not needed under the new decision, stop it. If it is needed but does not need to wait for the new decision, remove it from the new decision's `blocks` after "4. Write the replacement".
5. Keep `review`, `requests` and `unreadable` for step 6. If there is `blocking` (Already blocking), ask the user whether those documents were moved by an earlier run that failed part way. If so, decide how to handle them in 4 of this step, the same as moved documents.
   - If an earlier run failed part way, the documents already moved with `depends_on`, `derived_from` or `satisfies` appear in neither `review` nor `blocking`. With `adaptrace stale --format json`, look for documents whose reason (`reasons[].kind`) is `review-requested`, with `by` set to `adaptrace/supersede` and `because` set to the new decision. `because` has a leading `/`, so compare without the leading `/`. Show them to the user, with the time of the request (`at`), as candidates moved by the earlier run. If the new decision earlier replaced another decision, the requests from that time have the same form, so have the user tell them apart by the time. Decide how to handle the documents confirmed as moved by the earlier run in 4 of this step. They already point to the new decision: for those set to "Remove" or "Stop", remove the new decision with `link --remove` in step 4.1. Those set to "Leave" or "Review" keep pointing to the new decision. The requests of "Leave" are settled in step 4.5; those of "Review" are kept and reported. `link` removes the request about the dependency removed in the same write. For "Stop", add the old decision back with `--add` at the same time as the new decision is removed.
6. Get the list of changes and the handling of each document approved. Even if the user leaves the decision to you, do not take it as approval to write.
   - If the user decides to drop the replacement, the new decision written in step 2 remains. If it is not needed, show the diffs that delete it and its line in `decisions/index.md`, and delete them after approval.

## 4. Write the replacement

Write in this order.

1. Write the documents set to "Stop" or "Remove" in step 3. Do not change `generated`. Stopped documents and removed dependencies are not moved by `supersede`.
   - For documents set to "Stop", write `status: deprecated` with `adaptrace set <document> --set status=deprecated --by human:<ID> --at <date and time from step 0>` (do not change `state`). `set` writes only `modified`. Show the diff as the output of running it without `--write`, get approval, then run it with `--write`. However, a document confirmed in step 3.5 as moved by the earlier run is first set back to the old decision with `adaptrace link <document> --remove <key>=<new decision> --add <key>=<old decision> --reviewed --by human:<ID> --at <date and time from step 0>`. The document is being stopped, so its body needs no review. If the old decision is already `status: deprecated`, `link` refuses with `is deprecated`: do not set it back, and ask the user whether to only remove the new decision with `--remove <key>=<new decision>`. If it is refused because the document is older than a dependency, say that the document is being stopped, and give `--ack` only for the dependencies the user accepts.
   - For documents set to "Remove", remove it with `adaptrace link <document> --remove <key>=<old decision> --by human:<ID> --at <date and time from step 0>` ("Rules"). For a document confirmed in step 3.5 as moved by the earlier run, remove the new decision instead of `<old decision>`. `by` is the ID of the person who judged (as in step 4.5). If `link` refuses, follow "When the CLI refuses" in "Shared conventions".
2. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --format json` again, and check that the list of changes matches what was approved. If not, show the difference to the user.
3. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --by human:<ID> --write`.
4. For documents in `waiting` that you decided need not wait for the new decision, remove them from the new decision's `blocks` with `adaptrace link <new decision> --remove blocks=<document> --by human:<ID>`. Do not give `--at`, so that it is later than the date and time of the new decision that `supersede` wrote. Only a dependency is removed, so the meaning of the new decision does not change, and `link` writes `verified`. If the new decision is `status: draft`, do not remove it from `blocks`; show it in the report: `link` would write `generated`, and the documents that depend on the new decision would need review. If `link` refuses and the user says they cannot judge, do not remove it either; show it in the report.
5. Settle the review requests of the moved documents set to "Leave". The moved documents are those with `relinked`, and those confirmed in step 3.5 as moved by the earlier run.
   - Record it with `adaptrace review <document> --because <new decision> --by human:<ID>` ("When you record a review" in "Shared conventions"). Do not give `--meaning-changed`, because the body does not change. But if the body changed without a record, ask the user, as in "When you record a review" in the shared conventions. Do not give `--at`: `review` writes the current date and time, so that it is later than the date and time of the new decision that `supersede` wrote. `review` removes this replacement's request and writes `verified`. The new decision's `generated.at` becomes newer, so without it the document appears in `stale` as older than its dependency. Run it also for a document moved only through `blocks`. Requests about other documents stay; show them in the report.
   - `by` is the ID of the person who judged, the ID asked for in step 0.
   - The preview of `review` cannot run until `supersede --write`. For the approval in step 3.6, show by hand that it writes `verified` and removes the request. After `supersede --write`, run it without `--write` and compare it with what was shown, apart from the dates (`at`) and `sha256`. If they match, run it with `--write` without asking again; if not, show the preview and get approval again.
   - Do not run it for a `status: draft` document. Tell in the report that the requests are to be judged and settled with `review` after it is approved (as in the skill `adaptrace-review`).
   - For a document with `requestAdded` set to `false`, that request was not written by this run. It came from an earlier run or an earlier, different replacement. Its `because` is the same new decision, so `review --because` settles it too. Show the entry's time (`at`) and ask the user whether this judgment may settle that request too. If not, do not run it, and report the document as you would for "Review".
   - If `review` refuses, follow "When the CLI refuses" in "Shared conventions". If the user says they cannot judge, keep the request and report the document the same as one set to "Review".
   - Show the diff for each document, get approval, then run it with `--write`. After writing, run `stale --format json` again and check the reasons left for the document. Past the review date (`expired`) and file changes (`resource-*`) are not cleared by `verified`, so report them as remaining reasons.
   - For a `blocking` document moved by the earlier run, if it has no request, do not run `review`. It was moved by an older version of Adaptrace.

- If the write fails part way, tell the user the cause. After the cause is removed, running the same command again writes the rest.
- Do not move links by editing the frontmatter yourself. Moving links by hand leads to missed ones.

## 5. Check how far the effect reaches

1. Run `adaptrace impact <new decision> --format json`. Documents at `depth` 2 or more are affected indirectly, through the moved documents. Report them as documents to review in step 6.
2. Report the documents to review from the list of `supersede` (`review`, `waiting`). Documents in `waiting` are not rewritten, so they have no request and do not appear in `stale`.
   - Documents set to "Review" have a review request, so they appear in `stale` until the request is settled. The reason in `stale --format json` (`reasons[].kind`) is `review-requested`, and `because` is the new decision. Review them and record it with `review`. The request is settled in the same write. If no change is needed, or only the wording was fixed, it writes `verified`. If the meaning of the body changed, give `--meaning-changed`, and it writes `generated`. Tell the user the review can be done with the skill `adaptrace-review`.

## 6. Record and report

1. Ask whether to record it in `log.md`. Write it after all writes are done, so that no record contradicts the facts if the replacement is dropped. If so, under today's date heading (`## YYYY-MM-DD`), write the creation of the new decision as `* **Creation**: <description>`, and the deprecation of the old decision and the moves as `* **Update**: <description>`.
2. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show the diff that fixes them.
3. Report the following together. Report in the conversation, not in a file.
   - The new decision and the deprecated old decision. The requirements and other links the new decision took over
   - The handling of each moved document (review, leave, stopped, removed)
   - Documents that need review: those set to "Review", and those `impact` in step 5 shows as affected indirectly. The review can be done with the skill `adaptrace-review`
   - That documents set to "Review" appear in `stale` until the request is settled. Among documents set to "Leave", those whose request was not settled, and those with other requests or reasons left
   - Change requests that point to the old decision with `changes` (`requests`). People decide how to handle them
   - If stopped work has a person in charge, that they should be told
   - Documents in `unreadable`: their frontmatter cannot be read, so whether they point to the old decision could not be checked
