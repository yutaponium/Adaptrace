// The words of the MCP tools. The plans and checks speak to a CLI user:
// their messages name the CLI's commands and options. A client of the
// tools gets the tools and parameters of the same names instead, in a
// refusal and in a result alike.
// An option is a word of its own: "--set" in a path such as
// tasks/--set-up.md is not one.
const HINTS: [RegExp, string][] = [
  [/(?<!CLI's )adaptrace stamp/g, "propose_stamp"],
  [/adaptrace link/g, "propose_link"],
  [/adaptrace review/g, "propose_review"],
  [/(?<![^\s(])--meaning-changed(?![\w.-])/g, "meaningChanged: true"],
  [/(?<![^\s(])--files(?![\w.-])/g, "files: true"],
  [/(?<![^\s(])--keep-requests(?![\w.-])/g, "keepRequests: true"],
  [/adaptrace decide\b/g, "propose_decide"],
  [/adaptrace finalize\b/g, "propose_finalize"],
  [/adaptrace revoke\b/g, "propose_revoke"],
  [/adaptrace set\b/g, "propose_update"],
  [/adaptrace new\b/g, "propose_document"],
  [/adaptrace show\b/g, "read_document"],
  [/adaptrace list\b/g, "list_documents"],
  [
    /adaptrace (validate|health|stale|impact|progress|graph|board|coverage|conflicts)\b/g,
    "the $1 tool",
  ],
  [/, then run set\b/g, ", then call propose_update"],
  [/, then run decide\b/g, ", then call propose_decide"],
  [/(?<![^\s(])--decision-state(?![\w.-])/g, "decision_state"],
  [/(?<![^\s(])--agreed-(by|at)(?![\w.-])/g, "agreed_$1"],
  [/(?<![^\s(])--basis(?![\w.-])/g, "basis"],
  [/(?<![^\s(])--reason(?: <why>)?(?![\w.-])/g, "reason"],
  [/\brun (finalize|revoke)\b/g, "call propose_$1"],
  [
    /; give a later --at/g,
    "; the time written is now, so check the dates in the document",
  ],
  [/(?<![^\s(])--(verified|changed|reviewed)(?![\w.-])/g, "$1: true"],
  [/(?<![^\s(])--(add|remove|dedupe|because|ack|set|unset)(?![\w.-])/g, "$1"],
  [/(?<![^\s(])--by(?: <you>)?(?![\w.-])/g, "by"],
];

// A word as next-command.ts writes it: quoted when it has to be.
const W = "('(?:[^']|'\\\\'')*'|\\S+)";
// The bundle, with which a command ends: in a text, without the punctuation
// after it, but for a path that ends in "..".
const ROOT =
  "(?:'(?:[^']|'\\\\'')*'|(?:[\\w@%+=:,./-]*/)?\\.\\.?(?=[,:;.)]*(?:\\s|$))|[\\w@%+=:,./-]*[\\w@%+=/-])";
// A word that is part of a longer capture.
const PART = W.replace("(", "(?:");
const unquote = (w: string) =>
  w.startsWith("'") ? w.slice(1, -1).replaceAll("'\\''", "'") : w;
const quoted = (w: string) => JSON.stringify(unquote(w));

// The options of a command that take a value, with it.
const valuesOf = (options: string): [string, string][] =>
  [...options.matchAll(new RegExp(`--(\\w+) ${W}`, "g"))].map(
    ([, option = "", value = ""]) => [option, unquote(value)],
  );

// The commands next-command.ts writes for a document, as the tool to
// call. The tools work in the server's bundle: --bundle, which ends each,
// goes.
const COMMANDS: [string, (...words: string[]) => string][] = [
  [`adaptrace show ${W}`, (path) => `read_document with path: ${quoted(path)}`],
  [
    `adaptrace migrate ${W} --reviewed --by <you>`,
    (path) =>
      `propose_migrate with path: ${quoted(path)}, reviewed: true and by`,
  ],
  [
    `adaptrace stamp ${W} --by <you>`,
    (path) => `propose_stamp with paths: [${quoted(path)}] and by`,
  ],
  [
    `adaptrace decide ${W} --decision-state ${W} --by <you>`,
    (path, state) =>
      `propose_decide with path: ${quoted(path)}, decision_state: ${quoted(state)} and by`,
  ],
  [
    `adaptrace finalize ${W}( --decision-state <state>)? --by <you>`,
    (path, state) =>
      `propose_finalize with path: ${quoted(path)}${state ? ", decision_state" : ""} and by`,
  ],
  [
    `adaptrace revoke ${W} --reason <why> --by <you>`,
    (path) => `propose_revoke with path: ${quoted(path)}, reason and by`,
  ],
  [
    `adaptrace set ${W} --(set|unset) ${W} --by <you>`,
    (path, option, given) => {
      const [key = "", ...value] = unquote(given).split("=");
      return `propose_update with path: ${quoted(path)}, ${
        option === "set"
          ? `set: { ${key}: ${JSON.stringify(value.join("="))} }`
          : `unset: [${JSON.stringify(key)}]`
      } and by`;
    },
  ],
  [
    `adaptrace link ${W} ((?:--(?:add|dedupe|remove) ${PART} )+)--by <you>`,
    (path, options) => {
      // The tool takes a dependency as { key, to }.
      const given = new Map<string, string[]>();
      for (const [option, value] of valuesOf(options)) {
        const at = value.indexOf("=");
        const key = JSON.stringify(value.slice(0, at));
        const to = JSON.stringify(value.slice(at + 1));
        const entries = given.get(option) ?? [];
        given.set(option, [...entries, `{ key: ${key}, to: ${to} }`]);
      }
      const lists = [...given].map(([o, list]) => `${o}: [${list.join(", ")}]`);
      return `propose_link with path: ${quoted(path)}, ${lists.join(", ")} and by`;
    },
  ],
  [
    `adaptrace review ${W} ((?:--ack ${PART} )*)(--files )?--by <you>`,
    (path, acks, files) => {
      const ack = valuesOf(acks).map(([, value]) => JSON.stringify(value));
      return `propose_review with path: ${quoted(path)}${
        ack.length > 0 ? `, ack: [${ack.join(", ")}]` : ""
      }${files ? ", files: true" : ""} and by`;
    },
  ],
];

// A refusal's command as the tool to call. A command with no tool, such
// as migrating the whole bundle, stays the CLI's own.
export function toolCommand(command: string): string {
  for (const [pattern, tool] of COMMANDS) {
    const m = new RegExp(`^${pattern} --bundle ${W}$`).exec(command);
    if (m !== null) return tool(...m.slice(1).map((w) => w ?? ""));
  }
  return `the CLI's ${command}`;
}

// The commands with no tool: migrating the whole bundle (ADR-082,
// ADR-084), health --keep and --unkeep (ADR-106), and the CLI's own
// writing commands. From the command to the end of its clause, it stays
// as the CLI's, its options too. The advice to run migrate on one
// document names propose_migrate (ADR-089). The rest names the tools.
const CLI_ONLY =
  /((?<!the CLI's )adaptrace (?:migrate|health --(?:keep|unkeep)|init|index|log|config|today|body|sync)\b[^;]*)/;

export function inTools(message: string): string {
  const tools = (m: string) =>
    HINTS.reduce((t, [from, to]) => t.replace(from, to), m);
  // A command named as its tool is set aside until the rest is
  // rewritten: the paths in it stay as they are, "--" and all.
  const calls: string[] = [];
  const named = COMMANDS.reduce(
    (t, [pattern, tool]) =>
      t.replace(
        new RegExp(`${pattern} --bundle ${ROOT}`, "g"),
        (_, ...words: unknown[]) => {
          calls.push(
            tool(
              ...words.slice(0, 3).map((w) => (typeof w === "string" ? w : "")),
            ),
          );
          return `\uE000${calls.length - 1}\uE000`;
        },
      ),
    message.replaceAll("\uE000", ""),
  );
  return named
    .split(CLI_ONLY)
    .map((part, n) =>
      n % 2 === 0
        ? tools(part)
        : part.startsWith("adaptrace migrate <document>")
          ? tools(
              part.replace(
                /^adaptrace migrate <document>((?: --[\w-]+(?: <you>)?)*)/,
                (_, options: string) =>
                  `propose_migrate with ${[...options.matchAll(/--([\w-]+)/g)]
                    .map(([, o]) => (o === "by" ? "by" : `${o}: true`))
                    .join(" and ")}`,
              ),
            )
          : `the CLI's ${part}`,
    )
    .join("")
    .replace(/\brun propose_migrate\b/g, "call propose_migrate")
    .replace(/ with propose_migrate with\b/g, ": call propose_migrate with")
    .replace(/\uE000(\d+)\uE000/g, (_, n: string) => calls[Number(n)] ?? "");
}

// The keys whose text speaks to the user of a command: a message, an
// advice, a refusal. A document's own content (its frontmatter, a kept
// record's reason, a file's content or diff) is left as it is.
const TEXT_KEYS = new Set([
  "message",
  "problem",
  "summary",
  "advice",
  "error",
  "fix",
  "withheld",
  "warning",
  "reason",
  "note",
  "notes",
  "confirm",
  "conditions",
]);
const DOCUMENT_KEYS = new Set([
  "frontmatter",
  // With the reason a person gave.
  "revoked",
  "kept",
  "fields",
  "content",
  "body",
  "diff",
  "diffs",
]);

// A tool's result in the tools' words.
export function forTools(value: unknown, key = ""): unknown {
  if (DOCUMENT_KEYS.has(key)) return value;
  if (typeof value === "string") {
    if (/^commands?$/.test(key) && value.startsWith("adaptrace ")) {
      return toolCommand(value);
    }
    return TEXT_KEYS.has(key) ? inTools(value) : value;
  }
  if (Array.isArray(value)) return value.map((v) => forTools(v, key));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, forTools(v, k)]),
    );
  }
  return value;
}
