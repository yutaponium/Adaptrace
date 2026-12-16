// The shared section of the skills is kept in each skill, so that a skill
// still works when copied alone (ADR-037). The copies, in skills/ and in
// the English reference translations in docs/skills/, are made from one
// source by scripts/skills-shared.ts (ADR-124). The shared rules used only
// in some situations are in reference.md beside each SKILL.md (ADR-117):
// made from the same source, translated once in docs/skills/reference.en.md.
import { describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  differing,
  skillNames,
  targets,
  withSection,
} from "../scripts/skills-shared";

const ROOT = join(import.meta.dir, "..");

const SOURCE = join(ROOT, "scripts", "skills-shared");

const skills = skillNames();

describe("the shared section of the skills", () => {
  test("there are skills", () => {
    expect(skills.length).toBeGreaterThan(1);
  });

  // The copies are made from scripts/skills-shared/ (ADR-124): run
  // bun scripts/skills-shared.ts after changing the source.
  test("every copy is as scripts/skills-shared.ts makes it from the source", () => {
    expect(differing()).toEqual([]);
  });

  test("a copy changed by hand is told, and only the section is replaced", () => {
    const root = mkdtempSync(join(tmpdir(), "adaptrace-skills-"));
    try {
      const source = join(root, "source");
      mkdirSync(source);
      mkdirSync(join(root, "skills", "x"), { recursive: true });
      mkdirSync(join(root, "docs", "skills"), { recursive: true });
      writeFileSync(join(source, "common.md"), "## 共通の書き方\n\nnew\n\n");
      writeFileSync(
        join(source, "common.en.md"),
        "## Shared conventions\n\nnew\n\n",
      );
      writeFileSync(join(source, "reference.md"), "# R\n");
      const skill = join(root, "skills", "x", "SKILL.md");
      writeFileSync(
        skill,
        "# X\n\n## 共通の書き方\n\nold\n\n## 0. 準備\n\nsteps\n",
      );
      writeFileSync(
        join(root, "docs", "skills", "x.en.md"),
        "# X\n\n## Shared conventions\n\nnew\n\n## 0. Prepare\n",
      );
      writeFileSync(join(root, "skills", "x", "reference.md"), "# R\n");
      expect(differing(root, source)).toEqual([
        "skills/x/SKILL.md: differs from the source",
      ]);
      const made = targets(root, source).find((t) => t.path === skill);
      expect(made?.expected).toBe(
        "# X\n\n## 共通の書き方\n\nnew\n\n## 0. 準備\n\nsteps\n",
      );
      expect(withSection("# A\n", "## 共通の書き方", "x")).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("every section of reference.md is named in the shared section", () => {
    // So a skill points to it; and the translation has as many sections.
    const reference = readFileSync(join(SOURCE, "reference.md"), "utf8");
    const headings = [...reference.matchAll(/^## (.+?)(（.*）)?$/gm)].map((m) =>
      (m[1] ?? "").trim(),
    );
    expect(headings.length).toBeGreaterThan(0);
    const shared = readFileSync(join(SOURCE, "common.md"), "utf8");
    for (const h of headings) expect(shared).toContain(`「${h}`);
    const english = readFileSync(
      join(ROOT, "docs", "skills", "reference.en.md"),
      "utf8",
    );
    expect([...english.matchAll(/^## /gm)].length).toBe(headings.length);
  });
});
