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
- Update `generated` of an existing document only when you change the meaning of its body. When you change only `status` or dependency keys, do not change `generated`. `adaptrace supersede` updating the new decision's `generated.at` is the exception, because the new decision takes over the old one's role.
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
- **Dates and times**: write dates and times such as `generated.at` in ISO 8601 with a time zone (example: `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives one
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. If existing documents write a key as a list, use a list even for one value
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, the command decided here is written as `adaptrace` ("Shared conventions").
   - If `supersede` is not in the list of `adaptrace --help`, tell the user to update Adaptrace, and stop the work.
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is elsewhere, add `--bundle <directory>` to every command from here on.
3. Run `adaptrace validate`, and note the errors and warnings that exist before the replacement.
4. Get the current date and time with the time zone, once (example: with GNU date, `date --iso-8601=seconds`). Use it for `generated.at` of new documents and for `--at` of `adaptrace supersede`. The exception is the time of the `verified` written in step 4.5, which is taken again there.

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
generated: { by: <agent>/<model ID>, at: <date and time from step 0> }
---
```

- For the new document, add a one-line link `* [display name](file name)` to `decisions/index.md`. Do not delete or change the old decision's line.

## 3. Check the changes of the replacement

1. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --format json`. It returns the list of changes without writing. From here on, give `supersede` the same `--at` every time, so that the time in the diffs shown matches what is written.
   - If it exits with code 2 and says `cannot change the frontmatter of <document> safely`, have the user fix that document's frontmatter by hand. You may propose the fix, but write it only after approval. Run the command again after the fix.
   - If `errors` is `true`, explain the cause of the errors in `newIssues`. It cannot be written as it is.
   - If it exits with code 2 and says `is before <new decision>'s`, the new decision's date (`generated.at` or `timestamp`) is later than the time from step 0. Use that date of the new decision for `--at` from then on.
   - If it says `is in the future; fix it first`, the new decision's date is ahead of now, likely a typo. Ask the user for the right date, show the diff that fixes it, and get approval.
   - If it says `review_requested in <document> is not a list; fix it first`, the `review_requested` of that document has the wrong form. Have the user fix it by hand. You may propose the fix, but write it only after approval.
   - If you revise the body of the new decision during this work, keep its `generated.at` at the time from step 0. It is a revision within the same work, and it keeps the time aligned with `--at`.
2. Describe the changes per document in sentences. Add the key names in parentheses after the sentences.
   - The new decision: "The new decision replaces the old one (`supersedes`)". For each value in `inherited`, write "The new decision also satisfies requirement X (`satisfies`)", "The new decision also builds on Y (`depends_on`)", or "Z cannot proceed until the new decision is done (`blocks`)".
   - Show the values in `notInherited` with the reason they are not taken over. The values in `dropped` remove the old decision from keys of the new decision that pointed to it; `supersedes` records the replacement instead.
   - The new decision's last update (`generated.at`) becomes the date and time from step 0. It is the last update of the document's content, not the day of the decision, which is in the first sentence of the body. Tell the user the difference so they do not confuse the two.
   - The old decision: "The old decision is deprecated (`status: deprecated`). Its body stays."
   - Documents moved (`relinked`): "Task A builds on the new decision instead of the old one (`depends_on`)", "Risk B arises from the new decision (`derived_from`)", "C satisfies the new decision instead of the old one (`satisfies`)", "The new decision cannot proceed until D is done (`blocks`)".
   - Say that a review request is recorded on the moved documents (`review_requested`; ADR-065, ADR-067). It records that Adaptrace rewrote them on its own. Moved documents, whatever the key, appear in `stale` until the request entry is removed. Writing `verified` or `generated` does not settle the request. A document with a value in `requested` and `requestAdded` set to `false` already has a request about the same new decision, so no new one is recorded. That request came from an earlier run, or from an earlier, different replacement. No request is recorded on a document whose `requested` is `null` (the new decision and the old decision).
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
   - If an earlier run failed part way, the documents already moved with `depends_on`, `derived_from` or `satisfies` appear in neither `review` nor `blocking`. With `adaptrace stale --format json`, look for documents whose reason (`reasons[].kind`) is `review-requested`, with `by` set to `adaptrace/supersede` and `because` set to the new decision. `because` has a leading `/`, so compare without the leading `/`. Show them to the user, with the time of the request (`at`), as candidates moved by the earlier run. If the new decision earlier replaced another decision, the requests from that time have the same form, so have the user tell them apart by the time. Decide how to handle the documents confirmed as moved by the earlier run in 4 of this step. They already point to the new decision: for "Remove", remove the new decision from the key that points to it; for "Stop", set the value of the key that points to the new decision back to the old decision, then add `status: deprecated`. In both cases, also remove this replacement's request entry. Keep the other entries, and when no entry is left, remove the `review_requested` key too.
6. Get the list of changes and the handling of each document approved. Even if the user leaves the decision to you, do not take it as approval to write.
   - If the user decides to drop the replacement, the new decision written in step 2 remains. If it is not needed, show the diffs that delete it and its line in `decisions/index.md`, and delete them after approval.

## 4. Write the replacement

Write in this order.

1. Write the diffs of the documents set to "Stop" or "Remove" in step 3. Do not change `generated`. Stopped documents and removed dependencies are not moved by `supersede`.
2. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --format json` again, and check that the list of changes matches what was approved. If not, show the difference to the user.
3. Run `adaptrace supersede <old decision> <new decision> --at <date and time from step 0> --write`.
4. For documents in `waiting` that you decided need not wait for the new decision, write the diff that removes them from the new decision's `blocks`.
5. Settle the review requests of the moved documents set to "Leave". The moved documents are those with `relinked`, and those confirmed in step 3.5 as moved by the earlier run.
   - Remove this replacement's request entry from `review_requested`. This replacement's request is the entry whose `by` is `adaptrace/supersede` and whose `because` is the new decision. `because` has a leading `/`, so compare without the leading `/`. Keep the other entries. When no entry is left, remove the `review_requested` key too. The other entries are requests about other documents, so this judgment does not settle them. Show the remaining requests in the report.
   - For a document with `status: draft`, do not remove the request entry, and do not write `verified` either. In the report, tell the user to judge and remove the request when approving the document (the same as the skill `adaptrace-review`).
   - For a document with `requestAdded` set to `false`, that entry was not written by this run. It came from an earlier run or an earlier, different replacement. Show the entry's time (`at`) and ask the user whether this judgment settles that request too. Remove it only if the user says so. Otherwise keep the entry and do not write `verified` either. Report the document as you would for "Review".
   - Add `verified: { by: human:<ID>, at: <current date and time> }`. The new decision's `generated.at` becomes newer, so without it the document appears in `stale` as older than its dependency. Do not write it for a document moved only through `blocks`. The target of `blocks` is not compared as a dependency, so removing the request entry is enough to keep it out of `stale`. `by` is the ID of the person who judged. Ask for it before getting approval in step 3.6 (example: `hayashi`). For `at`, get the current date and time again here. If there is no `verified`, write the single record on one line as `verified: { by, at }`. If there is one already, keep the earlier records, make it a block list, and add the new one at the end (as the skill `adaptrace-review` does).
   - Before writing `verified`, check the document's reasons (`reasons`) with `adaptrace stale --format json`. If `older-than-dependency` has a dependency (`dependency`) other than the new decision, `verified` settles that reason too. Confirm with the user that the body holds under that dependency's change as well. If the user says they cannot judge now, do not write `verified`, and do not remove the request entry either. Report that document the same as one set to "Review". `dependency` has no leading `/`, so compare without the leading `/`.
   - Show the diff for each document, and write it after approval. After writing, run `stale --format json` again and check the reasons left for the document. Past the review date (`expired`) and file changes (`resource-*`) are not cleared by `verified`, so report them as remaining reasons.
   - For a `blocking` document moved by the earlier run, if it has no request, do not remove an entry. It was moved by an older version of Adaptrace.

- If the write fails part way, tell the user the cause. After the cause is removed, running the same command again writes the rest.
- Do not move links by editing the frontmatter yourself. Moving links by hand leads to missed ones.

## 5. Check how far the effect reaches

1. Run `adaptrace impact <new decision> --format json`. Documents at `depth` 2 or more are affected indirectly, through the moved documents. Report them as documents to review in step 6.
2. Report the documents to review from the list of `supersede` (`review`, `waiting`). Documents in `waiting` are not rewritten, so they have no request and do not appear in `stale`.
   - Documents set to "Review" have a review request, so they appear in `stale` until the entry is removed. The reason in `stale --format json` (`reasons[].kind`) is `review-requested`, and `because` is the new decision. Review them, remove the request entry, and record `verified` if no change is needed, or update `generated` if the content changed. Tell the user the review can be done with the skill `adaptrace-review`.

## 6. Record and report

1. Ask whether to record it in `log.md`. Write it after all writes are done, so that no record contradicts the facts if the replacement is dropped. If so, under today's date heading (`## YYYY-MM-DD`), write the creation of the new decision as `* **Creation**: <description>`, and the deprecation of the old decision and the moves as `* **Update**: <description>`.
2. Run `adaptrace validate`. If there are more errors than at step 0, explain the cause and show the diff that fixes them.
3. Report the following together. Report in the conversation, not in a file.
   - The new decision and the deprecated old decision. The requirements and other links the new decision took over
   - The handling of each moved document (review, leave, stopped, removed)
   - Documents that need review: those set to "Review", and those `impact` in step 5 shows as affected indirectly. The review can be done with the skill `adaptrace-review`
   - That documents set to "Review" appear in `stale` until the request entry is removed. Among documents set to "Leave", those whose request was not settled, and those with other requests or reasons left
   - Change requests that point to the old decision with `changes` (`requests`). People decide how to handle them
   - If stopped work has a person in charge, that they should be told
   - Documents in `unreadable`: their frontmatter cannot be read, so whether they point to the old decision could not be checked
