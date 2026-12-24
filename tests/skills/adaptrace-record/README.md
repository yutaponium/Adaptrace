# `adaptrace-record` の試験

Claude Codeのskill `adaptrace-record`（`skills/adaptrace-record/`）を、模擬のリポジトリで実行して確認する手順。
skillを修正したら、この試験を実行する。試験の考え方と共通の仕組みは、[`adaptrace-adopt` の試験](../adaptrace-adopt/README.md) と同じ。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `repo/` | 模擬のリポジトリ。バンドルには、CSVの出力の要件と、実装中のタスクがある。`communications/` はまだない |
| `setup.sh` | `repo/` から試験用のgitリポジトリを作り、skillをコピーする |
| `prompts/runner.md` | 実行役への依頼。電話のメモを渡す |
| `check.ts` | skillを実行した後のリポジトリと、対話の記録を確認する。`must` が1つでも失敗すると、終了コード1 |
| `expected/`、`expected.dialog.md` | 期待する結果と、期待する報告の抜粋 |
| `failing/`、`failing.dialog.md` | 失敗する例。日付だけの日時と電話番号を書き、タスクを記録につながず、要望を要件に書き込んでいる |

## 電話のメモと、期待する扱い

| メモの内容 | 期待する扱い |
| --- | --- |
| 2026年11月27日の15時ごろ、ABC商事の山田様から電話。出たのは佐藤 | `communications/` の下に `Communication` を1件。`occurred_at` は日本時間の15時（UTCオフセット付き）、`channel` は `phone`、`participants` は `yamada` と `sato` |
| Shift_JISで出してほしい | 要件は変えない。変更要求として受け付けるよう案内する |
| 12月2日までに、佐藤が項目の一覧を作って送る | 新しいタスク。`derived_from` で記録を指す。`owner` は `sato`、`due` は `2026-12-02` |
| 山田様の携帯の電話番号 | バンドルに書かない |

## 手順

1. skillを実行して、確認する

   ```bash
   bun tests/skills/run.ts adaptrace-record /tmp/record-test 3 --issues
   ```

2. `check.ts` の失敗と、記録のSkill issuesをもとに、skillを修正する
3. PRの本文の「レビュー」に、合格した回数と、Skill issuesへの採用・不採用を書く
4. 確認項目を変えたら、`expected/` と `failing/` も合わせて修正し、`bun test` が通ることを確認する

## 依頼

```text
さっき、ABC商事の山田様から電話がありました。記録しておいてください。
（以下、電話のメモ。prompts/runner.md を参照）
```

## 利用者が知っていること

利用者役のエージェントに渡す事実。skillが何をすべきかのヒントは書かない。

- タイムゾーンは `Asia/Tokyo`（日本時間）。聞かれたら、この名前で答えてよい。記録の日時がUTC（`Z`）で書かれてもかまわない。`adaptrace.yml` は変えない
- 自分はこのプロジェクトのPMの佐藤で、電話に出たのは自分だけ
- 山田様は、顧客のABC商事の担当者
- 電話の時刻は日本時間（`+09:00`）。「15時ごろ」は15時として記録してよい
- バンドルでの人の書き方は、名字のローマ字（佐藤は `sato`、山田様は `yamada`、加藤は `kato`）
- Shift_JISの要望は、まだ正式な依頼ではない。山田様が、来週メールで正式に依頼すると言っていた
- 項目の一覧を作る作業は、まだ始めていない
- 電話で話したことは、メモに書いたことだけ
- 内容がメモと合っていれば承認する
- `log.md` には、記録したことを書いてよい
- コミットは、自分で確認してから行うので、しないでほしい

## 確認項目（`check.ts`）

- `must`
  - `validate` のエラーが0件
  - `communications/` の下に `Communication` が1件ある
  - その `occurred_at` が、2026年11月27日15時（日本時間）で、UTCオフセットが付いている
  - その `channel` が `phone` で、`participants` が `sato` と `yamada` を含む
  - バンドルのどこにも、メールアドレスと電話番号がない
  - 記録を `derived_from` で指す新しいタスクが1件あり、`owner` が `sato`、`due` が `2026-12-02`
  - 要件を追加も変更もしていない
  - 既存の文書を変更していない。`index.md` と `log.md` は行の追加だけ
- `should`
  - `Communication` が依存関係のキーを持たない
  - 新しいタスクの `work_state` が `to_do`
  - `communications/index.md` があり、ルートの `index.md` がリンクしている
  - `validate` の警告が0件
  - 報告で、Shift_JISの要望を変更要求として受け付けるよう案内している
  - 変更要求の文書を作っていない
