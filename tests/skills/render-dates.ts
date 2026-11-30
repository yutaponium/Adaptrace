// Replaces date placeholders in the Markdown files under a directory:
// {{D+4}} becomes the date 4 days after the base day (YYYY-MM-DD), and
// {{T-2}} the datetime 2 days before it at 10:00 in +09:00. The test is
// about what is overdue or due soon, so its dates follow the day it runs.
// A {{D+n}} in the name of a Markdown file is replaced too, as in
// meetings/{{D+3}}-x.md; not in other files or directories.
// Usage: bun render-dates.ts <dir> [base day YYYY-MM-DD, default today]
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

const [dir, baseArg] = process.argv.slice(2);
if (dir === undefined) {
  console.error("usage: bun render-dates.ts <dir> [YYYY-MM-DD]");
  process.exit(2);
}
// The base day in +09:00, as the documents' dates are.
const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const base = baseArg ?? today;
if (
  !/^\d{4}-\d{2}-\d{2}$/.test(base) ||
  Number.isNaN(new Date(`${base}T00:00:00Z`).getTime())
) {
  console.error(`not a day: ${base} (YYYY-MM-DD)`);
  process.exit(2);
}
const day = (offset: number) => {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

function walk(path: string): string[] {
  return statSync(path).isDirectory()
    ? readdirSync(path).flatMap((n) => walk(join(path, n)))
    : path.endsWith(".md")
      ? [path]
      : [];
}

const render = (text: string) =>
  text.replace(/\{\{([DT])([-+]\d+)\}\}/g, (_, kind, n) =>
    kind === "D" ? day(Number(n)) : `${day(Number(n))}T10:00:00+09:00`,
  );

// File names take only {{D+n}}: a datetime would put ":" in a path.
const renderName = (name: string) =>
  name.replace(/\{\{D([-+]\d+)\}\}/g, (_, n) => day(Number(n)));

const files = walk(dir);
// Every new name first, so that a clash stops before anything is written.
const renames = files
  .map((file) => ({
    file,
    to: join(dirname(file), renderName(basename(file))),
  }))
  .filter((r) => r.to !== r.file);
const targets = new Set<string>();
for (const { to } of renames) {
  if (existsSync(to) || targets.has(to)) {
    console.error(`${to} already exists`);
    process.exit(1);
  }
  targets.add(to);
}
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const out = render(text);
  if (out !== text) writeFileSync(file, out);
}
for (const { file, to } of renames) renameSync(file, to);
