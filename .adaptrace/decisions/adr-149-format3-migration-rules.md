---
type: Decision
title: format 3への移行の細則を決める
decision_state: accepted
depends_on:
  - /decisions/adr-082-entry-check.md
  - /decisions/adr-135-amends-and-record-types.md
  - /decisions/adr-136-records-and-analysis.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-23T15:38:06Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-6, at: 2026-12-23T15:38:06Z, migrated: true }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-23T15:38:06Z }
content_sha256: { frontmatter: "v2:e7eec0c5c6fb5740ae50a8981c645a314a0b3b68448c6fa9ca4fda73ffcdf0d7", body: "v2:c074d598b4d8a067be891a7c978356d760a7f4a7914577379e7d5148f730e83a" }
dependency_versions:
  /decisions/adr-082-entry-check.md: { by: claude-code/claude-opus-5-5, at: 2026-12-08T17:58:45Z, of: e7eec0c5/c074d598 }
  /decisions/adr-135-amends-and-record-types.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:04Z, of: e7eec0c5/c074d598 }
  /decisions/adr-136-records-and-analysis.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z, of: e7eec0c5/c074d598 }
---

# ADR-149: format 3への移行の細則を決める

## 状況

- `format: 3` への移行の大枠は、ADR-135とADR-136で決めた。移行で、文書が有効か廃止か、どの文書に置き換えられたか、どの文書が見直しの対象かを変えない
- 置き換えの組み合わせごとの扱いと、断るときの案内は、移行の機能の仕様で決めることにしていた（ADR-135の2、ADR-140）
- v3.xの `supersede` は、古い文書に `status: deprecated` だけを書く。人が中止した文書と区別できない
- v3.xの `stale` は、廃止した依存先を比べない。確認済みか、見落としかは、記録から分からない

## 決定

メンテナーの判断（2026-12-23、`specs/004-format3-migration/spec.md`）。

### 1. `format` は1段階ずつ進める

- `format` がないか `1` のバンドルでは、`migrate --write` は `format: 2` までを書いて終わり、次に実行するコマンドを示す。`format: 2` のバンドルでは、`format: 3` までを書く
- 間で、差分をコミットし、記録のない変更を記録する
- `format: 3` への移行では、コミットしていない変更と、gitが無視する文書があれば断る。gitの日時は使わないので、浅いcloneは断らない
- gitの外では `--no-git` を必須とする。バンドルのコピーを作ってから付けるよう案内する

### 2. 置き換えの組み合わせごとの扱い

「新」は `supersedes` を持つ文書、「旧」は指されている文書を表す。「確定済み」は、移行で `finalized` を書ける文書を指す。

| 移行の前の組み合わせ | 扱い | 対処の案内 |
| --- | --- | --- |
| 新と旧がどちらも確定済みで、旧が廃止 | 移す。旧に `superseded_by` を書く | なし |
| 旧が廃止で、指す文書がない | 中止として移す | なし |
| 新は確定済みで、旧が廃止でない | 断る | 旧を廃止にするか、`supersedes` を外す |
| 新が提案中、保留、未記録で、旧が廃止 | 断る | 新の判断を記録するか、`supersedes` を外す |
| 新が却下で、旧が廃止 | 断る | `supersedes` を外して旧を中止とするか、旧を有効に戻す |
| 新は確定済みで、旧が確定済みでない | 断る | 旧の判断と内容を記録するか、`supersedes` を外す |
| 新か旧が、更新を続ける型 | 断る | 旧が有効なら廃止にするかを決め、`supersedes` を外す |
| 2つ以上の新が、同じ旧を指す | 断る | 置き換えた文書を1つに決め、ほかの `supersedes` を外す |

- `superseded_by` を書くのは、1行目の組み合わせだけとする。置き換えによる廃止とみなす。人が先に中止していた文書も同じ扱いにする
- 1つでも断る理由があれば、何も書かない。理由は、最初の1件で止まらず、すべて示す

### 3. 手での修正と、その記録

- `supersedes` と `status` は、人がファイルを修正する。移行の前のバンドルでは、`link` と `set` を断るためである
- `supersedes` を外すときは、何の後継かを本文に残すよう案内する。形は、バンドル絶対パスのMarkdownリンクとする。例：`[旧要件](/requirements/old.md) の後継`。本文は、コマンドが書き換えない
- 内容が変わる修正は、`migrate <文書> --stamp --by <記録する人>` か `--reviewed` で記録する。`status` と `state` だけの修正は、内容の変更ではないので、記録は要らない
- `supersedes` を外した記録では、文書の版が進む。その文書に依存する文書が見直しの対象になることを、案内に示す
- `--stamp`、`--reviewed` は、`format: 2` のバンドルで受け付ける。`--reviewed` に `--keep-requests` を付けると、残っている見直しの依頼を済ませない

### 4. 廃止した依存先

- `dependency_versions` に、今の見え方を書く。移行しただけでは、見直しの対象にしない
- 廃止した文書に依存している、廃止していない文書を、人が確認する項目として全件示す

### 5. 状態

- `Issue` の `state` は、`work_state` に移す。ADR-136の8の一覧にはないが、2の表が `work_state` を使う型に含めているためである
- 移し先が決まらない型では、`state` を残して一覧に出す。移行は断らない

### 6. 移行の前のバンドルと、後から入った文書

- 移行の前のバンドルでは、`info`、`today`、`unrecorded`、`init`、`migrate` だけが動く。ほかのコマンドとMCPのツールは断り、`migrate` を案内する
- `format: 3` のバンドルに、マージで方式 `v1` の文書が入ることがある。その文書への記録は断り、照会では、見直しの対象かを判定できない文書として示す
- バンドル全体の `migrate` が、`v1` の文書だけを同じ条件で移す。記録のない変更があれば、文書を指定した `--stamp` か `--reviewed` で先に記録する

### 7. 実装のために補った細則

1から6までの原則に従って、仕様に書いていない場合を次のとおりに決める。

- 新が未記録、提案中、保留、却下で、旧が廃止でない組み合わせは、そのまま移す。移行の前も後も、置き換えの効力がないためである
- 移行の前から次のキーがある文書は断る。`finalized`、`amends`、`superseded_by`、`amended_by`、`decisions`、`snapshot`、`work_state`、`decision_state`。`format: 3` で意味を持つためである
- 方式 `v2` のハッシュが `format: 2` のバンドルにあれば、途中で止まった移行とみなして断り、元に戻す手順を示す
- 記録の形が規則に合わない文書と、`validate` のエラーがある文書も断る
- 内容の記録がある決定に `state` がないときも、確定できなかった決定として一覧に出す
- 書き換えた文書の `modified` は、今の `migrate` と同じく更新する
- 決まりの表に漏れがあっても意味を変えないよう、移行の前後の効力、置き換え先、見直しの対象を、書き込む前に比べる。違いがあれば `migration-changes-meaning` で断る

## 理由

- 移行が書き換えるのは、計算で決まる記録だけになる。人の判断が要るものは、推測せずに人に示せる
- `superseded_by` を書かないと、後で確定を取り消しても、古い文書が有効に戻らない
- 廃止した依存先を見直しの対象にすると、移行しただけで対象が増える。書かずに黙っていると、見落としに気付けない。一覧に示せば、どちらも避けられる
- `format` を1段階ずつ進めると、段階ごとに差分を確認でき、記録のない変更を間で記録できる

## 採らなかった案

- 断る文書だけを残して、ほかを移す：1つのバンドルに2つの形式が混ざる
- `superseded_by` を推測で補い、断らずに移す：有効な文書が廃止になることがある
- 移行の前のバンドルを、警告を出して読む：`format: 2` の決定がすべて下書きに見え、誤った結果を示す
- 記録のない変更がなければ、`format: 3` まで一度に進める：動作が2通りになる

## 影響

- `migrate` に、`--stamp` と、`--reviewed` と使う `--keep-requests` を加える
- 断るコードに、`replacement-to-fix` と `migration-changes-meaning` を加える
- `docs/STATUS.md` の未確定事項から、移行で一覧にした文書ごとの案内と、リンクの形を外す
