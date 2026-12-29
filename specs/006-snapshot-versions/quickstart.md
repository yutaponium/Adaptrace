# Quickstart: 版の作成と確定の確認

実装が仕様を満たすことを確認する手順。出力の形は [contracts/cli.md](./contracts/cli.md)、キーの形は [data-model.md](./data-model.md) にある。

## 前提

- `bun install` を済ませている
- `$B` は、書き込んでよい `format: 3` のバンドルのコピーを表す。次の文書がある
  - `requirements/spec/` に、`index.md`、`overview.md`、`orders/index.md`、`orders/register.md`。どれも `index.md` にリンクがあり、記録と見直しが済んでいる
  - `overview.md` は、`/images/flow.png` を参照する
  - `designs/d.md` は、`register.md` に依存し、見直しが済んでいる
  - `change-requests/cr-1.md` は、承認済みの変更要求である

## 1. 自動の検査

```bash
bun test tests/snapshot.test.ts tests/assemble.test.ts tests/agreed.test.ts tests/version-check.test.ts
bun test tests/finalize.test.ts tests/revoke.test.ts tests/model
```

期待：すべて合格する。`tests/model` は、版と `snapshot` を照合から除かない（SC-001〜SC-006）。

## 2. 版を作り、確定する（US1）

```bash
bun src/cli.ts snapshot requirements/spec/ --as v1 --type "Requirements Specification" \
  --title "要件定義書 v1" --by human:you --bundle $B
bun src/cli.ts snapshot requirements/spec/ --as v1 --type "Requirements Specification" \
  --title "要件定義書 v1" --by human:you --bundle $B --write
bun src/cli.ts finalize snapshots/spec-v1.md --agreed-by "A社 田中" --agreed-at 2026-12-28 \
  --by human:you --bundle $B --write
bun src/cli.ts stale $B
```

期待：1つ目は何も書かない。2つ目の後、本文は `overview`、`orders` の章、`register` の順に並ぶ。画像は `references/spec/v1/flow.png` に写り、本文のリンクはその写しを指す。3つ目の後、版は固定になる。4つ目に `designs/d.md` は出ない。

## 3. 次の版を作る（US2、US6）

`register.md` の本文を変え、`link --add derived_from=/change-requests/cr-1.md` と `review --meaning-changed` で記録する。

```bash
bun src/cli.ts show requirements/spec/orders/register.md --bundle $B
bun src/cli.ts snapshot requirements/spec/ --as v2 --by human:you --bundle $B --write
bun src/cli.ts finalize snapshots/spec-v2.md --by human:you --bundle $B --write
bun src/cli.ts show snapshots/spec-v1.md --bundle $B
```

期待：1つ目に、合意していない変更の印が出る。2つ目は、`register.md` が変わったことと、`cr-1.md` を反映したことを示す。4つ目で、v1は置き換え済みになる。もう一度1つ目を実行すると、印は消えている。

## 4. 仕上がっていない項（US3）

`overview.md` の本文を変え、記録しないで、次を実行する。

```bash
bun src/cli.ts snapshot requirements/spec/ --as v3 --by human:you --bundle $B
bun src/cli.ts snapshot requirements/spec/ --as wip --force --by human:you --bundle $B --write
bun src/cli.ts finalize snapshots/spec-wip.md --by human:you --bundle $B
```

期待：1つ目は断られ、`overview.md` と、実行するコマンドが示される。2つ目は暫定版を作る。3つ目は `snapshot-again` で断られる。

## 5. 取り消す（US4）

```bash
bun src/cli.ts revoke snapshots/spec-v2.md --reason "誤って確定した" --by human:you --bundle $B --write
bun src/cli.ts show snapshots/spec-v1.md --bundle $B
```

期待：v1は固定に戻る。`--as v2` で作り直すと断られ、`--as v2.1` では、前の版がv1になり、`cr-1.md` がもう一度集まる。

## 6. 覚書で改める（US5、US7）

v1を `amends` で指す `Agreement` の下書きを作り、次を実行する。

```bash
bun src/cli.ts finalize agreements/memo.md --by human:you --bundle $B
bun src/cli.ts finalize agreements/memo.md --member requirements/spec/orders/register.md \
  --original ~/signed.pdf --no-copy --by human:you --bundle $B --write
```

期待：1つ目は、変わった条項の一覧と、条項を選んでいない警告を示す。2つ目の後、`finalized.members` に条項、`finalized.file` に元の名前とSHA-256が残る。v1は有効なままで、`register.md` の印は消える。

## 7. 覚書の抜けた版を見つける（US8）

gitの2つのブランチで、一方は次の版を、もう一方はv1を改める覚書を確定し、マージする。

```bash
bun src/cli.ts validate $B
```

期待：`amendment-left-out` が1件出る。次の版を取り消して作り直す方法と、覚書を中止する方法のどちらでも、エラーが消える。
