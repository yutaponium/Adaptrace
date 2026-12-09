---
type: Decision
title: OKF 0.2に合わせてフロントマターの書き方を決める
state: accepted
sources:
  - title: OKF 0.2
    resource: https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md
created: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
modified: { by: adaptrace/2.0.0, at: 2026-12-09T17:29:24Z }
generated: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00 }
verified:
  - { by: human:yutaponium, at: 2026-11-26T00:22:00+09:00 }
  - { by: claude-code/claude-opus-5-5, at: 2026-12-03T09:00:00+09:00, sha256: { frontmatter: "v1:566c7c9ddd51477198c8891752ce70dffb71f0ff1c510b6cab5c1f833ae58c9b", body: "v1:007d48ece5a00f0e1c82b8f017df19c7b9b6545ebcc14d798daaec5adb4e389e" } }
content_sha256: { frontmatter: "v1:566c7c9ddd51477198c8891752ce70dffb71f0ff1c510b6cab5c1f833ae58c9b", body: "v1:007d48ece5a00f0e1c82b8f017df19c7b9b6545ebcc14d798daaec5adb4e389e" }
---

# OKF 0.2に合わせてフロントマターの書き方を決める

> 注：2026-11-23に文言だけを修正した。決定の内容は変えていない。

## 決定

[OKF 0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md)と食い違っていたREADMEの設計案を、次のように改める。

1. **進み具合は `state` で表す。** `status` はOKFのライフサイクル（`draft` / `stable` / `deprecated`）にだけ使う
2. **最終更新は `generated: { by, at }` で記録する。** 古い `timestamp` も読めるようにするが、validateは警告を出す
3. **依存関係のキーのパスは `/` で始めるバンドル絶対パスで書く。** そのファイルからの相対パス（`../` など）も読める
4. **`type` は単語の頭を大文字にする**（`Requirement`、`Change Request`）。小文字の書き方にはvalidateが警告を出す

## 理由

- `status` と `timestamp` はOKF 0.2で意味が決まっており、流用すると他のOKFツールが誤って解釈する
- OKFはパスを「`/` で始まればバンドルのルートから、それ以外はファイルからの相対」と解釈する。READMEの例の `requirements/security-mfa.md` は、OKFの規則ではファイルからの相対パスになってしまう
- `type` の書き方をOKFの例（`Metric`、`BigQuery Table`）とそろえると、他のバンドルと混ぜても見た目が統一される
