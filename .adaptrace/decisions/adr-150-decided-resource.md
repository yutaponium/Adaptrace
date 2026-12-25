---
type: Decision
title: 変更要求の判断に、resourceとそのSHA-256を記録する
decision_state: accepted
depends_on:
  - /decisions/adr-022-resource-freshness.md
  - /decisions/adr-098-meaning-without-body.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-136-records-and-analysis.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-24T13:02:17Z }
modified: { by: claude-code/claude-opus-5-6, at: 2026-12-25T15:07:19Z }
finalized: { agreed_by: human:yutaponium, agreed_at: 2026-12-24, by: claude-code/claude-opus-5-6, at: 2026-12-25T15:07:19Z }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-24T13:02:17Z }
content_sha256: { frontmatter: "v2:79b0c1b6eeac618d9e490575af3aadd3f59ed30538da5414d354e971272561d1", body: "v2:494464c50f44a18493814f56fbd17ce7a4eedd3ee4898481d9dee428094dca8b" }
dependency_versions:
  /decisions/adr-022-resource-freshness.md: { by: claude-code/opus-5.5, at: 2026-11-25T22:00:00+09:00, of: 79b0c1b6/494464c5 }
  /decisions/adr-098-meaning-without-body.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z, of: 79b0c1b6/494464c5 }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 79b0c1b6/494464c5 }
  /decisions/adr-136-records-and-analysis.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z, of: 79b0c1b6/494464c5 }
---

# ADR-150: 変更要求の判断に、resourceとそのSHA-256を記録する

## 状況

- `decide` は、判断した時点の内容を `decisions` の `content` に記録する（ADR-136の6）。`content` は `content_sha256` の短縮形で、`resource` の値もファイルの内容も含まない
- `resource` がローカルのファイルを指していれば、内容の正本はそのファイルである（ADR-134）
- このため、次の不具合がある。2026-12-24に、CLIで再現した
  - 承認の後に `resource` を別のファイルに変え、`review --files` で記録すると、`stale` にも `validate` にも何も示されない。承認していない内容が、承認済みに見える
  - `decide` は、`resource` のファイルが記録したSHA-256と違っていても、判断を記録する。どの内容を判断したかを、後から確認できない
- `resource` を別のファイルに変えると、`set` が `resource_sha256` を削除する。その後の `review --files --meaning-changed` は、`meaning-unchanged` で断られる。意味が変わったことを、依存元に伝えられない

## 決定

### 1. `decisions` の項目に、2つのキーを加える

```yaml
decisions:
  - { state: approved, by: human:sato, at: 2026-12-22T16:00:00+09:00, content: 91be44d0/77c0d2e4, resource: ../files/cr-003.xlsx, resource_sha256: 3f2a…c91e }
```

| キー | 書く値 | 書かない場合 |
| --- | --- | --- |
| `resource` | 判断した時点の `resource` の値 | `resource` がない |
| `resource_sha256` | 判断した時点の `resource_sha256` の値。短縮しない | `resource_sha256` がない。URLなど、ローカルのファイルを指さない場合を含む |

- どちらも `decide` が書く。人には入力を求めない
- `sources` は記録しない。参考にした資料であり、変更要求の内容ではないためである（ADR-134）

### 2. 承認の後の変更を、`changed-after-approval` で警告する

最後の承認の記録と、今の `resource`、`resource_sha256` を比べる。ADR-136の6の条件に、次を加える。

| 承認の後の変化 | 警告 |
| --- | --- |
| 別のファイルかURLに変えた。`resource` を加えた、削除した | する。`verified` があっても消えない |
| 同じファイルを、別の書き方で指した | しない |
| 別の場所を指すが、両方にSHA-256の記録があり、値が同じ（ファイルの移動、名前の変更） | しない |
| 同じファイルの内容が変わり、`review --files` で記録した | しない。本文の誤字の修正と同じ扱いとする |
| 同じファイルの内容が変わり、`review --files --meaning-changed` で記録した | する（今と同じ） |
| 同じファイルでSHA-256の記録が違い、承認と意味の変更の両方より後の `verified` がない（マージなど） | する。本文と同じ扱いとする |

- 比べるのは、文書に書かれた記録だけとする。`validate` は、このためにファイルを読まない。記録のないファイルの変更は、今と同じく `stale` が示す
- 警告は、もう一度 `decide` で判断を記録すると消える

### 3. `decide` は、`resource` のファイルが記録と合わなければ断る

- `resource` のファイルが、`resource_sha256` と違うか、`resource_sha256` がなければ、`unrecorded-change` で断る。先に `review --files` で記録するよう案内する。意味が変わった場合は `--meaning-changed` も付ける
- ファイルがないか読めない場合は、断らない。照合できなかったことを `confirm` で示す。共有フォルダーのファイルなど、記録する人の環境から読めない場合があるためである
- `sources` のファイルは調べない

### 4. 記録のない `resource` のファイルでも、意味の変更を記録できる

- 更新中の文書では、`resource` のファイルに `resource_sha256` がないときも、`review --files --meaning-changed` を受け付ける。ADR-134の6の条件に加える
- `--files` のない `--meaning-changed` の条件は変えない

## 理由

- 承認の対象は、本文だけでなく `resource` のファイルを含む。何を承認したかを記録しなければ、後の変更を判定できない
- 値とSHA-256の両方があれば、別のファイルへの変更と、ファイルの移動を区別できる
- 本文と同じ考え方で判定するので、利用者が覚える決まりが増えない

## 採らなかった案

- `resource` を内容のハッシュに含める：ファイルの移動だけで、依存元がすべて見直しの対象になる。方式 `v2`（ADR-135の5）も変わる
- SHA-256だけを記録する：URLへの変更を判定できない
- `resource` の値だけを記録する：ファイルの移動でも警告が出る。マージで変わった内容も分からない
- `set` で、承認した変更要求の `resource` の変更を断る：変更要求は承認の後も更新を続ける（ADR-136の6）。手での変更とマージも防げない
- `review --files` だけの記録でも警告する：誤字の修正のたびに、もう一度承認が要る
- `decide` が、今のファイルのSHA-256を計算して記録する：文書の `resource_sha256` と食い違い、`stale` の確認を経ずに承認が残る

## 影響

- `format` は変えない。v4.0はリリースしていないので、`decisions` を書いた利用者はいない
- `docs/spec/schema.md`、`schema.en.md`、`CHANGELOG.md`、`specs/004-format3-migration/` を変更する。制限として書いた説明は削除する
- 段階、承認、見直しの対象の決まりは変えない。モデル（`tests/model/`）はファイルを扱わないので、変えない（ADR-146と同じ）。2の表と3、4は、`tests/decide.test.ts` などのテストで確認する
- URLの先の内容が変わったことは、今と同じく分からない
- URLの変更など、`--files` を使えない場合は、本文を変えずに意味の変更を記録できない。依存元に伝えるには、本文に変更の内容を書いて記録する
