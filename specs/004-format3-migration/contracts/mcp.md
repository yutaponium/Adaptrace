# Contract: MCP

どのツールもファイルを書き換えない。書いていないツールの入力は変えない。出力は、対応するCLIの `--format json` と同じ変更をする。

| ツール | 変更 |
| --- | --- |
| `read_document` | `lifecycle` と `actions` を加える。CLIの `show` と同じ関数を使う |
| `list_documents` | 入力の `state` を、`work_state` と `decision_state` に分ける。`state` を渡すと、2つを案内して断る |
| `propose_decide` | 新設。入力は `path`、`decision_state`、`by`、任意の `agreed_by`、`agreed_at`、`basis`、`at`。`decide` と同じ案を返す |
| `propose_migrate` | 入力に `stamp` と `keep_requests` を加える。`format: 2` のバンドルと、`format: 3` に残る `v1` の文書でも、文書を指定した記録の案を返す。バンドル全体の移行はCLIを案内する |
| `propose_supersede` | いつも断る。CLIの `supersede` と同じ案内を返す |
| `propose_update` | `set` と同じ判定で、`type` と変更要求の `decision_state` の変更を断る |
| `propose_document` | `state` を断る。書き換えない型の文書は、下書きとして提案する |
| `stale`、`impact`、`progress` | `since`、`to`、`unknown` を加える |
| すべて | 移行の前のバンドルでは、`older-format` か `no-config` で断る。`propose_migrate` は除く |

断るときの形は変えない。メッセージに続けて、同じ形のJSONを2つ目の内容として返す（ADR-107）。`command` には、MCPのツールの名前を示す。
