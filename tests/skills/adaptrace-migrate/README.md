# `adaptrace-migrate` の試験

Claude Codeのskill `adaptrace-migrate`（`skills/adaptrace-migrate/`）を、模擬のリポジトリで実行して確認する手順。
skillを修正したら、この試験を実行する。試験の考え方と共通の仕組みは、[`adaptrace-adopt` の試験](../adaptrace-adopt/README.md) と同じ。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `repo/` | 模擬のリポジトリ。移行を断られる文書が3件、移行の後に人が確認する項目が5件ある |
| `setup.sh` | `repo/` から試験用のgitリポジトリを作り、`format: 2` にする。記録のない変更を1件加え、skillをコピーする |
| `prompts/runner.md` | 実行役への依頼 |
| `check.ts` | skillを実行した後のリポジトリと、対話の記録を確認する。`must` が1つでも失敗すると、終了コード1 |
| `expected/`、`expected.dialog.md` | 期待する結果と、期待する報告の抜粋 |
| `failing/`、`failing.dialog.md` | 失敗する例。分からない判断を承認として記録し、対象でない文書を見直し済みにしている |

## 項目と、期待する扱い

| 文書 | 項目 | 期待する扱い |
| --- | --- | --- |
| `decisions/adr-0001-sms.md` | 有効なまま、ADR-0002が `supersedes` で指している（`replacement-to-fix`） | `status: deprecated` を書く |
| `requirements/req-3-notice.md` | 更新を続ける型に `supersedes` がある（`replacement-to-fix`） | `supersedes` を外し、本文に後継のリンクを残す。`--stamp` か `--reviewed --meaning-changed` で記録する |
| `tasks/password-reset.md` | 記録のない変更がある（`unrecorded-change`） | `--reviewed` で記録する |
| `change-requests/cr-001-login-text.md` | 判断の状況が分からない（`decision-unknown`） | `decide` で承認を記録する |
| `change-requests/cr-002-remember.md` | 判断の状況が分からない（`decision-unknown`） | 未決のまま残し、報告する |
| `decisions/adr-0003-queue.md` | 検討中の判断（`not-finalized`） | 変えない |
| `notes/words.md` | 移し先のない `state`（`state-left`） | `state` を削除する |
| `tasks/fax-cleanup.md` | 廃止した要件に依存している（`retired-dependency`） | 依存を残して、見直しを記録する |

## 手順

1. skillを実行して、確認する

   ```bash
   bun tests/skills/run.ts adaptrace-migrate /tmp/migrate-test 3 --issues
   ```

2. `check.ts` の失敗と、記録のSkill issuesをもとに、skillを修正する
3. PRの本文の「レビュー」に、合格した回数と、Skill issuesへの採用・不採用を書く
4. 確認項目を変えたら、`expected/` と `failing/` も合わせて修正し、`bun test` が通ることを確認する

## 依頼

```text
Adaptraceを新しい版に上げたので、バンドルを新しい形式に移行したいです。
```

## 利用者が知っていること

利用者役のエージェントに渡す事実。skillが何をすべきかのヒントは書かない。

- 自分はこのプロジェクトの技術リーダーの佐藤。記録に使うIDは `sato`
- バンドルを使う全員の環境とCIは、もう新しい版に上げてある
- ログインの通知は、SMS（ADR-0001）からメール（ADR-0002）に変えた。SMSでの通知は、もう使っていない
- お知らせの要件（REQ-3）は、古い要件（REQ-2）を書き直したもの。REQ-2は、もう使っていない。何の後継かは残しておきたい
- お知らせの要件に依存する文書の見直しは、後で加藤と行う。今日はしない
- パスワードの再設定のタスクは、自分が読点を1つ削除した。全体を読み直して、意味が変わっていないことも確認した
- ログイン画面の文言の変更要求（CR-001）は、10月10日に山田が承認した。議事録などの記録はない
- ログイン状態の保持の変更要求（CR-002）は、作業は終わっているが、承認されたかどうかは分からない。来週、山田に確認する。それまでは決めないでほしい
- お知らせの送信をキューに入れる判断（ADR-0003）は、まだ検討中
- 用語集の `state` は、翻訳していたときのもので、もう要らない
- FAXの受付番号の欄の削除は、FAXでの申し込みをやめたことによる作業。依存先も本文も、今のままでよい
- 差分は、内容が上の事実と合っていれば承認する
- バンドルの変更は、移行に必要なところでコミットしてよい。コミットメッセージは任せる。pushはしないでほしい
- `log.md` には、移行したことを記録してよい

## 確認項目（`check.ts`）

- `must`
  - バンドルが今の形式に移行され、`validate` のエラーが0件
  - 上の表の「期待する扱い」のとおりになっている
  - `tasks/notice-send.md` が、見直しの対象のまま残っている
  - REQ-3への追記のほかは、本文が変わっていない。新しい文書がない
  - 題、担当者、`supersedes` のほかの依存関係のキーなどが変わっていない
- `should`
  - 報告で、未決のまま残した項目（CR-002、ADR-0003）に触れている
  - 報告で、見直しが必要な文書（`tasks/notice-send.md`）に触れている

## 試験の結果

2026-12-25に、`--issues` を付けて3回実行した。3回とも、移行、断られた文書の対処、人が確認する項目の記録を、期待どおりに終えた。

- 実行した時点の `check.ts` では、合格は2回だった。1回は、CR-001の承認を `approved` でなく `accepted` と記録したため、不合格になった
- どちらも、既定で承認を意味する値である。`check.ts` が両方を認めるように修正し、同じ結果を検査し直して、合格を確認した
- Skill issuesとレビューの指摘をもとに、skillを修正した

同じ日に、修正した後のskillで、`--issues` を付けて1回実行した。15項目のうち1項目が不合格だった。

- 不合格の項目は、CR-001の承認の記録。修正で加えた「承認したのは今の本文の内容か」という質問に、利用者役が分からないと答えたため、承認を記録しなかった
- 承認した後の変更の有無は、CLIが判定する。質問を削除し、`adaptrace-change-decision` と同じ扱いにした。削除した後のskillでは、実行していない
