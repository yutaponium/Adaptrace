---
type: Decision
title: supersedeは更新漏れを隠さず、更新漏れの検出は付け替えだけを除く
decision_state: accepted
depends_on:
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-053-supersede-command.md
  - /decisions/adr-061-basis-for-old-adrs.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-065-review-requested.md
  - /decisions/adr-066-review-request-not-record.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-02T23:58:39Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:15:26+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-03T23:15:26+09:00, sha256: { frontmatter: "v1:8bc22a223720a487dd3d799c3ca9b8a034bf259ae11b44156b07873e21544ea7", body: "v1:1f483b31c634814c12c0971b9de9c63f5c876cd6266357bb94048c2540a76a60" } }
content_sha256: { frontmatter: "v2:3d8fd13783b7b00c0cb4a898668128f549c08929a82b2cfceb80f6f71fdb1315", body: "v2:1f483b31c634814c12c0971b9de9c63f5c876cd6266357bb94048c2540a76a60" }
dependency_versions:
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: 3d8fd137/1f483b31 }
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: 3d8fd137/1f483b31 }
  /decisions/adr-061-basis-for-old-adrs.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00, of: 3d8fd137/1f483b31 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 3d8fd137/1f483b31 }
  /decisions/adr-065-review-requested.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, of: 3d8fd137/1f483b31 }
  /decisions/adr-066-review-request-not-record.md: { by: claude-code/claude-opus-5-5, at: 2026-12-01T23:45:06+09:00, of: 3d8fd137/1f483b31 }
---

# supersedeは更新漏れを隠さず、更新漏れの検出は付け替えだけを除く

## 背景

ADR-063に従い、`validate` の `stale-generated` が、本文に加えて `title`、依存関係のキー、`sources` の変更も数えるようにした。実装の中で、決まっていない点が4つ見つかった。

1. `supersede` は、新しい文書の `generated.at` を今の日時に進める（ADR-053）。更新漏れの検出は、変更を新しい順にさかのぼり、記録がある変更で止まる（ADR-029）。そのため、新しい文書の内容が以前に記録なしで変更されていても、`supersede` の後は警告されなくなる。ADR-053からある動作である
2. ADR-066は、見直しの依頼を追加した変更では、依存関係のキーの変更を数えないとした。しかし、同じ新しい文書で2回目の `supersede` を実行すると、依頼は追加されない（ADR-065）。2回目の付け替えが警告される。一方、人が書いた依頼でも、依存関係のキーの変更がすべて数えられなくなる
3. `supersede` は、新しい文書の `generated.at` が書く日時と同じなら、`generated` を変えない。そのとき `supersedes` などを書き込むと、新しい文書自身が警告される
4. このリポジトリのADR 8件（ADR-001、002、004、006、008、010、012、036）は、ADR-061に従い、`generated` を変えずに根拠（`sources`、`derived_from`）を追加した。新しい判定では、これが内容の変更として警告される

## 決定

- `supersede` は、新しい文書の `generated.at` を進めるとき、その文書に `stale-generated` の警告があれば、使い方の誤りにして書き込まない。利用者が `generated` か `verified` を更新してから、もう一度実行する
  - `generated.at` を進めないとき（新しい文書を変えないとき）は、調べない。更新漏れを隠すことがないためである
  - gitのリポジトリでないとき、浅いclone、gitが履歴を読めなかったときは、`validate` と同じく調べない
- ADR-066の除外は、`supersede` の付け替えそのものに限る。対象は、`supersede` が付け替えるキー（`depends_on`、`derived_from`、`satisfies`、`blocks`）だけである。ADR-066の該当する規則を、この決定で置き換える。依存関係のキーの変更を数えないのは、次のすべてを満たすときだけである
  - 変更後の版に、`by` が `adaptrace/supersede` の依頼があり、その `because` の文書Bがキーの値に含まれる。依頼は、その変更で追加したものでなくてよい
  - 追加した依存先はどれもBで、削除した依存先が1つ以上あり、どれもBが今のバンドルで `supersedes` によって置き換えている文書である。依頼が複数あれば、Bは、それらの依頼が `because` に示す文書のどれかでよい。1つの変更で2回の付け替えをした場合のためである。置き換えの連鎖もたどる。そのコミットの時点の `supersedes` もあわせて読む。後で古い文書を移動しても、過去の付け替えを警告しないためである。今のバンドルと、そのコミットの時点のどちらかで置き換えていれば、付け替えとみなす。付け替えは必ず古い文書を外すので、外さない変更は付け替えではない
- 新しい文書について、HEADにある版の `generated.at` が書く日時と同じで、依存関係のキーなどを変えるときは、`generated.at` の1秒後を書く日時にする。まだコミットしていない文書と、コミットしていない変更で `generated` をすでに進めた文書は、警告されないので、`generated` を変えない。skillは、新しい文書を作った日時を `--at` に渡すためである。`--at` を指定したときは、使い方の誤りにして、より後の日時を求める
- 移動の判定は、内容が同じものに限る。新しい文書の `generated.at` を進めるとき、新しい文書がHEADになく、HEADの文書がコミットされずに削除されていれば、移動して内容も変えたのかを判断できない。履歴を調べられないので、`supersede` は使い方の誤りにして、先にコミットするよう求める。`generated` を進めないときは調べない。文書は、フロントマターのあるファイルで、`index.md` と `log.md` を除く
- 相対パスの依存関係は、各版が当時あったパスから解決する。文書を移動しても、同じ文書を指していれば変更として数えない。依存先の文書を移動してパスを書き換えた場合は、キーの値が変わるので数える。同じ文書かを移動の記録から判定すると、判定がさらに複雑になるためである。利用者は `verified` を追加する
- このリポジトリの8件のADRには、メンテナーの指示で `verified` を追加して、警告を解消する。根拠を確認した記録として扱う。既存の `verified` は残し、リストにして追加する。`modified` も進める。ADR-063のとおり、`modified` は何かを変えた最後の人と日時で、見直しの記録の追加も変更に当たるためである。ADR-029のとおり、`verified` の追加はADRの書き換えに当たらない。本文と `generated` は変えない
- 根拠の追加を、更新漏れの検出の例外にはしない

## 理由

- 1：`supersede` が日時を進めた後では、記録なしの変更を利用者が見つける手段がない。書き込む前に止めれば、意味を変えたのか言い回しだけかを、利用者が判断できる。新しい文書の日時が未来のときも、同じく「先に修正する」誤りにしている
- 2：付け替えと同じ形の変更だけを除くので、人が依頼を書いた変更や、依頼が残る文書を手で変えた変更は警告される。2回目の `supersede` も警告されない
- 3：1秒後にすれば、記録が新しくなり、警告されない。`--at` は利用者が日時を決めているので、変えずに尋ねる
- 4：根拠は依存関係の一部で、`stale` と `impact` の結果を変える。内容の変更として数える方が、ADR-063の定義と一致する。ADRの側は、既にある `verified` の手段で解消できる

## 検討した他の案

- 1：警告を出して書き込む。作業は止まらないが、警告を見落とすと更新漏れが隠れる
- 1：対応しない。`generated` が進むので依存元は `stale` に出るが、記録なしの変更について、利用者が判断する機会がなくなる
- 2：依頼があれば、依存関係のキーの変更をすべて数えない。人が書いた依頼や、依頼が残る間の手での変更も警告されなくなる
- 2：2回目の `supersede` でも依頼の日時を更新する。ADR-065の「同じ新しい文書についての依頼は2つ目を書かない」を改めることになる
- 4：値がなかったキーに根拠を追加しただけの変更は数えない、という例外を設ける。ADR-061と整合するが、判定の例外が増える
- 4：警告を残す。このリポジトリの検証で、8件の警告が出続ける
