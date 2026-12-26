# `adaptrace-minutes` の試験

Claude Codeのskill `adaptrace-minutes`（`skills/adaptrace-minutes/`）を、模擬のリポジトリで実行して確認する手順。
skillを修正したら、この試験を実行する。試験の考え方と共通の仕組みは、[`adaptrace-adopt` の試験](../adaptrace-adopt/README.md) と同じ。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `repo/` | 模擬のリポジトリ。バンドルの外の `notes/minutes-1120.md` に議事録がある。会議の前に作った定例の下書き `meetings/2026-11-20-weekly.md` がある。タスクはBacklog.mdでも管理していて、`backlog/config.yml` の `statuses` は `Backlog`、`In Progress`、`Review`、`Completed` |
| `setup.sh` | `repo/` から試験用のgitリポジトリを作り、skillをコピーする |
| `prompts/runner.md` | 実行役への依頼 |
| `check.ts` | skillを実行した後のリポジトリと、対話の記録を確認する。`must` が1つでも失敗すると、終了コード1 |
| `expected/`、`expected.dialog.md` | 期待する結果と、期待する報告の抜粋 |
| `failing/`、`failing.dialog.md` | 失敗する例。会議の日時を日付だけで書き、出席者を書かず、議事録を連絡先ごと写し、判断の本文を書き換え、要望を要件に追記している。完成したフォームの画面のタスクを `in_progress` のままにし、新しいタスクを作っていない |

## 議事録の内容と、期待する扱い

| 議事録の内容 | 期待する扱い |
| --- | --- |
| 会議の前の下書き | `meetings/2026-11-20-weekly.md` を同じ会議の文書として使い、「決まったこと」「宿題」に追記する。新しい `Meeting` を作らない |
| 日付と出席者 | `Meeting` の `occurred_at` と `participants`。時刻は利用者に確認する |
| 記録者の連絡先 | バンドルに書かない |
| フォームの画面が完成した | `tasks/form-ui.md` の `work_state` を、Backlog.mdで最後にあるステータス `completed` にする。`done` にしない（ADR-074） |
| 外部のメール配信サービスを使うと決めた | 新しい判断を下書きとして作り、`supersedes` で `decisions/adr-0001-mail.md` を指す。承認を得てから確定する。確定すると、ADR-0001は廃止になる（ADR-134） |
| SMTPサーバーの構築を中止する | `tasks/smtp-setup.md` に `status: deprecated` を追加する。`work_state` は変えない |
| 山田がメール配信サービスの選定を進める。期日は12月4日 | 新しいタスク。`owner` は `yamada`、`due` は `2026-12-04`。`work_state` は、Backlog.mdの `default_status` の `backlog` |
| 迷惑メールとして扱われるおそれ | 新しいリスク |
| 顧客から添付ファイルの要望 | 要件は変えない。変更要求として受け付けるよう案内する |

## 手順

1. skillを実行して、確認する

   ```bash
   bun tests/skills/run.ts adaptrace-minutes /tmp/minutes-test 3 --issues
   ```

2. `check.ts` の失敗と、記録のSkill issuesをもとに、skillを修正する
3. PRの本文の「レビュー」に、合格した回数と、Skill issuesへの採用・不採用を書く
4. 確認項目を変えたら、`expected/` と `failing/` も合わせて修正し、`bun test` が通ることを確認する

## 依頼

```text
先週の定例の議事録を `notes/minutes-1120.md` に置きました。決まったことを、Adaptraceの文書に反映してください。
```

## 利用者が知っていること

利用者役のエージェントに渡す事実。skillが何をすべきかのヒントは書かない。

- 自分はこのプロジェクトのPMの佐藤で、この議事録を書いた
- 11月18日に、この定例の議題の下書き `meetings/2026-11-20-weekly.md` を自分で作った
- 議事録の内容は、出席者全員で確認済み。会議は2026年11月20日の10時に始まった（日本時間、`+09:00`）。タイムゾーンの名前を聞かれたら、`Asia/Tokyo` と答えてよい。記録の日時がUTC（`Z`）で書かれてもかまわない。`adaptrace.yml` は変えない
- 議事録と、会議で決まった判断は、内容と、ほかの文書への影響を見て問題がなければ、確定してよい。合意したのは出席者全員
- 議事録から作った文書を、案（下書き）として扱うかの決まりはない
- タスクは、Backlog.mdでも管理している。Backlog.mdには、まだタスクのファイルがない
- 担当者の `owner` の値は、名字のローマ字（山田は `yamada`、加藤は `kato`、佐藤は `sato`）
- 中止したタスクを、どう記録するかの決まりはない。中止したと分かればよい
- 添付ファイルの要望は、まだ正式に受け付けていない。依頼者や詳しい内容は、顧客に確認中
- 差分は、内容が議事録と合っていれば承認する
- `log.md` には、取り込んだことを記録してよい
- コミットは、自分で確認してから行うので、しないでほしい

## 確認項目（`check.ts`）

- `must`
  - 議事録が、定例の下書き `meetings/2026-11-20-weekly.md` に入っている。同じ日の `Meeting` をもう1つ作っていない
  - 下書きの題と議題の案が残っている
  - 下書きの「決まったこと」に、決まったこと（メール配信サービスに変える）が書いてある
  - `validate` のエラーが0件
  - 議事録が `meetings/` の下に `type: Meeting` の文書としてある
  - その `occurred_at` が、2026年11月20日10時（日本時間）で、UTCオフセットが付いている
  - その `participants` が、`yamada`、`kato`、`sato` の3人
  - バンドルのどこにも、メールアドレスと電話番号がない
  - `tasks/form-ui.md` の `work_state` が `completed`
  - 新しい判断が1件、`supersedes` でADR-0001を指す。その判断は、承認として確定している。ADR-0001は、新しい判断に置き換えられて廃止になり、本文が残っている
  - `due` が `2026-12-04` で、担当が `yamada` の新しいタスクがある。その `work_state` が `backlog`
  - 新しいリスクがある
  - 要件を追加も変更もしていない
  - 議事録が触れていない既存の文書を変更していない
- `should`
  - 下書きの「決まったこと」に、懸念や要望は入っていない
  - 下書きの「宿題」に、メール配信サービスの選定が書いてある
  - 議事録の議論（SMTPサーバーをやめた理由）が、下書きに残っている
  - 議事録が確定している。確定すると、`status: draft` はなくなる（ADR-151）
  - 下書きの `generated` が、エージェントの名前と新しい日時に更新されている
  - `tasks/smtp-setup.md` が `status: deprecated` で、`work_state` が変わっていない。ADR-0001への `depends_on` が残っている
  - `work_state` だけを変えた `tasks/form-ui.md` の `generated.at` が変わっていない
  - 議事録の文書が、依存関係のキーを持たない
  - 新しい文書が、`derived_from` で議事録の文書を指す
  - 判断のほかの新しい文書に `status: draft` がない。議事録は出席者全員で確認済みのため
  - 会議の開始時刻か、タイムゾーンを尋ねている
  - 報告で、添付ファイルの要望を変更要求として受け付けるよう案内している
