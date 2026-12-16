// Writes the shared parts of the skills from their one source (ADR-124).
// Every skill keeps its own copy, so that it still works when copied alone
// (ADR-037); the copies are made from scripts/skills-shared/, never edited
// by hand.
// Usage: bun scripts/skills-shared.ts [--check]
// With --check, nothing is written: the files that differ from the source
// are listed, and the exit code is 1 when there are any.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..");
const SOURCE = join(ROOT, "scripts", "skills-shared");

// The skills: the directories of skills/.
export function skillNames(root = ROOT): string[] {
  return readdirSync(join(root, "skills"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

// `text` with its section under `heading` (up to the next level-2 heading)
// replaced by `section`, which starts with the heading; null when the
// heading is not there.
export function withSection(
  text: string,
  heading: string,
  section: string,
): string | null {
  const start = text.indexOf(`\n${heading}\n`);
  if (start === -1) return null;
  const next = text.indexOf("\n## ", start + heading.length + 2);
  return (
    text.slice(0, start + 1) +
    section +
    (next === -1 ? "" : text.slice(next + 1))
  );
}

interface Target {
  path: string;
  // The content the file is to have, or an error when it cannot be made.
  expected: string | { error: string };
}

// Every file made from the source, with the content it is to have.
export function targets(root = ROOT, source = SOURCE): Target[] {
  const read = (name: string) => readFileSync(join(source, name), "utf8");
  const sections = [
    {
      heading: "## 共通の書き方",
      text: read("common.md"),
      file: (s: string) => join(root, "skills", s, "SKILL.md"),
    },
    {
      heading: "## Shared conventions",
      text: read("common.en.md"),
      file: (s: string) => join(root, "docs", "skills", `${s}.en.md`),
    },
  ];
  const reference = read("reference.md");
  const out: Target[] = [];
  for (const skill of skillNames(root)) {
    for (const { heading, text, file } of sections) {
      const path = file(skill);
      if (!existsSync(path)) {
        out.push({ path, expected: { error: "the file is missing" } });
        continue;
      }
      const made = withSection(readFileSync(path, "utf8"), heading, text);
      out.push({
        path,
        expected: made ?? { error: `the file has no ${heading}` },
      });
    }
    out.push({
      path: join(root, "skills", skill, "reference.md"),
      expected: reference,
    });
  }
  return out;
}

// The files that differ from the source, relative to `root`, with why.
export function differing(root = ROOT, source = SOURCE): string[] {
  return targets(root, source).flatMap(({ path, expected }) => {
    const name = relative(root, path);
    if (typeof expected !== "string") return [`${name}: ${expected.error}`];
    const now = existsSync(path) ? readFileSync(path, "utf8") : null;
    return now === expected ? [] : [`${name}: differs from the source`];
  });
}

if (import.meta.main) {
  const all = targets();
  // A file the source cannot be put in: nothing is written.
  const errors = all.flatMap(({ path, expected }) =>
    typeof expected === "string"
      ? []
      : [`${relative(ROOT, path)}: ${expected.error}`],
  );
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    process.exit(1);
  }
  if (process.argv.includes("--check")) {
    const names = differing();
    for (const n of names) console.error(n);
    process.exit(names.length > 0 ? 1 : 0);
  }
  let written = 0;
  for (const { path, expected } of all) {
    if (typeof expected !== "string") continue;
    if (existsSync(path) && readFileSync(path, "utf8") === expected) continue;
    writeFileSync(path, expected);
    written++;
  }
  console.log(`${written} file(s) written`);
}
