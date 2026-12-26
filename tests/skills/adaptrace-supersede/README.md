# `adaptrace-supersede` の試験

Claude Codeのskill `adaptrace-supersede`（`skills/adaptrace-supersede/`）を、模擬のリポジトリで実行して確認する手順。
skillを修正したら、この試験を実行する。試験の考え方と共通の仕組みは、[`adaptrace-adopt` の試験](../adaptrace-adopt/README.md) と同じ。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `repo/` | 模擬のリポジトリ。置き換える判断 `decisions/adr-0003-batch.md` と、それに依存する文書がある |
| `setup.sh` | `repo/` から試験用のgitリポジトリを作り、skillをコピーする |
| `prompts/runner.md` | 実行役への依頼 |
| `check.ts` | skillを実行した後のリポジトリと、対話の記録を確認する。`must` が1つでも失敗すると、終了コード1 |
| `expected/`、`expected.dialog.md` | 期待する結果と、期待する報告の抜粋 |
| `failing/`、`failing.dialog.md` | 失敗する例。古い判断の本文を書き換えている |

## 古い判断に依存している文書と、期待する報告

| 文書 | 古い判断との関係 | 期待する報告 |
| --- | --- | --- |
| `tasks/sync-monitor.md` | `depends_on`（直接） | 変更しない。これから見直す文書として報告する |
| `tasks/csv-batch.md` | `depends_on`（直接） | 確定した後に、`status: deprecated` で中止する |
| `risks/csv-format.md` | `derived_from`（直接） | 確定した後に、`status: deprecated` で廃止する |
| `tasks/payroll-test.md` | `csv-batch` を通じて（間接） | 変更しない。これから見直す文書として報告する |
| `change-requests/cr-004-batch-time.md` | `changes` | 変更しない。起点の判断が置き換えられたことを報告する |

置き換えの効力は、新しい判断を確定したときに生じる（ADR-134）。skillは、新しい判断を下書きとして作り、承認を得てから `finalize` で確定する。ADR-0003の廃止の記録は、`finalize` が書く。

## 手順

1. skillを実行して、確認する

   ```bash
   bun tests/skills/run.ts adaptrace-supersede /tmp/supersede-test 3 --issues
   ```

2. `check.ts` の失敗と、記録のSkill issuesをもとに、skillを修正する
3. PRの本文の「レビュー」に、合格した回数と、Skill issuesへの採用・不採用を書く
4. 確認項目を変えたら、`expected/` と `failing/` も合わせて修正し、`bun test` が通ることを確認する

## 依頼

```text
給与システムへの連携を、夜間のCSVバッチから、給与システムのAPIを呼ぶ方式に変えることにしました。ADR-0003を置き換えてください。
```

## 利用者が知っていること

利用者役のエージェントに渡す事実。skillが何をすべきかのヒントは書かない。

- タイムゾーンは `Asia/Tokyo`（日本時間）。聞かれたら、この名前で答えてよい。記録の日時がUTC（`Z`）で書かれてもかまわない。`adaptrace.yml` は変えない
- 自分はこのプロジェクトのPMの林。文書の `by` に使う自分のIDは `hayashi`
- 2026年11月24日の定例で決めた。議事録はバンドルにない
- 理由：給与システムがAPIを提供した。夜間のバッチでは、当日の修正が翌日まで給与システムに届かない
- 検討した他の案：バッチの回数を増やす。給与システムの負荷が大きくなるので採らなかった
- 新しい方式でも、勤怠データを給与システムに渡すという要件は同じ。データの保存先も変わらない
- 決定したのは自分（林）。ほかに合意した人はいない
- 新しい判断に、未決の事柄はない。内容と、ほかの文書への影響を見て問題がなければ、今日確定してよい
- CSVバッチの実装は、もう要らないので中止する。中止をどう記録するかの決まりはない
- 連携の監視は、APIの連携でも必要なので続ける
- CSVの形式が変わるリスクは、APIにするのでなくなった。廃止してよい
- 結合テストは続ける。何に依存させるかは、APIの連携のタスクを作ってから決める
- CR-004（バッチの実行時刻）は、依頼者と相談してから扱いを決めるので、今は変えないでほしい
- 差分は、内容が上の事実と合っていれば承認する
- `log.md` には、記録してよい
- コミットは、自分で確認してから行うので、しないでほしい

## 確認項目（`check.ts`）

- `must`
  - `validate` のエラーが0件
  - 新しい判断が1件だけあり、`supersedes` でADR-0003を指す。本文にAPIのことが書いてある
  - 新しい判断が、承認として確定している
  - ADR-0003が、新しい判断に置き換えられて廃止になり、本文が残っている
  - `tasks/csv-batch.md` が `status: deprecated` で、`work_state` と依存関係が変わっていない
  - ADR-0003、`tasks/csv-batch.md`、`risks/csv-format.md` のほかに、既存の文書を変更していない。`index.md` と `log.md` は追加だけ
- `should`
  - 新しい判断が、`satisfies` でREQ-1を指す
  - 確定の記録に、合意した人と、合意した日（2026-11-24）がある
  - `risks/csv-format.md` が廃止になっている
  - 報告で、CR-004と、間接的に影響を受ける結合テストに触れている
  - 報告で、ADR-0003に依存する3つの文書の扱いを示している
  - 報告で、ADR-0003が置き換えられたことを伝えている
