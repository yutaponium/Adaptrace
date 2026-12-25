# Contract: CLI

書いていないコマンドの引数と出力は変えない。どの書き込みも、`--write` がなければ示すだけである。終了コードは、使い方の誤りが2、拒否と書き込みの失敗が1、成功が0である。

## `finalize`

```bash
adaptrace finalize <文書> --by <actor> [--decision-state <値>] \
  [--agreed-by <名前>] [--agreed-at <日付か日時>] [--basis <文書>] \
  [--at <日時>] [--expect-sha256 <値>] [--format text|json] [--write]
```

- `--decision-state` は、決定と承認で必須とし、ほかの型では使い方の誤りとする
- 確定できない理由が、置き換えと改定の対象にあるときは、すべての対象の理由を示す
- JSONは次を返す

| キー | 内容 |
| --- | --- |
| `path`、`finalized`、`decision_state` | 確定する文書と、書く値。`decision_state` は決定と承認だけ |
| `effects`、`leftOut`、`proposals` | [data-model.md](../data-model.md) の影響 |
| `copies` | 写しを書く文書と差分 |
| `confirm` | 人が確認する項目 |
| `diff`、`newIssues`、`errors`、`readSha256` | `decide` と同じ |
| `written`、`writeError` | 確定を書いたか、書き込みの失敗。写しだけの失敗では `written` は `true` になる |
| `copiesLeft` | 書けなかった写しのパス |

## `revoke`

```bash
adaptrace revoke <文書> --reason <理由> --by <actor> \
  [--at <日時>] [--expect-sha256 <値>] [--format text|json] [--write]
```

- JSONは、`path`、`revoked`、`effects`、`named`、`copies`、`confirm`、`diff`、`newIssues`、`errors`、`readSha256`、`written`、`writeError`、`copiesLeft` を返す
- `confirm` には、有効に戻る文書ごとに、中止のままにする場合のコマンドを入れる
- 1人が中止し、もう1人が置き換えたと判定できる文書は、両方の事実を `confirm` に示す

## `new --finalize`

```bash
adaptrace new <パス> --type <型> --title <題> --finalize --by <actor> \
  [--decision-state <値>] [--agreed-by <名前>] [--agreed-at <日付か日時>] [--basis <文書>] [ほかのnewのオプション]
```

- `--finalize` では `--by` を必須とする
- `resource` と `sources` のローカルのファイルは、`--files` がなくてもSHA-256を記録する
- `--decision-state`、`--agreed-by`、`--agreed-at`、`--basis` は、`--finalize` がなければ使い方の誤りとする

## `show`

- `actions` に `finalize` と `revoke` を加える
- 競合に関係する文書では、`competing` を加える。形は [data-model.md](../data-model.md) の競合とする
- 人の中止と置き換えの両方を受けた文書では、`lifecycle` に `alsoCancelled: true` を加える
- テキストの出力では、決定ごとに同じ項目を同じ順で並べる。「どれを残すかは決定者が選ぶ」という趣旨の文を付ける

## `stale`、`impact`、`progress`

- JSONに `competing` を加える。1件は `kind`、`of`、`candidates` と、それに依存する文書 `dependents` を持つ。なければ空のリストとする
- 見直しの対象の判定と、終了コードは変えない
- 依存先の行き先が競合している項目では、JSONに `provisional: true` を加え、テキストの出力にも、行き先が仮であることを示す

## `validate`

| 重大度 | コード | 条件 |
| --- | --- | --- |
| error | `competing-decisions` | 1つの文書を、2つ以上の文書が効力を持って置き換えている。または、取り消した文書を、別の文書が効力を持って置き換えている |
| warning | `fixed-file-changed` | 固定した文書か、`finalized` のある廃止した文書の `resource` のファイルが、`resource_sha256` と違うか、ない |
| warning（`--strict`） | `missing-agreement` | 今の変更要求に加え、確定した決定、承認、合意文書に、`agreed_by`、`agreed_at`、`basis` のどれかがない。`migrated: true` と、取り消したものを含む廃止した文書は除く |

- `competing-decisions` は、競合の元になる文書に、種類ごとに1件示す。書き込みで候補が増えなければ、残っていても新しいエラーに数えず、`change-has-errors` で断らない。メッセージに関係するすべての文書と、`adaptrace show <文書>` を示す
- `decision-state-mismatch` は、下書きでは `finalize` のコマンドを案内する
- `fixed-file-changed` を示すファイルには、`missing-resource` と、`stale` の `resource-changed`、`resource-missing` を示さない

## 断るときのコード

| コード | `action` | 使う場面 |
| --- | --- | --- |
| `not-reviewed` | `ask-person` | 見直していない変化がある文書を確定しようとした |
| `decision-not-final` | `fix-command` | 承認でも却下でもない値で確定しようとした |
| `resource-in-bundle` | `fix-command` | `resource` がバンドルの中のMarkdownファイル（文書、`index.md`、`log.md`）を指す文書を確定しようとした |

## `supersede`

いつも `phase-not-allowed` で断る。確定した文書では、`supersedes` を書いた下書きを作り `finalize` する手順を示す。新しい文書がすでに下書きなら、`link --add` と `finalize` のコマンドを示す。更新を続ける文書では、内容の修正を案内する。名前や日付だけの変更は、まだコマンドがないことを示す。

## `info`

`features` に `finalize` と `revoke` を加える。
