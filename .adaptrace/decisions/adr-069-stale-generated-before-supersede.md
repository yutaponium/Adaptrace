---
type: Decision
title: 新しい文書に更新漏れがあれば、supersedeは書き込まない
state: accepted
depends_on:
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-053-supersede-command.md
  - /decisions/adr-061-basis-for-old-adrs.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-066-review-request-not-record.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-02T23:58:39Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-02T23:58:39Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-02T23:58:39Z }
---

# 新しい文書に更新漏れがあれば、supersedeは書き込まない

## 背景

ADR-063の日時の記録の後半として、`validate` の `stale-generated` が、本文に加えて `title`、依存関係のキー、`sources` の変更も数えるようにした。実装の中で、決まっていない点が2つ見つかった。

1. `supersede` は、新しい文書の `generated.at` を今の日時に進める（ADR-053）。更新漏れの検出は、変更を新しい順にさかのぼり、記録がある変更で止まる（ADR-029）。そのため、新しい文書の内容が以前に記録なしで変更されていても、`supersede` の後は警告されなくなる。ADR-053からある動作である
2. このリポジトリのADR 8件（ADR-001、002、004、006、008、010、012、036）は、ADR-061に従い、`generated` を変えずに根拠（`sources`、`derived_from`）を追加した。新しい判定では、これが内容の変更として警告される

## 決定

- `supersede` は、新しい文書の `generated.at` を進めるとき、その文書に `stale-generated` の警告があれば、使い方の誤りにして書き込まない。利用者が `generated` か `verified` を更新してから、もう一度実行する
  - `generated.at` を進めないとき（同じ日時のときなど）は、調べない。更新漏れを隠すことがないためである
  - gitのリポジトリでないときと、浅いcloneでは、`validate` と同じく調べない
- このリポジトリの8件のADRには、メンテナーの指示で `verified` を追加して、警告を解消する。根拠を確認した記録として扱う。ADR-029のとおり、`verified` の追加はADRの書き換えに当たらない。本文と `generated` は変えない
- 根拠の追加を、更新漏れの検出の例外にはしない

## 理由

- 1：`supersede` が日時を進めた後では、記録なしの変更を利用者が見つける手段がない。書き込む前に止めれば、意味を変えたのか言い回しだけかを、利用者が判断できる。新しい文書の日時が未来のときも、同じく「先に修正する」誤りにしている
- 2：根拠は依存関係の一部で、`stale` と `impact` の結果を変える。内容の変更として数える方が、ADR-063の定義と一致する。ADRの側は、既にある `verified` の手段で解消できる

## 検討した他の案

- 1：警告を出して書き込む。作業は止まらないが、警告を見落とすと更新漏れが隠れる
- 1：対応しない。`generated` が進むので依存元は `stale` に出るが、記録なしの変更について、利用者が判断する機会がなくなる
- 2：値がなかったキーに根拠を追加しただけの変更は数えない、という例外を設ける。ADR-061と整合するが、判定の例外が増える
- 2：警告を残す。このリポジトリの検証で、8件の警告が出続ける
