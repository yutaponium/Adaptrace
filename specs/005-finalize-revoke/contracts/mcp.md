# Contract: MCP

どのツールも書き込まない。

| ツール | 変更 |
| --- | --- |
| `propose_finalize` | 新設。`path`、`by`、`decision_state`、`agreed_by`、`agreed_at`、`basis` を受け取る。結果は、CLIの `finalize --format json` のプレビューと同じで、書き込む内容 `files` を加える |
| `propose_revoke` | 新設。`path`、`reason`、`by` を受け取る。結果は、CLIの `revoke --format json` のプレビューと同じで、`files` を加える |
| `propose_supersede` | 廃止する。`CHANGELOG.md` に、`propose_finalize` を使うことを書く |
| `read_document` | `show` と同じ変更をする |
| `stale`、`impact`、`progress` | `competing` を加える |
| `validate` | CLIと同じ |

- `files` は、確定か取り消しを行う文書を先頭にし、写しを書く文書を後に並べる。書き込む側も、この順に書くことを説明に書く
- 説明には、次を書く。判断の結果、合意した人、日付、根拠、取り消しの理由を推測しない。利用者に尋ね、分からないものは省く。競合しているときに、どれを残すかを決めない
- `new --finalize` に当たる機能は、`propose_document` に加えない。作った下書きを `propose_finalize` で確定できる
- CLIのコマンド名をツール名に置き換える処理（`mcp/words.ts`）に、`finalize` と `revoke` を加え、`supersede` を外す
