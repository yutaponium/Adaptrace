# Contract: MCP

どのツールも書き込まない。

| ツール | 変更 |
| --- | --- |
| `propose_snapshot` | 新設。`source`、`version`、`by`、`requests`、`type`、`title`、`copy`、`force` を受け取る。結果は、CLIの `snapshot --format json` のプレビューと同じで、書き込む内容 `files` を加える |
| `propose_finalize` | `original`、`copy`、`members` を加える。版も対象にする。`original` は、`unrecorded_files` と同じワークスペースの範囲にあるファイルだけを受け取る |
| `propose_revoke` | 版も対象にする |
| `propose_document` | `origin` をオブジェクトで受け取る |
| `read_document` | `show` と同じ変更をする |
| `list_documents`、`stale`、`validate`、`coverage`、`health`、`unrecorded_files` | CLIと同じ |

- 写しが必要な案では、`fileCopies` に、写すファイル、置く場所、SHA-256を返す。書き込む側は、写しを置いてSHA-256を確認し、その後で `files` を順に書く。この順序を、ツールの説明に書く
- 説明には、次を書く。合意した人、日付、根拠を推測しない。`--force` は、利用者が暫定版を求めたときだけ使う。どの条項を改めたかは、利用者に尋ねる
- CLIのコマンド名をツール名に置き換える処理（`mcp/words.ts`）に、`snapshot` を加える
