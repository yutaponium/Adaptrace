# adaptrace-record (English reference translation)

[Japanese original (the skill that runs)](../../skills/adaptrace-record/SKILL.md)

> This is a reference translation for English readers. Claude Code runs the Japanese SKILL.md; this file is not loaded as a skill. When the two differ, the Japanese version is correct (ADR-003).

## When the skill is used

The skill records an exchange with a customer or another party (an email, a phone call, a chat, a visit) in an Adaptrace bundle while it is fresh. It writes the date, the channel and the participants of the exchange in a `Communication` document, and turns what was agreed and the work that was asked for into documents that can be traced back to the record through `derived_from`. Use it when the user says "Record this phone call", "Keep this email from the customer", or "Record what we just agreed", or when the user hands over an email or notes on an exchange. It writes only after the user approves the content.

## adaptrace-record

Record an exchange outside a meeting in the Adaptrace bundle (`.adaptrace/` by default).
The exchange becomes a `type: Communication` document. Decisions, work and risks that come from it become documents that point to it with `derived_from`.
This is so that, when something changes later, you can trace which exchange settled what.
Create documents with `adaptrace new`. Before writing, `adaptrace new` shows the recommended keys of the type that are missing, and errors such as a dependency that does not exist.
The exact rules for keys and commands are in Adaptrace's `docs/spec/schema.md`. See the sections "Recommended keys" and "Creating a document".
They are all in the Adaptrace repository; "Shared conventions" below says where to find them. Read them when you are unsure how to proceed.

To take in meeting minutes, use the skill `adaptrace-minutes`, not this one.

## Rules

- **Do not change any file before the user approves.** Before writing, show the content of every document you will create and get approval (Adaptrace design principle 6). The drafts of the record, the documents created from it, the indexes and `log.md` may be confirmed together at once.
- If the user leaves the decision to you ("whatever you recommend"), that is not approval to write. Show your recommendation, and ask again whether you may write it.
- **Do not fill in anything the user did not say by guessing.** For the date and time, participants, person in charge, due date and `state`, use only what is in the user's account or the email. If you do not know, ask. The exceptions are the initial `state` of a new task (step 3) and the year of a due date without one (step 3). Tell the user what you filled in.
- **Do not write contact details in the bundle.** Email addresses, phone numbers and signatures go neither in the record nor in any other document. Tell the user that you left them out.
- Do not rewrite a requirement in this skill for a request that changes requirements or scope. Guide the user to take it as a change request (the skill `adaptrace-change-request`).
- Create documents with `adaptrace new`. Do not create the files directly. If `adaptrace new` shows an error, nothing is written even with `--write`. Explain the cause to the user, fix the values and run it again.
- Do not change existing documents. If the exchange says that an existing task is finished, a decision changed, and so on, show it in the report and guide the user to handle it separately (step 5). If, after approval, the user adds facts about documents created in this skill, you may add them after showing the diff and getting approval. If you change the meaning of the body after it was committed, also set `generated.at` to now.
- Commit and push only when the user asks.
- When you ask the user something, use a tool that asks with choices (AskUserQuestion) if there is one. If not, show numbered choices in text and wait for the answer.

## How to write paths

| Where | How | Example |
|---|---|---|
| A document passed to a command | The path in the bundle, without a leading `/` | `adaptrace new communications/2026-11-27-call --type Communication ...` |
| A value of a frontmatter key | The path in the bundle, with a leading `/` | `derived_from: /communications/2026-11-27-call.md` |
| A link in the body (a reference) | A path relative to that document | `[Record of the call](../communications/2026-11-27-call.md)` |

The path given to `adaptrace new` is a path in the bundle, not a path from the current directory. Writing `.adaptrace/communications/...` from the repository root is a usage error.

## Shared conventions

Conventions shared by the Adaptrace skills.

- **Writing commands**: In this skill, `adaptrace` stands for the way to run it decided in step 0. When you run a command, replace `adaptrace` with that command, written out in full every time (for example, `bun ~/tools/adaptrace/src/cli.ts validate`). Run one command at a time. Do not use shell variables, aliases, loops, chaining with `&&` or `;`, or `$?`. Some environments refuse them or ask for approval. When a command fails, the tool result shows the exit code. Read files with a file reading tool (such as Read), not with the shell. Run commands at the root of the repository you are working in, because the default location of the bundle and the paths given to commands are relative to the root.
- **Where Adaptrace's specification and guides are**: They are in the Adaptrace repository, not in the repository you are working in. Look in this order:
  1. If the way to run it is `bun <path>/src/cli.ts`, the specification is `<path>/docs/spec/schema.md` and the guides are in `<path>/docs/guide/`.
  2. For an `adaptrace` command installed with `bun add -g`, Bun's default puts them in `~/.bun/install/global/node_modules/adaptrace/docs/`.
  3. If this skill was installed as a Claude Code plugin, they are in `${CLAUDE_PLUGIN_ROOT}/docs/` (the specification is `spec/schema.md`, the guides are in `guide/`).
  4. If none of these exists or can be read, check the version with `adaptrace --version` and read `https://github.com/yutaponium/Adaptrace/tree/v<version>/docs`. If that cannot be read either, ask the user rather than guess.
  - If you are unsure about the rules for types, keys or `state` values, read the specification before writing a document.
- **`generated.by`**: If the skill's steps have a rule for `by`, follow it (for example, a review record names the person who judged). Otherwise, a document an agent wrote uses `<agent>/<model ID>` (for example, `claude-code/claude-opus-5-5`). The model ID is the identifier used in the API, not the display name. If you do not know it, use `<agent>` alone (for example, `claude-code`). If the user wants their own name, use `human:<ID>`.
- **Dates and times**: Write `generated.at` and other dates and times in ISO 8601 with a time zone (for example, `2026-11-26T10:00:00+09:00`). With GNU date, `date --iso-8601=seconds` gives it.
- **Where and how to write new keys**: If the skill's steps have a rule for the position or form (a single value or a list) of a key, follow it. Otherwise, do as follows. The order of frontmatter keys has no meaning. Follow the order in existing documents. If there is no model, follow the order in this skill's examples. Put keys that are not in the examples just before `generated`. If existing documents write a key as a list, write it as a list even with one value.
- **`log.md`**: Date headings (`## YYYY-MM-DD`) go newest first. If there is no heading for today, create it above the existing date headings. Do not put it above the file's title (`# ...`). Each line has the form `* **<label>**: <description>`. Write the label (`Creation`, `Update` and so on) in English, and the description in the same language as the bodies of the documents in the bundle. Even if there are English lines written by `init`, the description may be in the language of the bodies. One piece of work is one line: `Creation` if you created documents, `Update` if you updated them. Under the same heading, write new lines at the top.

## 0. Preparation

1. Check how to run Adaptrace. If `adaptrace --version` does not work, ask the user (for example, `bun ~/tools/adaptrace/src/cli.ts`). From here on, `adaptrace` stands for the command decided here ("Shared conventions").
   - This skill uses `adaptrace new`. If `new` is not in the list of `adaptrace --help`, tell the user to update Adaptrace, and stop.
2. Check where the bundle is. The default is `.adaptrace/` at the root of the repository. If it is elsewhere, add `--bundle <directory>` to every command from here on. If there is no bundle, say that it has to be created first with `adaptrace init`, or that existing documents have to be brought in (the skill `adaptrace-adopt`).
3. Look at the current state.
   - `adaptrace validate`: know the errors and warnings that exist before you record anything.
   - `adaptrace list --format json --columns type,status,state,owner,due,channel,occurred_at`: the existing documents. Use them to check for duplicates, to find candidate dependencies, and to see the values of `channel` already in use.
   - `adaptrace board --format json`: the values used for the `state` of tasks (the column names). `board` shows only the values in use. If there is no value meaning "not started", use `to_do`, `board`'s default.
   - Check how existing documents write `owner` (the family name in romaji, for example). Write `participants` and `owner` the same way.
4. Get the current date and time with the time zone, once (for example, `date --iso-8601=seconds` with GNU date). Use it for the date in `log.md`. It is also the candidate time zone for `occurred_at` (step 1).

## 1. Hear what the exchange was

Read the following from the user's account, an email, a pasted chat or a notes file. Ask for what is missing, all at once.

| Item | Key | Rule |
|---|---|---|
| Date and time | `occurred_at` | Write the time and the time zone (`2026-11-27T15:00:00+09:00`). A date alone gives a `validate` warning. "Around 3 pm" may be written as `15:00`. If you do not know the time, ask. If the user does not know either, leave out `occurred_at`, write the date in the body, and say so in the report. If the user has not named the time zone, show the time zone of the date and time from step 0 (`+09:00`, for example) and confirm it with the user. Do not use it without confirming, because the clock of the environment may be in UTC. For an email, use the time it was sent (`Date`), in its own time zone. |
| Channel | `channel` | One lowercase English word: `email`, `phone`, `chat`, `visit`, `web_meeting` and so on. If the bundle already uses values, follow them. |
| Participants | `participants` | A list of names or paths of stakeholder documents (`/stakeholders/...`). Write both the other side and your side. Write names the same way as `owner`. If you do not know the mapping, ask. For someone outside the organization, use the path of their stakeholder document if there is one. If not, write the name and put the company name in the body. This skill does not create stakeholder documents. Do not write contact details. |
| Title | `title` | A short sentence that shows who and what (for example, "Call from Mr. Yamada (CSV character encoding)"). |
| Content | The body | The points of the exchange. For an email, leave out quoted earlier emails, signatures and contact details. Keep facts such as "asked us to call back", without the number. Existing documents that came up may be linked in the body with relative paths (references). |

Sort what you read into the following, put it in a table, and confirm it with the user. In the table, write the words or sentences it is based on, and the type of the document to create. The user decides what to adopt (ask with multiple choice).

| Kind | Example | Step |
|---|---|---|
| The record of the exchange | The call or the email itself | Step 2. Always created. |
| Documents that come from the exchange | What was agreed (`Decision`), work asked for or promised (`Task`), a concern (`Risk`), an agreed requirement (`Requirement`) | Step 3 |
| Things to take as a change request | A formal request that changes an existing requirement or the scope | Guided in step 5. The requirement is not rewritten. |
| A request not yet formal | A request the other side said they will send formally next week | Keep it in the body of the record. In step 5, guide the user to take it as a change request when the formal request comes. |
| Updates to existing documents | A task finished, the person in charge or due date changed, a decision changed | Not changed by this skill. Shown in step 5. |

- For each candidate new document, check whether the same thing already exists. If it does, do not create a new one; show the existing document as a candidate dependency.
- Create a new `Requirement` only when the exchange agreed on it as a requirement. If a request was only made, treat it as something to take as a change request, or as a request not yet formal. If you do not know whether it is a formal request, ask.
- Write upcoming plans (the next meeting, for example) in the body of the record. Make them documents such as a `Milestone` only when the user asks.

## 2. Create the record of the exchange

1. Decide the path: `communications/<date>-<short name>` (for example, `communications/2026-11-27-call-csv`). Write `<short name>` with lowercase letters, digits and `-`. If the path exists, add `-2`, `-3`.
2. Show the draft without writing. Write one `--set` per key. For several participants, repeat `--set participants=<name>`. Keys are listed in the order the `--set` options are given. If existing documents have the same type, give them in that order.

   ```bash
   adaptrace new communications/2026-11-27-call-csv --type Communication --title "Call from Mr. Yamada (CSV character encoding)" --set occurred_at=2026-11-27T15:00:00+09:00 --set channel=phone --set participants=yamada --set participants=sato --by <agent>/<model ID>
   ```

3. Check the output.
   - If `Issues` has errors, fix the values and run it again.
   - Ask the user about the keys under `Recommended keys missing`. If they do not know, confirm with the user that the key is left out. Do not fill it in by guessing. If this heading does not appear, the recommended keys are all there.
4. Show the drafts of step 3 too, then show the user the content of all the documents together and get approval. Show the frontmatter as `adaptrace new` printed it, and the body you are going to write.
   - Keep `generated` as `adaptrace new` writes it. Even if the time is in UTC (`Z`) or the form takes several lines, do not rewrite it by hand. Both are correct. With `--write`, `generated.at` becomes the time of that run.
5. After approval, run the same command with `--write`.
6. Open the new document with a file tool and write the body after the heading. Do not change it from the body shown in item 4 of this step.
   - The body is written after `--write` because where to put a temporary file for `--body-file` differs between environments. The document is new and not committed yet, so it does not get the `validate` warning about dates (a body changed while `generated` is old).
   - Do not give a `Communication` any dependency keys. The documents that come from the exchange point to this record with `derived_from`.

```yaml
---
type: Communication
title: Call from Mr. Yamada (CSV character encoding)
occurred_at: 2026-11-27T15:00:00+09:00
channel: phone
participants:
  - yamada
  - sato
generated:
  by: <agent>/<model ID>
  at: <the time adaptrace new wrote>
---
```

## 3. Create the documents that come from the exchange

For each item adopted in step 1, show the draft with `adaptrace new` as in step 2, get approval, and create it with `--write`.

- If you show a draft before the record is written, it gets a `dependency-target` error, because the record its `derived_from` points to does not exist yet. This error alone goes away once the record is written, and the draft may be shown with it. After writing the record, run with `--write` and check that there is no error.
- The path is `<type directory>/<id>` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). Follow the naming of existing documents.
- Use the type names the bundle uses.
- Always add `--set derived_from=/communications/<record>.md`.
- The `state` of a task is the bundle's value meaning "not started". Write `owner` and `due` only when the exchange settled them. For a due date without a year ("December 2"), use the nearest such date on or after the exchange, and tell the user you filled in the year.
- Show dependencies on existing documents (`depends_on`, `satisfies` and so on) as candidates, with their grounds, only when the exchange or an existing document shows them.
- Ask the user about the keys under `Recommended keys missing`, as in step 2.
- Write the body after `--write`, as in step 2. You may link to the record with a relative path.

```bash
adaptrace new tasks/csv-columns --type Task --title "Make the list of CSV output columns" --set state=to_do --set owner=sato --set due=2026-12-02 --set derived_from=/communications/2026-11-27-call-csv.md --by <agent>/<model ID>
```

## 4. Update the indexes and the log

Write the indexes and `log.md` with a file editing tool, not with `adaptrace new`.

1. For each new document, show the diff that adds one link line `* [display name](file name)` to the `index.md` of its directory, get approval, and write it. The display name is the document's `title`.
   - If the directory has no `index.md`, create one with the heading `# <directory name in English>` (for example, `# Communications`). Give it no frontmatter.
   - Then add a link of the form `* [Communications](communications/index.md)` at the end of the root `index.md`.
2. Ask whether to record it in `log.md`. If so, write `* **Creation**: <description>` following "Shared conventions". The record and the documents created from it go in one line. The date heading is today's date in the user's time zone. If you did not confirm the time zone in step 1, show the time zone of the date and time from step 0 and confirm it.

## 5. Check and report

1. Run `adaptrace validate`. If there are more errors or warnings than in step 0, explain the cause and show a diff that fixes them.
2. Report the following together. Report in the conversation, not in a file.
   - The record you created, and the documents created from it.
   - Recommended keys the user decided not to write. Tell the user to add them when they become known.
   - The contact details and signatures you left out.
   - Things to take as a change request. Confirm who asked and when it was received, and guide the user to take it with the skill `adaptrace-change-request`. If the request is not formal yet, guide them to use the skill when the formal request comes. Mention that the change request can point to this record with `derived_from`.
   - For a request that changes a requirement, you may show the documents that need review (a task in progress, for example) with `adaptrace impact <requirement>`.
   - Things that need updates to existing documents (a task finished, a decision changed and so on). The user updates the `state` of tasks. Say that replacing a decision can be handled with the skill `adaptrace-supersede`.
