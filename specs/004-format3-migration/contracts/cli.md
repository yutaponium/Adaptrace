# Contract: CLI

書いていないコマンドの引数と出力は変えない。どの書き込みも、`--write` がなければ示すだけである。

## `migrate`

```bash
adaptrace migrate [bundle] [--no-git] [--by <actor>] [--write]
adaptrace migrate <文書> --reviewed --by <actor> [--meaning-changed] [--keep-requests] [--ack <依存先>] [--write]
adaptrace migrate <文書>... --stamp --by <actor> [--write]
adaptrace migrate <文書>... --by <actor> [--write]
```

- `format` のないバンドルと `format: 1` は `format: 2` に、`format: 2` は `format: 3` に移す。続きがあれば、次に実行するコマンドを示す
- `--stamp` は、記録のない変更を `generated` に記録する。`format: 2` のバンドルと、`format: 3` に残る `v1` の文書で使える
- `--keep-requests` は `--reviewed` と使い、残っている見直しの依頼を残す
- 断る理由があれば、すべて示して終了コード1で終わる。人が確認する項目だけなら0で終わる
- `--format json` は、今の `documents`、`config`、`notes`、`remaining` に、`from`、`to`、`confirm`、`refused` を加える（[data-model.md](../data-model.md)）
- 書き込みに失敗したら、書いた文書と、元に戻す手順を示す。gitでは `git restore`、gitの外ではコピーからの復元を示す

## `decide`

```bash
adaptrace decide <変更要求> --decision-state <値> --by <actor> \
  [--agreed-by <名前>] [--agreed-at <日付か日時>] [--basis <文書>] [--at <日時>] [--expect-sha256 <値>] [--write]
```

- `--decision-state` と `--by` は必須とする。値は制限しない。承認、却下、保留のどれにも対応しない値では、未決として扱うことを警告する
- 前の判断と同じ値も受け付ける。変更の後に、もう一度承認を得る場合があるためである
- `--format json` は、`path`、`decision_state`、`decision`、`confirm`、`diff`、`newIssues`、`errors`、`written`、`writeError`、`readSha256` を返す

## `show`

```bash
adaptrace show <文書> [--format text|json]
```

- JSONは `path`、`frontmatter`、`content`、`outgoing`、`incoming`、`lifecycle`、`actions` を返す。MCPの `read_document` と同じ形である
- `lifecycle` は `phase`、`reason`、`class`、`version`、`replacedBy`、`amendedBy` を持つ。判定できないときは `problem` を持つ
- `actions` は、操作ごとの `verdict`、`conditions`、`refusal` を持つ。まだコマンドのない操作（`finalize`、`revoke`、`snapshot`、`move`）は、その操作を加える機能まで含めない

## 見直しの対象を示すコマンド（`stale`、`impact`、`progress`）

- 依存先ごとに、`since` と `to` を示す。`since` の値は `never`、`content`、`version`、`standing`、`amended`、`target` である。今の `dependency` は `version` に変わる
- 段階を判定できない文書と、`v1` のハッシュの文書は、`unknown` に理由とともに示す
- 廃止した文書への依存も比べる。廃止した文書そのものは、見直しの対象に示さない

## 状態を示すコマンド

- `list`：`--work-state` と `--decision-state` を加える。`--state` は使い方の誤りとし、2つを案内する。既定の列は `type`、`work_state`、`decision_state`、`owner`、`due`、`updated` とする
- `graph`、`board`、`coverage`、`estimate`、`conflicts`、`meeting`：JSONの `state` を、`work_state` と `decision_state` に分ける。対象の型に当てはまるキーだけを返す
- `list --status`：書かれた `status` の値で絞り込む今の動作を残す。既定で除く文書は、段階が廃止の文書とする

## `validate`

| 重大度 | コード | 条件 |
| --- | --- | --- |
| error | `invalid-finalized` | `finalized` の形が正しくない |
| error | `phase-unknown` | ほかの理由で段階を判定できない。写しのキーの誤りを含む |
| error | `target-not-finalized` | `finalized` のない文書を、`finalized` の `supersedes` か `amends` が指している |
| error | `invalid-replacement` | 更新を続ける型の文書が、`supersedes` か `amends` を持つか、指されている |
| error | `finalized-mismatch` | `finalized` の対象と、依存関係のキーが違う |
| warning | `copy-mismatch` | 写しが、正本から求めた値と違う |
| warning | `legacy-state` | `state` が残っている |
| warning | `older-hash-method` | `content_sha256` が `v1` である。記録するコマンドも、同じコードで断り、`migrate` を案内する |
| warning | `decision-state-mismatch` | 段階と `decision_state` が合わない |
| warning | `invalid-decisions` | `decisions` が、`state`、`by`、`at`、`content` を持つ項目のリストでない。または、`decision_state` が最後の判断と違う |
| warning | `changed-after-approval` | 承認の後に、意味か依存関係が変わったか、`resource` が別のファイルやURLを指すようになった。または、承認していない本文か `resource` のファイルの記録がマージで入った |
| warning（`--strict`） | `missing-agreement` | 最後の判断に、`agreed_by`、`agreed_at`、`basis` のどれかがない |

- `superseded_by` を書き間違いとする警告をやめる
- 記録のある文書の `actions` は加えない（FR-027）。今の `records` は残し、共通の判定から求める

## `set`、`supersede`、`sync`

- `set`：`type`、`state`、`finalized`、`decisions`、写しのキーを断る。変更要求の `decision_state` は `phase-not-allowed` で断り、`command` に `decide` を示す
- `supersede`：いつも `phase-not-allowed` で断る。更新を続ける文書では内容の修正を案内し、確定した文書では、置き換えは後の版で加わることを示す
- `sync`：Backlog.mdの状態を、`work_state` と変換する

## 移行の前のバンドル

[research.md](../research.md) のR6のとおり、`info`、`today`、`unrecorded`、`init`、`migrate` のほかは、`older-format` か `no-config` で断る。
