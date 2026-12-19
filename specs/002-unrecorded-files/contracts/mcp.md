# Contract: MCPのツール `unrecorded_files`

## 入力

入力はない。バンドルは、MCPサーバーの起動時のバンドルを使う。ほかの分析のツールと同じである。対象の範囲のルートは、CLIで `--root` を省略したときと同じ既定（research.md のR2）とする。

`root` を受け付けない理由：エージェントが、ワークスペースの外にあるファイルの名前の一覧を得る経路を作らないため。ほかの分析のツールも、起動時のバンドルだけを対象にしている。ルートを変えたいときは、利用者がCLIの `--root` を使う

## 出力

CLIの `--format json` と同じ形（[cli.md](./cli.md)）。断るときも、CLIと同じ `code` と `action` を返す。

## ツールの説明に書くこと

- どの文書の `resource` と `sources[].resource` からも指されていないファイルの一覧であること
- 一覧のファイルには、`adaptrace-adopt` か `propose_document` で代わりの文書を作れること。作らないファイルは、利用者が `adaptrace.yml` の `unrecorded_exclude` に書くこと
- `unreadable` があるときは一覧が不完全でありうること
- 書き込まないこと
