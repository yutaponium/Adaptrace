# Contract: 拡張機能が使うCLIの入出力

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

拡張機能は、次のコマンドを、バンドルの絶対パスを付けて実行する。CLIの起動の方法（作業ディレクトリ、環境変数）は、今の拡張機能と同じとする（ADR-125）。

## info（既存。読むだけ）

```bash
adaptrace info --format json
```

- `features` に `issue-records` と `expect-sha256` の両方があるときだけ、Quick Fixを出す（[research.md](../research.md) のR3）

## validate（既存。項目を追加する）

```bash
adaptrace validate <バンドル> [--strict] --format json
```

- 追加：指摘の `records`（文字列の配列）。その文書を今の状態で記録できるコマンド（R1）

  - `stale-generated`：本文だけが変わったなら `["review", "stamp"]`、フロントマターが変わったなら `["stamp"]`（`review` は記録のないフロントマターの変更を断る）
  - 記録のない文書の `missing-generated`：`["stamp"]`
  - どちらのコマンドも断る状態（移行していないバンドル、読めない記録など）：付けない

- 既存の項目（`severity`、`code`、`file`、`line`、`message`、`summary`、`advice`）は変えない
- `info` の `features` に `issue-records` を加える

## stale（既存。読むだけ）

```bash
adaptrace stale <バンドル> --format json
```

- 文書ごとの `reasons` のうち、`kind` が `review-requested` のものを依頼として読む。読む項目は `by`、`at`、`because`

## review（既存。項目とオプションを追加する）

```bash
adaptrace review <文書> --bundle <バンドル> --by <人> [--meaning-changed] [--because <文書>]... [--keep-requests] --format json
adaptrace review ...同じ引数... --expect-sha256 <値> --write
```

- 読む項目（既存）：`record`、`settled`、`diff`、`written`、`writeError`、`refused`
- 追加：`readSha256`。記録の計画に使った内容のSHA-256（16進数64桁）。記録する文書、その依存関係のキーが指す文書、ほかに書き込む文書が対象（R2）
- 追加：`--expect-sha256 <値>`。書く前に計画に使った内容の `readSha256` が値と違えば書かず、`refused` の `code` を `changed-after-read` にして断る（R2）
- `info` の `features` に `expect-sha256` を加える

## stamp（既存。項目とオプションを追加する）

```bash
adaptrace stamp <文書> --bundle <バンドル> --by <人> --format json
adaptrace stamp ...同じ引数... --expect-sha256 <値> --write
```

- 読む項目（既存）：`changes[].record`、`changes[].diff`、`changes[].written`、`refused`
- `--expect-sha256` は、`--body-file`、`--files` と同時に指定できない（使い方の誤り）。この2つが与える内容は `readSha256` の対象でないため
- 追加：`readSha256`（出力の一番上）と `--expect-sha256`。意味は `review` と同じ。初回の記録が版を書く依存元も対象にする。拡張機能は文書を1つだけ渡す。依存元の差分も `changes[].diff` から示す

## 断られたとき（既存）

- `refused` があれば、各項目の `message` をそのまま表示する（FR-009）。拡張機能は文言を持たない
