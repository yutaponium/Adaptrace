---
type: Task
title: ログイン画面のMFA対応
owner: tanaka
state: in_progress
due: 2026-12-15
satisfies: /requirements/req-1-mfa.md
depends_on: /decisions/adr-0001-idp.md
created: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
modified: { by: adaptrace/test, at: 2026-11-26T00:00:00+09:00 }
generated: { by: human:sato, at: 2026-11-01T10:00:00+09:00 }
content_sha256: { frontmatter: "v1:433e282d973350e1eaf217b4a277fcdb0cd8a872a8f014e0b5179a332bc33502", body: "v1:30797d4917fb0914bdd46f709dbdfb7a7950c6ba04a00659c2088922dbf86b14" }
dependency_sha256:
  /decisions/adr-0001-idp.md: v1:6bded307e0d8783daecb535beceb65dc5ffbd84c6545bcad2d74f916c0385f71
  /requirements/req-1-mfa.md: v1:afe94e279843f7594b3f8892959f793e96ecd21d1822a2d6eab932f63e269356
---

# ログイン画面のMFA対応

ログイン画面で、ワンタイムコードを入力できるようにする。
