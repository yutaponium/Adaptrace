---
type: Decision
title: 日付だけの `occurred_at` も、`validate --strict` で失敗にしない
decision_state: accepted
created: { by: process:git, at: 2026-11-30T20:53:15+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-11-30T20:58:32+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-11-30T20:58:32+09:00, sha256: { frontmatter: "v1:ad5ff0c6298846f5d10b21eaa0a5f13932407b4d21403a2d57d67231792baffa", body: "v1:23e09855a9bdca87df597dbc6ce1c645d1ae554096941ca777134c4d257cbfaa" } }
depends_on:
  - /decisions/adr-052-meeting-keys.md
  - /decisions/adr-059-occurred-at-warning.md
content_sha256: { frontmatter: "v2:e7447b2995712fe9801cfd4fb6562d38e898d59075b04123f8e2ebf01efa82a8", body: "v2:23e09855a9bdca87df597dbc6ce1c645d1ae554096941ca777134c4d257cbfaa" }
dependency_versions:
  /decisions/adr-052-meeting-keys.md: { by: claude-code/claude-opus-5-5, at: 2026-11-29T02:58:31+09:00, of: e7447b29/23e09855 }
  /decisions/adr-059-occurred-at-warning.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:24:26+09:00, of: e7447b29/23e09855 }
---

# 日付だけの `occurred_at` も、`validate --strict` で失敗にしない

## 決定

- 日付だけの `occurred_at`（`2026-11-20`）は、これまでどおり `invalid-datetime` の警告にする。ただし、メッセージで「日付はあるが時刻がない」と示す
- `validate --strict` は、この警告で終了コードを変えない
- `received_at` や `stale_after` に日付だけを書いた値と、実在する日付でもない `occurred_at` は、これまでどおり `--strict` で失敗にする

## 理由

- ADR-052は、時刻が分からなければ日付だけの `occurred_at` を残すと決めた。skill `adaptrace-minutes` も、そのように書く
- ADR-059は、時刻が分からない会議で `--strict` が失敗し続けないよう、`occurred_at` がない場合を免除した。日付だけの場合を免除しないと、ADR-052に従ったバンドルが `--strict` で失敗し、hookがエージェントに推測した時刻を書かせるおそれがある
- 仕様の監査（2026-11-30）で、この食い違いが見つかった

## 検討した他の案

- skill `adaptrace-minutes` を改め、日付だけの値を本文に移して `occurred_at` を消す：ADR-052の決定を変えることになる。会議の日がフロントマターから失われ、`list` で日付順に並べられなくなる
- 日付だけの値を正しい値として認める：`invalid-datetime` の規則を変えることになる。時刻を補うよう促す警告は残したい

ADR-059の「検討した他の案」で先送りした「日付だけを書けるようにする」に対する決定である。
