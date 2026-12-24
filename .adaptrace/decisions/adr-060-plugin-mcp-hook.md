---
type: Decision
title: Claude Codeのプラグインに、MCPサーバーと、書いた後に検証するhookを含める
decision_state: accepted
created: { by: process:git, at: 2026-11-30T19:26:50+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T20:01:59+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T20:01:59+09:00, sha256: { frontmatter: "v1:0c639b93cec66bb9434ae7b508233302ad7a2c68cb0483cf7d867a275dfeef9d", body: "v1:aeb9cf05b465eb70d6df41d834d33421c2229b745bcb3ca1e00cee98b7c2641a" } }
depends_on:
  - /decisions/adr-037-plugin.md
  - /decisions/adr-057-validate-strict.md
content_sha256: { frontmatter: "v2:c7b054788bd4572f7c941e32b09480bc1baa01f6d85493007bf01c45c293961f", body: "v2:aeb9cf05b465eb70d6df41d834d33421c2229b745bcb3ca1e00cee98b7c2641a" }
dependency_versions:
  /decisions/adr-037-plugin.md: { by: claude-code/claude-opus-5-5, at: 2026-11-26T12:41:24+09:00, of: c7b05478/aeb9cf05 }
  /decisions/adr-057-validate-strict.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T18:44:09+09:00, of: c7b05478/aeb9cf05 }
---

# Claude Codeのプラグインに、MCPサーバーと、書いた後に検証するhookを含める

## 決定

- プラグインの `.claude-plugin/plugin.json` の `mcpServers` に、MCPサーバー `adaptrace` を登録する
  - コマンドは `adaptrace mcp --bundle ${CLAUDE_PROJECT_DIR:-.}/.adaptrace --backlog ${CLAUDE_PROJECT_DIR:-.}/backlog`。プラグインと同じ版以降の `adaptrace` コマンドがインストールされていることを前提にする
  - バンドルの場所は、Claude Codeを起動したディレクトリの `.adaptrace/` に固定する。ほかの場所なら、利用者がプラグインのサーバーを `/mcp` でオフにし、自分で登録する
  - リポジトリのルートの `.mcp.json` には書かない。このリポジトリで作業する人にとって、プロジェクトのMCPの設定にもなるためである
- `adaptrace mcp` は、バンドルのディレクトリがなくても起動する。ツールを呼ぶと、探したディレクトリの絶対パスを示し、別の場所ならパスを指定するか、`adaptrace init` で作るよう示すエラーを返す
- プラグインの `hooks/hooks.json` に、hookを置く。スクリプトは `hooks/adaptrace-check.sh`
  - ファイルを書きうるツール（`Write`、`Edit`、`MultiEdit`、`NotebookEdit`、`Bash`、MCPのツール）の前（`PreToolUse`）に、プロジェクトの `.adaptrace/` にあるファイルの一覧と内容のチェックサムを、ツールの呼び出しごとに記録する。後（`PostToolUse` と、失敗したときの `PostToolUseFailure`）に、チェックサムが変わっていれば、`adaptrace validate .adaptrace --strict` を実行する
  - 限界：ツールの実行中に利用者が変更した内容も、そのツールの変更として扱う。バックグラウンドで実行したコマンドの書き込みは検出できない。ツールを呼ぶたびにバンドルのファイルを読むので、文書が多いと時間がかかる
  - `adaptrace` がないか検証に失敗したときは、Claude Codeには伝えず、セッションごとに1回、利用者に表示する（`systemMessage`）
  - ファイルの更新日時では比べない。ファイルシステムによっては精度が粗く、書き込みを見逃すためである
  - ツールの入力（パスやコマンド）から書き込みを推測しない。`cd` した後の書き込み、heredoc、シンボリックリンクを含むパス、Windowsのパスなど、推測では漏れや誤りが出るためである。読むだけのコマンドでは、ファイルが変わらないので実行しない
  - プロジェクトは、Claude Codeを起動したディレクトリとする。そこに `.adaptrace/` がなければ、そのgitのルートとする。どちらにもなければ、何もしない
  - 問題があれば、終了コード2でClaude Codeに伝える
  - `occurred_at` の不足は、時刻が分からなければ残してよいと伝える（ADR-059）
  - 設定の `env` で `ADAPTRACE_HOOK=off` にすると、何もしない

## 理由

- エージェントが文書を直接書くことは、指示だけでは防げない（ADR-057）。プラグインに含めれば、インストールするだけで検出できる
- MCPサーバーを含めると、エージェントが `propose_document` を使えるようになる。ファイルを直接書く理由が減る
- `adaptrace` コマンドを使えば、skillと同じ版のCLIを使う。プラグインのコードを `bun` で直接起動する案は、実行ファイルでインストールした利用者がBunを持たないため取らない
- プラグインは、利用者が有効にしたすべてのプロジェクトで動く。バンドルのないプロジェクトで、MCPサーバーの起動の失敗やhookの通知を出さないようにする
- Claude Codeには、プラグインのhookを個別に停止する設定がない。環境変数で停止できるようにする。MCPサーバーは `/mcp` で個別に停止できる

## 検討した他の案

- プラグインのコードを `bun ${CLAUDE_PLUGIN_ROOT}/src/cli.ts` で起動する：`adaptrace` のインストールが要らない。ただし、Bunが必要で、skillが使うCLIと版がずれることがある
- バンドルの場所を環境変数で変えられるようにする：設定の展開の仕様に頼る部分が増える。使われ方を見てから検討する
- hookを含めず、ガイドの設定例だけにする：設定の手間がかかり、使われにくい
- ツールの入力から書き込みを判定する：コマンドの書き方によって、漏れと誤りが出る。レビューで何度も指摘を受けた
