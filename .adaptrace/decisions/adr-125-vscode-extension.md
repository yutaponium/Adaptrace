---
type: Decision
title: VS Codeの拡張機能で、人が保存した後にバンドルを検証して表示する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:13:55Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
depends_on:
  - /decisions/adr-060-plugin-mcp-hook.md
  - /decisions/adr-026-adopt-skill.md
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:39:40Z }
content_sha256: { frontmatter: "v2:8b0fbac039f8e04309298e1ccd51fad87d19b2034825daf7843d1481bbb96f43", body: "v2:1a5553cf1c271bef82b2bab9e25351054e5b6f08d3a6c3b43eb93c699959cfbb" }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-17T04:14:04Z }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 8b0fbac0/1a5553cf }
  /decisions/adr-060-plugin-mcp-hook.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T20:01:59+09:00, of: 8b0fbac0/1a5553cf }
---

# ADR-125: VS Codeの拡張機能で、人が保存した後にバンドルを検証して表示する

## 状況

- プラグインのhook（ADR-060）は、Claude Codeのツールが書いた後にだけ動く。人がエディターで文書を書き換えたときは、コミットのpre-commit、CI、週次の確認（`adaptrace-weekly`）まで気付かない
- 人が本文を書き換えると、`content_sha256` と内容が合わなくなる。`review` か `stamp` で記録する必要がある。どちらにするかと、意味が変わったか（`--meaning-changed`）は、書き換えた人にしか判断できない
- 記録が後になるほど、書き換えた人が意図を忘れやすい。保存の直後に知らせれば、記憶が新しいうちに記録できる

## 決定

- VS Codeの拡張機能を、このリポジトリの `editors/vscode/` に置く。最初の版は開発者向けとし、公開はしない
- 最初の版は、表示だけを行う。文書を書き換えない（設計原則6）
  - 保存の後に `adaptrace validate --strict --format json` と `adaptrace stale --format json` を実行し、結果をProblemsパネルに出す。陳腐化した文書は、情報の水準で出す
  - ステータスバーに、記録待ち（`stale-generated`）、陳腐化、それ以外の問題の件数を出す
- 判定はすべてCLIに置く（ADR-026）。拡張機能は、CLIの出力を読んで並べるだけにする。インストール済みの `adaptrace` コマンドを、保存のたびに起動する
- 実行の契機
  - ワークスペースのフォルダの中のファイルの保存。`resource` と `sources` のファイルはバンドルの外にもあるので、フォルダ全体を対象にする
  - バンドルの中のファイルの追加、変更、削除（`FileSystemWatcher`）。エージェントの書き込みでも動くが、表示だけなので害はない
  - 続けて起きたときは、0.4秒待ってまとめる。実行中のCLIは止め、最後の結果だけを出す
- 保存のときに通知やモーダルは出さない。VS Codeの自動保存では、入力が止まるたびに保存されるためである
- バンドルは、各フォルダの `.adaptrace/` とする。設定 `adaptrace.bundle` で変えられる
- 起動するコマンドは、設定 `adaptrace.command` で変えられる。この設定はユーザーの設定だけで変えられるようにする（`scope: machine`）。信頼していないワークスペースでは動かない
- CLIは、ワークスペースのフォルダではなく、拡張機能の保存領域（ユーザーごとのディレクトリ）で起動する。バンドルは絶対パスで渡す。ワークスペースで起動すると、CLIやCLIが起動するプログラム（`bun`、`git`）が、リポジトリの中のプログラムを先に見つけうるためである。また、Bunは作業ディレクトリの `bunfig.toml`（`preload`）と `.env` を読む。保存領域を作れないときは、検証を行わず、理由を表示する。`/tmp` のような共有のディレクトリでは起動しない
- コマンドは、名前ならPATHの絶対パスの項目だけから探し、絶対パスでシェルを通さずに起動する。相対パスは受け付けない。CLIに渡すPATHからも、相対パスの項目を除く
- Windowsでは `.exe` と `.com` だけを起動し、`.cmd` と `.bat` は使わない。`cmd.exe` は、作業ディレクトリのプログラムをPATHより先に探し、引用符の中でも `%NAME%` を展開するためである。`bun add -g` と実行ファイルの配布は、どちらも `.exe` をインストールする
- 型定義の `@types/vscode` を、開発用の依存に加える。実行時の依存は増えない。ビルドは `bun build` で行う

## 理由

- 表示だけなら、自動保存でも作業の邪魔にならず、設計原則6にも触れない
- CLIを毎回起動する形なら、作るのが簡単で、判定がCLIとずれない
- `adaptrace.command` をワークスペースの設定で変えられると、リポジトリの `.vscode/settings.json` が任意のプログラムを実行させられる

## 検討した他の案

- 保存のたびに `stamp` を自動で実行する：設計原則6に反する。見直しかどうかと意味の変化を、人が判断できない
- CLIにLanguage Serverのモード（`adaptrace lsp`）を作り、拡張機能をその薄いクライアントにする：NeovimやJetBrainsでも使え、常駐するので速い。ただし、LSPの実装の依存パッケージが増える。性能か他のエディターの要望が出たら検討する
- 拡張機能を別のリポジトリに置く：CLIの出力形式の変更と同じPRで直せなくなる
- 最初の版から、記録のQuick Fix（`review`、`stamp` を人の操作で実行する）を含める：記録する人（`--by`）の決め方と、未保存のバッファーとの食い違いの扱いを決める必要がある。表示の版の使われ方を見てから加える

## 影響

- 公開（VS Code MarketplaceとOpen VSX）は、メンテナーの確認を取ってから行う。名称とロゴの扱いは `TRADEMARKS.md` に従う
- 次の版の候補：記録のQuick Fix、影響範囲の一覧、`new` と `index` のコマンド、バンドルに記録のないファイルの一覧
- `validate` と `stale` の `--format json` の形を変えるときは、拡張機能も同じPRで修正する
