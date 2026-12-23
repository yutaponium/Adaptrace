# Quickstart: 段階と見直しの判定の確認

実装が仕様を満たすことを確認する手順。判定は、この機能ではコマンドから使えないので、テストで確認する。

## 前提

- `bun install` を済ませている

## 1. モデルとの照合（US1、US2、SC-003、SC-004）

```bash
bun test tests/model
```

期待：すべて合格する。22件のユースケースと、1000通り以上の無作為な操作の並びで、段階、廃止の理由、行き先、見直しの対象がモデルと一致する。

## 2. 依存先の変化（US1、SC-001、SC-002、SC-007）

```bash
bun test tests/lifecycle.test.ts
```

期待：依存先の8種類の変化で、依存元が見直しの対象になり、`since` が変化に合う。見直しを記録した後は、対象にならない。版のない依存先でも、中止が伝わる。1000件の文書のバンドルで、2秒以内に終わる。

## 3. できる操作（US3、SC-005）

```bash
bun test tests/actions.test.ts
```

期待：ADR-134の表の全行と一致する。断る組み合わせのすべてに、理由と次の手順がある。

## 4. 書き込み（US4、SC-006）

```bash
bun test tests/write-file.test.ts
```

期待：書き込みに失敗しても元の内容が残り、一時ファイルが残らない。シンボリックリンクと権限が保たれる。

手での確認：

```bash
W=$(mktemp -d); bun src/cli.ts init "$W/b"
chmod 640 "$W/b/log.md"
bun src/cli.ts log "$W/b" --label Note --message 確認 --timezone Asia/Tokyo --write
stat -c %a "$W/b/log.md"; ls -A "$W/b"
```

期待：権限は `640` のままで、`.tmp` のファイルは残っていない。

## 5. 既存の動作が変わらないこと（FR-002、FR-027）

```bash
bun test
bun run lint
bun run typecheck
bun src/cli.ts validate .adaptrace --strict
```

期待：既存のテストの期待する結果を変えずに、すべて合格する。
