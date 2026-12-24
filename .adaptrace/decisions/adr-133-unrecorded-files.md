---
type: Decision
title: 記録のないファイルを一覧にするコマンドを加える
decision_state: accepted
depends_on:
  - /decisions/adr-022-resource-freshness.md
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-125-vscode-extension.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-19T19:05:07Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-19T20:11:37Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-19T20:11:37Z }
content_sha256: { frontmatter: "v2:4e3142316a100e0482a6982e20b698641b81b1b5d5ba35dff743f2279eb458f4", body: "v2:d86ee33bf7487f4362deaea92bf3267e3c4b55705283ac8cc8438a098435e085" }
dependency_versions:
  /decisions/adr-022-resource-freshness.md: { by: claude-code/opus-5.5, at: 2026-11-25T22:00:00+09:00, of: 4e314231/d86ee33b }
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: 4e314231/d86ee33b }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: 4e314231/d86ee33b }
  /decisions/adr-125-vscode-extension.md: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z, of: 4e314231/d86ee33b }
---

# ADR-133: 記録のないファイルを一覧にするコマンドを加える

## 状況

- Markdown以外のファイル（ExcelのWBSなど）は、代わりの文書の `resource` か `sources[].resource` で指して管理する（ADR-022）
- 代わりの文書を作り忘れたファイルは、どのコマンドも示さない。ファイルが変わっても `stale` に出ないので、気付く機会がない
- 仕様と計画は `specs/002-unrecorded-files/` にある。この記録は、そのうち設計に関わる判断の理由である

## 決定

- 新しいコマンド `adaptrace unrecorded` とMCPのツール `unrecorded_files` を加える。どの文書からも指されていないファイルを一覧にする。書き込まない
- ファイルを指すかの判定は、`stale` と同じ関数（`resolveLocal`）で行う。同じファイルについて、`stale` は指されているとみなし、この一覧は指されていないとみなす、という食い違いを起こさない
- 対象の範囲はワークスペース全体とする。ルートの既定は、バンドルに `.git` という名前のエントリがあればバンドル自身、バンドルの親にあれば親、どちらにもなければバンドル自身とする。`--root` で変えられる
- `.gitignore` は、gitのコマンドを使わず、ファイルとして読む。書き方はgitignore(5)に合わせる。`.git/info/exclude` と `core.excludesFile` は読まない
- 管理しないと決めたファイルは、`adaptrace.yml` の新しいキー `unrecorded_exclude` に、`.gitignore` と同じ書き方のパターンで書く。`format` は変えない。設定は手で書く
- `unrecorded_exclude` は `parseConfig` とは別に読む。読めないときに止まるのは、この一覧だけにする
- 一覧が出ても、終了コードは0にする。断るのは、除く範囲が分からないときだけにする。対象は、`adaptrace.yml` か `unrecorded_exclude` が読めないとき（`invalid-config`）と、`.gitignore` が読めないとき（`unreadable-file`）である。`format` は見ない
- MCPのツールは入力を受け付けない。ルートは既定だけにする
- パスは書いたまま比べ、シンボリックリンクは解決しない。バンドルは書いたままのパスでルートの下になければならない（実装のレビューの後、メンテナーの判断。`specs/002-unrecorded-files/research.md` のR8）

## 理由

- `health` は文書についての提案で、この一覧はファイルについての指摘である。対象の範囲もバンドルの外に広がる。`health` に入れると、`health` のJSONの形とskill「adaptrace-health」の手順が変わる
- ルートを常に親にすると、`adaptrace.yml` がリポジトリのルートにある配置では、リポジトリの外を読む。gitを使わないプロジェクトでは、ホームディレクトリ全体を読み、入力のないMCPのツールがそのファイル名を返す（実装のレビューの指摘、メンテナーの判断）。`.git` の有無はファイルの並びだけで決まり、gitの履歴も日時も使わない（ADR-029）
- `.gitignore` をgitの書き方で読めば、利用者は既存の `.gitignore` をそのまま使える。gitのコマンドを使わないので、どの環境でも同じ結果になる。実行時の依存パッケージは増やさない
- 除外の判断はバンドルの設定であり、ワークスペースの `.gitignore` とは分けたい。書き方を `.gitignore` に合わせれば、新しい書き方を覚えずに済む
- `parseConfig` を厳しくすると、パターンの誤りで、すべてのコマンドが止まる。`validate` と `stale` は、`format` が読めないときも終了コード0で動く（2026-12-20に確認）ので、それにそろえる
- 終了コードを0にするのは、`stale` と `health` と同じである。コードのリポジトリでは件数が多くなりやすく、0以外にすると、導入した直後からCIが失敗し続ける
- MCPのツールに任意のルートを渡せると、エージェントがワークスペースの外のファイル名の一覧を得られる

## 採らなかった案

- `health` の項目にする：上の理由
- `stale --unrecorded` にする：`stale` は文書の一覧で、出力の形が違う
- gitのコマンドでリポジトリのルートと除外を求める：環境とgitの状態で結果が変わる
- 依存パッケージ `ignore` を使う：実行時の依存パッケージを増やさない決まりがある（ADR-012）
- `.adaptraceignore` のような別のファイル：設定の置き場所が増える
- `adaptrace config --set unrecorded_exclude` を作る：リストへの追加と削除の操作が要り、範囲が広がる。後の版で検討する
- `validate` で `unrecorded_exclude` の誤りを警告する：`validate` は今も `adaptrace.yml` を検査していない。拡張機能は `validate --strict` を実行するので、警告がエラーになる

## 影響

- `adaptrace.yml` に任意のキー `unrecorded_exclude` が増える。古いバージョンは読まずに動く
- VS Codeの拡張機能での表示は、別のPRで加える（`specs/002-unrecorded-files/` のUS2）
