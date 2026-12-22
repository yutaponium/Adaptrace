---
type: Decision
title: v4.0は、決まりをモデルで検査しながら、専用のブランチで開発する
state: accepted
depends_on:
  - /decisions/adr-129-spec-kit-pilot.md
  - /decisions/adr-131-speckit-existing-rules.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-138-versions-and-finalize.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:30:45Z }
modified: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:30:45Z }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:30:45Z }
content_sha256: { frontmatter: "v1:6e937fdb27c43c4008b5330fd53b4e7784b34b43b7235d13f404eb6c8e4fa429", body: "v1:9a0cda3bba075ef956fdef523207c4a217e04e31548e8d04049d49300fe0f8f2" }
dependency_versions:
  /decisions/adr-129-spec-kit-pilot.md: { by: claude-code/claude-opus-5-5, at: 2026-12-18T17:22:23Z, of: 6e937fdb/9a0cda3b }
  /decisions/adr-131-speckit-existing-rules.md: { by: claude-code/claude-opus-5-5, at: 2026-12-18T19:15:26Z, of: 6e937fdb/9a0cda3b }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:30:42Z, of: 6e937fdb/9a0cda3b }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:30:42Z, of: 6e937fdb/9a0cda3b }
---

# ADR-140: v4.0は、決まりをモデルで検査しながら、専用のブランチで開発する

## 状況

- v4.0で、文書の段階と版、確定と取り消し、一部の改定、状態の分割、コネクタを加える（ADR-134〜ADR-139）。データの形式と多くのコマンドが、同時に変わる
- これらを1つずつv3.xに加えると、途中の版だけに必要な条件分岐が増える。条件の漏れで、レビューを繰り返すおそれがある
- Spec Kitの2回目の試行（`specs/002-unrecorded-files/`）では、既存の規則を先に書き出しても、レビューで端のケースの指摘が続いた
- 文書の段階、依存関係、版の組み合わせは多く、文章を読むだけでは矛盾に気付きにくい。決まりだけを小さなプログラムにして検査したところ、仕様案の決まりの不備が複数見つかった

## 決定

### 1. ブランチ

- `v4.0` ブランチを `main` から作り、v4.0の変更はこのブランチに向けたPRで進める
- v3.xの不具合は `main` で修正してリリースし、`main` を `v4.0` にマージする
- v4.0の機能がそろってから、`v4.0` を `main` にマージしてリリースする。途中の版はリリースしない

### 2. モデル

- 決まりのモデルを `tests/model/` に置く。`bun test` で、短い検査を毎回実行する

| ファイル | 内容 |
| --- | --- |
| `lifecycle.ts` | 段階、依存関係、版、承認、確定、取り消しの決まり |
| `walk.ts` | 操作を無作為な順序で実行し、1手ごとに、常に成り立つべきことを確認する |
| `mutants.ts` | 決まりを1つずつ外し、検査が違反を見つけることを確認する |
| `states.ts` | 状態の持ち方ごとに、コマンドの問いに答えられるかを、操作の順序を列挙して比べる |

- 実際のコマンドを作るときは、同じ操作をモデルとコマンドの両方で実行し、結果が一致することをテストで確認する
- モデルは、リリースするCLIに含めない。`src/` からも読み込まない

### 3. constitutionに原則を加える

- 原則VIII：段階、できる操作、見直しの対象の判定は、1か所の共通の関数に置く。コマンドは、判定の結果だけを使う
- 原則IX：決まりの不具合は、ADRとモデルを先に修正し、その後でコードを修正する。個別のコマンドに例外を加えて対処しない

### 4. 機能の順序

機能ごとにSpec Kitの仕様を作り、次の順に進める。

1. 共通の部品：段階と操作の判定、依存先の見え方、複数の文書への書き込み
2. `format: 3` への移行、`state` の分割、`decide`
3. `finalize`、`revoke`、置き換えと一部の改定
4. `snapshot` と、要件定義書の原本との対応
5. `move`
6. `work_events`、`event`、Backlog.mdのコネクタ

skillとドキュメントの変更は、それぞれの機能に含める。

## 理由

- 一度に切り替えると、途中の版のための条件分岐と移行が要らない
- 決まりの組み合わせは、モデルなら数秒で多くの順序を試せる。違反があれば、そこまでの操作の並びが示される
- 決まりを外したときに検査が違反を見つけることも確認するので、検査が働いていることが分かる
- TypeScriptで書くと、既存のテストと同じ環境で実行でき、依存パッケージを増やさない

## 採らなかった案

- v3.xで段階的に出す：途中の版だけの条件分岐と、版ごとの移行が増える
- `main` で進める：v3.xの不具合の修正をリリースするときに、作りかけの機能が混ざる
- TLA+やAlloyなどの形式仕様記述の言語を使う：新しいツールと言語が必要になる。今の規模では、TypeScriptのモデルで足りる
- モデルを `src/` に置き、コマンドから使う：実装と検査が同じコードになり、誤りを見つけられない

## 残る制約

- 無作為の探索なので、違反がないことの証明ではない
- `move`、コネクタ、移行、ファイルの原本と写しは、まだモデルに含めていない。それぞれの機能の計画で、含めるかを決める
- モデルとADRの文章が一致しているかは、人が確認する
