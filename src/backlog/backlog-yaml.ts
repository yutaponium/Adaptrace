// YAML for Backlog.md files (ADR-011), as js-yaml, which Backlog.md uses,
// reads it back.
import { type Frontmatter, serializeDocument } from "../core/frontmatter";

// Strings that YAML 1.1 parsers such as js-yaml (used by Backlog.md) would
// read as something else: dates and timestamps, numbers, booleans, null.
const NEEDS_QUOTES =
  /^(\d{4}-\d\d?-\d\d?([Tt ].*)?|[-+]?(\d[\d_]*(\.\d*)?|\.\d+)([eE][-+]?\d+)?|0x[\da-fA-F]+|0o?[0-7]+|true|false|yes|no|on|off|y|n|null|~|\.inf|\.nan)$/i;

// A key written plain: letters, digits, _ . - (not first).
const PLAIN_KEY = /^[\p{L}_][\p{L}\p{N}_.-]*$/u;

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

// YAML for Backlog.md files: block style, and quotes on every string that a
// YAML 1.1 parser would otherwise turn into a date, number or boolean.
function backlogYaml(value: unknown, indent = ""): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return " []";
    return value
      .map((v) => `\n${indent}- ${backlogYaml(v, `${indent}  `).trimStart()}`)
      .join("");
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return " {}";
    return entries
      .map(([k, v]) => {
        // A name YAML would not read back as itself ("#k", "a: b") is
        // quoted, or the field would be lost or the file broken.
        const key = PLAIN_KEY.test(k) && !NEEDS_QUOTES.test(k) ? k : quote(k);
        return `\n${indent}${key}:${backlogYaml(v, `${indent}  `)}`;
      })
      .join("");
  }
  if (typeof value === "string") {
    const plain = Bun.YAML.stringify(value).trim();
    return ` ${NEEDS_QUOTES.test(value) || plain.startsWith("|") ? quote(value) : plain}`;
  }
  return ` ${value === undefined ? "null" : JSON.stringify(value)}`;
}

export function serialize(
  frontmatter: Frontmatter,
  body: string,
  side: "adaptrace" | "backlog",
): string {
  if (side === "adaptrace") return serializeDocument(frontmatter, body);
  const yaml = `${backlogYaml(frontmatter).replace(/^\n/, "")}\n`;
  const text = body.startsWith("\n") ? body : `\n${body}`;
  return `---\n${yaml}---\n${text.replace(/\n*$/, "\n")}`;
}
