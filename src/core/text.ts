// Words written into output: code spans, Markdown escapes, and words from
// documents or an LLM made safe for a terminal or Markdown. Apart from
// output, so that the features that write text read them (ADR-132).

export function code(text: string): string {
  return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
}

export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>|]/g, "\\$&");
}

// One line, without control characters (a value could move the cursor or
// change the terminal's title).
export const oneLine = (t: string) =>
  t
    .replace(/\s*[\r\n]+\s*/g, " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing them
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    // Line separators, zero-width and bidi controls: they can break the
    // line or reorder what the reader sees.
    .replace(/[\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ");

// Words from documents or an LLM, on one line and without control
// characters; in Markdown, escaped, with URLs as code so they are not live
// links (an LLM may have been steered by a document's text).
export function safeWords(t: string, markdown: boolean): string {
  return markdown
    ? oneLine(t)
        // URLs, www. hosts and e-mail addresses: GFM links them all.
        .split(
          /(\b[a-z][a-z0-9+.-]*:\/\/\S+|\bwww\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i,
        )
        .map((part, i) => (i % 2 === 1 ? code(part) : escapeMarkdown(part)))
        .join("")
    : oneLine(t);
}
