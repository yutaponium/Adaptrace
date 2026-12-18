// A line added to log.md (ADR-116): the CLI places the date heading and
// the line, so that every skill writes the log the same way.
//
// log.md holds date headings (## YYYY-MM-DD), newest first, and under
// each one lines of the form `* **<Label>**: <message>`, newest first.
import { forEachProseLine } from "../core/links";

export const LOG_FILE = "log.md";
// What `init` writes as its title, used when log.md is missing.
export const LOG_TITLE = "# Log";

// The label: one word of letters, kept as given (Creation, Update ...).
export const LOG_LABEL = /^[A-Za-z]+$/;

const DATE_HEADING = /^##\s+(\d{4}-\d{2}-\d{2})\s*$/;
const ANY_HEADING = /^#{1,2}\s/;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

export interface LogPlan {
  // The text log.md would hold.
  text: string;
  // The line written (or already there).
  line: string;
  // Whether log.md is created, and whether the date heading is.
  newFile: boolean;
  newHeading: boolean;
  // The same line is already under the heading: nothing to write.
  duplicate: boolean;
}

export function logLine(label: string, message: string): string {
  return `* **${label}**: ${message}`;
}

// Plans the line under the heading of `date`. `text` is log.md, or null
// when there is none.
export function planLog(
  text: string | null,
  date: string,
  label: string,
  message: string,
): LogPlan {
  const line = logLine(label, message);
  if (text === null) {
    return {
      text: `${LOG_TITLE}\n\n## ${date}\n\n${line}\n`,
      line,
      newFile: true,
      newHeading: true,
      duplicate: false,
    };
  }
  const front = FRONTMATTER.exec(text)?.[0] ?? "";
  const body = text.slice(front.length);
  const lines = body.split("\n");
  // Headings outside code blocks only.
  const headings: { index: number; date: string | null; line: string }[] = [];
  forEachProseLine(body, (l, i) => {
    if (ANY_HEADING.test(l)) {
      headings.push({
        index: i,
        date: DATE_HEADING.exec(l)?.[1] ?? null,
        line: l,
      });
    }
  });
  const today = headings.find((h) => h.date === date);
  if (today !== undefined) {
    const next = headings.find((h) => h.index > today.index);
    const end = next?.index ?? lines.length;
    const duplicate = lines
      .slice(today.index + 1, end)
      .some((l) => l.trimEnd() === line);
    if (duplicate) {
      return { text, line, newFile: false, newHeading: false, duplicate };
    }
    // Above the first line under the heading, after the blank lines.
    let at = today.index + 1;
    while (at < end && lines[at]?.trim() === "") at++;
    if (at === end) {
      // Nothing under the heading yet: right after it, with blank lines.
      const insert = ["", line];
      if (end < lines.length) insert.push("");
      lines.splice(today.index + 1, end - today.index - 1, ...insert);
      // The file ends with a newline.
      if (lines[lines.length - 1] !== "") lines.push("");
    } else {
      const insert = [line];
      if (at === today.index + 1) insert.unshift("");
      // A blank line before what follows, unless it is a list item.
      if (!/^\s*[*-]\s/.test(lines[at] ?? "")) insert.push("");
      lines.splice(at, 0, ...insert);
    }
    return {
      text: front + lines.join("\n"),
      line,
      newFile: false,
      newHeading: false,
      duplicate: false,
    };
  }
  const section = [`## ${date}`, "", line, ""];
  // Above the first date heading older than the date, so the newest
  // comes first; after any newer one (a heading of a later date).
  const older = headings.find((h) => h.date !== null && h.date < date);
  if (older !== undefined) {
    lines.splice(older.index, 0, ...section);
  } else {
    // No older date heading: at the end, after the title and any newer.
    while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") {
      lines.pop();
    }
    if (lines.length > 0) lines.push("");
    lines.push(...section);
  }
  return {
    text: front + lines.join("\n"),
    line,
    newFile: false,
    newHeading: true,
    duplicate: false,
  };
}
