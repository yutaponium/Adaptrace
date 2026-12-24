import {
  DEFAULT_COLUMNS,
  type ListReport,
  list,
  NUMBER,
  UPDATED,
} from "../../analysis/list";
import { lastUpdated } from "../../core/history";
import { LIFECYCLE_STATUSES } from "../../core/schema";
import { escapeMarkdown, oneLine } from "../../core/text";
import { cells, docLink, plural } from "../../output";
import {
  type Command,
  type Context,
  openBundle,
  pickFormat,
  pickOption,
  UsageError,
  warnUntold,
} from "../shared";

export async function runList({ bundleDir, values }: Context): Promise<number> {
  const format = pickFormat(values.format, ["text", "markdown", "csv", "json"]);
  const columns =
    values.columns === undefined
      ? undefined
      : values.columns.split(",").map((c) => c.trim());
  if (columns?.some((c) => c === "")) {
    throw new UsageError("--columns needs comma-separated keys");
  }
  const fixed = columns?.find((c) => c === "path" || c === "title");
  if (fixed !== undefined) {
    throw new UsageError(`--columns: '${fixed}' is always shown`);
  }
  const twice = columns?.find((c, i) => columns.indexOf(c) !== i);
  if (twice !== undefined) {
    throw new UsageError(`--columns: '${twice}' is given twice`);
  }
  if (values.state !== undefined) {
    throw new UsageError(
      "--state is two options: --work-state for how far the work is, and --decision-state for what was decided",
    );
  }
  const sort = values.sort?.trim();
  if (sort === "") throw new UsageError("--sort needs a key");
  if (values.status !== undefined) {
    pickOption("--status", values.status, [...LIFECYCLE_STATUSES]);
  }
  const bundle = await openBundle(bundleDir);
  warnUntold(bundle);
  // Git is read only when the last update is shown or sorted on.
  const needsUpdated =
    sort === UPDATED || (columns ?? DEFAULT_COLUMNS).includes(UPDATED);
  const report = list(bundle, needsUpdated ? lastUpdated(bundle) : new Map(), {
    type: values.type,
    workState: values["work-state"],
    decisionState: values["decision-state"],
    status: values.status,
    columns,
    sort,
  });
  if (
    sort !== undefined &&
    !["path", "title", UPDATED].includes(sort) &&
    report.rows.length > 0 &&
    !report.rows.some((r) => r.sortKeyFound)
  ) {
    console.error(
      `adaptrace: warning: no document has a value for --sort ${sort}`,
    );
  }
  if (format === "csv") {
    // Every line ends with CRLF, the last one too (RFC 4180): console.log
    // adds the LF. Not process.stdout.write, which a pipe may not take
    // in full before the process exits. The BOM lets spreadsheets (Excel
    // in Japanese in particular) read UTF-8.
    console.log(`\uFEFF${formatList(report, "csv")}\r`);
    return 0;
  }
  console.log(
    format === "json"
      ? JSON.stringify(listToJson(report), null, 2)
      : formatList(report, format as "text" | "markdown", values["link-base"]),
  );
  return 0;
}

export function formatList(
  report: ListReport,
  format: "text" | "markdown" | "csv",
  linkBase?: string,
): string {
  const { columns, rows } = report;
  if (format === "csv") {
    // RFC 4180: quote a field with a comma, quote or line break. A field
    // that a spreadsheet would run as a formula gets a leading "'".
    const field = (raw: string) => {
      const formula = /^[=+\-@\t\r]/.test(raw) && !NUMBER.test(raw.trim());
      const t = formula ? `'${raw}` : raw;
      return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return [
      ["path", "title", ...columns],
      ...rows.map((r) => [r.path, r.title, ...r.values]),
    ]
      .map((line) => line.map(field).join(","))
      .join("\r\n");
  }
  if (format === "markdown") {
    if (rows.length === 0) return "No documents.";
    const cell = (t: string) => escapeMarkdown(oneLine(t));
    return [
      `| Document | ${columns.map(cell).join(" | ")} |`,
      `| --- | ${columns.map(() => "---").join(" | ")} |`,
      ...rows.map(
        (r) =>
          `| ${oneLine(docLink(r.title, r.path, linkBase, true))} | ${r.values.map(cell).join(" | ")} |`,
      ),
    ].join("\n");
  }
  if (rows.length === 0) return "No documents.";
  const table = [
    ["path", "title", ...columns],
    ...rows.map((r) => [r.path, r.title, ...r.values].map(oneLine)),
  ];
  const widths = table[0]?.map((_, i) =>
    Math.max(...table.map((line) => cells(line[i] ?? ""))),
  );
  const lines = table.map((line) =>
    line
      .map((t, i) =>
        i === line.length - 1
          ? t
          : t + " ".repeat((widths?.[i] ?? 0) - cells(t)),
      )
      .join("  ")
      .trimEnd(),
  );
  return [...lines, "", plural(rows.length, "document")].join("\n");
}

export function listToJson(report: ListReport) {
  return {
    columns: report.columns,
    documents: report.rows.map((r) => ({
      path: r.path,
      title: r.title,
      values: Object.fromEntries(
        report.columns.map((c, i) => [c, r.values[i] ?? ""]),
      ),
    })),
  };
}

export const listCommand: Command = {
  name: "list",
  takesDocument: false,
  extraPositionals: 0,
  options: [
    "format",
    "link-base",
    "type",
    "state",
    "work-state",
    "decision-state",
    "status",
    "columns",
    "sort",
  ],
  run: runList,
};
