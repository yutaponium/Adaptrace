# Contract: 共通の関数

段階、できる操作、見直しの対象は、次の関数だけで判定する（原則VIII）。

## 今ある関数を使う

| 関数 | 使い方 |
| --- | --- |
| `lifecycle`、`phaseOf`（`core/lifecycle.ts`） | 前後の段階。確定した後に固定になるか |
| `copiesOf`、`withCopies`（同じ） | 写しの違いと、書き込む内容 |
| `judge`（`checks/actions.ts`） | `finalize`、`revoke`、`supersede-target`、`amend-target` の可否 |
| `viewedAll`（`core/look.ts`） | 前後の見直しの対象 |
| `outcomeOf`（`core/state.ts`） | 承認、却下、保留 |
| `resourceRecord`、`fileSha256`、`recordResources`（`core/resource.ts`） | ファイルの照合と記録 |
| `permitted`、`copied`（`records/permit.ts`） | 書き込みのコマンドに共通の入口 |
| `writeChanges`、`readSha256`（`cli/shared.ts`） | 順番どおりの書き込み、プレビューとの照合 |

## 加える関数

| 関数 | 層 | 内容 |
| --- | --- | --- |
| `competingOf(lc, path?)` | `core/look.ts` | 競合の一覧。`path` を渡すと、その文書が関係するものだけ |
| `reviewReasonsOf(...)` | `core/impact.ts` | 文書1件の見直しの理由。`stale` もこれを使う |
| `laterThan(lc, path)` | `checks/actions.ts` | 先に取り消す文書。取り消す順に並べる |
| `notYet(is, operation)` | `checks/actions.ts` | 機能4まで使えない操作の拒否。版の `finalize` と `revoke` |
| `agreementOf(...)` | `records/agreement.ts` | 合意した人、日付、根拠の検査 |
| `planFinalize(...)` | `records/finalize.ts` | 確定の計画。書き込む文書、影響、確認する項目 |
| `planRevoke(...)` | `records/revoke.ts` | 取り消しの計画 |
| `effectsOf(before, after, path)` | `records/effects.ts` | 前後のバンドルを比べた影響 |

## 変える関数

- `RULES.revoke`：効力のある文書で改められていれば断る。先に取り消す文書は `laterThan` で求める
- `resourceStates`：固定した文書の、`resource_sha256` のある `resource` を除く。`validate` は別に調べる
- `showDocument`：`NOT_YET` から `finalize` と `revoke` を外し、`notYet` と `competingOf` の結果を加える

## 守ること

- 計画の関数は、ファイルに書かない。CLIとMCPが同じ結果を使う
- `effectsOf` は、段階や見直しを独自に判定しない。前後の判定の違いだけを返す
- 競合の情報を返す関数は、優先の順や推奨を返さない
