# Data Model: 確定と取り消し

データの形式の版は `format: 3` のまま変えない。

## 確定の記録（`finalized`）

```yaml
decision_state: accepted
finalized:
  agreed_by: A社 田中
  agreed_at: 2026-12-22
  basis: /meetings/2026-12-22-review.md
  supersedes: [/decisions/adr-001.md, /decisions/adr-002.md]
  by: human:sato
  at: 2026-12-22T15:00:00+09:00
  revoked: { by: human:sato, at: 2026-12-23T09:00:00+09:00, reason: 合意の前に、誤って確定した }
```

| キー | 型 | 書くコマンド | 条件 |
| --- | --- | --- | --- |
| `by`、`at` | 行為者、UTCとの時差のある日時 | `finalize`、`new --finalize` | 必ず書く |
| `agreed_by` | 文字列 | 同じ | 渡されたとき |
| `agreed_at` | 日付か日時 | 同じ | 渡されたとき |
| `basis` | バンドル絶対パス | 同じ | 渡されたとき |
| `supersedes` | パス。2つ以上ならリスト | `finalize` | 効力が生じたとき。却下では書かない |
| `amends` | パス。1つだけ | `finalize` | 効力が生じたとき。却下では書かない |
| `revoked` | `by`、`at`、`reason` | `revoke` | `reason` は必須。1行の文字列とする |
| `migrated` | `true` | `migrate` だけ | 変えない |

- `finalized` の値は、1行にも複数の行にも書ける。コマンドは、今の書き方にそろえて1行で書く
- `finalized` は内容のハッシュに含めない
- `revoked` に `reason` がない文書も読む。手で書かれた場合に、段階の判定を止めないためである

### 同じ書き込みで変わるキー

| コマンド | 変わるキー |
| --- | --- |
| `finalize` | `finalized`、`modified`。決定と承認では `decision_state`。記録がなければ `resource_sha256`。あれば `status: draft` を削除する |
| `revoke` | `finalized.revoked`、`modified` |
| 写しを書く古い文書 | `status`、`superseded_by`、`amended_by` だけ |

`generated`、`verified`、`content_sha256`、`dependency_versions`、`review_requested`、本文は変えない。

## 状態遷移

`spec.md` のER-001の表に従う。この機能が加える遷移は次の4つである。

| 遷移 | コマンド |
| --- | --- |
| なし → 固定 | `new --finalize` |
| 下書き → 固定 | `finalize` |
| 固定 → 取り消し済み | `revoke` |
| 中止（確定後） → 取り消し済み | `revoke` |

## 影響（`Effects`）

書き込む前と後の違い。どの一覧もパスの順に並べる。

| 項目 | 内容 |
| --- | --- |
| `retired` | 新しく廃止になる文書と理由（置き換え済み、改定元とともに廃止） |
| `restored` | 廃止から戻る文書と、戻った後の段階 |
| `cancelledAgain` | 置き換えがなくなり、人の中止に戻る文書 |
| `amended` | 新しく改められる文書 |
| `noLongerAmended` | 改定の効力がなくなる文書 |
| `toReview` | 新しく見直しの対象になる文書と、その依存先 |

`finalize` だけが示す項目：

| 項目 | 内容 |
| --- | --- |
| `leftOut` | 置き換える古い文書にあって、新しい文書にない依存関係。古い文書、キー、依存先の組 |
| `proposals` | 同じ文書を置き換えるか改める、ほかの下書き |

`revoke` だけが示す項目：

| 項目 | 内容 |
| --- | --- |
| `named` | 取り消す文書を、直接の依存先にしている文書 |

## 競合（`Competing`）

同じ文書について、両立しない2つ以上の決定が効力を持つ状態。キーには書かず、毎回計算する。

| 項目 | 内容 |
| --- | --- |
| `kind` | `replaced-twice`（取り消していない文書を、2つ以上の文書が置き換えている）、`replaces-revoked`（取り消した文書を置き換えている）。`replaces-revoked` では、中止した文書は数えない。ただし、中止した文書を後から置き換えた文書が有効なら数える（ADR-151の3） |
| `of` | 競合の元になる文書 |
| `candidates` | 関係する決定のパス。パスの順に並べる。優先の順ではない |

`show` では、候補ごとに次を加える。

| 項目 | 内容 |
| --- | --- |
| `title`、`decision_state` | 題と判断の結果 |
| `phase`、`reason`、`replacedBy` | 今の段階、廃止の理由、置き換えた文書 |
| `by`、`at` | 確定を記録した人と日時 |
| `agreed_by`、`agreed_at`、`basis` | 合意の記録。なければ `null` |
| `toKeep.commands` | この決定を残すために、順に実行するコマンド |
| `toKeep.kept` | 残る決定。`replaces-revoked` では空のリスト |
| `toKeep.revoked` | 取り消す決定。取り消す順に並べる |
| `toKeep.effects` | 実行した後の、ほかの文書への影響（`Effects`）。`problem` があるときは `null` |
| `toKeep.inEffect` | 残した決定が有効か。残す決定がないか、判定できなければ `null` |
| `toKeep.reopens` | 取り消すと再び生じる別の競合。`kind`、`of`、`candidates` のリスト。なければ空 |
| `toKeep.problem` | 手順を示せない理由。なければ `null`。手順は、最後まで実行でき、競合が解消するときだけ示す。それ以外のときは `problem` だけを示し、`commands`、`kept`、`revoked`、`reopens` は空にする |
| `toKeepNone` | `replaces-revoked` だけ。取り消すだけの場合の手順。形は `toKeep` と同じ |

`replaced-twice` は、候補からの置き換えをどうたどっても同じ1つの文書を通れば、競合に含めない。両立しない決定が残っていないためである。

競合は、`of` ごとに1件とする。元になる文書が取り消し済みなら、置き換えた文書の数に関わらず `replaces-revoked` とする。

`replaces-revoked` の候補は、取り消した文書を置き換えている、後の文書である。`toKeep.commands` には、いったん取り消し、有効に戻った文書を置き換える新しい文書を作って確定する手順を入れる。新しい文書の内容は決まっていないので、`toKeep.effects` は取り消した後の影響とする。取り消すだけの場合の手順も並べて示す。
