---
type: Decision
title: 一部の改定を amends で表し、書き換えない型を決める
state: accepted
depends_on:
  - /decisions/adr-008-okf-alignment.md
  - /decisions/adr-061-basis-for-old-adrs.md
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-086-content-baseline.md
  - /decisions/adr-092-dependency-versions.md
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-138-versions-and-finalize.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:54:03Z }
modified: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:54:03Z }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:54:03Z }
content_sha256: { frontmatter: "v1:fb59ec8d724fe1f06287e6f6418aa5cf5b8d5618de68b305f2ee8ffe3189c248", body: "v1:5ebc7abea8b802596f3cc87b2b96584924247c2d7abbeb9da0e97c4c8f04f047" }
dependency_versions:
  /decisions/adr-008-okf-alignment.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: fb59ec8d/5ebc7abe }
  /decisions/adr-061-basis-for-old-adrs.md: { by: claude-code/claude-opus-5-5, at: 2026-11-30T19:36:35+09:00, of: fb59ec8d/5ebc7abe }
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: fb59ec8d/5ebc7abe }
  /decisions/adr-086-content-baseline.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T00:10:02Z, of: fb59ec8d/5ebc7abe }
  /decisions/adr-092-dependency-versions.md: { by: claude-code/claude-opus-5-5, at: 2026-12-11T02:48:05Z, of: fb59ec8d/5ebc7abe }
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:54:02Z, of: fb59ec8d/5ebc7abe }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T18:54:02Z, of: fb59ec8d/5ebc7abe }
---

# ADR-135: 一部の改定を `amends` で表し、書き換えない型を決める

## 状況

- 文書を全部置き換えるときは `supersedes` で表せる。一部だけを改めた関係は、依存関係で表せない
- 例：ADR-114はADR-112の一部を改めた。ADR-112に依存するADR-113とADR-118には、改定が伝わらない
- 固定した文書は、意味を変えられない（ADR-134）。一部の改定を、別の文書で表す手段が要る
- 契約の変更覚書、RFPの追補や質疑回答書など、発注側のPMOとSIerのPMの実務でも、一部の改定は普通に起きる
- 書き換えない文書の決まりは、今はADRの運用だけにある。フロントマターへの追加を、ADR-029、ADR-061、ADR-068、ADR-086で順に例外として認めてきた

## 決定

### 1. 依存関係のキー `amends` を加える

- 新しい文書が、改める古い文書を `amends` で指す。関係の正本は、新しい文書の側だけに書く
- `amends` は `depends_on` の意味を含む。新しい文書は古い文書を前提にする
- 古い文書を `amends` で指したとき、古い文書の依存元すべてを見直しの対象にする。全部の置き換えではないため、依存関係の行き先は変えない
- `impact` と `progress` は、改める文書から、改められた文書の依存元へもたどる。改められた文書そのものは、見直しの対象に含めない。変更要求で決定の一部を改めたときに、下流まで確認できるようにするためである
- 改定（`amends`）のある文書を置き換えるときは、有効な改定を一覧で示す。改定の内容を新しい文書に含めたかは、人が確認する。改定の文書は元の文書を指したまま残し、見直しの対象にする。版を置き換えるときは、覚書を対象にしない
- `amends` を持つ文書を置き換えるときは、新しい文書も同じ文書を `amends` で指す。指していなければ、`finalize` が断る
- 改定の文書が、さらに置き換えられるか改められたときは、`amends` をさかのぼり、元の文書の依存元も見直しの対象にする。`impact` と `progress` も、同じようにたどる
- `amends` は、改める文書が下書きの間だけ書ける。効力は、`finalize`（ADR-138）で固定になるときに、1回だけ生じる
- 下書きに書いた `supersedes` の効力も、同じく `finalize` で生じる
- 固定になった後は、`amends` の追加も削除もできない。書き忘れたときは、新しい文書で置き換える
- `amends` で指せるのは、固定の段階で、却下されていない文書だけとする。確定した決定や議事録と、確定した版の文書が対象になる
- 改める文書と改められる文書の型は、違ってもよい。要件定義書の版を、覚書（`Agreement`）で改めることがあるためである
- 版の文書を改めるときは、発行元の該当する条項を修正し、下流にはその条項から伝える（ADR-139）

### 2. 逆向きの印は、表示用の写しとする

- 改定と置き換えの正本は、新しい文書の `amends` と `supersedes` である。効力は、新しい文書だけで判定する（ADR-134）
- `finalize` と `supersede` は、古い文書に `amended_by`、`superseded_by` を写しとして書く。`superseded_by` には、`status: deprecated` を合わせて書く。古いファイルだけを開いた人に、改定や置き換えが分かるようにするためである
- 写しは、どの判定にも使わない。`validate` が、計算した結果との違いを示す
- 写しは記録のキーとし、内容のハッシュに含めない。固定した文書にも書ける
- 移行の前からある `supersedes` には、効力が生じる。古い文書が廃止になっている組では、`migrate` が古い文書に写しを書く。`finalized` を書く文書（6を参照）には、`finalized.supersedes` も書く。下書きのまま移す文書には書かない。**新しい文書が下書きでないのに、古い文書が廃止になっていない組があれば、`migrate` は書き込みを断り、一覧を示す。** そのまま移すと、有効な文書が廃止になるためである。移行の前に、人が古い文書を廃止にするか、`supersedes` を外す
- 今の `validate` は、`superseded_by` を書き間違いとして警告する（ADR-047）。この警告をやめる

### 3. 書き換えない型を決める

- 書き換えない型の文書は、`finalize` で確定する。`finalized` がなければ下書き、あれば固定の段階とみなす。できる操作は、ADR-134の表に従う
- 既定の一覧：`Decision`、`Approval`、`Meeting`、`Communication`、`Agreement`、`Impact Assessment`、`Evidence`、`Status Report`、`Request for Proposal`、`Proposal`
- 一覧は `adaptrace.yml` の `record_types` で変えられる
- 提案中の決定と、確定前の議事録は下書きである。`status: draft` は付けなくてよい。議事録などをすぐに確定するときは、`new --finalize` を使う
- 計画書やベースラインのための「版の型」は設けない。更新中の文書から、`snapshot` で版を作り、`finalize` で確定する

### 4. 新しい型を加える

| 型 | 内容 |
| --- | --- |
| `Agreement` | 契約、覚書、SOW、SLA |
| `Approval` | 人、物、費用、期間、契約に関わる決定で、権限を持つ人の承認が要るもの。1つの文書に、要求を1件だけ書く。対象の文書がすでにあれば作らない（ADR-136） |
| `Clause` | RFP、提案書、契約の条項。版の発行元のディレクトリに置き、更新し続ける |
| `Request for Proposal`、`Proposal` | RFPと提案書 |
| `Impact Assessment` | 判断した時点の影響範囲と見積もり |
| `Evidence` | テスト結果や、承認された稟議書などの証跡 |
| `Status Report` | その時点の報告 |
| `Issue` | 課題とQ&A。更新し続ける |
| `Design`、`Glossary`、`Deliverable List` | 設計書、用語集、納品物の一覧。更新し続ける |
| `Incident Report`、`Lessons Learned`、`Insight`、`Quotation` | 障害報告、教訓、分析の結果、見積書 |

- `Decision` は、計画の範囲の中での決定（範囲内の仕様の変更、ADR、技術の選定）に使う
- `Spec` は、SDDのコネクタとともに加える（ADR-137）
- `Interpretation` と `Work Log` は、今後の別のADRで決める

### 5. 内容のハッシュを、方式 `v2` に移す

`amends` は依存関係のキーなので、内容に含める。`v1` の対象は固定されているため、新しい方式を加える。

- 方式 `v2` は、`v1` の対象に `amends` を加えたものとする。本文側の計算は変えず、方式の名前だけをそろえる
- `migrate` が、全文書の `content_sha256` を `v2` で計算し直す。固定した文書も対象にする。書き換えるのは記録だけで、内容は変わらないためである（ADR-086と同じ扱い）
- 内容のハッシュがあり、今の内容と合わない文書が1つでもあれば、何も書かずに断り、一覧を示す。計算し直すと、未確認の変更を記録済みとして隠してしまうためである。ハッシュが不正な文書と、安全に書き換えられない文書があるときも断る
- 一度も記録していない文書には、ハッシュを付けない。移行の後も `missing-content-hash` の警告が残る
- その記録は、移行の前のバンドルで `migrate <文書> --reviewed` を実行して行う。意味が変わったときは `--meaning-changed` を付ける。残っている見直しの依頼を済ませないときは `--keep-requests` を付ける。見直しでない変更は、`stamp` に当たる `--stamp` で記録する。`review` と `stamp` は、今と同じく、今の形式のバンドルだけを扱う
- `dependency_versions` の `of` は、文書自身の内容から計算したハッシュの短縮形である。移行の前の値と合う項目だけを、`v2` の値に書き換える。そろえないと、見直し済みの文書が、すべて見直しの対象になる
- 移行の後に、`v1` の値は残らない。移行の前のブランチをマージして、古い形式の文書が入ったときは、`validate` が示し、`migrate` がその文書だけを同じ条件で移す。版の `snapshot.members` は、方式に左右されない本文のハッシュを持つので、書き換えない

### 6. 移行は、コマンドとskillで分担する

| 担当 | 行うこと |
| --- | --- |
| `migrate` コマンド | 計算で決まる書き換え、移行の前に要る記録、人の確認が要る項目の一覧。バンドル全体の移行は、1回の実行でまとめて行う |
| skill `adaptrace-migrate`（新設） | 移行の前の確認、`migrate` のプレビューの説明、一覧の項目を利用者と1件ずつ決めて書くこと、移行の後の検証 |

- 今後、データ形式や内容のハッシュの方式を変えるときも、同じ分担にする。方式を変えたら `format` を上げ、`migrate` で全文書をそろえる
- `migrate` は、1つ前の `format` から順に移す。古い形式の処理は、形式の版ごとに分けてAdaptraceの中に残し、`migrate` だけが使う。古い版の実行ファイルは呼び出さない
- 判断の要らない書き換えを、skillに書かない（ADR-026）
- 書き込む前に、gitの未コミットの変更があれば断る。gitを使わない場合は、バンドルのコピーを作るよう案内する
- 書き込みは1ファイルずつなので、途中で失敗することがある。失敗したら、gitかコピーで移行の前の状態に戻し、もう一度実行する。エラーに、その手順を示す。`adaptrace.yml` は最後に書くので、途中の状態は移行済みとみなされない
- 決定と承認は、`state` が承認か却下の値なら `finalized` を書く。ほかの書き換えない型は、`status: draft` がなく、内容の記録があれば書く。`by` と `at` は `generated` の値とし、`migrated: true` を付ける。合意した人や日付は推測しない
- `dependency_versions` には、依存先の今の効力を加える。移行しただけで、見直しの対象が増えないようにするためである
- `format` は1段階ずつ移す。v2.xのバンドルは、先に `format: 2` にして書き込み、記録のない変更を記録してから、`format: 3` に移す
- 移行の前に、全員の環境とCIをv4.0に上げる。古い版は、新しい形式を正しく比較できないためである。プレビューにも示す

## 理由

- 全文書の方式をそろえると、どの文書も同じ決まりで検査できる。今後の変更でも、同じ手順を使える
- 一部の改定を依存関係で表せば、改定が依存元に伝わる。固定した文書の本文を書き換えずに済む
- 正本を一方に置いたまま逆向きの写しを持つと、古い文書の側からも改定が分かる。写しは判定に使わないので、食い違っても結果は変わらない
- 対象を固定の段階に限ると、更新中の文書の通常の修正と、改定が混ざらない
- 型だけで固定とみなさず、`finalize` を必ず通すと、手で作った決定、空の文書、移行の前から提案中の決定に、例外を設けずに済む
- 書き換えない決まりを型の性質にすると、キーを加えるたびに例外を決めずに済む

## 採らなかった案

- 書き換えない型の文書を、`finalized` がなくても固定とみなす：確定した文書と、手で作っただけの文書を区別できない。最初の記録、本文のない文書、再開に、それぞれ例外が要る
- 固定した文書にも、`link` で `amends` を加える：確定した後に、改定の範囲が変わりうる。起案中と確定後で、下流に伝わる時点も分かれる
- `new` で登録するときに `amends` の効力を生じさせる：文書を1つ作るだけのコマンドが、ほかの文書にも書き込むことになる
- `amends` を持つ文書だけを `v2` にする：移行は要らないが、2つの方式が混在し続ける。方式を増やすたびに、組み合わせが増える
- 記録のない変更がある文書だけを、`v1` のまま残して移行する：`v1` と `v2` を、移行の後も両方検査することになる
- `review` と `stamp` が、移行の前のバンドルも扱えるようにする：ふだんのコマンドに、古い形式の処理が入る
- `amends` を、内容のハッシュに含めない：手での書き換えに気付けない
- 双方の文書に関係を書く：書き忘れや食い違いが起きる
- `depends_on` と本文の決まりで表す：機械で見直しの対象を示せない
- すべての文書を `amends` の対象にする：更新中の文書は、その場で修正すればよい
- 計画書やベースラインを、書き換えない「版の型」にする：`snapshot` と役割が重なる。同じ型の文書が、更新中のこともある

## 影響

- 全文書の `content_sha256` が変わるので、移行のコミットの差分が大きくなる。移行だけのコミットに分けるよう、skillで案内する
- skillが1つ増えて、13になる。新しいskillなので、試験が必要である（ADR-042）
- 依存関係のキーを加えるので、v4.0で行う。`docs/spec/schema.md`、`migrate`、`validate`、`impact`、`link`、`supersede` を変更し、`finalize` を加える
- 新しい型の推奨キーとテンプレートは、実装のときに決める
- 過去の改定には `amends` を付けない。ADR-114とADR-112などである。固定した文書には書けず、改定の経緯は `depends_on` と本文に残っているためである
- `AGENTS.md` の、ADRを書き換えない決まりを、書き換えない型の決まりに合わせる。ADRは、承認されたら `finalize` で確定することも加える
- OKFだけを読むほかのツールには、確定前の決定が下書きであることが伝わらない。`status: draft` を任意で付ければ伝わる
