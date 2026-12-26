# 文書の状態遷移（v4.0）

日本語 | [English](lifecycle.en.md)

v4.0の仕様です。v3.xの動作とは違います。`snapshot`（版の作成）、版の確定、`move`（文書の移動）は、まだ実装していません。コマンドの引数、断る条件、出力は、[スキーマ](schema.md) にあります。決めた理由は [ADR-134](../../.adaptrace/decisions/adr-134-document-lifecycle.md) にあります。

文書は、内容の変え方によって2つのクラスに分かれます。クラスごとに、取りうる状態と、状態を変えるコマンドが決まっています。**状態を変える操作のうち、この文書の表にないものは、すべて断ります。** 状態を変えない操作（`link`、`set`、`stamp`、`move` など）の可否は、ADR-134の「段階ごとにできる操作」で決めています。

| クラス | 文書 | 内容の変え方 |
| --- | --- | --- |
| 更新を続ける文書 | 要件、タスク、リスク、変更要求など | その文書を修正する |
| 書き換えない文書 | 決定、議事録、合意文書など。`snapshot` で作った版 | 確定した後は変えない。新しい文書で置き換えるか、一部を改める |

書き換えない型の一覧は、[ADR-135](../../.adaptrace/decisions/adr-135-amends-and-record-types.md) にあります。

## 更新を続ける文書

```mermaid
stateDiagram-v2
    direction LR
    state "下書き" as draft
    state "更新中" as updating
    state "中止" as cancelled
    [*] --> draft: new
    [*] --> updating: new
    draft --> updating: set --unset status
    draft --> cancelled: set status=deprecated
    updating --> cancelled: set status=deprecated
    cancelled --> draft: set status=draft
    cancelled --> updating: set --unset status
```

| 今の状態 | したいこと | コマンド | 次の状態 |
| --- | --- | --- | --- |
| なし | 登録 | `new` | 下書き、更新中 |
| 下書き | 承認 | `set --unset status` | 更新中 |
| 下書き、更新中 | 修正、見直しの記録、依存関係の変更 | `review`、`stamp`、`link`、`set` | 変わらない |
| 下書き、更新中 | 中止 | `set --set status=deprecated` | 中止 |
| 中止 | 再開 | `set --set status=draft`、`set --unset status` | 下書き、更新中 |

- 更新中から下書きには戻せません。更新中のまま修正します
- 変更要求の承認と却下は `decide` で記録します。状態は変わりません
- 作業の進み具合（`work_state`）が変わっても、状態は変わりません

## 書き換えない文書

「廃止」の枠の中は、廃止になった理由ごとの状態です。理由によって、その後にできることが違います。

```mermaid
stateDiagram-v2
    direction LR
    state "下書き" as draft
    state "固定" as fixed
    state "廃止" as retired {
        state "中止（確定前）" as cancelled_draft
        state "中止（確定後）" as cancelled
        state "置き換え済み" as superseded
        state "改定元とともに廃止" as ended
        state "取り消し済み" as revoked
    }
    [*] --> draft: new、snapshot
    [*] --> fixed: new --finalize
    draft --> fixed: finalize
    draft --> cancelled_draft: set status=deprecated
    cancelled_draft --> draft: set --unset status
    fixed --> cancelled: set status=deprecated
    fixed --> revoked: revoke
    cancelled --> revoked: revoke
    ended --> cancelled: set status=deprecated
    fixed --> superseded: （別の文書）新しい文書の確定
    superseded --> fixed: （別の文書）新しい文書の取り消し
    fixed --> ended: （別の文書）改めた文書の廃止
    ended --> fixed: （別の文書）改めた文書の復帰
```

| 今の状態 | したいこと | コマンド | 次の状態 | ほかの文書への影響 |
| --- | --- | --- | --- | --- |
| なし | 登録 | `new`。版は `snapshot` | 下書き | なし |
| なし | 登録と同時に確定 | `new --finalize`。`supersedes` か `amends` があれば断る | 固定 | なし |
| 下書き | 修正 | `review`、`stamp`、`link`、`set`。版は `snapshot` のやり直し | 下書き | なし |
| 下書き | 確定 | `finalize`。決定と承認は、判断の値（`--decision-state`）が要る | 固定 | `supersedes` の対象は、すべて置き換え済みになる。`amends` の対象は、有効なまま改められる |
| 下書き | 中止 | `set --set status=deprecated` | 中止（確定前） | なし |
| 中止（確定前） | 再開 | `set --unset status` | 下書き | なし |
| 固定 | 見直しの記録 | `review` | 固定 | なし |
| 固定 | 中止 | `set --set status=deprecated` | 中止（確定後） | 置き換えた古い文書は、有効に戻らない |
| 固定、中止（確定後） | 確定の取り消し | `revoke` | 取り消し済み | 置き換えた古い文書が、固定に戻る。人が中止した文書は、中止に戻る |
| 改定元とともに廃止 | 中止 | `set --set status=deprecated` | 中止（確定後） | なし |
| 置き換え済み、取り消し済み | なし | 状態を変えるコマンドはない | なし | なし |

- 固定した文書の本文と題は、誤字も含めて変えません
- どの廃止の状態でも、その文書を `amends` で改めた文書は「改定元とともに廃止」になります
- `supersedes` には、複数の文書を書けます。版は1つだけです。`amends` は1つだけです
- 確定するときに、文書に残っている `status: draft` を削除します（[ADR-151](../../.adaptrace/decisions/adr-151-finalize-checks-and-conflicts.md)）
- 依存先の変化を見直していない文書と、`resource` のファイルを記録と照合できない文書は、確定できません（ADR-151）
- 却下した決定も、`finalize` で固定にします。`supersedes` と `amends` は効力を持ちません
- 版どうしでも、版でない文書どうしでも、遷移は同じです。「改定元とともに廃止」になるのは、版でない文書だけです
- 自分が置き換える文書を、同時に `amends` で指すと、自分も廃止になります。このように、確定しても固定にならない文書の `finalize` は断ります
- 有効な文書で改められているか、中止した後に次の版が確定していれば、`revoke` は断ります。先に、後の文書を取り消します
- 取り消した文書は、下書きに戻せません。決め直すときは、新しい文書を作ります

### 決定の競合

2人が別々に変更し、その結果を合わせると、次の状態になることがあります。1人の操作では生じません。書き込むコマンドが、新しい競合を断るためです。

- 1つの文書を、2つ以上の有効な文書が置き換えている
- 取り消した文書を、別の文書が置き換えている

`validate` は、この状態を `competing-decisions` のエラーで示します。Adaptraceは、どの決定を残すかを決めず、推奨もしません。`show` が、決定ごとに合意の記録と、残すためのコマンドを並べます。決定する立場の人が選び、残さない決定を `revoke` で取り消します（ADR-151）。

## ユースケースとの対応

代表的なユースケースを、コマンドの順序で示します。`tests/model/usecases.test.ts` が、この順序で実行できることと、状態を変えるすべてのコマンドがどれかのユースケースで使われることを確認します。

### 更新を続ける文書のユースケース

| # | ユースケース | 順序 | 最後の状態 |
| --- | --- | --- | --- |
| 1 | 要件を登録し、承認する | `new` → `set --unset status` | 要件：更新中 |
| 2 | 変更要求を承認し、要件に反映する | 変更要求を `new` → `decide` → 要件を `link`、修正、`review` → 依存元を `review` | すべて更新中 |
| 3 | 変更要求を却下する | `decide` → 追加案の項を中止 | 変更要求：更新中、項：中止 |
| 4 | 追加案を後に回し、先に版を合意する | 項を中止 → `snapshot` → `finalize` → 項を再開 | 項：下書き、版：固定 |
| 5 | 作業を止め、後で再開する | タスクを中止 → 再開 | タスク：更新中 |
| 6 | 要件を分割する | 元の要件を修正 → 増えた要件を `new` → 依存元を `link`、`review` | すべて更新中 |

### 版と覚書のユースケース

| # | ユースケース | 順序 | 最後の状態 |
| --- | --- | --- | --- |
| 7 | 指摘を受けて直し、版を合意する | `snapshot` → 項を修正 → `snapshot` → `finalize` | 版：固定 |
| 8 | 次の版を合意する | 項を修正 → `snapshot` → `finalize` | v1：置き換え済み、v2：固定 |
| 9 | 覚書で一部を改め、次の版に取り込む | 項を修正 → 覚書を `finalize` → `snapshot` → `finalize` | v1：置き換え済み、覚書：改定元とともに廃止、v2：固定 |
| 10 | 覚書を差し替える | 新しい覚書を `finalize` → 古い覚書を中止 | 古い覚書：中止（確定後）、新しい覚書：固定 |
| 11 | 誤って確定した版を取り消す | v2を `revoke` | v1：固定、v2：取り消し済み |
| 12 | 取り消すつもりで、誤って中止した | v2を中止 → `revoke` | v1：固定、v2：取り消し済み |
| 13 | 契約を終了する | v1を中止 | v1：中止（確定後） |
| 14 | 版の下書きをやめ、後で続ける | 中止 → 再開 → `finalize` | 版：固定 |
| 22 | マージで抜けた覚書を片付ける | 覚書を中止 | 覚書：中止（確定後） |

### 決定と議事録のユースケース

| # | ユースケース | 順序 | 最後の状態 |
| --- | --- | --- | --- |
| 15 | 議事録を残し、それを根拠に決定する | 議事録を `new --finalize` → 決定を `finalize` | どちらも固定 |
| 16 | 決定を新しい決定で置き換える | 新しい決定を `finalize` → 依存元を `review` | 古い決定：置き換え済み、新しい決定：固定 |
| 17 | 提案を却下する | 却下として `finalize` | 却下した決定：固定、元の決定：固定 |
| 18 | 決定の一部を改める | 改める決定を `finalize` | どちらも固定 |
| 19 | 提案を取り下げ、もう一度提案する | 中止 → 再開 → `finalize` | 決定：固定 |
| 20 | 決定が不要になった | 中止 | 決定：中止（確定後） |
| 21 | 誤って確定した決定を取り消す | `revoke`。先に中止していても同じ | 元の決定：固定、誤った決定：取り消し済み |
