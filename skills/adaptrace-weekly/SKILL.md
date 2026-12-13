---
name: adaptrace-weekly
description: 定例の会議の前に、Adaptraceのバンドルから、期限の近いタスク、待っているタスク、見直しが必要な文書、見直し時期を過ぎたリスク、変更要求の状況をまとめ、議題の案を示す。利用者が「定例の準備をしたい」「今週の状況をまとめて」「定例の議題を作って」と言ったときに使う。議事録の下書きのほかは、文書を変更しない。議事録の下書きは、利用者が承認した後だけ作る。定例の日が移ったときは、古い下書きを `supersede` で置き換える。
---

# adaptrace-weekly

定例の会議の前に、バンドル（既定は `.adaptrace/`）の状況をまとめ、議題の案を示す。
手順は、Adaptraceのガイド「プロジェクトマネジメントでの使い方」（`docs/guide/project-management.md`）の「定例の点検」に従う。
キーとコマンドの正確な決まりは、Adaptraceの `docs/spec/schema.md` にある。
どれもAdaptraceのリポジトリにあり、探し方は下の「共通の書き方」にある。手順の判断に迷ったときに読む。

## 守ること

- **文書を変更しない。** 見つかった問題は議題として示し、修正の方法（次に使うskillやコマンド）を案内する。修正は、利用者が別に行う
- 書き込むのは、議事録の下書き（`type: Meeting` の文書）と、それを指す `index.md` と `log.md` だけ。どれも、差分を示して承認を得てから書く
- 例外として、定例の日が移ったときは、`adaptrace supersede` で古い下書きを置き換える（下の「議事録の下書きを作る場合」）。変更の一覧が、会議の下書き以外の文書（古い下書きを指すタスクなど）に及ぶときは、書き込まずに、その文書を利用者に示して、どうするかを尋ねる。置き換えをやめるなら、新しい下書きを残すか削除するかも尋ねる
- 利用者が「おすすめで」と判断を任せても、それは書き込みの承認ではない。おすすめの内容を差分で示し、書き込んでよいかを改めて尋ねる
- タスクが遅れている理由や、担当者の状況を推測で書かない。文書に書いてあることだけを示す
- コミットとpushは、利用者に頼まれたときだけ行う
- 利用者に尋ねるときは、選択肢で尋ねるツール（AskUserQuestion）があれば使う。なければ、番号付きの選択肢を文章で示して、返事を待つ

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
2. バンドルの場所を確認する。既定は、リポジトリのルートの `.adaptrace/`。ほかの場所にあれば、以降のすべてのコマンドに `--bundle <ディレクトリ>` を付ける
   - 場所を決めたら、文書を書く前に、「共通の書き方」の「Adaptraceの版」に従って、Adaptraceの版とバンドルの移行を確認する
3. 今日の日付を取得する。バンドルの日時と同じタイムゾーンで決める（例：日時が `+09:00` なら `TZ=Asia/Tokyo date +%F`）。環境変数の指定が拒否される環境では、`date --iso-8601=seconds` の結果を、バンドルのタイムゾーンに変換して決める。`date --date='TZ="Asia/Tokyo" now'` は、出力のタイムゾーンを変えないので使わない。タイムゾーンが違うと、期日の判断が1日ずれる
4. 今の日時を、3と同じタイムゾーンで1回だけ取得する（例：`TZ=Asia/Tokyo date --iso-8601=seconds`。拒否されたら、3と同じく変換する）。下書きの `generated.at` と、`supersede` の `--at` に使う
5. 次の定例の日を尋ね、返事を待ってから手順1に進む。利用者が分からないと答えたら、今日から7日後にする。この日までを「次の定例まで」と呼ぶ

## 1. 状況を集める

次のコマンドを実行する。どれも書き込まない。

| 調べること | コマンド |
|---|---|
| 壊れた依存先、循環、デッドロック、日時の警告 | `adaptrace validate --format json` |
| 依存先より古い文書、見直しの依頼がある文書、見直し時期（`stale_after`）を過ぎた文書 | `adaptrace stale --format json [--done <値,...>]`。`--done` の値は、下の `board` とMilestoneの一覧から決めるので、それらの後に実行する |
| タスクの `state` ごとの一覧と、待っているタスク | `adaptrace board --format json [--done <値,...>]`。まず `--done` なしで実行し、列の名前から完了の値を決める。Backlog.mdのディレクトリが `backlog` でなければ、1回目から `--backlog` を付ける（下のBacklog.mdの箇条）。決めた一覧で `--done` を付けるときは、もう一度実行し、その `waitingFor` を使う |
| Taskの完了の値（下のBacklog.mdの箇条が当てはまるバンドル） | `adaptrace coverage --format json [--done <値,...>]` の `doneTasks`。`board` とMilestoneの一覧から `--done` の値を決めた後、期日の判断の前に実行する |
| タスクとマイルストーンの期日 | `adaptrace list --type Task --columns state,status,owner,due --format json`、`adaptrace list --type Milestone --columns state,status,due --format json` |
| 変更要求の状況 | `adaptrace list --type "Change Request" --columns state,received_at --format json` |
| 見直し中の変更要求の進み具合 | 承認済みで、反映済みでない変更要求ごとに `adaptrace progress <変更要求>` |
| 重なる未決の変更要求 | `adaptrace conflicts --format json` |

- 型の名前は、バンドルで使っている名前にそろえる。`Milestone` や `Change Request` の文書がなければ、その行は飛ばす
- 終わったタスクは、期日の判断から除く。終わりを表す `state` は、`board` の列の名前から判断する（`done`、`closed`、`implemented`、`completed` など）。迷ったら利用者に尋ねる。ただし、下のBacklog.mdの箇条が当てはまるバンドルでは、`statuses` にある値について、タスクのことは尋ねずに、下の `doneTasks` の箇条に従う。`status: draft` のタスクとマイルストーンは、`state` にかかわらず終わっていないものとして扱う。`state` のないマイルストーンは、終わっていないものとして扱う
- 変更要求の `state` は、既存の変更要求で使っている値から判断する。目安は、承認済みが `approved` と `accepted`、反映済みが `implemented`、`closed`、`done`、未決がそれ以外（`submitted` など）、決着して見直しが要らないものが `rejected` と `deferred`
- `stale --format json` の理由（`reasons[].kind`）は、次の区分に分ける。`older-than-dependency`、`resource-changed`、`resource-unrecorded`、`resource-missing`、`review-requested` は「見直しが必要な文書」、`expired` は「見直し時期を過ぎた文書」。`unknown` の文書（最終更新が分からない）は、「バンドルの問題」に入れる
- `stale` の `done` が `true` のTaskとMilestoneは、終わった作業である（ADR-063）。区分の表の「終わった作業」に入れる。理由（`reasons[].kind`）による区分より先に判断する。`expired` でも、終わった作業ならこの区分に入れる。`stale` の完了の値は、TaskとMilestoneの値から決める。既定（`done`、`closed`、`implemented`）から始める。`board` の列の名前と、`list --type Milestone` の `state` から、終わりを表す値で既定にないものを加える。既定の値を、TaskやMilestoneが終わっていない意味で使っていれば除く。下のBacklog.mdの箇条が当てはまるバンドルでは、`statuses` にある値は、除くかどうかも、利用者に尋ねるかどうかも、下のBacklog.mdの箇条に従う。既定の値を使っている文書があれば、その本文を読んで意味を確認する。除いた値は、上の「終わったタスク」の判断でも終わっていないものとして扱い、2つの判断をそろえる。迷ったら利用者に尋ねる。一覧が空になったら `--done` を付けられないので、利用者に完了の値を尋ねる。TaskとMilestoneで同じ値の意味が違うときは、1つの一覧では両方を正しく判定できないので、どちらの意味で決めるかを利用者に尋ねる。ただし、下のBacklog.mdの箇条が当てはまるバンドルでは、`statuses` にある値は、その箇条に従い、尋ねない。`stale` の `done` は、TaskとMilestoneについてだけ読む。ほかの型は `state` を見て判断する。Riskで `state` が閉じたことを表す文書は、見直しの対象にしないので、「終わった作業」に入れる。閉じたかどうかは、skill `adaptrace-risk` と同じく判断する。既定の値（`done` など）を使っているRiskは、本文を読んで、閉じた意味か、まだ監視を続ける意味かを確認する。変更要求やDecisionなど、ほかの型は、理由による区分に入れる。ただし `status: draft` の文書は、閉じることが承認されていないので、「終わった作業」に入れず、理由による区分に入れる。`board` で判断してから `stale` を実行する。一覧が既定と同じなら `--done` を付けない。違えば、`--done` にすべての値を並べる。`--done` は既定を置き換える
- Backlog.mdで運用しているかは、リポジトリのルートに `backlog/config.yml` があるかで判断する。リポジトリのルートは、コマンドを実行するディレクトリである。ほかのディレクトリだと利用者が言ったときは、そのディレクトリを使う。どちらでもなければ、この箇条とその下の箇条は当てはまらない。`statuses` に文字列の値がないときや、最後のステータスが記号だけのときも当てはまらない。どれかのコマンドが `config.yml could not be read` か `is not a directory` と警告したときも当てはまらない。これらの警告が最初に出たときに、完了の値の判断から1回だけやり直す。その後は、この箇条を当てはめずに続け、警告を報告に書く。利用者がディレクトリを示したときは、この箇条が当てはまらない場合も、やり直した後も、同じ値で `--backlog` を付ける。Backlog.mdで運用していて、`config.yml` の `statuses` に文字列の値が1つ以上あり、最後のステータスが記号だけではないバンドルでは、Taskの完了の値が `statuses` で変わる（ADR-073、ADR-074）。最後のステータスは、`--done` にかかわらず完了になる。それより前のステータスは、`--done` に入れても完了にならない。Task以外の型は変わらない
  - このバンドルでは、`statuses` にある値を `--done` から除くか、加えるかは、Milestoneでの使い方だけで判断する。Taskについては、その判断にかかわらず `doneTasks` に従う。`statuses` にある値は、TaskとMilestoneで意味が違っても、利用者に尋ねない。どのMilestoneも使っていない値は、既定の一覧のとおりにする。`statuses` にない値は、これまでどおりTaskとMilestoneの使い方で判断する。この箇条は、ほかの箇条より優先する
  - Backlog.mdのディレクトリにある `config.yml` を読み、`statuses` の値を順番どおりに控える。この節の「`statuses` にある値」は、これらの値と、`sync` と同じ規則で変換した値（`In Progress` なら `in_progress`）である。ディレクトリが `backlog` でなければ、コマンド例に書いていなくても、`stale`、`board`、`coverage` に `--backlog <ディレクトリ>` を付ける
  - Taskの完了の値は、`adaptrace coverage --format json [--done <値,...>]` の `doneTasks` で確認する。上の「終わったタスク」の判断も、Taskについては `doneTasks` にそろえる。上で「除いた値は終わっていないものとして扱う」としたことより、こちらを優先する。`state` と `doneTasks` は、大文字・小文字と前後の空白を区別せずに比べる。`status: draft` のタスクは、`doneTasks` にかかわらず終わっていないものとして扱う。最後のステータスの名前と変換した値は、1つの値として比べる。最後のステータスが加わることと、それより前のステータスが除かれることは、この箇条のとおりなので書かない。ほかに決めた一覧と違う値があれば、その値と、Taskの結果がそれに従うことを、報告に情報として書く。「バンドルの問題」には入れない。大文字・小文字と前後の空白は区別しない
  - Taskの使い方が `config.yml` の順番と食い違っているように見えたら（途中のステータスを終わった意味で使っているなど）、報告に書く。議題では「バンドルの問題」に入れる。このskillでは、食い違いの判定も、結果の補正もしない
- `conflicts --format json` で議題にするのは `pairs`（重なる組）だけ。`unlinked`（起点のない変更要求）は「バンドルの問題」に入れる
- `progress` は、見直しが終わるまで終了コード1を返す。途中の1は正常である
- `progress` で「a draft (status: draft)」と示される文書（`--format json` では `draft` が `true`）は、承認されていない文書で、見直しでは片付かない。会議の下書きが変更要求を指していると、その会議の議事録を取り込むまで `to review` に残る。下書きの下流の文書も、下書きを待って `waiting` のまま残る。`progress` は、こうした文書に「waits for a draft」と示す。見直し済みの数は、`progress` の一覧の全件を分母にし、残りのうち下書きと、下書きを待つ文書の件数を添える（例：「3件中1件が見直し済み。残り2件のうち1件は会議の下書き」）。この2つの件数は、`progress` の最後の行（「Left until the drafts are approved or deprecated」）に示される
- `conflicts` の `noChanges`（`changes: null` の変更要求。新しい機能など）は、リンクの不足ではないので、「バンドルの問題」に入れない

## 2. 議題の案をまとめる

集めた結果を、次の区分で表にまとめる。区分ごとに、該当がなければ「なし」と書く。

| 区分 | 示すもの | 次の一手 |
|---|---|---|
| 期限を過ぎたもの | 期日が今日より前で、終わっていないタスクとマイルストーン | 担当者に状況を確認する |
| 次の定例までに期限が来るもの | 期日が今日から次の定例までのタスクとマイルストーン | 担当者に見通しを確認する |
| 待っているタスク | `board` の `waitingFor` があるタスクと、その相手。終わったタスクは除く | 待ちの相手を先に進める |
| 見直しが必要な文書 | `stale` の古い文書のうち、終わった作業でないもの（依存先より古い、ファイルが変わった、見直しの依頼がある） | skill `adaptrace-review`、または `adaptrace impact <依存先> --order review`。見直しの依頼なら、依存先の代わりに `because` の文書を使う。コマンドに渡すときは、`because` の先頭の `/` を除く。`because` がないときや、その文書がバンドルにないときは、`impact` を実行せず、依頼の `by` と `at` を示す。依頼は、見直した人が `review` で済ませるまで残る |
| 終わった作業 | `stale` の `done` が `true` のTaskとMilestoneと、閉じたRisk。依存先より古いものなど | 作業の再開や、閉じた判断の見直しが要るかを、担当者に確認する。見直しの依頼（`review-requested`）がある文書は、依頼を `review` で済ませるまで `stale` に残ることも伝える |
| 見直し時期を過ぎた文書 | `stale` の `stale_after` を過ぎた文書（リスクなど） | `status: draft` の文書は `review` で記録せず、承認を待っていると示す（skill `adaptrace-risk` と同じ）。それ以外は、内容を見直し、`adaptrace review` で記録する。本文の意味を変えたら `--meaning-changed` を付けて `generated` を、変えなければ付けずに `verified` を書く（「共通の書き方」の「見直しを記録するとき」）。あわせて `stale_after` を、`adaptrace set` で次の見直しの日に進める（「日時の記録とフロントマターの変更」）。進めないと、次の定例でも期限切れとして示される。記録（`generated`）のない文書では、`--meaning-changed` のない `review` が断る。利用者が分かる内容の最終更新日時を `--at` に渡して、`set` より前に `stamp` で `generated` を書く。`set` が先に `modified` を書くと、過去の `--at` は断られる |
| 見直し中の変更要求 | 承認済みで反映済みでない変更要求と、`progress` の見直し済みの数 | skill `adaptrace-review` で続ける |
| 未決の変更要求 | 受け付けたが決着していない変更要求と、受け付けた日 | 判断の場を決める。重なりがあれば `adaptrace meeting` |
| 重なる変更要求 | `conflicts` の組 | 協議の会議を準備する（`adaptrace meeting`） |
| バンドルの問題 | `validate` のエラーと警告（`missing-generated`、`stale-generated` など）。Backlog.mdの `statuses` とTaskの使い方の食い違いに気づいたもの | 警告の内容に従って修正する。食い違いは、`config.yml` とTaskの `state` のどちらを修正するかを利用者が決める。`stale-generated` に `verified` を勧めるのは、何が変わったかを確認でき、意味が変わっていないと利用者が判断したときだけにする。依存関係のキーが変わった警告は、意味ではなく、新しい依存先の下でも本文が成り立つかを利用者に尋ねて判断する。分からなければ、見直しの対象として報告し、見直しはskill `adaptrace-review` で進められると伝える |

- 各行に、文書のパスと表示名、担当（`owner`）があれば担当を書く
- 期日は、今日から何日後か（何日過ぎたか）も書く
- 順番は、上の表の順にする。期限を過ぎたものを先に示す

## 3. 報告する

1. 議題の案を、会話の中で示す。最初に、区分ごとの件数を1行でまとめる。手順1のBacklog.mdの箇条で報告に書くとした `doneTasks` と決めた一覧の違いや、`config.yml could not be read` か `is not a directory` の警告があれば、議題の後に情報として書く。食い違いは「バンドルの問題」だけに書く。なければ書かない
2. 議事録の下書きを作るかを尋ねる

議事録の下書きを作る場合：

- パスは `meetings/<次の定例の日>-weekly.md`（ADR-056）。議事録を取り込むとき（skill `adaptrace-minutes`）、このパスで同じ会議の下書きを探す
- 同じパスがすでにあれば、`-2` を付けない。1つの会議に文書を1つにするためである。その文書が `status: draft` で、決まったことの見出し（「決まったこと」、`meeting --write` の下書きでは「Decisions」）が空なら、同じ定例の下書きなので、議題を更新する差分を示すか、そのままにするかを尋ねる。議題を更新するときは、書いた後に `adaptrace stamp <下書き> --by <エージェント>/<モデルのID> --at <手順0で取得した日時> --write` で `generated` も更新する。決まったことが書いてあるか、「議事録」（英語の見出しの下書きでは「Minutes」）の見出しがあれば、議事録を取り込み済みなので、議題を変えず、その文書を示して、どうするかを尋ねる。`status: deprecated` なら、置き換えた古い下書きである。`supersedes` でその下書きを指す文書（置き換えた文書）を示す。置き換えた文書が議事録の文書なら、議事録を取り込み済みなので、新しい下書きを作るかを尋ねる。新しい下書きを作るときは、別の名前を利用者と決める。それ以外で `status: draft` でなければ、議事録を取り込み済みのおそれがあるので、その文書を示して、どうするかを尋ねる
- 同じ回の定例の日が移ったと利用者が言ったときだけ、新しい日付で下書きを作り、古い下書きを置き換える。翌週の定例の下書きを作るのは、日が移ったことではない。過去の定例の下書きは、議事録の取り込みを待っていることがあるので、置き換えない。ファイル名を書き換えない。skill `adaptrace-supersede` は判断を置き換えるskillなので使わない
  1. `adaptrace --help` の一覧に `supersede` があるかを確認する。なければ、Adaptraceを新しい版にするよう利用者に伝え、新しい下書きも書かない。同じ会議の下書きが2つ残るのを防ぐためである
  2. 古い下書きを、`adaptrace list --type Meeting --columns status --format json` の `status: draft` の文書から探し、利用者に確認する。候補は、この定例の下書きだけにする。題や名前から別の会議と分かる下書き（`meeting --write` で作った顧客との会議など）は、候補にしない。どちらか分からなければ、利用者に尋ねる。新しい日付の下書きを、上の決まりで先に書く。移った先の日付のパスに `status: draft` の下書きがすでにあれば、その文書を示し、同じ会議の下書きかを尋ねる。同じ会議なら、それを新しい下書きとして使い、書かない。そうでなければ、別の名前を利用者と決める。ほかの回で使う下書きか、前に置き換えた下書きのためである。差分を示し、承認を得てから書き、`meetings/index.md` の行も追加する。`supersede` は、新しい下書きがないと実行できない。このとき、古い下書きを置き換える方針も、あわせて伝える。置き換えの変更の一覧は、次の3で示す
  3. `adaptrace supersede <古い下書き> <新しい下書き> --by <エージェント>/<モデルのID> --at <手順0で取得した日時> --format json` を実行し、変更の一覧を示して承認を得る。新しい下書きに `supersedes` が付く。依存関係のキーを付けない決まりの例外である。`--by` は、下書きの `generated.by` と同じにする。`supersede` は、`--by` がないと断る
  4. 承認を得たら、同じコマンドを `--format json` の代わりに `--write` を付けて実行する。`log.md` には、`* **Update**: <説明>` の形で、置き換えたことを記録するかを尋ねる。`supersede` が終了コード1で `cannot change the frontmatter of <文書> safely` と出たら、その文書を利用者に手で修正してもらう。`give a later --at` で終わるメッセージが出たら、メッセージにある日時の1秒後を `--at` に使う。新しい下書きか、付け替える文書の記録か依頼の日時である。同じ日時を使うと、同じエラーになる。`was deleted or moved without a commit` と出たら、コミットしていない文書の削除か移動がある。利用者にコミットしてもらってから、もう一度実行する。`then run again (moving its generated would hide it)` と出たら、新しい下書きの内容が記録のないまま変わっている。変わった内容を利用者に確認し、承認を得たら `adaptrace stamp <新しい下書き> --by <by> --write` を `--at` なしで実行する。`--at` には `stamp` が書いた `generated.at` の1秒後を使い、もう一度実行する。`is in the future`、`has a record in the future`、`has a record or request in the future` のどれかが出たら、メッセージにある文書の日時が今より先である。新しい下書きなら、正しい日時を利用者に確認し、修正の差分を示して承認を得てから修正する。ほかの文書は書き換えず、利用者に手で修正してもらう。`review_requested in <文書> is not a list` と出たら、その文書の `review_requested` の形を利用者に手で修正してもらう。書き込みが成功したときは、古い下書きを指していた文書に見直しの依頼（`review_requested`）が付き、依頼を済ませるまで `stale` に出る。そのことを報告で伝える。対処できないときや、利用者が置き換えを断ったときは、2で書いた新しい下書きを残すか削除するかを尋ねる。削除するなら、`meetings/index.md` の行も削除する。残すと、同じ会議の下書きが2つになることも伝える
- フロントマター

```yaml
---
type: Meeting
title: 定例2026-12-03
status: draft
created: { by: <エージェント>/<モデルのID>, at: <手順0で取得した日時> }
---
```

- 本文は、議題の案の表と、「決まったこと」「宿題」の空の見出しにする。文書へのリンクは、`../tasks/login-mfa.md` のような相対パスで書く。依存関係のキーは付けない。議題の文書が変わっても、議事録を見直す必要はないため
- `meetings/index.md` に、`* [表示名](ファイル名)` の形で1行のリンクを追加する。`meetings/` がなければ、`meetings/index.md` を作り、ルートの `index.md` にもリンクを追加する
- `log.md` に記録するかを尋ねる。追加する場合は、今日の日付の見出し（`## YYYY-MM-DD`）の下に、`* **Creation**: <説明>` の形で、新しい順に書く
- 差分を示し、承認を得てから書く。書いた後に `adaptrace stamp <下書き> --by <エージェント>/<モデルのID> --at <手順0で取得した日時> --write` を実行し、`adaptrace validate` を実行する
