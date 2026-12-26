# Adaptrace schema (v1.0)

[日本語](schema.md) | English

> The Japanese version is the original. This translation follows it (ADR-003).

An Adaptrace bundle is a directory of Markdown that conforms to [OKF 0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md).
This document defines the rules that Adaptrace adds on top of OKF. The reasons for these choices are in [ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md).

## Bundle

- The default location is `.adaptrace/` at the root of the repository
- `index.md` and `log.md` are OKF reserved files. They are not concept documents
- The root `index.md` may have `okf_version: "0.2"` in its frontmatter. Other `index.md` files have no frontmatter
- `log.md` has one heading per date (`## YYYY-MM-DD`), newest first. The lines under a heading are of the form `* **<Label>**: <message>`, newest first within the heading. The label is one word of letters (`Creation`, `Update` and so on). A document named in the message is a link with a bundle absolute path (`[ADR-116](/decisions/adr-116-log.md)`). `adaptrace log` adds a line ([ADR-116](../../.adaptrace/decisions/adr-116-log.md))
- Every other `.md` file is a concept document. It needs YAML frontmatter and a non-empty `type`
- The root has a settings file, `adaptrace.yml` ([ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)). Its key `format` holds the data format version as a whole number. The version of this release is `3`. `3` divided `state` into `work_state` and `decision_state`, and added `finalized` and `amends` ([ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md), [ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)). `2` added `dependency_versions` ([ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md), [ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)). It is not a Markdown file, so it is not a concept document. OKF allows no key but `okf_version` in the frontmatter of `index.md`
- A bundle whose `format` is newer than this version is refused with `newer-format` by the commands and MCP tools that only read, too (exit code 1, [ADR-141](../../.adaptrace/decisions/adr-141-refuse-newer-format.md)). Read by the rules of this version, `validate` and `stale` could end without showing a problem. The exception is `info`, which shows `config: newer` instead of refusing. `today` with `--timezone` reads no bundle, so it does not refuse
- The key `timezone` of `adaptrace.yml` may hold an IANA time zone name, such as `Asia/Tokyo` or `UTC` ([ADR-112](../../.adaptrace/decisions/adr-112-time-zone.md)). It is optional. When Adaptrace writes the current time, it writes it with that time zone's UTC offset, such as `2026-12-15T10:00:00+09:00`. With `UTC`, or without `timezone`, it writes `Z`. This covers records and `modified`, the default time of `created`, the times of the MCP `propose_*` tools, and the date heading of `log.md`. A time given with `--at` and the like is written as given. A time zone name this version does not know, or a value that is not a string, is treated as an `adaptrace.yml` that cannot be read: writes are refused. So are an offset such as `+09:00`, an abbreviation such as `JST`, an alias of no region such as `Japan`, and the `Etc/` names such as `Etc/GMT+9` but `Etc/UTC` (`Etc/GMT+9` is UTC-9, with the sign reversed) ([ADR-114](../../.adaptrace/decisions/adr-114-today.md)). A name in the form `Area/Location`, `UTC` and `Etc/UTC` can be written. `Etc/UTC` is written with `+00:00`, not `Z`. `format` does not change. Older versions do not read `timezone` and write UTC
- The key `unrecorded_exclude` of `adaptrace.yml` may hold a list of patterns, as strings, that leave files out of the list of unrecorded files (see "List of unrecorded files" below). It is optional. `format` does not change. Older versions do not read `unrecorded_exclude`
- A bundle whose `format` is older than this version, or with no `adaptrace.yml`, is refused by the commands and MCP tools that only read, too (`older-format`, `no-config`; exit code 1, [ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)), with the advice to run `adaptrace migrate`. The exceptions are `info`, `today`, `unrecorded`, `init` and `migrate`
- The key `record_types` of `adaptrace.yml` may hold a list, as strings, of the types whose documents are not changed once finalized ([ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)). It takes the place of the default list: `Decision`, `Approval`, `Meeting`, `Communication`, `Agreement`, `Impact Assessment`, `Evidence`, `Status Report`, `Request for Proposal` and `Proposal`. Any other type is one kept up to date ([the state transitions](lifecycle.md), in Japanese)
- The key `decision_states` of `adaptrace.yml` may hold what the `decision_state` values of the project mean, as a mapping from a value to `approved`, `rejected` or `deferred` ([ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)). It adds to the defaults: `accepted` and `approved` (approved), `rejected`, and `deferred`. Any other value means undecided. Case and surrounding spaces are ignored
- A directory with `adaptrace.yml` is an Adaptrace bundle root ([ADR-083](../../.adaptrace/decisions/adr-083-bundle-root.md)), since OKF has no file every root must have. A bundle of v2.x or earlier has no `adaptrace.yml`; `adaptrace migrate` creates it

## Frontmatter

| Key | Required | Content | Origin |
| --- | --- | --- | --- |
| `type` | Required | The document type (table below) | OKF |
| `title` | | Display name | OKF |
| `description` | | One-sentence summary | OKF |
| `tags` | | List of tags | OKF |
| `status` | | `draft` / `stable` / `deprecated`. Defaults to `stable` | OKF |
| `generated` | | `{ by: <actor>, at: <datetime> }`. `at` is the last update of the content ("Last update" below) | OKF |
| `created` | | `{ by, at }`. Who created the document, and when. Used only for records and display ("Creation and modification dates" below) | Adaptrace |
| `modified` | | `{ by, at }`. Who last changed anything, content or not, and when. Used only for records and display | Adaptrace |
| `verified` | | `{ by, at }` or a list of them. A record of a review that needed no change | OKF |
| `content_sha256` | | `{ frontmatter, body }`. The hash of the content when Adaptrace last wrote or recorded it ("Content hash" below). Not written by hand | Adaptrace |
| `dependency_versions` | | The version of each dependency when the document was last reviewed ("Dependency review record" below). Not written by hand | Adaptrace |
| `health_kept` | | The suggestions of `health` that a person decided to keep ("Health check" below). Not written by hand | Adaptrace |
| `stale_after` | | The document is treated as old after this datetime | OKF |
| `review_requested` | | A list of `{ by, at, because }`: the review requests, not settled yet, for a document Adaptrace rewrote on its own ("Review requests" below) | Adaptrace |
| `resource` | | What the document represents (a URI or a path). If it is a local file, `stale` reports changes to it | OKF |
| `resource_sha256` | | The SHA-256 of the file that `resource` points to, at the time of the review | Adaptrace |
| `sources` | | List of source materials. If an item's `resource` is a local file, `stale` reports changes to it. Each item's `sha256` records the SHA-256 at the time of the review | OKF (`sha256` is Adaptrace) |
| `work_state` | | How far the work is (`todo`, `in_progress`, `done`, and so on). Used in `Task`, `Issue`, `Risk`, `Milestone` and `Change Request`. Each project decides the values | Adaptrace |
| `decision_state` | | What was decided (`proposed`, `accepted`, `rejected`, and so on). Used in `Decision`, `Approval` and `Change Request`. What the values mean is set in `decision_states` of `adaptrace.yml` | Adaptrace |
| `decisions` | | The decisions about a change request ("Recording a decision about a change request" below). Written by `decide`, not by hand | Adaptrace |
| `finalized` | | The record that the document was finalized ("The record of finalizing" below). Not written by hand | Adaptrace |
| `superseded_by`, `amended_by` | | Copies of what replaced this document, and of what amended it ("The record of finalizing" below). Not written by hand | Adaptrace |
| `received_at` | | The datetime a change request was received. It is the baseline datetime for `progress` | Adaptrace |
| `requested_by` | | The person or organization that made the change request. A name, or the path of a stakeholder document (starting with `/`). Not a dependency | Adaptrace |
| `occurred_at` | | The datetime of the meeting or exchange (`Meeting`, `Communication`) | Adaptrace |
| `participants` | | The list of people in the meeting or exchange. Names, or paths of stakeholder documents (starting with `/`). Not a dependency | Adaptrace |
| `channel` | | How the exchange took place (`Communication`): `email`, `phone`, `chat`, `visit`, and so on. Any value | Adaptrace |
| `side` | | In a stakeholder document: internal (`internal`) or customer (`customer`). Used by `meeting` | Adaptrace |
| `role` | | In a stakeholder document: the role of the person or organization | Adaptrace |
| Dependency keys | | Table below | Adaptrace |

- Write datetimes in ISO 8601 with a UTC offset (for example, `2026-10-29T10:00:00+09:00`)
- Actors follow the OKF rules. A person is `human:<id>`, an agent or tool is `<producer>/<version>`, and an automated process is `process:<id>`
- You may add other keys freely, such as `owner` or `due`. Adaptrace does not delete keys it does not know
- A key spelled close to a key in the table above or a dependency key (`depend_on`, `dependsOn`, `recieved_at`, and so on) gets a warning as a likely misspelling. As written it is not read, and a dependency would be missing from impact analysis ([ADR-047](../../.adaptrace/decisions/adr-047-key-spelling.md))
- The `state` of v3.x is not read. It was divided into `work_state` and `decision_state` ([ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)). `validate` warns about one left, with `legacy-state`
- The OKF 0.1 `timestamp` is readable, but a warning recommends moving to `generated.at`

## Types

| `type` | Content |
| --- | --- |
| `Requirement` | Requirement or customer request |
| `Acceptance` | Acceptance criteria or definition of done |
| `Decision` | Decision record (equivalent to an ADR) |
| `Task` | Work item |
| `Risk` | Risk and its response |
| `Milestone` | Milestone |
| `Change Request` | Change request |
| `Meeting` | Minutes |
| `Communication` | A record of an exchange outside a meeting (email, phone, chat, visit, and so on). [ADR-048](../../.adaptrace/decisions/adr-048-communication-type.md) |

Each project can add types. A type not in the table is not an error.
If a type in the table is written in lowercase or with hyphens (`task`, `change-request`), a warning suggests fixing the spelling.
A type one or two letters away from a type in the table (`Decison`, `Tasks`) also gets a warning as a likely misspelling. A type of seven letters or fewer with one letter replaced is not warned (`Melting`). A type two letters away is warned only when its first three letters match, or its first two letters match and only the order of letters differs (`Desicion`). `Revision` and `Retirement` are not warned. For types of four or five letters (`Task`, `Risk`), only a type with one extra letter or with two adjacent letters swapped is warned (`Taask`, `Tsak`, `Tasks`; not `Ask` or `Disk`).

## Dependency keys

The value is one path or a list of paths. `null` says there is none ([ADR-058](../../.adaptrace/decisions/adr-058-basis-keys.md)). Every key points from "the document that has the key" to "the document in the value".

| Key | Meaning | When the target changes |
| --- | --- | --- |
| `depends_on` | This document depends on the target | Review this document |
| `derived_from` | This document was derived from the target | Review this document |
| `satisfies` | This document satisfies the target (a requirement, for example) | Review this document |
| `blocks` | The target cannot proceed until this document is done | (If this document is late, the target is affected) |
| `supersedes` | This document replaces the target | (The target becomes invalid) |
| `amends` | This document changes a part of the target ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md), [ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md)) | Review this document. The documents that depend on the target are reviewed when this one is finalized |
| `changes` | This change request changes the target (the target is a starting document). [ADR-023](../../.adaptrace/decisions/adr-023-changes-key.md) | (Not propagated. On approval, add the change request to the target's `derived_from`) |

- Write paths as bundle-absolute paths that start with `/` (`/requirements/security-mfa.md`). Paths relative to the file (`../requirements/security-mfa.md`) and concept IDs without `.md` are also readable
- Markdown links in the body are references. They are handled separately from dependencies
- `supersedes` and `amends` are for documents of the types that are not changed once finalized. `amends` names one document only. Both take effect when the document is finalized

### The record of finalizing (`finalized`)

A document of a type that is not changed once finalized keeps its content after that. `finalized` records it. The states a document may have, and the commands that change them, are in [the state transitions](lifecycle.md) (in Japanese).

```yaml
finalized: { by: human:sato, at: 2026-11-20T10:00:00+09:00, supersedes: /decisions/adr-001.md, migrated: true }
```

- `by` and `at`: who recorded that it was finalized, and when
- `agreed_by`, `agreed_at`, `basis`: who agreed, the day or the time of it, and the document that shows it. Written only when given to `finalize`
- `supersedes`, `amends`: the documents that finalizing it replaced or amended. This is what is in effect. `supersedes` is a path for one, and a list for several. `amends` is one path. A rejected decision has neither
- `migrated: true`: `migrate` took the document as finalized
- `finalize`, `new --finalize` and `migrate` write it ("Finalizing a document" below)
- `revoked`: the record that it was taken back (`by`, `at`, `reason`), which `revoke` writes ("Revoking" below)
- A document that was replaced gets copies: `status: deprecated` and `superseded_by`. One that was amended gets `amended_by`. The copies are for display, and nothing is judged by them. When an edit by hand or a merge makes them differ, `validate` tells it with `copy-mismatch`, and the next command that writes the document puts them right ([ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md))

## Validation (`adaptrace validate`)

The exit code is 0 when there are no problems or only warnings, 1 when there are errors, and 2 for a wrong command or argument.

With `--strict`, it also reports the recommended keys of each type that a document lacks, as `missing-recommended` warnings, and what the last decision about a change request, and the `finalized` of a decision, an approval or an agreement, do not tell of the agreement, as `missing-agreement`, and exits 1 on any warning, except an `invalid-datetime` for an `occurred_at` with only a date, which is kept when the time is unknown ([ADR-052](../../.adaptrace/decisions/adr-052-meeting-keys.md), [ADR-062](../../.adaptrace/decisions/adr-062-occurred-at-date-only.md)), and these: `unknown-hash-method`, a record a later version wrote, which this version cannot fix (but a document nothing else checks fails as `missing-content-hash`, so CI does not miss it), and `broken-link` in a `log.md` at any level, a record whose old entries may link to documents deleted later ([ADR-057](../../.adaptrace/decisions/adr-057-validate-strict.md)), and `missing-recommended` for `occurred_at`, since the time of a meeting or an exchange may be unknown, and that is better than a guessed time ([ADR-059](../../.adaptrace/decisions/adr-059-occurred-at-warning.md)), and `missing-agreement` for `finalized`, to which nothing can be added after (the preview of `finalize` tells it in `confirm` before; the last decision about a change request still fails, as `decide` records it again). The recommended keys are checked only in documents that are neither drafts nor retired. `changed-after-approval`, `missing-agreement`, and `decision_state` in `invalid-decisions` leave out retired documents. Other warnings cover every document, except those the table below says are not checked. Use it to check files an agent wrote directly, and in CI. The MCP `validate` returns the same warnings with `strict: true`.

`--format json` returns `severity`, `code`, `file`, `line` and `message` for each issue. An issue whose `message` includes what to do about it also returns `summary` (a short line of what is wrong) and `advice` (what to do). These are `stale-generated`, `missing-generated`, `missing-content-hash`, `non-json-content`, `dependency-deadlock`, and the codes marked "lifecycle" in the table below for now. `message` stays whole, as before. `summary` is meant for a list such as an editor's, with `advice` shown apart. The MCP `validate` returns the same.

`stale-generated` and `missing-generated` also return `records`, the commands that record the document as it is ([ADR-130](../../.adaptrace/decisions/adr-130-record-quick-fix.md)). For a document with a record, a `stale-generated` whose body alone changed returns `["review", "stamp"]`. A `stale-generated` whose frontmatter changed, and the `stale-generated` and `missing-generated` of a document with no record, return `["stamp"]`, as `review` refuses a frontmatter changed without a record, and a document with no record without `--meaning-changed` ([ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)). For a finalized or a retired document, only the commands its phase allows are returned ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)). When both commands would refuse the document, `records` is left out. When the phase allows neither, `advice` tells what to do instead. An editor decides by `records`, not by the words of `message`, whether to offer a record.

Body links are checked in `index.md` and `log.md` as well as in concept documents.
Links are read as the CommonMark specification reads them ([ADR-121](../../.adaptrace/decisions/adr-121-commonmark-parser.md)). It reads links of the form `[text](target)` and reference-style links (`[text][1]`, `[text][]`, `[text]`). For a reference-style link, the target of its first definition (`[1]: target`) is checked on the line where the link is used. A target that contains spaces is enclosed in `<...>` (`[text](<my file.md>)`). Links in code blocks, inline code and HTML comments, and escaped brackets (`\[a](b)`), are not read as links. Images, autolinks (`<https://...>`), footnotes (`[^1]`) and the checkbox at the start of a list item (`- [x]`) are not treated as links either. A body with quotes, lists, images or emphasis nested extremely deep takes seconds to minutes to parse. As with other Markdown tools, there is no limit (a known limit).

| Severity | Code | Content |
| --- | --- | --- |
| error | `frontmatter` | The frontmatter is missing, not closed, or not readable as YAML |
| error | `missing-type` | `type` is missing or empty |
| error | `index-frontmatter` | `index.md` has frontmatter that is not allowed |
| error | `log-date` | A date heading in `log.md` is not `YYYY-MM-DD` |
| error | `invalid-dependency` | The value of a dependency key is not a path, a list of paths or `null` |
| error | `dependency-target` | The target does not exist, is not a concept document, or is outside the bundle |
| error | `non-json-content` | A content key is not in the simple forms (a one-line scalar, a one-line list, a block list of those, and so on), or has a value parsers read differently (see "Content hash" below) |
| error | `dependency-cycle` | The review chain (`depends_on`, `derived_from`, `satisfies`) or `supersedes` forms a cycle. For the review chain, only a cycle of documents neither finalized nor retired counts |
| error | `invalid-finalized` | The form of `finalized` is wrong (lifecycle) |
| error | `phase-unknown` | The phase of a document cannot be told for another reason, such as a wrong copy. When `record_types` or `decision_states` of `adaptrace.yml` cannot be read, this is told once, of `adaptrace.yml` (lifecycle) |
| error | `invalid-replacement` | A document of a type kept up to date has `supersedes` or `amends`, or is named by one. Or `amends` names more than one document (lifecycle) |
| error | `target-not-finalized` | `supersedes` or `amends` of `finalized` names a document with no `finalized` (lifecycle) |
| error | `finalized-mismatch` | `supersedes` or `amends` of a finalized document is not what its `finalized` records. A rejected decision is not checked (lifecycle) |
| warning | `copy-mismatch` | A copy (`status`, `superseded_by`, `amended_by`) is not what the documents that replace or amend this one tell (lifecycle) |
| warning | `legacy-state` | The `state` of v3.x is left (lifecycle) |
| warning | `decision-state-mismatch` | The `decision_state` of a draft means approved or rejected, or that of a finalized document means neither (lifecycle) |
| warning | `invalid-decisions` | `decisions` of a change request is not a list of entries with `state`, `by`, `at` and `content`, and what changed after the decision is not checked. Or `decision_state` is not what the last decision tells (lifecycle) |
| warning | `changed-after-approval` | The last decision about a change request approved it, and its meaning or its dependencies (`changes` included) changed after that, or its `resource` leads to another file or URL. Or a merge brought a text, or a record of the `resource` file, that was not approved (lifecycle) |
| warning | `older-hash-method` | `content_sha256` is of the earlier method (`v1`), as merging a branch of the earlier format brings in. `adaptrace migrate` on the whole bundle moves it (lifecycle) |
| warning | `okf-version` | `okf_version` is not 0.2 |
| warning | `type-spelling` | A type in the table is written in lowercase or with hyphens, or a type is one or two letters away from a type in the table |
| warning | `key-spelling` | A key is spelled close to a known key, such as a key in the "Frontmatter" table or a dependency key (see "Misspelled keys" below) |
| warning | `invalid-status` | `status` is not an OKF lifecycle value |
| warning | `legacy-timestamp` | `timestamp` is used |
| warning | `invalid-generated` / `invalid-verified` / `invalid-datetime` | The form of `generated`, `verified`, `stale_after`, `received_at` or `occurred_at` is wrong. An `occurred_at` with a date only is reported as having no time, and does not change the exit code even with `--strict` ([ADR-062](../../.adaptrace/decisions/adr-062-occurred-at-date-only.md)) |
| warning | `invalid-sources` | `sources` is not a list of mappings. Such a value is not tracked by `stale` nor counted as the basis among the recommended keys |
| warning | `dependency-deadlock` | Documents wait for each other ("Deadlocks" below) |
| warning | `broken-link` | A body link target does not exist. OKF allows broken links, so this is a warning |
| warning | `missing-resource` | The local file that `resource` or `sources[].resource` points to does not exist or is not a regular file ("Non-Markdown files" below). Not the file `fixed-file-changed` tells of |
| warning | `resource-in-bundle` | `resource` names a Markdown file in the bundle: a document, `index.md` or `log.md`. Finalized documents, retired documents and versions (documents with `snapshot`) are not checked, as their `resource` cannot be changed. One whose phase cannot be told is checked once `phase-unknown` is fixed ("Non-Markdown files" below) |
| warning | `fixed-file-changed` | The `resource` file of a finalized document is not as its `resource_sha256`, or is missing. A document retired since is checked too. A `resource` that names a document of the bundle is not, as the records Adaptrace writes change it. Put the file back to clear it; a new content goes in a new document with a file of its own (lifecycle) |
| warning | `invalid-sha256` | `resource_sha256` or `sources[].sha256` is not a string of 64 hex digits |
| warning | `unlinked-sha256` | A SHA-256 is recorded, but the value it belongs to cannot be read as a local file (for example, it was written as `/pm/...`). It is not tracked |
| warning | `missing-generated` | Neither `generated.at` nor `timestamp` exists. The last update of the content is unknown ("Last update" below). This includes documents with only `verified`, and documents whose `generated` has no `at`. A document with a wrongly formatted `at` is reported by `invalid-datetime`. Only `validate` in the CLI and MCP checks this |
| warning | `invalid-created` / `invalid-modified` | `created` or `modified` is not a mapping with a non-empty `by` and an `at` with a UTC offset. A key written as `null` is not warned about. `migrate` and `propose_update` do not rewrite them, so fix them by hand ("Creation and modification dates" below) |
| warning | `invalid-review-requested` | `review_requested` is not a list, or has an entry without a non-empty `by` or without an `at` with a UTC offset, or a `because` that does not start with `/`. `because` may be left out or `null`. A `because` naming a document that no longer exists is not warned about ([ADR-065](../../.adaptrace/decisions/adr-065-review-requested.md)) |
| warning | `stale-generated` | The content (the body, `title`, a dependency key, `sources`) changed, but neither `generated` nor `verified` changed ("Detecting missed updates" below). Only `validate` in the CLI and MCP checks this, by `content_sha256`. A document without `content_sha256` is not checked (`missing-content-hash`) |
| warning | `missing-recommended` | A recommended key of the type is missing (see "Recommended keys" below). Checked only with `--strict` |
| warning | `missing-agreement` | The last decision about a change request, or the `finalized` of a `Decision`, an `Approval` or an `Agreement`, lacks `agreed_by`, `agreed_at` or `basis` (lifecycle). Retired documents, a value that means undecided and documents with `migrated: true` are left out. Checked only with `--strict` |
| warning | `invalid-dependency-versions` | `dependency_versions` is not a mapping from paths starting with `/` to entries of `by`, `at`, `verified`, `standing`, `to`, `amended` and `of` ("Dependency review record" below) |
| warning | `invalid-health-kept` | `health_kept` is not a list of `{ code, kind, to, reason, by, at }` ("Recording the suggestions kept" below). `health` does not read it |
| warning | `invalid-content-hash` | `content_sha256` is not a mapping with the two keys `frontmatter` and `body`, or a `v1:` or `v2:` value is not followed by 64 lowercase hexadecimal digits, or a value does not start with a method name ("Content hash" below) |
| warning | `unknown-hash-method` | `content_sha256` uses a method this version does not know (`v3:` and so on). That document is not checked. It does not change the exit code, even with `--strict`. That document is shown as `missing-content-hash` too |
| warning | `missing-content-hash` | A document with a record (`generated`, `verified`) or a review request has no `content_sha256`. Also shown when `content_sha256` uses an unknown method (with `unknown-hash-method`). A change without a record is not checked in this document (no `stale-generated`). `adaptrace migrate` adds it ("Migrating a bundle" below). The commands that write refuse this document ("The entry check" below). Up to v2.x, it was shown only with `--strict`, and the document was checked with git |

### Misspelled keys

OKF allows unknown keys, so a misspelled dependency key is not an error. The dependency is treated as absent and is missing from `impact` and `stale`.
So the following keys get a `key-spelling` warning ([ADR-047](../../.adaptrace/decisions/adr-047-key-spelling.md)). Letters are counted without separators (`_`, `-`, spaces). A warning that takes a key for a dependency key is given only when the value is a path or a list (`blocked: true` is not warned).

- Ignoring case and separators (`_`, `-`, spaces), the key equals a known key (`dependsOn`, `derived-from`)
- The key is a known key with an `s` added or removed (`block`, `tag`)
- The key has six or more letters and has one extra or missing letter, or two adjacent letters swapped, compared with a known key (`depend_on`, `recieved_at`, `work_stat`)
- The key has eight or more letters and one letter replaced (`supercedes`)
- Both the key and the known key have nine or more letters, the same first three letters, and are two letters apart (`depends_to`)
- The key is another word for a dependency (`dependencies`, `depends`, `depend`, `derived`, `satisfy`, `blocking`)
- The key states a dependency from the other side (`blocked_by`, `blocked`, `blocks_on`, `blocks_by`, `blocker`, `superseded`, `satisfied_by`, `satisfied`, `satisfiers`, `depended_on`, `dependents`, `derived_by`, `changed_by`, and so on). Adaptrace records a relation on one document only: write the matching key on the other document. `blocked_by` and the like can also be written as `depends_on` on this document

The known keys are the keys in the "Frontmatter" table, the dependency keys, `okf_version`, `timestamp`, and `owner`, `due`, and `backlog`, which commands read.

The following keys are taken to mean something else and are not warned.

- A key of five letters or fewer that differs by one letter other than a plural `s` (`size`)
- A key of seven letters or fewer with one letter replaced, at the same length as a known key (`charges`, `chances`). One replaced letter often makes another word in short words
- A known key with words added (`description_en`, `verified_by`)
- A non-dependency key with a whole word replaced by another (`requested_at`, `received_by`)
- `changed`, which is often a date

### Deadlocks

`blocks` and `depends_on` both express a "waits for" relation.

- `A blocks B`: B waits for A
- `A depends_on B`: A waits for B

If these "waits for" relations form a cycle that contains at least one `blocks`, no document can proceed. This is a deadlock.
For example, if `A depends_on B` and `A blocks B` both exist, A and B wait for each other.

A deadlock is a warning, not an error ([ADR-009](../../.adaptrace/decisions/adr-009-deadlock-warning.md)). It can occur temporarily while planning.
The warning shows who waits for whom. It then suggests removing one dependency, or splitting a document so that part of the work can start.

A cycle of `depends_on` alone is an error, as a cycle in the review chain (`dependency-cycle`).

Deadlock detection also counts retired documents. `board` does not treat a cancelled Task as something to wait for, so a deadlock that includes a cancelled Task does not appear in `board`. Removing the dependencies of the cancelled Task clears the warning.

## Graph (`adaptrace graph`)

- `--format mermaid` (default): a Mermaid `graph LR`. Dependencies are solid lines. With `--references`, body links are added as dotted lines
- `--format json`: `nodes` (path, ID, type, display name, `status`, and the `work_state` and `decision_state` that the type has), `edges` (`from`, `to`, `kind`), `backlinks` (incoming edges per document)

## Last update

Impact analysis and staleness detection compare the "last update" of documents ([ADR-010](../../.adaptrace/decisions/adr-010-last-updated.md), [ADR-029](../../.adaptrace/decisions/adr-029-no-git-dates.md)).

1. `generated.at`
2. If missing, the old `timestamp`
3. If both are missing, "unknown". It is not compared

Git commit dates are not used. They are not fixed until a commit is made, and they change with the clone depth. The result is the same wherever it runs.
`validate` warns about a document with neither `generated` nor `timestamp` with `missing-generated`. A bundle that filled in the last update from git dates is migrated once with `adaptrace migrate` ("Migrating a bundle" below).

Only ISO 8601 datetimes with a UTC offset are read.
Values such as `2026-10-29` or `2026-10-29 10:00` would give different results depending on the time zone of the environment. They are therefore treated as "no datetime" (validate also warns).

If a review finds that no change is needed, leave `generated` as it is and set `verified: { by, at }` to the current datetime ([ADR-020](../../.adaptrace/decisions/adr-020-verified-review.md), [ADR-021](../../.adaptrace/decisions/adr-021-verified-review-followup.md)). A review is recorded with `adaptrace review` ("Recording a review" below, [ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)).

- A document's "reviewed datetime" is the newer of the content's last update and `verified.at`. When `verified` is a list, the newest `at` is used
- Whether a document is old is decided by comparing each target's version now with the version recorded in `dependency_versions` (see "Dependency review record" below, [ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)). This is the same in `impact`, `stale` and `progress`. The reviewed datetime is for display
- So a review alone does not make the documents that depend on it old. When the content changes, `generated` is updated, so the documents that depend on it become review candidates
- For a document with no content datetime and only `verified`, the oldest `verified.at` is used as the content's last update. This keeps the content datetime from moving forward with each review
- When adding `verified`, keep the earlier records and append to the end of the list
- The `verified` proposal of `assess` changes only the `verified`, `modified`, `content_sha256` and `dependency_versions` lines. For a one-line `verified: { ... }` and a block-style list, other lines and comments are kept. For any other form, the `verified` part is rewritten. If a record cannot be added without losing earlier records (a quoted key, for example), no draft is made and an error is returned
- The output shows the reviewed datetime as "reviewed" (`reviewed` in JSON)

### Content changes

`generated` moves forward only when the content changes ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). This follows the OKF 0.2 definition ("the content's last meaningful change"). Adaptrace counts these changes as content changes.

- The body
- `title`
- The dependency keys (`depends_on`, `derived_from`, `satisfies`, `blocks`, `supersedes`, `changes`, `amends`)
- `sources`

A change to other keys only (`work_state`, `decision_state`, `owner`, `due`, `status`, `tags`, `stale_after` and so on) does not move `generated`. Setting a Task to `done` does not make the documents that depend on it old.

- The values as read are compared. Differences in writing (a single value versus a list of only that value, quotes or none) and blank lines before the body and whitespace at its end do not count as changes. The indent of the first line does count. A missing key, a key with no value and an empty list are all treated the same, as "no targets"
- The dependency keys are compared as the set of documents they point to. Order, relative paths versus bundle absolute paths, the presence or absence of `.md`, and duplicates of the same document do not count as changes
- The `sha256` of each `sources` entry is a review record, so it is not part of the content
- `type` and `resource` are not part of the content either. A change in the file that `resource` points to is reported by `stale` as `resource-changed`
- How each feature writes the datetimes is shown in a table in the next section, "Creation and modification dates"

### Creation and modification dates

`created` and `modified` are keys added by Adaptrace ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). They are used only for records and display, not in the calculations of `impact`, `stale` and `progress`. Those compare the versions in `dependency_versions` (ADR-088).

- `created: { by, at }`: who created the document, and when
- `modified: { by, at }`: who last changed anything, and when. It moves forward on a content change and on any other change, including adding `verified` and removing a review request
- When a document is created, `created`, `modified` and `generated` get the same value, and are placed in this order where `generated` goes
- When `modified` is added to an existing document, it is placed just above `generated`
- Both are recommended keys of every type ("Recommended keys" below). `validate` also checks their form. If `by` is not a non-empty string, or `at` is not ISO 8601 with a UTC offset, it warns with `invalid-created` or `invalid-modified`. When the datetime is unknown, write `null`
- The pseudo-column `updated` of `list` still shows the last update of the content. The new keys are read with `--columns created.at,modified.at`

The features that write set the datetimes as follows.

| Feature | `created` | `modified` | `generated` |
| --- | --- | --- | --- |
| `new`, `extract`, `meeting`, MCP `propose_document` | Written | Written | Written |
| `sync` (newly imported tasks) | Written | Written | Written |
| `sync` (import into an existing task) | Not changed | Moved forward | Moved forward only when the title or body changes. A change of `depends_on` alone is recorded as `link` records it (see "Conversion with Backlog.md" below) |
| `sync` (export and recording the pairing) | Not changed | Moved forward | Not changed |
| MCP `propose_update` | Not changed | Moved forward | Moved forward only when the content changes |
| `assess` (`none`, `minor`) | Not changed | Moved forward | Not changed. `verified` is added |
| `assess` (`major`) | Not changed | Moved forward | Moved forward |
| `stamp` | Unchanged | Moved | Moved |
| `migrate` | Written only when missing | Written when missing, or when older than the `generated` it writes. Moved in a document that gets `content_sha256` | Written only when missing. `content_sha256` is added |
| `migrate --reviewed` | Written when missing (the earliest record) | Moved | Unchanged. A `verified` entry is added. Moved with `--meaning-changed`, where no usable `generated` is left, and where a key was changed by hand |
| `set` | Unchanged | Moved | Moved only when `title` or `sources` changes. Unchanged for a finalized document |
| `link` | Unchanged | Moved | Unchanged. A review request or `verified` is added. Moved for a draft |
| `review` | Unchanged | Moved | Unchanged. `verified` is added. Moved with `--meaning-changed` |
| `decide` | Unchanged | Moved | Unchanged |
| `finalize` | Unchanged | Moved. Unchanged in the documents it replaces or amends | Unchanged |
| `revoke` | Unchanged | Moved. Unchanged in the documents that lose a copy | Unchanged |

`by` is the actor given with `--by` or the MCP `by`. The default is `adaptrace/<version>`. `stamp` and `migrate` with documents, `set`, `link`, `review`, `decide`, `finalize`, `revoke` and `new --finalize` need `--by`. The exception is the dates a whole-bundle `migrate` writes, which use `process:git` or the `by` of `generated`, `verified` or `review_requested` written in the document ("Writing dates" below).

### Detecting missed updates

`validate` warns with `stale-generated` about a document whose content changed while neither `generated` nor `verified` changed ([ADR-029](../../.adaptrace/decisions/adr-029-no-git-dates.md), [ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). The content is the body, `title`, the dependency keys and `sources`.

A document with `content_sha256` is checked by the hash, without git ([ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md), [ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md), [ADR-086](../../.adaptrace/decisions/adr-086-content-baseline.md)).

- `content_sha256` is the hash of the content when Adaptrace last wrote or recorded it ("Content hash" below). No dates are used
- When the hash of the content now is `content_sha256`, there is no warning: nobody changed the content after Adaptrace wrote it
- When it differs, `stale-generated` is shown, with the side that changed (`frontmatter` or `body`). The advice follows the side: for the frontmatter, undo the change and make it with `set` or `link`, or record it with `stamp`; for the body, record it with `review` or `stamp` ([ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)). A changed content cannot be recorded for a finalized or a retired document, so the advice is to undo it
- Content set back by hand to how it was at an earlier record is warned about too, since it differs from `content_sha256`
- Removing a review request (`review_requested`) by hand does not cause a warning: a request is not content, and Adaptrace's rewrite is already recorded in `content_sha256` (ADR-086)
- Do not update `generated` or `verified` by hand: record a review with `adaptrace review`, and other changes with `adaptrace stamp`. A record written by hand does not change `content_sha256`, so the warning stays. Do not write `content_sha256` by hand either

A change without a record is not checked in a document without `content_sha256`. `validate` shows a document with a record or a review request as `missing-content-hash`, which fails `--strict`. Add it with `adaptrace migrate` ("Migrating a bundle" below). The commands that write refuse such a document ("The entry check" below). Up to v2.x, such a document was checked with the git history. That check, and the guess that told a rewrite by `supersede` apart, were removed in v3.0.0 ([ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md), [ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md), [ADR-075](../../.adaptrace/decisions/adr-075-release-v2.md)).

- Updating `generated` when the meaning changed, or `verified` for a wording fix only, clears the warning
- This check, `missing-generated` and `missing-content-hash` are added by `validate` in the CLI and MCP. They are not part of the check on MCP draft updates

### Content hash

The document's key `content_sha256` holds the hash of the content when Adaptrace last wrote or recorded it ([ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md), [ADR-070](../../.adaptrace/decisions/adr-070-content-hash-split.md), [ADR-086](../../.adaptrace/decisions/adr-086-content-baseline.md)). It is used to detect missed updates. It detects changes; it does not prevent tampering.

```yaml
generated: { by: human:alice, at: 2026-12-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v2:3a7f...", body: "v2:9c1e..." }
```

- It holds two values, for the frontmatter and for the body, written in double quotes. Each is the name of the normalization method, `:`, and the SHA-256 as 64 lowercase hexadecimal digits. This version writes the method `v2`. In a bundle of `format: 3`, a document of `v1` is not checked for changes ("The entry check" below); only `migrate` reads `v1` ([ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md))
- It is computed by the same rule as whether `generated` moves ("Content changes" above). Changing only `work_state` and the like does not change it. Moving the document does not change it either when its dependencies are bundle absolute paths. A relative dependency is resolved from where the document moved to, so a move to another level points it at another document and changes the hash
- The frontmatter side of `v2`
  - It covers `title`, the dependency keys and `sources`, without the `sha256` of each entry of `sources`
  - The content keys are written in the simple forms only ([ADR-091](../../.adaptrace/decisions/adr-091-hash-json-shape.md)), which every YAML 1.2 parser reads alike
    - On a top-level line, starting at column 0
    - The value is a one-line scalar (plain, `"…"` or `'…'`), a one-line list of such scalars (`[a, b]`), or a block list (`- …`) of such scalars. A list cannot be an item of a list
    - An item of `sources` may also be a mapping, on one line (`{ title: a }`) or as a block (lines of `title: a`). Its values are one-line scalars, one-line lists, or block lists of scalars. Adaptrace writes the lists in it as block lists
    - Keys are strings, not given twice in the same mapping
    - A content key is written as `key:` only: not quoted, not as an explicit key starting with `?`, without a space before `:`, and without a tag or anchor
    - A top-level key cannot be an alias (`*`), or an explicit key that is not a one-line scalar, as it may be a content key
    - A comment at the end of a line, and lines of comments only, may be written
  - Scalars are read by the YAML 1.2 core schema: `yes`, `on` and a value that looks like a date are strings, `017` is decimal 17, `0o17` is 15 and `0x1F` is 31. For `title` and `sources`, a missing key and `null` are both `null`
  - A document not in the simple forms is a `validate` error (`non-json-content`); fix it by hand. Multi-line scalars, block scalars (`|`, `>`), tags, anchors, aliases, merge keys, explicit keys and multi-line flows are all outside them
  - Within the simple forms, these are errors too
    - Keys that are not strings (such as `1:` and `true:`), and a key given twice
    - Numbers that are not finite (`.inf`, `.nan`)
    - Text YAML parsers read differently: a control character YAML does not allow, a byte order mark (U+FEFF) in a plain or `'…'` scalar, and an escaped surrogate (such as `\ud83d`)
    - A value the YAML 1.2 core schema and the implementation's parser read differently (such as `-0x1f`, or a hexadecimal number above 2^64). The check compares what the core schema reads with what the implementation's parser read
  - No command writes `content_sha256` into such a document. `migrate` does not either, and says to fix it by hand
  - The values become JSON without whitespace, as ECMAScript's `JSON.stringify` writes it, with the keys of each object put in the order of UTF-16 code units first. It is hashed in UTF-8
    - Keys that are array indexes (`"0"` to `"4294967294"`, with no sign and no leading `0`) come before the other keys, in numeric order, as ECMAScript orders an object's properties. `"-1"` and `"01"` are in UTF-16 order like the other keys
    - Numbers are read as IEEE 754 doubles and written as ECMAScript writes them: `1.0` and `1` are the same, a large integer loses precision, and `-0` becomes `0`
    - `"`, `\` and control characters are escaped as JSON escapes them. Characters outside ASCII are not escaped
  - The implementation uses Bun's YAML parser (`Bun.YAML.parse`). `tests/hash.test.ts` and `tests/yaml-shape.test.ts` check that it gives what the YAML 1.2 core schema gives in the simple forms
  - A dependency key becomes the list of bundle absolute paths (without `.md`) resolved from the document's path, without repeats, in the order of UTF-16 code units. One value and a list, a relative and an absolute path, are the same. A missing key, `null` and an empty list are all an empty list (`[]`). A value that is not a path is used as written
  - Example: `title: 仕様` and `depends_on: [b.md]` in `a.md` become `{"amends":[],"blocks":[],"changes":[],"depends_on":["/b"],"derived_from":[],"satisfies":[],"sources":null,"supersedes":[],"title":"仕様"}`
  - The keys `v2` covers are fixed to nine: `title`, the seven dependency keys and `sources`. `v1` covers the eight without `amends`, by the same rules. Adding a content key means a new method
- The body side of `v2` (the same as `v1`)
  - A leading BOM is removed and line ends become LF. Blank lines before the body and whitespace and blank lines at its end are removed. It is hashed in UTF-8
  - Spaces at the end of a line are kept: in Markdown, two of them are a line break. No Unicode normalization is applied
- The features that rewrite or record the content write the hash of the content after writing in `content_sha256`: `new`, `extract --write`, `meeting --write`, `sync`, `stamp`, `set`, `link`, `review`, `migrate`, MCP `propose_document` and `propose_update`, and the update proposals of `assess`
  - A document with a change without a record before the write (`stale-generated`) can be written only by the features that record that change: `stamp`, `review` and `migrate --reviewed`. The other features refuse it, so as not to hide a change without a record as a write by Adaptrace
  - A write that does not change the content (`set` of `work_state`, for example) does not change `content_sha256`
- No `sha256` is written in the entries of `generated`, `verified` and `review_requested`. The `sha256` that v2.x wrote in entries is read only by `migrate` ("Migrating a bundle" below). `validate` does not warn when it is left, and `migrate` does not remove it
- The features that write a record choose its time by one rule ([ADR-080](../../.adaptrace/decisions/adr-080-record-time.md)): after the latest record, `modified` and the decisions about a change request (`decisions`), one second after them when the current time is not later. A document whose record, `modified` or decision is more than 10 minutes in the future is not written: fix that date by hand first. `stamp`, `set`, `link`, `review`, `decide`, `finalize` and `revoke` refuse it; `assess` makes no proposal for it and `sync` does not sync that task, each saying why. This is checked only when a record would be written: a task already in sync, for one, is no error

### Dependency review record (`dependency_versions`)

`dependency_versions` holds, for each dependency, how it looked when the document was last reviewed ([ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md), [ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md), [ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md), [ADR-142](../../.adaptrace/decisions/adr-142-compare-without-version.md)). `stale`, `impact`, `progress` and the check before a review read it to tell a dependency changed since. No date is used: a merge of branches or a clock behind puts the times of records out of the order of the content.

```yaml
content_sha256: { frontmatter: "v2:d8b9602e…", body: "v2:906c2271…" }
dependency_versions:
  /requirements/login.md: { by: human:sato, at: 2026-12-10T10:00:00+09:00, of: d8b9602e/906c2271 }
  /decisions/old.md: { by: human:kato, at: 2026-12-12T09:00:00+09:00, to: /decisions/new.md, amended: { /decisions/part.md: 5f0c11ab }, of: d8b9602e/906c2271 }
```

- A key is the dependency's bundle absolute path, for the targets of `depends_on`, `derived_from` and `satisfies`, and for what `amends` names. A retired one is recorded too. A version made by `snapshot` that `amends` names is not
- A dependency that was replaced is followed to the document that replaced it, and how that one looks is recorded. What `amends` names is not followed
- A value is how the dependency looks and the document's own content when the entry was written, as one flow mapping on one line: when both branches of a merge change the same entry, the same line conflicts
  - `by` and `at`: the dependency's version, the `by` and `at` of its latest `generated`, as the strings written
  - `verified: true`: on the version of a dependency with no `generated`, only `verified`. The version is the `by` and `at` of its earliest `verified`. Among entries at the same time, the first by `by`, then by the `at` string, is taken, whatever the order of the list. Later reviews leave it; writing `generated` moves it
  - `standing`: whether the dependency is in effect. Written only when it is `rejected` (a rejected decision) or `retired`
  - `to`: the path of the document it leads to, when the dependency was replaced
  - `amended`: the paths of the documents in effect that amend it, each with 8 hexadecimal digits of how that one looks. Not written when there is none
  - `of`: the short form of the document's own `content_sha256` when the entry was written: the first 8 hexadecimal digits after `v2:` of the `frontmatter` and the `body` values, joined by `/`. Not written for a document without `content_sha256`
- Only a record that writes `generated` moves the version. `generated` records a change of meaning, so only a change of meaning reaches the dependents. A review that writes `verified`, and a `link` that writes review requests, leave the version as it was, even when the content changes. A typo fix recorded with `review` does not put the dependents to review
- Versions are compared for the equality of `by`, `at` and `verified` alone, never by date, so a merge that swaps the order of dates changes nothing
- Writing `generated` moves the version even when the content is as recorded before. A record given with `--at` the same `by` and `at` as the `generated` now is refused, as it would not move the version. A change by hand without a record is found by `content_sha256` (`stale-generated`), not by the version
- A document with a record (`generated`, `timestamp`, `verified`) is compared with each dependency. Why one counts as changed is given as a list in `since`
  - `never`: there is no entry. One that cannot be read counts as none. A dependency with no version that was not rejected, retired, replaced or amended does not count as changed without an entry
  - `content`: the entry's `of` differs from the short form of the document's `content_sha256` now. The entry was written for other content, so it tells no review of the content now ([ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md))
  - `version`: another version
  - `standing`: it was rejected or retired, or came back in effect
  - `amended`: other documents amend it, or one of them looks different
  - `target`: it leads to another document
- `never` and `content` stand alone. Of the others, all that apply are given
- When a dependency is retired, its dependents are to be reviewed once. After a review is recorded, they are not, even if they still depend on it
- A dependency that cannot be told counts as neither changed nor unchanged. It is shown in `unknown` with the reason: a document whose phase cannot be told, or whose `content_sha256` is of `v1`
- The `content_sha256` compared is the one recorded. A change by hand without a record is found by `stale-generated`
- `older-than-dependency` in `stale` and each document of `impact` show what the comparison found. In JSON, these keys; in `impact`, the comparison with the dependency one step closer (`via`). For a document not compared, `since` is `null`
  - `to`: the document the dependency leads to now
  - `version`: the version of that document now (`by`, `at`, `verified`)
  - `reviewedVersion`: the entry's version, or `null` when there is no entry. It is not the `reviewed` in `updated`, the time of the last review
  - `since`: the list of why it counts as changed, empty when it does not
  - `provisional: true`: decisions compete, so where it leads is not settled. Absent when none do
- A document without a record is not compared. A dependency has no version without `content_sha256`, with a `generated` that cannot be used, or with no `generated` and no usable `verified`. A usable record has a non-empty `by` and an `at` with a time and a UTC offset
- The commands that write decide what goes in `dependency_versions` by the kind of thing the person did. The version dependents compare with follows from whether the write writes `generated`. The table is in one place (`src/core/record-kind.ts`), and every command follows it

  | Kind | Commands | `dependency_versions` | `generated` (the version dependents compare) |
  | --- | --- | --- | --- |
  | Review | `review` (`--keep-requests` too), `link --reviewed`, `migrate --reviewed`, an `assess` proposal that writes `verified` | Every dependency as it looks now (but for the exception below) | Not written |
  | Review with a change of meaning | `review --meaning-changed`, `migrate --reviewed --meaning-changed`, `link --reviewed --meaning-changed`, an `assess` proposal that writes `generated` when no dependency but the one judged changed, and `migrate --reviewed` of a document whose title, dependencies or `sources` were changed by hand | Every dependency as it looks now (but for the exception below) | Written |
  | Change of meaning | `stamp`, `link` on a draft, a `sync` import that changes a draft's dependencies, a `link --meaning-changed` that only removes, an `assess` proposal that writes `generated` when others changed too | Values kept (a removed dependency's entry goes) | Written |
  | Review request | `link` that writes requests, a `sync` import that only adds dependencies | Values kept | Not written |
  | Edit | `set`, the `sync` import, the MCP `propose_update` | Values kept | Written when the content changes, but not for a finalized document |
  | Removing alone | A `link` that only removes dependencies, `link --dedupe` ([ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md)), a `sync` import that only removes dependencies | The removed dependency's entry goes, the others are kept | Not written |
  | New document | `new`, `extract --write`, `meeting --write`, a new task of `sync`, the MCP `propose_document` | Every dependency as it looks now | Written |

  - A review that writes every dependency as it looks now checks first, as in "Checks before writing `verified`" below
  - Exception: even a review keeps the entries of the `because` documents of the review requests left after the write, as an edit does ([ADR-094](../../.adaptrace/decisions/adr-094-review-unchecked-dependencies.md)): nobody reviewed the document against them. These are the requests of `review --keep-requests`, and those `--because` did not pick. Their entries stay as they were, and where there is none, none is written. The review that settles the request writes how the dependency looks now
  - A write that keeps the values still rewrites the `of` of the entries it keeps when the document's `content_sha256` changes, and keeps the rest. It rewrites only the entries written for the content before the write; one written for other content stays as it is ([ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)). So a change of the content and a review made on different branches change the same line, and a merge conflicts. Whichever line is chosen, an entry that does not match is shown by `stale` as not reviewed
  - A write that keeps the values still records, for each dependency with no entry, how it looks now, when it writes the first record (`generated`) of a document without one: it is taken as written against them. Only the dependencies it had before the write count. A write that leaves the document with no record (`set` of keys outside the content, `link` writing review requests, and so on) does not: it judges nothing about the dependencies ([ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md))
  - A dependency that `link` or the `sync` import adds gets no entry, in a draft too. `stale` shows it with `never` until a review is recorded
  - When `migrate --reviewed` makes anew a `generated` that cannot be used, the document gets its first version. Its dependents did not compare with a version of it before, so their entries for it are written from the dates. When a `migrate --reviewed` that changes no meaning writes `generated` in a document that had only `verified`, the version moves. Then no date is used: only the dependents' entries that held the old version get the new one
  - When `stamp` records a document's content as it is and gives it its first version, the dependents that have a record and no entry for it get how it looks now ([ADR-103](../../.adaptrace/decisions/adr-103-first-version-as-recorded.md)). They did not compare with a version of it before, so they are taken as written against this. This keeps the result of `stale` the same whatever order the documents are recorded in
    - The content is recorded as it is when the document has no `content_sha256`: Adaptrace never wrote it, so it is as its author wrote it. A document with `content_sha256` and no record gives none. `link` updates `content_sha256` also when it writes a review request in a document with no record, so a content as `content_sha256` gives it may still hold a change the dependents did not see
    - No other command's record gives it. `link`, the imports of `sync`, `set` and the proposals of `assess` change the content; `review --meaning-changed` tells a change of meaning. The dependents are shown by `stale`
    - A dependent gets only the entry and `modified`; its `generated` and `content_sha256` do not change. A dependent recorded in the same `stamp` gets it too when it is left without an entry
    - None is written for a dependency with a review request open, one that had a date before the write, or one with an entry this version does not read. A dependent that does not follow the rules of the data format is left as it is. The entries a dependent has stay, the ones not read included
    - When an entry of a dependent cannot be written safely, the whole record is refused
  - Every command removes the entries for documents no longer depended on, and writes none for a dependency that has no version and was not rejected, retired, replaced or amended. When no entry is left, the key is removed
- Do not write it by hand. `validate` warns about a value of another shape with `invalid-dependency-versions`. An entry that cannot be read counts as missing
- `progress` also compares the starting documents and the change request by the datetime of `received_at` ("Review progress" below)

### Migrating a bundle (`adaptrace migrate`)

Brings a bundle to the data format of this version ([ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)). It writes dates and adds hashes in one plan. The `migrate-dates` and `stamp --backfill` of v2.x were merged into this command and removed in v3.0.0.

- The migration raises `format` by one at a time. A bundle without `adaptrace.yml` and one of `format: 1` move to `2`, and one of `format: 2` to `3`. When something comes next, the command to run next is shown ([ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md))
- The git history is used only by the first `migrate` on the whole bundle, in a bundle without `adaptrace.yml` ([ADR-085](../../.adaptrace/decisions/adr-085-git-first-migration.md)). The migration to `format: 3` asks git only whether there is a change not committed. After the migration, no command looks at git
- In a bundle without `adaptrace.yml`, `adaptrace migrate [bundle]` does the following, in order
  - Writes dates from the git history ("Writing dates" below)
  - Adds `content_sha256` to each document whose content git shows unchanged since its latest record ("Adding hashes" below). Documents that just got their dates get it too
  - A document without `generated` gets `generated: { by: process:git, at: <its last commit date> }` and `content_sha256`. Up to v2.x, such a document was taken as recorded at its last commit (ADR-021); the migration only puts that in a hash (the maintainer's decision, 2026-12-09)
  - Adds `content_sha256` from the `sha256` that v2.x wrote in the entries of records and requests ("Adding hashes" below)
  - Creates `adaptrace.yml` with `format: 2`. It does not when documents are named
- A bundle of `format: 1`, a version only during the development of v3.0.0, gets only the following, without git
  - `content_sha256` from the `sha256` of v2.x
  - `dependency_versions` below, and `format` raised to `2`
- When `format` is raised to `2` (the first migration too), each document with a record gets `dependency_versions` once ([ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)), with the dependencies not newer than the document by the dates. The dates are read as they were before the migration; in the first migration, as they are right after the dates are taken from git ([ADR-099](../../.adaptrace/decisions/adr-099-git-dates-versions.md)). This gives the same result as migrating after taking the dates with the v2.x `migrate-dates`. A dependency newer than the document by git is not written, so the document is shown by `stale` as `older-than-dependency` (`since: never`) after the migration. When git dates both the document and the dependency from the same commit, they have the same date, and the entry is written. A document dated by hand and committed with a dependency that has no date is shown: the dependency gets the commit date, usually later than the document's. A document with only `verified` gets git's date in `generated` too, and is compared by it: a change the v2.x `stale` showed by the `verified` date may then not be shown after the migration, as with `migrate-dates` first. A date another step of the migration writes now is not compared. A document or dependency git gives no date was not compared, so the versions now are written. A git date is the author date of the last commit that changed the document: on a rebased or cherry-picked branch it may not follow the order the changes were taken in, and `stale` may then disagree with that order. One that cannot be written safely is listed with the reason
- A migration of the whole bundle is never done in part. When the following does not hold, it writes nothing and refuses (exit code 1). When it holds, the migration is done whole and `adaptrace.yml` is created
  - In a git repository: it has a commit, it is not a shallow clone, and the bundle has no change not committed. No document is in a file git ignores. A repository git cannot read is refused too. Commit or stash such changes first; the migration then shows as a change of its own
  - Outside git, it migrates only with `--no-git`, since the bundle may have been dated by git and copied out of it by mistake. With `--no-git`, no date nor hash comes from git. For a document with a readable `generated`, `created` and `modified` are written from its records (one with only the legacy `timestamp` has no `by` to copy and is left as it is, as in "Writing dates" below): `created` is the same as `generated`, and `modified` is `generated` or the newest `verified` or `review_requested` entry if that is later. A document that cannot get `content_sha256` from the `sha256` of its entries is listed as one that does not follow the rules. A document without a content date follows them, but is listed as left, since git may have dated it: if git dated it, migrate in a git clone before writing; otherwise, after the migration, record it with `migrate <document> --reviewed`, which writes `created` too, unlike `stamp`. A document that does not follow the rules is told this beside its own remedy; when that remedy records, it also tells that `migrate <document> --reviewed` records a date and `migrate <document> --by` does not. `--no-git` in git is refused, and so is it on a migrated bundle. `--no-git` with documents named is a usage error
- It lists the documents that still do not follow the rules after the migration, with the reason. The reason is one of these
  - There is no `content_sha256`. Neither git nor the `sha256` of the entries can check the document
  - The latest record is only the legacy `timestamp`
  - A `generated` or `verified` has no `by`, or no `at` with a time and a UTC offset
  - `content_sha256` has a wrong shape, or a method of a later version
  - `review_requested` is not a list, or has an entry that cannot be read
  - `validate` reports errors. A document whose only error is a dependency whose document is gone is not listed, because `link` can remove it
- A document without a record follows the rules. A new document is recorded with `stamp`
- When a first migration does not write `adaptrace.yml` (without `--write`, or when writing fails), its headings say that the advice listed is for after the migration
- In a bundle with no `adaptrace.yml`, or of `format: 1`, naming documents is refused: run `migrate` on the whole bundle first, so the dates and hashes from git come before a person's records
- A bundle whose `format` is `2` moves to `format: 3` ("Moving to `format: 3`" below)
- In a migrated bundle (its `adaptrace.yml` has this version's format), `migrate` on the whole bundle only adds `content_sha256` from the `sha256` of the entries (ADR-086), and moves the documents of `v1` a merge left to the form of `format: 3`. It writes nothing else, and lists the documents that do not follow the rules, each with the advice of its remedy (ADR-084). A new document is recorded with `stamp`
- `adaptrace migrate <document>... --by <actor>` adds `content_sha256` on the person's word, in a bundle of `format: 2` and in a migrated one ("Adding hashes" below). Git is not asked. It writes no dates. A document it hashes has a version from then on, so it is compared: the entries missing in it, and its dependents' entries for it, are written from the dates, as in the migration
- `adaptrace migrate <document> --reviewed --by <actor>` makes the records anew, on the ground that the person reviewed the whole document (ADR-084). It takes one document, as `review` does
  - It removes every review request (`review_requested`), including a `review_requested` that is not a list and a request that cannot be read
  - It removes the legacy `timestamp`
  - It removes a `generated` without `by` or a readable `at`. From `verified`, it removes only the entries that match the same conditions, and keeps the others. It does not remove the `sha256` of an entry, even when it is not valid
  - It then records the content as it is, and sets `content_sha256` to the hash of the content now: in `generated` in the cases below, and in `verified` otherwise
    - With `--meaning-changed`
    - Where no usable `generated` is left, including a document never recorded
    - Where the title, a dependency key or `sources` was changed by hand after the record, as `set` records a change of `title` and `sources` in `generated` (ADR-078). `content_sha256` tells it. Without `content_sha256`, the `sha256` that v2.x wrote in the newest entry tells it. Where there is neither, it records in `verified`: give `--meaning-changed` when such a key was changed
  - Unlike `review`, it does not refuse content or keys changed by hand after the record, since the person reviewed the whole document (the maintainer's decision, 2026-12-09)
  - A document without `created` gets `created` with the `by` and `at` of its earliest record among those it had (`generated` and `verified`, removed ones included) and the new one (the legacy `timestamp` has no `by` and is not taken), so `created` is never after the date of the content: no other command writes it for a document whose dates could not be migrated
  - It refuses a document that follows the rules, has a content date (`generated` or `timestamp`), no change without a record and no legacy `timestamp` (its review is recorded with `review`), one with `validate` errors (fixed by hand), one with a `content_sha256` a later version wrote (update Adaptrace), and one whose frontmatter cannot be rewritten safely (a comment or a quoted key, for example; fixed by hand)
  - Where a dependency changed after the record, it asks for `--ack`, also when it records in `generated` ("Checks before writing `verified`" below)
  - With `--meaning-changed`, a document whose content matches `content_sha256` is refused too, unless a dependency changed after its last review (`older-than-dependency` in `stale`) or it has a review request, as `review` takes it ([ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md))
  - With `--keep-requests`, the review requests stay. The key of the record is chosen as above, so a document whose title, dependency key or `sources` was changed by hand is recorded in `generated` with its requests left, as `stamp` leaves them. A document with none is refused with `nothing-to-keep`. Giving `--meaning-changed` too is a usage error
- `adaptrace migrate <document>... --stamp --by <actor>` records a change of the content that has no record in `generated`, without a review ([ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md)). It follows the rules of `stamp`. It is for a bundle of `format: 2`, and for a document of `v1` left in `format: 3`. It writes in the earlier form, and the `migrate` on the whole bundle that follows moves it to the form of `format: 3`. A document whose content has not changed since its latest record is refused with `no-change-since-record`. Giving `--reviewed` too is a usage error
- When `format` in `adaptrace.yml` is newer than this version, or `adaptrace.yml` cannot be read, it refuses (exit code 1)
- The directory given is taken as the bundle root. The marks of a bundle root are `adaptrace.yml` and an `index.md` that declares `okf_version` ([ADR-083](../../.adaptrace/decisions/adr-083-bundle-root.md)). `log.md` is no mark: OKF allows it in any directory, and it may be the project's own
- When a directory above has a mark, the directory given is inside a bundle: a usage error (exit code 2). When a directory below has a mark, the directory given holds another bundle: a usage error too, whether the directory given has a mark or not. This holds with or without `--write`, and for a positional and for `--bundle`. This keeps `adaptrace.yml` out of it
- Above, the walk stops at the top of the git repository; outside git, up to the filesystem root. Paths are compared after resolving symbolic links. A directory inside an older bundle with neither mark is not told
- By default it only shows the diff. With `--write`, it writes the documents and `adaptrace.yml`. `--by` is the `by` of `modified`, `adaptrace/<version>` by default. It is required with documents
- `--format json` returns `from` and `to` (the `format` before and after; `from` is `null` without `adaptrace.yml`), `documents` (per document: `path`, the steps done in `steps`, and `written`), `config`, `notes` (documents left as they are, with the reason) and `remaining` (documents that do not follow the rules: `path`, `reason` and `remedy`, the remedy of ADR-084 whose `kind` is `migrate`, `reviewed`, `hand` or `update`, with the fix by hand in `fix` for `hand`, and `whole: true` on `migrate` for migrate on the whole bundle; for one a step left, the remedy that step tells, and for one a step left, why in `note`). While `written` of `config` is `false`, the bundle is not migrated yet, and the remedies are for after the migration
  - `next` is the command that goes on with the migration, which raises `format` by one at a time. It is `null` when nothing comes next
  - The migration to `format: 3` gives every reason against it in `refused` ("Output of a refusal" below), whose items also have `keys` (the keys to fix, with their value now) and `choices` (what to do in `fix`, and the `command` to run after it). `confirm` has what a person confirms after the migration, with `kind`, `path` and `message`. `kind` is `decision-unknown`, `state-left`, `not-finalized` or `retired-dependency`, which has the retired dependencies in `about`

#### Moving to `format: 3`

Moves a bundle of `format: 2` to `format: 3` in one run ([ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md), [ADR-149](../../.adaptrace/decisions/adr-149-format3-migration-rules.md)). It writes the documents first and `adaptrace.yml` last. The migration does not change whether a document is retired, what replaced it, or what is to be reviewed.

1. Divides `state`. The value stays
   - `Task`, `Issue`, `Risk`, `Milestone`: `work_state`
   - `Decision`, `Approval`: `decision_state`
   - `Change Request`: `work_state` for a done value ("The finished values" below), and `decision_state` otherwise
   - Other types: left, and shown for a person to confirm
2. Writes `finalized` in the documents taken as finalized. Its `by` and `at` are those of `generated`. Who agreed, and when, is not guessed
   - These are documents of the types that are not changed once finalized: a `Decision` or an `Approval` only when its `state` means approved or rejected, and one of another type when it is not `status: draft`
   - A document whose `generated` lacks `by` or `at` gets none
   - `supersedes` is written in `finalized` too, but not for a rejected decision
3. Writes `superseded_by` in the documents that were replaced
4. Writes `content_sha256` anew by `v2`
5. Writes `dependency_versions` anew in the new form. A dependency reviewed gets how it looks now. One not reviewed yet stays to be reviewed. A retired one gets how it looks now, and is shown for a person to confirm

- When there is any reason against it, it writes nothing and gives them all in `refused` (exit code 1)
  - A document already has a key that `format: 3` adds
  - A document has a record that does not follow the rules, a `validate` error, or a change without a record
  - The migration would change the meaning of a `supersedes`: a document of a type kept up to date is involved, the replacing or the replaced document would not be finalized, the replaced one is not retired, several documents replace the same one, and so on. The ways to fix it are in `choices`
  - The frontmatter of a document cannot be rewritten safely
  - Read back, the planned result differs from before in what is retired, replaced or to be reviewed (`migration-changes-meaning`)
- When there are only items for a person to confirm (`confirm`), it migrates and exits 0
  - `decision-unknown`: a finished change request does not tell what was decided
  - `state-left`: the type does not tell where `state` goes, so it was left
  - `not-finalized`: the meaning of the `state` of a decision or an approval is not known, or its `generated` is not whole. The document becomes a draft
  - `retired-dependency`: the document depends on a retired one. Whether it was reviewed after that is not known
- Outside git, `--no-git` is needed. When writing fails, it shows the documents written and how to put them back
- After a branch with documents of `v1` is merged into a migrated bundle, run `migrate` on the whole bundle again. It moves only the documents of `v1`, on the same conditions

#### Writing dates

The `migrate` of a bundle without `adaptrace.yml` writes dates into documents whose last update was filled in from git dates ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)).

- For each `missing-generated` document, it writes `generated: { by: process:git, at }` with the author date of the commit that last changed the document. A document a merge commit added or changed itself (a conflict settled, for example) gets the date of that merge. A document whose merge took one side's content as it was gets the date of the commit that wrote that content
- For a document without `modified`, it writes the same `by` and `at` as `generated`. It also rewrites an existing `modified` that is older, in a document that gets `generated`. If a `verified` or `review_requested` entry is newer, it writes the `by` and `at` of the newest one, since a review and a rewrite by Adaptrace are also changes ([ADR-068](../../.adaptrace/decisions/adr-068-dates-and-wording-review.md))
- For a document without `created`, it writes `created: { by: process:git, at }` with the author date of the commit that added the document. For a renamed document, this is the date of the commit that renamed it. If that commit is later than `generated.at`, the same value as `generated` is used. A document with no commit also gets the same value as `generated`. A document added only inside a merge commit gets the date of that merge. A document deleted and later created again at the same path gets the date of the commit that last added it
- `created` and `modified` are placed just above `generated`. A key written as `null` and a value with a wrong form are not rewritten. `validate` reports the values with a wrong form
- A document with no `generated` and only an old `timestamp` has no `by` to copy, so it is not rewritten. It is listed as a document that does not follow the rules. Review it, then record it with `migrate <document> --reviewed --by <actor>`
- For a document whose `generated` has `by` but no `at`, it keeps `by` and writes the datetime. A document whose `generated` datetime cannot be read (a wrong `at` format, for example), and a document whose `by` is empty, are not rewritten. Review it, then record it with `migrate <document> --reviewed --by <actor>`
- A document with only `verified` also gets the datetime of its last commit. Only a document git gives no date gets the oldest `verified.at`. If such a document has no `verified` either, the migration is refused. Both are the datetimes used as the last update until now
- Other fields of `generated` are kept

#### Adding hashes

`migrate` adds the hash of the content now as `content_sha256` to each document without `content_sha256` (ADR-086). It does not rewrite the entries of the records. `modified` is written too. It has three grounds.

- The `sha256` of the entries: of the `sha256` that v2.x wrote in the entries of records and requests, it adds it to a document whose newest entry matches the content now. The newest entry is the latest record, and the last in the list of the review requests later than it; when they share a time, both are compared. A document with a request whose time cannot be read gets none. This is done on every `migrate` on the whole bundle, also in a migrated bundle, without reading git
- The git history: only in the first migration in git (the item below)
- A person's word: for documents named with `--by` in a migrated bundle (the item below)

- In the first migration, it checks with the git history whether the content changed after the latest record. `validate` does not use git, but only git can check a record without a `sha256` in its entry, so `migrate` alone uses it. It goes back through the commits that changed the document, newest first (50 at most); the first migration refuses a bundle with changes not committed. It stops at a change that moved `generated.at`, `timestamp` or the latest `verified.at` to a newer datetime. If a change before that changed the content without a record, it skips the document: the hash would hide that change. The content is compared as for deciding whether `generated` moves ("Content changes" above). A change that added a review request is no record. A rewrite by `supersede` counts as a change of the content too; up to v2.x, a change of the same form as a rewrite was left out by a guess
- It skips these documents, and lists them as documents that do not follow the rules
  - A document whose latest record is an old `timestamp`. Review it, then record it with `migrate <document> --reviewed --by <actor>`
  - A document git cannot check: one with no record in the commits read (50 at most). When the content is checked to be as recorded, name it to add the hash (the item below). Otherwise, review it and record it with `migrate <document> --reviewed --by <actor>`
  - A document with a review request: the hash would take a rewrite by `supersede` that nobody reviewed as recorded. Review the whole document and record it with `migrate <document> --reviewed --by <actor>`
  - A document whose newest entry has a `sha256` that differs from the content now: a change after the record is known. Review it, then record it with `migrate <document> --reviewed --by <actor>`. The same holds for documents named (`--by`)
- `content_sha256` is added as a line of its own, so the comments and the style of the record entries stay as they are. A document where it cannot be added safely (one with a quoted `content_sha256` key, for example) is not written. Edit it by hand
- When `--at` is before the document's `modified`, `modified` is left as it is
- With documents named (`migrate <document>... --by <actor>`), only those are taken, and `content_sha256` is added on the word of `--by` that the content is as recorded. Git is not asked (ADR-085). `--by` is the person who checked, or the agent right after it wrote the record and the content; an agent does not vouch for documents it did not write. So `--by` is needed. The time of the record stays; only `content_sha256` is added. This is for a document whose `generated` was written by hand with the time of its source (one adopted with the skill `adaptrace-adopt`). A document with another issue beside the lack of `content_sha256` (a review request, for example) is not written, and its remedy is shown. During the development of v3.0.0, the git history kept out documents moved or changed ([ADR-079](../../.adaptrace/decisions/adr-079-backfill-named-documents.md)); ADR-085 dropped that check

### The entry check

Every command that writes first runs the entry check ([ADR-082](../../.adaptrace/decisions/adr-082-entry-check.md)). It checks that the bundle declares a data format this version reads, and that the documents it writes follow the rules. When they do not, nothing is written, and it refuses (exit code 1).

- It covers `stamp`, `set`, `link`, `review`, `decide`, `finalize`, `revoke`, `new`, `extract --write`, `meeting --write`, `sync --write`, and the MCP `propose_*` tools. A bundle without `adaptrace.yml`, and one of an older or a newer format, are refused by the commands that write nothing too ("Bundle" above). `new` without `--write` does not refuse a bundle whose `adaptrace.yml` cannot be read, and checks the records only. `init` and `migrate` are exempt: `migrate` is the command that brings documents to the rules
- First, it reads `adaptrace.yml` at the bundle root ("Migrating a bundle" above). It refuses when
  - There is no `adaptrace.yml`: the documents may follow the rules of an older version. It points to `adaptrace migrate`
  - `adaptrace.yml` cannot be read. It asks to fix it by hand
  - Its `format` is newer than this version's. It asks to update Adaptrace
  - Its `format` is older than this version's. It points to `adaptrace migrate`
- A document to write whose `content_sha256` is of the earlier method (`v1`) is refused with `older-hash-method`, which points to `migrate` on the whole bundle: whether it changed cannot be told by the method of this version
- The commands that write ask the shared rules whether the phase of the document allows the operation ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)). When it does not, they refuse with `phase-not-allowed` and the like ("Output of a refusal" below). `adaptrace show` tells what can be done
- A write also puts right the copies of the document (`status`, `superseded_by`, `amended_by`) ([ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md))
- Then, it checks whether the records and review requests of the documents it writes follow the rules. The rules are those behind the reasons `migrate` lists after a migration that are about records and requests ("Migrating a bundle" above): `content_sha256`, `by` and `at`, the legacy `timestamp`, and the shape of `review_requested`. A frontmatter that cannot be read is refused too
  - A document with no record follows the rules. It is recorded with `stamp`
  - A document with a record or a review request and without `content_sha256` does not follow the rules
  - A document whose content changed after its record, and one with review requests, follow the rules too when they have `content_sha256`. Each command decides how to deal with that state
- The documents checked are those the command writes
  - `validate`'s errors (a cycle, for example) are not part of this check. As in v2.x, each command decides about them: `stamp`, `set` when it writes `generated` (a change of `title` or `sources`), `review` refuse a document with errors (for `stamp`, `set` writing `generated` and `review`, except a dependency whose document does not exist, `dependency-target`); the other commands refuse a change that adds errors, so that a change that clears one, such as `link` removing a dependency in a cycle, can be made
  - `new`, `extract --write`, `meeting --write` and the MCP `propose_document` check the content to be written, records given with `--set` included. In `extract --write` and `meeting --write`, a record in a draft the LLM made that does not follow the rules ends with exit code 1, as other failures to write do: it is no error in the user's input
  - `sync --write` checks the bundle's `adaptrace.yml`, then leaves out only the tasks that do not follow the rules, with the reason. It syncs the others
  - If the bundle after the sync would have new `validate` errors (a cycle from Backlog.md dependencies, for example), `sync` shows them as errors in the preview and ends with exit code 1. With `--write` it refuses with `change-has-errors` and writes nothing. As the other commands do, it refuses the whole sync: which task to leave out for an error such as a cycle is for a person to decide
  - `assess` does not refuse by this check; only a bundle of a newer format is refused, as by the commands that read. It proposes no update for a document that does not follow the rules or changed without a record (`stale-generated`), and gives the reason in that dependent's `withheld`
- A refusal names each document as `<path>: <reason>: <advice>`. The advice is told from the remedy set for each reason ([ADR-084](../../.adaptrace/decisions/adr-084-remedies.md)). `validate`, `migrate`, `sync` and `assess` give the same advice. The MCP tools give the `migrate` advice as the CLI command
  - No `content_sha256`, the records follow the rules, no review request, the `sha256` of the entries does not show the content now differs, and migrate on the whole bundle does not add `content_sha256`:

```text
if you checked that its content is as its record records, add the hash with adaptrace migrate <document> --by <you>; otherwise review it, then run adaptrace migrate <document> --reviewed --by <you> (--meaning-changed when the meaning changed)
```

  - Any other problem of the records and requests: review the document, then record it with `migrate <document> --reviewed --by <actor>`. That is a document with a review request and without `content_sha256`, a document whose entry `sha256` differs from the content now or cannot be read, the legacy `timestamp`, a record without `by` or `at`, a request that cannot be read, a `review_requested` that is not a list, or a `content_sha256` that is not valid. `migrate --reviewed` makes the records anew
  - In a bundle not migrated yet, migrate on the whole bundle for any issue (ADR-085), so the dates and hashes from git come before a person's records. Only a hash of a method a later version wrote is told to update Adaptrace
  - `validate` errors, a frontmatter that cannot be read, and the records given for a document to create: it says to fix them by hand
  - A document without `content_sha256` whose newest entry has a `sha256` that matches the content now: migrate on the whole bundle, which adds `content_sha256` from that `sha256`
  - A `content_sha256` of a method a later version wrote: update Adaptrace. So is a document without `content_sha256` whose newest entry has a `sha256` of a later version's method

- Up to v2.x, each command judged and advised on its own about records and requests without a hash and the old `timestamp`. v3.0.0 replaced that with this check

### The check just before writing

A command that rewrites existing files reads every planned file again just before writing ([ADR-105](../../.adaptrace/decisions/adr-105-write-conflict-check.md)). If any file differs from what it read when making the plan, it writes nothing and refuses.

- It covers `stamp`, `set`, `link`, `review`, `decide`, `finalize`, `revoke`, `migrate` and `sync --write`. `sync --write` also checks the files on the Backlog.md side
- A file to be created must still be missing
- It compares the content, not dates. A file saved back to what was read counts as unchanged
- A refusal names the files that changed and asks to run the command again. The exit code is 1. As nothing was written, `--format json` also shows it in `refused` as a refusal (`changed-after-read`, "Output on a refusal" below), along with the usual output
- No lock is taken. A change in the short time between the check and the end of the write is not caught
- The check is within one run. When the preview and the write are two runs, use `--expect-sha256` of `review`, `stamp`, `decide`, `finalize` and `revoke` ([ADR-130](../../.adaptrace/decisions/adr-130-record-quick-fix.md)). A preview with `--format json` returns the SHA-256 of what the record is planned from as `readSha256`, at the top of its output. It covers the documents to record, the documents their dependency keys name, the `--basis` document of `decide` and `finalize`, the file of `resource` for `finalize`, the documents that replaced or amended the same ones for `revoke`, and the other documents written. The dependencies are included because their versions go into `dependency_versions`. The other documents written are the dependents a first record of `stamp` writes the version into. Pass that value to `--expect-sha256` for the write. If any of them changed, nothing is written, and it is refused with `changed-after-read`. A dependency recorded anew in between is refused too. The body of `--body-file` and the files `--files` records are not covered, so `--expect-sha256` cannot be given with either: it is a usage error (exit code 2)
- The commands that only create new documents (`new`, `extract --write`, `meeting --write`, `init`) do not overwrite an existing file, so they do not run this check

### Replacing an existing file

A command that rewrites an existing file writes the content to a temporary file in the same directory, which then takes the place of the original. If the write fails, or the run is killed half way, the file holds the old content or the new one, never an empty or partial one.

- It covers the commands of "The check just before writing" above, and `health --write`, `log`, `index` and `config`
- A command that writes several files stops at the file whose write fails. The files written before it keep the new content. Only `index` puts them back
- The temporary file is named `.<original name>.<random>.tmp`; a name too long is cut. It is removed on a failure. One left by a killed run is not read as a document, and can be deleted
- The permissions stay as they were. A read-only file is not rewritten. A symbolic link stays, and the file it points to is replaced
- Without permission to write in the directory, the write fails
- Hard links are broken: the file under the other name keeps the old content
- The owner of a file that another user owns becomes the user who runs the command. The group is kept if that user is in it. If not, the group changes too, and the group and others get only the permissions that both had. When root runs it, both are kept
- ACLs and extended attributes set on the file itself are not carried over. A group that the ACL restricted may then be able to read and write the file. Set the ACL again after the write
- On Windows, the write can fail while another program has the file open. Close it there and run the command again

### Output on a refusal

When a command refuses, it shows `adaptrace: <reason>` on stderr and exits with code 1; a usage error exits with 2 ([ADR-095](../../.adaptrace/decisions/adr-095-refusal-exit-code.md)). With `--format json`, it also prints this JSON on stdout ([ADR-107](../../.adaptrace/decisions/adr-107-refusal-json.md)).

```json
{
  "refused": [
    {
      "path": "tasks/a.md",
      "code": "record-without-hash",
      "action": "migrate-document",
      "message": "tasks/a.md: it has no content_sha256 ...",
      "command": null
    }
  ]
}
```

- `path` is the document refused, or `null` for a reason that is about no one document
- `code` is the code of the reason, and `action` the kind of action that deals with it. `message` is the same text as on stderr
- `command` is given only when the next command to run is known. `<you>` and the like are values a person decides. Otherwise it is `null`. For example, for `record-without-hash` the next command depends on whether the person checked that the content is as recorded, or reviewed it ("The entry check" above), so it is `null`
- `command` is given in a form that runs as given. It names the bundle refused with `--bundle`. When it suggests `migrate` for a bundle outside git, it adds `--no-git`
- A command that shows its plan and then refuses adds `refused` to its usual output: `stamp`, `set`, `link`, `review`, `decide`, `finalize`, `revoke`, `migrate`, `health --keep`, `new`, `meeting`, `extract` and `sync --write`. When `refused` is given, nothing was written
- When a file could not be written partway through a write, that is no refusal: only `writeError` is shown, without `refused`
- The entry check may refuse several documents at once. Then each document has its own entry
- Each `code` has one `action`. Every pair of `code` and `action` is in `REFUSAL_CODES` in `src/checks/refusal.ts`; the table below gives the main ones
- `code` and `action` are part of the output format. A change of them is written in the CHANGELOG. The wording of `message` may change
- When an MCP tool refuses, it returns the same JSON as a second content item after the message. The message and `command` name the tools (`propose_migrate` and the like)
  - An error that stops a tool, instead of a refusal, comes without the JSON: the MCP SDK returns the message alone. Such errors include an input that does not match the input schema, and a bundle set for the server that cannot be read (no such directory, no permission to read it, and the like)

| `action` | What to do | Main `code`s |
| --- | --- | --- |
| `fix-command` | Fix the command and run it again | `usage` (a usage error), `at-before-record` (`--at` before an existing record), `draft-not-reviewed`, `meaning-unchanged`, `errors-with-change`, `change-has-errors` (the change asked for brings `validate` errors), `not-in-bundle`, `no-such-dependency`, `path-taken` (a file is at the path given), `phase-not-allowed` (the phase or the type of the document does not allow the operation: use another command or document), `decision-not-final` (finalizing with a value that means neither approved nor rejected), `resource-in-bundle` (a `resource` that names a document of the bundle, given or finalized), `dependency-cycle` (the dependencies would make a cycle), `deprecated-target` (a dependency `link` would add is retired), `invalid-record-given` (a record given for a new document does not follow the rules), `nothing-to-keep` |
| `retry` | Run it again | `changed-after-read` ("The check just before writing" above) |
| `ack-dependency` | Review the change of the dependency, then name it in `--ack` | `older-than-dependency` |
| `record-change-first` | Record the change made without a record with `review` or `stamp`, or undo it | `unrecorded-change` |
| `stamp-first` | Record the content with `stamp`, then run it again | `no-content-record` |
| `migrate-document` | Record it with `migrate <document>` ("The entry check" above) | `record-without-hash`, `record-to-review` |
| `migrate-bundle` | Migrate the whole bundle with `migrate` | `no-config`, `older-format`, `older-hash-method`, `bundle-not-migrated` |
| `update-adaptrace` | Update Adaptrace | `newer-format`, `record-from-later-version` |
| `fix-by-hand` | A person fixes the file | `unsafe-edit` (a comment or a quoted key, an `index.md` whose links would not read back as planned), `unreadable-frontmatter`, `future-date`, `validate-errors`, `record-to-fix`, `phase-fix-by-hand` (a file or a record does not fit the phase of the document), `migration-changes-meaning` (the migration would change whether a document is retired, what replaced it, or what it is to be reviewed against), `invalid-config`, `no-parent-index` (no index.md in the parent to link a new `index.md` from, for `index`), `draft-has-errors`, `draft-exists` and `draft-record-invalid` (drafts an LLM made), `record-has-errors` (the records `stamp` and `migrate` make bring `validate` errors) |
| `ask-person` | A person chooses one of the ways the message gives; `command` is `null` | `phase-ask-person` (the phase of the document does not allow the operation, and there is more than one other way), `not-reviewed` (finalizing a document that is to be reviewed first; a person tells whether the review changed its meaning), `replacement-to-fix` (a record of a replacement cannot be moved to `format: 3` with the same meaning; `choices` has the ways), `review-without-record` (record the content as it is with `stamp`, or give `--meaning-changed` when the meaning changed), `no-timezone` (confirm the time zone with the user and give it with `--timezone`), `body-exists` (show the `.body` to the user and ask whether to give it or remove it) |
| `nothing-to-do` | Nothing needs to change; check what was asked | `nothing-to-change`, `nothing-to-record`, `no-change-since-record`, `dependency-exists`, `no-duplicate-dependency`, `already-kept`, `phase-nothing-to-do` (the document is in that phase already) |

### Recording an update (`adaptrace stamp`)

Writes `generated` for a change of the content by a person that is no review ([ADR-064](../../.adaptrace/decisions/adr-064-content-hash.md), [ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)). A review, a wording-only fix included, is recorded with `review` ("Recording a review" below).

```bash
adaptrace stamp decisions/adr-0002-ses.md --by human:sato  # content changed: generated
adaptrace stamp decisions/adr-0002-ses.md --body-file .adaptrace/decisions/adr-0002-ses.md.body --by human:sato  # the new body and its record in one write
```

- Given documents, it writes `generated`, keeping the other fields of the one there. When rewriting it would remove a comment in the frontmatter, it refuses. It sets `content_sha256` to the hash of the content now. `modified` is written too. An old `timestamp` is removed when `generated` is written. A `sha256` that v2.x wrote in `generated` is removed when it is rewritten
- `--by` is required: the person who changed the content. An empty value is a wrong use. The datetime can be given with `--at`; otherwise now is written in the `timezone` of `adaptrace.yml`, or in UTC without one. `--at` is an ISO 8601 datetime with a UTC offset; one more than 10 minutes in the future is a usage error. A datetime before the document's latest record or its `modified` is refused: the record would not be the latest, and `modified` would go back
- Writing `generated` for a document whose content matches `content_sha256`, whose latest record is a `generated`, and with no review request left, is refused. When the latest record is a `verified`, it can be written: a change recorded as a review can be recorded again with `generated`. When a request is left, it can be written: the rewrite behind the request can be recorded as a change of the content. Nothing changed, and its dependents would only look out of date. For a record of a review, use `review` ([ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)). When a change of a dependency changed the meaning, record it with `review --meaning-changed`, with the body as it is ([ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md)); the refusal says so too
- Review requests (`review_requested`) are left as they are. To settle one, use `review` ("Recording a review" below)
- What the phase allows is told by the shared rules ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md))
  - A retired document is refused
  - For a finalized document, a change of the body cannot be recorded. A change of the frontmatter alone can, on a person's word. `confirm` has what to confirm
- As it records no review of the dependencies, the "Checks before writing `verified`" are not made. The `--verified` and `--ack` of v2.x were removed (ADR-089)
- It runs the entry check first ("The entry check" above). It does not write to a document `validate` reports an error for, except a dependency on a document that does not exist (`dependency-target`; a URL or a path outside the bundle is not excepted): a change by hand is recorded first, and `link --remove` takes the dependency out after
- The new body can be given with `--body-file <file>` ([ADR-111](../../.adaptrace/decisions/adr-111-body-file-for-records.md)). The body and the record are written in one write, with no body edited by hand. The diff shows the change of the body too. The record is decided as for the document with that body written. It takes one document
  - `adaptrace body <document> --write` writes the body as it is to `<document>.md.body` ("Writing out the body" below). Change only what needs changing, and give it
  - As an exception, for a document with no `content_sha256`, a body other than the one it has gives the dependents no first version (ADR-103): they have not seen that body. Whether the body is the same is compared as the content hash does: line ends, blank lines around the body and a BOM do not count
  - The file is taken as `new` takes it. `-` reads stdin. A BOM is removed, and line ends become LF. A blank line follows the frontmatter, and the text ends with one newline. The document keeps its BOM and line ends, as with other writes. A file starting with `---` is a usage error. The frontmatter is the document's own
  - `<document path>.body` beside the document (such as `tasks/x.md.body`) is removed once it is written. If that file changed after it was read, nothing is written (ADR-105)
- By default it only shows the diff. With `--write` it writes. When the changes would bring `validate` errors into the bundle, nothing is written
- `--format json`: `changes`, `skipped`, `newIssues`, `errors` and `writeError`. `changes` gives per document `path`, `record`, `written` and `diff`; `record` is the record written, `generated`; for a dependent taking the first version of a document it depends on (ADR-103), `dependency_versions`. `skipped` gives per document `path` and `reason`
- The exit code is 1 when there are errors, a write failed, or it refuses by the state of the bundle or a document; 2 for a usage error; and 0 otherwise ([ADR-095](../../.adaptrace/decisions/adr-095-refusal-exit-code.md))

### Checks before writing `verified`

A record of a review writes how the dependencies look now in `dependency_versions` ("Dependency review record" above), and their `older-than-dependency` in `stale` goes away; the dependencies of kept requests are left out (ADR-094). So the commands that record a review refuse when a dependency changed after the document was last reviewed ([ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md), [ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)).

- They are `link --reviewed`, `review` (with `--meaning-changed` and `--keep-requests` too), `migrate --reviewed` (with `--meaning-changed` too). Records of an edit (`stamp`, `set`, the MCP `propose_update`) record no review of the dependencies, and make no check. For a `none` or `minor` judgment, `assess` makes no update proposal that writes `verified`, and says why
- The dependencies the operation deals with are left out: for `link`, a dependency newly added under a key `stale` follows (`depends_on`, `derived_from`, `satisfies`), and one removed. One already followed under another key is not left out when added, nor one removed that is still named under such a key; for `assess`, the dependency judged; and, for every command, the `because` documents of the review requests the document has, removed or kept: a kept request keeps the document listed by `stale`, and a removed one is what the operation reviewed. The `because` document of a kept request is not recorded as reviewed ("Dependency review record" above)
- When the user also checked the change of another dependency, name it with `--ack <dependency>`; in MCP, `ack`. Give each one. A dependency is a path from the bundle root. A value that is not a document is a usage error, and so is giving it to an operation that makes no check
- A document without a record is not checked, and needs no `--ack` ([ADR-097](../../.adaptrace/decisions/adr-097-first-record-ack.md)): `stale` does not compare it with its dependencies, so its record hides no change. As with the first `stamp`, it is taken as written against the dependencies as they are now. But a review that would write only `verified` to a document without a record is refused, as `review` refuses it: `link --reviewed`, and the `verified` proposal of `assess`. It would make a document with `verified` alone, which `validate` warns about. To record the content as it is, record it with `stamp` first. When its meaning changed, record it with `generated` by giving `--meaning-changed`. Only `stamp` writes the first version to the dependents (ADR-103)
- A refusal names the dependencies not checked

### Changing frontmatter keys (`adaptrace set <document>`)

Changes keys of an existing document other than the dependency keys and the records ([ADR-078](../../.adaptrace/decisions/adr-078-frontmatter-by-tools.md)). A person edits only the body by hand, and the frontmatter is changed with this command and the others. This command writes the record of the change.

```bash
adaptrace set tasks/sender.md --set work_state=done --set owner=kato --by human:sato  # not the content: modified only
adaptrace set tasks/sender.md --set "title=Build the sender" --by human:sato     # the content (title): generated
adaptrace set tasks/sender.md --unset due --by human:sato                        # remove a key
```

- `--set key=value` writes a value to a key, and `--unset key` removes a key. Both can be given more than once. Values are read as with `new --set`: a key given more than once becomes a list, and `tags` and `participants` are lists even with one value. `sources=<value>` is a list of sources with those titles, replacing `sources` as it is. A source there now with the same title is kept as it is (its `resource`, `sha256`, `url` and so on). A source without a title cannot be named, so it stays where it was. A new source with a `resource` or `url` cannot be added: one added by hand is recorded with `stamp`. `key=null` records that there is no value, and cannot go with other values
- A dependency key (`depends_on`, `derived_from`, `satisfies`, `blocks`, `supersedes`, `changes`, `amends`) is a usage error: use `link`. A record key (`created`, `generated`, `verified`, `modified`, `timestamp`, `review_requested`, `resource_sha256`, `content_sha256`, `dependency_versions`, `health_kept`, `finalized`, `decisions`) and a copy (`superseded_by`, `amended_by`) are usage errors too
- `type` cannot be changed ([ADR-147](../../.adaptrace/decisions/adr-147-type-is-not-set.md)). When the type is wrong, make a document of the right type and cancel this one. `state` cannot be set either: use `work_state` or `decision_state`. A `state` the migration left can be removed with `--unset state`. `title` takes one value
- What the phase allows is told by the shared rules ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md))
  - In a finalized document, `title`, `resource` and `decision_state` cannot be changed, and `sources` can only be added to. `generated` is not changed
  - In a retired document, `title`, `resource` and `sources` cannot be changed
  - The `decision_state` of a change request is not changed with `set`; the value written when it was made stays. A decision is recorded with `decide` ("Recording a decision about a change request" below)
  - A change of `status` follows the table in [the state transitions](lifecycle.md) (in Japanese): `status=deprecated` cancels a document, and `--unset status` approves a draft requirement or reopens a cancelled document. When it reaches other documents, `confirm` has what to confirm
- When a content key (`title`, `sources`) changes, `generated` is written, and `content_sha256` is set to the hash of the content now. Its other items stay, and a legacy `timestamp` is removed. When only other keys change, only `modified` is written ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). Both write `modified`
- A key whose value is a number or a boolean gets the value as that type when the text reads as one (`3` for `priority: 2` is the number `3`)
- A key given the value it has (a number given as text too) is no change and is not written again. Setting a `title` or another key changed by hand back to its value at the time of `content_sha256` writes `modified` only, as the frontmatter is the recorded one again. A body also edited by hand is recorded after it
- Removing `resource`, or changing it to another file, removes `resource_sha256` too: it is the hash of the file reviewed before. Naming the same file another way (with `./`, for example) is not a change to another file
- `resource` cannot be given a Markdown file in the bundle (`resource-in-bundle`). The same holds for `new`, and for `propose_update` and `propose_document` of MCP ("Non-Markdown files" below)
- Changing a content key of a document whose content changed after `content_sha256` without a record is refused, except for setting it back to a recorded value as above: `generated` would record that change too. Record it first: a body change with `review` or `stamp`, and a frontmatter change with `stamp`, or undo it. Changing a content key of a document with neither a record nor `content_sha256` is refused too, as only a hash tells a change without a record. Record it with `stamp` first
- A document that does not follow the rules is refused, whatever keys change ("The entry check" above)
- Changing a content key of a document with `validate` errors is refused: `generated` would record the errors as part of the content. Fix them first
- A new key is written above `modified`, or above `generated` when there is no `modified`. A change that would remove a comment in the frontmatter, or cannot be made safely (a quoted key, for example), is refused, and so is a change that leaves the values as they are, or an `--unset` of a key the document does not have
- A change of a content key moves `generated`, but it is a record of an edit, so the versions of the dependencies in `dependency_versions` stay ([ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)); only the `of` of each entry moves to the new content ([ADR-092](../../.adaptrace/decisions/adr-092-dependency-versions.md)). A dependency changed after the document was last reviewed stays listed by `stale`. After reviewing the document against it, record that with `review`. `--ack` was removed in v3.0.0
- `--by` is required. The time (`--at`) follows the same rules as `stamp`
- The MCP `propose_update` drafts its change with the same code ([ADR-076](../../.adaptrace/decisions/adr-076-mcp-write-tools.md)). Unlike this command, it can also replace the body with `body`. A change of the body is a change of the content: it writes `generated`, and is refused on the same conditions as a content key
- By default it shows the diff only, and `--write` writes it. It is not written when the change would add `validate` errors. `--format json` returns `path`, `record` (`generated` or `modified`), `set`, `unset`, `confirm` (what a person confirms), `diff`, `newIssues`, `errors`, `written` and `writeError`

### Changing dependencies (`adaptrace link <document>`)

Changes the dependency keys of an existing document ([ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)). This command writes the records for a change of dependencies.

```bash
adaptrace link tasks/sender.md --add depends_on=/decisions/adr-0003-sms.md --by human:sato             # writes a review request
adaptrace link tasks/sender.md --add depends_on=/decisions/adr-0003-sms.md --reviewed --by human:sato  # reviewed on the spot: verified
adaptrace link tasks/sender.md --remove depends_on=/decisions/adr-0001-sendgrid.md --by human:sato     # only removed: modified and content_sha256 only
adaptrace link tasks/sender.md --remove depends_on=/decisions/adr-0001-sendgrid.md --meaning-changed --by human:sato  # removed, and the meaning changed: generated
adaptrace link tasks/sender.md --dedupe depends_on=/decisions/adr-0003-sms.md --by human:sato          # a dependency written twice left once: modified and content_sha256 only
```

- `--add <key>=<dependency>` adds and `--remove <key>=<dependency>` removes; both can be given more than once. The keys are all the dependency keys. Which of them can be used depends on the phase and the type of the document ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md))
  - `supersedes` and `amends` can be added only to a draft of a type that is not changed once finalized. They name a document that is finalized and in effect; `amends` names one only. Adding one replaces nothing yet: it takes effect when the document is finalized
  - To a finalized document, only the grounds `derived_from` and `depends_on` can be added. When the document added is dated after the finalizing, or has no date, `confirm` has what to confirm. `supersedes` and `amends` of a finalized document cannot be removed
  - No dependency can be added to a retired document
- A dependency is a path from the bundle root, with or without the leading `/`. An added dependency is written as a bundle absolute path starting with `/`. A single value is not made a list when it was a single value or the key is new
- The body and the other keys are left as they are. `generated` is left too, and `modified` is updated, except that a draft gets `generated` (below)
- For each dependency added, an entry is added to `review_requested`: `by` is `adaptrace/link`, and `because` the dependency added. `content_sha256` is set to the hash of the content after the rewrite. `stale` lists the request until `review` removes its entry
  - Writing a request on a document with neither a record nor `content_sha256` is refused: the `content_sha256` after the rewrite would take the content never recorded as recorded. Record it with `stamp` first. Drafts are not refused
- `--reviewed` is for when the user judges on the spot that the body still holds under the new dependencies. No request is written, and `verified` is added. Without `--add`, it is a usage error
- When dependencies are only removed, neither a request, `verified` nor `generated` is written; only `modified` and `content_sha256` are updated ([ADR-090](../../.adaptrace/decisions/adr-090-link-remove-edit.md)): removing alone is neither a review nor a change of meaning. As with `set`, a document with no record (`generated`, `content_sha256`) is refused: record it with `stamp` first. `dependency_versions` loses the removed dependency's entry and keeps the others. The dependents do not become review targets. The "Checks before writing `verified`" are not made, and `--ack` is a usage error
- When the user judges that removing changed the meaning of the document, give `--meaning-changed` ([ADR-093](../../.adaptrace/decisions/adr-093-link-meaning-changed.md)). `generated` is written besides `modified`, so the dependents become review targets. No dependency was reviewed, so `dependency_versions` changes as for removing alone: the removed dependency's entry goes, the others are kept. The "Checks before writing `verified`" are not made, `--ack` is a usage error, and a document with no record is refused
- A dependency written twice or more under one key is left once with `--dedupe <key>=<dependency>` ([ADR-113](../../.adaptrace/decisions/adr-113-link-dedupe.md)). The first entry stays and the others go. The dependencies stay the same, so, as for removing alone, only `modified` and `content_sha256` are updated; `dependency_versions` and review requests are left as they are. The command picks the time, as for any other write. A dependency that is not repeated is refused (`no-duplicate-dependency`). A dependency whose document is gone is a usage error, as the error would stay when it is left once: take it off with `--remove`. Naming a dependency also given to `--add` or `--remove`, and `--reviewed` or `--meaning-changed` with `--dedupe` alone, are usage errors
- `--meaning-changed` with `--add` needs `--reviewed`: the review against the new dependency is what the judgment of a change of meaning rests on. `--reviewed --meaning-changed` is a review with a change of meaning, writing `generated` in place of `verified`, with the "Checks before writing `verified`". When the meaning is judged changed after an `--add` that wrote requests, `stamp` records it, as the requests are still there
- Review requests about a dependency removed are removed in the same write: nothing is left to review against. A request about a dependency still named under another key stays
- A dependency can be given as an ID (without `.md`). A document that no longer exists is matched by how the value is written
- When `verified` is written, the "Checks before writing `verified`" are made
- For a draft, neither a request nor `verified` is written, but `generated` (`--reviewed` and `--meaning-changed` are refused, and `--ack` is a usage error): a draft is still being written, and a change of its dependencies is part of writing it. `stale` shows the dependencies added until a review is recorded
- When a dependency removed has a change not reviewed yet, `unreviewed` shows it, since no command shows that change after the removal
- These are refused
  - The phase or the type of the document does not allow the change (above)
  - A document `validate` still reports an error for after the change. An error the change fixes does not count: removing a dependency on a document that no longer exists is accepted. A change that makes a cycle is refused
  - A document whose content changed without a record after its latest record (`stale-generated`). Record it with `stamp` first. Drafts are not refused
  - A document that does not follow the rules ("The entry check" above)
  - A dependency to add that is retired, is a version made by `snapshot` (except for `amends`), or is there already
  - A dependency to remove that the key does not have. A dependency written twice under one key is removed whole
  - A key whose value is not a path or a list of paths
  - A frontmatter that cannot be rewritten safely (a comment would be lost, a quoted key, and so on)
- These are usage errors
  - A dependency to add that does not exist, or is the document itself
  - The same dependency removed and added under the same key: nothing changes
- By default it only shows the diff. `--write` writes it. When the change would bring `validate` errors to the bundle, it is not written. `--at` follows the same rules as `stamp`
- `--format json`: returns `path`, `record`, `added`, `removed`, `dropped`, `unreviewed`, `confirm`, `written`, `diff`, `newIssues`, `errors` and `writeError`. `record` is the record written: `review_requested`, `verified`, `modified` (when it only removes dependencies) or `generated`. `dropped` holds the `because` of the requests removed with their dependency. `unreviewed` lists items with `dependency` and `since`, and `confirm` what a person confirms
- The exit codes are the same as `stamp`'s

### Recording a review (`adaptrace review <document>`)

Records a review and, in the same write, settles review requests ([ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md), [ADR-077](../../.adaptrace/decisions/adr-077-review-command.md), [ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)). As the removal and the record are one write, an entry is never removed alone. The `settle` of v2.x was removed: `settle --changed` is replaced with `review --meaning-changed`. The user gives only what the reviewer judged. The command decides from the document whether to write `verified` or `generated`, and which requests to remove.

```bash
adaptrace review tasks/sender.md --by human:sato                                       # no change needed, or only the wording was fixed
adaptrace review tasks/sender.md --meaning-changed --by human:sato                     # the review changed the meaning of the body: generated
adaptrace review tasks/sender.md --because /decisions/adr-0003-sms.md --by human:sato  # settle only the requests because of that document
adaptrace review tasks/sender.md --files --by human:sato                               # the files in resource and sources were reviewed too
adaptrace review tasks/sender.md --keep-requests --by human:sato                       # a wording fix, with the requests left
```

- How it is recorded

| The document | Without `--meaning-changed` | With `--meaning-changed` |
| --- | --- | --- |
| No change after `content_sha256` | `verified` | `generated` when a dependency changed after the last review or there is a review request; refused with neither |
| Its body changed after `content_sha256` (`stale-generated`) | `verified` (`content_sha256` set to the current hash) | `generated` |

- The review requests are removed in the same write. With `--because`, only the entries whose `because` is that document are removed; without it, all are. A document with no request is recorded too. A document that no longer exists is matched by how the entry is written
- With `--keep-requests`, `verified` is written and no request is removed: a wording fix is recorded on a document whose requests are not judged yet. It cannot be given with `--meaning-changed` or `--because`. A change of meaning with the requests left is recorded with `stamp`
- With `--files`, the current SHA-256 of the files in `resource` and `sources` is recorded in `resource_sha256` and `sources[].sha256`. Without it, they are not recorded, and `stale` keeps showing the changed files
- What the phase allows is told by the shared rules ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md))
  - A retired document is refused
  - For a finalized document, only a review that needed no change is recorded. It is refused when the body or the frontmatter changed, and with `--meaning-changed`. `--files` records only the files of `sources`, and a `resource` file not recorded yet
- These documents are recorded too
  - A draft. `status` is left as it is; approving is another step
  - A document whose content changed after the request without a record. Without `--meaning-changed`, `verified` is written, as a wording fix
- The "Checks before writing `verified`" are made, with `--meaning-changed` too
- These are refused
  - `--because` for a document with no request, or with no request because of that document
  - A document whose `review_requested` is not a list, or that has `validate` errors. A dependency on a document that does not exist (`dependency-target`) is allowed: `review` changes no dependency. Remove it with `link --remove` after the record
  - A document with an entry that cannot be read (no `by`, or an `at` without a UTC offset, for example): the entry check refuses it. Review it, then record it with `migrate <document> --reviewed --by <actor>`
  - `--keep-requests` for a document with no request
  - `--meaning-changed` for a document whose content matches `content_sha256`, with no dependency changed after the last review (`older-than-dependency` in `stale`) and no review request, unless the `resource` file `--files` records changed since it was recorded, or was not recorded yet ([ADR-150](../../.adaptrace/decisions/adr-150-decided-resource.md))
- A change of meaning need not come with a change of the body ([ADR-098](../../.adaptrace/decisions/adr-098-meaning-without-body.md)). When the user judges that a change of a dependency changed the meaning, give `--meaning-changed` with the body as it is: `generated` is written, and the dependents are to be reviewed. The check before writing `verified` is made
  - A document whose `title`, dependency keys or `sources` changed after `content_sha256` without a record, with `--meaning-changed` too. A person edits only the body by hand; these keys are changed with the CLI, the MCP tools or the skills. Record the change with `stamp` first. A dependency edited by hand can also be undone and then changed with `link`. The content is compared with `content_sha256`
  - Without `--meaning-changed`, a document with no record (`generated`, `verified`): its content was never recorded
  - A document that does not follow the rules ("The entry check" above), with `--meaning-changed` too. When the whole document was reviewed, record it with `migrate <document> --reviewed --by <actor>`
  - `--files` for a document whose `resource` and `sources` name no local file, or name a file that cannot be read. When the SHA-256 of the `resource` file is recorded anew, a file of `sources` that cannot be read is not refused: its SHA-256 is not recorded, `unread` names it, and a record it has stays
- `--keep-requests` with `--meaning-changed` or `--because` is a usage error
- The new body can be given with `--body-file <file>` ([ADR-111](../../.adaptrace/decisions/adr-111-body-file-for-records.md)). The body and the record are written in one write, as with `stamp` ("Recording an update" above)
- By default it only shows the diff; `--write` writes it. `--at` follows the rules of `stamp`
- `--format json`: returns `path`, `record`, `settled`, `kept`, `recorded`, `unread`, `written`, `diff`, `newIssues`, `errors` and `writeError`. `settled` is the `because` of each removed entry (`null` when it has none), `kept` the number of entries left, `recorded` the keys recorded with `--files` (`resource_sha256`, `sources`), and `unread` the files of `sources` that could not be read, so were not recorded
- The exit code is the same as for `stamp`
- The MCP `propose_review` makes its draft with the same code. `body` passes a fix of the body made in the review; an empty body is refused. `keepRequests` stands for `--keep-requests`

### Recording a decision about a change request (`adaptrace decide <change request>`)

Records that a change request was approved, rejected, deferred and so on ([ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)). A change request is still edited after its approval, so it is not finalized; this command records the decision.

```bash
adaptrace decide change-requests/cr-003.md --decision-state approved --agreed-by "Tanaka, A Corp." --agreed-at 2026-12-22 \
  --basis meetings/2026-12-22-weekly.md --by human:sato
```

```yaml
decision_state: approved
decisions:
  - { state: rejected, agreed_by: "Tanaka, A Corp.", agreed_at: 2026-12-10, by: human:sato, at: 2026-12-10T15:00:00+09:00, content: 3a1f09bc/77c0d2e4 }
  - { state: approved, agreed_by: "Tanaka, A Corp.", agreed_at: 2026-12-22, basis: /meetings/2026-12-22-weekly.md, by: human:sato, at: 2026-12-22T16:00:00+09:00, content: 91be44d0/77c0d2e4, resource: ../files/cr-003.xlsx, resource_sha256: 3f2a…c91e }
```

- `decision_state` becomes the value of `--decision-state`, and one entry is added at the end of `decisions` in the same write. The earlier decisions stay. Who agreed, when and the basis are not taken from the one before. The same value can be recorded again, as a request may be approved anew after a change

| Item | Required | Content |
| --- | --- | --- |
| `state` | Yes | What was decided (`--decision-state`) |
| `agreed_by` | No | Who decided (`--agreed-by`). An empty value or `null` is a usage error |
| `agreed_at` | No | When it was decided: a day, or a date and time with a UTC offset (`--agreed-at`). One in the future, or after `--at`, is a usage error. A day is compared with the later of the day written in `--at` and that day in the time zone of the bundle. Without `--at`, a date and time up to 10 minutes ahead is taken as a clock difference |
| `basis` | No | The document that shows the decision, as a bundle absolute path (`--basis`). The change request itself is a usage error. One that is not in the bundle is refused with `not-in-bundle`; that it is gone later is not checked |
| `by`, `at` | Yes | Who recorded it (`--by`), and when (`--at`; now by default) |
| `content` | Yes | The short form of `content_sha256` when it was decided, as `of` in `dependency_versions` |
| `resource` | No | The value of `resource` when it was decided. Not written when the document has none |
| `resource_sha256` | No | The value of `resource_sha256` when it was decided. Written only when `resource` names a local file whose SHA-256 is recorded |

- The last decision is the entry with the latest `at`; of entries with the same `at`, the one written after
- Any value can be given to `--decision-state`. For one that means none of approved, rejected and deferred, `confirm` tells that the request stays undecided. `decision_states` in `adaptrace.yml` gives the values their meaning
- When a request that changed after its approval is approved again, `confirm` asks to check that the approval is of the request as it is now, as the record ends `changed-after-approval`
- What is decided on includes the file of `resource` ([ADR-150](../../.adaptrace/decisions/adr-150-decided-resource.md)). One that is missing or cannot be read is not refused: `confirm` tells that it was not compared. The files of `sources` are reference material, and are not looked at
- A change of `resource` after an approval is told from the records in the document alone; no file is read. `stale` tells of a change of the file that is not recorded
  - `resource` changed to another file or URL, added or removed is warned about with `changed-after-approval`. Recording it with `review --files` does not end the warning; recording a decision again with `decide` does
  - The same file written another way, and a file elsewhere with the same recorded SHA-256 (moved or renamed), give no warning. As `set` removes `resource_sha256`, a moved file is warned about until `review --files` records it
  - A change in the same file is treated as one of the body: no warning when recorded with `review --files` alone, and a warning when recorded with `--meaning-changed`. A difference with no `verified` is taken as brought by a merge, and is warned about
  - When a moved file also changed, before or after the move, there is a warning even for a wording fix alone: the SHA-256 cannot tell whether it is what was approved. Record a decision again with `decide`
  - These cannot be told:
    - a change of what a URL leads to
    - a change request moved alone to another directory, where the same relative path in `resource` leads to another file. `stale` tells of it as a changed file: check which file it is before recording that the meaning did not change
    - a different file, when at the approval it could not be read and had no recorded SHA-256. `confirm` tells of it at the approval
- It refuses
  - a document that is not a `Change Request`, and a retired change request, which is reopened first
  - a document with a change that has no record (`unrecorded-change`), or with no record of its content (`no-content-record`): what was decided on could not be told. A `resource` file that differs from its recorded SHA-256, or has none, is refused with `unrecorded-change` too: record it with `review --files` first, with `--meaning-changed` too when the meaning changed
  - an `--at` before the latest record, `modified` or the last decision of the document (`at-before-record`)
  - a document whose `decisions` has another shape (`unsafe-edit`), which is fixed by hand first
- `generated` and `content_sha256` stay, so no dependent is to be reviewed
- When a change of meaning is recorded, or a dependency (`changes` included) is changed, after an approval, `validate` warns with `changed-after-approval`. The `--at` of a change of meaning is after the last decision; the same time is refused with `at-before-record`. A change recorded in `verified`, such as a wording fix, gives no warning. Merging an approval with a change of meaning from another branch conflicts at the `modified` line. A text kept there that was not approved is warned about with `changed-after-approval`, but not where a `verified` follows both the approval and the change of meaning, as it then looks like a wording fix. After such a merge, put the approved text back, or ask for a decision on the request as it is now and record it with `decide`. The warning goes when a decision is recorded again with `decide`. A retired change request, and one with no `decisions`, are not checked
- By default it only shows the diff; `--write` writes it
- `--format json`: returns `path`, `decision_state`, `decision` (the entry added), `confirm`, `diff`, `newIssues`, `errors`, `written`, `writeError` and `readSha256`
- To record the decision only on what the preview showed, pass the `readSha256` of the preview to `--expect-sha256` ("The check just before writing" above)
- The exit code is the same as for `stamp`
- The MCP `propose_decide` makes its draft with the same code

### Finalizing a document (`adaptrace finalize <document>`)

Makes a draft of a type that is not changed once finalized a fixed document ([ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md), [ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)). Its body and title do not change after that. One run finalizes one document.

```bash
adaptrace finalize decisions/adr-012.md --decision-state accepted --agreed-by "Tanaka, Company A" --agreed-at 2026-12-22 \
  --basis meetings/2026-12-22-weekly.md --by human:sato
```

```yaml
decision_state: accepted
finalized: { agreed_by: "Tanaka, Company A", agreed_at: 2026-12-22, basis: /meetings/2026-12-22-weekly.md, supersedes: /decisions/adr-004.md, by: human:sato, at: 2026-12-22T16:00:00+09:00 }
```

- A `Decision` and an `Approval` need `--decision-state`, which is written in `decision_state` by the same write. For another type it is a usage error

| What the value means (`decision_states`) | What is done |
| --- | --- |
| Approved | Fixed. `supersedes` and `amends` take effect |
| Rejected | Fixed, and kept as the record of the rejection. `supersedes` and `amends` do not take effect, and are not written in `finalized` |
| Deferred, or a value with no meaning set | Refused with `decision-not-final`. It stays a draft; write the value alone with `set` |

- `--agreed-by`, `--agreed-at` and `--basis` follow the rules of `decide`. What is not given is not written. Do not guess it
- Every document named in `supersedes` is retired (superseded). The one named in `amends` stays in effect, amended by this one. The old documents get copies ("The record of finalizing" above)
- When `resource` names a local file with no hash recorded, its SHA-256 now is written in `resource_sha256`
- `status: draft` is removed. The body, `title`, the dependencies, `generated`, `content_sha256` and `dependency_versions` do not change, as finalizing is neither a change of the content nor a review
- It refuses the following, and writes nothing
  - A document that is not a draft, and one of a type kept up to date. Finalizing a document with `snapshot` (a version) comes in a later version
  - A document with `validate` errors
  - A document changed without a record (`unrecorded-change`), and one with no record of its content (`no-content-record`)
  - A document whose `resource` file is not as its SHA-256 was recorded (`unrecorded-change`), or is missing or cannot be read (`unreadable-file`). The same goes for a rejection
  - A document whose `resource` names a Markdown file in the bundle: a document, `index.md` or `log.md` (`resource-in-bundle`). Adaptrace writes records in these, which changes the SHA-256 with no change of the content. Tell the relation to a document with a dependency key. Markdown outside the bundle, text files and binary files may be named. A value without `.md` (`orders`, `/api/orders`) is taken as an identifier and is not refused
  - A document in `stale` (`not-reviewed`): record the review with `review` first. One only past its review date (`expired`) is not refused
  - A document in `supersedes` or `amends` that is not finalized and in effect. When there are several, every reason is told. A rejection does not ask whether they are in effect
  - A document in `supersedes` that has `amends`: amend it again, or replace the document it amends
  - A document that would not be fixed once finalized, such as one whose `amends` names what it supersedes
- The finalized document is written first, and the copies after it. When only a copy cannot be written, it is finalized all the same: the exit code is 1, and `copiesLeft` names the documents left. It need not be run again; the next command that writes each document puts its copy right
- Nothing is written in the dependents. `stale` lists those to review
- It only shows the changes by default. `--write` applies them
- `--format json` returns the following

| Key | Content |
| --- | --- |
| `path`, `finalized`, `decision_state` | The document, and the values written. `decision_state` only for a `Decision` and an `Approval` |
| `effects` | What it does to the other documents: `retired` (retired now, with the reason), `restored` (in effect again, with the phase), `cancelledAgain` (cancelled again), `amended`, `noLongerAmended`, and `toReview` (the dependents to review now, with the dependencies that are why) |
| `leftOut` | The dependencies of the replaced documents that this one has not: `path`, `key`, `dependency` |
| `proposals` | Other drafts that are to replace or amend the same documents: `path`, `key`, `target`. They do not stop it |
| `copies` | The documents that get copies, with the diffs |
| `confirm` | What a person confirms |
| `diff`, `newIssues`, `errors`, `readSha256` | As for `decide` |
| `written`, `writeError`, `copiesLeft` | Whether it was finalized, the failure of a write, and the documents whose copy was not written |

- To finalize a document as it is made, use `new --finalize` ("Creating a document")

### Revoking (`adaptrace revoke <document>`)

Takes back that a document was finalized ([ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)). The document is retired (revoked), and what it replaced is in effect again. It cannot be made a draft again: to decide the same once more, make a new document.

```bash
adaptrace revoke decisions/adr-012.md --reason "Finalized before the agreement" --by human:sato
```

```yaml
finalized: { supersedes: /decisions/adr-004.md, by: human:sato, at: 2026-12-22T16:00:00+09:00, revoked: { by: human:sato, at: 2026-12-23T09:00:00+09:00, reason: Finalized before the agreement } }
```

- `--reason` is required, in one line
- A fixed document, and one cancelled after it was finalized, can be revoked, even when changed without a record
- It refuses a document with a later change on it: one that was replaced, or that a document in effect amends. The documents to revoke first are told, in the order to do it. One that is retired with the document it amends is to be cancelled before it is revoked, and that is told too
- The old documents lose their copies. The order of the writes, and what a copy that cannot be written means, are as for `finalize`. Where the records of an old document are broken, its copies are left and `confirm` tells of it; the revoke is not refused
- A document a person cancelled is cancelled again. To keep one that is in effect again cancelled, run `set --set status=deprecated` after the revoke. `confirm` in the preview has the command for each
- It only shows the changes by default. `--write` applies them
- `--format json` returns `path`, `revoked` (what is written), `effects`, `named` (the documents that depend on the one revoked), `copies`, `confirm`, `diff`, `newIssues`, `errors`, `readSha256`, `written`, `writeError` and `copiesLeft`. A key `finalize` has too means the same

### Competing decisions

When people replace the same document apart from each other and a merge brings it together, the decisions compete. Adaptrace does not tell which one holds ([ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)). It shows what whoever decides needs to choose.

| Kind (`kind`) | What it is |
| --- | --- |
| `replaced-twice` | Two or more documents replaced one that was not revoked. It is settled once the replacements all go through one document, however they are followed |
| `replaces-revoked` | Another document replaced one that was revoked. Two or more are told as this one competition |

- For `replaces-revoked`, those cancelled do not count: they have no effect. One that a document in effect replaced since counts all the same
- `validate` tells one `competing-decisions` on the document they are about
- They can be settled with one `revoke` at a time: a write that adds no candidate does not count those left as a new error
- `show` has the same `competing` for any of the documents. The candidates are by path
  - `kind`, `of` (the document they are about) and `candidates` (those that replaced it)
  - Each candidate has `path`, `title`, `decision_state`, how it stands now (`phase`, `reason`, `replacedBy`), and `by`, `at`, `agreed_by`, `agreed_at` and `basis` of its finalize; `null` for what is not recorded
  - `toKeep`: how to keep that decision: `commands` (to run in this order), `kept`, `revoked`, `inEffect` (whether the one kept is in effect then: `false` when it was cancelled or another replaced it since, `null` when none is kept, or it cannot be told), `effects` (once the revokes are done), `reopens` (the other competitions that are there again then, each with `kind`, `of` and `candidates`) and `problem` (why it cannot be kept as it is, or `null`). Steps are told only when all of them can be run and settle it. Otherwise there is only the `problem`: `commands`, `kept`, `revoked` and `reopens` are empty, and `inEffect` and `effects` are `null`
  - `candidates` also has the document in effect that replaced one of them since. To keep a decision, what it replaced is not revoked
  - Of `replaces-revoked`, `toKeep.commands` revokes the candidates and finalizes the same decision in a new document. `toKeepNone` only revokes them
- The JSON of `stale`, `impact` and `progress` has the list `competing`: `kind`, `of`, `candidates` and `dependents` (the documents whose dependencies lead through it). It is empty when there are none. `impact` and `progress` have only those that touch what they report
- Until it is settled, a dependency is compared with the first by path of the documents that replaced it. Those cancelled are among them, so it may be one that is not in `candidates`. As that is not settled, the comparison has `provisional: true`; in `progress`, the item with such a dependency toward the change request, or one of whose candidates the change request reaches, has it. What is to review and the exit code do not change

## Impact analysis (`adaptrace impact <document>`)

Lists the review candidates when a document changes.

- It follows `depends_on`, `derived_from` and `satisfies` in reverse. It does not follow `blocks` or `supersedes`
- The first level is "Direct" and later levels are "Indirect", nearest first
- When a dependency was replaced, it is taken as a dependency on the replacing document. When what `amends` names changes, the amending document is listed. When a document that amends the dependency changes, the dependents are listed too ([ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md))
- Documents that need a review along the dependencies from the changed document are marked `needs review` ([ADR-088](../../.adaptrace/decisions/adr-088-dependency-hash.md)): a document whose dependency on the way changed after its last review, a document whose dependency on the way is marked `needs review`, and a document that has no record, so cannot be compared. So are documents with a review request left whose `because` is the changed document, or a document it replaces with `supersedes`, following the chain of replacements; requests without `because`, or whose `because` document is no longer there, count too, since they may be about this change. When a request is the reason, the output says "(review requested)" and in JSON `requested` is `true` ([ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)).
- A document for which it cannot be told whether a review is needed is in `unknown`, with `path` and `reason`: one whose phase cannot be told, or whose `content_sha256` is of `v1`
- Retired documents are not listed, but the traversal continues past them. Documents that depend on a retired document are listed
- A document can be given as any of: a path from the bundle, a path starting with `/`, a concept ID (without `.md`), a path from the current directory, or an absolute path
- The bundle is given with `--bundle`. `validate`, `graph` and `stale` also accept `--bundle` (it cannot be combined with `[bundle]`)

### Review order (`--order review`)

With `--order review`, documents are ordered upstream first. Each document comes after all of its targets within the reached documents have been reviewed. Reviewing in this order means no document is reviewed twice.

- The default is `--order depth`. This is the "Direct" / "Indirect" order above
- The order is shown as "steps". A step is the number of levels on the longest path from the starting documents. Retired documents are not listed, so steps are renumbered from 1 using only the listed documents
- Documents in the same step do not depend on each other, except in a cycle. They can be reviewed in any order. Within a step, documents are sorted by path
- Where a document is reached from (the path in `impact`, "Via" in `estimate`) shows the shortest path regardless of `--order`. It is not necessarily the target that decided the step
- Each document in JSON includes `step` regardless of `--order`. With `--order review`, the JSON order also follows the steps
- The order is printed even if the reached documents contain a cycle. Documents in a cycle share the same step. They depend on each other, so review them together. Documents that depend on the cycle come in later steps. A cycle is a `validate` error

## Staleness detection (`adaptrace stale [bundle]`)

Lists documents that match any of the following. The exit code is 0 even if old documents are found.

- A direct target of `depends_on`, `derived_from` or `satisfies`, or what `amends` names, changed after the document was last reviewed ("Dependency review record" above). Check indirect effects with `impact`
- The local file that `resource` or `sources[].resource` points to differs from the recorded SHA-256, or nothing is recorded ("Non-Markdown files" below)
- `review_requested` has a review request not settled yet ("Review requests" below)
- `stale_after` has passed. A value in a form `validate` warns about (a date alone, a datetime without a UTC offset) is still used if it reads as a time, so that a review date is not dropped silently. A date alone counts from 00:00 UTC, and a datetime without an offset is read in the machine's time zone, so the result may differ between machines. Write a time and a UTC offset, as `validate` asks

Retired documents are not listed. A dependency on a retired document is compared like any other.
If the same target is pointed to by several keys, the reasons are merged into one.
`coverage`, `list`, `board`, `health`, `conflicts`, `estimate` and `meeting` warn on standard error about the documents whose phase cannot be told, as their results take them for ones not retired. The matching MCP tools tell it in another text after the result, except `meeting_context` for the `customer` audience.

Documents that cannot be compared with their dependencies are in `unknown` with the reason (`path` and `reason` in JSON): one without a record, one whose phase cannot be told, and one whose `content_sha256` is of `v1`.

A document whose `work_state` is a done value is finished work ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)): a Task done, a Risk closed, a change request implemented and so on. A change upstream may mean reopening the work, so it is not left out. It is shown apart, after the other documents, under a "Done" heading. In JSON, its `done` is `true`. A draft is not approved, so it is not shown as done, whatever its `work_state`.

- The default done values are `done`, `closed` and `implemented`. Case and surrounding spaces do not matter. This is the same default as in `coverage`. For Tasks, when a Backlog.md `config.yml` lists `statuses`, the last one is added, and the ones before it are taken out ("Concepts and commands", [ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md), [ADR-074](../../.adaptrace/decisions/adr-074-done-middle-statuses.md))
- Change them with `--done <value,...>`. Give several values separated by commas; they replace the default. In the MCP `stale`, it is `done`. For Tasks, the last Backlog.md status is added and the ones before it are taken out with `--done` too

### Review requests

Adaptrace adds an entry to `review_requested` of a document it rewrote in a way nobody has reviewed yet ([ADR-065](../../.adaptrace/decisions/adr-065-review-requested.md), [ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md), [ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)). There are two cases: documents `link` adds a dependency to, and documents the `sync` import adds a dependency to. A request the `supersede` of v3.x wrote is treated the same. The last is only when the dependencies are all that `sync` changed ([ADR-096](../../.adaptrace/decisions/adr-096-sync-dependency-import.md)).

```yaml
review_requested:
  - { by: adaptrace/link, at: 2026-12-01T10:00:00+09:00, because: /decisions/adr-0002-ses.md }
```

- `by` is the function that rewrote it, `at` the time of the rewrite, and `because` the bundle absolute path of the document the rewrite came from
- `review_requested` holds only requests not settled yet. An entry there means the request has not been reviewed
- The person who reviews the document settles a request by removing its entry, and also adds `verified` if no change was needed, or updates `generated` if the content changed. A review is recorded with `adaptrace review` (the MCP `propose_review`, [ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)), which removes the entries and writes the record in one write ("Recording a review" above). The MCP `propose_update` refuses `review_requested`
- `generated.at` and `verified.at` do not settle a request by their dates. Writing them for another reason leaves the requests as they are
- While there is a request, `stale` lists the document, one line per request (in JSON, one `review-requested` reason each, so their number is the count of requests), apart from the date comparison and whatever the dependency key. The reason is a "rewritten by" line; in JSON it is `{ "kind": "review-requested", "by": "<function>", "at": "<datetime>", "because": "<path>" | null }`
- A change that records a request does not move `generated` forward, since no one has checked the content yet
- The history of settled requests stays in the git history; write it in `log.md` too if needed
- A request is not a `validate` warning. Listing what to review is the job of `stale`

### Non-Markdown files

An Excel WBS or an MS Project schedule cannot be a dependency target. Put a "proxy document" that represents it in the bundle, and point to the file with OKF keys ([ADR-022](../../.adaptrace/decisions/adr-022-resource-freshness.md)).
When you review the proxy document, compute the SHA-256 from the file content and record it in the proxy document.

```yaml
type: Schedule Baseline
resource: ../../pm/schedule.mpp      # the file this document represents
resource_sha256: 3f2a…c91e           # SHA-256 of that file at review time
sources:
  - resource: ../../pm/wbs.xlsx      # a file this document is based on
    sha256: 9b0d…41aa
```

- `stale` compares the file's current SHA-256 with the record. If they differ, it lists `resource-changed`. If nothing is recorded, it lists `resource-unrecorded`. Both show the current SHA-256. If the file is missing, is not a regular file (a directory, for example), or cannot be read, it lists `resource-missing`. The `resource` of a finalized document with its SHA-256 recorded is not listed: `validate` tells of it with `fixed-file-changed`. No datetimes and no git are used, so clones and CI give the same result
- Write the record as 64 lowercase hex digits. Uppercase is also read, and the comparison ignores case. Record the value that `stale` shows. For text files it may differ from the value of `sha256sum` or PowerShell `Get-FileHash`
- For text files, CRLF line endings are computed as LF. A file is text if its first 8000 bytes contain no NUL. Files that git treats as text with `core.autocrlf` are normally text under this rule too. The value stays the same even if `core.autocrlf` changes the line endings. So it may differ from a value computed with `sha256sum` and similar tools. Record the value that `stale` shows
- After reviewing the document against the file, record the shown value in `resource_sha256` or `sha256`. Also update `generated` if you changed the content, or `verified` if you did not. Record it with `adaptrace review --files` (`files` of the MCP `propose_review`; "Recording a review" above)
- **Write a local file as a path relative to the document, starting with `./` or `../`.** An absolute URI starting with `file:///` also works (`file://host/...` with a host name is not supported). `\` is read as `/`. Files outside the bundle can also be pointed to
- Any other value is not treated as a file. This includes values starting with `/`, values like `pm/schedule.mpp`, URLs, resource names (`projects/...`, `/subscriptions/...`) and descriptive text. OKF `resource` and `sources` may hold such values
- Paths are taken as written. URL encoding such as `%20` is not decoded (except in `file:///` URIs)
- A `resource` that points to the document itself is excluded. Each record would change the document
- `resource` cannot name a Markdown file in the bundle: a document, `index.md` or `log.md` ([ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)). Adaptrace writes records in these, which changes the SHA-256 with no change of the content. Tell the relation to a document with the dependency keys
  - `set`, `new` and `finalize` refuse it, and `validate` warns with `resource-in-bundle`
  - Markdown outside the bundle, text files and binary files are all right. A value that does not end in `.md` (`orders`, `/api/orders`) is taken as an identifier
  - `sources` is not subject to this rule
- If an MCP draft update would make the frontmatter unreadable as YAML (for example, a column-0 comment in the middle of the `sources` list), no draft is made and an error is returned. Fix the document by hand
- The result may be wrong in these cases
  - `text` in `.gitattributes` forces line-ending conversion on a file that contains NUL
  - The document points to itself through a symbolic link or a name with different case (not detected as itself)
  - The same file is pointed to several times with conflicting records (compared with the first record)
  - The record is not a string (`stale` shows "not recorded", and `validate` warns with `invalid-sha256`)
- If the same file is pointed to several times, it is treated as one
- Retired documents are not checked
- `impact` and `progress` do not look at files. When the proxy document is updated, the change propagates downstream through the dependencies
- In JSON, the reason is one of `{ "kind": "resource-changed", "resource": "<written value>", "recorded": "<record>", "current": "<current value>" }`, `resource-unrecorded` without `recorded`, or `resource-missing` with only `resource`
- Files are compared even for documents whose last update is unknown. "Update date unknown, not compared with dependencies" lists the documents that could not be compared with their targets

## Health check (`adaptrace health [bundle]`)

Shows suggestions for tidying the dependencies ([ADR-033](../../.adaptrace/decisions/adr-033-health.md)). None of them is an error. People decide whether to tidy. Nothing is written. The exit code is 0. A suggestion decided to be kept can be recorded with `--keep` ("Recording the suggestions kept" below).

| Code | Content |
| --- | --- |
| `deprecated-target` | A dependency of a document neither finalized nor retired leads to a retired document. `supersedes`, `amends` and `changes` are excluded |
| `redundant-dependency` | A `depends_on`, `derived_from` or `satisfies` dependency A→C is also reached through two or more dependencies of the same key |
| `orphan` | A document that is not retired and has no dependency with any other document that is not retired |

- `deprecated-target` shows the key and the document that points. `leadsTo` is the retired document it leads to, after following the documents that replaced the target. When the replacing document is in effect, nothing is shown: the dependency is taken as one on it
- `changes` is a record of what a change request was about, so it is not checked
- `redundant-dependency` shows the shortest path to the same document in `via`
  - The path follows only the same key as the direct dependency. Paths with different keys do not count. For example, a task that points to a requirement with `satisfies` and also `depends_on` a decision derived from that requirement is not redundant
  - No document on the path may be retired. Otherwise, removing the direct dependency would leave only a dependency through a retired document
  - It is not shown when the dependent or the target is in a cycle of the same key. `validate` reports cycles. Outside cycles, removing all the shown dependencies does not change which documents are reached
  - It is also shown when the same document is written twice or more under the same key. The line is that of the second or later entry. `via` is empty
  - You may keep the dependency to make the direct relation explicit
- For `orphan`, body links (references) do not count as dependencies. Dependencies with retired documents do not count either. However, these documents are not `orphan`
  - A document that points to a retired document with `supersedes` or `amends`, and a change request that points with `changes`
  - A stakeholder document pointed to by `owner`, `requested_by` or `participants` of a document that is not retired. As in `meeting`, it is pointed to by a path starting with `/`, or by a name that matches the display name of exactly one document
  - A document with `derived_from`, `depends_on` or `changes` written as `null`, since it records that it has no basis or no target. A `null` for `blocks`, `satisfies` or `supersedes` only says that relation is absent, so it does not count ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). A key with no value (`derived_from:`) does not count
- Deadlocks and cycles are reported by `validate`. `health` does not report them
- `--format` is `text` (default) or `json`. `json` is an array of `code`, `file`, `line` (the line of the key; absent for `orphan`) and `message`. `deprecated-target` and `redundant-dependency` add `kind` and `to`. `deprecated-target` adds `leadsTo`. `redundant-dependency` adds `via` (an array of `from`, `to`, `kind`). A suggestion decided to be kept adds `kept`

### Recording the suggestions kept

Records, with `health_kept` in the frontmatter of the document a suggestion is about, that a person decided to keep it ([ADR-106](../../.adaptrace/decisions/adr-106-health-kept.md)). The next run of `health` does not ask for the same decision again.

```bash
adaptrace health --keep tasks/a.md:redundant-dependency=depends_on:/tasks/c.md \
  --reason "state the dependency on C directly" --by human:sato --write
adaptrace health --keep risks/lonely.md:orphan --reason "a risk managed on its own" --by human:sato --write
adaptrace health --unkeep tasks/a.md:redundant-dependency=depends_on:/tasks/c.md --by human:sato --write
```

- A suggestion is named as `<document>:<code>`. `deprecated-target` and `redundant-dependency` add `=<key>:<target>`. The target is a bundle absolute path starting with `/`, or a document's ID. The document is the one with the dependency key for `deprecated-target` and `redundant-dependency`, and the isolated document for `orphan`
- A `redundant-dependency` for a dependency listed more than once cannot be recorded: it suggests removing the repeated entry, which `link --dedupe` does. The suggestion that the same dependency is also reached through another path can be, and its record does not hide the repeated one
- One `--keep` or one `--unkeep` is given at a time, so that the reason goes with its suggestion
- `--keep` needs `--reason` and `--by`. Only a suggestion `health` makes now can be recorded. It refuses one recorded already
- `--unkeep` removes a record. It needs `--by` and takes no `--reason`
- By default it only shows the diff. `--write` writes it. `--at` gives the date and time
- When writing, it runs the entry check and the check just before writing, as the other commands that write do ("The entry check" and "The check just before writing" above)
- The record is a list of `{ code, kind, to, reason, by, at }`. `kind` and `to` are left out for `orphan`. `at` is `--at` or now
- It can be written in finalized and retired documents too, since it is not their content
- `health_kept` is no part of the content hash. Writing it moves only `modified`, and no dependent is to be reviewed
- `set` refuses `health_kept`. Do not write it by hand. `validate` warns about a value of another shape with `invalid-health-kept`, and does not read it
- `health` does not drop a suggestion that matches a record by `code`, `kind` and `to`. The text lists it under "Kept:" with who decided, when, and the reason. In JSON, the suggestion adds `kept`
- A record that matches no suggestion is shown as `unmatched-kept`, with the advice to remove it with `--unkeep`. It happens when the dependency was removed, or the document was retired. In JSON, `kept` holds the record

## Conversion with Backlog.md (`adaptrace sync [bundle]`)

Converts both ways between `type: Task` documents and Backlog.md tasks (`backlog/tasks/` and `backlog/completed/`) ([ADR-011](../../.adaptrace/decisions/adr-011-backlog-sync.md)).

- By default it only shows the plan. It writes only with `--write`
- The Backlog.md directory is given with `--backlog` (default `backlog`). It reads `statuses`, `default_status` and `task_prefix` from `config.yml`
- `--direction import|export` limits it to one direction. Changes on the excluded side are shown as "pending" and not written. `--resolve` also does not write to the excluded side
- `--resolve <task>=<side>` settles conflicts task by task. Name the task by its bundle path (`tasks/design.md`) or its Backlog.md id (`back-7`, in any case). Give it as many times as needed, but one side per task. A path is read even with `./`, a leading `/` or the bundle directory in front (`.adaptrace/tasks/design.md`). Together with `--resolve adaptrace|backlog` for all conflicts, the per-task ones come first. A task not linked to a Backlog.md task is refused (exit code 1). These are usage errors (exit code 2): a value that names neither a document in the bundle nor a Backlog.md task; one task given different sides, for example by its path and its id; both sides given for all conflicts

### Field mapping

| Adaptrace | Backlog.md | Notes |
| --- | --- | --- |
| `title` | `title` | |
| `work_state` | `status` | Matched by lowercasing and turning spaces and the like into `_`, as in `In Progress` ⇔ `in_progress`. A `work_state` not in Backlog.md `statuses` is not exported and is reported. Without `work_state`, `default_status` |
| `tags` | `labels` | |
| `depends_on` entries that point to a task with a Backlog.md counterpart | `dependencies` | Other `depends_on` entries (to requirements or decisions) stay on the Adaptrace side only |
| Body | Body | As is |
| `backlog.id` | `id` | Pairing |
| `backlog.fields` | All other keys (`assignee`, `priority`, `milestone`, `created_date`, and so on) | Round-tripped as is |
| `backlog.sync` | | Hash of the shared content at the last sync |
| `backlog.unmapped_dependencies` | `dependencies` entries with no matching Adaptrace document | |

- Imported tasks are created at `tasks/<id>.md` (for example, `tasks/back-7.md`). `created`, `modified` and `generated` are set to `adaptrace/<version>` and the sync datetime
- When importing into an existing task, `modified` is set to the sync datetime. `generated` moves forward only when the title or body changes. A change to only the progress (`work_state`) or the tags does not make dependent documents old ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md))
- When the title and body stay and only `depends_on` changes, it is recorded as `link` records it ([ADR-096](../../.adaptrace/decisions/adr-096-sync-dependency-import.md)). Its dependents are not to be reviewed
  - A dependency added: a review request with the added dependency as `because`, by `adaptrace/<version>`. `generated` does not move. The same when dependencies are both added and removed
  - Dependencies removed alone: only `modified` and `content_sha256` are updated
  - A review request about a removed dependency goes, unless another dependency key still names that document
  - On a draft task, `generated` moves forward
  - A task without `content_sha256` is not imported; the reason is in `errors`. For removing alone, so is a task without a record (`generated` or `verified`). These are the cases `link` refuses
- On export, and when recording the pairing, the Adaptrace document's `backlog.sync` changes, so only `modified` moves forward
- A new exported task gets a Backlog.md ID (`task_prefix` and the next number) and is created at `backlog/tasks/<id> - <title>.md`
- `updated_date` is written only on the Backlog.md side and is not part of the compared content
- When the Backlog.md side has no value, `work_state`, `tags` and `depends_on` written as `null` on the Adaptrace side stay `null` (ADR-063). A key with no value (such as `owner:`) is dropped when the file is written back, since `null` would say that it was checked and has none
- In Backlog.md files, strings that look like dates, numbers or booleans (`'2026-10-29T00:00:00Z'`, for example) are quoted. This keeps the Backlog.md YAML parser from reading them as dates
- A new ID does not collide with the IDs of tasks in `drafts/` and `archive/`
- A Backlog.md `id` may contain only letters, digits, `.`, `_` and `-`, because it becomes a file name. A file with any other `id` is reported as a read error. If `task_prefix` does not meet the same condition, no new task is exported

### Detecting changes

The current content on each side (the fields in the table above) is hashed and compared with `backlog.sync`.

| Adaptrace | Backlog.md | Result |
| --- | --- | --- |
| Unchanged | Unchanged | In sync |
| Changed | Unchanged | Export to Backlog.md |
| Unchanged | Changed | Import to Adaptrace |
| Changed | Changed | Conflict. Reported without overwriting. Resolve to one side with `--resolve adaptrace` or `--resolve backlog`, or per task with `--resolve <task>=<side>` |

A task with a change made without a record (its content differs from `content_sha256`) gets no import that changes its content ([ADR-087](../../.adaptrace/decisions/adr-087-sync-import-drift.md)). The import would take that change into `content_sha256`, as if it were recorded.

- The same holds with `--resolve backlog` or `--resolve <task>=backlog`
- Only that task is left out of the sync, with the reason in `errors`. The other tasks are synced
- Undo the change by hand, or record it with `stamp` or `review`, then run `sync` again
- When an import has a change the phase of the document does not allow, such as the title or the body of a cancelled task, that task alone is left out, with the reason as `not imported: …` in `errors` ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)). Each key that changes is judged as by `set`, `link` and `stamp`
- An import of only `work_state`, tags or `backlog.fields` does not change the content, so it is done. `content_sha256` stays as it is
- An import that leaves the content the same as `content_sha256` is done too, as no change without a record remains

If both sides have the same content and only `backlog.sync` is missing, only the record is written.
If the task of a `backlog.id` is not in Backlog.md, it is reported. It is neither recreated nor deleted.
If that task was archived in Backlog.md (it is in `archive/tasks/` or `archive/drafts/`), it is reported as `archived` instead of `missing`. Nothing is written on either side. If the Adaptrace document changed since the last sync, it gets `changed: true`; that change is not exported. If a task with the same id is also in `drafts/`, it is `missing`.
If two or more Tasks have the same `backlog.id`, none of them is synced and it is reported. This tends to happen when a document is copied.

`statuses` at the top of `--format json` lists the Backlog.md statuses and the `work_state` each maps to (`{ "status": "In Progress", "work_state": "in_progress" }`; [ADR-122](../../.adaptrace/decisions/adr-122-cli-for-skill-calculations.md)). The `work_state` is the status in lowercase, with what is not a letter or a digit made `_`. `linked` on an item of a `work_state` that does not map (`unmapped-state`) tells whether the task has a `backlog` key, that is, whether it is in Backlog.md already. A task with `false` is exported to Backlog.md as a new task (`export-new`) once its `work_state` is changed to one that maps.

The exit code is 1 if there is a conflict, a missing task, an unmapped `work_state`, a duplicate `backlog.id`, an unreadable Backlog.md file, a task left out for a date in the future, a task not imported for a change made without a record, a task whose change of dependencies was not imported for want of a record, or a task not imported for its phase. If there are only pending and archived tasks, it is 0.

## Kanban board (`adaptrace board [bundle]`)

Arranges `type: Task` documents in columns by `work_state`, which is also the key of a column in JSON. `--format` is `text` (default), `markdown` or `json`.

- The column order is as follows. If a Backlog.md `config.yml` exists, it is the order of `statuses`. Otherwise it is `to_do`, `in_progress`, `done`, other `work_state` values (by name), then no `work_state`
- A Task that waits with `depends_on` for an unfinished Task, or is blocked by an unfinished Task with `blocks`, is shown as "waiting for". "Finished" means a `work_state` that is a done value, in a task that is not a draft. The done values are the same as in `stale`, and `--done` changes them ("Concepts and commands", [ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md))
- Cancelled Tasks (`status: deprecated`) are not shown, and are not something to wait for. A Task that depends on a cancelled Task is not shown as waiting. A dependency (`depends_on` and so on) from a document that is not retired to a cancelled Task is reported by `health` as `deprecated-target`. A `blocks` written in the cancelled Task itself is reported by no command
- With `--format markdown`, paths are shown as code (`` `tasks/a.md` ``). Links relative to the bundle break when pasted into an Issue or similar. With `--link-base <URL>`, the display name becomes a link to `<URL>` joined with the path (for example, `--link-base https://github.com/<owner>/<repo>/blob/main/.adaptrace/`)

## Impact judgment (`adaptrace assess <document>`)

For each direct dependent (`depends_on`, `derived_from`, `satisfies`) of the changed document, and each document that `amends` it, shows the material for judging whether a review is needed. If an LLM is available, it also gives a judgment and a draft update ([ADR-013](../../.adaptrace/decisions/adr-013-llm-assess.md)). It does not write files.

- The targets of this command are the direct dependents that `impact` marks `needs review`, and those that cannot be told to need one against the changed document or not. With `--all`, unmarked ones are included too
- Indirect dependents are not covered. Update the direct dependents first, then run `assess` on those documents
- For each dependent, it shows the diff of the target. It compares the target at the git commit that last changed the dependent with the target in the current working tree. If the dependent has no commit, or the target does not exist in that commit, the previous version is "unknown"
- Whether the target changed is told by the version in `dependency_versions`, as `stale` tells it. The git diff only shows what changed ([ADR-101](../../.adaptrace/decisions/adr-101-assess-versions.md)). When the version changed and the target in the commit that last changed the dependent is not the version the dependent was reviewed against, the previous version is "unknown", as the diff would show only a part of the change, or none; for example, when the change of the target and that of the dependent were committed together
- `shown` is a list of how each dependency through which the dependent sees the changed document looks to it now: `target`, the document it names; `to`, the one that leads to; `standing`, whether that is in effect: `live`, `rejected`, `retired`, or `null` when it cannot be told; `problem`, why it cannot be told; and `since`, what differs from the last review
- The documents that replaced those, and those that amend them, are in `related`, with `path`, `relation` (`replaces` or `amends`), `of` (the document it replaced or amends) and `standing`. The prompt for the LLM and the MCP `assess_context` have the text of those in effect alone
- A dependent is not judged by an LLM when a dependency of it was rejected or retired, cannot be told to be in effect, or leads to where decisions compete. The competition is in `competing` (`kind`, `of`, `candidates`) of `shown` too. It is left to a person, with the reason in `askPerson`, unless nothing changed since its last review (`unchanged`). The MCP `assess_context` returns no body for it. `askPerson` does not change the exit code
- Each item in JSON has `to`, `version`, `reviewedVersion` and `since`, as in `impact`

### Judgment by an LLM

The LLM judges only when a command is given with `--llm <command>` or the environment variable `ADAPTRACE_LLM`.

- The command runs in a shell. The prompt is passed on standard input, and one JSON object is read from standard output. Text and code fences around it are skipped
- Any command that reads a prompt from standard input and writes the answer to standard output works, such as `claude -p`, `ollama run <model>` or `llm`
- The command is taken only from arguments or environment variables. It is not read from bundle or repository settings
- It is called once per dependent. Up to `--jobs <n>` (default 4) calls run at once. `--jobs 1` runs them one at a time. A call is stopped after `--timeout <seconds>` (default 300). Stopping Adaptrace with Ctrl-C also stops running commands
- When the version of the target is the one the dependent was last reviewed against, no review request is left, and the git diff is empty, the LLM is not called and the verdict is `none`. There is nothing to review, so no proposal is made. `unchanged` in JSON is `true`; it is shown without `--llm` too

Answer format:

```json
{ "verdict": "none" | "minor" | "major", "reason": "reason", "body": "new body" | null }
```

| `verdict` | Meaning | Draft update |
| --- | --- | --- |
| `none` | Correct as is | A draft that adds `verified` (a review record). `generated` is not changed |
| `minor` | Fixes to wording or details | If `body` is given, a draft that replaces the body and adds `verified`. It does not change the meaning, so `generated` is not changed ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)) |
| `major` | The content no longer holds | If `body` is given, a draft that replaces the body and updates `generated` |

Every draft sets `modified` to the current datetime.
Draft updates have the same form as the MCP proposal tools (full text, diff, added and removed issues).
`generated.by`, `verified.by` and `modified.by` are `--by`, and `at` is the current datetime. `--by` is needed when an LLM judges (`--llm` or `ADAPTRACE_LLM`); without it, it is a usage error (exit code 2).
The diff can be applied with `patch -p1 -d <bundle>`.
No proposal is made for what the phase of the document does not allow, such as changing the body of a finalized one. `withheld` gives the reason ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)).

As the `none` and `minor` proposals write `verified`, the "Checks before writing `verified`" are made. When another dependency besides the one judged is newer than the document, no proposal is made, and the reason is shown, with the new body of a `minor` answer that has one. It is no error, so the exit code does not change. In JSON, the reason is in `withheld` of each dependent ([ADR-072](../../.adaptrace/decisions/adr-072-link-and-settle.md)).

Dependents with an unreadable answer, a failed command, a timeout, or a date in the future that leaves them without a proposal are shown as errors. In that case the exit code is 1. Otherwise it is 0. `--format json` is supported.

## List of unrecorded files (`adaptrace unrecorded [bundle]`)

Lists the files that no document names in `resource` or `sources[].resource` ([ADR-133](../../.adaptrace/decisions/adr-133-unrecorded-files.md)). When a non-Markdown file is added to the scope without a document to stand in for it, this shows it, since `stale` only tells about files that are named. It writes neither documents nor files.

- Whether a document names a file follows the rules of `stale` (see "Non-Markdown files" above). Only a value starting with `./` or `../`, or a `file:///` URI, names a file. A file `stale` tells about is never on this list, but for the limits of comparing paths below
- Whether a SHA-256 is recorded (`resource_sha256`, `sha256`) does not matter
- A file a `status: deprecated` document names counts as named
- Paths are compared as written: no symbolic link is resolved. A file counts as named only when the path a document writes is the path the walk meets. So the list can disagree with `stale` when a document names a file through a link to its directory, or, on macOS and Windows, by a name in another case or Unicode normalization
- A symbolic link to a directory is not entered, to avoid loops and reading outside the scope. A symbolic link to a file is one file at the link's path
- When the bundle is a symbolic link, or below one, and the walk does not reach it, the bundle is not read: it is shown in `unreadable` as `directory`
- The bundle must be the root or below it as written; otherwise it refuses with `bundle-outside-root` (`fix-command`). Give the root and the bundle through the same links. Relative paths are read from the working directory the system gives (links resolved), so on macOS `--root /tmp/proj` after `cd /tmp/proj` is refused, as the bundle is `/private/tmp/proj/.adaptrace`: give a relative root such as `--root .`. Windows drive letters are put in upper case before comparing
- Only whether a directory is the home directory is compared on disk, so that a home written through a link is still refused. A directory that is any of `HOME`, `USERPROFILE` and the home directory the system gives counts as the home directory. So that a `HOME` set elsewhere misses nothing, so does a directory where home directories are kept; a project kept there, such as `/home/app` in a container, is refused too without `--root`, and the MCP tool cannot list it. A directory that holds home directories, such as `/home`, never becomes the root, and as a bundle it is refused. The places are: `/home/<name>` (and `/var/home` and `/usr/home`, where `/home` is a link to them), `/Users/<name>`, `C:\Users\<name>`, `/mnt/c/Users/<name>` in WSL, and `/root`, judged both as written and on disk
- The root of the scope is chosen as follows by default. No git command is used: only whether a file or directory named `.git` exists is looked at. `--root <dir>` changes it
  - When the bundle holds `.git`, the bundle itself
  - When the parent directory of the bundle holds `.git`, the parent, unless the parent is the home directory or the filesystem root: then the bundle itself, so that a dotfiles repository does not make the whole home directory read
  - Otherwise, the bundle itself, so that a directory whose bounds are unknown (such as a home directory) is not read. To list files outside the bundle without git, give `--root`. The text output says that only the bundle was looked in
- Each path on the list is relative to the root, with `/` between names, in code point order

These are left out:

- In the bundle: the `.md` files (documents, `index.md`, `log.md`), `adaptrace.yml` and `*.md.body`. `.md` files outside the bundle are not left out
- Files and directories whose names start with `.`, and `node_modules` directories. The bundle directory is not left out. When the bundle is under a hidden directory, the directories on the way to it are only passed through: their other files are left out
- Directories of other bundles (directories with `adaptrace.yml`), with everything below them. Documents of a bundle nested in the bundle are read as the bundle's documents, as `stale` reads them
- Another bundle that holds the bundle (the root or a directory on the way has `adaptrace.yml`) is walked: only its `.md` files, `*.md.body` and `adaptrace.yml` are left out as another bundle's
- What a `.gitignore` matches. The `.gitignore` of each directory entered in the scope is read. No git command, `.git/info/exclude` or `core.excludesFile` is used. A file git tracks is left out too when a `.gitignore` matches it
- What `unrecorded_exclude` in `adaptrace.yml` matches

`.gitignore` and `unrecorded_exclude` are written as git's `.gitignore` is. As `unrecorded_exclude` is a YAML list, a pattern starting with `*`, `!`, `[`, `{` or `&` is quoted (`"*.log"`). A name starting with `#` is written in single quotes, `'\#notes.txt'`; `\#` in double quotes is not valid YAML. An empty pattern or a comment is refused with `invalid-config`, not dropped silently. When one is not and the YAML cannot be read, only this list is refused with `invalid-config`; other commands go on.

- Blank lines and lines starting with `#` are ignored. `\#` and `\!` write names starting with `#` and `!`. Trailing spaces are removed, except a space after a backslash; a tab stays
- `*` and `?` do not match `/`. `[...]` is a class of one character, and `[!...]` negates it. POSIX classes such as `[[:digit:]]` are read over ASCII, as git reads them. A class name git does not know makes the pattern unreadable. A range is read as git reads it, even when it ends at `[`, and one out of order (`[z-a]`) matches nothing
- A `**` that stands for a whole name is any number of directories (`**/` at the start, `/**` at the end, `/**/` in the middle). Any other `**` is `*`
- A pattern with a `/` at the start or in the middle is matched from the directory of its `.gitignore`. A pattern without one matches a name at any depth. A trailing `/` matches directories only
- A pattern starting with `!` takes back what an earlier pattern left out. The last pattern that matches decides. A deeper `.gitignore` comes after its parents. A directory left out is not entered, so the files in it cannot be taken back
- A line of a `.gitignore` that cannot be read (an unclosed `[`) matches nothing, as in git
- The `.gitignore` inside a directory a `.gitignore` leaves out is not read, even when entered on the way to the bundle, and neither is the bundle's own, as git does not read inside a directory it leaves out. The `.gitignore` of a hidden directory, or of one left out by `unrecorded_exclude` only, is read
- A bundle a pattern leaves out is still entered, and each file in it is judged, as in git, by whether a pattern matches the file itself. A pattern that matches the files too, such as `*`, leaves them out; one that matches the directory only, such as `/.adaptrace/`, does not
- `unrecorded_exclude` is matched as a `.gitignore` at the root of the scope would be, after the `.gitignore` files. Its `!` cannot take back what a `.gitignore` left out. As the root is the base, another `--root` changes what the patterns mean: write them for the default root (above)

```yaml
format: 2
unrecorded_exclude:
  - src/
  - "*.test.ts"
```

With `--format json` it returns:

```json
{
  "root": "/work/repo",
  "bundle": "/work/repo/.adaptrace",
  "files": ["pm/wbs.xlsx"],
  "unreadable": [{ "path": ".adaptrace/tasks/broken.md", "reason": "frontmatter" }],
  "excluded": { "bundle": 42, "otherBundles": 3, "hidden": 120, "gitignore": 3400, "config": 0 },
  "bundleOnly": false
}
```

- `unreadable` lists documents whose frontmatter cannot be read (`frontmatter`) and directories that cannot be read (`directory`). When it is not empty, the list may be incomplete
- `bundleOnly` is `true` when neither the bundle nor its parent holds `.git` and the root fell back to the bundle: the files around it were not looked in. It is `false` when `--root` is given
- `excluded` counts the entries left out, by reason. A directory not entered counts once, and what is in it is not counted
- The text output shows the files, what could not be read and the count. Without `unrecorded_exclude`, from 20 files on, it tells that patterns can be added to `unrecorded_exclude`

The exit code is 0 whatever the list holds. When what to leave out is unknown, it refuses without a list and exits 1: `invalid-config` when `adaptrace.yml` cannot be read as a file or as a YAML mapping, or `unrecorded_exclude` cannot be read (not a list, an item that is not a string, an unclosed `[`, the key twice), with the item named in the message; `unreadable-file` when a `.gitignore` cannot be read as UTF-8. A `.gitignore` that is not a regular file (a symbolic link, a directory) is not read, as git 2.32 and later do not. When the bundle is the home directory or the filesystem root and `--root` is not given, it refuses with `root-too-wide` (`fix-command`): that is too much to read, and what to list is unknown. The MCP tool then always refuses. Without `adaptrace.yml` there is no pattern. A `format` that cannot be read is not refused, as with `validate` and `stale`. A `format` newer than this version is refused with `newer-format`, as every command does ([ADR-141](../../.adaptrace/decisions/adr-141-refuse-newer-format.md)).

## Creating a bundle (`adaptrace init [bundle]`)

Creates a new bundle ([ADR-014](../../.adaptrace/decisions/adr-014-init.md)). The default location is `.adaptrace`.

- It creates these files
  - The root `index.md` (`okf_version: "0.2"` and a table of contents for each directory)
  - `log.md` (a heading with today's date)
  - `adaptrace.yml` (the data format version of this release, and `timezone` with the time zone of the machine it runs on; without `timezone` when the machine's time zone is not known)
  - `index.md` in each of the `requirements`, `decisions`, `tasks`, `risks`, `meetings` and `communications` directories
- Existing files are not overwritten and are shown as `exists`. Only missing files are created, so it is safe to run any number of times. When a bundle is there already and `adaptrace.yml` is not, `adaptrace.yml` is not created, because the documents may follow older rules. It points to `adaptrace migrate`. A bundle is there when the root or a directory under it has a Markdown file other than a `README.md`
- `--title` sets the title of `index.md`. The default is the name of the current directory
- The date is today in the time zone of the environment

## Extracting from minutes (`adaptrace extract <minutes>`)

Turns decisions, assigned work, requirements and risks from minutes into drafts of new documents ([ADR-015](../../.adaptrace/decisions/adr-015-extract.md)).

- The LLM command is given with `--llm` or `ADAPTRACE_LLM`, as in `assess`. Without it, it is a usage error (exit code 2)
- The LLM receives the full minutes and the list of documents in the bundle (path, type, title, and the `decision_state` or `work_state`). Instead of creating a duplicate of an existing document, it links to it
- The draft types are `Requirement`, `Acceptance`, `Decision`, `Task`, `Risk` and `Milestone`. Other types are shown as "Skipped"
- Every draft has `status: draft` and `derived_from: /<minutes>`, and `created`, `modified` and `generated` are `{ by: value of --by, at: now }`. `owner`, `due`, `tags`, `depends_on`, `satisfies` and `blocks` are taken from the LLM's answer. The `state` it answers is written as `work_state` or `decision_state`, by the type of the draft. As an approved decision is still a draft, `validate` warns with `decision-state-mismatch`
- The path is `<type directory>/<id>.md` (`requirements`, `acceptance`, `decisions`, `tasks`, `risks`, `milestones`). `id` is the lowercase alphanumerics and hyphens returned by the LLM. If it is not usable, `<minutes file name>-<number>` is used. If the same path exists, `-2`, `-3` and so on are appended
- If `id` is `index` or `log` (the names of OKF reserved files), another name is used too. Whether the same path exists is checked without regard to case
- Links between drafts are written as `#<id>` in the LLM's answer, and Adaptrace converts them to paths. If no draft has that `id`, the link is removed and shown in "Links removed from drafts". The same happens if that draft was Skipped. If several drafts have the same `id`, the first one is used
- An item that does not fit the answer format is Skipped on its own
- The drafts are validated together, and problems such as missing targets are shown. Problems that appear in existing documents (cycles, for example) are shown in "New issues in existing documents"
- By default it only displays. With `--write`, it creates the draft files. Existing files are not changed. If any draft file has appeared just before writing, no draft is created and they are shown in "Not written". This keeps links between drafts from pointing to someone else's files. Nor is any draft created when the drafts would bring `validate` errors to the bundle, as with `new`. `--format json` is supported

LLM answer format:

```json
{ "documents": [ { "type": "Task", "id": "build-login", "title": "…", "body": "…", "state": "to_do", "owner": "tanaka", "due": "2026-12-15", "depends_on": ["/decisions/auth.md", "#auth-provider"] } ] }
```

The exit code is 1 in any of these cases: the LLM failed or its answer could not be read, the drafts add `validate` errors, links between drafts were removed, or a file could not be written.

## Estimating a change (`adaptrace estimate <document>...`)

Given the starting documents of a change (the requirements to change, for example), it summarizes the documents the change reaches and clues for the work ([ADR-016](../../.adaptrace/decisions/adr-016-estimate.md)). Nothing is written.

- Reached documents are followed in the same direction as `impact` (`depends_on`, `derived_from`, `satisfies` in reverse). Starting documents are at depth 0. A document reached from several starting documents gets the nearer depth. Retired documents are not included, even if passed as starting documents. They are shown in "Left out as deprecated" (`ignored` in JSON)
- `--request <change request>` attaches a change request document. It is used as material for the LLM and in the output heading
- If only `--request` is given with no starting documents, the change request's `changes` are the starting documents. `deprecated` documents are shown in "Left out as deprecated", as with other starting documents
- What it shows
  - Per document: type, `work_state` or `decision_state`, `owner`, `due`, and where it is reached from
  - Counts per type, and counts of Tasks per `work_state`
  - Tasks to redo: finished Tasks
  - People involved: the list of `owner` values (`owner` may be a list)
  - Milestones whose due date is affected: Milestones that a reached Task `blocks`, or that `depends_on` a reached Task, with their `due`. Finished Milestones are excluded
- "Finished" is the same as in `board`. `--done` changes the done values. The Backlog.md `config.yml` is read from `--backlog` (default `backlog`)
- `--format` is `text` (default), `markdown` or `json`. In `markdown`, documents are shown as in `board`, and `--link-base` makes them links
- `--order review` orders them for update and review. The idea is the same as in `impact`. Starting documents are included in the steps. A starting document reached from another starting document comes after it. `text` and `markdown` show the steps

### Estimates by an LLM

With `--llm <command>` or `ADAPTRACE_LLM`, the LLM estimates each reached document (including the starting documents).

```json
{ "size": "none" | "small" | "medium" | "large", "hours": 6 | null, "work": "work to do", "reason": "reason" }
```

- The LLM receives the change request, the full text of the starting documents, the full text of the document, and the path from the starting documents. The path includes whether a Task must be redone
- `hours` is the person-hours for the work on that document alone. For a Task, it is the implementation work. The prompt tells the LLM not to double-count the work of targets
- The LLM is called in parallel up to `--jobs` (default 4)
- It shows counts per size and the total effort (to two decimal places). Documents without `hours` (except `none`) and documents with no answer are counted as "no estimate"
- These are LLM rough figures, not a quotation. The output says so too

The exit code is 1 if any document got no answer.

## Review progress (`adaptrace progress <change request>`)

For one change request, shows how far the documents it reaches have been reviewed ([ADR-018](../../.adaptrace/decisions/adr-018-progress.md)). Nothing is written.

- The documents reached are the same as `impact <change request>`. It follows `depends_on`, `derived_from` and `satisfies` in reverse from the change request
- Documents that point directly to the change request are the "starting documents". A starting document counts as updated if it is not older than the datetime the change request was received (the baseline datetime)
- The baseline datetime is the change request's `received_at`. Write it when you create the change request. Without `received_at`, the change request's last update is used. In that case, changing the change request's content moves `generated.at` forward and puts the starting documents back to `to review`. A change to `work_state` or `decision_state` alone does not move `generated` ("Content changes")
- If `received_at` has a wrong format, `validate` warns. `progress` prints a warning and uses the change request's last update as the baseline datetime. If the baseline datetime is unknown, it says so and does not compare the starting documents with it
- The baseline datetime is shown at the top of the output. In JSON it is `baseline`, and `source` is one of `received_at`, `generated.at`, `timestamp` or `verified.at`
- In JSON, each document's status is in `review` (`reviewed`, `to-review` or `waiting`). `status` is not used, as it is the lifecycle key ([ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md)). For a `to-review` document, `changed` lists the dependencies that changed after it was reviewed, and the change request when the document starts the change but is older than it
- Every document is compared with the change request and with its direct targets within the reached documents, by `dependency_versions` ("Dependency review record" above). Changing the meaning of the change request, or retiring it, puts the starting documents back to `to review`. Starting documents are also compared with the baseline datetime. Staleness caused by targets outside the reached documents is checked with `stale`
- Retired documents are not listed, and nothing waits for their review. A document reached only through retired documents is `reviewed` when they look the same as at its review. If all reached documents are retired, it says so
- A document for which it cannot be told is `to review`, and is in `unknown` with `path` and `reason`
- If there is a cycle, the cycle is judged as one unit. Documents in the cycle share a step and are not compared with each other. Each is compared with the targets outside the cycle that all members of the cycle have. If a starting document is in the cycle, all members are also compared with the baseline datetime. While any document in the cycle is not `reviewed`, the others are `waiting`. A cycle is a `validate` error
- A document that needed no change after review becomes `reviewed` when `verified` is updated. `generated` is not changed, so downstream documents do not become old ([ADR-020](../../.adaptrace/decisions/adr-020-verified-review.md))
- A document with a review request left (`review_requested`) whose `because` is a document the change request reaches, or one they replace with `supersedes`, does not become `reviewed`; a request about another document is left to that document's review. Requests without `because`, or whose `because` document is gone, count. Such a document stays to review however new its `verified` or `generated` is. Removing the entry settles the request ([ADR-067](../../.adaptrace/decisions/adr-067-review-request-removal.md)). The output says "a review request left (review_requested)", and in JSON `requested` is `true`. `needsReview` of `impact` is also `true` when the request's `because` is the changed document or one it replaces, or the request has no `because` or one no longer in the bundle
- A draft is never `reviewed`, whatever its dates, because it is not approved ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). An example is a draft made by `meeting --write`. It is `to review`, shown as "a draft". In JSON, its `draft` is `true`
- A document that waits for a draft stays `waiting`. A document whose `waiting` targets, followed on, lead to a draft is shown with "waits for a draft". In JSON, its `waitsForDraft` is `true`. It cannot be reviewed until the draft is approved or retired. When there are drafts or documents waiting for one, their numbers are shown on a last line of their own. JSON always has them, as `drafts` and `waitingForDrafts`
- The exit code is 0 if all are `reviewed`, and 1 otherwise. It is also 0 when no documents are reached
- The type of the change request is not checked. Any document can be given
- `--format` is `text` (default), `markdown` or `json`. In `markdown`, documents are shown as in `board`, and `--link-base` makes them links

## List (`adaptrace list [bundle]`)

Makes a table of documents, one per row ([ADR-019](../../.adaptrace/decisions/adr-019-list.md)). It is for pasting a change log or a risk register into regular meeting materials. Nothing is written.

- Filters are `--type`, `--work-state`, `--decision-state` and `--status`. Each is an exact match with the written value. This is the same as the MCP `list_documents`. Only string values match. A value written as a number, such as `work_state: 2`, does not match `--work-state 2`. Quote it as `work_state: "2"`. The `--state` of v3.x is a usage error that names the two options ([ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md)). `--status` is one of `draft`, `stable` or `deprecated`
- The list options (`--type`, `--work-state`, `--decision-state`, `--status`, `--columns`, `--sort`) cannot be used with other commands, except that `--type` also works with `coverage` (the requirement type) and `new` (the type of the new document)
- Retired documents are excluded by default. With `--status`, only documents with that value written are shown
- The first column is the document (path and display name)
- The default columns are `type`, `work_state`, `decision_state`, `owner`, `due` and `updated`. When filtering with `--type` without `--columns`, the `type` column is omitted
- `--columns` takes a comma-separated list of keys to show as columns. Example: `--columns work_state,probability,impact,owner`
  - Separating with `.`, as in `generated.by`, reads a nested key. Only keys written in the document are read
  - `updated` is not a frontmatter key. It is the last update ([Last update](#last-update))
  - List values are joined with ", ". Other objects are shown as JSON. A missing value is empty
  - Values are shown as read from YAML. Numbers are normalized (`1.10` becomes `1.1`, `007` becomes `7`). Quote a value to show it as written
  - Giving the same column twice, or giving `path` or `title`, is an error
- The default order is by path. `--sort <column>` orders by that column's values. Values are grouped as numbers, datetimes, other strings, then empty values, and compared within each group. Datetimes are datetimes with a UTC offset and date-only values (`2026-12-15`). They are compared by instant regardless of offset, and a date-only value is compared as 00:00 UTC on that day. A date that does not exist, such as `2026-02-30`, is treated as a string. Strings and paths are compared by code point, regardless of the locale of the environment. Equal values are ordered by path. `--sort path` and `--sort title` order by the displayed path and display name. Sorting by a key that no document has prints a warning to standard error
- `--format` is `text` (default), `markdown`, `csv` or `json`
  - `text` is a table with aligned columns. Full-width characters and characters shown as emoji count as two columns wide. Newlines, tabs and control characters become spaces. When no document matches, it shows `No documents.` (the same for `markdown`)
  - In `markdown`, documents are shown as in `board`, and `--link-base` makes them links
  - `csv` follows RFC 4180. The first row is `path,title,` followed by the column names. Rows end with CRLF. A BOM is added at the start so that the Japanese edition of Excel does not garble the text. A value starting with `=`, `+`, `-` or `@` gets a leading `'`, so that spreadsheet software does not run it as a formula. Values readable as numbers (`-3`, for example) do not get it
  - `json` is `{ "columns": [...], "documents": [{ "path", "title", "values": { column: value } }] }`

## Today's date (`adaptrace today [bundle]`)

Prints today's date as `YYYY-MM-DD` in the `timezone` of `adaptrace.yml` ([ADR-114](../../.adaptrace/decisions/adr-114-today.md)). It lets the skills get the date for `log.md` headings and due dates in the same way the CLI writes its times. Nothing is written.

```bash
adaptrace today                          # in the timezone of adaptrace.yml
adaptrace today --timezone Asia/Tokyo    # in a bundle without timezone, in the time zone confirmed with the user
```

- `--timezone <name>` uses that time zone in place of `adaptrace.yml`'s. Its value follows the rules for `timezone` in `adaptrace.yml`; one that does not is a usage error
- Without `--timezone`, and without `timezone` in `adaptrace.yml`, it refuses (`no-timezone`, action `ask-person`). It does not take the time zone of the environment's clock, which can differ from the user's. A bundle without `adaptrace.yml`, or of an older format, is not sent to be migrated either. One of a newer data format is refused with `newer-format`
- `--format` is `text` (default) or `json`. `json` is `{ "date", "timezone", "offset", "source" }`. `offset` is in the form `+09:00`, and `Z` for `UTC`. `source` is `adaptrace.yml` or `--timezone`

## The checks before work (`adaptrace info [bundle]`)

Prints, in one run, what a skill checks before its work ([ADR-115](../../.adaptrace/decisions/adr-115-info.md)). It writes nothing and refuses nothing; the exit code is 0 unless it is a usage error.

```bash
adaptrace info --format json
```

`--timezone <name>` is the time zone of `today` when `adaptrace.yml` has no `timezone` ([ADR-118](../../.adaptrace/decisions/adr-118-config.md)). When `adaptrace.yml` has one, that is used. `bundle.timezone` stays the value in `adaptrace.yml`.

`--format` is `text` (default) or `json`. `json` is as follows.

- `version`: the version of Adaptrace
- `features`: the names of the features the skills rely on. A skill stops when a name it needs is missing. A name is added with its feature, and never taken away while the feature stays. The names now are `body` (ADR-119), `body-file` (ADR-111), `config` (ADR-118), `decide` (ADR-136), `dedupe` (ADR-113), `expect-sha256` (ADR-130), `finalize` (with `new --finalize`; ADR-138), `index` (ADR-120), `info` (ADR-115), `issue-records` (ADR-130), `log` (ADR-116), `new-at` (ADR-110), `new-files` (ADR-122), `refused-json` (ADR-107), `revoke` (ADR-138), `show`, `split-state` (`work_state` and `decision_state`; ADR-136), `sync-statuses` (ADR-122), `timezone` (ADR-112), `today` (ADR-114) and `unrecorded`
- `bundle`: the bundle of `--bundle` (default `.adaptrace`)
  - `root`, `found` (whether the directory exists)
  - `config`: the state of `adaptrace.yml`: `ok`, `missing`, `older` (an older data format), `newer` (a newer data format) or `invalid` (unreadable)
  - `migrated`: whether it is migrated to the data format of this version; `true` only when `config` is `ok`
  - `format`, `timezone` (`null` without one). `timezone` is shown when `adaptrace.yml` has one, in an older data format too
  - `today`: today's date, as `adaptrace today` gives it; without `timezone`, in the time zone of `--timezone`; `null` without either
  - `migrate`: the command to migrate it when `config` is `missing` or `older`; otherwise `null`
  - `message`: the reason when `config` is `invalid`; otherwise `null`
- `candidates`: the directories with `adaptrace.yml` from the working directory down to two levels, as paths from it (`.` for itself). `.git` and `node_modules` are not looked in. The default location of the other commands does not change

## A line added to `log.md` (`adaptrace log [bundle]`)

Adds a line under today's heading of `log.md` ([ADR-116](../../.adaptrace/decisions/adr-116-log.md)). The CLI places the heading and the line, and decides today's date. It shows the line; `--write` writes it.

```bash
adaptrace log --label Update --message "updated [Requirement A](/requirements/a.md)" --write
```

- `--label`: one word of letters only (`Creation`, `Update` and so on). There is no fixed list
- `--message`: one line, not empty. A line break in it is a usage error. The form of links is not checked: `validate` checks the links
- Today's date is as `adaptrace today` gives it, from `--timezone` or `timezone` in `adaptrace.yml`. Without either, it refuses with `no-timezone`
- With today's heading, it writes `* **<Label>**: <message>` right under it, above the lines there. Without it, it makes the heading above the topmost date heading older than today, or at the end of the file when there is none. Headings in code blocks are not counted.
- Without `log.md`, it creates one with the title `# Log`, as `init` does
- When the same line is already under the heading, it writes nothing: `duplicate` is `true`, and the exit code is 0
- It refuses a bundle not migrated (`no-config`, `older-format`). Just before writing, it checks that `log.md` has not changed since it was read (ADR-105)
- `log.md` is a reserved file without frontmatter, so no record such as `generated` is written
- `--format` is `text` (default) or `json`. `json` has `path`, `date`, `line`, `newFile`, `newHeading`, `duplicate` and `written`

## Writing out the body (`adaptrace body <document>`)

Prints the body of a document alone ([ADR-119](../../.adaptrace/decisions/adr-119-body.md)). With `--write`, it writes it to `<document>.md.body` beside the document. This makes the body to give to `--body-file` of `review` and `stamp` without copying it.

```bash
adaptrace body requirements/a.md --write   # writes .adaptrace/requirements/a.md.body
# change only what needs changing in the .body
adaptrace review requirements/a.md --body-file .adaptrace/requirements/a.md.body --by human:sato
```

- The body starts on the line after the `---` that closes the frontmatter. The one blank line right after the frontmatter is left out. Line ends are LF, and a BOM is removed
- Given back unchanged with `--body-file`, the document does not change. A document with no body gets an empty `.body`. `--body-file` refuses an empty body, so write the body before giving it
- When the body starts with a `---` line, `--write` is refused (`unsafe-edit`): `--body-file` would read it as frontmatter and refuse it. A person changes the body
- If the `.body` is already there, it is not overwritten, and it is refused (`body-exists`, action `ask-person`): it may hold a body not given yet
- A bundle not migrated is accepted too. The `.body` is not a document, so no record is written
- `--format` is `text` (default) or `json`. `text` prints the body itself without `--write`, and the file written with it. `json` has `path`, `file`, `body` and `written`

## Lines of the table of contents (`adaptrace index <document>...`)

For each document, adds a line with a link to it to the `index.md` of its directory ([ADR-120](../../.adaptrace/decisions/adr-120-index.md)). By default it previews and shows the diff; `--write` writes it.

```bash
adaptrace index tasks/csv-columns.md --write
adaptrace index --remove meetings/2026-12-01-weekly.md --write
```

- The line is `* [<title>](<file name>)`. Without `title`, the file name without `.md` is used. `[`, `]`, `\`, `` ` `` and `<` in the text are escaped, and spaces, parentheses, `%`, `<`, `>`, `#`, `?`, `\`, `&` and `` ` `` in the file name are encoded. A file name with `:` before any `/` gets `./` in front, so as not to read as a URL scheme. Links are read from the body without the frontmatter, as `validate` reads them
- The line is added at the end of the file: right after it, with the bullet of that list (`*`, `-` or `+`, not that of a nested list), when the last block is a bullet list, else after a blank line. CRLF line ends are kept
- When a link to the same document is there already, nothing is added, however the link is written (`./`, a bundle absolute path). Links are read as `validate` reads them: those in code blocks, in inline code and of images do not count. The exit code is 0 when nothing changes too
- Before writing, it reads the changed `index.md` back. When the links read there change other than by the links added and removed, it is refused (`unsafe-edit`). So it is when anything other than the items removed and added changes its structure, such as list items that become paragraph text, a paragraph that becomes a heading, two lists that become one, or a list that becomes loose or tight. Removing the first item of an ordered list does not renumber the rest (it starts at `2.`). For example, a line added after a code block or an HTML comment that is not closed is not read as a link. A line to remove that links to other paths too is refused as well, and so is a link whose list item has more than one line, such as a link that goes on to the next line or an item with a line of description. Outside a list, a link is removed only when the paragraph that holds it is one line: a link in a heading, a table row or a quote, or links on lines in a row without list markers, are refused. Removing a heading would leave the text under it to the heading before. A person fixes the file, then runs it again. An `index.md` it reads that is not UTF-8 is refused too (`unsafe-edit`)
- Without `index.md`, it is made with `# <heading>`, and a link to it is added at the end of the `index.md` of the parent directory, unless that links the directory already (`[Meetings](meetings/)`). The heading is the name `init` gives its directories (`Requirements` and so on); for any other directory, give `--heading <heading>`, without which it is a usage error. With `--heading`, its heading is used for an `init` directory too (a heading in Japanese, say). When a run with `--heading` makes two or more new `index.md` files, it is a usage error. Without the parent's `index.md` either, it is refused (`no-parent-index`). Without the root `index.md`, it is refused too, not made: `init` makes it
- `--remove <path>` takes the path as a name: `#`, `?` and `%` are part of it. It removes the lines with a link to the path from the `index.md` of its directory. The document may be gone. It can be given more than once
- A bundle not migrated is refused (`no-config`, `older-format`). Just before writing, it checks that the `index.md` files have not changed since they were read (ADR-105). When a write fails, the files written before it are put back
- `--format` is `text` (default) or `json`. `json` has `files` (`path`, `newFile`, `diff`), `present` (documents linked already), `absent` (paths of `--remove` with no link) and `written`

## The time zone of `adaptrace.yml` (`adaptrace config [bundle]`)

Writes or removes the `timezone` of `adaptrace.yml` ([ADR-118](../../.adaptrace/decisions/adr-118-config.md)). By default it previews and shows the diff; `--write` writes it.

```bash
adaptrace config --set timezone=Asia/Tokyo --write
adaptrace config --unset timezone --write
```

- `timezone` is the only key it writes. `migrate` writes `format`. Another key, or more than one `--set` and `--unset` together, is a usage error
- As for `today`, only an IANA name (such as `Asia/Tokyo`) or `UTC` is accepted. An offset (`+09:00`) or an abbreviation (`JST`) is a usage error
- An existing `timezone` line is replaced, whatever its value (empty, `null` and `~` included) or quotes, with the indented lines under the key. Without one, it is added right after the `format` line, with the same comment as `init` writes. The key is never there twice
- `--unset` removes the line and the comment `init` and `config` write just above it
- The result is read back; if it does not read as the value given, it is refused (`invalid-config`). The same value writes nothing, and `changed` is `false`; the exit code is 0
- A bundle not migrated is refused (`no-config`, `older-format`). Just before writing, it checks that `adaptrace.yml` has not changed since it was read (ADR-105)
- `--format` is `text` (default) or `json`. `json` has `path`, `key`, `before`, `after`, `changed`, `diff` and `written`

## Overlapping change requests (`adaptrace conflicts [bundle]`)

Shows pairs of open change requests whose reached documents overlap ([ADR-023](../../.adaptrace/decisions/adr-023-changes-key.md)). Overlapping change requests may contradict each other. Discuss them together before deciding either one. Nothing is written. The exit code is 0.

- The documents a change request changes (the starting documents) are pointed to with `changes`. On approval, add the change request to the starting documents' `derived_from`, as before
- An open change request is a document that has `changes`, is not retired, and whose `decision_state` is not a settled value. The type is not checked
- The settled values by default are those that mean approved, rejected or deferred: `accepted`, `approved`, `rejected`, `deferred`, and the values in `decision_states` of `adaptrace.yml`. Case is ignored. With `--settled <value,...>`, only the values given are settled
- `work_state` is not read. A finished change request without a `decision_state` is shown as open
- The reached documents are the starting documents plus the documents reached from them in the same direction as `impact`. Retired documents are not included
- For each pair, it shows the documents both change (`sharedTargets`), the documents both reach (`overlap`), and their counts per type (`byType`). Pairs with shared starting documents come first, and within them, pairs with larger overlap come first
- Open change requests with no `changes`, or whose `changes` documents are all retired, are shown as change requests that could not be compared (`unlinked` in JSON). A change request with `changes: null` records that it changes no existing document (such as a new feature). It cannot be compared either, but no link is missing, so it is shown apart (`noChanges` in JSON; [ADR-063](../../.adaptrace/decisions/adr-063-semantics.md))
- `--format` is `text` (default), `markdown` or `json`. In `markdown`, documents are shown as in `board`, and `--link-base` makes them links

### Judgment by an LLM

With `--llm <command>` or `ADAPTRACE_LLM`, the LLM judges for each overlapping pair whether the two change requests are compatible ([ADR-024](../../.adaptrace/decisions/adr-024-conflicts-llm.md)).

```json
{ "verdict": "conflict" | "duplicate" | "compatible" | "unclear", "reason": "reason", "decide": ["points to decide in the discussion"] }
```

- `conflict` means they cannot both hold, `duplicate` means they ask for the same thing, `compatible` means they can both hold, and `unclear` means the documents alone are not enough to judge
- The LLM receives the full text of both change requests and the full text of the documents both change. For a pair with no document that both change, it receives the full text of the documents each one changes. Other documents each one changes, and other documents both reach, are given by path and display name only
- For each pair, it shows the verdict, the reason and the points to decide, and at the end the counts per verdict. In `markdown`, the LLM's answer is escaped and URLs are shown as code. In JSON, each pair has `judgment` (`null` and `error` on failure)
- The exit code is 1 if the LLM failed or its answer could not be read for any pair
- `--jobs` and `--timeout` are the same as in `assess`
- The LLM's judgment is material for discussion. It is not a decision. Nothing is written

## Requirement coverage (`adaptrace coverage [bundle]`)

For each requirement, shows the documents that satisfy it (the documents that point to it with `satisfies`) and their progress ([ADR-040](../../.adaptrace/decisions/adr-040-coverage.md)). It computes the table that a requirements traceability matrix would hold from the dependencies. It writes nothing. The exit code is 0.

| Status | Meaning |
| --- | --- |
| `uncovered` | No document that counts points to the requirement with `satisfies` |
| `open` | Among the counted documents, one is not done or is a draft |
| `covered` | The others |

In JSON, each requirement's status is in `coverage`, and the number of requirements in each status is in `counts`. `status` is not used, as it is the lifecycle key ([ADR-008](../../.adaptrace/decisions/adr-008-okf-alignment.md)).

- Requirements are documents with `type: Requirement`. `--type` picks another type. `Task` and `Milestone` are work, so they cannot be requirement types. Retired requirements, and retired documents that satisfy them, are left out. So are rejected decisions ([ADR-136](../../.adaptrace/decisions/adr-136-records-and-analysis.md))
- Whether a document that satisfies a requirement is done depends on its type. In JSON it is `done`
  - Task: done when its `work_state` is a done value. The default is `done`, `closed` and `implemented`, as in `stale` ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). Change the values with `--done`. Give several values separated by commas. Case does not matter. The Backlog.md `config.yml` is read as in `stale` ([ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md))
  - A document of a requirement type: done when that requirement is `covered`. Its status is shown in `coverage` in JSON
  - Milestone: like a Task, done when its `work_state` is a done value. It is not judged from the work in its scope. When a release is finished, set the Milestone's `work_state` to a done value
  - Others (such as a Decision): satisfy the requirement if they exist. `done` is `null`
  - A document whose phase cannot be told is not done, since it may be retired ([ADR-145](../../.adaptrace/decisions/adr-145-copy-out-of-place.md))
  - A draft is not done, whatever its type, because it is not approved ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). An example is a decision proposed by `extract`. A requirement satisfied only by drafts is `open`, not `uncovered`, so the documents waiting for approval are seen. In the milestone's work list (`scope`), they are not done either. In JSON, its `draft` is `true`, and the output says `draft`. For a type kept up to date, remove its `status` when it is approved, and set it to `status: deprecated` when it is not taken
- With `--milestone <document>`, only the milestone's scope is shown. The document is a `type: Milestone` document that is not retired
  - The scope starts from the documents the milestone waits for (`depends_on` and `blocks`) and is followed nearest first. The direction is the same as in `board`
  - From a Task or a Milestone, the walk follows what it waits for. A Milestone it waits for (such as an earlier release) is followed on too. From a requirement, it follows the Tasks and requirements that satisfy it, except Tasks that another Milestone waits for directly: they are that release's work
  - Other documents (such as decisions) are in the scope, but the walk does not go past them. Retired documents are not in the scope, and the walk does not go past them
  - The requirements shown are the requirements in the scope, and those that the Tasks and Milestones in the scope satisfy with `satisfies`. Requirements the milestone itself satisfies are included
  - For a requirement the milestone waits for (one in the scope), everything that satisfies it counts, because the requirement must be done in full, whichever release does the work. For a requirement shown because the scope's work satisfies it, only the Tasks and Milestones in the scope (the milestone itself included) count. Other Tasks and Milestones are taken as another release's work and do not count. `counted` in JSON says whether a document counted for that requirement. A requirement shown gets its status from the work in the scope only. When a requirement that is not shown satisfies one that is, all of its work counts to decide whether it is `covered`
- With `--milestone`, the documents in the scope are shown nearest first (`scope` in JSON), with the owner (`owner`) and the due date (`due`). If a Task or a Milestone that is not done is due after the milestone's `due`, `late` is `true`. Only Tasks and Milestones have `done`. `text` and `markdown` show the Tasks and Milestones
- The top-level `done` in JSON lists the finished values of Milestones, and `doneTasks` those of Tasks. The Backlog.md `config.yml` can make them differ. `doneTasks` holds the last status both converted as `sync` does and as named ([ADR-073](../../.adaptrace/decisions/adr-073-finished-states.md), [ADR-074](../../.adaptrace/decisions/adr-074-done-middle-statuses.md))
- `--format` is `text` (default), `markdown` or `json`. In `markdown`, documents are shown as in `board`, and `--link-base` makes them links

## Preparing a discussion meeting (`adaptrace meeting <change request>...`)

For change requests to discuss together, shows material for preparing the meeting ([ADR-025](../../.adaptrace/decisions/adr-025-meeting.md)). It does not schedule or send invitations. It does not handle contact details. It shows only names and roles.

- `--audience internal` (default) is an internal meeting, and `--audience customer` is a meeting with the customer. The intended flow has two stages: first decide the direction internally, then consult the customer
- Internal or customer is decided only by the stakeholder document's `side` (`internal` or `customer`). Write the path of that document, starting with `/`, in `owner` and `requested_by` (`/stakeholders/a-corp.md`, for example)
  - A name-only value is treated as a stakeholder document if exactly one stakeholder document that is not retired has the same display name. Stakeholder documents without `side` are counted too
  - If a stakeholder document pointed to by path is retired, its `side` is not used. If the document pointed to by path is not a stakeholder document (its type is not `Stakeholder` and it has no `side`), it is treated like a path that was not found
  - Everything else is `unknown`. This covers name-only values, paths whose document is not found, paths not starting with `/`, documents without `side`, and documents whose `side` is neither `internal` nor `customer`. `side` is case-insensitive
  - The rules are strict so that a typo or a different person with the same name does not bring a customer into an internal meeting
- Candidate participants are the `owner` of the documents the change requests reach and the `requested_by` of the change requests. Each person's role is shown (which documents they own, which request they made, and the `role` in the stakeholder document). In an internal meeting, only `internal` people are candidates, and `unknown` people are shown separately as "needs checking before inviting". Values that look like paths but whose document is not found are also shown. Values starting with `/`, `./` or `../`, and values ending in `.md`, are treated as paths. The `Meeting` draft also lists the people who need checking
- Other change requests (documents with `changes`, and documents of type `Change Request`) are not counted as reached documents. Their `owner` is not a candidate participant
- In an internal meeting, the agenda is the overlap of each pair of change requests and the baselines reached (documents whose type name contains `Baseline`). In a meeting with the customer, details of the internal discussion are not shown. What is not shown: reached documents, overlaps, baselines, documents the change requests change, names of documents that owners own, the reasons of the LLM's judgments, and paths of documents not found. The same applies to the JSON output, the `Meeting` draft, and the material passed to the LLM for the invitation text. For the customer invitation text, the LLM receives only the display names of the change requests. Bodies and paths are not passed. Bodies can refer to internal documents in many ways, and not all of them can be removed mechanically. The MCP `meeting_context` also tells the agent, for the customer, to write the text using only the returned material
- With `--llm`, the LLM writes the invitation text (subject and body). The text is in the same language as the documents, and the date, time and place are left blank
  - In an internal meeting, the verdict for each pair (the same as `conflicts --llm`) and the points to decide in the discussion are added to the agenda
  - In a meeting with the customer, pairs are not judged, because the judgment material includes internal discussion. The LLM lists the points for the customer to decide in the text, based only on the bodies of the change requests
- Settled and retired change requests can also be given. In that case, this is noted
- It shows a `Meeting` draft. It points to the change requests with `depends_on` and has `status: draft`. It is created as a new file only with `--write` ([ADR-056](../../.adaptrace/decisions/adr-056-meeting-path.md))
  - `--write` needs `--date <the day planned>` and `--name <the meeting's name>`. The path is `meetings/<day>-<name>.md`, the same form as the minutes, so taking in the minutes can find the draft of the same meeting
  - `--date` is a real day such as `2026-12-02`. `--name` is lowercase letters, digits and `-`. `--title` gives the title, in the language of the documents (for example, "Customer A, B division weekly", or 「顧客A様B部会定例」 in a Japanese bundle). Without it, the title is the display names of the change requests and the `audience`
  - If the draft would bring `validate` errors to the bundle, `--write` writes nothing and the exit code is 1; without `--write`, it is only shown and the exit code is 0
  - If the path already exists, nothing is written and the exit code is 1; without `--write`, it is only shown (in `exists` in JSON) and the exit code is 0; with `--write`, this is checked before any LLM call, so that one meeting does not get two documents. To change the day or the name, create a new draft and cancel the old one with `set --set status=deprecated`
  - Give `--date` and `--name` together, or neither. `--title` must be one line and not empty; spaces around it are removed. Without `--write`, both may be left out. The path is then `meetings/<today>-<first change request>-<audience>.md`
- The exit code is 1 when the LLM failed or the draft could not be written. When the draft would bring `validate` errors to the bundle, `--write` writes nothing and the exit code is 1. Otherwise it is 0. With `--audience customer`, errors on other documents are not shown; it says to check them with `--audience internal`
- The same change request given in different forms is treated as one. Draft path collisions are checked without regard to case
- `--format` is `text` (default), `markdown` or `json`. In `markdown`, document and LLM text is escaped, and the invitation text is shown in a code block
- After the meeting, pass the minutes to `extract` to draft a `Decision` for the direction, and record the decision on each change request

## Creating a document (`adaptrace new <path>`)

Creates one new document ([ADR-050](../../.adaptrace/decisions/adr-050-new-command.md)). It uses the same code as the MCP tool `propose_document`, so the content and the issues are the same with both. Some path checks and the handling of `--set` values are the CLI's own.

```bash
adaptrace new communications/2026-11-27-call --type Communication --title "Call from the customer" \
  --set occurred_at=2026-11-27T15:00:00+09:00 --set channel=phone \
  --set participants=/stakeholders/customer-yamada.md --set participants=sato
```

- `--type` and `--title` are required. The frontmatter lists `type`, `title`, the `--set` keys, then `created`, `modified` and `generated`
- `--set key=value` gives another key. Values are strings, except that a key given only `null` (or `~`, `Null`, `NULL`, `!!null`) is written as `null` (ADR-058, ADR-063). It cannot go with other values. `sources=null` is a usage error: that there is no basis is `derived_from=null`. `sources` is written as a list of mappings with the value as the `title` (`- title: RFP v2`). Whether a value is a file is not guessed. A file for `stale` to track is written as a `resource` with `--set resource=<path>`; after the document is created, with `adaptrace set` or the MCP `propose_update`. A key given more than once becomes a list. `tags` and `participants` are lists even with one value. `type`, `title`, `created`, `modified`, `generated` and `timestamp` cannot be given with `--set`
- `--body-file <file>` gives the body; `-` reads standard input. A BOM is removed and line endings become LF. Without it, the body is a heading with the title
- When `--body-file` is `<document path>.body` beside the new document (`tasks/x.md.body`, for example), that file is removed once the document is written ([ADR-110](../../.adaptrace/decisions/adr-110-new-at.md)). So the temporary file of the body can be in the bundle. It is not a `.md` file, so `validate` does not read it. A file there that starts with `---` is a usage error. If it changes after it was read and before the document is written, nothing is written and it is refused (`changed-after-read`, ADR-105). If it changed after the document was written, or cannot be removed, it is kept and that is told on standard error; the document stays written
- `created`, `modified` and `generated` are all `{ by: the --by value, at: the --at value }`. Without `--at`, the current time is written in the same time zone as `stamp` writes it. The rules of `--at` are those of `stamp`: it needs an offset from UTC, and a time in the future is a usage error
- With `--files`, it writes the SHA-256 of the local files named in `resource` and `sources`, as they are now, to `resource_sha256` and `sources[].sha256` ([ADR-122](../../.adaptrace/decisions/adr-122-cli-for-skill-calculations.md)). The values are those of `review --files`, and of `stale`. When they name no local file, it is refused with `no-local-file`; when a file named cannot be read, with `unreadable-file`
- With `--finalize`, the document is finalized as it is made ([ADR-138](../../.adaptrace/decisions/adr-138-versions-and-finalize.md)). The result is the same as making it and then running `finalize`
  - It needs `--by`. `--decision-state`, `--agreed-by`, `--agreed-at` and `--basis` follow the rules of `finalize`; without `--finalize`, these four are usage errors
  - The SHA-256 of the local files is recorded without `--files`
  - When `finalized` would lack who agreed, when or on what basis, `confirm` tells it, as with `finalize`. It cannot be added after
  - `supersedes` or `amends`, and a type kept up to date, are usage errors. To replace or amend a document, make a draft and finalize it with `finalize`, as what it does to the others is looked at first
- `--created-at` and `--created-by` give `created` alone other values, for a document made before its content was last changed, such as one taken in with its original dates. Without them, the values of `--at` and `--by` are used. A `--created-at` later than `--at` is a usage error
- The path is a bundle path, as in `propose_document`. It uses `/`, and the leading `/` may be left out. A path from the current directory (`.adaptrace/tasks/x` from the repository) could name another place in the bundle. So a path whose first directory is not in the bundle, and that names another place in the bundle from the current directory, is a usage error that shows the right path. `.md` is added when missing. A reserved file, a path outside the bundle, a path under `.git/` or `node_modules/`, a path ending in `/`, a path with `\` or `:`, a path under a symbolic link to a directory, a path that differs only in case from an existing name, or an existing file is a usage error (exit code 2). Directories that `--write` created are removed, if empty, when the write fails
- It shows the document and the issues `validate` finds in it. The recommended keys of its type that it lacks are listed under "Recommended keys missing" (see "Recommended keys"). New issues in other documents (a cycle, for example) are shown too
- By default it only shows them. With `--write`, it creates the file, and the directory if needed. `index.md` and `log.md` are not changed
- If the document would cause `validate` errors in the bundle, it is not written, even with `--write`. This includes errors reported on other documents, such as a cycle. Warnings and missing recommended keys do not stop the write
- `--format json` returns the `propose_document` result with `writeError` added (why it was not written, or `null`)

The exit code is 1 when the bundle would have errors or the file could not be written.

## Showing a document (`adaptrace show <document>`)

Shows the content, the dependencies, the phase and what can be done, for one document. It writes nothing. The MCP `read_document` returns the same.

```bash
adaptrace show decisions/adr-0002-ses.md
```

`--format` is `text` (default) or `json`. `json` has the following.

- `path`, `frontmatter`, `content` (the full text)
- `outgoing`: the outgoing dependencies (`to`, `kind`). `incoming`: the incoming ones (`from`, `kind`)
- `lifecycle`: the phase of the document ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md), [the state transitions](lifecycle.md) in Japanese). When it cannot be told, it has only `problem` (`code`, `path`, `message`)
  - `phase`: one of `draft`, `updating` (kept up to date), `fixed` (finalized) and `retired`
  - `reason`: why it is retired: one of `cancelled-draft`, `cancelled`, `superseded`, `ended` and `revoked`. Absent when it is not
  - `class`: `living` (a document kept up to date) or `record` (one not changed once finalized)
  - `version`: whether it is a version made by `snapshot`
  - `replacedBy`, `amendedBy`: the paths of the documents that replaced it, and that amend it
  - `alsoCancelled: true`: a person cancelled it too, besides that it was replaced. Both hold, and it is no error
- `competing`: the decisions that compete about it, or that it competes with. Absent when there are none ("Competing decisions" above)
- `actions`: whether each operation can be done. The operations are `review`, `stamp`, `link-add`, `link-remove`, `set`, `cancel`, `reopen-draft` (back to a draft), `unset-status` (approving or reopening), `supersede-target` (being replaced), `amend-target` (being amended), `finalize`, `revoke` and `decide` (recording a decision about a change request). An operation with no command yet is not included
  - `verdict`: `allowed`, `conditional` (when `conditions` hold) or `refused`
  - `conditions`: the conditions, or what a person confirms
  - `refusal`: why it is refused, in the form of an item of "Output of a refusal"

## Replacing a decision (`adaptrace supersede <old> <new>`)

In this version it always refuses (exit code 1) and writes nothing. The MCP `propose_supersede` is gone: use `propose_finalize`.
In `format: 3`, the document named in `supersedes` is replaced when the new document is finalized ([ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md)). `finalize` finalizes it ("Finalizing a document" above).

- It tells what to do instead, for each purpose
  - To give a finalized document new content: add `supersedes` to a draft of the new document and finalize it with `finalize`. It shows the command of `link` that adds `supersedes` to a draft, and that of `new` that makes a draft with it. Whether the draft can replace the document is checked by `link`, `new` and `finalize`
  - To give a document kept up to date new content: change the content of that document
  - To change only a name or a date: replace nothing. The command that moves a document comes in a later version
- For a document in a phase that cannot be replaced (a draft, a retired document and so on), it tells why, and what can be done
- The dependencies of the dependents need not be moved when a dependency is replaced. `impact`, `stale`, `progress` and the others take them as dependencies on the replacing document
- `migrate` moves the documents that the `supersede` of v3.x replaced to the records of `format: 3` ("Moving to `format: 3`" above)

## Concepts and commands

What each command does with the meanings ADR-063 unified. `stale`, `coverage`, `board` and `estimate` decide the finished values by the same rule (ADR-073, ADR-074).

- The defaults are `done`, `closed` and `implemented`. `--done` (`done` in MCP) replaces them
- For Tasks, when a Backlog.md `config.yml` lists `statuses`, the last one is added, both converted as `sync` does (`In Review` becomes `in_review`) and as named. The ones before it are taken out. Both hold with `--done` too. To make a value that is a middle status count as finished for Tasks, fix `config.yml`. Backlog.md statuses are Task statuses, so other types do not use them. When the last one is symbols only and converts to nothing, the statuses are not used
- `config.yml` is read from `--backlog` (default `backlog`), a path from the current directory, as in `board`, `estimate` and `sync`. When it cannot be read, all four commands warn and go on without the Backlog.md statuses. So do the MCP tools. All four commands warn when the path given to `--backlog` is not a directory
- They are compared without case or surrounding spaces

`tests/concepts.test.ts` checks each row of the tables on the bundle in `tests/fixtures/concepts/`. When you add or remove a row, change the test the same way.

### No value (an explicit `null`)

| Command | Behavior |
| --- | --- |
| `validate --strict` | Counts an explicit `null` in a recommended key as a value. Not `sources: null`, nor a key with nothing written (`owner:`) |
| `validate` | Warns about `status: null` with `invalid-status`, since `status` is not a recommended key |
| `stale` | `stale_after: null` sets no deadline. A `null` dependency key makes no dependency |
| `progress` | `received_at: null` means the date received is unknown; it is not shown as a bad value |
| `conflicts` | Shows a change request with `changes: null` in `noChanges`, not in `unlinked` |
| `estimate --request` | A change request with `changes: null` has no starting document: it refuses (exit code 1) |
| `health` | A document with an explicit `null` in `derived_from`, `depends_on` or `changes` is not an orphan |
| `new --set` | `<key>=null` writes YAML `null`. `sources=null` is a usage error |
| `list` | Shows a document with `status: null` under `--status stable` |

### Retired

Cancelled, replaced, revoked, or ended with the document it amended: all are treated the same.

| Command | Behavior |
| --- | --- |
| `validate --strict` | Does not check the recommended keys |
| `stale` | Does not show it. A dependency on it is compared like any other |
| `impact` | Walks through it, but does not list it for review |
| `progress` | Lists it in `deprecated`, and does not count it in the review status. Nothing waits for it |
| `coverage` | Does not count it as satisfying a requirement |
| `board` | Does not show it, and nothing waits for it |
| `list` | Hidden by default; shown with `--status deprecated` |
| `estimate` | Does not list it among the documents the change reaches |
| `health` | Shows `deprecated-target` when a document neither finalized nor retired depends on it |
| `conflicts` | Does not check a deprecated change request |

### Finished (`work_state`)

A draft is not finished, whatever its `work_state`.

| Command | Behavior |
| --- | --- |
| `stale` | Shows it, set apart with `done` |
| `coverage` | A requirement is `covered` when every Task and Milestone that satisfies it is finished |
| `board` | Nothing waits for a finished Task |
| `estimate` | Shows a finished Task with `reopens`; a finished Milestone is not at risk |
| `conflicts` | Does not read `work_state`. Leaves out the change requests whose `decision_state` means approved, rejected or deferred. `--settled` changes the values |
| `list` | `--work-state` and `--decision-state` compare the value as written |

### Unapproved (draft)

For a type kept up to date, a document of `status: draft`; for a type that is not changed once finalized, one not finalized.

| Command | Behavior |
| --- | --- |
| `validate --strict` | Does not check the recommended keys |
| `stale` | Lists it for review |
| `impact` | Lists it for review |
| `progress` | Does not count it as reviewed; counts it in `drafts` |
| `coverage` | Shows it as satisfying the requirement, but not as done; the requirement stays `open` |

### Content changes and other changes

The content is the body, `title`, the dependency keys and `sources` ("Content changes").

| Command | Behavior |
| --- | --- |
| `propose_update` | Moves `generated` only when the content changes; `modified` always moves |
| `validate` | `stale-generated` counts content changes only, not a change of `work_state` and the like alone |
| `stamp` | Refuses when the latest record is `generated`, the content matches `content_sha256`, and there is no review request. A review is recorded with `review` |

## MCP server (`adaptrace mcp [bundle]`)

Starts as a stdio MCP server ([ADR-012](../../.adaptrace/decisions/adr-012-mcp-server.md)).
No tool writes to files. Each call reads the bundle from disk again.
A tool with parameters refuses an argument it does not know (`Unrecognized key`), as the CLI refuses an option a command does not read. A tool with no parameters (`health`) takes any, as before, since some clients send a placeholder argument.

| Tool | Content |
| --- | --- |
| `validate` | The same list of problems as `adaptrace validate` |
| `list_documents` | List of documents (path, type, display name, `status`, the `work_state` and `decision_state` that the type has, last update, reviewed datetime (`reviewed`)). Can be filtered by `type`, `work_state`, `decision_state` and `status`. `state` is refused |
| `read_document` | The full text of one document, its frontmatter, outgoing dependencies (`outgoing`), incoming dependencies (`incoming`), its phase (`lifecycle`) and what can be done with it (`actions`). The same as `adaptrace show --format json` |
| `graph` | Same as `adaptrace graph --format json` |
| `impact` | Same as `adaptrace impact --format json` |
| `stale` | Same as `adaptrace stale --format json` |
| `health` | Same as `adaptrace health --format json` |
| `unrecorded_files` | Same as `adaptrace unrecorded --format json`. No input: the root of the scope is the CLI's default, so that no names of files outside the workspace are returned |
| `progress` | Same as `adaptrace progress --format json`. Takes `request` (the change request) |
| `conflicts` | Same as `adaptrace conflicts --format json`. Takes `settled` (the settled `decision_state` values) |
| `coverage` | Same as `adaptrace coverage --format json`. Takes `milestone`, `types` (the requirement types) and `done` (the `work_state` values of a finished Task or Milestone) |
| `meeting_context` | The `meeting` material (participants, change requests, overlaps, baselines), and the steps (`instructions`) for writing the agenda, the invitation text and the `Meeting` draft. Takes `requests` and `audience`. For the customer, details of the internal discussion are not returned |
| `conflicts_context` | The content of `conflicts`, plus the paths of the documents to read for each pair (`materials`), the full text per path (`texts`, once each) and the judgment steps (`instructions`). The agent makes the judgment |
| `estimate_context` | The content of `estimate --format json`, plus the full text of the change request (`requestContent`), the full text of the reached documents (`contents`) and the estimating steps. Takes `documents` (the starting documents), `request` and `done` (the finished `work_state` values) |
| `extract_context` | The full minutes, the list of existing documents and the drafting steps (`instructions`). The agent creates the drafts with `propose_document` |
| `assess_context` | The material of `adaptrace assess --format json`, plus the full text of the targets and dependents and the judgment steps (`instructions`). The agent makes the judgment and creates draft updates with `propose_update` |
| `board` | Same as `adaptrace board --format json`. Takes `done` (the finished `work_state` values) |
| `sync_plan` | The plan of `adaptrace sync --format json`. Does not write. Returns an error when the Backlog.md directory does not exist |
| `propose_document` | A draft of a new document. Takes `path`, `type`, `title`, other keys (`frontmatter`), the body, and `by` (the actor for the `by` of `created`, `modified` and `generated`). `state`, a record key and a copy in `frontmatter` are refused |
| `propose_update` | A draft change to an existing document, made with the code of `adaptrace set` ("Changing frontmatter keys" above). Takes `set` (set keys), `unset` (delete keys), `body` (replace the body) and `by` (required). `ack` was removed in v3.0.0 and is refused (ADR-088). Rewrites only the lines of the given keys. A dependency key is refused: use `propose_link`. So are `type`, `state`, the copies and the records: record a review with `propose_review`, and a change with `propose_stamp`. `sources` takes a list of titles only (strings, or mappings with a title only). `review` and `resources` of v2.x were removed (ADR-076) |
| `propose_link` | A draft of `adaptrace link`. Takes `path`, `add` and `remove` (lists of `{ key, to }`), `reviewed`, `meaningChanged`, `by` (required) and `ack` ([ADR-076](../../.adaptrace/decisions/adr-076-mcp-write-tools.md), [ADR-093](../../.adaptrace/decisions/adr-093-link-meaning-changed.md)) |
| `propose_review` | A draft of `adaptrace review` ([ADR-077](../../.adaptrace/decisions/adr-077-review-command.md)). Takes `path`, `body`, `meaningChanged`, `because`, `files`, `keepRequests`, `by` (required) and `ack`. Use it in place of the `propose_settle` of v2.x ([ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)) |
| `propose_stamp` | A draft of `adaptrace stamp`. Takes `paths` and `by` (required). Use it to record a change of the content that is no review. The `verified` and `ack` of v2.x were removed, and are refused when given (ADR-089) |
| `propose_migrate` | A draft of `adaptrace migrate <document> --by`, or of `--reviewed` ([ADR-089](../../.adaptrace/decisions/adr-089-record-commands.md)). Takes `path` (one document), `reviewed`, `meaningChanged`, `keepRequests`, `stamp`, `by` (required) and `ack`. `meaningChanged`, `keepRequests` and `ack` are only for `reviewed: true`. `stamp: true` drafts `--stamp`. Use it to bring a document that does not follow the rules to them with MCP alone. A whole bundle is migrated with the CLI's `migrate`. Returns the content of `migrate --format json`, plus `diffs` and `errors` |
| `propose_decide` | A draft of `adaptrace decide` ("Recording a decision about a change request" above). Takes `path`, `decision_state` and `by` (required), `agreed_by`, `agreed_at`, `basis` and `at` |
| `propose_finalize` | A draft of `adaptrace finalize` ("Finalizing a document" above). Takes `path` and `by` (required), `decision_state` (required for a decision and an approval), `agreed_by`, `agreed_at` and `basis` |
| `propose_revoke` | A draft of `adaptrace revoke` ("Revoking" above). Takes `path`, `reason` and `by` (all required) |

`propose_document` and `propose_update` return the following.

- `content`: the full text after the change
- `diff`: a unified diff (can be applied as is with `patch`)
- `issues`: problems found in the changed document
- `newIssues` / `resolvedIssues`: problems that the change adds to or removes from the whole bundle. This includes cycles reported on other documents
- `written: false`
- `missingRecommended` (`propose_document` only): the recommended keys of its type that the new document lacks (see "Recommended keys" below)

`propose_link`, `propose_review`, `propose_decide`, `propose_finalize`, `propose_revoke`, `propose_stamp` and `propose_migrate` make their drafts with the same code as the CLI commands of the same name. The time is now; `propose_decide` takes another as `at`. They may change several documents, so they return the following.

- The same as the CLI's `--format json`: the output of `link` or `review` for `propose_link` and `propose_review`, of `decide` for `propose_decide`, of `finalize` for `propose_finalize`, of `revoke` for `propose_revoke`, of `stamp` for `propose_stamp`, and of `migrate` for `propose_migrate`. As nothing is written, `written` is `false` (each `changes[].written` for `stamp`, and an empty `written` for `migrate`) and `writeError` is `null`
- `files`: for each document to change, its `path`, `content` (the full text after the change) and `issues` (problems found in the changed document). For `propose_finalize` and `propose_revoke`, the document finalized or revoked comes first, then the old documents whose copies change. Write them in this order: the first write is what takes effect
- `resolvedIssues`: problems that the change removes from the whole bundle

Do not apply a draft whose `errors` is `true`. The CLI does not write in that case.

A proposal sets `modified` to `{ by, at: now }`. `propose_document` gives `created` and `generated` the same value. `propose_update` sets `generated` to `{ by, at: now }` and deletes the old `timestamp` only when the content changes ("Content changes" above). `created`, `generated`, `modified` or `timestamp` given in `set` or `unset` is refused. `timestamp` is deleted only when `generated` is written, so the date of the content is not lost.
`propose_update` cannot change `type`.
In `propose_document`, `frontmatter` cannot override `type`, `title`, `created`, `modified` or `generated`.
Reserved files (`index.md`, `log.md`) and paths outside the bundle are not accepted.
Paths are used as is. `#` and `%` are treated as characters.

`propose_update` rewrites only the lines of the given keys. Indented lines and list lines under a key are also part of the rewrite.
A one-line mapping (`generated: { by, at }`) is rewritten as one line.
Comments, blank lines, line endings (CRLF) and the BOM are kept as they are.
The diff also shows whether there is a trailing newline (`\ No newline at end of file`).

### Recommended keys

Each type has keys that a new document should have ([ADR-049](../../.adaptrace/decisions/adr-049-recommended-keys.md)).
`propose_document` returns the missing ones in `missingRecommended`, as warnings with the code `missing-recommended`. `adaptrace new` shows the same warnings.
`validate` does not check them by default. This keeps existing documents free of new warnings, and catches gaps when a record is made. `validate --strict` checks documents that are neither drafts nor retired ([ADR-057](../../.adaptrace/decisions/adr-057-validate-strict.md)).
Keys joined by "or" or "one of" are alternatives: one of them is enough. Keys separated by commas are all needed. Case and separators in the type (`task`, `change-request`) do not matter. An empty string or an empty list counts as missing. The values (such as the `work_state` value) are not checked.

Write the basis (what a decision or requirement comes from) as follows ([ADR-058](../../.adaptrace/decisions/adr-058-basis-keys.md)).

- A document in the bundle (a hearing `Meeting` or `Communication`, another requirement) is named with `derived_from` or `depends_on`
- Material outside the bundle (the customer's RFP, your proposal) is named with `sources`. `sources` is a list of mappings, and at least one entry needs a `resource` or a `title`. A list of strings or a value that is not a list is not counted (`validate` warns with `invalid-sources`). When it names a file, `stale` reports changes to it (see "Non-Markdown files")
- That there is no basis is written as `derived_from: null` or `depends_on: null`. `sources: null` names no basis, and is warned about

Other recommended keys are also written as `null` when it is confirmed that there is no value ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). It counts as the recommended key. A missing key means "not checked yet"; `null` means "checked, and there is none".

- Examples: `owner: null` for a Task with no owner yet, `changes: null` for a change request that changes no existing document (such as a new feature), `received_at: null` for a change request whose receipt time is unknown
- `~`, `Null`, `NULL` and the tag `!!null` do too. A key with no value (`owner:`) is taken as left out by mistake, and warned about. Write `null` on the key's line: a `null` on the next line or with an anchor (`&a`) is not counted
- In `adaptrace new`, give `--set owner=null` (or `~` and the like); in `propose_document`, a JSON `null`
- Do not write `null` to silence the warning. Ask the user for the value
- `null` for a dependency key means there is no dependency (see "Dependency keys")
- A datetime key (`received_at`, `occurred_at`, `stale_after`) written as `null` gets no warning about its form (`invalid-datetime`). `progress` also takes `received_at: null` as an unknown date, with no warning. It does not use the request's last update as the baseline, and does not compare the starting documents with one. A key with no value (`stale_after:`) is still warned about

| `type` | Recommended keys |
| --- | --- |
| `Requirement` | One of `derived_from`, `depends_on`, `sources` |
| `Acceptance` | One of `satisfies`, `derived_from`, `depends_on`, `sources` |
| `Decision` | `decision_state`. One of `derived_from`, `depends_on`, `sources` |
| `Task` | `work_state`, `owner` |
| `Risk` | `work_state`, `owner` |
| `Change Request` | `received_at`, `requested_by`, `changes`, `decision_state` |
| `Milestone` | `due` |
| `Meeting` | `occurred_at`, `participants` |
| `Communication` | `occurred_at`, `channel`, `participants` |

Every type, including types not in the table, has `created` and `modified` as recommended keys ([ADR-063](../../.adaptrace/decisions/adr-063-semantics.md)). In an existing bundle, `adaptrace migrate --write` writes them all at once ("Writing dates").
