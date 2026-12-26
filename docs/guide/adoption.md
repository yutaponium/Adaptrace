# 既存のリポジトリにAdaptraceを導入する

日本語 | [English](adoption.en.md)

すでに開発が進んでいるリポジトリに、Adaptraceを後から導入する手順を説明します。
要件、設計の判断、タスクなどの文書が、Wiki、`docs/` フォルダ、Excel、Issueなどに散らばっている状態を想定しています。

導入のこつは、一度にすべてを移さないことです。変更の影響を追えなくて困っている文書から、小さく始めます。

- 対象は、v4.0のデータ形式（`format: 3`）を使う版です。前の版で作ったバンドルは、先に[移行](#前の版で作ったバンドルを移行する)してください。キーとコマンドの正確な決まりは、[スキーマの仕様](../spec/schema.md) にあります
- このガイドの `adaptrace` は、手順1で `bun add -g` でインストールしたコマンドです。cloneして使う場合は、cloneしたAdaptraceのリポジトリでの `bun src/cli.ts` と読み替えてください
- 「導入先のリポジトリ」は、Adaptraceを使い始めるプロジェクトのリポジトリです。このガイドでは、`my-project` と書きます

## 全体の流れ

1. Adaptraceを使える状態にする
2. 最初に管理する文書を決める
3. 導入先のリポジトリにバンドルを作る
4. 既存の文書を取り込む
5. 依存関係を張って、検証する
6. PRにして、チームで確認する
7. CIとAIエージェントに組み込む
8. 運用を始める

## 1. Adaptraceを使えるようにする

Adaptraceは、次のいずれかの方法でインストールします。GitHubから直接インストールする方法と、cloneする方法には、[Bun](https://bun.sh/) が要ります。Bunのない環境では、実行ファイルをダウンロードして使います。
リリースしたバージョンのタグを指定すると、チームの全員が同じ動作で使えます。

**GitHubから直接インストールする**（いちばん簡単）

```bash
bun add -g github:yutaponium/Adaptrace#v3.3.0
adaptrace --version
```

`adaptrace` コマンドが使えるようになります。npmには公開していないので、GitHubのリポジトリからインストールします。

**実行ファイルをダウンロードする**（Bunが要りません）

[Releases](https://github.com/yutaponium/Adaptrace/releases) から、使う環境のファイル（`adaptrace-<版>-<環境>.tar.gz`、Windowsは `.zip`）をダウンロードします。環境は、`linux-x64`、`linux-arm64`、`darwin-arm64`（Apple silicon）、`darwin-x64`（Intel Mac）、`windows-x64` です。ファイルが正しいかは、同じページの `SHA256SUMS` で確認できます。Linux向けはglibcを使うので、Alpine Linuxなどのmuslの環境では動きません。

展開すると、同じ名前のフォルダができます。中の `adaptrace`（Windowsは `adaptrace.exe`）を、PATHの通ったフォルダに置きます。

```bash
tar -xzf adaptrace-v3.3.0-linux-x64.tar.gz
sudo mv adaptrace-v3.3.0-linux-x64/adaptrace /usr/local/bin/
adaptrace --version
```

実行ファイルには署名がありません。macOSでは、移動する前に `xattr -d com.apple.quarantine adaptrace-v3.3.0-darwin-arm64/adaptrace` を実行します。ブラウザーでダウンロードしたファイルは、そのままでは開けないためです。Windowsで警告が出たときは、「詳細情報」から実行します。

**リポジトリをcloneする**

skillのフォルダをコピーしたい場合や、仕様とガイドを手元で読みたい場合は、リポジトリをcloneします。

```bash
git clone https://github.com/yutaponium/Adaptrace.git ~/tools/adaptrace
cd ~/tools/adaptrace
git checkout v3.3.0
bun install
```

cloneした場合、毎回 `bun ~/tools/adaptrace/src/cli.ts` と打つのは長いので、別名を付けておくと便利です。

```bash
alias adaptrace='bun ~/tools/adaptrace/src/cli.ts'
```

コマンドは、導入先のリポジトリのルートで実行します。バンドルの既定の場所は、今のフォルダの `.adaptrace/` です。

## 2. 最初に管理する文書を決める

最初から、すべての文書をAdaptraceに移す必要はありません。次のような文書から始めると、効果を早く実感できます。

- 変更が多く、そのたびに関係する文書の更新もれが起きている文書。たとえば、要件と、それに基づく設計の判断やタスク
- 顧客や他部署から変更要求を受けることが多い領域の文書
- 1つの判断が、多くのタスクやリスクの前提になっている文書

最初は、1つの機能や1つの領域に絞ります。たとえば「ログインまわりの要件、判断、タスク、リスク」で10〜20件ほどです。
使い方に慣れてから、範囲を広げます。

一方で、次の文書は移さなくて構いません。

- 日々のタスクの細かな管理。IssueやBacklog.mdなど、今のツールを使い続けます。Backlog.mdとの連携は、[Backlog.mdと併用する](backlog-md.md) を参照してください
- 変更されない記録。過去の議事録や、完了したプロジェクトの資料などです

## 3. バンドルを作る

導入先のリポジトリに、作業用のブランチを作ってから、バンドルを作ります。
バンドルは、Adaptraceの文書をまとめて置くフォルダです。

```bash
cd my-project
git switch -c chore/adopt-adaptrace
adaptrace init --title "会員サイト"
```

`init` は、次のファイルを作ります。すでにあるファイルは上書きしません。

```text
.adaptrace/
├── index.md                # 全体の目次
├── log.md                  # 変更の記録（新しい順）
├── adaptrace.yml           # データ形式の版とタイムゾーン（削除しないでください）
├── requirements/index.md
├── decisions/index.md
├── tasks/index.md
├── risks/index.md
├── meetings/index.md
└── communications/index.md
```

`adaptrace.yml` は、バンドルが従う規則の版を示すファイルです。すでに文書があるフォルダでは、`init` は `adaptrace.yml` を作りません。その場合は `adaptrace migrate` を実行してください。gitで管理していないフォルダでは、`--no-git` を付けます。

`adaptrace.yml` には、日時を書くときのタイムゾーンも書けます。`init` は、使っているパソコンのタイムゾーンを書きます。

```yaml
format: 3
timezone: Asia/Tokyo
```

`timezone` があると、Adaptraceは今の日時を `2026-12-15T10:00:00+09:00` の形で書きます。ないときは、世界標準時（UTC）で `2026-12-15T01:00:00Z` の形で書きます。どちらも正しい形なので、前からある日時は書き直す必要はありません。`migrate` で `adaptrace.yml` を作ったときは、`timezone` を書かないので、必要なら1行追加してください。チームの全員が同じ値を使うように、バンドルと一緒にコミットします。値は `Asia/Tokyo` のような「地域/都市」の名前か `UTC` で書きます。`+09:00` や `JST` は使えません。

PMBOKに沿って文書を管理しているプロジェクトでは、`init` の代わりに、[PMBOKの文書のテンプレート](../../examples/pmbok/README.md) をコピーしても構いません。
テンプレートの使い方と、PMBOKの文書の分け方は、[PMBOKの文書を変更要求に合わせて更新する](pmbok.md) にあります。

## 4. 既存の文書を取り込む

既存の文書を取り込む方法は、2つあります。

| 方法 | 向いている文書 | 正となる文書 |
| --- | --- | --- |
| 文書をバンドルに移す | Markdownで書いていて、これからも更新する文書 | バンドルの文書 |
| 代わりの文書を置いて、元のファイルを指す | Excel、MS Project、Wiki、ほかのツールが読むファイルなど、移せない文書 | 元のファイル |

### 文書をバンドルに移す

Markdownの文書は、バンドルに移して、先頭にフロントマターを追加します。
フロントマターは、先頭の `---` で囲んだ部分です。文書の型や依存関係などの項目を書きます。

```markdown
---
type: Requirement
title: ログインに多要素認証（MFA）を入れる
owner: sato
created: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }
modified: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-10T10:00:00+09:00 }
---

（元の文書の本文）
```

- 1つのファイルに複数の要件が書いてある場合は、1件1ファイルに分けます。依存関係は文書の単位で張るので、分けておくと影響の範囲を細かく追えます
- `type` は必須です。`Requirement`、`Decision`、`Task`、`Risk` などを書きます
- `generated` には、内容を書いた人と、内容の最終更新の日時を書きます。移しただけで内容を変えていない文書は、元のファイルを最後に変えたコミットの作者と日時にします（`git log -1 --format='%an %aI' -- <元のパス>`）。取り込んだ日時にすると、文書どうしの新旧が分からなくなります
- `created` には、文書を作った人と日時を書きます。`modified` には、最後に何かを変えた人と日時を書きます。移しただけの文書は、どちらも `generated` と同じ値にしてかまいません。v2.x以前の版で作ったバンドルでは、[移行](#前の版で作ったバンドルを移行する)のときに、ない文書にまとめて書けます（ADR-063、ADR-082）
- 日時には、`+09:00` のようにタイムゾーンを付けます
- 元の場所には、移した先を案内する1行を残しておくと、ほかの文書からのリンクをたどる人が迷いません

既存のADRがある場合は、`decisions/` に移して `type: Decision` にします。
置き換えられたADRがあれば、新しい方の文書に `supersedes` で古い方を書きます。置き換えの効力は、新しい方を確定したときに生じます（[意思決定を置き換える](project-management.md#意思決定を置き換える)）。

### 代わりの文書を置いて、元のファイルを指す

移せない文書は、その文書を表す「代わりの文書」をバンドルに置きます。
`resource` で、代わりの文書から元のファイルを指します。パスは、代わりの文書からの相対パスで、`./` か `../` から書きます。

```markdown
---
type: Requirement
title: 会員サイトの要件定義書
owner: sato
resource: ../../docs/requirements.md
generated: { by: human:sato, at: 2026-11-25T10:00:00+09:00 }
---

要件の本文は `docs/requirements.md` にあります。
```

`adaptrace stale` を実行すると、元のファイルのSHA-256（ファイルの内容から計算する値）が示されます。

```text
requirements/mfa.md  updated 2026-11-25T10:00:00+09:00 (generated.at)
  no sha256 recorded for its file ../../docs/requirements.md (now 3b1c255900b1c48d2e427656275ce6a5a8c501ac04745204efdba589c11f9d16)
```

示された64桁の値を `resource_sha256` に書くと、記録が完了します。`adaptrace stale --format json` でも、同じ値を `current` として取得できます。
その後に元のファイルが変わると、`stale` が知らせます。

```yaml
resource: ../../docs/requirements.md
resource_sha256: 3b1c255900b1c48d2e427656275ce6a5a8c501ac04745204efdba589c11f9d16
```

ExcelのWBSやMS Projectのスケジュールの扱い方は、[PMBOKのガイドの「ExcelやMS Projectの文書は、代わりの文書を置く」](pmbok.md#excelやms-projectの文書は代わりの文書を置く) に詳しく書いています。

### 議事録から下書きを作る

決まったことが議事録にしか残っていない場合は、`extract` で下書きを作れます。
LLM（文章を生成するAI）が、議事録から `Decision`、`Task`、`Risk` などの下書きを作ります。

```bash
adaptrace extract meetings/2026-11-20-review.md --llm "claude -p"
```

既定では、下書きを表示するだけです。内容を確認してから、`--write` を付けて新しいファイルとして作ります。
議事録自体も、`meetings/` に `type: Meeting` の文書として置いてください。

### Claude Codeに取り込みを手伝ってもらう

手順4と次の手順5は、Claude Codeのskill `adaptrace-adopt` で、対話しながら進めることもできます。
skillは、Claude Codeに作業の手順を教えるファイルです。

1. skillをインストールします。Claude Codeのプラグインとしてインストールする方法と、フォルダをコピーする方法があります
   - **プラグイン（おすすめ）**：Claude Codeで次の2つを実行します。リリースしたAdaptraceのskillが、すべてまとめてインストールされます。skillの名前には、`adaptrace:` が付きます（例：`/adaptrace:adaptrace-adopt`）

     ```text
     /plugin marketplace add yutaponium/Adaptrace
     /plugin install adaptrace@adaptrace
     ```

     新しい版にするときは、ターミナルで `claude plugin marketplace update adaptrace` と `claude plugin update adaptrace@adaptrace` を実行します
   - **コピー**：Adaptraceのリポジトリの `skills/adaptrace-adopt/` を、導入先のリポジトリの `.claude/skills/` にコピーします。すべてのリポジトリで使う場合は、`~/.claude/skills/` にコピーします。skillは、オープンな標準「Agent Skills」の形式なので、ほかのエージェント（CodexやGemini CLIなど）でも、それぞれのskillのディレクトリにコピーすれば読み込まれます。ただし、skillの試験はClaude Codeでだけ実行しており、ほかのエージェントでの動作は確認していません。コピーする場所は、[README](../../README.md#ほかのコーディングエージェント) にあります

     ```bash
     mkdir -p .claude/skills
     cp -r ~/tools/adaptrace/skills/adaptrace-adopt .claude/skills/
     ```

   どちらの方法でも、CLIは手順1のとおりにインストールしておきます。skillは、CLIを呼び出して作業します

2. Claude Codeで、管理したいファイルを指定して頼みます

   ```text
   docs/requirements.md と docs/adr/ をAdaptraceで管理したい。依存関係も張って
   ```

Claudeは、次の順に進めます。

- ファイルごとに、バンドルに移すか、代わりの文書を置くかを尋ねます
- 型と、フロントマターの内容を提案します。担当者などの分からない項目は、推測せずに尋ねます
- 依存関係の候補を、根拠と確からしさを付けて示します。どれを採用するかは、あなたが選びます
- 書き込む前に、ファイルごとの差分を示します。承認したものだけを書きます
- 最後に `validate`、`stale`、`impact` で確認します

## 5. 依存関係を張って、検証する

文書を置いたら、文書どうしの依存関係をフロントマターに書きます。
依存関係があると、ある文書が変わったときに、見直すべき文書を `impact` で洗い出せます。

```yaml
---
type: Task
title: ログイン画面にMFAを追加する
work_state: to_do
owner: tanaka
generated: { by: human:tanaka, at: 2026-11-25T10:00:00+09:00 }
satisfies: /requirements/mfa.md
depends_on: /decisions/auth-provider.md
---
```

- 依存関係は、下流の文書から上流の文書へ書きます。「この文書は、どの文書が変わったら見直すか」を書きます
- パスは、`/` で始めるバンドルの中のパスで書きます
- 依存関係で指せるのは、バンドルの中の文書だけです。バンドルの外のファイルは、上の「代わりの文書」を置いて、それを指します
- 何でもつながないでください。つなぎすぎると、1つの変更で、ほとんどの文書が見直しの対象になります

張り方の考え方は、[プロジェクトマネジメントでの使い方の「依存関係の張り方」](project-management.md#依存関係の張り方) にあります。

書いたら、検証します。

```bash
adaptrace validate
adaptrace graph --format mermaid
```

- `validate` は、フロントマターの誤り、存在しない依存先、循環依存などをエラーにします
- `graph` の出力を、GitHubのMarkdownやMermaidのエディターに貼ると、依存関係を図で確認できます

試しに、上流の文書を1つ選んで `impact` を実行し、思ったとおりの文書が並ぶかを確認します。

```bash
adaptrace impact requirements/mfa.md --order review
```

## 6. PRにして、チームで確認する

バンドルはただのMarkdownです。コードと同じリポジトリに置き、PRでレビューできます。

- 最初のPRでは、どの文書を取り込み、どう依存関係を張ったかを、チームで確認します。`graph` の図をPRの本文に貼ると、説明しやすくなります
- PRをマージした時点が、導入の起点になります。この時点で `adaptrace stale` が何も示さない状態にしておくと、その後の変化を追いやすくなります

## 7. CIとAIエージェントに組み込む

### CIで検証する

CIで `adaptrace validate` を実行すると、壊れた依存関係を含むPRを、マージの前に止められます。
CIは、変更のたびに検査を自動で実行する仕組みです。
`validate` は、エラーがあれば終了コード1で終わり、警告だけなら0で終わります。

GitHub Actionsの例です。

```yaml
name: adaptrace
on: [pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/checkout@v5
        with:
          repository: yutaponium/Adaptrace
          ref: v3.3.0
          path: .tools/adaptrace
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
        working-directory: .tools/adaptrace
      - run: bun .tools/adaptrace/src/cli.ts validate .adaptrace
```

- `ref` には、使うバージョンのタグを書きます

変更要求の見直しを終えるまでマージさせたくない場合は、`adaptrace progress <変更要求>` もCIで実行できます。すべての文書を見直すまで、終了コードが1になります。

### AIエージェントから使う

Claude CodeなどのAIエージェントに、MCPサーバーとして登録できます。
MCPは、AIエージェントが外部のツールを使うための仕組みです。

```bash
claude mcp add adaptrace -- adaptrace mcp .adaptrace
```

v2.0.0からは、Claude CodeでAdaptraceのプラグインを使うと、MCPサーバーも登録されます。このコマンドは要りません。両方で登録すると、ツールが二重になります（[README](../../README.md#skillの追加)）。

cloneして使う場合は、`adaptrace` を `bun ~/tools/adaptrace/src/cli.ts` に置き換えます。

MCPサーバーは、ファイルに書き込みません。エージェントは、更新案を作るだけです。適用するかどうかは、人が決めます。

導入先のリポジトリに `CLAUDE.md` や `AGENTS.md` がある場合は、エージェントへの指示を追加しておくと、使い忘れを防げます。

```markdown
## 要件と判断の文書

- 要件、設計の判断、タスク、リスクは `.adaptrace/` にある（Adaptraceのバンドル）
- 要件や判断を変更したら、`impact` で影響を受ける文書を確認し、更新案を示す
- 既存の文書で手で変えるのは、本文だけにする。フロントマターのキーは `adaptrace set`、依存関係のキーは `adaptrace link` で変える。`generated`、`verified`、`modified` は手で書かない
- 見直した文書は `adaptrace review` で記録する。見直しで本文の意味を変えたら、`--meaning-changed` を付ける。見直しでない本文の変更は、`adaptrace stamp` で記録する
```

エージェントが文書を直接書いた場合に備える設定（指示の文例、hook、CI）は、[AIエージェントに文書を作らせるガイド](agents.md) にあります。

エージェントへの頼み方の例は、[プロジェクトマネジメントでの使い方の「AIエージェントに任せる」](project-management.md#aiエージェントに任せる) にあります。

## 8. 運用を始める

導入した後は、次の場面で使います。

| 場面 | 使うコマンド | 詳しい説明 |
| --- | --- | --- |
| 文書を変更したとき | `impact`、`assess` | [変更要求が来たら](project-management.md#変更要求が来たら) |
| 変更要求を受けたとき | `estimate`、`conflicts`、`meeting` | [変更要求を受け付ける](pmbok.md#3-変更要求を受け付ける) |
| 変更要求の見直しの状況を確認するとき | `progress` | [もれがないことを確認する](pmbok.md#5-もれがないことを確認する) |
| 定例の会議の前 | `stale`、`board`、`list` | [定例の点検](project-management.md#定例の点検) |

手で書いた文書や、移行した文書には、内容のハッシュ（`content_sha256`）がありません。そのままでは、`validate --strict` が `missing-content-hash` で失敗します。文書を書き込むコマンドも、規則に合わない文書として断ります（ADR-082）。前の版で作ったバンドルは、[移行](#前の版で作ったバンドルを移行する)のときに、まとめてハッシュを追加します。残った文書と、移行した後に手で書いた文書は、文書を指定します。内容が記録のとおりであることを確認した文書は、`adaptrace migrate <文書>... --by human:<ID> --write` でハッシュを追加します。確認できない文書は、見直してから `adaptrace migrate <文書> --reviewed --by human:<ID> --write` で記録します。

文書を更新したときは、変更をコマンドで記録します。手で変えるのは本文だけです。フロントマターは手で書きません（ADR-078）。どのコマンドも、`--write` を付けずに実行すると差分を示すだけです。

- 内容を変えたら、`generated` が今の日時になります。その文書に依存する文書が、見直しの対象になります。内容とは、本文、`title`、依存関係のキー、`sources` です（ADR-063）
- 見直して本文の意味を変えたら、`adaptrace review <文書> --meaning-changed --by human:sato --write` で記録します。見直しでない本文の変更は、`adaptrace stamp <文書> --by human:sato --write` で記録します。どちらも `generated` を書きます
- 見直して、変更が要らなかったら、`adaptrace review <文書> --by human:sato --write` で記録します。`generated` は変えずに、`verified` を書きます。言い回しだけを修正したときも同じです。依存する文書は、見直しの対象になりません。見直しの依頼（`review_requested`）も、同じ書き込みで済ませます（ADR-077）
- 依存先より古い文書の見直しを記録するときは、照らして見直した依存先を `--ack <依存先>` で示します。ないと、`review` が断ります
- `work_state` や `owner` などのキーは、`adaptrace set <文書> --set work_state=done --by human:sato --write` で変えます。変更要求の判断は、`adaptrace decide` で記録します。`work_state` や `owner` だけを変えたときは、`generated` を変えません。`title` と `sources` を変えたときは、`generated` を書きます。依存関係のキーは `adaptrace link` で変えます
- どのコマンドも、`modified` を今の日時にします

## 前の版で作ったバンドルを移行する

v3.x以前の版で作ったバンドルは、今の版のデータ形式（`format: 3`）に移行してから使います。移行するまで、ほとんどのコマンドは、移行が必要だと示して終わります。

移行で変わるのは、フロントマターだけです。本文は変わりません。どの文書が見直しの対象かも、移行の前後で同じです。

- `state` を、作業の進み具合（`work_state`）と、判断の状況（`decision_state`）に分けます
- 承認か却下が済んだDecisionや、議事録などを、確定した文書として記録します（`finalized`）。確定した文書の本文は、後から変えられません
- 内容のハッシュと、見直しの記録を、新しい形に書き直します

Claude Codeを使っている場合は、skill `adaptrace-migrate` で、次の手順を対話しながら進められます。人が決めることを1件ずつ尋ね、承認を得てから書き込みます。skillの入手方法は、[「Claude Codeに取り込みを手伝ってもらう」](#claude-codeに取り込みを手伝ってもらう) と同じです。

1. **全員の環境とCIを、新しい版に更新します。** 前の版のAdaptraceは、新しい形式を読めません
2. バンドルをgitにコミットします。コミットしていない変更があると、移行は断られます。gitで管理していないフォルダでは、全体のコピーを作り、以降のバンドル全体の `migrate` に `--no-git` を付けます
3. 変更の内容を確認します。この段階では、何も書き込みません

   ```bash
   adaptrace migrate
   ```

4. 「Not migrated」と示された文書があれば、1件ずつ対処します。文書ごとに、理由と、選べる対処と、続けて実行するコマンドが示されます。すべて対処したら、コミットして、3に戻ります。「For a person to confirm」に「it becomes a draft」と示された判断は、下書きになります。移行した後に `finalize` で確定できますが、確定の日時は、そのときの日時になります。承認か却下が済んでいて、元の日時で確定した文書として移すなら、書き込む前に `state` に `accepted` か `rejected` を書き、コミットします。`it has no generated` と示された文書は、`adaptrace migrate <文書> --stamp --by human:<ID> --at <書いた日時> --write` で、書いた人と日時を記録します。後の日時の記録があって断られたら、文書の全体を見直し、`--stamp` と `--at` の代わりに `--reviewed` を付けて記録します
5. 書き込みます

   ```bash
   adaptrace migrate --write
   ```

6. **「For a person to confirm」の一覧を控えます。** 移行した後は、この一覧は表示されません
7. `adaptrace validate` で確認し、コミットします

v2.x以前の版で作ったバンドルは、2回に分けて移行します。1回目の `migrate --write` は `format: 2` にし、gitの履歴から日時とハッシュを追加します。「Still not following the rules」と「Left as they are」に示された文書を確認して記録し、コミットしてから、もう一度3から進めます。

### 移行を断られたとき

| 理由 | 対処 |
| --- | --- |
| 記録のない変更がある | 見直していれば `adaptrace migrate <文書> --reviewed --by human:<ID> --write`（意味を変えたなら `--meaning-changed` も付ける）、見直していなければ `adaptrace migrate <文書> --stamp --by human:<ID> --write` で記録する |
| 置き換えられたはずの判断が、有効なまま残っている | 有効でなければ `status: deprecated` を書く。有効なら、新しい判断の `supersedes` を外す |
| 要件やタスクなど、更新を続ける文書に `supersedes` がある | `supersedes` を外し、何の後継かを本文にリンクで残す |
| 内容のハッシュがない | 内容が記録のとおりなら `adaptrace migrate <文書> --by human:<ID> --write` で追加する |

移行の前は、`set` や `link` を使えません。`supersedes` や `status` は、手で修正します。内容を変えた文書は、示されたコマンドで記録します。

### 移行した後に確認すること

| 表示された項目 | すること |
| --- | --- |
| 判断の状況が分からない変更要求 | 承認か却下かが分かれば、`adaptrace decide <変更要求> --decision-state approved --by human:<ID> --write` で記録する。作業が終わっていても、記録するまでは未決として扱う |
| 移し先が決まらない `state` | `adaptrace set <文書> --unset state --by human:<ID> --write` で削除する。TaskやRiskの進み具合として残すなら、`--set work_state=<値>` を加える。状態を持たない型では、独自のキーに移す |
| 確定できなかった判断 | 下書きになる。検討中なら、そのままでよい。承認か却下が済んでいれば、`adaptrace finalize <文書> --decision-state <値> --by human:<ID> --write` で確定する |
| 廃止した文書への依存 | 今のままで成り立つかを確認し、`adaptrace review <文書> --by human:<ID> --write` で記録する |

ブランチのマージで、前の形式の文書が後から入ることがあります。`validate` が `older-hash-method` で示す文書は、もう一度 `adaptrace migrate` を実行して移行します。`legacy-state` で示す文書は、`adaptrace set <文書> --unset state --set work_state=<値>` などで、値を新しいキーに移します。

## つまずきやすい点

- **バンドルの中の `.md` ファイルには、すべてフロントマターが必要です。** `index.md` と `log.md` を除き、`type` のないMarkdownファイルは、`validate` のエラーになります。メモや説明の `README.md` は、バンドルの外に置きます
- **日時にはタイムゾーンを書きます。** `2026-11-25` や `2026-11-25 10:00` は「日時なし」として扱われ、比較できません。`2026-11-25T10:00:00+09:00` のように書きます
- **`status` に進み具合を書かないでください。** `status` は、ライフサイクル（`draft`、`stable`、`deprecated`）だけに使います。作業の進み具合は `work_state` に、判断の状況は `decision_state` に書きます
- **整形ツールの設定を確認します。** リポジトリでMarkdownの整形ツールやlintを使っている場合は、フロントマターを書き換えないかを確認します。書き換える場合は、`.adaptrace/` を対象から外します
- **すべての文書に `generated` を書きます。** v0.9.0から、最終更新は `generated.at` だけで決まり、gitのコミットの日時は使いません。`generated` のない文書は比べられないので、`adaptrace validate` が警告します。これまでgitの日時に頼っていたバンドルは、[移行](#前の版で作ったバンドルを移行する)のときに日時を書きます
- **`created` と `modified` のない文書は、一度だけ移行します。** 推奨キーなので、ないと `validate --strict` とプラグインのhookが警告します。v2.x以前のバージョンで作ったバンドルでは、最初の `adaptrace migrate --write` で、`created` には文書を追加したコミットの日時を、`modified` には `generated` か、それより新しい `verified` や `review_requested` の最も新しい日時を書きます。移行した後は、どのコマンドもgitを見ません。移行の後も `created` がなく、`generated` がないか読めない文書は、見直してから `adaptrace migrate <文書> --reviewed --by human:<ID> --write` で記録します。`created` も書きます（ADR-085）
