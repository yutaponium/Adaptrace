# Quickstart: 記録のないファイルの一覧の確認

実装が仕様を満たすことを、手で確認する手順。自動のテストは `tests/unrecorded.test.ts` と `tests/ignore.test.ts` にある。

## 前提

- `bun install` を済ませている
- 作業用のディレクトリを、スクラッチの場所に作る（以下では `$W`）

## 1. CLI：作り忘れに気付く（US1）

```bash
W=$(mktemp -d)
mkdir -p "$W/pm" "$W/.git" && echo x > "$W/pm/wbs.xlsx"   # .git があるので、W がルートになる（R2）
bun src/cli.ts init "$W/.adaptrace"
bun src/cli.ts unrecorded "$W/.adaptrace"
```

期待：`pm/wbs.xlsx` が出る。終了コードは0。

```bash
bun src/cli.ts new tasks/wbs.md --bundle "$W/.adaptrace" --type Task --title WBS \
  --set resource=../../pm/wbs.xlsx --write
bun src/cli.ts unrecorded "$W/.adaptrace"
```

期待：`0 unrecorded files`。`resource_sha256` がなくても出ない（US1の2）。

確認する事例：

- `resource: pm/wbs.xlsx`（`./` なし）では出る（US1の4）
- `sources` の項目の `resource` で指しても出ない（US1の3）
- 実行の前後で、`git status` かファイルのハッシュが変わらない（US1の5）

## 2. CLI：除外（US3、FR-004、FR-004a、FR-004b）

- `$W/.gitignore` に `*.log` を書き、`$W/a.log` を置く：出ない
- `$W/.vscode/settings.json` を置く：出ない
- `$W/examples/b/adaptrace.yml` と `$W/examples/b/x.md` を置く：どちらも出ない
- `$W/.adaptrace/adaptrace.yml` に `unrecorded_exclude: [src/]` を書き、`$W/src/a.ts` を置く：出ない。パターンを削除すると出る
- `unrecorded_exclude: ["[abc"]` にする：終了コード1、`invalid-config`、何番目のパターンかがメッセージに出る

## 3. CLI：`stale` との一致（SC-003）

`tests/fixtures/unrecorded/` で、`stale --format json` の `resource-*` に出るファイルが、`unrecorded --format json` の `files` に1つもないことを確認する。テストでも確認する。

## 4. 性能（SC-004）

テストが、10000ファイルと100文書のワークスペースを生成し、2秒以内であることを測る。手で測るときは次のとおり。

```bash
time bun src/cli.ts unrecorded <バンドル> --format json > /dev/null
```

## 5. 拡張機能（US2）

1. `bun run package:vscode` で `.vsix` を作り、VS Codeに入れる
2. 上の `$W` をワークスペースとして開く
3. `$W/pm/plan.mpp` を追加する。1秒程度で、ステータスバーに `1 unrecorded` が出る
4. 項目を選び、Quick Pickで `pm/plan.mpp` を選ぶ。エクスプローラーでそのファイルが示され、内容は開かない
5. `pm/plan.mpp` を削除する。項目が消える（0件で隠れる）
6. Problemsパネルに記録のないファイルが出ていないこと、通知が出ていないことを確認する（FR-013b）
7. `unrecorded_exclude` を誤った形にする。件数の項目が警告の表示になり、出力チャネルに理由が出る（US2の5）
8. 古いCLI（`features` に `unrecorded` がない）を `adaptrace.command` に設定する。件数の項目は出ず、出力チャネルに理由が1回出る。`adaptrace.command` は種類が `machine` の設定なので、WSLなどのリモートに接続したウィンドウでは、リモートの設定（WSLでは `~/.vscode-server/data/Machine/settings.json`）に書く。ローカルのユーザーの設定に書いても効かない
