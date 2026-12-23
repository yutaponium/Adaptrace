# Quickstart: `format: 3` への移行の確認

実装が仕様を満たすことを確認する手順。出力の形は [contracts/cli.md](./contracts/cli.md)、キーの形は [data-model.md](./data-model.md) にある。

## 前提

- `bun install` を済ませている
- `/path/to/copy` は、`format: 2` のバンドルを含むgitのリポジトリのコピーを表す

## 1. 移行（US1、SC-001、SC-002、SC-007）

```bash
bun test tests/migrate-format3.test.ts
```

期待：移行の前後で、効力、置き換え先、見直しの対象が同じである。断る条件ごとの例では、ファイルが変わらず、該当する文書がすべて示される。1000件の文書が10秒以内に移る。

手での確認：

```bash
bun src/cli.ts migrate /path/to/copy/.adaptrace
bun src/cli.ts migrate /path/to/copy/.adaptrace --write
git -C /path/to/copy diff --stat
bun src/cli.ts validate /path/to/copy/.adaptrace
```

期待：1つ目は何も書かない。2つ目の後、`adaptrace.yml` が `format: 3` になり、検証のエラーは0件である。

## 2. 断られた文書の対処（US1、SC-006）

```bash
bun test tests/remedy.test.ts
```

期待：示されたコマンドを順に実行すると、断られていたすべてのバンドルが移行できる。

## 3. 判定の一致（US2、US4、SC-003、SC-005）

```bash
bun test tests/model tests/concepts.test.ts tests/actions.test.ts
```

期待：各コマンドとMCPのツールの結果が、共通の判定とモデルに一致する。

## 4. 中止の伝わり方（US2、SC-004）

`format: 3` のバンドルで、見直し済みの設計が依存する要件を中止する。

```bash
bun src/cli.ts set requirements/a.md --set status=deprecated --by human:you --bundle /path/to/copy/.adaptrace --write
bun src/cli.ts stale /path/to/copy/.adaptrace
bun src/cli.ts show designs/a.md --bundle /path/to/copy/.adaptrace
```

期待：`stale` が設計を示し、`since` に `standing` がある。`show` に、できる操作の一覧が出る。

## 5. 判断の記録（US3）

```bash
bun test tests/decide.test.ts
```

期待：却下の後に承認すると、`decisions` に2件が残る。承認の後に `changes` を加えると、`changed-after-approval` が出る。本文の誤字の修正では出ない。

## 6. 検証（US5）

```bash
bun test tests/lifecycle-check.test.ts
```

期待：違反を1つだけ含むバンドルごとに、該当する指摘が1件だけ出る。

## 7. リポジトリ全体（SC-008）

```bash
bun test
bun run lint
bun run typecheck
bun run validate:self
```

期待：すべて合格する。`validate:self` のエラーは0件である。機能3までは、新しく承認したADRに `decision-state-mismatch` の警告が残ることがある。

## 8. skill（US6）

`tests/skills/adaptrace-migrate/README.md` の手順で試験する。実行する前に、回数の案を示してメンテナーの確認を得る。
