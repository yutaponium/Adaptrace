# Contract: CLI

書いていないコマンドの引数と出力は変えない。どの書き込みも、`--write` がなければ示すだけである。終了コードは、使い方の誤りが2、拒否と書き込みの失敗が1、成功が0である。

## `snapshot`

```bash
adaptrace snapshot <文書かディレクトリ> --as <版の名前> --by <actor> \
  [--request <変更要求>]... [--type <型>] [--title <題>] [--no-copy] [--force] \
  [--at <日時>] [--expect-sha256 <値>] [--format text|json] [--write]
```

- 型は、前の版、発行元の文書の順に決める。どちらもなければ、作り直す下書きの型を引き継ぐ。下書きもなければ `--type` を必須とする。型が決まるときに違う型を渡すと、使い方の誤りとする
- 題は、`--title`、作り直す下書きの題、前の版の題、発行元の文書の題の順に決める。前の版の題が前の版の名前で終われば、新しい名前に置き換える。発行元の題には、後に版の名前を付ける。どれもなければ `--title` を必須とする
- `--force` では、`supersedes` と `derived_from` を書かない。`--request` とは一緒に使えない
- 作った版への `index.md` のリンクは書かない。`adaptrace index` のコマンドを `confirm` に示す
- JSONは次を返す

| キー | 内容 |
| --- | --- |
| `path`、`snapshot` | 版の文書のパスと、書く記録 |
| `previous` | 前の版のパス。なければ `null` |
| `remakes` | 作り直す下書きの `by` と `at`。なければ `null` |
| `changes` | [data-model.md](../data-model.md) の `SnapshotDiff` |
| `requests` | 反映した変更要求。`path`、`decision_state`、`approved`、指している項、`--request` で渡したか |
| `fileCopies` | 写すファイル。`from`、`to`、`sha256`、`replaces` |
| `leftCopies` | 作り直しで使わなくなった写し |
| `notListed` | `index.md` にない文書 |
| `notCopied` | 写せないファイルと外部のURL。`target`、`document`、`reason` |
| `provisional` | 暫定版の理由と、未完了の項。通常の下書きでは `null` |
| `confirm` | 人が確認する項目。承認されていない変更要求、写しの閲覧権限、変えなかった書き方を含む |
| `diff`、`newIssues`、`errors`、`readSha256`、`written`、`writeError` | `finalize` と同じ |

未完了の項があるときは、`refused` に、項と理由の組ごとに1件を示す。

## `finalize` に加えるオプション

```bash
adaptrace finalize <文書> --by <actor> [--original <ファイル>] [--no-copy] [--member <項>]... […]
```

- `--original` は、カレントディレクトリからのパスを受け取る。バンドルの外のファイルも渡せる
- `--member` は、文書のパスを受け取る。発行元が1つの文書のときは、その文書を渡す
- `--expect-sha256` は、原本のファイルと `--member` の条項も対象にする
- JSONに次を加える

| キー | 内容 |
| --- | --- |
| `fileCopies` | 写すファイル。形は `snapshot` と同じ。`copies` は、今と同じく古い文書の写しを表す。原本の記録は `finalized.file` に含まれる |
| `changedSinceSnapshot` | 版の下書きを作った後に変わった項。版だけ |
| `requests` | 版に反映した変更要求。下書きの後か、承認の後に変わったかを付ける。版だけ |
| `agreement` | 版を改める文書だけ。最後に合意した内容と違う条項。`path`、`changedAt`、`requests`、`member` |

## `revoke`

引数と出力は変えない。版も対象にする。

## `new`、`set`

- `--set origin.document=<文書>`、`--set origin.sheet=<名前>`、`--set origin.item=<名前>` を加える
- `set --unset origin` は、`origin` の全体を削除する

## `show`、`list`、`stale`

| コマンド | 変更 |
| --- | --- |
| `show` | `actions` に `snapshot-source` を加え、版の `finalize` と `revoke` の可否を示す。`changedSinceAgreement` と、版の `provisional` を加える |
| `list` | 列 `snapshot.version`、`snapshot.of`、`provisional`、`changedSinceAgreement` を使える。JSONの行には、値があるときだけ `changedSinceAgreement` と `provisional` を加える |
| `stale` | 理由の依存先に、`changedSinceAgreement: true` を加える。版の下書きには、`review` ではなく `snapshot` のコマンドを案内する |

印は、`changedSinceAgreement` に発行元のリストとして示す。テキストの出力では、`not agreed yet` と示す。既定の列は変えない。

## `validate`

| 重大度 | コード | 条件 |
| --- | --- | --- |
| error | `invalid-snapshot` | `snapshot` の形が違う |
| error | `amendment-left-out` | 確定した版が置き換えた前の版に、版の記録にない、有効な改定がある |
| warning | `several-versions` | 同じ発行元に、固定した版が2つ以上あるか、版の下書きが2つ以上ある。`--force` で作った暫定版は数えない |
| warning | `missing-source` | `snapshot.of`、`snapshot.members`、`finalized.basis`、`finalized.members`、`origin.document` が指すものが存在しない |
| warning | `version-dependency` | 版を、`supersedes` と `amends` のほかの依存関係で指している |

- 確定した版にも、`--strict` の `missing-agreement` を示す。型は問わない。終了コードを変えないことは、今と同じである
- `amendment-left-out` は、解消する2つの方法を示す。次の版を `revoke` して作り直す方法と、改定の文書を中止し（`set --set status=deprecated`）、次の版を改める文書を作り直す方法である。改定の文書は改定元とともに廃止になっているので、`revoke` は使えない。どちらにするかは人が決める
- 取り消した版は、どの検査の対象にもしない
- `fixed-file-changed` は、`snapshot.files` の写しも対象にする

## `coverage`、`health`、`unrecorded`

- `coverage` は、版を要件にも、要件を満たす文書にも数えない
- `health` は、取り消していない版の `snapshot.of` のディレクトリで、`index.md` にリンクのある文書を、`orphan` に数えない。版の文書自身も数えない
- `unrecorded` は、`snapshot.files` の写しを、記録のあるファイルとして数える

## `info`

`features` に `snapshot` を加える。`--original`、`--member`、`origin` も、この名前で判定できる。
