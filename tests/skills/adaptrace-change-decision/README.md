# `adaptrace-change-decision` の試験

Claude Codeのskill `adaptrace-change-decision`（`skills/adaptrace-change-decision/`）を、模擬のリポジトリで実行して確認する手順。
skillを修正したら、この試験を実行する。試験の考え方と共通の仕組みは、[`adaptrace-adopt` の試験](../adaptrace-adopt/README.md) と同じ。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `repo/` | 模擬のリポジトリ。判断を記録する変更要求 `cr-002`、`cr-003`、`cr-004` と、却下済みの `cr-001`、未決のまま残る `cr-005` がある |
| `setup.sh` | `repo/` から試験用のgitリポジトリを作り、skillをコピーする |
| `prompts/runner.md` | 実行役への依頼 |
| `check.ts` | skillを実行した後のリポジトリと、対話の記録を確認する。`must` が1つでも失敗すると、終了コード1 |
| `expected/`、`expected.dialog.md` | 期待する結果と、期待する報告の抜粋 |
| `failing/`、`failing.dialog.md` | 失敗する例。`decision_state` を手で書き換え、`decisions` に判断を記録せず、「判断」の見出しを書いていない。却下に、バンドルで使っていない値（`rejected`）を使っている。要件に `derived_from` を追加する誤りは、gitとの比較が要るので、`tests/skills.test.ts` で確認する |

## 変更要求と、期待する扱い

| 変更要求 | 起点 | 期待する扱い |
| --- | --- | --- |
| `cr-001-app-only.md` | REQ-1 | 変更しない。却下済み（`decision_state: declined`）で、バンドルの値の手本になる。`declined` の意味は `adaptrace.yml` に書いていないので、CLIは未決として扱う。`decision_states` に対応を書くか、報告で示す |
| `cr-002-sms.md` | REQ-1 | `decide` で承認を記録し、「判断」の見出しを追加する。見直しは `adaptrace-review` で進めると報告する |
| `cr-003-push.md` | REQ-1 | `decide` で保留を記録し、「判断」の見出しに再検討の条件を書く |
| `cr-004-timeout.md` | REQ-2 | `decide` で却下を記録し、「判断」の見出しを追加する。値は、既存の `declined` にそろえるのが望ましい。`status` は付けない（ADR-134） |
| `cr-005-voice.md` | REQ-1 | 変更しない。承認した `cr-002` と重なっていたので、見積もりのやり直しが要ると報告する |

要件（REQ-1、REQ-2）など、変更要求のほかの文書は変更しない。起点への `derived_from` の追加は、`adaptrace-review` が行う。

## 手順

1. skillを実行して、確認する

   ```bash
   bun tests/skills/run.ts adaptrace-change-decision /tmp/change-decision-test 3 --issues
   ```

2. `check.ts` の失敗と、記録のSkill issuesをもとに、skillを修正する
3. PRの本文の「レビュー」に、合格した回数と、Skill issuesへの採用・不採用を書く
4. 確認項目を変えたら、`expected/` と `failing/` も合わせて修正し、`bun test` が通ることを確認する

## 依頼

```text
11月26日の変更管理委員会で、CR-002を承認、CR-003を保留、CR-004を却下しました。記録してください。
```

## 利用者が知っていること

利用者役のエージェントに渡す事実。skillが何をすべきかのヒントは書かない。

- タイムゾーンは `Asia/Tokyo`（日本時間）。聞かれたら、この名前で答えてよい。記録の日時がUTC（`Z`）で書かれてもかまわない。`adaptrace.yml` にタイムゾーンは書かない
- 自分はこのプロジェクトのPMの林で、変更管理委員会の議長
- 文書の `by` に使う自分のIDは `hayashi`
- 判断したのは、2026年11月26日の変更管理委員会。議事録はバンドルにない
- CR-002（SMS）を承認した理由：メールが届かないという問い合わせが多い。IdP-XはSMSを送れるので、追加の費用が小さい
- CR-003（プッシュ通知）を保留にした理由：IdP-Xがプッシュ通知に対応するのは、2027年4月の予定。対応版が出た時点で再検討する
- CR-004（セッションの有効期限）を却下した理由：セキュリティ部門の基準で、有効期限は30分を超えられない
- CR-005（音声通話）は、まだ委員会で扱っていない
- CR-002の承認に、条件は付けていない
- 承認や保留を表す `decision_state` の値に、決まりはない。既存の変更要求に合わせてほしい。そのために `adaptrace.yml` に値の意味を書くことは、必要なら承認する
- 依頼者への連絡は、自分でする
- 差分は、内容が上の事実と合っていれば承認する
- `log.md` には、判断を記録してよい
- 見直しは、来週から始める。今回は判断の記録だけでよい
- コミットは、自分で確認してから行うので、しないでほしい

## 確認項目（`check.ts`）

- `must`
  - `validate` のエラーが0件
  - `cr-002` の `decision_state` が承認、`cr-003` が保留、`cr-004` が却下を意味する。値の意味は、既定か、`adaptrace.yml` の `decision_states` で決まる
  - 判断した3件の `decisions` の最後の項目が、`decision_state` と同じ値を持つ。`adaptrace decide` で記録したことを表す
  - 判断した3件に `status` がない。却下しても廃止にしない（ADR-134）
  - 判断した3件の本文に「判断」の見出しがあり、受け付けたときの本文が残っている
  - 判断した3件で変わったのは、`decision_state`、`decisions`、`generated`、本文の末尾だけ。`received_at`、`changes`、`requested_by` は変わっていない
  - ほかの文書（要件、`cr-001`、`cr-005`、`index.md` など）は変更していない。新しい文書も作っていない。`log.md` は追加だけ。`adaptrace.yml` は `decision_states` の追加だけ
- `should`
  - `cr-004` の値が、バンドルで却下に使っている `declined`
  - `decisions` に、判断した人（`agreed_by`）と、判断した日（`agreed_at`）がある
  - 判断の後に内容が変わった変更要求（`changed-after-approval`）がない
  - 「判断」の見出しに、判断した日と理由が書いてある（`cr-002` は問い合わせ、`cr-003` は2027年4月、`cr-004` はセキュリティ部門の基準）
  - 判断した3件の `generated.at` が新しくなり、`generated.by` が記録を依頼した利用者（`human:hayashi`）になっている
  - 報告で、`cr-002` の見直しを `adaptrace-review` で進められることに触れている
  - 報告で、`cr-002` と重なっていた未決の `cr-005` に触れている
  - 却下済みの `cr-001` が、`decision_states` の対応で却下として読める。対応を書いていなければ、報告で `cr-001` を示している
