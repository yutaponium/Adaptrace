# Quickstart: 確定と取り消しの確認

実装が仕様を満たすことを確認する手順。出力の形は [contracts/cli.md](./contracts/cli.md)、キーの形は [data-model.md](./data-model.md) にある。

## 前提

- `bun install` を済ませている
- `$B` は、書き込んでよい `format: 3` のバンドルのコピーを表す。確定した決定 `decisions/a.md` と、それに依存する、見直し済みの要件 `requirements/r.md` がある

## 1. 自動の検査

```bash
bun test tests/finalize.test.ts tests/revoke.test.ts tests/effects.test.ts tests/competing.test.ts
bun test tests/model
```

期待：すべて合格する。モデルとの食い違い、中断した後の中途半端な状態、プレビューと結果の違いが0件である（SC-001〜SC-007）。

## 2. 決定を置き換える（US1、US2）

```bash
bun src/cli.ts new decisions/b.md --type Decision --title "新しい決定" \
  --set supersedes=/decisions/a.md --by human:you --bundle $B --write
bun src/cli.ts show decisions/a.md --bundle $B
bun src/cli.ts finalize decisions/b.md --decision-state accepted --by human:you --bundle $B
bun src/cli.ts finalize decisions/b.md --decision-state accepted --by human:you --bundle $B --write
bun src/cli.ts stale $B
```

期待：2つ目では、`a.md` は固定のまま。3つ目は、`a.md` が廃止になり、`r.md` が見直しの対象になると示し、何も書かない。4つ目の後、`stale` に `r.md` が出る。

## 3. 取り消す（US3）

```bash
bun src/cli.ts revoke decisions/b.md --reason "誤って確定した" --by human:you --bundle $B --write
bun src/cli.ts show decisions/a.md --bundle $B
bun src/cli.ts validate $B
```

期待：`a.md` は固定に戻り、写しが消える。`r.md` は見直しの対象から外れる。検証のエラーは0件である。

## 4. 議事録を作成と同時に確定する（US4）

```bash
bun src/cli.ts new meetings/m.md --type Meeting --title "定例" --finalize --by human:you --bundle $B --write
```

期待：段階が固定の文書ができる。`--type Task` に変えると、使い方の誤りになり、何も作られない。

## 5. 競合を把握し、解消する（US5）

2人の変更を合わせた状態を、gitの2つのブランチで作る。それぞれのブランチで、`a.md` を置き換える別の決定（`b.md` と `c.md`）を確定し、マージする。写しが衝突したら、どちらか一方を残す。

```bash
bun src/cli.ts validate $B
bun src/cli.ts show decisions/a.md --bundle $B
bun src/cli.ts stale $B
```

期待：`validate` は `competing-decisions` を1件示す。`show` は、`b.md` と `c.md` を同じ項目で並べ、どちらも推奨しない。`stale` の `competing` に `r.md` が出る。どちらかを残すコマンドを実行すると、エラーが消える。

## 6. 性能（SC-008）

1000件の文書のバンドルで、`finalize` のプレビューが3秒以内に終わることを、テストで測る。

## 7. このリポジトリ（SC-009、SC-010）

```bash
bun run validate:self
grep -rn '後の版で加わ\|later version of Adaptrace adds' src skills docs README.md README.en.md AGENTS.md
```

期待：1つ目は、エラーと警告が0件である。2つ目は、`finalize` と `revoke` についての案内が0件である。
