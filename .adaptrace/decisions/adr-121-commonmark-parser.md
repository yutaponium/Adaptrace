---
type: Decision
title: Markdownのリンクは、CommonMarkのパーサー（mdast-util-from-markdown）で読む
decision_state: accepted
depends_on:
  - /decisions/adr-012-mcp-server.md
  - /decisions/adr-120-index.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:06:00Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T18:50:29Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T18:50:29Z }
content_sha256: { frontmatter: "v2:ece2443be2b4045e1fb7aa47eeb75e5f73cf489dc5040974efbfedf38d71af65", body: "v2:d470600d7705dc20df1118cde6430249215b83f199aadbdb0ebcfebe6ca67d34" }
dependency_versions:
  /decisions/adr-012-mcp-server.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: ece2443b/d470600d }
  /decisions/adr-120-index.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:40:15Z, of: ece2443b/d470600d }
verified:
  - { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:06:26Z }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:38:23Z }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-15T15:40:15Z }
---

# ADR-121: Markdownのリンクは、CommonMarkのパーサー（mdast-util-from-markdown）で読む

## 状況

- `validate` は、本文のリンクを、行ごとの正規表現で読んでいた。インラインコード、コメント、自動リンクを空白に置き換えてから、残りからリンクを探す方法である
- CommonMarkは、行の先頭から順に読み、エスケープ、インラインコード、HTML、リンクの括弧の優先を、位置で決める。置き換えの順序を固定した正規表現では、この優先の関係を表せない
- ADR-120のコマンド `index` は、同じ読み方で `index.md` の目次の行を探す。そのPRのレビューでは、読み方がCommonMarkと違う箇所の指摘が続いた。たとえば、エスケープした括弧、バッククォート3つで始まるインラインコード、エスケープしたバッククォートである。1か所を修正すると、隣の場合で新しい誤りが出た
- 仕様にも、リスト項目の中の定義、インデントで書いたコードブロック、複数行のHTMLのコメントを「まだ区別しない」と書いていた

## 決定

- 本文のリンクは、CommonMarkのパーサー `mdast-util-from-markdown`（`micromark`）で読む。実行時の依存に加える
- 構文木から、リンク（`link`）と参照形式のリンク（`linkReference`）を集める。参照形式のリンクは、最初の定義のリンク先を、使った行で報告する
- これまでどおり、画像、自動リンク（`<https://...>`）、脚注（`[^1]`）、リスト項目の先頭のチェックボックス（`- [x]`）は、リンクとして扱わない
- コードブロックの行（`log.md` の見出しの確認などで使う）も、同じ構文木から求める
- 解析の時間には上限を設けない。引用、リスト、画像、強調の入れ子が極端に深い本文は、解析に数秒から数分かかる。これは既知の制限とする（メンテナーの判断）
- 理由：Adaptraceが読むのは、利用者自身のリポジトリの文書であり、信頼できない入力ではない。同じパーサーを使うremarkやmarkdownlintなども、こうした入力を防いでいない。パーサーの外の簡単な規則で遅くなる入力を事前に当てる方法は、レビューのたびに、すり抜ける入力か、誤って断る普通の文書が見つかり、収束しなかった（行頭の記号の数、本文の大きさ、コードの除外、角括弧の入れ子の深さを試した）。別のスレッドやプロセスで時間の上限を設けて解析する案は、作りが重く、普段の実行も遅くなるので採らなかった
- 構文木は再帰せずにたどる。深い入れ子でも、スタックはあふれない
- 行番号は、パーサーの行ではなく、LFの数から求める。パーサーは単独のCRも行の終わりとし、先頭のBOMを位置に数えないためである
- 実行時の依存は、`@modelcontextprotocol/sdk`、`zod`、`mdast-util-from-markdown` の3つになる。ADR-012の「実行時の依存は2つ」を、この範囲で変える
- 依存の選定は、メンテナーの判断である

## 理由

- CommonMarkの読み方を自作すると、仕様の数百の例に合わせる必要がある。正しさの基準も、別のパーサーに頼ることになる
- 構文木を使えば、リンクの読み取りは数十行になる。正規表現の組み立て、置き換え、定義の読み取り、括弧の入れ子とエスケープの判定を削除できる
- `mdast-util-from-markdown` は、リンクと定義に、行と列の正確な位置を持つ。`validate` はリンク切れを行番号で報告し、`index` は行番号で目次の行を削除するので、位置が正確である必要がある
- ライセンスはMITである。リリースのビルドでは、同梱したパッケージのライセンスの一覧が自動で作られる（ADR-038）

## 採らなかった案

- 正規表現の修正を続ける：指摘が収束しない
- CommonMarkの手順で読む読み取り器を自作し、参照用のパーサーと突き合わせて試験する：開発が難しく、結局は参照用のパーサーに頼る
- `markdown-it`：依存パッケージは6つと少ない。しかし、リンクの位置を持たず、段落の中の改行を数えて行を求めることになる。インラインコードの中の改行は空白に変わるので、行がずれる場合がある

## 影響

- `validate` の読み方が、CommonMarkに合う。エスケープした括弧を含むリンク、リスト項目の中の定義などを、新たに読む。インラインコードの中のリンクなどは、読まなくなる
- `docs/spec/schema.md` と英語版、`AGENTS.md`、`CHANGELOG.md` を更新する
