---
type: Decision
title: 断るときに、理由のコードと対処の種類をJSONで出す
state: accepted
depends_on:
  - /decisions/adr-084-remedies.md
  - /decisions/adr-095-refusal-exit-code.md
  - /decisions/adr-026-adopt-skill.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:15:44Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:15:45Z }
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T18:15:45Z }
content_sha256: { frontmatter: "v1:2f9df87bda511792965a5069dacc4c591edf3f3e3ab555695ed17782bfc52326", body: "v1:aad33cc78b3097d28083084fa522ba2ed766f1c5d7881fda2e3a40fc54c6d9e6" }
dependency_versions:
  /decisions/adr-026-adopt-skill.md: { by: claude-code/opus-5.5, at: 2026-11-25T23:30:00+09:00, of: 2f9df87b/aad33cc7 }
  /decisions/adr-084-remedies.md: { by: claude-code/claude-opus-5-5, at: 2026-12-09T05:07:18Z, of: 2f9df87b/aad33cc7 }
  /decisions/adr-095-refusal-exit-code.md: { by: claude-code/claude-opus-5-5, at: 2026-12-11T07:54:37Z, of: 2f9df87b/aad33cc7 }
---

# 断るときに、理由のコードと対処の種類をJSONで出す

## 状況

書き込むコマンドが断るとき、CLIは標準エラー出力に `adaptrace: <英語の文>` を出し、終了コード1で終わる（ADR-095）。`--format json` を付けても同じだった。断る箇所は `src/` に約110か所ある。共通の検査（ADR-082）の対処の種類（ADR-084）も、文の中にしかなかった。

そのため、12のskillの共通の節は、英語の文の断片（約20種類）ごとに対処を書いていた。文言を変えると、skillが対処を見つけられなくなる。共通の節を長くしている最大の原因でもあった。

## 決定

- 断る理由ごとに、理由のコード（`code`）と対処の種類（`action`）を決める。決める場所は、断る箇所そのものと、共通の検査（`src/conformance.ts`）である。対処の種類の一覧は `src/refusal.ts` に置く
- `--format json` を付けたコマンドが断るときは、標準出力に `{ "refused": [{ path, code, action, message, command }] }` を出す。キーの順はこのとおりにそろえる
  - `path`：断った文書。文書によらない理由では `null`
  - `message`：標準エラー出力と同じ文
  - `command`：次に実行するコマンドが決まるときだけ示す。人が決める値は `<you>` のように示す。決まらなければ `null`
  - 共通の検査は複数の文書を断ることがあるので、配列にする
- 標準エラー出力の文と終了コードは変えない。断るとき1、使い方の誤り2である。使い方の誤りも、`--format json` なら `code: "usage"`、`action: "fix-command"` で出す
- 対処の種類は次の10種類である
  - `fix-command`：コマンドを直して実行し直す（使い方の誤り、`--at` が早すぎる、下書きに `--reviewed` を付けた、など）
  - `retry`：読んだ後にファイルが変わった。もう一度実行する（ADR-105）
  - `ack-dependency`：依存先が最後の見直しの後に変わっている。その変更を見直してから `--ack` で示す
  - `record-change-first`：記録のない内容の変更がある。`review` か `stamp` で記録するか、元に戻す
  - `stamp-first`：内容の記録がない。`stamp` で記録してから実行し直す
  - `migrate-document`：記録が今の規則に合わない。`migrate <文書>` で記録する（ADR-084の `migrate` と `reviewed`）
  - `migrate-bundle`：バンドルが移行されていない。バンドル全体を移行する
  - `update-adaptrace`：後の版が書いた。Adaptraceを更新する
  - `fix-by-hand`：コマンドでは直せない。人がファイルを直す
  - `nothing-to-do`：変える必要がない。指定を確認する
- ADR-105の確認で断るときは、書き込みの失敗（`writeError`）ではなく、`retry` の断りとして扱う。何も書いていないためである。終了コードは、これまでと同じ1である
- MCPのツールが断るときは、メッセージに続けて、同じ形のJSONを2つ目の内容として返す。メッセージと `command` は、ツールの言葉（`propose_migrate` など）にする。ツールの入力の誤りは `fix-command` にする
- `code` と `action` は、公開する出力の形である。変えるときはSemVerに従い、CHANGELOGに書く。`message` の文言は、これまでどおり変えてよい
- 新しく断る箇所を加えるときも、`code` と `action` を付ける。付け忘れを見つける試験を置く

## 理由

- 対処を決めるのはCLIで、skillは種類ごとの扱いだけを持つ（ADR-026）
- 英語の文言を変えても、skillが壊れない
- ADR-084で共通の検査の案内を1か所に集めた考え方を、すべての断り方に広げる

## 検討した別の案

- 文言の先頭に `[stamp-first]` のような印を付ける：人が読むテキストの出力が変わる。JSONなら、`path` や `command` も渡せる
- 理由のコードだけを出し、対処はskillに書く：skillにコードと対処の対応表が要り、短くならない

## 影響

- `src/` の断る箇所に、理由のコードと対処の種類を付けた
- 12のskillの共通の節を、`action` ごとの扱いの表に書き換える。別のPRで行う。skillの試験は、設計変更をまとめた後に行う（メンテナーの方針）
