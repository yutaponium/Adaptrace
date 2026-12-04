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
| The content changed | Write `generated` with `adaptrace stamp <document> --by human:<ID> --write` | Downstream documents become review targets |
| The content did not change | Run `stamp` with `--verified` to add to `verified`. Do not change `generated`. Give `--ack <dependency>` for each upstream document read in the review (each dependency newer than the document); without it, the command refuses because the document is older | Downstream documents do not become review targets |

For a document with review requests, write it with `adaptrace settle` instead of `stamp` ("When you settle review requests" in "Shared conventions"). Do not give `--changed` if the content did not change; give it if it changed. It settles the requests and writes the record in the same write

- A document with neither `generated` nor `timestamp` has no known last update, so `progress` and `impact` cannot compare it (ADR-029). During the review, suggest writing `generated` in that document. If the content changed, use the time of writing. If it did not, use the last update time of the content as known to the user. If that is unknown, use the time of writing, and review the downstream documents too. In either case, pass it to `--at` of `stamp` to write it. If `stamp` refuses a past date with `give a later --at`, do not drop `--at`. The document has something later, such as `modified`. Without `--at`, `generated` becomes now, and every downstream document needs review. Propose writing `generated` with `--at` set to one second after the time of the document's latest record or `modified`. The content has not changed since before that time, so fewer downstream documents need review than with now. Say that the downstream documents older than that time need review
- Do not write `generated` and `verified` by hand ("Recording dates and times" in "Shared conventions"). `stamp` writes them together with the content hash, and also updates `modified`
- `by` is the person who made the review decision. Write the ID asked for in step 0 in the form `human:<id>`. Even if the document's owner (`owner`) is someone else, write the person who decided, because the agent did not make the decision on their behalf
- Run `stamp`, `link` and `settle` without `--at`, so they write the current date and time. Leave out `--at` in the command examples of "Shared conventions" too. This keeps the record of a reviewed document later than the starting document and dependencies recorded before it. The exception is a document with neither `generated` nor `timestamp`, above
- When you write dates and times by hand, such as `modified`, write them with a time zone (on GNU date, for example, `date --iso-8601=seconds`). In the diff, leave a placeholder `<time of writing>`. Get the time once just before writing, and use the same value for every document written at that time
- If a document under review has a review request (`review_requested`), judge for each request whether the content holds under the `because` document. Settle the judged requests with `adaptrace settle <document> --because <document> --by human:<ID>`. A request stays until it is settled with `settle` (ADR-067). Writing `verified` or `generated` with `stamp` does not settle it. Keep the requests not judged. How to handle requests is in "When there is a review request" below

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
- **Recording dates and times** (ADR-063, ADR-064): do not write `generated` and `verified` by hand. Write them with `adaptrace stamp`. `stamp` writes the content hash (`sha256`) into the record and also updates `modified`. If you write them by hand, the hash is missing or an old hash remains, and `validate` keeps reporting `stale-generated`
  - When you write or change the content of a document (the body, `title`, `sources`, and the dependency keys of a new document) by hand, run `adaptrace stamp <document>... --by <by> --at <datetime> --write` after you finish writing. It writes `generated`. For `by` and `at`, use the values that the skill's steps decide to write in `generated`
  - For a document you reviewed without changing its content, run it with `--verified`. It adds a record to `verified` and does not change `generated`
  - When you create a new document by hand, write `created: { by, at }` in the frontmatter. Use the same values as those you write in `generated`. Then run `stamp`. `stamp` rewrites the `generated` of the template
  - When you change only keys other than the content (`state`, `owner`, `due`, `status`, `stale_after` and so on), do not use `stamp`. Set only `modified` to `{ by: <by>, at: <datetime> }`. If there is no `modified`, add it just before `generated`
  - Do not remove an entry of a review request (`review_requested`) by hand. Settle it with `adaptrace settle`, following "When you settle review requests" (ADR-072)
  - Commands that write with `--write`, such as `adaptrace new`, `supersede` and `sync`, write these themselves. If you change the content by hand after that, run `stamp`
  - If `stamp`, `link` or `settle` refuses with `give a later --at`, the document has a record later than `--at`. Run it again without `--at`. It writes the current date and time. If the skill's steps say not to drop `--at`, follow those steps
  - If it refuses with `validate reports errors in <document> with this change`, the document has errors after the change, including errors it already had. Check that document's errors with `adaptrace validate`, and fix any it already had first. If there are none, the change leaves a missing target or makes a cycle: go over the change with the user. If it refuses with `validate reports errors` without `with this change`, fix those errors first
  - If `stamp` refuses with `its content has not changed since its latest record`, the content has not changed since the latest record. If you changed only keys other than the content, update only `modified`. To record a review, run it again with `--verified`
  - If `stamp` refuses with a message ending in `edit it by hand`, the frontmatter has a part `stamp` cannot rewrite safely, such as a comment on a record line or a quoted key. Show that part to the user, have them fix it by hand, then run it again. Do not write `generated` and `verified` by hand in this case either
  - If `stamp` refuses with `--at <datetime> is in the future`, the date given to `--at` is later than now; check the date and time you got. If it refuses with `has a record or modified in the future`, a record or `modified` of the document is later than now. Confirm the correct date with the user, show the diff of the fix, get approval, then run it again
  - Do not change documents because of `missing-content-hash` or `unknown-hash-method` from `validate --strict`. Do not write `sha256` by hand. Documents without a hash can be checked with git
- **The version of Adaptrace**: if `stamp`, `link` or `settle` is not in the list of `adaptrace --help`, tell the user to update Adaptrace and stop before writing any record
- **When you change dependencies** (ADR-072): do not write the dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `changes`) by hand. Change them with `adaptrace link <document> --add <key>=<dependency> --remove <key>=<dependency> --by human:<ID> --at <datetime>`. `--add` and `--remove` can be given more than once. Show the diff, get approval, then run it with `--write`. For `by`, use the ID of the person who judged. New documents a skill creates (written from a template, or taken in with the skill `adaptrace-adopt`) get their dependency keys written by hand. The re-pointing that `adaptrace supersede` does itself does not use `link`
  - When you add a dependency (re-pointing included), ask the user, for each document, whether the body still holds under the new dependency. If they say it holds, give `--reviewed`; it writes `verified`. If they say they cannot judge, do not give it: `link` writes a review request, which `stale` shows until it is reviewed. Report the document as needing review
  - If they say the body needs a fix too, fix the body only when the skill's steps allow changing the body. Run `link` first without `--reviewed`, fix the body, then record it with `adaptrace settle <document> --because <dependency added> --changed --by human:<ID>`. Without `--because`, requests about other documents would be settled too. For a `status: draft` document, record it with `adaptrace stamp <document> --by <by>` instead of `settle`. In a skill that does not allow changing the body, handle it as "cannot judge" and report that the body needs a fix
  - When you only remove dependencies, do not give `--reviewed`; it is refused. `link` writes `verified`. `link` also removes the review requests about the dependencies removed, unless another dependency key still names that target. Removing can also be refused when other dependencies are newer than the document (`is older than` in "When the CLI refuses")
  - For a `status: draft` document, do not give `--reviewed`. `link` writes `generated`: the document is reviewed when it is approved
- **When you settle review requests** (ADR-067, ADR-072): settle the requests of a document you reviewed with `adaptrace settle <document> --by human:<ID> --at <datetime>`. It removes the entries and writes `verified` in the same write. Show the diff, get approval, then run it with `--write`
  - `--because <document>` settles only the requests about that document. It can be given more than once. Without it, every request is settled
  - When the body was fixed in the review too, give `--changed` after fixing it. It writes `generated` instead of `verified`. With `--changed` too, the other newer dependencies are checked
  - Do not run it for a document the user says they cannot judge, nor for a `status: draft` document. Leave the requests, and report the document as needing review
- **When the CLI refuses** (ADR-072): `stamp --verified`, `link` and `settle` refuse when the record would also settle changes nobody reviewed. Follow the message
  - `is older than <dependency>, which it depends on`: that dependency is newer than the document too. Writing `verified`, or `generated` with `settle --changed`, would also count as the review against its change. Ask the user whether the body still holds under that change. If it does, run it again with `--ack <dependency>` for each. If they cannot judge, do not run it, and report the document as needing review
  - `has a review request without a hash`: there is an old review request, and what changed beside it cannot be told. Review the whole document, then settle every request with `settle`, without `--because`; give `--changed` if you fixed the body. If `link` refused, run `link` again after that. If `settle --because` refused, this is all
  - `stale-generated`, `its content changed after its latest record`: the content changed without a record. If `settle` refused and the body was fixed in this skill's review, run it again with `--changed`. Otherwise check with the user what changed, record it with `stamp`, then run it again
  - `its latest record has no hash this version reads`: there is no record with a hash this version reads: no record, an old form of one, or a hash from a later version, which `stamp --backfill` cannot write. Record it with `stamp --verified` if the user confirms the content did not change, otherwise with `stamp`, then run it again
  - `its latest record has no hash` (without `this version reads`): record that document alone, then run it again. If the user confirms the content did not change after its latest record, record it with `adaptrace stamp <document> --verified`; `generated` stays. Only when the content changed, record it with `stamp` without `--verified`; downstream documents become review targets. You may suggest `adaptrace stamp --backfill` for the whole bundle, but it writes every document in the bundle without a hash, so say that documents outside this skill change too, and run it only after approval. For a document it cannot write, check with the user and record it with `stamp`
  - `stale cannot read`, `fix it by hand`, `edit it by hand`, `fix it first`: show the part to the user, and have them fix it by hand. If a comment or quotes in the frontmatter cause it, have the user remove them, then run it again
  - `is a draft`: for `link`, run it again without `--reviewed`. For `settle`, run it for a `status: draft` document after it is approved. If approving is outside this skill, only report it
- **Where a new key goes and how to write it**: if the skill's steps have a rule for a key's position or form (one value or a list), follow it. Otherwise, do as follows. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no example, follow the order in this skill's examples. Put a key not in the examples just before `generated`. If existing documents write a key as a list, use a list even for one value
- **`log.md`**: date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, add it above the existing date headings, but not above the file title (`# ...`). Write each line as `* **<label>**: <description>`. Keep the label (`Creation`, `Update` and so on) in English, and write the description in the language of the bundle's document bodies. That is fine even if an existing line written by `init` is in English. Write one line per piece of work: `Creation` if you created a document, `Update` if you updated one. Within a heading, put new lines on top

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (example: `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` means the command decided here ("Shared conventions")
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is somewhere else, add `--bundle <directory>` to every command from here on
3. Run `adaptrace validate` and `adaptrace stale`, and note the errors and the documents reported as older that exist before the review
4. Ask for the ID of the person who makes the review decisions (example: `sato`). Use it for `by` in `generated` and `verified`
5. Confirm what triggered the review
   - **Change request**: the document of an approved change request. Check that its `state` is a value meaning approved (such as `approved`, or the value existing change requests use). If unsure, ask the user whether it was approved. If it was not approved, do not start the review.
   - **Review request**: a document whose dependencies Adaptrace rewrote (ADR-065, ADR-072): documents re-pointed by replacing a decision (`supersede`), and documents that got a dependency added with `adaptrace link`, such as documents the user could not judge in another skill. These are the documents whose reason (`reasons[].kind`) in `adaptrace stale --format json` is `review-requested`. `because` is the document that caused the rewrite (such as the new decision)
   - **Document whose content was changed**: a document changed without a change request (such as rewording a requirement). Check that the change to its content has already been written. Also check that the document's `generated` is the time of the change. If it is still old, downstream documents are not judged as older, so suggest writing `generated` with `stamp`. If there is no `generated`, suggest writing it by passing the time of the change to `--at`.
6. For a change request, run `adaptrace progress <change request>` and check whether this resumes an earlier review. If every starting document in the change request's `changes` points to the change request with `derived_from`, and `progress` shows them as `reviewed` ("starts the change"), this continues the previous review. In that case, skip "1. Show the affected documents" and "2. Update the starting documents", and continue "3. Review step by step" from the first step that is not `reviewed`. This is because refreshing the `generated` of the starting documents would make already reviewed downstream documents review targets again. If only some starting documents are not shown that way, do "2. Update the starting documents" only for those. However, if a starting document still has a review request about the change request (its `because` is the change request), the last run stopped in step 2: continue it from step 2.3. A starting document shown with "a review request left (review_requested)" only because of requests about other documents is already updated. Do not redo step 2 for it; judge its requests in "3. Review step by step". Here, do not count documents with `status: draft` ("a draft (status: draft)") that are not starting documents. A meeting draft that points at the change request with `depends_on` is listed in step 1 with the starting documents, but it is not one. The starting documents are only those in `changes`. `origin` in `progress --format json` is `true` for every document that points at the change request directly, so do not use it to tell starting documents. When the list has no starting document and only drafts and documents waiting for a draft, this is the first time. When a starting document (a document in `changes`) has `status: draft`, ask the user, before starting the review, whether to approve it. A starting document that is not approved never becomes `reviewed`, and nothing downstream of it can be reviewed. To approve it, show the diff that removes the `status` key, and write it after approval. Do not write `stable` (as in the skill `adaptrace-minutes`). If it is not approved, do not review that starting document or the documents downstream of it. Go on with the other starting documents, and report the unapproved one in "5. Report"

## 1. Show the affected documents

The starting documents are the documents where the review begins. For a change request, they are the documents in the change request's `changes`. If there are none, ask the user which documents to change. For a document whose content was changed, it is that document. For a review request, it is the request's `because` document ("For a review request" below).

1. Run `adaptrace impact <starting document> --order review`, and show the affected documents in a table in order from upstream. If there are several starting documents, run it for each
2. At this point the starting documents are not updated yet, so some documents do not have `needs review`. In the table, show all documents as review candidates
3. Even if other change requests that were rejected or deferred point to the same starting documents, do not make them review targets

## 2. Update the starting documents (for a change request)

1. Read the change request and the starting documents, and make a draft update of the starting documents. Apply only what the change request asks for
2. Add the change request to the `derived_from` of the starting document. `progress` follows the documents that point to the change request with `derived_from` as the starting documents, so without this you cannot check the review status. Do not write it by hand; add it with `adaptrace link <starting document> --add derived_from=<change request> --by human:<ID>` ("When you change dependencies" in "Shared conventions"). `<ID>` is the ID asked for in step 0. If it already points to the change request, do not add it. Do not give `--reviewed`: `link` writes a review request about the change request
3. Show the diff of the draft update of the body, and write only after approval. Do not change `generated` in the diff
4. After writing, record it with `adaptrace settle <starting document> --because <change request> --changed --by human:<ID>`. It settles the request and writes `generated`. For a starting document that already pointed to the change request and has no request about it, write `generated` with `adaptrace stamp <starting document> --by human:<ID>`. `progress` treats a starting document as updated if it is newer than the change request's `received_at`

Even if the user decides the starting document needs no update, add `derived_from` and record `verified`. `adaptrace link <starting document> --add derived_from=<change request> --reviewed --by human:<ID>` adds it and records `verified` in one write. If it already points to the change request, record it with `adaptrace settle <starting document> --because <change request> --by human:<ID>` when it has a request about the change request, otherwise with `adaptrace stamp <starting document> --verified --ack <change request> --by human:<ID>`, since the starting document depends on the change request, which is often newer. If `link` refuses, follow "When the CLI refuses" in "Shared conventions". If it decides not to record, tell the user in the report that `progress` does not count the starting document as reviewed. If `verified.at` is newer than `received_at`, the starting document counts as reviewed.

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

- If one document has several requests with different `because`, judge each request. Settle only the judged requests with `--because`. A request without `because` cannot be named with `--because`: to settle it, review the whole document including the other requests, and run `settle` without `--because`. Settling one request does not settle the others
- Before `settle`, check all the reasons of the document with `stale --format json`. If, besides the `because` document, there is a dependency newer than the document (`older-than-dependency`), read that dependency too and judge. `settle` refuses when a dependency was not checked ("When the CLI refuses" in "Shared conventions")
- Documents downstream of a document whose content changed (whose `generated` was written) are shown in `stale` as `older-than-dependency` with that document as the dependency. Add them to the documents to review. The same applies when you change a document that does not appear in `impact` (such as a document moved through `blocks`)
- If the `because` document is `deprecated`, it was replaced later. Judge under the document that replaced it (the current dependency). Run `impact --order review` for the document that replaced it. If there is no such document, handle it as when the `because` document does not exist
- For a request with no `because` (`null`), or whose `because` document is not in the bundle, the original document is not known. Show `by` and `at` as they are, and ask the user what was rewritten. Do not guess the original document. Do not run `impact`
- This skill does not settle a request on a document with `status: draft`. In "5. Report", say that the requests should be judged and settled with `settle` after the document is approved
- In the review of a change request too, `progress` does not make `reviewed` a document that has a request left whose `because` is a document the change reaches or a document that one of them replaced. It is shown as "a review request left (review_requested)" (`requested: true` in JSON). Requests with no `because` and requests whose `because` document does not exist are counted too. When reviewing that document, judge its requests by the rules above

## 3. Review step by step

Repeat the following for each step.

1. Read the bodies of the documents in that step and their targets (upstream documents). Read the upstream documents including what was updated in this session
2. For each document, put the material for the decision in a table

| Document | Suggested decision | Reason |
|---|---|---|
| `decisions/adr-0012-export.md` | Change needed | CSV must be added to the list of output formats |
| `risks/export-delay.md` | No change needed | It does not depend on the output format |

3. For documents marked "change needed", show the diff of a draft update. For documents marked "no change needed", show that `verified` will be recorded. For a document with requests, also show the requests `settle` settles ("What to record when the content changed, and when it did not" above). Documents with `status: draft` are not reviewed, so make no diff for them
4. Confirm the decision for each document with the user. If the user changes a decision, redo the diff to match
5. Write only the approved diffs. After writing, write `generated` or `verified` with `adaptrace stamp` or `adaptrace settle`. Run it separately for documents whose content changed and those whose content did not. For `--verified` and for `settle` (with or without `--changed`), give `--ack <dependency>` for each upstream document read in this step. Then run `adaptrace validate`
6. Ask whether to go on to the next step or stop here. You may show the suggested decisions and diffs for the next step together and ask "May I go ahead as is?"

- Say that the suggested decision is this agent's judgment and is material for a decision. The user decides
- Put in a draft update only the changes needed to reflect the upstream change. Do not rewrite anything else along the way
- Markdown links in the body are references, not dependencies. Add or remove dependencies (`depends_on` and so on) only when the user asks. Change them with `adaptrace link`

## 4. Check that it is finished

1. Run `progress` again (`stale` when there is no change request), and check that the review is finished. For a review request, it is finished when no `review-requested` or `older-than-dependency` reason is left on the documents first collected in "For a review request" and the downstream documents added on the way, except documents with `status: draft`. The `older-than-dependency` reasons counted here are those whose dependency is one of these documents, a `because` document, or a document that replaced one. Compare paths without the leading `/`. Report, with their reasons, the requests the user did not judge, and documents left in `stale` for other reasons, such as past the review date (`expired`) or a file change. For a change request, it is finished when every document is `reviewed`, and the starting documents in `changes` are shown as "starts the change", except these: documents with `status: draft`, documents waiting for a draft, and a starting document not approved in step 0.6 with the documents downstream of it. While drafts remain, the exit code stays 1, which is fine. Report the remaining drafts and the documents waiting for a draft in "5. Report". Without drafts, the exit code becomes 0. If no starting document is in the list, the starting documents have no `derived_from`; the same holds when "No documents depend on it yet" is shown. Even if the exit code is 0, the review is not finished
2. If any document is not yet reviewed, explain why (the upstream was changed afterward, and so on)
3. For a change request, if everything is reviewed, suggest setting the change request's `state` to the value meaning implemented. When only documents with `status: draft` and documents waiting for a draft remain, show them and ask the user whether to set it to implemented. When a starting document was not approved in step 0.6, do not suggest implemented, since it and the documents downstream of it are not reviewed. Report this in "5. Report"
   - Use the value existing change requests use. If there is none, recommend `implemented`
   - Do not change the change request's `generated`. Only `state` changes, so update only `modified` ("Recording dates and times" in "Shared conventions"). The starting documents depend on the change request through `derived_from`, so refreshing the change request's `generated` makes `stale` report the starting documents as older. Record the time the change was implemented in `log.md`
   - Show the diff, and write only after approval
4. Ask whether to record in `log.md` that the review is finished. If you add it, write it under a heading for today's date (`## YYYY-MM-DD`) in the form `* **Update**: <description>`, newest first. Write the description in the same language as the bundle's documents
5. After writing, run `adaptrace validate` and `adaptrace stale`, and check that the errors and the documents reported as older have not increased. `stale-generated` from `validate` shows documents whose content was changed without updating `generated`. Check that no document was left unrecorded with `stamp` or `settle`. Report documents the user could not judge, and `status: draft` documents, with their requests kept

## 5. Report

Report the following together.

- The documents reviewed, and the result for each (content changed, or only a review record left). The review requests settled
- The review requests left, and why (not judged, on a document with `status: draft`, the original document not known)
- The documents whose review was skipped because the upstream did not change its content
- The documents not yet reviewed, and why
- The documents left with `status: draft`, and that they are settled by approving or deprecating them. Also the documents that could not be reviewed because they wait for a draft. If setting the change request to implemented made a draft's content (such as a meeting agenda) out of date, say so too. The user decides whether to fix the draft
- The results of `validate` and `progress`
- Any documents outside the affected documents that seem to need a change, and why
