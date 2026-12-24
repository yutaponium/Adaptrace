---
type: Decision
title: supersede で新しい文書の generated を進めるときは、by も --by にする
decision_state: accepted
depends_on: /decisions/adr-053-supersede-command.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:04:04Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:09:50Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T09:09:50Z }
content_sha256: { frontmatter: "v2:93964d024f3e492b8d60cfe5c62580eb8b6a246e3fe0db93c258ace6dc24e805", body: "v2:192e2d1501d69239da7d3da5bc2fa37230bc3bf0a6a546cc5a22e01106e49e32" }
dependency_versions:
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: 93964d02/192e2d15 }
---

# supersede で新しい文書の generated を進めるときは、by も --by にする

## 背景

- `supersede` は、新しい文書が古い判断の役割を引き継ぐので、新しい文書の `generated.at` を進める（ADR-053）。`generated.by` は変えなかった
- そのため、新しい文書を書いた人が、置き換えの日時に内容を変えたという記録になっていた。実在しない記録で、依存元はこの記録を版として比べる
- `supersede` の `--by` は、置き換えを判断した人を記録するために必須にした（2026-12-13、メンテナーの判断）。`generated.by` だけが、その人を記録していなかった
- 2026-12-13の5回目の設計のレビューで指摘された

## 決定

1. `supersede` で新しい文書の `generated` を進めるときは、`by` を `--by` の値にする。`at` は今までどおり、書く日時にする。ADR-053の「`generated.by` は変えない」を改める
2. `generated` のほかの項目は、今までどおり残す
3. 書く日時が今の `generated.at` と同じ時点のときは、`generated` を進めないので、今までどおり書き換えない。skillは、同じ取り込みで作った文書と同じ日時で置き換え、それらを見直しの対象にしない。`by` だけを書き換えると版が変わり、それらの文書が `stale` に出るためである

## 結果

- 新しい文書の `generated` が、置き換えを判断した人と日時を示す
- 版の `by` が変わるが、版は等しいかどうかだけで比べるので、`stale` の結果は変わらない
