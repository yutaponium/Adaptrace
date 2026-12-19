# Research: 記録のないファイルの一覧

判断の理由のうち、設計原則や形式に関わるもの（R2、R4、R5）は、実装のPRでADR-133として書く。ここは計画の材料であり、ADRの代わりにはしない（constitutionの「Governance」）。

## R1：コマンドとMCPのツールの形

- Decision：新しいコマンド `adaptrace unrecorded [<バンドル>] [--root <dir>] [--format text|json]` を作る。MCPのツールは `unrecorded_files`。MCPのツールは入力を受け付けず、ルートは既定（R2）だけとする（理由は [contracts/mcp.md](./contracts/mcp.md)）。`info` の `features` に `unrecorded` を加える
- Rationale：`health` は依存関係を整理する提案で、文書についての指摘である。この一覧はファイルについての指摘で、対象の範囲もバンドルの外に広がる。`health` に入れると、`health` のJSONの形が変わり、skill「adaptrace-health」の手順にも影響する。`features` の名前は、拡張機能とskillが古いCLIを見分けるために要る（ADR-115）
- Alternatives considered：`health` の項目にする（上の理由で不採用）。`stale --unrecorded` にする（`stale` は文書の一覧で、出力の形が違うので不採用）

## R2：対象の範囲のルートの既定

- Decision：`--root` がないとき、バンドルのルートに `.git` という名前のエントリ（ディレクトリかファイル）があれば、バンドルのルートをルートにする。バンドルのルートの親にあれば、親をルートにする。どちらにもなければ、バンドルのルートをルートにする（実装のレビューの指摘で変更した、2026-12-20、メンテナーの判断。gitを使わないプロジェクトで、ホームディレクトリ全体を読まないため）。親がホームディレクトリかファイルシステムのルートのときは、`.git` があってもバンドルのルートにする（dotfilesのリポジトリのため）
- Rationale：ふつうの配置（リポジトリのルートの `.adaptrace/`）では親がリポジトリのルートになり、FR-001aのとおりになる。`adaptrace.yml` がリポジトリのルートにある配置では、親はリポジトリの外になり、関係のないファイルを大量に読んでしまう。`.git` の有無はファイルの並びだけで決まり、gitのコマンドも履歴も使わないので、SC-002とADR-029に反しない。`.git` がファイルのとき（worktree、submodule）も同じに扱う
- Alternatives considered：常に親にする（上の問題がある）。gitのコマンドでリポジトリのルートを求める（Assumptionsで退けた）。親に `.git` があるかを上にたどって探す（どこまでたどるかが環境に依存するので不採用）
- 注記：この決定は `spec.md` のFR-001aに反映した

## R3：走査

- Decision：対象の範囲のルートから、`readdir` の `withFileTypes` で深さ優先にたどる。除外に合うディレクトリには入らない。各ディレクトリで、名前を文字コード順に並べる。結果のパスは `/` 区切りの、ルートからの相対パスとし、文字コード順に並べる
- 除外の順序：
  1. 対象のバンドルのディレクトリ：中には入る（FR-001b）。中では、文書、`index.md`、`log.md`、`adaptrace.yml`、`*.md.body` を除く（FR-003）。`node_modules` と `.git` は、`loadBundle` の `SKIPPED_DIRS` と同じく除く
  2. 別のバンドル：`adaptrace.yml` という名前のファイルがあるディレクトリ（対象のバンドルを除く）は、丸ごと入らない（FR-004b）。対象のバンドルの中にあっても同じ。ただし、判定に使う文書は `loadBundle` の結果のままとし、入れ子のバンドルの文書を取り除かない（ER-007）
  3. 名前が `node_modules` のディレクトリと、名前が `.` で始まるファイルとディレクトリ（FR-004）。ただし、対象のバンドルのディレクトリと、そこに至る途中のディレクトリは除かない。途中のディレクトリは通過するだけで、その中のほかのエントリは隠しディレクトリの中身として除く。たとえばバンドルが `.config/adaptrace/` にあるとき、`.config/other.json` は除く
  4. `.gitignore` に合うもの（R4）
  5. `unrecorded_exclude` に合うもの（R5）
- シンボリックリンク：リンクのディレクトリには入らない（循環を避け、範囲の外を読まないため）。リンクのファイルは、リンクのパスで1つのファイルとして扱う。パスの比べ方はR8
- 読めないディレクトリ：中を読めないディレクトリは、パスを `unreadable` に加え、続ける（一覧が不完全でありうることを示す。FR-008と同じ扱い）
- Rationale：除外したディレクトリに入らないことで、`node_modules` のある規模のリポジトリでもSC-004を満たす
- Alternatives considered：`Bun.Glob`（実行時にBunのAPIに依存し、`.gitignore` の否定を表せないので不採用）

## R4：`.gitignore` の対応範囲

- Decision：対象の範囲の中の、走査で入るディレクトリにある `.gitignore` を読む。gitの文書（gitignore(5)）の書き方のうち、次に対応する
  - 空行、`#` で始まる行（コメント）、`\#` と `\!` のエスケープ、行末の空白の除去（`\` は残す）
  - `*`、`?`、`[...]`（範囲と `!` の否定を含む）、`**`（先頭の `**/`、末尾の `/**`、途中の `/**/`）
  - 先頭か途中に `/` があるパターンは、その `.gitignore` のあるディレクトリからの相対で照合する。ないパターンは、どの階層の名前にも合う
  - 末尾の `/` はディレクトリだけに合う
  - `!` の否定。後に書いた行が勝つ。下の階層の `.gitignore` は、上の階層より後に評価する
  - 除外したディレクトリの中のファイルは、否定で戻せない（gitと同じ）
- 読まないもの：`.git/info/exclude`、`core.excludesFile`、gitの履歴（追跡しているファイルでも、`.gitignore` に合えば除く）。gitと結果が違う点は、ドキュメントに書く
- `.gitignore` を読めないとき（権限、ディレクトリである、UTF-8として読めない）は、一覧を出さずに断る（Edge Cases）。断る理由は既存の `unreadable-file`
- Rationale：gitの書き方に合わせると、利用者は既存の `.gitignore` をそのまま使える。gitのコマンドを使わないので、どの環境でも同じ結果になる（FR-004a）
- Alternatives considered：トップの `.gitignore` だけ読む（`.gitignore` を下の階層に置くリポジトリで結果が大きく違うので不採用）。依存パッケージ `ignore` を使う（実行時の依存パッケージは3つだけという決まりがあるので不採用）

## R5：除外のパターンの設定

- Decision：`adaptrace.yml` の最上位のキー `unrecorded_exclude` に、文字列の配列で書く。書き方は `.gitignore` と同じ（R4）で、対象の範囲のルートにある `.gitignore` と同じく照合する。`.gitignore` の後に評価するので、`!` で `.gitignore` の除外を戻すことはできない（除外を加える設定である）。設定は手で書く。`adaptrace config --set` は今回は作らない
- 読めないとき（配列でない、文字列でない要素、`[` の閉じていないパターン、キーが2回ある）は、`unrecorded` は一覧を出さずに断る（FR-011a）。断る理由は既存の `invalid-config`。どのパターン（何番目か）が読めないかをメッセージに書く。`adaptrace.yml` がファイルとして読めない（ディレクトリ、権限）か、YAMLのマッピングとして読めないときも、`unrecorded_exclude` があるかどうかが分からないので、同じく `invalid-config` で断る。ファイルがないときは、除外がないとみなす。`format` は見ない。`format` が読めない値か新しい版でも、マッピングとして読めれば `unrecorded_exclude` を読む
- ほかのコマンド：`unrecorded_exclude` が読めなくても、`parseConfig` の結果は変えない。そのため、`format` が正しければ、ほかのコマンドは今までどおり動く。`validate` は今も `adaptrace.yml` を検査していないので、警告を加えない。読めないことは `unrecorded` が断ることで示す
- 古いバージョン：知らないキーを読まないので、そのまま動く（ER-012）
- Rationale：除外の判断はバンドルの設定であり、ワークスペースの `.gitignore` とは別にしたい。`.gitignore` と同じ書き方なら、利用者が新しい書き方を覚えずに済む。`parseConfig` を厳しくすると、除外のパターンの誤りで、すべてのコマンドが止まる
- Alternatives considered：`.adaptraceignore` のような別のファイル（設定の置き場所が増えるので不採用）。`config --set unrecorded_exclude` を作る（配列への追加と削除の操作が要り、範囲が広がるので後の版にする）

## R6：結果の形と終了コード

- Decision：`--format json` は `{ root, bundle, files, unreadable, excluded }` を返す。`files` は記録のないファイルのパス。`unreadable` はフロントマターを読めない文書と、中を読めないディレクトリのパス（FR-008）。`excluded` は除外の件数を理由ごとに数えたもの（案内に使う）。詳細は [contracts/cli.md](./contracts/cli.md)
- 終了コード：一覧が出ても0。`unreadable` があっても0。断るときは1、使い方の誤りは2（FR-005a、ADR-095）
- 人が読む形：`unrecorded_exclude` が書かれておらず、一覧が多いとき（20件以上）は、`adaptrace.yml` に書けることを最後に案内する（Edge Cases）
- Rationale：`stale` と `health` と同じく、指摘があっても0で終わる（clarifyの回答）

## R8：パスの比べ方

- Decision：パスは、`resolve` で作った文字列のまま比べる。シンボリックリンク、大文字と小文字、Unicodeの正規化は解決しない。バンドルは、書いたままのパスでルートかその下になければならず、そうでなければ `bundle-outside-root` で断る。ホームディレクトリの判定だけは、安全のため実体のパスで比べる。Windowsのドライブ文字は大文字にそろえる（リンクは解決しない）。この確認を実体のパスでも行う案は、文書が指すパスとの食い違いを生んだので採らなかった（2026-12-20）。走査で届かないバンドル（リンクか、リンクの下）は `unreadable` に示す
- Rationale：実装のレビューで、実体のパスやiノードで照らし合わせる案を試したが、リンク、別名のパス（macOSの `/tmp` と `/private/tmp`）、外側のバンドルの組み合わせで、重い指摘が続いた（2026-12-20）。書いたままのパスで比べる規則は、利用者が予測でき、テストもしやすい（メンテナーの判断）
- Alternatives considered：ディレクトリの部分を `realpath` で解決し、iノードで大文字と小文字の違いを吸収する（端の場合が多く、不採用）。`--root` を必須にする（引数なしで使えなくなるため不採用）
- 制限：ディレクトリへのリンクを通して指したファイルと、macOSやWindowsで大文字と小文字やUnicodeの正規化の違う名前で指したファイルは、`stale` が読んでいても一覧に出ることがある。SC-003はこの制限の外で成り立つ

## R7：拡張機能

- Decision：
  - `info` の `features` に `unrecorded` があるときだけ、検査のたびに `unrecorded <バンドル> --root <ワークスペースのフォルダ> --format json` を実行する。ないときは、出力チャネルに1回だけ理由を書き、件数を出さない
  - ステータスバーに、今の項目とは別の項目を加える。表示は `$(file) N unrecorded`、0件のときは隠す。今の項目は選ぶとProblemsパネルを開くので、同じ項目には入れない（FR-013）
  - 項目を選ぶと、Quick Pickでファイルを示す。選ぶと `revealInExplorer` を実行する。ファイルは開かない（FR-013a）。選んだ時点でファイルがなければ、出力チャネルに書き、再検査する
  - 契機：今の検証の契機に加え、ワークスペースのフォルダ全体（`**/*`）の作成と削除を監視する。この契機では `unrecorded` だけを再実行する。待ち時間は今の `DEBOUNCE_MS`（400ミリ秒）と同じ（FR-010、SC-005）
  - 複数のフォルダが同じバンドルを共有するときは、checkerの最初のフォルダをルートにする
  - 失敗：今の検証の失敗と同じく、出力チャネルに書き、ステータスバーを「check failed」にする（US2の5、6）。ただし、除外の範囲が分からない（`invalid-config`、`unreadable-file`）ために断ったときは、検証の結果は表示したまま、記録のないファイルの項目だけを警告の表示にする
- Rationale：記録のないファイルは文書の問題ではないので、Problemsパネルと文書の装飾には出さない（FR-013b）。ワークスペース全体の変更で検証まで再実行すると、コードの編集のたびに重い処理が走る

## Existing Rules

### 断る条件（原則VI、ER-010）

`unrecorded` と `unrecorded_files` は書き込まない。そのため、書き込みの入口の確認（`entryCheck`）は通さず、`REFUSAL_CODES` のうち当てはまるのは次だけである。

| コード | 条件 | 事前に分かるか | 対応 |
| --- | --- | --- | --- |
| `usage` | 知らないオプション、`--format` の値の誤り、`--root` がディレクトリでない、バンドルがディレクトリでない | 拡張機能は引数を自分で作るので起きない | CLIは2で終わる。拡張機能は失敗として表示する |
| `invalid-config` | `unrecorded_exclude` が読めない。`adaptrace.yml` がファイルとしてもYAMLのマッピングとしても読めない | 事前には分からない | 一覧を出さずに断る。拡張機能は件数の項目を警告にし、メッセージを出力チャネルに書く |
| `unreadable-file` | `.gitignore` が読めない | 事前には分からない | 同上 |

次は当てはまらない。移行していないバンドル（`bundle-not-migrated`、`no-config`、`older-format`）でも、読むだけなので一覧は出す。`validate` と `stale` も移行していないバンドルで動くのと同じである。`adaptrace.yml` の `format` が読めない値か新しい版のとき（`invalid-config`、`newer-format`）も断らない。`validate` と `stale` も、この場合に断らず終了コード0で動く（2026-12-20に確認）。

### 2回の実行の間に変わりうるもの（原則VI）

この機能は1回の実行で完結し、プレビューと書き込みの2回の実行はない。変わりうるのは次である。

- 走査の途中でファイルが消える、増える：その時点で見えたものを返す。次の検査で正しくなる。拡張機能は作成と削除を監視しているので、再検査が起きる
- 一覧を表示した後に、Quick Pickで選んだファイルが消えている：R7のとおり、出力チャネルに書いて再検査する
- 文書の `resource` が変わった：文書の保存は今の検証の契機なので、再検査が起きる

### 従う既存の関数

- ファイルを指すかの判定：`src/core/resource.ts` の `resolveLocal`（ER-001〜ER-005、ER-007）。指されているファイルの集合は、全文書（`status: deprecated` を含む）について `localResources` の `file` を集めたもの
- 文書と予約ファイル：`src/core/bundle.ts` の `loadBundle` の結果（`concepts`、`reserved`、`invalid`）。`invalid` は `unreadable` に入れる（FR-008）
- `adaptrace.yml` の読み込み：`src/core/config.ts` の `readConfigFile`
