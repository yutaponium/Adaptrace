# Research: VS Codeの拡張機能の記録のQuick Fix

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-19

## R1：Quick Fixを出す条件の判定

- **Decision**: `validate --format json` の指摘に、その文書を今の状態で記録できるコマンドの一覧 `records` を加える。`stale-generated` は、記録のある文書で本文だけが変わったなら `["review", "stamp"]`、フロントマターが変わったか記録がないなら `["stamp"]` とする。記録のない `missing-generated` は `["stamp"]` とする。移行していないバンドルなど、どちらも断る状態では `records` を付けない。拡張機能は `records` があるときだけQuick Fixを出す
- **Rationale**: 今のバッジは、`message` の末尾の文言（`(record it with 'adaptrace stamp')`、`; with MCP, propose_`）で判定している。文言を変えると、拡張機能が黙って動かなくなる。どのコマンドが受け付けるかは、`review` と `stamp` の入口の検査と同じ判定であり、CLIに置くべきである（原則IV）。`review` は、記録のないフロントマターの変更（題、依存関係のキー、`sources`）を断る（ADR-078）ので、フロントマターが変わった文書には `review` を含めない
- **Alternatives considered**:
  - 今の文言の判定を使い続ける：Quick Fixは書き込みにつながるので、誤判定の影響がバッジより大きい
  - `advice` の文字列で判定する：文言の判定と同じ問題が残る
- **影響**: `validate --format json` の出力の追加。`CHANGELOG.md` と `docs/spec/schema.md`（英語版も）に書く。今のバッジ（`markOf`）も `records` で判定するように変え、`records` がない古いCLIでは今の文言の判定を使う

## R2：プレビューと書き込みの間の変更の検出

- **Decision**: `review` と `stamp` の `--format json` の出力に、読んだファイルのSHA-256（`fileSha256`）を加える。新しいオプション `--expect-sha256 <値>` を加え、書き込む前のファイルのSHA-256が違えば、`changed-after-read` で断る。拡張機能は、プレビューの `fileSha256` を `--write` の実行に渡す
- **Rationale**: プレビューと書き込みは別のプロセスで実行するので、今の検査（ADR-105。1回の実行の中で、読んだ内容と書く前の内容を比べる）では、その間の変更を検出できない。比較はCLIに置き、断り方を既存の `changed-after-read` にそろえる
- **変更（実装のレビューで判明）**: 比べる範囲を、記録する文書のファイルから、記録の計画に使った内容全体に広げた。出力の名前は `readSha256`（出力の一番上）にした。依存先の版は `dependency_versions` に書かれるので、プレビューの後に依存先が記録し直されると、利用者が見ていない版で記録される。`stamp` の初回の記録は依存元にも書くので、それも含める。範囲が文書ごとでなくなったので、`stamp` の文書を1つに限る制限も外した
- **Alternatives considered**:
  - 拡張機能が、プレビューの時点の内容を覚えて比べる：判定が拡張機能に入る。MCPやskillから同じ検査を使えない
  - 比べない：利用者がプレビューで見ていない変更まで記録される。User Story 3の受け入れシナリオ1を満たさない

## R3：古いCLIへの対応

- **Decision**: 拡張機能は、起動時とバンドルの再構成のときに `info --format json` を実行し、`features` に `issue-records` と `expect-sha256` の両方があるときだけQuick Fixを出す。ないときは、Quick Fixを出さず、出力チャンネルに一度だけ理由を書く
- **Rationale**: 必要な項目がないCLIでQuick Fixを出すと、R1・R2の保証がないまま書き込むことになる。`features` は、skillが同じ目的で使っている仕組みである
- **Alternatives considered**: 版の番号で判定する：開発中の版や、`bun add -g github:...` で入れた版で判定を誤る

## R4：利用者の選択とコマンドの対応

- **Decision**: 対応は skill「adaptrace-review」の基準とそろえ、次のとおりとする

  - `N`：`stamp`
  - `E` で「見直しでない変更」：`stamp`
  - `E` で「見直し（意味は同じ）」：`review`。依頼があれば、R5の選択を加える
  - `E` で「見直し（意味が変わった）」：依頼を1つ以上選んだら `review --meaning-changed --because ...`。依頼がない、または1つも選ばなかったら `stamp`

- **Rationale**: `review` は、`--keep-requests` と `--meaning-changed` を同時に受け付けない。依頼を済ませない意味の変更は、内容の変更の記録（`stamp`）になる。skillも同じ場合に `stamp` を使う
- **Alternatives considered**: 断られたらその理由を表示する：利用者が正しく選んでいても断られることになる

## R5：見直しの依頼の選択

- **Decision**: `stale --format json` の `review-requested` の理由を、依頼の一覧として示し、複数選択させる。表示は、依頼した人、日時、`because` の文書とする

  - すべてを選んだ：`--because` も `--keep-requests` も付けない（すべて済ませる）
  - 一部を選んだ：選んだ依頼の `because` を `--because` で渡す
  - 1つも選ばなかった：`--keep-requests`（「意味が変わった」ではR4のとおり `stamp`）

- **Rationale**: `--because` は、依頼を `because` の文書で選ぶ。`because` のない依頼は個別に選べないので、すべてを選んだときだけ済ませられる
- **制約**: `because` のない依頼は、一部の選択に含められない。一覧では、その旨を説明に書く
- **Alternatives considered**: `review` に依頼の番号で選ぶオプションを加える：今回の範囲では、`because` のない依頼はまれなので加えない
- **追加（実装のレビューで判明）**: 依存先より古い文書（`stale` の `older-than-dependency`）の見直しは、その依存先の変更も見直したことになるので、`review` は依存先ごとの `--ack` がないと断る（ADR-072）。見直しの依頼の `because` にない依存先を示し（済ませない依頼のものも除く。CLIの判定と同じ）、その変更も見たかをモーダルで確認する。確認できたら、依存先ごとに `--ack` を付ける。skill「adaptrace-review」と同じ扱いである。`validate` の `records` も、記録のない文書では `review` を含めない。`review` は、記録のない文書を `--meaning-changed` なしでは断るためである

## R6：記録する人の設定

- **Decision**: 設定 `adaptrace.actor` を加える。ユーザーの設定だけで指定できるようにする（`scope: machine`）。値はそのまま `--by` に渡す。空なら記録せず、設定を開くボタンを示す
- **Rationale**: ワークスペースの設定で指定できると、リポジトリに置いた設定で、利用者になりすました記録が書かれうる。`adaptrace.command` と同じ扱いにする
- **Alternatives considered**: gitの `user.email` から決める：推測になる（FR-006）

## R7：プレビューの示し方

- **Decision**: `--format json` の `diff` を、読み取り専用の仮想の文書（言語は `diff`）で開き、モーダルの確認で承認を求める。確認には、記録の種類（`generated` か `verified`）と、済ませる依頼を書く
- **Rationale**: CLIの差分をそのまま見せれば、拡張機能の側で差分を作らずに済む（FR-011）
- **Alternatives considered**: VS Codeの差分エディター（左右の比較）：書いた後の全文が要る。CLIの出力にないので、拡張機能で差分を適用することになる
