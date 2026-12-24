---
type: Decision
title: 議事録からの抽出は、新しい文書の下書きだけを作る
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-10-29T15:00:00+09:00 }
depends_on: /decisions/adr-013-llm-assess.md
verified: { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00, sha256: { frontmatter: "v1:ee17bf5f019fa099ae7836dc822eb4b5b2fd4ece47996657b37a842e9b8f6feb", body: "v1:cf3edbfa33f44a9fadb6687cdda6a7b2bf5b6a83045a65a3ddb42f26d647032e" } }
content_sha256: { frontmatter: "v2:71238ab0e74965bcf5eefb6b609f5ed53354ed30df8af1b8ce8567dd58fa1f6e", body: "v2:cf3edbfa33f44a9fadb6687cdda6a7b2bf5b6a83045a65a3ddb42f26d647032e" }
dependency_versions:
  /decisions/adr-013-llm-assess.md: { by: claude-code/opus-5.5, at: 2026-10-29T12:00:00+09:00, of: 71238ab0/cf3edbfa }
---

# 議事録からの抽出は、新しい文書の下書きだけを作る

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

- `accordant extract <議事録>` で、議事録で決まったこと・割り当てられた作業・要件・リスクを、Decision・Task・Requirement・Risk（とAcceptance、Milestone）の新しい文書の下書きにする
- LLMはADR-013と同じく、`--llm` か `ACCORDANT_LLM` のコマンドで呼ぶ。LLMがなければ使えない（使い方の誤りとして扱う）。エージェントはMCPの `extract_context` で材料を受け取り、`propose_document` で下書きを作成する
- 下書きはすべて `status: draft` にし、`derived_from` で議事録を指す。`generated.by` は `--by` で指定する（既定は `accordant/<バージョン>`）
- 既定では表示するだけにする。`--write` を付けると新しいファイルだけを作成する。既存のファイルは変更しない。作成する直前にファイルができていたら失敗する
- パスは型ごとのディレクトリと、LLMが返すASCIIの `id` から作成する。`id` が使えなければ `<議事録の名前>-<番号>` にし、すでにあれば `-2` などを付ける
- 既存の文書の一覧をLLMに渡し、重複を作らず既存の文書にリンクさせる。下書きどうしのリンクは `#<id>` で書かせ、パスに変換する
- 下書きはまとめて検証し、存在しない依存先などは問題として示す

## 理由

- 既存の文書を変えないので、設計原則「ユーザーの文書を勝手に書き換えない」を守ったまま、新しいファイルの作成は人の明示的な操作（`--write`）で済ませられる。`sync --write` と同じ考え方
- `status: draft` にすれば、人が読んで `stable` にするまで「未確認」だとわかる
- `derived_from` で議事録を指せば、議事録を訂正したときに `impact` と `assess` で見直せる
- 日本語の題からファイル名を作ると扱いにくいので、ASCIIの `id` をLLMに考えさせる

## 検討した他の案

- `--write` を設けず、差分だけを出す：原則に最も忠実だが、新しいファイルを1つずつ手で作成する手間が大きい
- 既存の文書の更新案も出す：便利だが、判定は `assess` の役目と重なる。今回は新しい文書に絞った
- 議事録の本文に決定事項の書式（`決定:` など）を決めて、LLMなしで抜き出す：確実だが、議事録の書き方を縛る
