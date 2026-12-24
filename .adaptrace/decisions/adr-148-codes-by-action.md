---
type: Decision
title: 段階を理由に断るコードを、対処の種類ごとに分ける
decision_state: accepted
depends_on:
  - /decisions/adr-107-refusal-json.md
  - /decisions/adr-134-document-lifecycle.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T14:36:49Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T14:36:49Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T14:36:49Z }
content_sha256: { frontmatter: "v2:41d0402fd2c064c48015a0272246019ddcdaab6acc32e10c380d3416287da80b", body: "v2:cd5d1fcfc109154d295965b4f7787fb34c665b9267c06ac44f633dd44ef15e53" }
dependency_versions:
  /decisions/adr-107-refusal-json.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T19:50:40Z, of: 41d0402f/cd5d1fcf }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 41d0402f/cd5d1fcf }
---

# ADR-148: 段階を理由に断るコードを、対処の種類ごとに分ける

## 状況

- 操作の判定（ADR-134）は、段階を理由に断るとき、どの場合も `phase-not-allowed` を返す。対処の種類（`action`）は `fix-command` だけである
- 実際の対処は、別のコマンドを使う、人がファイルを戻す、2つ以上の方法から人が選ぶ、何もしない、の4種類がある。PR #203のレビューで、`fix-command` では合わない場合が見つかった
- 1つのコードには、対処の種類を1つだけ対応させる（ADR-107）
- 今の `link` と `supersede` は、廃止した文書を別のコード `deprecated-document` で断る。廃止は段階の1つなので、同じ理由に2つのコードがある

## 決定

メンテナーの判断（2026-12-23、`specs/004-format3-migration/spec.md` のFR-028）。

段階を理由に断るコードを、次の4つに分ける。

| コード | `action` | 使う場合 |
| --- | --- | --- |
| `phase-not-allowed` | `fix-command` | 別のコマンドを使うか、別の文書を対象にする |
| `phase-fix-by-hand` | `fix-by-hand` | 人が、ファイルか記録を正しい状態に戻す |
| `phase-ask-person` | `ask-person` | 代わりの方法が2つ以上あり、人の知識で選ぶ |
| `phase-nothing-to-do` | `nothing-to-do` | すでに求める状態か、変えるものがない |

- 方法が複数あっても、文書の型などから1つに決まるときは `phase-not-allowed` とする
- 次に実行するコマンドを示すのは、`phase-not-allowed` のときだけとする
- 確定していない文書を取り消す（`revoke`）ときは、中止を案内する。取り消しの目的に合う方法は、中止だけだからである
- `deprecated-document` は廃止する。廃止した文書の依存関係を変える `link` は `phase-ask-person`、廃止した文書を新しい文書に指定した `supersede` は `phase-not-allowed` とする
- `deprecated-target` は残す。段階ではなく、依存先の選び方を示すコードだからである
- 循環（`dependency-cycle`）と、段階を判定できない文書（`record-to-fix` など）のコードは変えない

## 理由

- エージェントが、メッセージを読まずに次の行動を決められる。人が選ぶ場合に、勝手にコマンドを変えて実行し直すことを防ぐ
- コードと対処の種類の対応が、ADR-107のまま保たれる

## 採らなかった案

- `phase-not-allowed` のまま、`action` だけを場合ごとに変える：1つのコードに対処の種類が2つ以上できる。ADR-107の決まりに合わない
- 段階ごとにコードを分ける（固定、廃止など）：同じ段階でも対処が違うので、次の行動が決まらない

## 影響

- `deprecated-document` を読むツールは、変更が要る。互換性のない変更として、`CHANGELOG.md` に書く
- `docs/spec/schema.md` の「断るときの出力」の表に、4つのコードを加える
