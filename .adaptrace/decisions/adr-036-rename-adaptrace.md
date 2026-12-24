---
type: Decision
title: 名前をAccordantからAdaptraceに変え、柔軟な意思決定と硬い開発プロセスをつなぐツールと説明する
decision_state: accepted
sources:
  - title: Microsoftの「Accordant」（.NETのモデルベーステストのフレームワーク）
  - title: 名前の調査（npm、GitHub、Web検索、J-PlatPat。2026-11-26）
created: { by: claude-code/opus-5.5, at: 2026-11-26T11:46:22+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-26T11:46:22+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T11:46:22+09:00 }
verified: { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:86045823d873e5b7cde4f0b0dd8dd388422df69e2e8943edb046a09a9e738c5f", body: "v1:6d346a3365e2ce595dd297402872581390cc429365996429bf75123d06119d4c" } }
content_sha256: { frontmatter: "v2:66d75184e5098e6e4c976b02739aa222d45a8e1cf467380a8ab4bee9c22a9ed8", body: "v2:6d346a3365e2ce595dd297402872581390cc429365996429bf75123d06119d4c" }
---

# 名前をAccordantからAdaptraceに変え、柔軟な意思決定と硬い開発プロセスをつなぐツールと説明する

## 決定

- プロジェクトの名前を「Accordant」から「Adaptrace」に変える。リポジトリを公開する前に変える
- 名前を含む識別子をすべて変える。互換性は持たせない
  - コマンド `adaptrace`、既定のバンドルの場所 `.adaptrace/`、環境変数 `ADAPTRACE_LLM`、MCPのサーバー名 `adaptrace`
  - 提案の `generated.by` の既定 `adaptrace/<version>`、`sync` の `--resolve` の値と出力
  - skillの名前 `adaptrace-*`
- 記録（ADR、`log.md`、`CHANGELOG.md` のリリース済みの節）は書き換えない。古い名前のまま残す。`CHANGELOG.md` のまだリリースしていない節は、新しい名前で書き直す。新しい名前でリリースするため
- READMEの考え方の説明を改める。柔らかいのは、柔軟でアジャイルな意思決定である。硬いのは、旧来のシステム開発のプロセス（契約、要件定義書、ベースライン、変更管理の手続き）である。Adaptraceは、この2つをつなぐ
- 名前は、変化に適応する（adapt）ことと、その変化を追跡する（trace）ことを表す

## 理由

- Microsoftが、同じ名前の開発者向けのOSS「Accordant」を2026年3月から公開している。.NETのモデルベーステストのフレームワークである。利用者の層が重なり、検索でも向こうが先に出る。npmの `accordant` も、別のライブラリが使っている
- 公開した後に名前を変えると、利用者のバンドルの場所や設定も変える必要がある。公開の前なら、利用者への影響がない
- 2026-11-26に調べた範囲では、「Adaptrace」という名前のソフトウェアは、npm、GitHub、Web検索で見つからなかった。同じ名前の商標も見つからなかった。米国とカナダはWeb検索で調べた。日本はJ-PlatPatで、メンテナーが調べた
- READMEの以前の説明（「柔らかい意思と、硬いシステムを調和させる」）は、硬いものをシステムと読める。メンテナーの意図は、旧来の開発プロセスである

## 検討した他の案

- 名前を変えずに公開する：上の理由で、検索と名前の混同の問題が残る
- ほかの名前：Yuisho（由緒）は、伝統的な印象が強く、システム開発の支援ツールに合わない。Tsugite（継手）は、同じ名前の研究のツールがある。Ripplegraph、Tetherline、Shinayakaなども検討した
- 旧来のバンドルの場所 `.accordant/` も読めるようにする：公開の前で、既存の利用者がいないので、互換性は持たせない
