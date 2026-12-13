---
name: adaptrace-sync
description: AdaptraceのバンドルのタスクとBacklog.mdのタスクを、adaptrace syncで同期する。書き込む前に、変更と問題（両側で変わった衝突、Backlog.mdで見つからないタスク、対応しないstate、重複したbacklog.id）を項目ごとに示し、どちらにそろえるかなどの扱いを利用者と決める。利用者が「Backlog.mdと同期したい」「Backlog.mdの変更を取り込んで」「syncで衝突が出た」と言ったときに使う。判断は人が行う。書き込むのは、利用者が承認した後だけ。
---

# adaptrace-sync

バンドル（既定は `.adaptrace/`）のTaskと、Backlog.md（既定は `backlog/`）のタスクを、`adaptrace sync` で同期する。
`sync` は、変わった側から変わっていない側へ内容を写し、両側で変わったタスクは衝突として知らせる。
このskillは、`sync` の計画を項目ごとに示し、衝突などの扱いを利用者と決めてから書き込む。
キーとコマンドの正確な決まりは、Adaptraceの `docs/spec/schema.md` の「Backlog.mdとの変換」にある。使い方は `docs/guide/backlog-md.md` にある。
どれもAdaptraceのリポジトリにあり、探し方は下の「共通の書き方」にある。手順の判断に迷ったときに読む。

## よく通る流れ

最も多いのは、両側で変わったタスクを同期し、衝突したタスクをどちらかの側にそろえる場面である。

1. 実行方法、バンドルの場所、Backlog.mdのディレクトリを確認する（手順0の1から3）。Adaptraceの版とバンドルの移行も確認する（「共通の書き方」の「Adaptraceの版」）。`statuses` を控え、`validate` を実行する（手順0の4と5）
2. `--write` を付けずに `adaptrace sync --format json` を実行し、計画を変更と問題に分けて表で示す（手順1の1と2）
3. 衝突ごとに両側の値を並べ、どちらにそろえるかを尋ねる。選ばなかった側の変更は失われると伝える（手順2の「衝突」）
4. 決めた `--resolve` を付けて、`--write` を付けずにもう一度実行し、計画を確認する（手順3の2）
5. コマンドと計画を示して承認を得てから、`--write` を付けて実行する（手順3の3と4）
6. `sync`、`validate`、`stale` を実行し、結果を確認する（手順3の6から8）
7. 書き出したタスク、取り込んだタスク、衝突ごとにそろえた側を報告する（手順4）

これは手順への案内である。新しい決まりはここに書かない。手順と食い違うときは、手順に従う。

## 守ること

- **利用者が承認する前に、ファイルを書き換えない。** `sync` は、`--write` を付けたときだけ書き込む。`--write` を付けて実行する前に、実行するコマンドと、`--write` を付けない計画を示して承認を得る。文書を編集するときは、差分を示して承認を得る（Adaptraceの設計原則6）
- 利用者が「おすすめで」と判断を任せても、それは書き込みの承認ではない。おすすめの内容を示し、書き込んでよいかを改めて尋ねる
- **衝突でどちらにそろえるかを、自分で決めない。** 両側の内容を示し、利用者が決める。選ばなかった側の変更は失われることを伝える
- 書き換えてよいのは、次だけにする。ほかの文書は変えない
  - `sync --write` が書く、AdaptraceのTaskの文書と、Backlog.mdのタスクのファイル
  - 手順2で利用者と決めた、AdaptraceのTask文書のキーと本文
  - `log.md`：行を追加するだけ
- **Backlog.mdのファイル（`config.yml` を含む）は、`sync --write` のほかでは書き換えない。** 手で書き換えると、`backlog.sync` のハッシュと食い違い、次の `sync` で衝突になる。Backlog.mdの側で変えることは、利用者に案内する
- `backlog.sync` と `backlog.fields` は、手で書き換えない
- 文書を削除しない。利用者が明示したときだけ、差分を示して削除する
- コミットとpushは、利用者に頼まれたときだけ行う
- 利用者に尋ねるときは、選択肢で尋ねるツール（AskUserQuestion）があれば使う。なければ、番号付きの選択肢を文章で示して、返事を待つ

## パスの書き方

| 場面 | 書き方 | 例 |
|---|---|---|
| コマンドに渡す文書 | バンドルの中のパス。先頭に `/` を付けない | `adaptrace sync --resolve tasks/manual.md=backlog` |
| フロントマターのキーの値 | バンドルの中のパス。先頭に `/` を付ける | `depends_on: /tasks/login-mfa.md` |
| Backlog.mdのタスク | `--backlog` のディレクトリの中のパス | `tasks/back-12 - 設計書を書く.md` |

## 共通の書き方

Adaptraceのskillに共通の決まり。

- **コマンドの書き方**：手順0で決めた実行方法を、このskillでは `adaptrace` と書く。実行するときは、`adaptrace` をそのコマンドに置き換え、毎回省略せずに書く（例：`bun ~/tools/adaptrace/src/cli.ts validate`）。1回の実行には、1つのコマンドだけを書く。読むだけのコマンド（`validate`、`stale`、`--write` を付けないプレビューなど）は、並列に実行してよい。書き込むコマンド（`--write` を付けたコマンドなど）は、並列に実行しない。1つずつ順に実行し、結果を確かめてから次を実行する。シェルの変数、エイリアス、ループ、`&&` や `;` でのつなぎ、`$?` を使わない。実行環境によっては、拒否されたり承認を求められたりするため。終了コードは、コマンドが失敗したときにツールの結果に示される。ファイルを読むときは、シェルではなく、ファイルを読むツール（Readなど）を使う。コマンドは、作業中のリポジトリのルートで実行する。バンドルの既定の場所と、コマンドに渡すパスは、ルートを基準にするため
- **Adaptraceの仕様とガイドの場所**：Adaptraceのリポジトリにあり、作業中のリポジトリにはない。次の順に探す
  1. 実行方法が `bun <パス>/src/cli.ts` なら、仕様は `<パス>/docs/spec/schema.md`、ガイドは `<パス>/docs/guide/` にある
  2. `bun add -g` でインストールした `adaptrace` コマンドなら、Bunの既定では `~/.bun/install/global/node_modules/adaptrace/docs/` にある
  3. このskillをClaude Codeのプラグインとしてインストールした場合は、`${CLAUDE_PLUGIN_ROOT}/docs/` にある（仕様は `spec/schema.md`、ガイドは `guide/`）
  4. どれもないか、読めなければ、`adaptrace --version` で版を確認し、 `https://github.com/yutaponium/Adaptrace/tree/v<版>/docs` を読む。それも読めなければ、推測せずに利用者に尋ねる
  - 型、キー、`state` の値の決まりに迷ったら、文書を書く前に仕様を読む
- **`generated.by`**：skillの手順に `by` の決まりがあれば、それに従う（例：見直しの記録は、判断した人にする）。決まりがなければ、エージェントが書いた文書は `<エージェント>/<モデルのID>` にする（例：`claude-code/claude-opus-5-5`）。モデルのIDは、表示名ではなく、APIで使う識別子である。分からなければ、`<エージェント>` だけにする（例：`claude-code`）。利用者が自分の名前を希望したら、`human:<ID>` にする
- **日時**：`generated.at` などの日時は、タイムゾーン付きのISO 8601で書く（例：`2026-11-26T10:00:00+09:00`）。GNUのdateなら、`date --iso-8601=seconds` で取得できる。`--at` を付けずに実行すると、CLIはUTC（`Z`）で書く。正しい形なので、書き直さない。この節のコマンド例の `--at <日時>` は、日時を渡すときの書き方である。付けるか、どの日時を渡すかは、skillの手順に従う。手順が `--at` を付けないと決めていれば、例からも外して実行する
- **日時の記録とフロントマターの変更**（ADR-063、ADR-064、ADR-078）：既存の文書で手で書くのは、本文だけである。フロントマターは、コマンドで変える。`generated` と `verified` は、コマンドが書く。コマンドは、内容のハッシュを `content_sha256` に書き、`modified` も更新する。ハッシュに入るのは、本文、`title`、`sources`、依存関係のキーである。ほかのキー（`state`、`status`、`owner`、`due`、`stale_after`、評価のキーなど）は入らない。記録を手で書いても `content_sha256` は変わらないので、`validate` が `stale-generated` を出し続ける。`dependency_versions` は、依存先ごとに、最後に見直した時点の版を記録するキーである（ADR-092）。コマンドが書き、ハッシュには入らない。手で書かない。各項目の `by` と `at` は依存先の版で、`of` はその項目を書いた時点の文書自身の `content_sha256` の短縮形である。差分に出たら、利用者には「どの版の依存先に照らして見直したかの記録」と説明する
  - 既存の文書でフロントマターのキーを変えるときは、`adaptrace set <文書> --set <キー>=<値> --unset <キー> --by <by> --at <日時>` を使う。`--set` と `--unset` は繰り返し指定できる。差分は、`--write` を付けずに実行した出力で示す。承認を得てから `--write` を付けて実行する。`title` か `sources` が変わると `generated` を書き、ほかのキーだけなら `modified` だけを書く。`by` は、skillの手順に決まりがなければ、そのskillが `generated` に書く `by` と同じにする
  - `sources` は、題ごとに `--set sources=<題>` を繰り返す。一覧全体を置き換え、同じ題の出典は `resource` などを残す。`resource` や `url` のある出典を新しく追加するときだけは、手で書き、`stamp` で記録する
  - 依存関係のキーは `adaptrace link`（下の「依存関係を変えるとき」）、`supersedes` は `adaptrace supersede` で追加し、`adaptrace link --remove` で外す。`set` は、これらのキーと記録のキー（`generated`、`verified`、`modified`、`created`、`timestamp`、`review_requested`、`resource_sha256`、`content_sha256`、`dependency_versions`）を断る。`resource_sha256` は、`review --files` で記録する
  - 既存の文書の本文を手で変えたら、書き終えた後に記録する。見直しの記録は、下の「見直しを記録するとき」に従い、`adaptrace review` で書く。見直しでない変更（skillの手順で本文に追記したときなど）は、`adaptrace stamp <文書>... --by <by> --at <日時> --write` で `generated` を書く。`by` と `at` は、skillの手順が `generated` に書くと決めた値にする
  - 新しい文書を手で作るときは、フロントマターも手で書く。`created: { by, at }` を書き、値は `stamp` に渡す `--by` と `--at` と同じにする。`generated` と `modified` は書かない。その後に `stamp` を実行し、`generated`、`modified`、`content_sha256` を書かせる。手で `generated` を書いた文書には、`content_sha256` がない。`stamp` は、その文書を共通の検査で断る。skillの手順が、元の日時を残すために `generated` を手で書くと決めているときは、その手順に従う
  - 見直しの依頼（`review_requested`）の項目は、手で削除しない。「見直しを記録するとき」に従い、`adaptrace review` で済ませる（ADR-072）
  - `adaptrace new`、`supersede`、`sync`、`stamp`、`set`、`link`、`review` など、`--write` で書き込むコマンドは、記録を自分で書く。その後に本文を手で変えたら、上のとおり記録する
  - `stamp`、`set`、`link`、`review` が `give a later --at` で断ったら、その文書には `--at` より後の記録がある。`--at` を付けずに実行し直す。今の日時で書く。ただし、skillの手順が `--at` を外さないと決めている場合は、その手順に従う
  - `validate reports errors in <文書> with this change` で断ったら、変更した後の文書にエラーがある。もともとあるエラーでも出る。`adaptrace validate` でその文書のエラーを確認し、もともとあるエラーなら、先に修正する。なければ、その変更で依存先がなくなるか、循環依存になる。変更の内容を利用者と見直す。`with this change` のない `validate reports errors` で断ったら、そのエラーを先に修正する
  - `stamp` が `its content has not changed since its latest record` で断ったら、内容は最新の記録から変わっていない。内容以外のキーは `set` で変える。見直しの記録なら、`review` で書く
  - `set` が `nothing to change` で断ったら、渡した値は今の値と同じである。変えるキーと値を確認する
  - `edit it by hand` で終わるメッセージで断ったら、フロントマターに、コマンドが安全に書き換えられない箇所がある。記録の行にあるコメントや、引用符で囲んだキーなどである。その箇所を利用者に示し、手で修正してもらってから、もう一度実行する。`generated` と `verified` は、このときも手で書かない
  - `--at <日時> is in the future` で断ったら、`--at` に渡した日時が今より先である。取得した日時を確認する。`has a record or modified in the future` で断ったら、その文書の記録か `modified` の日時が、今より先である。正しい日時を利用者に確認し、修正の差分を示して承認を得てから、もう一度実行する
  - `missing-content-hash` は、`content_sha256` がなく、記録のない変更を調べられない文書である。`validate --strict` で失敗する。この実行の中で、このskillが手で `generated` を書き、その後にハッシュに入る内容が変わっていない文書なら、`adaptrace migrate <文書> --by <by> --write` で `content_sha256` を追加する。`generated` の日時は変わらず、`modified` は今の日時に更新される。`migrate` の出力の `Still not following the rules after this` に示された文書があれば、理由と案内を利用者に示す。以前の実行で書いた文書は、既存の文書と同じに扱う。`adaptrace new` が作った文書には、`content_sha256` がある。skillの手順が元の日時を残すと決めた文書は、その手順に従う。既存の文書は変えず、`validate` のメッセージの案内を利用者に示す。案内の `adaptrace migrate <文書> --by` は、内容が記録のとおりだと利用者が確認した文書にだけ使う。エージェントは、自分が書いていない文書を確認したことにしない。`unknown-hash-method` では、文書を変えず、Adaptraceを新しい版にするよう利用者に伝える。`content_sha256` と `sha256` を手で書かない
- **Adaptraceの版**：`adaptrace --help` のコマンドの一覧（`Commands:`）に、`stamp <document>`、`set <document>`、`link <document>`、`review <document>`、`migrate [bundle]` で始まる行がなければ、記録を書く前に、Adaptraceを新しい版にするよう利用者に伝えて、作業を中止する。バンドルがあれば、その場所を決めた後、文書を書く前に、`adaptrace migrate --bundle <バンドル> --format json` を `--write` を付けずに実行する。JSONが出力されたら、終了コードにかかわらず `config` を読む。`config` が `null` なら移行済みで、ほかのキー（`documents`、`remaining` など）は見なくてよい。規則に合わない文書は、書き込むときにコマンドが断り、対処を示す。`config` が `null` でなければ、バンドルはまだ移行されていない。その場合は書き込まず、利用者にバンドル全体の移行を案内し、移行が済んでから作業を始める。JSONが出力されずに終了したら、原因を推測せず、書き込まずにメッセージを利用者に示す。示すのは `adaptrace:` で始まる行だけでよい。ただし、メッセージが `give the bundle's root` で終わるときは、`--bundle` の誤りなので、メッセージにあるバンドルのディレクトリを渡して実行し直す。移行前のバンドルで、コミットしていない変更があるときなども断る。利用者がメッセージに従って対処したら、確認をやり直す。対処しないなら、作業を中止する
- **依存関係を変えるとき**（ADR-072）：依存関係のキー（`depends_on`、`derived_from`、`satisfies`、`blocks`、`changes`）は、手で書かない。`adaptrace link <文書> --add <キー>=<依存先> --remove <キー>=<依存先> --by human:<ID> --at <日時>` で変える。`--add` と `--remove` は繰り返し指定できる。依存関係を外すだけの変更は、`generated` も `verified` も書かず、依存元に伝えない。外したことで文書の意味が変わったと利用者が判断したときは、`--meaning-changed` を付ける。`generated` が書かれ、依存元が見直しの対象になる。差分は、`--write` を付けずに実行した出力で示す。`content_sha256` と `dependency_versions` の値は省略してよい。依存先を同じ作業で新しく作るときは、まだ実行できないので、差分を手で示す。作った後に `--write` なしで実行し、示した差分と比べる。日時（`at`）、`content_sha256`、`dependency_versions` の違いは比べない。同じなら改めて尋ねずに書き、違えばプレビューを示して承認を得直す。依存先を同じ作業で作ったか、`--at` なしで更新したときは、`--at` を付けない。依存先の `generated.at` より前の記録になるのを防ぐためである。承認を得てから `--write` を付けて実行する。`by` は判断した人のIDにする。プレビューにも `--by` が要るので、最初の差分を示す前にIDを確定する。gitのユーザー名などから推測しない。既存の記録にある `human:<ID>` は候補として示してよいが、本人に確認する。`--ack`、`--because`、`--add` の依存先は、バンドルの中のパスで書く。先頭の `/` と `.md` は、あってもなくてもよい。skillが新しく作る文書（テンプレートで書く文書、skill `adaptrace-adopt` で取り込む文書）は、依存関係のキーも手で書く。`adaptrace supersede` が自分で行う付け替えは、`link` を使わない
  - 付け替えは、`--remove` と `--add` を1回の `link` で指定する。依存先を追加するので、`--reviewed` を付けられる。`--reviewed` を付けると断られるのは、外すだけのときである
  - 依存先を追加するとき（付け替えを含む）は、新しい依存先の下でも本文が成り立つかを、文書ごとに利用者に尋ねる。プレビューを示す前に尋ね、`--reviewed` を付けるかを決めてからプレビューを示す。利用者が判断を任せたとき（「おすすめで」など）は、おすすめの判断を示して承認を得る。承認を得られなければ、判断できないときと同じく扱う。成り立つと言われたら、`--reviewed` を付ける。`verified` を書く。判断できないと言われたら、付けない。`link` が見直しの依頼を書き、見直すまで `stale` が示す。見直しが要る文書として報告する
  - 本文の修正も要ると言われたら、skillの手順が本文の変更を認めているときだけ、本文を修正する。先に `--reviewed` を付けずに `link` を実行し、本文を修正した後に、`adaptrace review <文書> --because <追加した依存先> --by human:<ID>` で記録する。本文の意味を変えたときは `--meaning-changed` を付ける。`--because` を付けないと、ほかの文書についての依頼まで済ませてしまう。`status: draft` の文書では、`review` の代わりに `adaptrace stamp <文書> --by <by>` で記録する。`review` は、`--because` がなければ、承認するときに判断する依頼まで済ませるためである。本文の変更を認めていないskillでは、「判断できない」と同じく扱い、本文の修正が要ることを報告する
  - 依存関係を外すだけなら、`--reviewed` は付けない。付けると断られる。外すだけの変更は見直しではないので、`link` は `verified` も `generated` も書かず、`modified` と `content_sha256` だけを更新する（ADR-090）。残る `dependency_versions` の項目は、版を変えず、`of` を新しい内容に合わせる。下流の文書は見直しの対象にならない。外した依存先についての見直しの依頼も、`link` が削除する。ただし、ほかの依存関係のキーにその依存先が残れば、依頼も残る。ほかの依存先の見直しは記録されないので、`stale` に挙がっていた文書は挙がったまま残る
  - `status: draft` の文書では、`--reviewed` を付けない。`link` は `generated` を書く。承認するときに見直すためである
- **見直しを記録するとき**（ADR-077、ADR-067、ADR-072）：見直した文書は、`adaptrace review <文書> --by human:<ID> --at <日時>` で記録する。記録の方法は、コマンドが文書の状態から決める。変更が要らなかったか、言い回しだけを修正したなら `verified` を書く。`--meaning-changed` を付けたら `generated` を書く。見直しの依頼（`review_requested`）も、同じ書き込みで済ませる。差分は `--write` を付けずに実行した出力で示し、承認を得てから `--write` を付けて実行する。本文を修正したときは、承認を得た本文を書いた後でなければ、プレビューを実行できない。本文の差分と一緒に承認を得る。本文を書いた後にプレビューを実行し、日時、`content_sha256`、`dependency_versions` のほかが承認した内容と同じなら、改めて尋ねずに `--write` を付けて実行する。`--ack` は、`stale` の `older-than-dependency` に出た依存先にだけ付ける。依存先の版は、`generated` を書く記録だけで変わる。`generated` のある依存先に `verified` だけを書いた見直しでは、版が変わらないので、その依存先に `--ack` は要らない
  - `--meaning-changed` は、見直しで文書の意味を変えたときだけ付ける。本文を修正したときのほか、依存先の変更で、本文はそのままでも意味が変わったと利用者が判断したときも付ける（ADR-098）。下流の文書が、見直しの対象になる。変更が要らなかったときと、言い回しだけを修正したときは付けない
  - `--because <文書>` で、その文書についての依頼だけを済ませる。繰り返し指定できる。付けなければ、すべての依頼を済ませる
  - 依頼のある文書で、判断した依頼が1つもないまま記録するときは、`--keep-requests` を付けて `review` を実行する。付けないと、判断していない依頼まで済ませるためである。`--keep-requests` は `verified` を書き、依頼を残す。本文の意味を変えたときは、`--keep-requests` を使えない。`stamp` で記録する。依頼は残る
  - `resource` と `sources` のファイルも見直したときは、`--files` を付ける。ファイルの今のSHA-256を記録する
  - 判断できないと言われた文書では、実行しない。依頼は残し、見直しが要る文書として報告する
  - 見直しの記録は、言い回しだけの修正も含めて、すべて `review` で書く。`stamp` は、見直しでない変更を `generated` で記録するコマンドである（ADR-089）
  - `status: draft` の文書も記録できる。`status` は変わらない。承認は、`set` で `status` を変える別の操作である
  - `review` は、記録のないまま手で変えられた本文を断らず、言い回しの修正として `verified` で記録する。`--meaning-changed` を付ければ `generated` で記録する。このskillで本文を変えていない文書でも、先に `adaptrace validate` でその文書の `stale-generated` を確認する。作業の初めに実行した結果で足りる。その後に書き込んだ文書は、このskillが記録している。本文が変わっていたら、何が変わったかを示し、意味を変えたかを利用者に尋ねてから、`--meaning-changed` を付けるかを決める
- **CLIが断ったとき**（ADR-072、ADR-088）：`review` と `link` は、記録が見直していない変更まで済ませてしまう場合に断る。`stamp` と `set` は、編集の記録なので確認しない。依存先の見直しは記録されず、`stale` は文書を挙げ続ける。メッセージに従い、次のように対応する
  - `is older than <依存先>, which it depends on`：その依存先は、文書を最後に見直した後に変わっている。記録すると、その依存先の変更の見直しも済んだことになる。その変更の下でも本文が成り立つかを利用者に確認する。成り立つなら、すでに付けた `--ack` に加えて、メッセージに挙がった依存先ごとに `--ack <依存先>` を付けて実行し直す。判断できなければ実行せず、見直しが要る文書として報告する
  - `stale-generated`、`its content changed after`、`its body changed after`、`its frontmatter changed after`、`its title, dependency keys or sources changed`：記録のない内容の変更がある。何が変わったかを利用者に確認する。手で変えたフロントマターは、元に戻してから `set` か `link` で変える。手で変えた本文は、`review` か `stamp` で記録してから、`set` などをもう一度実行する。それ以外は、メッセージが案内するコマンドで記録してから、もう一度実行する
  - `it has no content_sha256`、`its latest record is the legacy timestamp`、`has no by, or no at`、`content_sha256 is not valid`、`a review request that cannot be read`、`review_requested is not a list`：記録か見直しの依頼が、今の規則に合わない（共通の検査、ADR-082）。文書を変えず、メッセージの案内を利用者に示す。`adaptrace migrate <文書> --by` は、メッセージがそれを案内していて、内容が記録のとおりだと利用者が確認したときだけ実行する。そうでなければ、利用者が文書の全体を見直してから、`adaptrace migrate <文書> --reviewed --by <利用者>` で記録する。意味を変えたなら `--meaning-changed` を付ける。記録してから、もう一度実行する
  - `has no adaptrace.yml`、`adaptrace.yml has format … older than`、`the bundle is not migrated yet`：バンドルが、まだこの版の形式に移行されていない。バンドル全体の `adaptrace migrate --write` は多くの文書を書き換えるので、エージェントは実行しない。利用者に移行を案内し、移行が済んでから実行し直す
  - `newer than`（`adaptrace.yml` の `format`）、`a hash of a method a later version wrote`：後の版のAdaptraceが書いたバンドルか文書である。文書と `adaptrace.yml` を変えず、Adaptraceを新しい版にするよう利用者に伝える
  - `stale cannot read`、`fix it by hand`、`edit it by hand`、`fix it first`：その箇所を利用者に示し、手で修正してもらう。フロントマターのコメントや引用符が原因なら、利用者に取り除いてもらってから実行し直す
  - `is a draft`：`link` なら、`--reviewed` を付けずに実行し直す
  - `has no record of its content`：`review` と `link --reviewed` は、記録のない文書に `verified` を書かない。本文の意味を変えたなら、`--meaning-changed` を付けて実行し直す。変えていなければ、先に `stamp` で `generated` を書いてから、`--meaning-changed` を付けずに実行し直す。`--at` の決め方は、skill `adaptrace-review` の手順に従う。`link` と `set` が同じメッセージで断ったときは、その文書の内容は誰も記録していない。内容を利用者に示し、記録してよいかの承認を得る。承認を得たら、`stamp` で記録してから、同じコマンドを実行し直す（ADR-090）。この実行でskillが新しく作った文書なら、`--by` と `--at` はskillの手順が `generated` に書くと決めた値にする。ほかの文書では、`--by` は内容を書いた人かエージェントにする。人は `human:<ID>`、エージェントは「`generated.by`」の形にする。分からなければ、承認を求めるときに利用者に尋ねる。gitのユーザー名などは、案として示して確認を得る。確認なしに使わない。利用者も分からなければ、承認した人の `human:<ID>` にする。`--at` は、内容を書いた日時が分かればその日時にし、分からなければ付けない。`stamp` は `generated` を書くので、依存元が見直しの対象になる。ただし、`content_sha256` のない手書きの文書では、記録があってその文書の項目がない依存元に、その版が書かれる。その依存元のファイルも変わり、見直しの対象にはならない（ADR-103）。どちらになるかは、`--write` を付けない `stamp` の出力（`dependency_versions` の行）で確認する。この依存元の書き込みは、skillが書き換えてよい文書に含まれていなくても、`stamp` の一部として扱う。どちらになるかと、書かれる依存元を、承認を求めるときに伝える
- **新しいキーの位置と書き方**：skillの手順に、キーの位置や書き方（1つの値か、リストか）の決まりがあれば、それに従う。決まりがなければ、次のとおりにする。`new`、`supersede`、`sync`、`stamp`、`set`、`link`、`review` が書くキーの位置は、CLIに任せ、手で並べ替えない。既存の文書と並びが違っても、そのままにする。フロントマターのキーの順序に、意味はない。手で書くキーは、既存の文書の並びにそろえる。手本がなければ、このskillの例の並びに従う。例にないキーは、`generated` の直前に置く。手で書くキーは、既存の文書がリストで書いていれば、値が1つでもリストにする。`set` が書く形は、そのままにする
- **`log.md`**：日付の見出し（`## YYYY-MM-DD`）は、新しい順に並べる。今日の見出しがなければ、既存の日付の見出しより上に作る。ファイルの題（`# ...`）より上には置かない。行は `* **<ラベル>**: <説明>` の形にする。ラベル（`Creation`、`Update` など）は英語のまま書き、説明はバンドルの文書の本文と同じ言語で書く。`init` が書いた英語の行が既存にあっても、説明は本文の言語でよい。1回の作業は、skillを1回実行した作業全体を指す。文書を作ったなら `Creation`、更新したなら `Update` を、それぞれ1行だけ書き、対象の文書を説明に挙げる。同じ見出しの中では、新しい行を上に書く。今日の日付は、利用者のタイムゾーンで決める。CLIが `Z`（UTC）で書いた日時の日付は使わない。`log.md` は手で書く。フロントマターのないファイルなので、`stamp` などの記録は要らない
- **報告**：最後の報告には、書き込んだファイルの一覧を入れ、コミットしていないことを伝える。コミットとpushは、利用者に頼まれたときだけ行う
- **承認の単位**：1つの文書への操作（`link` のプレビュー、本文の差分、`review` や `stamp` の記録）は、まとめて示し、1回の承認にする。記録のプレビューは、本文を書いた後でなければ実行できないので、実行するコマンドと、記録されるもの（`generated` か `verified`、済ませる依頼）を示す。本文を書いた後のプレビューは、「見直しを記録するとき」のとおり、承認した内容と比べる。プレビューと書き込みで日時（`at`）が変わるのは、違いとして扱わない。判断する人のIDは、プレビューにも `--by` が要るので、最初の差分を示す前に確定する

## 0. 準備

1. Adaptraceの実行方法を確認する。`adaptrace --version` が動かなければ、利用者に尋ねる（例：`bun ~/tools/adaptrace/src/cli.ts`）。以降、ここで決めたコマンドを `adaptrace` と書く（「共通の書き方」）
2. バンドルの場所を確認する。既定は、リポジトリのルートの `.adaptrace/`。なければ、利用者に尋ねる。ほかの場所にあれば、以降のすべてのコマンドに `--bundle <ディレクトリ>` を付ける
   - 場所を決めたら、文書を書く前に、「共通の書き方」の「Adaptraceの版」に従って、Adaptraceの版とバンドルの移行を確認する
3. Backlog.mdのディレクトリを確認する。既定は、リポジトリのルートの `backlog/` で、`config.yml` がある。なければ、利用者に尋ねる。ほかの場所にあれば、以降のすべての `sync` に `--backlog <ディレクトリ>` を付ける
4. `backlog/config.yml` を読み、ステータスの一覧（`statuses`）を控える。Adaptraceの `state` は、ステータスを小文字にして、空白などを `_` にした値で対応する（例：`In Progress` と `in_progress`）
5. `adaptrace validate` を実行し、同期の前からあるエラーと警告を把握しておく
6. 利用者が片方向だけを望んだときは、以降のすべての `sync` に `--direction import`（取り込むだけ）か `--direction export`（書き出すだけ）を付ける。除外した側の変更は `pending` として示され、書き込まれない。除外した側の新しいタスク（`--direction export` ならBacklog.mdの新しいタスク、`--direction import` ならBacklog.mdと対応付いていないTask）は、計画に出ない。報告では、そのことも伝える
7. 依存関係のキーを変えることになったら、判断する人のIDを尋ねる（例：`sato`）。`link` の `--by` に使う（`human:<ID>`）

## 1. 計画を示す

1. `adaptrace sync --format json` を実行する。`--write` は付けない。終了コードが1でも、計画は出力される。`actions` の `kind` が、タスクごとの計画である
2. 計画を、変更と問題に分けて表で示す。`inSync` は、そろっているタスクの数である

| `kind` | 意味 | 分類 |
|---|---|---|
| `export-new` | AdaptraceのタスクをBacklog.mdに新しく作る。IDが振られる | 変更 |
| `export` | Adaptraceで変わった内容を、Backlog.mdに書き出す | 変更 |
| `import-new` | Backlog.mdのタスクを、Adaptraceに新しく作る（`tasks/<id>.md`） | 変更 |
| `import` | Backlog.mdで変わった内容を、Adaptraceに取り込む | 変更 |
| `link` | 両側の内容が同じで、対応づけの記録だけを書く | 変更 |
| `conflict` | 前回の同期の後に、両側で変わった | 問題 |
| `unmapped-state` | `state` に対応するステータスがBacklog.mdにないので、書き出せない | 問題 |
| `missing` | `backlog.id` のタスクがBacklog.mdにない。削除されたか、下書き（`drafts/`）に戻された | 問題 |
| `archived` | `backlog.id` のタスクが、Backlog.mdでアーカイブされた（`archive/tasks/` か `archive/drafts/`）。何も書き込まない | 知らせ |
| `duplicate-link` | 同じ `backlog.id` を持つTaskが2つ以上ある。文書をコピーしたときに起きやすい | 問題 |
| `pending` | `--direction` で除外した側の変更 | 保留 |

   - 表の列は、タスク（`adaptrace`）、ID（`id`）、Backlog.mdのファイル（`backlogPath`）、変わった項目（`fields`）にする。`kind` によって出ない値は、空欄にする
   - 項目の名前は、`title`、`state`、`tags`、`dependencies`（`depends_on` のうちタスクへのもの）、`body`、`fields` である。`body` は本文で、先頭の見出し行（`# <題>`）も含む。題を変えて見出しも変えると、`body` も変わったと出る。`fields` は、`assignee`、`priority` など、Adaptraceに対応する項目がないキーである。どのキーが違うかは計画に出ないので、Backlog.mdのファイルのキーと、Adaptraceの文書の `backlog.fields` を比べて示す
   - `import` と `export` は、Adaptraceの文書とBacklog.mdのファイルを読み、変わった項目の前後の値を示す。`import-new` と `export-new` は、題、ステータス、担当（`assignee`）、ラベルを示す
   - `errors` があれば、ファイルと内容を示す。読めないBacklog.mdのファイルや、`task_prefix` の誤りである。Backlog.mdの側で直すよう案内する。`not imported` で始まるものは、Adaptraceの文書の記録のない変更のため、取り込まなかったタスクである。手順2の「記録のない変更で取り込まなかったタスク」で扱いを決める。ただし、`its dependencies changed` を含むものは、記録のないタスクで、依存関係の変更を `link` と同じく記録できなかったタスクである（ADR-096）。メッセージの案内を利用者に示す
   - `archived` は問題ではないので、扱いを尋ねなくてよい。Adaptraceの文書は変えず、`sync` も何も書き込まない。Backlog.mdのファイル（`backlogPath`）と、Adaptraceの文書の `state` を示す。`changed` が `true` なら、前回の同期の後にAdaptraceの文書が変わっている。その変更はBacklog.mdに書き出されないことを伝える。Backlog.mdの側に反映したいときは、利用者に、Backlog.mdでタスクをアーカイブから戻すよう案内する。Adaptraceの文書の `state` や本文を変えたいと利用者が言ったときだけ、差分を示して変える（手順2の「文書を編集するときの決まり」）。`sync` は、次も `archived` として知らせるが、終了コードは0のままである。
3. 問題がなければ、手順3に進む。`pending` と `archived` は問題ではない

## 2. 問題の扱いを決める

問題ごとに、材料を示して扱いを尋ねる。おすすめと理由を添えてよい。すべての問題の扱いを決めてから、手順3に進む。

### 衝突（`conflict`）

1. Adaptraceの文書と、Backlog.mdのファイル（`backlogPath`）を読む
2. 違う項目（`fields`）ごとに、両側の今の値を並べて示す。本文が違うときは、違う行を示す。Backlog.mdの `status` は、Adaptraceの `state` に当たる。`labels` は `tags`、`dependencies` は `depends_on` に当たる
3. gitの履歴があれば、`git log -p -- <ファイル>` で、それぞれの側で何が変わったかを確認してよい。確認できなければ、今の値だけを示し、どちらが新しいかを断定しない
4. 扱いを尋ねる

| 扱い | 変更 |
|---|---|
| Backlog.mdの側にそろえる | `--resolve <タスク>=backlog` を付ける。Adaptraceの側の変更は失われる。Adaptraceの文書に記録のない変更があると、`sync` は取り込まない（下の「記録のない変更で取り込まなかったタスク」） |
| Adaptraceの側にそろえる | `--resolve <タスク>=adaptrace` を付ける。Backlog.mdの側の変更は失われる |
| 両方の変更を残す | Backlog.mdの側の変更のうち残すものを、Adaptraceの文書に書いてから、`--resolve <タスク>=adaptrace` を付ける。書く内容は、利用者と項目ごとに決める。残せるのは、`title`、`state`、`tags`、`depends_on`、本文だけである。`fields` の項目（`assignee` など）は `backlog.fields` にあり、手で書き換えないので、この扱いでは残せない。`fields` の変更を残したいときは、Backlog.mdの側にそろえるか、同期した後にBacklog.mdの側で設定し直すよう案内する |
| 今回はそろえない | `--resolve` を付けない。衝突のまま残り、次の `sync` でも知らせる |

- `<タスク>` は、バンドルの中のパス（`tasks/manual.md`）か、Backlog.mdのID（`back-3`）で書く。IDの大文字と小文字は区別しない。タスクごとに `--resolve` を1つ付ける
- 全体の `--resolve adaptrace` や `--resolve backlog` は、利用者がすべての衝突を同じ側にそろえると決めたときだけ使う

### 記録のない変更で取り込まなかったタスク（`errors` の `not imported`）

Adaptraceの文書の題、本文、依存関係のキー、`sources` が、記録のないまま変わっている。`sync` は、`--resolve backlog` を付けても、このタスクに内容を変える取り込みをしない。取り込むと、その変更が記録済みとして扱われるためである（ADR-087）。
`adaptrace validate <バンドル> --format json` で、その文書の `stale-generated` を確認し、変わった側（フロントマターか本文か）を示す。gitの履歴があれば、`git diff -- <文書>` で変更を示してよい。扱いを尋ねる。

- 手の変更を残す：その変更を記録する。メッセージの案内のとおり、`adaptrace stamp` か `adaptrace review` を使う（「共通の書き方」）。記録した後に、手順1からやり直す。衝突していれば、あらためて扱いを決める
- 手の変更を捨てて、Backlog.mdの内容にそろえる：利用者が自分で元に戻すよう案内する。このskillは、`git checkout` などで変更を捨てない。戻された後に、手順1からやり直す
- 今回は取り込まない：そのまま残す。次の `sync` でも知らせ、終了コードは1になる

### 対応しない `state`（`unmapped-state`）

`state` の値（`state`）と、Backlog.mdのステータスの一覧（手順0の4）を示し、扱いを尋ねる。
文書を読み、`backlog` のキーがあるかを確認して示す。`backlog` がなければ、まだBacklog.mdにないタスクである。`state` を変えると `export-new` になり、Backlog.mdに新しいIDのタスクができる。このことを、扱いを尋ねるときに伝える。

- Adaptraceの `state` を、ステータスに対応する値に変える：変える値は、利用者が決める。文書の `state` だけを変える
- Backlog.mdにステータスを追加する：利用者に、Backlog.mdの側で追加するよう案内する。このskillは `config.yml` を書き換えない。追加された後に、手順1からやり直す
- 今回は書き出さない：そのまま残す。次の `sync` でも知らせる

### 見つからないタスク（`missing`）

Backlog.mdの `backlog/drafts/` に、同じIDのタスクがあるかを確認して示す。`sync` は、下書きのタスクを変換しない。アーカイブされたタスクは `archived`、`backlog/completed/` のタスクは変換の対象なので、どちらも `missing` にはならない。扱いを尋ねる。

- Backlog.mdの側で戻す：利用者に、Backlog.mdの側で戻すよう案内する。戻された後に、手順1からやり直す
- Adaptraceの文書を残す：変更しない。`sync` は、このタスクを毎回知らせ、終了コードは1になる。ライフサイクルのキー `status` を `deprecated` にしても、知らせ続ける
- Adaptraceの文書を削除する：利用者が明示したときだけにする。削除する前に、`adaptrace graph --format json` の `backlinks` で、その文書を指している文書を確認して示す。指している文書があれば、削除すると `validate` のエラーになる
- `backlog` を削除して、新しいタスクとして書き出す：`adaptrace set <タスク> --unset backlog --by <エージェント>/<モデルのID>` で削除する。次の `sync` で、新しいIDのタスクがBacklog.mdにできる

### 重複した `backlog.id`（`duplicate-link`）

同じIDを持つ文書（`adaptrace` と `others`）を読み、違いを示す。どれがBacklog.mdのタスクと対応する元の文書かを、利用者に尋ねる。元の文書ではない文書から、`adaptrace set <タスク> --unset backlog --by <エージェント>/<モデルのID>` で `backlog` を削除する。それらは、次の `sync` で新しいタスクとして書き出される。書き出さない文書は、削除するかを利用者と決める。

### 文書を編集するときの決まり

- 変えるのは、扱いで決めたキーと本文だけにする。キーの位置は変えない
- フロントマターのキーは手で書かず、`adaptrace set <タスク> --set <キー>=<値> --unset <キー> --by <エージェント>/<モデルのID>` で変える（「共通の書き方」の「日時の記録とフロントマターの変更」）。差分は、`--write` を付けずに実行した出力で示す。`state`、`backlog` など、内容でないキーだけなら、`set` は `modified` だけを書く。`title` を変えると `generated` を書く。本文を変えるときは、手で書いた後に `adaptrace stamp <タスク> --by <エージェント>/<モデルのID> --write` で `generated` を書く。依存関係のキー（`depends_on` など）は手で書かず、`adaptrace link` で変える（「共通の書き方」の「依存関係を変えるとき」）
- 文書を編集したら、`sync` はそのタスクをAdaptraceの側で変わったものとして扱う。衝突しているタスクは、`--resolve <タスク>=adaptrace` を付けないと、衝突のまま残る

## 3. 書く

1. 手順2で決めた文書の編集があれば、文書ごとに差分を示し、承認を得てから書く。利用者が選択肢で値を選んだだけでは、承認ではない。差分と一緒に、編集した後の `sync` の計画がどうなるか（`export-new` になる、衝突がAdaptraceの側にそろうなど）を示す
2. 決めた `--resolve` を付けて、`--write` を付けずに `adaptrace sync --format json` を実行する。計画が、決めた扱いのとおりになっているかを確認する。扱いを決めたタスクの `kind` と `fields`、新しいIDが振られるタスクを確認する。手順2で「今回はそろえない」「残す」と決めたもののほかに、問題が残っていないかを確認する
3. 実行するコマンドと、その計画（書き出す、取り込む、作るタスク）を示して、承認を得る
4. `--write` を付けて実行する。`--resolve` の指定は、手順3の2と同じにする。残した問題があると、書き込んでも終了コードは1になる。`written` は `--write` を付けたことを示すだけである。終了コードが0か1で、JSONが出力されれば、書き込めている。エラーで止まってJSONが出なければ、一部のファイルだけが書き込まれた可能性がある。手順3の6で状態を確認し、利用者に知らせる
   - `sync` は、書き込むタスクのフロントマターを、自分の書式で書き直す（1行の `{ ... }` や `[...]` を、複数行にするなど）。本文か題を取り込んだタスクの `generated` と、取り込んだタスクの `modified` は、`adaptrace/<版>` とUTCの日時になる。依存関係だけを取り込んだタスクには、`generated` の代わりに、追加した依存先についての見直しの依頼（`review_requested`）が `adaptrace/<版>` で書かれる（ADR-096）。どれも `sync` の仕様なので、修正しない
   - Backlog.mdのファイル名は、題を変えても変わらない
5. `log.md` に記録するかを、最後に1回だけ尋ねる。手順3の3と一緒に尋ねてよい。追加する場合は、今日の日付の見出し（`## YYYY-MM-DD`）の下に書く。見出しがなければ作る（「共通の書き方」）。`* **Update**: <説明>` の形で、この同期全体を1行で書く。Backlog.mdから新しいタスクを取り込んだなら、`* **Creation**: <説明>` の行も、`Update` の行の下に書く。書く行は、書き込む前に示す
6. `adaptrace sync --format json` をもう一度実行し、変更が残っていないこと、問題が利用者の決めたものだけであることを確認する
7. `adaptrace validate` を実行する。手順0の時点より増えたエラーがあれば、原因を説明して、修正の差分を示す
8. `adaptrace stale --format json` を実行する。本文か題を取り込んだタスクは `generated` が新しくなるので、それに依存している文書が「依存先より古い」と出る。`state` などだけを取り込んだタスクは、`modified` だけが変わるので、出ない。依存関係だけを取り込んだタスクも、依存している文書は出ない。依存先を追加したタスク自身が、見直しの依頼とともに出る。出ても、取り込んだ変更が小さければ、内容の見直しが要るとは限らない。出た文書と、取り込んだ項目を報告に書く

## 4. 報告する

次をまとめて報告する。報告は会話の中で行い、ファイルには書かない。

- 書き出したタスクと、取り込んだタスク。新しく作ったタスクと、振られたID
- 衝突ごとに、そろえた側と、失われた変更
- 残した問題（そろえなかった衝突、見つからないタスクなど）と、`sync` が次も知らせること
- Backlog.mdでアーカイブされたタスク（`archived`）
- Backlog.mdの側で、利用者が行うこと（ステータスの追加、タスクを戻すなど）
- Backlog.mdから新しく取り込んだタスク。要件とのつながり（`satisfies`）がないので、必要ならPMが追加する
- 取り込んだタスクに依存していて、`stale` に出た文書。見直しが要るかは、skill `adaptrace-review` で確認できる
- 手順0の時点より増えた `validate` のエラーと警告
