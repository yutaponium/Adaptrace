# AIエージェントに文書を作らせる

日本語 | [English](agents.en.md)

Claude Code、Codex、AntigravityなどのAIエージェントに、Adaptraceの文書を作らせるときの設定を説明します。

エージェントは、Adaptraceのコマンドを使わずに、仕様を読んでファイルを直接書くことがあります。このとき、フロントマターのキーが欠けたり、綴りを間違えたりすることがあります。
指示だけでは、これを完全には防げません。そこで、次の3層で備えます。

1. 指示：文書を作るときは、Adaptraceのコマンドを使うようにエージェントに指示する
2. hook：エージェントがファイルを書いた直後に検証し、問題があればエージェントに修正させる
3. コミットとCI：コミットとPRで検証し、問題のある文書を取り込まない

どの層でも、`adaptrace validate --strict` を使います。`--strict` を付けると、通常の検証に加えて、型ごとの推奨キーがないことも警告します。警告が1件でもあれば、終了コードは1です（[スキーマの仕様](../spec/schema.md#検証adaptrace-validate)）。`status: draft` の文書と、廃止した文書（`status: deprecated`）の推奨キーは調べません。次の警告では、終了コードは変わりません。記録である `log.md` の `broken-link`、時刻が分からないことがある `occurred_at` の不足と、日付だけの `occurred_at`、新しいバージョンが書いた `content_sha256` についての `unknown-hash-method` です。内容のハッシュ（`content_sha256`）のない文書と、知らない方式の `content_sha256` を持つ文書（`missing-content-hash`）では、終了コードが1になります。内容が記録のとおりなら `adaptrace migrate <文書>... --by human:<ID> --write` で、そうでなければ見直してから `--reviewed` で記録してください。前の版で作ったバンドルは、先に[移行](adoption.md#前の版で作ったバンドルを移行する)してください。移行するまで、`validate` は検証せずに終わります。

- `validate --strict` は、v2.0.0から使えます
- このガイドでは、バンドルをリポジトリのルートの `.adaptrace/` に置き、`adaptrace` コマンドをインストールしてあるものとします。インストールの方法は、[既存のリポジトリに導入するガイド](adoption.md#1-adaptraceを使えるようにする) にあります
- `--strict` では、リポジトリの外のファイルを指す `resource` や `sources` も、CIなど別の環境では `missing-resource` で失敗します。文書から参照するファイルは、リポジトリの中に置いてください
- 既存のバンドルでは、先に `adaptrace validate .adaptrace --strict` を一度実行してください。警告が残っていると、hookがエージェントに毎回修正を求めます。すぐに修正できない場合は、hookとCIで `--strict` を外し、`adaptrace validate .adaptrace` を使います。Claude Codeのプラグインのhookは変更できないので、修正するまで、設定の `env` に `"ADAPTRACE_HOOK": "off"` を書いて停止します

## 1. エージェントに指示する

利用者のリポジトリの `AGENTS.md` に、次の指示を追加します。Claude Codeでは `CLAUDE.md` に書くか、`CLAUDE.md` から `@AGENTS.md` で読み込みます。

```markdown
## 要件と判断の文書（Adaptrace）

- 要件、判断、タスク、リスクなどの文書は `.adaptrace/` にある（Adaptraceのバンドル）
- 新しい文書は、ファイルを直接書かずに作る。MCPの `propose_document` が使えれば、それを使う。使えなければ `adaptrace new <パス> --type <型> --title <タイトル> --set key=value` で内容を確認し、`--write` を付けて作る。本文は、バンドルのディレクトリに文書のパスと `.md.body` を付けたファイル（例：`.adaptrace/tasks/x.md.body`）に書き、`--body-file` で渡す。`new` は、文書を書いた後にそのファイルを削除する
- 既存の文書は、MCPの `propose_update` で更新案を作る。適用は人が決める。フロントマターは手で書かない
- 依存関係を変更するときは、MCPの `propose_link` を使う。見直した文書は `propose_review` で記録し、見直しの依頼も同じ書き込みで済ませる。見直しで本文の意味を変えたときは、`meaningChanged: true` を付ける。見直しでない本文の変更を記録するときは、`propose_stamp` を使う。変更要求の承認、却下、保留は、`propose_decide` で記録する。決定や議事録の確定は `propose_finalize`、誤った確定の取り消しは `propose_revoke` で案を作る。確定した本文は変えられないので、確定するのは、利用者が内容と結果を承認した後だけにする。使えなければ、`adaptrace set`、`adaptrace link`、`adaptrace review`、`adaptrace stamp`、`adaptrace decide`、`adaptrace finalize`、`adaptrace revoke` で変更内容を確認し、利用者の承認を得てから `--by` と `--write` を付けて実行する。`review` で本文の意味を変えたときは、`--meaning-changed` を付ける
- 既存の文書の本文も、ファイルを直接書き換えずに変える。新しい本文の全体を、文書のパスに `.body` を付けたファイル（例：`.adaptrace/tasks/x.md.body`）に書き、`adaptrace review` か `adaptrace stamp` に `--body-file` で渡す。`--write` を付けずに実行すると、本文の差分と記録を確認できる。利用者の承認を得てから `--write` を付けて実行すると、本文と記録を1回で書き、`.body` を削除する
- `.adaptrace/` のファイルを直接書いたり編集したりしたら、`adaptrace validate .adaptrace --strict` を実行し、出た問題を修正する
- 推奨キーの値（担当者、日時、参加者など）が分からなければ、推測で書かずに利用者に確認する。値がないと利用者が言ったら、そのキーに `null` と書く（例：`owner: null`）
- 作業の進み具合は `work_state`、判断の状況は `decision_state` に書く。`state` は使わない
- 確定した文書（承認済みの判断、議事録など）の本文は変えない。判断を変えるときは、`supersedes` を書いた新しい判断を作る。できる操作は `adaptrace show <文書>` で確認する
- 要件と判断には、根拠を書く。バンドルの文書（ヒアリングの記録など）は `derived_from`、RFPや提案書などの資料は `sources` で指す。根拠がないと利用者が言ったら、`derived_from: null` と書く
```

MCPサーバーを登録すると、エージェントは `propose_document` を使えるようになります。登録の方法は、[既存のリポジトリに導入するガイドの「AIエージェントから使う」](adoption.md#aiエージェントから使う) にあります。

## 2. ファイルを書いた直後に検証する（hook）

hookは、エージェントが操作をした後に、決めたコマンドを自動で実行する仕組みです。
ここでは、エージェントが `.adaptrace/` のファイルを書いた後に `validate --strict` を実行し、問題があればその内容をエージェントに伝えます。エージェントは、その内容を見て修正します。推奨キーの値は推測せず、利用者に確認するよう伝えます。

書き込み自体は止めません。本文の編集は正当な操作です。また、書き込みを拒否すると、エージェントがシェルのコマンドで書き込んで回避することがあります。

### 共通のスクリプト

Claude CodeとCodexで使うスクリプトです。利用者のリポジトリに `scripts/adaptrace-check.sh` として置きます。[jq](https://jqlang.org/) を使います。

```sh
#!/bin/sh
# Run by an agent's hook after a tool call. Checks the bundle when the
# call wrote to .adaptrace/, and reports problems to the agent (exit 2).
if ! command -v jq >/dev/null; then
  echo 'adaptrace-check.sh needs jq; .adaptrace/ was not checked' >&2
  exit 1
fi
target=$(jq -r '.tool_input.file_path // .tool_input.command // empty')
case "$target" in
  *.adaptrace/* | *'.adaptrace\'*) ;;
  *) exit 0 ;;
esac
cd "$(git rev-parse --show-toplevel)" || exit 0
out=$(adaptrace validate .adaptrace --strict 2>&1)
status=$?
[ "$status" -eq 0 ] && exit 0
# A result is exit 1 with the summary line. Anything else means adaptrace
# could not check: it is missing, too old for --strict, or it failed.
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
if [ "$status" -ne 1 ] || ! printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary"; then
  printf 'adaptrace validate --strict could not check .adaptrace/ (exit %s):\n%s\n' "$status" "$out" >&2
  exit 1
fi
printf '%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it.' "$out" >&2
exit 2
```

- hookは、ツールの入力をJSONで標準入力に渡します。スクリプトは、書き込み先のパス（`tool_input.file_path`）かコマンド（`tool_input.command`）に `.adaptrace/` があるときだけ検証します。ほかのファイルに書いた内容に `.adaptrace/` があっても、検証しません
- 終了コード2で、標準エラー出力の内容がエージェントに伝わります。Claude CodeとCodexで同じ動作です
- `adaptrace` が見つからないとき、`--strict` のない古い版のとき、実行中に失敗したときは、バンドルの問題ではないので、エージェントには伝えません。終了コード1で、利用者に知らせます。検証の結果は、最後の行の集計（`0 errors, 1 warning in 6 files` など）で見分けます
- Windowsの区切り文字（`\`）で書かれたパスも対象にします
- シェルのコマンド（`Bash`）も対象にすると、エージェントが `cat > .adaptrace/...` のように書いた場合も検証できます。`.adaptrace/` を読むだけのコマンドでも検証が実行されますが、問題がなければ何も伝えません
- コマンドに `.adaptrace/` という文字列がない書き込みは、検証しません。`cd .adaptrace` してから書いた場合や、`adaptrace new --write` などです。`adaptrace new` は、エラーになる文書を書き込みません。そのほかは、コミットとCIで検出します
- `jq` がなければ、終了コード1で利用者に知らせます
- 問題には、以前からある問題も含まれます。そのため、自分が書いた文書だけを修正し、ほかは利用者に伝えるよう指示します。推奨キーの警告を `status: draft` で消さないようにも指示します。`status: draft` の文書は、推奨キーを調べないためです

### Claude Code

Adaptraceのプラグインをインストールしていれば、同じ目的のhookが含まれています（[README](../../README.md#skillの追加)）。設定は要りません。プラグインのhookは、次の点が下のスクリプトと違います。ツールの実行前後で、プロジェクトの `.adaptrace/` にあるファイルの一覧と内容を比べ、変わったときだけ検証します。シェルのコマンドでの書き込みも検出し、読むだけのコマンドでは検証しません。`jq` は要りません。エージェントには、基本の決まりを毎回伝えます。見つかった問題に関係する詳しい手順は、セッションごとに1回だけ伝えます。設定の `env` の `ADAPTRACE_HOOK=off` で停止できます。プラグインを使わない場合は、`.claude/settings.json` に追加します（[Hooks reference](https://code.claude.com/docs/en/hooks)）。

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit|MultiEdit|Bash",
        "hooks": [
          {
            "type": "command",
            "command": "sh \"$CLAUDE_PROJECT_DIR\"/scripts/adaptrace-check.sh"
          }
        ]
      }
    ]
  }
}
```

### Codex

`.codex/hooks.json` に追加します（[Hooks](https://developers.openai.com/codex/hooks)）。

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "^(apply_patch|Bash)$",
        "hooks": [
          {
            "type": "command",
            "command": "sh \"$(git rev-parse --show-toplevel)\"/scripts/adaptrace-check.sh",
            "timeout": 120,
            "statusMessage": "adaptrace validate"
          }
        ]
      }
    ]
  }
}
```

- Codexは、ファイルの編集を `apply_patch` で行います。matcherには `Edit` や `Write` とも書けます。標準入力の `tool_input.command` にパッチの本文が入り、編集したファイルのパスもそこに含まれます
- プロジェクトの `.codex/hooks.json` は、プロジェクトを信頼（trust）した場合だけ読み込まれます。また、新しいhookと変更したhookは、`/hooks` で確認して信頼するまで実行されません
- 終了コード2のとき、Codexはツールの結果を標準エラー出力の内容に置き換えて、エージェントの処理を続けます

### Antigravity

`.agents/hooks.json` に追加します（[Hooks](https://antigravity.google/docs/hooks)）。Antigravityの公式ドキュメントでは、`PostToolUse` の出力は空のJSON（`{}`）だけです。hookの結果をエージェントに伝える方法は書かれていません。
そこで、ファイルを書くツールの後（`PostToolUse`）に、`.adaptrace/` に書いたことだけを記録します。エージェントが作業を終えようとしたとき（`Stop`）に、記録があれば検証します。問題があれば、`decision: "continue"` で作業を続けさせ、`reason` で問題を伝えます。

```json
{
  "adaptrace-validate": {
    "PostToolUse": [
      {
        "matcher": "write_to_file|replace_file_content|multi_replace_file_content",
        "hooks": [
          {
            "type": "command",
            "command": "sh scripts/adaptrace-stop.sh touched",
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "type": "command",
        "command": "sh scripts/adaptrace-stop.sh",
        "timeout": 120
      }
    ]
  }
}
```

`scripts/adaptrace-stop.sh` です。[jq](https://jqlang.org/) を使います。

```sh
#!/bin/sh
# Run by Antigravity's hooks. At Stop, when the turn wrote to .adaptrace/
# and the bundle has problems, keeps the agent working and tells it what to fix. Gives up after 3 tries, or when
# the same problems come back, so that the agent is not kept in a loop.
input=$(cat)
root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
cd "${root:-.}" || { echo '{}'; exit 0; }
state=.agents/.adaptrace-validate
# After a write tool (PostToolUse): note whether it wrote to .adaptrace/.
if [ "$1" = touched ]; then
  case "$(printf '%s' "$input" | jq -r '.toolCall.args.TargetFile // empty')" in
    *.adaptrace/* | *'.adaptrace\'*) mkdir -p "$state" && : > "$state/touched" ;;
  esac
  echo '{}'
  exit 0
fi
stop() {
  rm -rf "$state"
  echo '{"decision":"stop"}'
  exit 0
}
# Only when this turn wrote to .adaptrace/.
[ -f "$state/touched" ] || stop
out=$(adaptrace validate .adaptrace --strict 2>&1)
# A result is exit 1 with the summary line. Otherwise there are no
# problems (0), or adaptrace could not check.
[ "$?" -eq 1 ] || stop
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary" || stop
mkdir -p "$state"
count=$(cat "$state/count" 2>/dev/null || echo 0)
[ "$count" -ge 3 ] && stop
[ -f "$state/last" ] && [ "$(cat "$state/last")" = "$out" ] && stop
printf '%s' "$out" > "$state/last"
echo $((count + 1)) > "$state/count"
jq -n --arg out "$out" \
  '{decision: "continue", reason: ("adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it.\n" + $out)}'
```

- `decision` が `continue` 以外なら、エージェントは作業を終えます
- そのターンで `.adaptrace/` に書いていなければ、検証しません。ほかの作業のときに、既存の問題で止めないためです。シェルのコマンドでの書き込みは記録しないので、コミットとCIで検出します
- 3回続けたとき、または同じ問題が2回続いたときは、エージェントが修正できないものとみなして、作業を終えさせます。そのときと、問題がなくなったときに、記録（`.agents/.adaptrace-validate/`）を削除します。このディレクトリは `.gitignore` に追加してください
- `adaptrace` が検証できないときは、何もせずに作業を終えさせます
- この設定は、公式ドキュメントの記述から組み立てたもので、Antigravityでの動作は確認していません。IDEで `Stop` と `PostToolUse` のhookが実行されないという報告もあります。CLI（`agy`）では、`/hooks` で読み込まれたhookを確認できます
- Antigravity CLIは、Gemini CLIの `settings.json` のhook（`AfterTool`）を読み込みません

## 3. コミットとCIで検証する

hookを設定していないエージェントや、人が直接編集した文書にも効く、最後の確認です。

### pre-commit

[pre-commit](https://pre-commit.com/) を使っている場合は、`.pre-commit-config.yaml` に追加します。`.adaptrace/` のファイルをコミットするときだけ実行します。

```yaml
repos:
  - repo: local
    hooks:
      - id: adaptrace-validate
        name: adaptrace validate --strict
        entry: adaptrace validate .adaptrace --strict
        language: system
        files: ^\.adaptrace/
        pass_filenames: false
```

### CI

GitHub Actionsの例です。`<バージョン>` には、使うバージョンのタグを書きます。

```yaml
name: adaptrace
on: [pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
      - run: bun add -g github:yutaponium/Adaptrace#<バージョン>
      - run: adaptrace validate .adaptrace --strict
```

`--strict` では、内容（本文、`title`、依存関係のキー、`sources`）を変更したのに `generated` を更新していない文書（`stale-generated`）も、失敗になります。内容のハッシュ（`content_sha256`）のない文書は、更新漏れを調べられないので、`missing-content-hash` で失敗します。内容が記録のとおりなら `adaptrace migrate <文書>... --by human:<ID> --write` で、そうでなければ見直してから `--reviewed` で記録してください。v2.xまでは、gitの履歴で調べていたので、履歴をすべて取得する必要がありました（`fetch-depth: 0`）。v3.0.0からは、`validate` に履歴は要りません。
