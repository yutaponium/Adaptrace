---
type: Decision
title: 作業と判断の状態を分け、作業の経過を work_events に記録する
decision_state: accepted
depends_on:
  - /decisions/adr-008-okf-alignment.md
  - /decisions/adr-029-no-git-dates.md
  - /decisions/adr-063-semantics.md
  - /decisions/adr-073-finished-states.md
  - /decisions/adr-078-frontmatter-by-tools.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-138-versions-and-finalize.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z }
content_sha256: { frontmatter: "v2:ae4ba6ac13a71a3db8cfc6aa8276ed509bc78b36bb3b3e4e9c53c66a116b7091", body: "v2:c6b04491ec8f40e3062a033b8998bc9ae86bb1f6ca2d282003c71e6cf2d6026d" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: ae4ba6ac/c6b04491 }
  /decisions/adr-029-no-git-dates.md: { by: claude-code/opus-5.5, at: 2026-11-26T01:02:35+09:00, of: ae4ba6ac/c6b04491 }
  /decisions/adr-063-semantics.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T21:52:23+09:00, of: ae4ba6ac/c6b04491 }
  /decisions/adr-073-finished-states.md: { by: claude-code/claude-opus-5-5, at: 2026-12-04T09:06:39Z, of: ae4ba6ac/c6b04491 }
  /decisions/adr-078-frontmatter-by-tools.md: { by: claude-code/claude-opus-5-5, at: 2026-12-07T18:41:55Z, of: ae4ba6ac/c6b04491 }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: ae4ba6ac/c6b04491 }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: ae4ba6ac/c6b04491 }
---

# ADR-136: 作業と判断の状態を分け、作業の経過を `work_events` に記録する

## 状況

- `state` に、2つの意味が混ざっている。作業の進み具合（Task、Risk、Milestoneの `to_do`、`done` など）と、判断の状況（Decision、Change Requestの `accepted`、`approved` など）である。変更要求では、`approved` と `implemented` が同じキーに入る
- 状態を書き換えると、前の状態と変えた日時が残らない。着手から完了までの期間や、担当者の付け替えを、後から調べられない
- v3.0で、記録にgitの日時を使わない方針にした（ADR-029）。一方、分析の構想（ホットスポット、共変更など）は履歴を要する

## 決定

### 1. 記録と分析を分ける

- **記録**：見直しの記録、ハッシュ、`stale`、`progress`、作業の経過。gitに頼らない
- **分析**：ホットスポット、共変更、見直しの遅れなど。記録を読む。gitの履歴は任意の入力として読んでよい。gitがなくても、記録だけで出せる指標は出す
- 変更管理の証跡に要る影響範囲と見積もりは、判断した時点の内容を文書（`Impact Assessment`）に保存する

### 2. `state` を2つのキーに分ける

| キー | 対象 | 意味 |
| --- | --- | --- |
| `work_state` | Task、Issue、Risk、Milestone、変更要求の実施 | 作業の進み具合 |
| `decision_state` | Change Request、Decision、Approval | 判断の状況 |

- 値の一覧は決めない。完了の値の既定（`done`、`closed`、`implemented`）は、`work_state` に使う（ADR-063、ADR-073）
- 文書の段階（下書き、更新中、固定、廃止）とは別の概念である。どちらのキーを変えても、段階は変わらない
- 承認されたか、判断が済んだかは、`decision_state` だけで判定する。完了したかは、`work_state` だけで判定する。2つを混ぜない。却下した後に `work_state` が完了の値になっても、承認とはみなさない
- `conflicts` は、`decision_state` が決着した値の変更要求を、決着済みとする
- どちらも、内容のハッシュに含めない

### 3. `work_state` を正とし、`work_events` に経過を記録する

```yaml
work_state: in_progress
work_events:
  - { event: state_changed, to: to_do, at: 2026-12-20T10:00:00+09:00, by: human:suzuki }
  - { event: assigned, to: sato, at: 2026-12-21T09:00:00+09:00, by: human:suzuki }
  - { event: state_changed, from: to_do, to: in_progress, at: 2026-12-22T10:00:00+09:00, by: human:sato }
```

- 今の状態は、常に `work_state` を読めば分かる。`work_events` からは計算しない
- `work_events` は記録のキーとし、内容のハッシュに含めない。増えても、見直しの依頼は連鎖しない
- 1つの履歴のファイルにはせず、文書ごとに持つ
- 作業の範囲だけを記録する。判断の経緯は、本文と、判断の文書に残す

| 出来事 | 記録するとき |
| --- | --- |
| `state_changed` | `work_state` を変えた |
| `assigned` | `owner` を変えた |
| `due_changed` | `due` を変えた |
| `reviewed`、`responded`、`blocked`、`unblocked` など | 人が `event` コマンドで記録した |

- 標準の一覧にない名前も使える。`work_` のような接頭語は、キーにだけ付け、値には付けない

### 4. コマンドの役割

| コマンド | 動作 |
| --- | --- |
| `new` | `work_state` があれば、`from` のない `state_changed` を記録する |
| `set` | `work_state`、`owner`、`due` を変えると、同じ書き込みで出来事を記録する |
| `event`（新設） | 状態を変えない出来事と、過去の出来事を記録する。`--at` で実際の日時を書ける。`work_state` は変えない |
| コネクタ | 接続先の履歴を引き継ぐ（ADR-137） |
| `validate` | `work_state` が、最後の `state_changed` の `to` と違うとき、`work-state-unrecorded` で警告する。`work_events` のない文書は調べない |

- 自動の記録は、`work_state` を持つ文書だけで行う。設計書や決定の `owner` を変えても、`work_events` には書かない
- 自動の記録を無効にする設定は設けない
- MCPには `propose_event` を加える。`propose_update` は、`set` と同じく変化を記録する案を作る。どちらも書き込まない
- `work-state-unrecorded` は、`state_changed` の記録がない文書では調べない。食い違いがあるときは、今と同じ値を `set` しても `state_changed` を記録し、警告を解消できる
- `set` では、`work_events` を直接変えられない
- 過去の出来事を加えたときは、日時の順に並べる

### 5. 決定の判断と確定をそろえる

決定（`Decision`）と承認（`Approval`）を `finalize` するときは、判断の結果を `--decision-state` で必ず渡す。`finalized` と `decision_state` を、同じ書き込みで書く。

| 判断の結果 | 値の既定 | 文書 | `supersedes` と `amends` の効力 |
| --- | --- | --- | --- |
| 承認 | `accepted`、`approved` | 固定にする | 生じる |
| 却下 | `rejected` | 固定にし、却下の記録として残す | 生じない。古い文書は有効なまま |
| 保留 | `deferred` | 下書きのままにする。`finalize` は断り、`set` で値だけを変える | 生じない |

- 却下した決定は、`satisfies` で要件を指していても、`coverage` に数えない。置き換えや改定をした文書とも、みなさない
- 下書きの決定に、先に依存していた文書は、却下のときに見直しの対象になる。`health` も、却下した決定への依存を示す
- 独自の値は、`adaptrace.yml` の `decision_states` で、承認、却下、保留のどれかに対応させる。一覧にない値では、`finalize` が断る
- 食い違いは、`validate` が `decision-state-mismatch` で警告する。下書きなのに承認か却下の値がある場合と、固定なのに承認でも却下でもない値がある場合である
- 却下した案を、もう一度提案するときは、新しい決定を作る

### 6. 変更要求の判断を、`decide` で記録する

変更要求は、承認の後も更新を続けるので、`finalize` を使わない。判断は、`decide` で記録する。

```bash
adaptrace decide change-requests/cr-003.md --decision-state approved --agreed-by "A社 田中" --agreed-at 2026-12-22 \
  --basis meetings/2026-12-22-週次定例.md --by human:sato --write
```

```yaml
decision_state: approved
decisions:
  - { state: rejected, agreed_by: A社 田中, agreed_at: 2026-12-10, by: human:sato, at: 2026-12-10T15:00:00+09:00, content: 3a1f…/77c0… }
  - { state: approved, agreed_by: A社 田中, agreed_at: 2026-12-22, basis: /meetings/2026-12-22-週次定例.md, by: human:sato, at: 2026-12-22T16:00:00+09:00, content: 91be…/77c0… }
```

- 判断のたびに、`decisions` に1件を追記する。前の判断は消さない。`content` は、判断した時点の内容から計算したハッシュの短縮形である
- 承認の後に、変更要求の意味が変わったら、`validate` が `changed-after-approval` で警告する。範囲や費用が変わったなら、もう一度判断を求める。`changes` に対象を加えたときも警告する。誤字の修正では警告しない
- `set` による変更要求の `decision_state` の変更は断り、`decide` を案内する。起票のときの値（`proposed` など）は、`new` で書ける
- `agreed_by`、`agreed_at`、`basis` は必須にしない。ないときは `validate --strict` が警告する
- `decisions` は記録のキーとし、内容のハッシュに含めない。下流には伝わらない
- 廃止した変更要求は、先に再開する。移行の前の判断は、推測で補わない

### 7. 承認を記録する場所

| 承認の対象 | 記録する場所 |
| --- | --- |
| 変更要求 | その文書の `decisions`（`decide`） |
| 決定、合意した版、契約 | その文書の `finalized`（`finalize`） |
| 対象の文書がない（要員の追加、予算の追加、機材の購入など） | `Approval` を作り、その `finalized` に記録する |

- 1つの `Approval` に書く要求は、1件とする。承認か却下かが、文書ごとに1つに決まるようにするためである。CLIでは判定できないので、型の説明、テンプレート、skillで導く
- 稟議書のように、複数の承認をまとめた書類は、承認の証跡として `Evidence` で登録し、それぞれの文書の `--basis` で指す。1つの稟議で結果が分かれても、文書ごとに記録できる

### 8. 移行

- v4.0の `migrate` が、型を見て `state` を書き換える
  - Task、Risk、Milestone：`work_state`
  - Decision、Approval：`decision_state`
  - Change Request：完了の値なら `work_state`、それ以外なら `decision_state`。完了の値の文書では、判断の状況を推測せず、人に確認する一覧に出す。`decision_state` を書くまで、未決の変更要求として扱われる
  - それ以外の型：書き換えず、人に確認する一覧に出す
- `work_events` は、過去の分を作らない。変えた日時が分からないためである
- 移行の後に残る `state` は、`validate` が警告する
- `list` の `--state` は、`--work-state` と `--decision-state` に分ける

## 理由

- 1つの `state` では、必要な問いに答えられない。承認、却下、保留、着手、完了の順序を7回まで列挙した。`state` だけでも、判断の履歴（`decisions`）を加えても、着手した後に再承認すると、実施の状況が失われる。2つのキーなら、承認、決着、完了、実施中のすべてに答えられる
- キーの名前に意味を持たせると、完了の判定を、作業の状態だけに使える。変更要求の承認と実施も、別々に表せる
- 状態を1つの値で持つと、ファイルを読むだけで今の状態が分かる。`set` や、手での変更とも両立する
- 変化は、書いたときに記録しなければ、後から復元できない。変更前後の値を記録する形なら、プロジェクトごとの値と出来事の対応表が要らない
- 分析だけがgitの履歴を読めば、マージの方法や浅いcloneによる揺れが、記録と判定に影響しない

## 採らなかった案

- `task_state` にする：Risk、Milestone、Issueにも使うので、名前が合わない
- `state` を、最後の出来事から計算する：`set` や手での変更と食い違う。計算の規則を知らないと、今の状態を読めない
- `set` での変更を断り、`event` に一本化する：出来事と状態の対応表が、プロジェクトごとに要る
- `state` を分けず、承認を `decisions` だけに残す：着手した後に再承認すると、着手したことが分からなくなる
- `state` の値を増やす：作業の進み、手番、正式な完了の組み合わせで、値が増え続ける
- 変更要求の判断を、`set` で書く：判断した人、日付、根拠が残らない。前の判断も消える
- 変更要求も `finalize` で固定にする：承認の後に、実施の状況を更新できなくなる
- 1つの `Approval` に、複数の要求を書く：一部だけ却下されたときに、結果を1つの値で表せない
- 稟議書を、`Approval` から `snapshot` で作る：書き換えない型は発行元にできず、例外が要る。社内の書式で作ることが多く、結合した文書を使う場面も限られる
- 却下した決定を、下書きのまま中止する：却下した理由を、変更できる文書に残すことになる
- 自動の記録を無効にできるようにする：履歴に抜けができ、後から埋められない。食い違いの警告も扱いが複雑になる
- `owner` と `due` の変更を、すべての文書で記録する：作業と関係のない履歴が増える
- 履歴を1つのファイルに書く：複数の人が追記して、マージで衝突する

## 影響

- `state` の廃止は、互換性を崩す。v4.0で行い、データ形式の版（`format`）を上げる
- 設計原則4の「進み具合は `state`」を改める。ADR-008の決定1のうち、`state` の部分を改める。`AGENTS.md`、`README.md`、`docs/spec/schema.md`、ガイド、skillを変更する
- フロントマターが長くなる。同じ文書を複数の人が同時に変えると、`work_events` の行がマージで衝突する
- 工数と作業時間の記録は、今後の別のADRで決める
