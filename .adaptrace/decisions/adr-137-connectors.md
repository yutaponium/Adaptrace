---
type: Decision
title: ほかの水準の文書とは、正本と履歴の扱いを決めたコネクタでつなぐ
decision_state: accepted
depends_on:
  - /decisions/adr-002-backlog-md-format-only.md
  - /decisions/adr-008-okf-alignment.md
  - /decisions/adr-011-backlog-sync.md
  - /decisions/adr-022-resource-freshness.md
  - /decisions/adr-133-unrecorded-files.md
  - /decisions/adr-136-records-and-analysis.md
  - /decisions/adr-134-document-lifecycle.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:06Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:06Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:06Z }
content_sha256: { frontmatter: "v2:9ecb1bd17863c3fff2bd450fd0e519d6fc67df1cce1814b29706d7a157842f7d", body: "v2:7cd98bccb052bb90314de60df339c8bde79ea5c1f3ef0a1cefefd6e2dc6cf3b7" }
dependency_versions:
  /decisions/adr-002-backlog-md-format-only.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-011-backlog-sync.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-022-resource-freshness.md: { by: claude-code/opus-5.5, at: 2026-11-25T22:00:00+09:00, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-133-unrecorded-files.md: { by: claude-code/claude-opus-5-5, at: 2026-12-19T20:11:37Z, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 9ecb1bd1/7cd98bcc }
  /decisions/adr-136-records-and-analysis.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z, of: 9ecb1bd1/7cd98bcc }
---

# ADR-137: ほかの水準の文書とは、正本と履歴の扱いを決めたコネクタでつなぐ

## 状況

- SDDのspec、課題管理のタスク、証跡のディレクトリは、ほかのツールが作り、更新する。Adaptraceは、要件や決定との関係を管理したい
- `resource` はファイル1つを指す。ディレクトリを指すと、常に「存在しない」と警告され、中身が変わっても区別できない
- Backlog.mdとの `sync` は、状態を双方向に変換する。Backlog.md 2.0（2026-12-19）は、状態の変化を `workflow_history` に記録する。2.0の形式を模したファイルを、v3.3.0で試した結果は次のとおり（実物の2.0では未確認）
  - 履歴だけが増えても、変更とみなす。履歴の全体を `backlog.fields` に写す
  - 状態を書き出すと、`status` だけが変わる。`workflow_history` と `field_updated_at` は古いまま残る
- 記録のないファイルの一覧は、`unrecorded` として実装済みである（ADR-133）

## 決定

### 1. Adaptraceはプロジェクトの水準の文書に集中する

- 要件、決定、変更要求、契約、承認などを扱う。ほかの水準の文書とは、コネクタだけが接する
- 接続先のファイルに、フロントマターを書かない
- プロジェクトの文書のファイルは、コネクタではなく、今の `resource`、`sources`、`unrecorded` で扱う

### 2. コネクタごとに、次の4つを仕様で定める

1. 項目ごとの正本
2. 取り込みと書き出しの向き
3. 履歴の引き継ぎ方と、分からない情報の示し方
4. 対応する接続先の版

### 3. コマンドとキー

- コマンドは `adaptrace connect <コネクタ> <操作>` とする
- コネクタごとに、専用のキーを持つ。依存関係のキーではなく、記録のキーとする

| コネクタ | キー | 扱うもの | 時期 |
| --- | --- | --- | --- |
| `backlog-md` | `backlog_md` | Backlog.mdのタスク。今の `sync` を移す | v4.0 |
| `sdd` | `spec` | SDDのツールが作るspecのディレクトリ。`{ tool, path, files }` | 次に作る |
| `evidence` | `evidence` | テスト結果などの証跡のディレクトリ。`{ path, files }` | 次に作る |
| `nulab-backlog` | `nulab_backlog` | ヌーラボのBacklogの課題 | 必要になってから |

- ディレクトリを指すコネクタは、ファイルごとのSHA-256を `files` に記録する。追加、削除、変更されたファイルを示す
- specの変更は、見直しの対象として `stale` に出す。証跡は固定した文書なので、変更は `validate` の警告にする（ADR-134）

### 4. Backlog.mdのコネクタ

`sync` は、このコネクタの同期の操作とする。項目ごとの扱いは、次のとおり。

| 項目 | 正本 | 向き |
| --- | --- | --- |
| `work_state` | Backlog.md | 取り込みだけ |
| `work_events` のうち、状態の変化 | Backlog.mdの `workflow_history` | 取り込みだけ |
| 題、本文、タグ、タスク間の依存関係 | 決めない | 双方向（今と同じ） |
| 要件や決定への依存関係 | Adaptrace | 書き出さない（今と同じ） |

- 接続したタスクでは、`set` による `work_state` の変更を断り、下の `set` の操作を案内する。接続していないタスクは、これまでどおり変えられる
- 新しいタスクを書き出すときだけ、`work_state` を最初の状態として書く
- `workflow_history` の `at`、`from`、`status` を、`state_changed` として取り込む。`via: backlog_md` を付ける。同じ変化は、2回取り込まない。`workflow_history` の最初の項目が、接続する前の `work_state` と同じなら、取り込まない
- 変えた人は記録されていないので、`by` を書かない。推測もしない
- 履歴にない変化（手での編集、1.xのタスク）は、同期した日時で記録し、`detected: true` を付ける。作業期間の計算では、「この日時までに変わった」とだけ扱う
- `workflow_history` と `field_updated_at` は、変更の判定に使わず、文書にも写さない。Backlog.mdのファイルにあるものは、そのまま残す
- 移行の前に、Backlog.mdとの差分を0件にする。残っていれば `migrate` が断る。`backlog.sync` は、状態と履歴を除いて計算し直す

### 5. Backlog.mdの状態を、Adaptraceから変える

```bash
adaptrace connect backlog-md set tasks/login.md --work-state done --by human:sato           # 実行するコマンドを示す
adaptrace connect backlog-md set tasks/login.md --work-state done --by human:sato --write   # 実行して取り込む
```

- ファイルを直接書き換えず、利用者の環境にあるBacklog.mdのCLI（`backlog task edit <ID> -s <状態>`）を呼び出す
- `work_state` は、`config.yml` の `statuses` にある名前に変換して渡す。対応する状態がなければ断る
- 成功したら、ファイルを読み直して状態を確認し、そのタスクだけを取り込む。このときは、`--by` で渡した人を `work_events` に記録する
- Backlog.mdが断ったら、その理由を示し、Adaptraceの文書は変えない。受け入れ基準が残っているタスクの完了などが当たる
- CLIがなければ断り、実行するコマンドを示す。取り込みには、CLIは要らない
- 値は、シェルを通さずに引数として渡す
- MCPは実行せず、このコマンドを提案するだけにする

### 6. コネクタはネットワークに接続しない

- 外部のサービスとは、書き出したファイルを入力にする。APIの呼び出しは、利用者のスクリプトかエージェントが行う。CLIは、APIキーなどの秘密を持たない
- 5で呼び出すBacklog.mdは、設定によってリモートのブランチを読むことがある。これは、利用者のBacklog.mdの設定に従う

### 7. 証跡を取り直したとき

- 証跡は固定した文書なので、取り直したときは新しい文書を作る
- 同じ対象のやり直しなら、新しい証跡の下書きに `supersedes` で前の証跡を書き、`finalize` で置き換える。別の時点の記録として要るなら、両方を残す。どちらにするかは人が決める

## 理由

- 項目ごとに正本を1つにすると、衝突と、履歴の欠けた書き出しが起きない。固定と更新中を分けるモデルの「ほかのツールの文書は、元のツールが正本」とも一致する
- 接続先のCLIを呼ぶと、履歴、更新日時、完了の条件の確認が、接続先の決まりどおりに行われる。内部の形式をまねずに済む
- 呼び出しは任意の操作である。Backlog.mdのコードに依存しない決定（ADR-002、ADR-011）は保たれる
- 専用のキーにすると、文書を読むだけで、何とどうつながっているかが分かる
- OKF 0.2は、独自のキーを加えることを認めている（4.1節）。名前の決まりはない。ディレクトリやspecを指す標準のキーもない（2026-12-22に原文で確認）

## 採らなかった案

- 状態を双方向に変換し続ける：2.0では、履歴のない状態の変更を作る
- 状態を書き出すときに、`workflow_history` も書き足す：Backlog.mdの内部の形式をまねることになり、変更に弱い。完了の条件の確認も通らない
- 接続先のファイルに、フロントマターを書く：ツールが作り直すと消える。利用者のファイルを書き換えることになる
- プロジェクトの文書のファイルも、`files` コネクタで扱う：`resource` と `unrecorded` で足りる
- `resource` をディレクトリにも使えるようにする：扱いがコネクタごとに違う

## 影響

- `sync` の移動と、`backlog` から `backlog_md` への改名は、互換性を崩す。v4.0で行い、`migrate` でキーを書き換える
- PMは、接続したタスクを `set` で完了にできなくなる。skill `adaptrace-minutes`、`adaptrace-weekly`、`adaptrace-milestone`、`adaptrace-sync` を合わせて変更する
- 作業の報告のコネクタ（`worklog`）と、バンドルをまたぐ依存関係は、今後の別のADRで決める

## 実装のときに確認すること

- 実物のBacklog.md 2.0で、書き出したタスクに履歴を書き始める時点と、`workflow_history` の形と、履歴が古いまま残ったときの状態の判定を確認する。今の `sync` への修正が必要かも、その結果で決める
- `backlog task edit` の書式は、v2.0.5の文書で確認した。1.57.4でも同じかを確認し、対応する版を決める
- specの探し方や、要件番号との対応など、SDDのコネクタの細部
