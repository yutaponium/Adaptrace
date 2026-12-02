# adaptrace-review (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-review/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

In an Adaptrace bundle, the skill reviews, from upstream down, the documents affected by an approved change request or by a document whose content was changed. It also reviews documents that Adaptrace rewrote on its own, by replacing a decision (supersede) or the like, and that `stale` shows with a review request (review-requested). For documents that need a change, it shows the diff of a draft update. For documents that do not, it leaves a review record (`verified`). Use it when the user says "I want to move the review of this change request forward", "I changed a requirement, so I want to review the related documents" "I want all of progress to be reviewed" or "I want to clear the review-requested items in stale". It writes only after the user approves the diff.

## Overview

Starting from an approved change request, a document whose content was changed, or a review request, review the affected documents from upstream down.
Follow "4. Once approved, update from upstream" in the Adaptrace guide [Updating PMBOK documents for a change request](../guide/pmbok.en.md) (`docs/guide/pmbok.md`).
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`.
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

## Rules

- **Do not change any file before the user approves.** Before writing, show the diff for each file and get approval (Adaptrace design principle 6)
- If the user leaves a decision to you ("whatever you recommend"), that is not approval to write. Show the recommendation as a diff and ask again whether you may write it
- **The user makes the review decisions.** For each document, this skill shows the material for deciding "whether a change is needed" and a draft update. The user decides whether to change the document, or to leave it unchanged and record only the review
- Do not add to a document's body, by guessing, facts that are not in the request or the documents. If you lack information needed for the update (a new due date, figures and so on), ask
- Do not change documents outside the affected documents. If you think one needs a change, put it in the report
- Commit and push only when the user asks
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if one is available. Otherwise, show numbered choices in text and wait for the answer

## What to record when the content changed, and when it did not

| Review result | Frontmatter | Effect on downstream documents |
|---|---|---|
| The content changed | Set `generated` to the current date and time (also update `by`) | Downstream documents become review targets |
| The content did not change | Do not change `generated`. Add `verified: { by, at }` with the current date and time | Downstream documents do not become review targets |

- A document with neither `generated` nor `timestamp` has no known last update, so `progress` and `impact` cannot compare it (ADR-029). During the review, suggest writing `generated` in that document. If the content changed, use the time of writing. If it did not, use the last update time of the content as known to the user. If that is unknown, use the time of writing, and review the downstream documents too
- For a single `verified` entry, write it on one line as `verified: { by: human:sato, at: <date and time> }`, on the line after `generated`. If `verified` already exists, keep the earlier records, turn it into a block-style list, and add the new entry at the end
- `by` is the person who made the review decision. Write the ID asked for in step 0 in the form `human:<id>`. Even if the document's owner (`owner`) is someone else, write the person who decided, because the agent did not make the decision on their behalf
- Write dates and times with a time zone (on GNU date, for example, `date --iso-8601=seconds`). In the diff, leave a placeholder `<time of writing>`. Get the time once just before writing, and use the same value for every document written at that time
- If a document under review has a review request (`review_requested`), judge for each request entry whether the content holds under the `because` document. Remove each judged entry in the same diff as `verified` or `generated`. When no entry is left, remove the `review_requested` key too. An entry stays until the reviewer removes it (ADR-067). Writing `verified` or `generated` does not settle the request. Keep the entries not judged. How to handle requests is in "For a review request" below

## How to write paths

| Where | How to write | Example |
|---|---|---|
| A document passed to a command | Path inside the bundle, without a leading `/` | `adaptrace progress change-requests/cr-011-csv-export.md` |
| The value of a frontmatter key | Path inside the bundle, with a leading `/` | `derived_from: /change-requests/cr-011-csv-export.md` |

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

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on
3. Run `adaptrace validate` and `adaptrace stale`, and note the errors and the documents reported as older that exist before the review
4. Ask for the ID of the person who makes the review decisions (example: `sato`). Use it for `by` in `generated` and `verified`
5. Confirm what triggered the review
   - **Change request**: the document of an approved change request. Check that its `state` is a value meaning approved (such as `approved`, or the value existing change requests use). If unsure, ask the user whether it was approved. If it was not approved, do not start the review.
   - **Review request**: a document Adaptrace rewrote on its own (ADR-065), such as a document whose dependencies were moved by replacing a decision (`supersede`). These are the documents whose reason (`reasons[].kind`) in `adaptrace stale --format json` is `review-requested`. `because` is the document that caused the rewrite (such as the new decision)
   - **Document whose content was changed**: a document changed without a change request (such as rewording a requirement). Check that the change to its content has already been written. Also check that the document's `generated` is the time of the change. If it is still old, downstream documents are not judged as older, so show a diff that updates `generated`. If there is no `generated`, suggest writing it with the time of the change.
6. For a change request, run `adaptrace progress <change request>` and check whether this resumes an earlier review. If every starting document in the change request's `changes` points to the change request with `derived_from`, and `progress` shows them as `reviewed` ("starts the change"), this continues the previous review. In that case, skip "1. Show the affected documents" and "2. Update the starting documents", and continue "3. Review step by step" from the first step that is not `reviewed`. This is because refreshing the `generated` of the starting documents would make already reviewed downstream documents review targets again. If only some starting documents are not shown that way, do "2. Update the starting documents" only for those. A starting document that points at the change request with `derived_from` but is shown with "a review request left (review_requested)" is already updated, however. Do not redo step 2 for it; judge its request entries in "3. Review step by step". Here, do not count documents with `status: draft` ("a draft (status: draft)") that are not starting documents. A meeting draft that points at the change request with `depends_on` is listed in step 1 with the starting documents, but it is not one. The starting documents are only those in `changes`. `origin` in `progress --format json` is `true` for every document that points at the change request directly, so do not use it to tell starting documents. When the list has no starting document and only drafts and documents waiting for a draft, this is the first time. When a starting document (a document in `changes`) has `status: draft`, ask the user, before starting the review, whether to approve it. A starting document that is not approved never becomes `reviewed`, and nothing downstream of it can be reviewed. To approve it, show the diff that removes the `status` key, and write it after approval. Do not write `stable` (as in the skill `adaptrace-minutes`). If it is not approved, do not review that starting document or the documents downstream of it. Go on with the other starting documents, and report the unapproved one in "5. Report"

## 1. Show the affected documents

The starting documents are the documents where the review begins. For a change request, they are the documents in the change request's `changes`. If there are none, ask the user which documents to change. For a document whose content was changed, it is that document. For a review request, it is the request's `because` document ("For a review request" below).

1. Run `adaptrace impact <starting document> --order review`, and show the affected documents in a table in order from upstream. If there are several starting documents, run it for each
2. At this point the starting documents are not updated yet, so some documents do not have `needs review`. In the table, show all documents as review candidates
3. Even if other change requests that were rejected or deferred point to the same starting documents, do not make them review targets

## 2. Update the starting documents (for a change request)

1. Read the change request and the starting documents, and make a draft update of the starting documents. Apply only what the change request asks for
2. Add the change request to the `derived_from` of the starting document. If it already points to the change request, do not add it. `progress` follows the documents that point to the change request with `derived_from` as the starting documents, so without this you cannot check the review status. If `derived_from` already exists, turn it into a block-style list and add the entry at the end
3. Set the starting document's `generated` to the time of writing. `progress` treats a starting document as updated if it is newer than the change request's `received_at`
4. Show the diff, and write only after approval

Even if the user decides the starting document needs no update, add `derived_from` and record `verified`. If `verified.at` is newer than `received_at`, the starting document counts as reviewed.

After updating the starting documents, run `adaptrace progress <change request>`. From here on, use the step numbers of `progress`. `progress` counts the starting documents as step 1. The `impact` in step 1 does not count the starting documents, so the numbers are off by one.

| Step | Document | Status | Owner |
|---|---|---|---|
| 1 | `requirements/req-7-report.md` | Starting document | sato |
| 2 | `decisions/adr-0012-export.md` | Review | sato |
| 3 | `tasks/report-export.md` | Waiting for the previous step | tanaka |

- Documents in the same step do not depend on each other, so you can review them together
- Documents that `progress` shows as `reviewed` are already reviewed, so skip them. Review `waiting` documents after the upstream steps are done
- If an upstream document did not change its content and only recorded `verified`, the downstream documents that depend only on it become `reviewed` in `progress`. The content has not changed, so they do not need a review. `impact` compares with the time of the starting documents, so it keeps showing `needs review` on these documents too, but follow `reviewed` in `progress`. When there is no change request, decide with `stale`. In the report, list the documents whose review was skipped for this reason
- During the review, the exit code of `progress` is 1. It becomes 0 when everything is reviewed. An exit code of 1 midway is normal
- A document that `progress` shows as "a draft (status: draft)" (`draft: true` in JSON) is not approved. Examples are a meeting draft made by `meeting --write` and a proposal made by `extract`. Recording `verified` does not make it `reviewed`. It stays `to review` until it is approved, with the `status` key removed, or not taken, with `status: deprecated` (ADR-063). This skill does not review it, and does not decide whether to approve or deprecate it (a draft starting document is handled in step 0.6). A meeting draft is settled when its minutes are taken in (skill `adaptrace-minutes`). While drafts remain, the exit code of `progress` stays 1. A draft itself may be shown as `waiting`, for its upstream
- Documents downstream of a draft stay `waiting` for it. `progress` shows such a document with "waits for a draft" (`waitsForDraft: true` in JSON). It is called "a document waiting for a draft". It cannot be reviewed until the draft is approved or deprecated. The last line shows the numbers of drafts and of documents waiting for a draft. This skill does not review it, and reports it in "5. Report"
- If there are many documents, ask how far to go this time. Even if you stop midway, next time you can resume where you left off with `progress`

For a document whose content was changed (when there is no change request), skip step 2 and review in the order of `impact --order review` from step 1.

### For a review request

Skip step 2. Treat the `because` document as a starting document, the same as a document whose content was changed.

1. Collect the documents to review. All documents whose reason (`reasons[].kind`) in `adaptrace stale --format json` is `review-requested` are targets. Also, for each `because` document, run `impact <because document> --order review` as in step 1, and add the documents it shows. Replacing a decision moves the new decision's `generated.at` forward, so documents that already depended on the new decision, and documents downstream of the moved documents, appear here too
2. Documents the new decision makes wait with `blocks` (`waiting` in the skill `adaptrace-supersede`) are not rewritten, so they have no request and do not appear in `impact` either. In `edges` of `adaptrace graph --format json`, look for edges whose `from` is the `because` document and whose `kind` is `blocks`, and confirm with the user whether they are still needed. `because` has a leading `/` and `from` does not, so compare without the leading `/`
3. Review from upstream, in the order of `impact`. If there are several `because` documents, review together the documents for each `because` document. If one `because` document appears in the `impact` run for another `because` document, it is downstream, so review it later. Reviewing downstream first means reviewing again when the upstream is changed later. Documents moved through `blocks` do not appear in `impact`. They have a request, so review them together at the end
4. Review each document as in step 3. The dependency keys were moved automatically, so judge whether the document's content holds under the dependency after the move

- If one document has several requests with different `because`, judge each entry. Remove only the judged entries. Removing one entry does not settle the others
- Before writing `verified` or `generated`, check all the reasons of the document with `stale --format json`. If, besides the `because` document, there is a dependency newer than the document (`older-than-dependency`), read that dependency too and judge. Both `verified` and a new `generated.at` settle those reasons as well
- Documents downstream of a document whose content changed (whose `generated` was written) are shown in `stale` as `older-than-dependency` with that document as the dependency. Add them to the documents to review. The same applies when you change a document that does not appear in `impact` (such as a document moved through `blocks`)
- If the `because` document is `deprecated`, it was replaced later. Judge under the document that replaced it (the current dependency). Run `impact --order review` for the document that replaced it. If there is no such document, handle it as when the `because` document does not exist
- For a request with no `because` (`null`), or whose `because` document is not in the bundle, the original document is not known. Show `by` and `at` as they are, and ask the user what was rewritten. Do not guess the original document. Do not run `impact`
- This skill does not settle a request on a document with `status: draft`. In "5. Report", say that the request entries should be judged and removed when the document is approved
- In the review of a change request too, `progress` does not make `reviewed` a document that has a request left whose `because` is a document the change reaches or a document that one of them replaced. It is shown as "a review request left (review_requested)" (`requested: true` in JSON). Requests with no `because` and requests whose `because` document does not exist are counted too. When reviewing that document, judge its request entries by the rules above

## 3. Review step by step

Repeat the following for each step.

1. Read the bodies of the documents in that step and their targets (upstream documents). Read the upstream documents including what was updated in this session
2. For each document, put the material for the decision in a table

| Document | Suggested decision | Reason |
|---|---|---|
| `decisions/adr-0012-export.md` | Change needed | CSV must be added to the list of output formats |
| `risks/export-delay.md` | No change needed | It does not depend on the output format |

3. For documents marked "change needed", show the diff of a draft update. For documents marked "no change needed", show the diff that adds `verified`. Include in the same diff the removal of the judged review request entries ("What to record when the content changed, and when it did not" above). Documents with `status: draft` are not reviewed, so make no diff for them
4. Confirm the decision for each document with the user. If the user changes a decision, redo the diff to match
5. Write only the approved diffs. After writing, run `adaptrace validate`
6. Ask whether to go on to the next step or stop here. You may show the suggested decisions and diffs for the next step together and ask "May I go ahead as is?"

- Say that the suggested decision is this agent's judgment and is material for a decision. The user decides
- Put in a draft update only the changes needed to reflect the upstream change. Do not rewrite anything else along the way
- Markdown links in the body are references, not dependencies. Add or remove dependencies (`depends_on` and so on) only when the user asks

## 4. Check that it is finished

1. Run `progress` again (`stale` when there is no change request), and check that the review is finished. For a review request, it is finished when no `review-requested` or `older-than-dependency` reason is left on the documents first collected in "For a review request" and the downstream documents added on the way, except documents with `status: draft`. The `older-than-dependency` reasons counted here are those whose dependency is one of these documents, a `because` document, or a document that replaced one. Compare paths without the leading `/`. Report, with their reasons, the requests the user did not judge, and documents left in `stale` for other reasons, such as past the review date (`expired`) or a file change. For a change request, it is finished when every document is `reviewed`, and the starting documents in `changes` are shown as "starts the change", except these: documents with `status: draft`, documents waiting for a draft, and a starting document not approved in step 0.6 with the documents downstream of it. While drafts remain, the exit code stays 1, which is fine. Report the remaining drafts and the documents waiting for a draft in "5. Report". Without drafts, the exit code becomes 0. If no starting document is in the list, the starting documents have no `derived_from`; the same holds when "No documents depend on it yet" is shown. Even if the exit code is 0, the review is not finished
2. If any document is not yet reviewed, explain why (the upstream was changed afterward, and so on)
3. For a change request, if everything is reviewed, suggest setting the change request's `state` to the value meaning implemented. When only documents with `status: draft` and documents waiting for a draft remain, show them and ask the user whether to set it to implemented. When a starting document was not approved in step 0.6, do not suggest implemented, since it and the documents downstream of it are not reviewed. Report this in "5. Report"
   - Use the value existing change requests use. If there is none, recommend `implemented`
   - Do not change the change request's `generated`. The starting documents depend on the change request through `derived_from`, so refreshing the change request's `generated` makes `stale` report the starting documents as older. Record the time the change was implemented in `log.md`
   - Show the diff, and write only after approval
4. Ask whether to record in `log.md` that the review is finished. If you add it, write it under a heading for today's date (`## YYYY-MM-DD`) in the form `* **Update**: <description>`, newest first. Write the description in the same language as the bundle's documents
5. After writing, run `adaptrace validate` and `adaptrace stale`, and check that the errors and the documents reported as older have not increased. `stale-generated` from `validate` shows documents whose body was changed without updating `generated`

## 5. Report

Report the following together.

- The documents reviewed, and the result for each (content changed, or only a review record left). The review requests removed
- The review requests left, and why (not judged, on a document with `status: draft`, the original document not known)
- The documents whose review was skipped because the upstream did not change its content
- The documents not yet reviewed, and why
- The documents left with `status: draft`, and that they are settled by approving or deprecating them. Also the documents that could not be reviewed because they wait for a draft. If setting the change request to implemented made a draft's content (such as a meeting agenda) out of date, say so too. The user decides whether to fix the draft
- The results of `validate` and `progress`
- Any documents outside the affected documents that seem to need a change, and why
