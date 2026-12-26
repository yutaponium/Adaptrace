# Document lifecycle (v4.0)

[日本語](lifecycle.md) | English

> The Japanese version is the original. This translation follows it (ADR-003).

This is the specification of v4.0. It differs from how v3.x works. `snapshot` (making a version), finalizing a version, and `move` (moving a document) are not implemented yet. The arguments of the commands, what they refuse, and their output are in [the schema](schema.en.md). The reasons are in [ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md).

Documents fall into two classes, by how their content changes. Each class has the states it can take, and the commands that change them. **Any operation that changes a state and is not in the tables here is refused.** Whether an operation that changes no state (`link`, `set`, `stamp`, `move` and so on) is allowed is decided in "段階ごとにできる操作" (what can be done in each phase) of ADR-134.

| Class | Documents | How the content changes |
| --- | --- | --- |
| Documents kept up to date | Requirements, tasks, risks, change requests and so on | The document itself is edited |
| Documents not rewritten | Decisions, minutes, agreements and so on. Versions made with `snapshot` | Does not change once finalized. A new document replaces it, or amends a part of it |

The list of the types not rewritten is in [ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md).

## Documents kept up to date

```mermaid
stateDiagram-v2
    direction LR
    state "draft" as draft
    state "updating" as updating
    state "cancelled" as cancelled
    [*] --> draft: new
    [*] --> updating: new
    draft --> updating: set --unset status
    draft --> cancelled: set status=deprecated
    updating --> cancelled: set status=deprecated
    cancelled --> draft: set status=draft
    cancelled --> updating: set --unset status
```

| State now | To do | Command | Next state |
| --- | --- | --- | --- |
| None | Register | `new` | Draft, updating |
| Draft | Approve | `set --unset status` | Updating |
| Draft, updating | Edit, record a review, change dependencies | `review`, `stamp`, `link`, `set` | No change |
| Draft, updating | Cancel | `set --set status=deprecated` | Cancelled |
| Cancelled | Reopen | `set --set status=draft`, `set --unset status` | Draft, updating |

- An updating document cannot be made a draft again. Edit it as it is
- The approval or rejection of a change request is recorded with `decide`. The state does not change
- The state does not change when the progress of the work (`work_state`) changes

## Documents not rewritten

Inside the "retired" frame are the states by the reason the document was retired. What can be done afterwards depends on the reason.

```mermaid
stateDiagram-v2
    direction LR
    state "draft" as draft
    state "fixed" as fixed
    state "retired" as retired {
        state "cancelled (before finalize)" as cancelled_draft
        state "cancelled (after finalize)" as cancelled
        state "superseded" as superseded
        state "retired with what it amends" as ended
        state "revoked" as revoked
    }
    [*] --> draft: new, snapshot
    [*] --> fixed: new --finalize
    draft --> fixed: finalize
    draft --> cancelled_draft: set status=deprecated
    cancelled_draft --> draft: set --unset status
    fixed --> cancelled: set status=deprecated
    fixed --> revoked: revoke
    cancelled --> revoked: revoke
    ended --> cancelled: set status=deprecated
    fixed --> superseded: (another document) the new document is finalized
    superseded --> fixed: (another document) the new document is revoked
    fixed --> ended: (another document) the amended document is retired
    ended --> fixed: (another document) the amended document is back in effect
```

| State now | To do | Command | Next state | Effect on other documents |
| --- | --- | --- | --- | --- |
| None | Register | `new`. `snapshot` for a version | Draft | None |
| None | Register and finalize at once | `new --finalize`. Refused with `supersedes` or `amends` | Fixed | None |
| Draft | Edit | `review`, `stamp`, `link`, `set`. For a version, `snapshot` again | Draft | None |
| Draft | Finalize | `finalize`. A decision and an approval need the value decided (`--decision-state`) | Fixed | Everything in `supersedes` becomes superseded. What `amends` names is amended, and stays in effect |
| Draft | Cancel | `set --set status=deprecated` | Cancelled (before finalize) | None |
| Cancelled (before finalize) | Reopen | `set --unset status` | Draft | None |
| Fixed | Record a review | `review` | Fixed | None |
| Fixed | Cancel | `set --set status=deprecated` | Cancelled (after finalize) | The old document it replaced does not come back into effect |
| Fixed, cancelled (after finalize) | Take back the finalize | `revoke` | Revoked | The old document it replaced is fixed again. One a person had cancelled is cancelled again |
| Retired with what it amends | Cancel | `set --set status=deprecated` | Cancelled (after finalize) | None |
| Superseded, revoked | None | No command changes the state | None | None |

- Neither the body nor the title of a fixed document changes, not even a typo
- Finalizing removes a `status: draft` left in the document ([ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md))
- A document not reviewed against a change in its dependencies, and one whose `resource` file cannot be checked against its record, cannot be finalized (ADR-151)
- A rejected decision is fixed with `finalize` too. Its `supersedes` and `amends` have no effect
- In any retired state of a document, those that amend it with `amends` become "retired with what it amends"
- `supersedes` can name several documents, but only one version. `amends` can name only one
- The transitions are the same between versions and between documents that are not versions. Only documents that are not versions become "retired with what it amends"
- A document that also names in `amends` what it replaces would be retired itself. The `finalize` of a document that would not become fixed, like this one, is refused
- `revoke` is refused while a document in effect amends it, or when the next version was finalized after it was cancelled. Revoke the later document first
- A revoked document cannot be made a draft again. To decide again, make a new document

### Decisions that compete

When two people change documents separately and their results are put together, the documents may end up in one of these states. One person's work does not lead to them, since the commands that write refuse a new conflict.

- Two or more documents in effect replace the same document
- Another document replaces a revoked document

`validate` shows this as the error `competing-decisions`. Adaptrace neither decides which decision to keep nor recommends one. `show` lists, for each decision, the record of the agreement and the commands that keep it. A person in a position to decide chooses, and revokes the decisions not kept with `revoke` (ADR-151).

## Use cases

Typical use cases, as the order of the commands. `tests/model/usecases.test.ts` checks that they can be run in this order, and that every command that changes a state is used in one of them.

### Use cases of documents kept up to date

| # | Use case | Order | State at the end |
| --- | --- | --- | --- |
| 1 | Register a requirement and approve it | `new` → `set --unset status` | Requirement: updating |
| 2 | Approve a change request and apply it to a requirement | `new` for the change request → `decide` → `link`, edit and `review` the requirement → `review` its dependents | All updating |
| 3 | Reject a change request | `decide` → cancel the item proposed | Change request: updating, item: cancelled |
| 4 | Put off a proposed item and agree on a version first | Cancel the item → `snapshot` → `finalize` → reopen the item | Item: draft, version: fixed |
| 5 | Stop work and take it up again later | Cancel the task → reopen it | Task: updating |
| 6 | Split a requirement | Edit the original → `new` for the added ones → `link` and `review` the dependents | All updating |

### Use cases of versions and memoranda

| # | Use case | Order | State at the end |
| --- | --- | --- | --- |
| 7 | Correct a version as pointed out, and agree on it | `snapshot` → edit the items → `snapshot` → `finalize` | Version: fixed |
| 8 | Agree on the next version | Edit the items → `snapshot` → `finalize` | v1: superseded, v2: fixed |
| 9 | Amend a part with a memorandum, and take it into the next version | Edit the items → `finalize` the memorandum → `snapshot` → `finalize` | v1: superseded, memorandum: retired with what it amends, v2: fixed |
| 10 | Exchange a memorandum | `finalize` the new memorandum → cancel the old one | Old memorandum: cancelled (after finalize), new memorandum: fixed |
| 11 | Take back a version finalized by mistake | `revoke` v2 | v1: fixed, v2: revoked |
| 12 | Cancelled by mistake when it was to be revoked | Cancel v2 → `revoke` | v1: fixed, v2: revoked |
| 13 | End a contract | Cancel v1 | v1: cancelled (after finalize) |
| 14 | Stop the draft of a version and go on later | Cancel → reopen → `finalize` | Version: fixed |
| 22 | Clear up a memorandum lost in a merge | Cancel the memorandum | Memorandum: cancelled (after finalize) |

### Use cases of decisions and minutes

| # | Use case | Order | State at the end |
| --- | --- | --- | --- |
| 15 | Keep the minutes, and decide on the basis of them | `new --finalize` for the minutes → `finalize` the decision | Both fixed |
| 16 | Replace a decision with a new one | `finalize` the new decision → `review` the dependents | Old decision: superseded, new decision: fixed |
| 17 | Reject a proposal | `finalize` as rejected | Rejected decision: fixed, original decision: fixed |
| 18 | Amend a part of a decision | `finalize` the decision that amends it | Both fixed |
| 19 | Withdraw a proposal and propose it again | Cancel → reopen → `finalize` | Decision: fixed |
| 20 | A decision is no longer needed | Cancel | Decision: cancelled (after finalize) |
| 21 | Take back a decision finalized by mistake | `revoke`. The same if it was cancelled first | Original decision: fixed, mistaken decision: revoked |
