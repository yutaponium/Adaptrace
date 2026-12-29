# Contract: 共通の関数

段階、できる操作、未完了、暫定版、合意していない変更、最後に合意した内容は、次の関数だけで判定する（原則VIII、ER-018）。

## 今ある関数を使う

| 関数 | 使い方 |
| --- | --- |
| `lifecycle`、`phaseOf`、`amendedBy`、`copiesOf`（`core/lifecycle.ts`） | 段階、改定、古い文書の写し |
| `lookOf`、`differences`、`writeLooks`、`untoldReason`（`core/look.ts`） | 前の版と変更要求の見え方 |
| `reviewReasonsOf`（`core/impact.ts`） | 項の見直しの理由 |
| `conceptHash`、`baselineHash`（`core/hash.ts`） | 本文のハッシュと、方式の確認 |
| `fileSha256`、`resourceRecord`、`resourceStatesOf`（`core/resource.ts`） | ファイルの照合 |
| `judge`（`checks/actions.ts`） | `snapshot-source`、`finalize`、`revoke` などの可否 |
| `changedSinceApproval`（`checks/lifecycle-check.ts`） | 承認の後に変わった変更要求 |
| `permitted`、`copied`、`copiesIn`（`records/permit.ts`）、`effectsOf`（`records/effects.ts`） | 書き込みの入口と、影響 |
| `settle`、`readSha256`（`cli/shared.ts`） | 順番どおりの書き込みと、プレビューとの照合 |

## 加える関数

| 関数 | 層 | 内容 |
| --- | --- | --- |
| `readSnapshot`、`withSnapshot` | `core/snapshot.ts` | `snapshot` のキーを読み書きする。形の誤りを返す |
| `readOrigin` | `core/origin.ts` | `origin` を読む。形の誤りを返す |
| `contentsOf(bundle, dir)` | `core/contents.ts` | `index.md` から、章と項の並び、載っていない文書、重複を求める |
| `latestVersion`、`agreedOf`、`changedSinceAgreement` | `core/agreed.ts` | 最新の版、最後に合意した内容、印 |
| `provisionalOf(lc, path)` | `core/agreed.ts` | 暫定版の理由。暫定版でなければ `null` |
| `leftOut(lc, path)` | `core/agreed.ts` | 確定した版の記録にない改定。`validate` が使う |
| `rewriteBody(...)`、`bodyTargets(...)` | `core/rewrite.ts` | 見出しの段、リンク先、定義の名前を、位置を指定して書き換える |
| `copyWhole(from, to, sha256)` | `core/write-file.ts` | ファイルを写し、SHA-256を確認する |
| `unfinishedOf(lc, path)` | `checks/unfinished.ts` | 項の未完了の理由。`snapshot` と `finalize --member` が使う |
| `versionIssues(bundle)` | `checks/version-check.ts` | 版の `validate` の検査 |
| `assemble(...)` | `records/assemble.ts` | 項の本文を1つに結合する |
| `planFileCopies(...)` | `records/file-copies.ts` | 写す場所と、置き換えの可否 |
| `requestsFor(...)`、`planSnapshot(...)` | `records/snapshot.ts` | 変更要求の収集と、版の計画 |
| `memberChecks(...)` | `records/members.ts` | `--member` の検査と、改めた条項の一覧 |

## 変える関数

- `judgeNow`、`notYet`、定数 `SNAPSHOT`：削除する。呼び出し元は `judge` を使う
- `laterThan`、`revokeOrder`：中止した版では、同じ発行元の有効な別の版を加える
- `versionAsTarget`：候補の項か発行元を加える
- `writeLooks`：版の文書では、`supersedes` の対象も書く。`reviewedTargets` は変えない
- `planFinalize`：版では、`notReviewed` の検査を行わない。版と改定の検査を加える
- `writeChanges`、`settle`：書き込まないが、読んだときと同じでなければならないファイルを受け取る。写しを最初に置く
- `refusedInNew`、`refusedKey`：`origin` を許す
- `orphans`、`coverage`、`list`、`unrecorded`：版と発行元の扱いを加える
- `showDocument`：`NOT_YET` から `snapshot-source` を外す

## 守ること

- 計画の関数は、ファイルに書かない。CLIとMCPが同じ結果を使う
- `agreed.ts` の結果は、バンドルごとに1回だけ計算する
- `rewriteBody` は、書き換えない部分を1文字も変えない
