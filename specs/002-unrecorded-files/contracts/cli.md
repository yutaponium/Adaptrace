# Contract: `adaptrace unrecorded`

## 使い方

```text
adaptrace unrecorded [<バンドル>] [--root <dir>] [--format text|json]
```

| 引数 | 既定 | 説明 |
| --- | --- | --- |
| `<バンドル>` | `.adaptrace` | 対象のバンドルのディレクトリ |
| `--root <dir>` | R2の既定 | 対象の範囲のルート。ディレクトリでなければ使い方の誤り |
| `--format` | `text` | `text` か `json` |

文書もファイルも書き込まない。`--write` はない。

## 終了コード

| コード | 条件 |
| --- | --- |
| 0 | 一覧を出した。記録のないファイルや読めない文書があっても0 |
| 1 | 除外の範囲が分からないので断った（`invalid-config`、`unreadable-file`）。一覧は出さない |
| 2 | 使い方の誤り（`usage`） |

## `--format json`

```json
{
  "root": "/work/repo",
  "bundle": "/work/repo/.adaptrace",
  "files": [
    "pm/wbs.xlsx",
    "src/main.ts"
  ],
  "unreadable": [
    { "path": ".adaptrace/tasks/broken.md", "reason": "frontmatter" }
  ],
  "excluded": {
    "bundle": 42,
    "otherBundles": 3,
    "hidden": 120,
    "gitignore": 3400,
    "config": 0
  },
  "bundleOnly": false
}
```

- バンドルが書いたままのパスでルートかその下にないときは、`bundle-outside-root`（`fix-command`）で断る（research.md のR8）
- バンドルがホームディレクトリかファイルシステムのルートで、`--root` がないときは、`root-too-wide`（`fix-command`）で断る（実装のレビューで追加した、2026-12-20）
- `bundleOnly` は、バンドルにもその親にも `.git` がなく、ルートがバンドルになったときに `true`。バンドルの周りのファイルを見ていないことを示す。`--root` を渡したときと、バンドルに `.git` があるときは `false`（実装のレビューで追加した、2026-12-20）
- `files` は `root` からの相対パス、`/` 区切り、文字コード順
- `excluded` の件数は、除外したディレクトリの中を数えない。中に入らなかったディレクトリは1件と数える
- 項目の追加は互換性のある変更、既存の項目の削除と意味の変更は互換性のない変更として扱う

断るときは、ほかのコマンドと同じ形で標準出力に出す（ADR-107、`src/cli.ts` の `printRefusals`）。メッセージは標準エラー出力にも出る。

```json
{
  "refused": [
    {
      "path": "adaptrace.yml",
      "code": "invalid-config",
      "action": "fix-by-hand",
      "message": "adaptrace.yml: unrecorded_exclude[2] is not a pattern: '[abc' has no closing ]"
    }
  ]
}
```

## 人が読む形

```text
pm/wbs.xlsx
src/main.ts
Could not read, the list may be incomplete: .adaptrace/tasks/broken.md
2 unrecorded files
To leave files out of this list, add patterns to unrecorded_exclude in adaptrace.yml.
```

- 最後の案内の行は、`unrecorded_exclude` がなく、20件以上のときだけ出す
- 0件のときは `0 unrecorded files` だけを出す（US1の6）
- メッセージは英語（AGENTS.mdの「既存の記述との関係」）
