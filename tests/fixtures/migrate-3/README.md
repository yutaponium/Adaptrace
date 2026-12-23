# `format: 3`への移行のテストデータ

`ok/` は、`format: 2` のバンドルです。移行を断る条件に当てはまる文書はありません。`ok.before.json` は、移行の前に `stale`、`impact`、`progress` が示した結果です。移行の後の結果と比べ、見直しの対象が変わらないことを確認します。

`refused/` は、移行を断るバンドルです。断る条件ごとに1つあります。

どのバンドルも、`format: 3` に書き換えません。

## `ok/` の文書

| 文書 | 場面 |
| --- | --- |
| `tasks/login.md` | 依存先を見直し済み |
| `tasks/notify.md` | 依存先の版が、見直したときと違う |
| `tasks/template.md` | 依存先の項目がない。`state` は独自の値 |
| `tasks/form.md` | 項目を、別の内容のときに書いた |
| `tasks/release.md` | 見直しの済んでいない作業に依存している |
| `tasks/fax.md`、`requirements/fax.md` | 人が中止した文書と、それに依存する文書 |
| `tasks/sms.md` | 置き換え済みの決定に依存し、項目は前の版 |
| `decisions/mail.md`、`decisions/sms.md` | 置き換えた決定と、置き換え済みの決定 |
| `decisions/push.md`、`decisions/queue.md` | 却下した決定と、未決の決定 |
| `requirements/draft.md` | 承認していない要件 |
| `issues/bounce.md` | `state` のある `Issue` |
| `notes/words.md` | `state` の移し先がない型 |
| `change-requests/cr-1.md` | 承認した変更要求 |
| `change-requests/cr-2.md` | 完了したが、判断の状況が分からない変更要求 |
| `tasks/memo.md` | 記録のない文書 |

## `refused/` のバンドル

| バンドル | 断る条件 |
| --- | --- |
| `old-in-effect/` | 置き換えられた文書が、廃止されていない |
| `new-undecided/` | 置き換えた文書が未決で、置き換えられた文書が廃止されている |
| `new-rejected/` | 置き換えた文書が却下で、置き換えられた文書が廃止されている |
| `old-undecided/` | 置き換えられた文書が、確定済みとみなせない |
| `kept-up-to-date/` | 更新を続ける型の文書が、`supersedes` を持つ |
| `two-replacements/` | 2つの文書が、同じ文書を置き換えている |
| `unrecorded-change/` | 記録の後に、内容が変わった |
| `record-without-hash/` | 記録に `content_sha256` がない |
| `two-states/` | `state` と、移し先の `work_state` がある |
| `later-key/` | `format: 3` のキー `finalized` がある |
| `unreadable/` | フロントマターを読めない |
| `unsafe-edit/` | `state` が引用符付きで、安全に書き換えられない |

## `ok.before.json` の作り方

保存した結果は、`format: 2` で判定する実装の出力です。移行の実装の誤りを見逃さないよう、変更した後の実装では作り直しません。`ok/` を変更したときだけ、`format: 2` の最後の実装で作り直します。

```bash
git worktree add ../adaptrace-format2 efd1e23d
(cd ../adaptrace-format2 && bun install --frozen-lockfile)
bun tests/fixtures/migrate-3/save.ts ../adaptrace-format2
git worktree remove ../adaptrace-format2
```
