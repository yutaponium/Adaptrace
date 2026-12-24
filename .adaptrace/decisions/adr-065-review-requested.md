---
type: Decision
title: Adaptraceが自動で書き換えた文書は、見直しの依頼をフロントマターに記録する
decision_state: accepted
created: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-01T22:25:39+09:00, sha256: { frontmatter: "v1:2db8dfc2e112121f1c2662b6c2737966525a0103ee61b7219548b2baed84dcfa", body: "v1:6cde8e904518b7cc475f36b5c10efb6a59e144d749a17540ffb62552c2277153" } }
depends_on:
  - /decisions/adr-020-verified-review.md
  - /decisions/adr-053-supersede-command.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-064-content-hash.md
content_sha256: { frontmatter: "v2:2a424721ff7a455a34e97588b2f185d1930a3148f9ca4d5ec246ceddeaf95bd3", body: "v2:6cde8e904518b7cc475f36b5c10efb6a59e144d749a17540ffb62552c2277153" }
dependency_versions:
  /decisions/adr-020-verified-review.md: { by: claude-code/opus-5.5, at: 2026-11-25T20:00:00+09:00, of: 2a424721/6cde8e90 }
  /decisions/adr-053-supersede-command.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T00:30:03+09:00, of: 2a424721/6cde8e90 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 2a424721/6cde8e90 }
  /decisions/adr-064-content-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: 2a424721/6cde8e90 }
---

# Adaptraceが自動で書き換えた文書は、見直しの依頼をフロントマターに記録する

## 背景

`supersede --write` は、古い文書を指していた文書の依存関係を、新しい文書へ付け替える（ADR-053）。付け替えた文書の `generated` は進めず、新しい文書の `generated.at` だけを今の日時にする。付け替えた文書を新しい文書より古くして、`stale` の見直しの対象にするためである。

ADR-063は、依存関係のキーの変更を「内容の変更」とし、`stale-generated` で数えると決めた。この2つを合わせると、付け替えた文書が `stale-generated` で警告され、`validate --strict` とプラグインのhookで失敗する。

原因は、日時の比較を、見直しを促す仕組みとしても使っていることにある。`generated.at` は内容の最終更新の記録であり（ADR-063）、自動の変更を見直してほしいという意図は表せない。そのため、次の問題もある。

- `blocks` で付け替えた文書は、`blocks` が見直しを伝えないので、`stale` に出ない
- 付け替えた文書が新しい文書より新しい場合（見直しの後など）は、`stale` に出ない。今は `supersede` が警告を出すだけである

利用者が指示した変更に付随して、Adaptraceが関連する文書を書き換えることは、予期された動作である。必要なのは、自動で書き換えた事実を残し、後から見直せるようにすることである。

## 決定

### 見直しの依頼を記録するキー

- Adaptraceが、利用者が指示した文書以外を自動で書き換えるときは、書き換えた文書に `review_requested` を追加する。OKFの拡張のキーである（OKF 0.2 §4.1）
- 値は項目のリストで、各項目は `by`、`at`、`because` を持つ
  - `by`：書き換えた機能（例：`adaptrace/supersede`）
  - `at`：書き換えた日時。UTCのオフセット付き
  - `because`：書き換えの元になった文書のバンドル絶対パス。`supersede` では新しい文書
- ADR-064を実装した後は、`generated` や `verified` と同じく `sha256` も持つ。値は、書き換えた後の内容のハッシュである

```yaml
review_requested:
  - { by: adaptrace/supersede, at: 2026-12-01T10:00:00+09:00, because: /decisions/adr-070-new-auth.md }
```

### 依頼が残っているかの判定

- 項目の `at` より新しい `generated.at` か `verified.at` があれば、その項目は済んでいる。どちらもなければ、依頼が残っている
- 誰が記録したかは問わない。人が見直して `verified` を追加するか、内容を更新すれば済む

### 各コマンドの扱い

- `stale`：依頼が残っている文書を、日時の比較とは別に、見直しの対象として示す。依存先の型や、依存関係のキーが見直しを伝えるか（`blocks` など）は問わない。理由として `by` と `because` を示す。日時の比較で古いと分かった文書は、これまでどおり示す
- `validate`
  - `stale-generated`：`review_requested` に新しい項目を追加した変更は、記録がある変更とみなす。自動の変更は記録されているので、警告しない
  - 形を検査する。`by` と `at` が必要で、`at` は日時、`because` はバンドル絶対パスとする。`because` の文書がないことは警告しない。依頼の後に削除されることがあるため
  - 依頼が残っていることは、`validate` の警告にしない。見直しの対象を示すのは `stale` の役割である。`--strict` でも失敗にしない
- `impact`、`progress`、`coverage`：今のまま変えない
- `generated` を進める規則は、ADR-063のまま変えない。依頼を記録した変更では、`generated` を進めない。人が内容を確認していないためである。`modified` は進める

### 書き込む機能

- `supersede --write`：依存関係を付け替えた文書に、`review_requested` を追加する。`blocks` で付け替えた文書も含める
  - 新しい文書は利用者が指示した文書なので、これまでどおり `generated` を進め、依頼は記録しない。古い文書は `status: deprecated` を付けるだけなので、依頼は記録しない
  - 付け替えた文書が新しい文書より新しいときの警告は、不要になるので削除する
- `sync`：対象にしない。Backlog.mdで人が行った変更を移すだけで、Adaptraceの判断による書き換えではないため
- `migrate-dates`：対象にしない。日時を補うだけで、内容を変えないため
- `health` と `assess`：更新案を示すだけで、適用は人が決めるので、対象にしない
- 今後、利用者が指示した文書以外を自動で書き換える機能を加えるときは、この決定に従う

### 済んだ項目の削除

- 済んだ項目は、記録として残す。自動では削除しない
- 削除するかどうかは利用者が決める。フロントマターが長くなれば、手で削除してよい。削除しても、gitの履歴に残る

## 理由

- 自動で書き換えた事実と、見直しを促す意図を、日時から切り離して記録できる。`generated` は内容の最終更新という1つの意味だけを持つ（ADR-063）
- データはMarkdownのフロントマターに残り、gitにもほかのファイルにも依存しない。ADR-064の方向と一致する
- `blocks` で付け替えた文書や、新しい文書より新しい文書も、見直しの対象から漏れない
- 済んだかどうかは、`generated` と `verified` の日時から決まる。済んだことを記録する新しい操作は要らない
- 依存先の変更の検出は、これまでどおり日時で比べる。日時による判断を捨てるのではなく、日時では表せない理由を加える

## 検討した他の案

- `stale-generated` が、依存先を後継の文書に替えただけの変更を数えない：`supersede` だけの例外になる。`blocks` で付け替えた文書が `stale` に出ない問題も残る
- 付け替えた文書を、見直すまで `stale-generated` で警告する：規則の例外は要らないが、`supersede` を実行するたびに `--strict` とhookが失敗する
- `supersede` が付け替えた文書に `verified` を書く：`verified` は見直し済みを示すので、見直しの対象から外れてしまう
- 依頼を `log.md` に書く：`stale` が `log.md` の本文を解析することになり、書き方の揺れに弱い。文書を移動したときの追跡も難しい
- バンドルの外のファイル（`.adaptrace/` の状態ファイルなど）に書く：OKFの文書の外に状態を持つことになり、設計原則1に反する
- 済んだ項目を、`propose_update` などが新しい記録を書くときに自動で削除する：フロントマターは短くなるが、利用者が指示していない削除になる
- キーの名前を `needs_review` や `pending_review` にする：済んだ後も記録として残すので、状態を表す名前より、依頼の記録を表す名前が合う

## 残る課題

- ADR-053の「付け替えた文書は新しい判断より古くなり、`stale` が見直しの対象として示す」という仕組みを、この決定で置き換える。新しい文書の `generated` を進めることは変えない
- 実装、`docs/spec/schema.md` への反映、CHANGELOGへの記載
- skill `adaptrace-supersede` と `adaptrace-review` の追従。`stale` の出力に見直しの依頼の理由が加わる。ADR-042に従い、試験の必要度を示して確認を取る
