---
type: Decision
title: 値がないこと、完了と中止、下書き、内容の更新の意味を、すべてのコマンドで統一する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, sha256: { frontmatter: "v1:799c380ac20d55a020a68f58d284f1811780c71a8b22d34246d398207d0e42b8", body: "v1:5cb3995642b2dbc8f69d7a3b0959ca13eda826f5e41d45feba004adf6f1a9099" } }
depends_on:
  - /decisions/adr-008-okf-alignment.md
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-043-risk-skill.md
  - /decisions/adr-049-recommended-keys.md
  - /decisions/adr-054-supersede-in-skills.md
  - /decisions/adr-058-basis-keys.md
content_sha256: { frontmatter: "v2:dcdc1d67614b911b7112b8cf8cdaf5604168b379cec624369f2488f3cc05907e", body: "v2:5cb3995642b2dbc8f69d7a3b0959ca13eda826f5e41d45feba004adf6f1a9099" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-043-risk-skill.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T21:20:30+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-049-recommended-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-28T21:35:11+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-054-supersede-in-skills.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T01:31:30+09:00, of: dcdc1d67/5cb39956 }
  /decisions/adr-058-basis-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:51:22+09:00, of: dcdc1d67/5cb39956 }
---

# 値がないこと、完了と中止、下書き、内容の更新の意味を、すべてのコマンドで統一する

## 背景

仕様の体系を監査した（2026-11-30）。計算そのものに破綻はなかった。
しかし、次の4つの意味が決まっておらず、コマンド、skill、hookが別々の前提で動いていた。

1. 値がないことの表し方。`null` を推奨キーとして認めるのは `derived_from` と `depends_on` だけである（ADR-058）。担当が未定のTask（`owner`）や、新機能の変更要求（`changes`）は、正当でも `validate --strict` を通せない。`new --set owner=null` は文字列の `"null"` を書き、警告を消してしまう
2. 完了・中止・却下の表し方。`conflicts` は `state` で、`coverage` と `board` は `status: deprecated` で判定する。`state: rejected` のDecisionは、`coverage` で要件を満たしたままになる
3. `status: draft` の扱い。`extract` が作った未承認のDecisionが要件を満たしたことになる。`meeting --write` の下書きが、`progress` で「見直し済み」に数えられる
4. `generated` を進める規則。`propose_update` は `state` だけを変えるときも `generated.at` を進めるので、Taskを `done` にすると依存元がすべて `stale` に出る。一方、`stale-generated` はフロントマターの変更を数えない。`assess` の `minor` は `generated` を、`stale-generated` の案内は `verified` を更新させ、逆になっている

## 決定

### 1. 値がないことは、明示の `null` で示す

- すべての推奨キー（ADR-049）で、明示の `null` を「値がないと確認した」ことを示す値として認める。`--strict` を通す
  - キーがない：まだ確認していない。これまでどおり `--strict` で失敗にする
  - 明示の `null`：値がないと確認した。ADR-058の書き方（`null`、`~`、`Null`、`NULL`、`!!null`）と同じ。値を書いていないキー（`owner:`）は、書き忘れとみなす
- 依存関係のキーの `null` は、依存先がないことを示す。グラフに辺を作らない。`changes: null` は、既存の文書を変えない変更要求（新機能など）を示す
- CLIの `new` の `--set <キー>=null` は、すべてのキーでYAMLの `null` を書く。ほかの値と一緒には指定できない。ただし `sources=null` は、これまでどおり使い方の誤りにする。根拠がないことは `derived_from: null` で示す（ADR-058）
- `--set` で文字列の `null` を書く方法は設けない。文字列の `null` が正当な値になるキーは、ほとんどない。監査では、文字列の `null` が推奨キーの警告を消す抜け道になっていた。必要なら、ファイルを直接書くか、MCPの `propose_document` でJSONの文字列として渡す
- ADR-058の「`null` を認めるのは `derived_from` と `depends_on` だけ」を、この決定で置き換える

### 2. 中止・却下・置き換えは `status: deprecated`、完了は `state` で示す

- 中止・却下・置き換え（もう有効でない）は、`status: deprecated` で示す。ADR-054・055の作業の中止の決まりを、すべての型とコマンドに広げる
  - 却下した変更要求とDecisionにも、`status: deprecated` を付ける。`state`（`rejected` など）は、判断の記録として残してよい
- 完了（有効なまま、作業が終わった）は、`state` の完了の値で示す。完了したTask、閉じたRisk、実装済みの変更要求は `deprecated` にしない。追跡の記録として残す（ADR-043と同じ）
- 完了の値の既定は、`done`、`closed`、`implemented` にする。大文字・小文字と前後の空白は区別しない。今の `coverage --done` のように、オプションで変えられる
- コマンドの扱い
  - `coverage`、`board`、`list`、`estimate`、`health`：`deprecated` は今のまま除く。`coverage` の完了の既定に `closed` と `implemented` を加える
  - `stale`：完了した文書も示す。依存先が変われば作業の再開が要る場合があるため。ただし、完了していることを示し、ほかと分ける
  - `conflicts`：`--settled` は「決着した」の判定で、完了とは別の概念である。今のまま変えない
- `state` の値の一覧の全体は、引き続き未確定事項とする。決めたのは完了の値の既定だけである

### 3. `status: draft` は「未承認」を示す

- `coverage`：`draft` の文書は、要件を満たす側に数えない。下書きがあることを示し、その要件を `open` にする
- `progress`：`draft` の文書は「見直し済み」に数えない
- `impact`、`stale`：見直しの対象から漏らさないよう、今のまま含める
- `conflicts`、`board`、`list`：今のまま
- `validate --strict` は、今のまま `draft` の文書の推奨キーを調べない（ADR-057）

### 4. `generated` は内容を変えたときだけ進め、`created` と `modified` を加える

- `generated.at` は、OKF 0.2の定義（"the content's last meaningful change"）どおり、内容の最終更新とする。名前は変えない。`impact`、`stale`、`progress` が比べるのは、これまでどおり `generated.at` と `verified.at` である
- OKFは「意味のある変更」を定義していない。Adaptraceでは、次のキーの変更を「内容の変更」とする
  - 本文
  - `title`
  - 依存関係のキー（`depends_on`、`derived_from`、`satisfies`、`blocks`、`supersedes`、`changes`）
  - `sources`
- それ以外のキー（`state`、`owner`、`due`、`status`、`tags`、`stale_after` など）だけの変更では、`generated` を進めない
- 新しいキーを2つ加える。どちらもOKFの拡張のキーで、記録と表示だけに使い、計算には使わない
  - `created: { by, at }`：作成した人と日時
  - `modified: { by, at }`：何かを変えた最後の人と日時。内容の変更でも、それ以外の変更でも進める
  - 文書を作るときは、`created`、`modified`、`generated` を同じ値にする
  - すべての型の推奨キーにする。ほかの推奨キーと同じく、`draft` と `deprecated` の文書は調べない（ADR-057）。`validate` は形（`by` と日時）も調べる
  - 既存の文書が `--strict` とプラグインのhookで失敗し始めるので、移行の機能を用意する。`migrate-dates` を広げ、`created` には最初のコミットの日時（author date）を、`modified` には `generated` と同じ値を書く。コミットのない文書は、`created` にも `generated` と同じ値を書く。`generated` の日時が読めない文書は、書き換えずに示す
  - hookは、推奨キーの不足を利用者に尋ねるよう指示している。移行の前に新しい版を入れると、日時を尋ねる件数が多くなる。`CHANGELOG.md` とhookの案内で、先に移行の機能を実行するよう知らせる
- 書き込む機能の扱い
  - `new`、`extract`、`supersede`、`sync`、`meeting`、MCPの `propose_document`：`created`、`modified`、`generated` を書く
  - MCPの `propose_update`：変更の前後で内容を比べる。内容が変わったときだけ `generated` を進める。`modified` は常に進める
  - `assess` の `minor`（言い回しの修正）：`generated` ではなく `verified` を追加する案にする。`stale-generated` の案内とそろえる
  - `stale-generated`：`title`、依存関係のキー、`sources` の変更も、本文の変更と同じく数える
- `list` の擬似的な列 `updated` は、今のまま内容の最終更新を示す。新しいキーは `--columns created.at,modified.at` で読める

## 理由

- 1：ADR-058と同じ規則を広げるだけで、新しい書き方を増やさない。「まだ確認していない」と「値がないと確認した」を区別できる。`null` を書いた記録はgitに残る
- 2：ADR-043は、閉じたリスクを `deprecated` にせず、記録として `state` で表すと決めた。ADR-054・055は、作業の中止を `deprecated` にすると決めた。この2つに矛盾しない分け方である。完了を `deprecated` にすると、`health` が追跡の記録（`derived_from`）を外すよう促してしまう
- 3：未承認の判断や、まだ何も見直していない下書きで、要件や変更が完了したように見える問題がなくなる。見直しの対象からは漏らさない
- 4：Taskを完了にしただけで下流が古くならない。`created` と `modified` を推奨キーにするのは、利用者がまだ少ない今のうちに、すべての文書にそろえるためである。`stale-generated` の規則と一致する。`generated` はOKFのキーで、OKFに準拠するほかのツールもこれで古さを判断するので、名前を変えない。作成と最後の変更の日時も残したいが、計算に使う日時と混ぜると、今の問題が再発するので、別のキーにする

## 検討した他の案

- 1：`owner` などを推奨キーから外す。書き忘れを検出できなくなる。`unknown` のような特別な値を決める。`owner` などの値の型と衝突する
- 2：すべて `state` で表す。`state` の値の一覧を先に全部決める必要があり、ADR-054・055を改めることになる。すべて `deprecated` で表す。完了した作業を `coverage` で数えられず、`health` が追跡の記録を外すよう促す
- 3：`draft` をすべてのコマンドで除く。下書きが見直しの対象から漏れる
- 4：`created` と `modified` を推奨キーにしない。既存の文書の失敗は増えないが、書かれない文書が残り続ける。すべての変更で `generated` を進める。進み具合を変えるたびに下流が古くなる。`generated` を作成日時にし、`updated` で比べる。v1.1.0のバンドルで比較の結果が変わる破壊的変更になり、OKFの定義にも反する。新しいキーの名前を `updated` にする。`list` の擬似的な列 `updated`（内容の最終更新）と名前が衝突し、意味が逆になる

## 残る課題

- 実装と仕様（`docs/spec/schema.md`）への反映。`schema.md` に「概念とコマンドの対応表」を置き、各セルをテストで確かめる
- skillの追従。`adaptrace-change-decision` は、却下に `status: deprecated` も付ける。`adaptrace-risk` は、閉じた値を完了の既定にそろえる。ADR-042に従い、試験の必要度を示して確認を取る
- 内容のハッシュで、`stale-generated` のgitへの依存を減らす（ADR-064）
