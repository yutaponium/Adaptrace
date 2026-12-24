---
type: Decision
title: 依存関係の変更で意味が変わったことを、link --meaning-changed で記録する
decision_state: accepted
depends_on:
  - /decisions/adr-090-link-remove-edit.md
  - /decisions/adr-088-dependency-hash.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-11T03:54:26Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-11T03:54:26Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-11T03:54:26Z }
content_sha256: { frontmatter: "v2:03290351eb58a1f757b12cf1622eb6cfbea97dbfd4676e159125a92f85a447e0", body: "v2:416a8fbea51e4ce1ba12a8451b520aae3eefaa64d923008b47e371a3220436bc" }
dependency_versions:
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 03290351/416a8fbe }
  /decisions/adr-090-link-remove-edit.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T08:47:46Z, of: 03290351/416a8fbe }
---

# 依存関係の変更で意味が変わったことを、link --meaning-changed で記録する

## 背景

- ADR-090で、依存関係を外すだけの `link` は、`modified` と `content_sha256` だけを書く編集にした
- 2026-12-11の3回目の設計のレビューで、次の行き止まりが指摘された
  - 外したことで文書の意味が変わっても、それを記録して依存元に伝えるコマンドがなかった
  - `stamp`、`review --meaning-changed`、`migrate --reviewed --meaning-changed` は、どれも断る。内容が `content_sha256` と同じだからである
  - 依存元に伝えるには、本文を手で変えるしかなかった
- 依存先を追加する `link` の後は、見直しの依頼が残るので、`stamp` で `generated` を書ける。行き止まりは、依頼を書かない「外すだけ」の場合に限られる

## 決定

- `link` に `--meaning-changed` を追加する。MCPの `propose_link` では `meaningChanged: true` である
- 外すだけの変更に付けると、`modified` に加えて `generated` を書く。記録の種類は「意味の変更」（`stamp` と同じ）にする
  - 依存先の見直しはしていないので、`dependency_versions` は外すだけのときと同じく、外した依存先の項目を削除し、ほかは残す
  - 「`verified` を書く前の確認」は行わない。`--ack` は使い方の誤りにする
  - 記録のない文書は、外すだけのときと同じく断る
- `--add` と一緒に付けるときは、`--reviewed` も要る。`--reviewed --meaning-changed` は、`verified` の代わりに `generated` を書く「意味の変わった見直し」にし、「`verified` を書く前の確認」を行う
- `--add` だけ（依頼を書く）と一緒に付けることは、使い方の誤りにする。新しい依存先に照らして見直したことが、意味が変わったという判断の前提だからである。依頼を書いた後に意味が変わったと判断したときは、依頼が残っているので `stamp` で記録できる
- 下書き（`status: draft`）では、使い方の誤りにする。下書きの `link` は、もともと `generated` を書くからである

## 結果

- 依存関係を外したことで意味が変わった文書を、本文を変えずに記録できる。依存元は `stale` に示される
- skillの共通の節の「依存関係を変えるとき」に、`--meaning-changed` を付ける場合を書く

## 検討した案

- `stamp` の拒否の条件を緩め、最新の記録の後に内容を変えた編集があれば受け付ける：`modified` は内容でないキーの変更でも書かれるので、内容を変えた編集かどうかを記録から見分けられない
- `review --meaning-changed` の拒否をなくす：意味を変えていない見直しを、誤って意味の変更として記録するのを防ぐ確認（ADR-086）がなくなる
