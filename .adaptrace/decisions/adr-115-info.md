---
type: Decision
title: 作業の初めの確認は、adaptrace infoの1回の実行で行う
decision_state: accepted
depends_on:
  - /decisions/adr-026-adopt-skill.md
  - /decisions/adr-114-today.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-15T06:20:23Z }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/claude-opus-5-5, at: 2026-12-15T06:22:44Z, migrated: true }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-15T06:22:44Z }
content_sha256: { frontmatter: "v2:28a5af848d909c048ee47bc7fb757e9860c5c3f7f6814a0540fdf41b80772f9d", body: "v2:87f09fdc3248284c7a1241a6b005de32adcebc2f5a534279970861c298e6d8a5" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 28a5af84/87f09fdc }
  /decisions/adr-114-today.md: { by: claude-code/claude-opus-5-5, at: 2026-12-15T05:30:42Z, of: 28a5af84/87f09fdc }
---

# ADR-115: 作業の初めの確認は、adaptrace infoの1回の実行で行う

## 状況

- 12のskillは、作業の初めに次のことを確認していた
  - `adaptrace --help` の出力を、決まった行（`today [bundle]`、`--created-at`、`--dedupe` など）と照らし合わせて、版が新しいかを確認する
  - `adaptrace migrate --format json` を実行し、`config` が `null` なら移行済みと読む
  - バンドルの場所の候補を、エージェントがファイルを見て探す
  - `adaptrace today` で今日の日付を取得する
- 機能を加えるたびに、照らし合わせる行が12のskillで増えた。ADR-112からADR-114で3行増えた
- 「`config` が `null` なら移行済み」は、直感に反する読み方である
- 候補を探すのは判定であり、skillではなくCLIの役目である（ADR-026）

## 決定

- コマンド `adaptrace info [bundle]` を加える。何も書き込まず、断らない
- `--format json` で、次を出力する
  - `version` と、skillが頼る機能の名前の一覧 `features`
  - `bundle`：場所、見つかったか、`adaptrace.yml` の状態（`ok`、`missing`、`older`、`newer`、`invalid`）、移行済みか（`migrated`）、`format`、`timezone`、今日の日付、移行のコマンド、読めない理由
  - `candidates`：作業ディレクトリから2階層下までで、`adaptrace.yml` のあるディレクトリ。`.git` と `node_modules` の中は探さない
- 機能の名前は、機能を加えるときに加え、機能がある限り外さない
- skillは、`info` がない版と、必要な名前が `features` にない版で作業を中止する
- 名前は `info` にする。`status` は、フロントマターの `status`（ライフサイクル）と混同するので使わない
- ほかのコマンドが既定とするバンドルの場所は変えない。上の階層へ `adaptrace.yml` を探す機能（STATUSの未確定事項）は、この決定では扱わない
- 完了を表す `state` の値を `adaptrace.yml` に書く案（設計の問題9）は、値の一覧が未確定なので、この決定に含めない

## 理由

- 版の確認が、`features` の名前を確認するだけになる。機能を加えても、skillの変更は名前を1つ加えるだけで済む
- 移行済みかを `migrated` で明示するので、skillに読み方の決まりを書かなくてよい
- 2階層までにすると、`docs/requirements` のような場所は見つかり、`tests/fixtures/` の下のような試験用のバンドルは入らない

## 採らなかった案

- `status`、`doctor`、`check` という名前：`status` は予約語と紛らわしい。`doctor` と `check` は、問題を修正するコマンドや、検査するコマンドに読める
- 候補を探さない案：判定がエージェントに残る
- `migrate` のJSONに `migrated` を加えるだけの案：版の確認と候補の問題が残る

## 影響

- `docs/spec/schema.md` と英語版、`CHANGELOG.md`、`docs/STATUS.md`、`AGENTS.md` を更新する
- skillの手順0と共通の節「Adaptraceの版」は、別のPRで `adaptrace info` を読む形に置き換える
