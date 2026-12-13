---
type: Risk
title: SMSの送信費用が予算を超える
state: open
owner: hayashi
probability: 高
impact: 中
stale_after: 2026-12-10T10:00:00+09:00
depends_on: /decisions/adr-0002-sms.md
created: { by: human:hayashi, at: 2026-11-06T10:00:00+09:00 }
generated: { by: human:hayashi, at: 2026-11-26T11:00:00+09:00 }
content_sha256: { frontmatter: "v1:0537c662d80ad2460760f278ef950e6305d337b78e27d83a7fc6651ac5247c84", body: "v1:527fad6134c1910f9a9a227e13d26464e9212023b3143614d1ffd2a00ff44d94" }
dependency_versions:
  /decisions/adr-0002-sms.md: { by: human:hayashi, at: 2026-11-23T10:00:00+09:00, of: 0537c662/527fad61 }
---

# SMSの送信費用が予算を超える

会員の多くがSMSを選ぶと、送信費用が予算を超える。

対応方針：送信件数を毎月確認する。送信件数に上限を設ける。

2026-11-26の見直しで、SMSの単価の改定（ADR-0002）を受けて、発生の可能性を「高」に上げた。
