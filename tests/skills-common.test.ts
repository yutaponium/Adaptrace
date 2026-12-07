// The shared section of the skills is kept in each skill, so that a skill
// still works when copied alone (ADR-037). These tests keep the copies the
// same: the Japanese ones in skills/, and the English reference
// translations in docs/skills/.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

// The text from the heading to the next level-2 heading, or null.
function section(text: string, heading: string): string | null {
  const start = text.indexOf(`\n${heading}\n`);
  if (start === -1) return null;
  const end = text.indexOf("\n## ", start + heading.length + 2);
  return text.slice(start, end === -1 ? undefined : end);
}

const skills = readdirSync(join(ROOT, "skills"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const cases = [
  {
    name: "skills/*/SKILL.md",
    heading: "## 共通の書き方",
    file: (s: string) => join(ROOT, "skills", s, "SKILL.md"),
  },
  {
    name: "docs/skills/*.en.md",
    heading: "## Shared conventions",
    file: (s: string) => join(ROOT, "docs", "skills", `${s}.en.md`),
  },
];

describe("the shared section of the skills", () => {
  test("there are skills", () => {
    expect(skills.length).toBeGreaterThan(1);
  });
  for (const c of cases) {
    test(`is the same in every ${c.name}`, () => {
      const missingFile = skills.filter((s) => !existsSync(c.file(s)));
      expect({ missingFile }).toEqual({ missingFile: [] });
      // The skills grouped by their copy of the section: one group when
      // all are the same. A failure names the skills of each copy, so the
      // one that drifted is the small group, whichever skill it is.
      const groups = new Map<string, string[]>();
      const missingSection: string[] = [];
      for (const s of skills) {
        const text = section(readFileSync(c.file(s), "utf8"), c.heading);
        if (text === null) {
          missingSection.push(s);
          continue;
        }
        groups.set(text, [...(groups.get(text) ?? []), s]);
      }
      expect({ missingSection }).toEqual({ missingSection: [] });
      const copies = [...groups.values()].sort((a, b) => a.length - b.length);
      expect({ copies: copies.length > 1 ? copies : [] }).toEqual({
        copies: [],
      });
    });
  }
});
