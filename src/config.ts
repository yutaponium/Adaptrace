// The bundle settings file (ADR-082): adaptrace.yml at the bundle root,
// outside OKF, which allows no other key in index.md and makes every other
// .md file a concept document. It holds the data format version, which
// chooses the rules the documents are checked against.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "./frontmatter";

export const CONFIG_FILE = "adaptrace.yml";

// The data format this version writes and reads (ADR-082). Raised only
// when the data format changes, not with the major version.
// 2: dependency_versions (ADR-088, ADR-092).
export const FORMAT = 2;

export type BundleConfig =
  | { state: "missing" }
  | { state: "ok"; format: number }
  // A format newer than this version knows: written by a later version.
  | { state: "newer"; format: number }
  | { state: "invalid"; message: string };

export function configText(): string {
  return `# Adaptrace bundle settings (ADR-082)\nformat: ${FORMAT}\n`;
}

// Reads the settings of the bundle at `root`.
export function readConfig(root: string): BundleConfig {
  let text: string;
  try {
    text = readFileSync(join(root, CONFIG_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { state: "missing" };
    }
    return {
      state: "invalid",
      message: `${CONFIG_FILE} cannot be read: ${(e as Error).message}`,
    };
  }
  return parseConfig(text);
}

export function parseConfig(text: string): BundleConfig {
  // The YAML is read as a frontmatter is, without another dependency.
  // Document markers, as YAML linters add them, go: a start marker (---)
  // after comments, blank lines or directives, and an end marker (--- or
  // ...) before comments and blank lines. Line by line, in linear time.
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const marker = (l: string) => /^(---|\.\.\.)[ \t]*$/.test(l);
  const aside = (l: string) => /^[ \t]*([#%].*)?$/.test(l);
  let start = 0;
  while (start < lines.length && aside(lines[start] ?? "")) start++;
  start = lines[start]?.match(/^---[ \t]*$/) ? start + 1 : 0;
  let end = lines.length;
  while (end > start && /^[ \t]*(#.*)?$/.test(lines[end - 1] ?? "")) end--;
  if (end > start && marker(lines[end - 1] ?? "")) end--;
  const body = lines.slice(start, end);
  // Another document marker would end the mapping early: one document only.
  if (body.some(marker)) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has more than one YAML document`,
    };
  }
  const yaml = body.join("\n");
  // YAML forbids a key twice; readers would take different values.
  if (
    // Top-level keys only: a nested format is another setting's.
    body.filter((l) => /^(["']?)format\1[ \t]*:/.test(l)).length > 1 ||
    body.some((l) => /^\{.*\bformat\b/.test(l))
  ) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has format more than once, or in a flow mapping`,
    };
  }
  const parsed = parseDocument(`---\n${yaml.replace(/\n?$/, "\n")}---\n`);
  if (!parsed.ok || parsed.frontmatter === null) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} is not a YAML mapping`,
    };
  }
  const format = parsed.frontmatter.format;
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) {
    return {
      state: "invalid",
      message: `${CONFIG_FILE} has no format, or one that is not a whole number from 1`,
    };
  }
  return format > FORMAT ? { state: "newer", format } : { state: "ok", format };
}
