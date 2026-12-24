---
type: Decision
title: GitHub ActionsをSHAで固定してDependabotで更新し、DependabotのコミットはDCOの対象外にする
decision_state: accepted
created: { by: claude-code/opus-5.5, at: 2026-11-26T10:51:06+09:00 }
modified: { by: adaptrace/3.3.0, at: 2026-12-24T00:49:21Z }
finalized: { by: claude-code/opus-5.5, at: 2026-11-26T10:51:06+09:00, migrated: true }
generated: { by: claude-code/opus-5.5, at: 2026-11-26T10:51:06+09:00, sha256: { frontmatter: "v1:5da4aacabf47f2cccbbe6df03477810b6cecbef734dc2b5f87fce28441f3c1f2", body: "v1:10c02c861f698fa08b57cf39cf1ea3a93f1b9d3e078c96a8e2272e94ce7ee155" } }
depends_on: /decisions/adr-006-dco.md
content_sha256: { frontmatter: "v2:e041f131a99673135606a11d2b084a7636107fc1b4b19987c0493bfac2ff0d32", body: "v2:10c02c861f698fa08b57cf39cf1ea3a93f1b9d3e078c96a8e2272e94ce7ee155" }
dependency_versions:
  /decisions/adr-006-dco.md: { by: human:yutaponium, at: 2026-10-29T00:00:00+09:00, of: e041f131/10c02c86 }
---

# GitHub ActionsをSHAで固定してDependabotで更新し、DependabotのコミットはDCOの対象外にする

## 決定

- ワークフローのアクションは、タグではなくコミットのSHAで指定する。版は、行末のコメントで示す
- アクションと、Bunの依存パッケージ（`bun.lock`）は、Dependabotが毎週PRで更新する。設定は `.github/dependabot.yml` に置く
- Dependabot（`dependabot[bot]`）のコミットは、DCOの `Signed-off-by` を求めない。ADR-006の例外とする

## 理由

- タグは、後から別のコミットに付け替えられる。アクションのリポジトリが乗っ取られると、同じタグのまま別のコードがCIで動く。SHAなら、確認したコードだけが動く
- SHAで固定すると、更新を手作業で追う必要がある。Dependabotは、SHAで固定したアクションも更新できる
- Dependabotのコミットは、依存パッケージの版を変えるだけで、人の著作物の貢献ではない。DCOは、貢献した人が権利を持つことを示すためのものなので、Botのコミットには当てはまらない。マージするかどうかは、メンテナーがPRを確認して決める

## 検討した他の案

- マージの前に、メンテナーが署名付きのコミットを追加する：毎週のPRごとに手間がかかる
- Dependabotを使わず、手作業で更新する：更新が漏れやすい
