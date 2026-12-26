import { type Bundle, type Concept, findLine } from "../core/bundle";
import { buildGraph, findCycles, type Graph } from "../core/graph";
import {
  BASELINE_KEY,
  baselineHash,
  contentShape,
  HASH_METHOD,
} from "../core/hash";
import { isRetired, lifecycle } from "../core/lifecycle";
import { forEachProseLine } from "../core/links";
import { readEntry } from "../core/look";
import {
  fixedFile,
  isReadableFile,
  isSourceList,
  localResources,
  SHA256,
} from "../core/resource";
import {
  DATETIME,
  LIFECYCLE_STATUSES,
  OKF_VERSION,
  writtenNullKeys,
} from "../core/schema";
import { canonical, suggestKey, suggestType } from "../core/spelling";
import { realDay } from "../core/time";
import { SEEN_KEY } from "../core/version";
import { countsInCycle, judge } from "./actions";
import { isKeptList, KEPT_CODES, KEPT_KEY } from "./health-shape";
import type { Issue, Severity } from "./issue";
import { lifecycleIssues } from "./lifecycle-check";
import { resourceInBundle } from "./resource-target";

export type { Issue, Severity } from "./issue";

const LOG_DATE_HEADING = /^##\s+(.*)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// The message of an occurred_at with a real day but no time. validate
// --strict lets it pass (ADR-062): failsStrict matches this start.
export const DATE_ONLY_OCCURRED_AT = "'occurred_at' has a date but no time";

function checkConcept(concept: Concept, issues: Issue[]) {
  const fm = concept.frontmatter;
  const at = (code: string, severity: Severity, key: string, message: string) =>
    issues.push({
      severity,
      code,
      file: concept.path,
      line: findLine(concept, new RegExp(`^${key}\\s*:`)),
      message,
    });

  // The content keys in the simple forms (ADR-091): the content hash is
  // defined for it only, so another YAML parser gives the same hash.
  const shape = contentShape(concept.frontmatterLines.slice(1, -1), fm);
  if (shape !== null) {
    issues.push({
      severity: "error",
      code: "non-json-content",
      file: concept.path,
      line: 1,
      message: `${shape.problem}: fix it by hand`,
      summary: shape.summary,
      advice: `fix it by hand: ${shape.problem}`,
    });
  }

  const type = fm.type;
  if (typeof type !== "string" || type.trim() === "") {
    at(
      "missing-type",
      "error",
      "type",
      "frontmatter must have a non-empty 'type'",
    );
  } else {
    const known = suggestType(type);
    if (known) {
      // Only case or separators differ: the same word, written another way.
      const sameWord = canonical(known) === canonical(type);
      at(
        "type-spelling",
        "warning",
        "type",
        sameWord
          ? `type '${type}' should be written '${known}'`
          : `type '${type}' looks like '${known}'; as written, it is a different type`,
      );
    }
  }

  for (const key of Object.keys(fm)) {
    const s = suggestKey(key);
    if (s === null) continue;
    // A dependency is a path or a list of paths. "blocked: true" is a flag,
    // not a misplaced dependency.
    const value = fm[key];
    if (s.dependency && typeof value !== "string" && !Array.isArray(value)) {
      continue;
    }
    let message: string;
    if (s.reverse) {
      // X blocked_by Y is also "X waits for Y", which depends_on states.
      const here = s.key === "blocks" ? ", or 'depends_on' here" : "";
      message = `key '${key}' is not read as a dependency. Adaptrace records this relation on the other document: write '${s.key}' there${here}`;
    } else if (s.dependency) {
      message = `key '${key}' looks like '${s.key}'; as written, it is not read as a dependency`;
    } else {
      message = `key '${key}' looks like '${s.key}'; as written, Adaptrace does not read it`;
    }
    // The key may be quoted in YAML.
    at("key-spelling", "warning", `["']?${escapeRegExp(key)}["']?`, message);
  }

  if (
    fm.status !== undefined &&
    !(LIFECYCLE_STATUSES as readonly unknown[]).includes(fm.status)
  ) {
    at(
      "invalid-status",
      "warning",
      "status",
      `status must be one of ${LIFECYCLE_STATUSES.join(", ")} (OKF lifecycle); use 'work_state' for progress`,
    );
  }

  if (fm.timestamp !== undefined) {
    at(
      "legacy-timestamp",
      "warning",
      "timestamp",
      "'timestamp' is superseded by 'generated.at' in OKF 0.2",
    );
  }

  if (fm.generated !== undefined) {
    const g = fm.generated as Record<string, unknown> | null;
    if (g === null || typeof g !== "object" || typeof g.by !== "string") {
      at(
        "invalid-generated",
        "warning",
        "generated",
        "'generated' must be a mapping with 'by'",
      );
    } else if (g.at !== undefined && !isDatetime(g.at)) {
      at(
        "invalid-datetime",
        "warning",
        "generated",
        "'generated.at' must be an ISO 8601 datetime with a UTC offset",
      );
    }
  }

  // created and modified (ADR-063): who and when, both needed. A null
  // written as such says it is not known; a key left with no value is a
  // mistake.
  const writtenNull = writtenNullKeys(concept.frontmatterLines);
  for (const key of ["created", "modified"] as const) {
    const v = fm[key] as Record<string, unknown> | null | undefined;
    if (v === undefined || (v === null && writtenNull.has(key))) continue;
    if (
      v === null ||
      typeof v !== "object" ||
      Array.isArray(v) ||
      typeof v.by !== "string" ||
      v.by.trim() === "" ||
      !isDatetime(v.at)
    ) {
      at(
        `invalid-${key}`,
        "warning",
        key,
        `'${key}' must be a mapping with a non-empty 'by' and an ISO 8601 'at' with a UTC offset`,
      );
    }
  }

  if (fm.verified !== undefined) {
    const entries = Array.isArray(fm.verified) ? fm.verified : [fm.verified];
    for (const v of entries as unknown[]) {
      const e = v as Record<string, unknown> | null;
      if (
        e === null ||
        typeof e !== "object" ||
        typeof e.by !== "string" ||
        !isDatetime(e.at)
      ) {
        at(
          "invalid-verified",
          "warning",
          "verified",
          "each 'verified' entry needs 'by' and an ISO 8601 'at' with a UTC offset",
        );
        break;
      }
    }
  }

  // A list of { by, at, because }: rewrites by Adaptrace to review
  // (ADR-065). because names a document by its bundle path; one deleted
  // since is no error: the request stays until it is reviewed.
  if (fm.review_requested !== undefined) {
    const v = fm.review_requested;
    const valid =
      Array.isArray(v) &&
      v.every((entry: unknown) => {
        const e = entry as Record<string, unknown> | null;
        return (
          e !== null &&
          typeof e === "object" &&
          !Array.isArray(e) &&
          typeof e.by === "string" &&
          e.by.trim() !== "" &&
          isDatetime(e.at) &&
          (e.because === undefined ||
            e.because === null ||
            (typeof e.because === "string" && e.because.startsWith("/")))
        );
      });
    if (!valid) {
      at(
        "invalid-review-requested",
        "warning",
        "review_requested",
        "'review_requested' must be a list of entries with a non-empty 'by', an ISO 8601 'at' with a UTC offset and, if any, a 'because' that is a bundle path starting with '/' (or null)",
      );
    }
  }

  // The hash of the content Adaptrace last wrote or recorded (ADR-064,
  // ADR-070, ADR-086): { frontmatter, body }, each a method name and its
  // value. A method this version does not know is reported too. The sha256
  // of a record or a review request, written before ADR-086, is not read.
  const base = baselineHash(fm);
  if (base.kind === "invalid" || base.kind === "unknown-method") {
    at(
      base.kind === "invalid" ? "invalid-content-hash" : "unknown-hash-method",
      "warning",
      BASELINE_KEY,
      base.kind === "invalid"
        ? `'${BASELINE_KEY}' must be a mapping of 'frontmatter' and 'body', each '${HASH_METHOD.name}:' and 64 lowercase hexadecimal digits`
        : `'${BASELINE_KEY}' uses a method this version does not know (it reads '${HASH_METHOD.name}'), so a change made without a record is not checked; update Adaptrace`,
    );
  }

  // The version of each dependency last reviewed (ADR-088, ADR-092): a
  // mapping from a bundle absolute path to an entry (look.ts). Another
  // shape is not read, and stale lists the document against each
  // dependency.
  const seen = fm[SEEN_KEY];
  if (
    seen !== undefined &&
    (seen === null ||
      typeof seen !== "object" ||
      Array.isArray(seen) ||
      Object.entries(seen as Record<string, unknown>).some(
        ([k, v]) => !k.startsWith("/") || readEntry(v) === null,
      ))
  ) {
    at(
      "invalid-dependency-versions",
      "warning",
      SEEN_KEY,
      `'${SEEN_KEY}' must be a mapping from a bundle path starting with '/' to { by, at, verified, standing, to, amended, of }, each left out when there is nothing to tell; adaptrace review writes it`,
    );
  }

  // The suggestions of health a person decided to keep (ADR-106). Another
  // shape is not read: health shows the suggestions as not kept.
  if (fm[KEPT_KEY] !== undefined && !isKeptList(fm[KEPT_KEY])) {
    at(
      "invalid-health-kept",
      "warning",
      KEPT_KEY,
      `'${KEPT_KEY}' must be a list of { code, kind, to, reason, by, at }: code one of ${KEPT_CODES.join(", ")}; kind a dependency key and to a bundle path starting with '/', both left out for orphan; a non-empty reason and by; an ISO 8601 at with a UTC offset; adaptrace health --keep writes it`,
    );
  }

  // sources is a list of mappings, each naming a resource (ADR-022). Other
  // shapes are not tracked by stale nor counted as a basis (ADR-058).
  const sources = fm.sources;
  if (sources !== undefined && sources !== null && !isSourceList(sources)) {
    at(
      "invalid-sources",
      "warning",
      "sources",
      "'sources' must be a list of mappings, such as '- resource: ../rfp.pdf' or '- title: the RFP'",
    );
  }

  // A null written as such says there is none (ADR-063): not a datetime to
  // check. A key left with no value reads as null too, but is a mistake.
  const nulls = writtenNullKeys(concept.frontmatterLines);
  for (const key of ["stale_after", "received_at", "occurred_at"]) {
    if (fm[key] === null && nulls.has(key)) continue;
    if (fm[key] !== undefined && !isDatetime(fm[key])) {
      // A meeting's day without its time is kept when the time is unknown
      // (ADR-052); say so, and validate --strict lets it pass (ADR-062).
      const dateOnly =
        key === "occurred_at" &&
        typeof fm[key] === "string" &&
        isCalendarDate(fm[key]);
      at(
        "invalid-datetime",
        "warning",
        key,
        dateOnly
          ? `${DATE_ONLY_OCCURRED_AT}: add the time and a UTC offset if known`
          : `'${key}' must be an ISO 8601 datetime with a UTC offset`,
      );
    }
  }
}

// A real day in YYYY-MM-DD, not 2026-13-45 or 2026-02-30.
function isCalendarDate(text: string): boolean {
  return ISO_DATE.test(text) && realDay(text);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// The form, and a real date: the last update reads it the same way.
function isDatetime(value: unknown): boolean {
  return (
    typeof value === "string" &&
    DATETIME.test(value) &&
    !Number.isNaN(new Date(value).getTime())
  );
}

// A local file named in resource or sources (ADR-022) that does not exist:
// stale cannot tell when it changed.
function checkResources(bundle: Bundle, concept: Concept, issues: Issue[]) {
  const fm = concept.frontmatter;
  if (isRetired(bundle, concept.path)) return;
  // Every recorded SHA-256, wherever it is.
  const malformed = (v: unknown) =>
    v !== undefined && (typeof v !== "string" || !SHA256.test(v.trim()));
  const recorded: { value: unknown; key: string; of: unknown }[] = [
    { value: fm.resource_sha256, key: "resource_sha256", of: fm.resource },
  ];
  if (Array.isArray(fm.sources)) {
    for (const s of fm.sources) {
      if (s !== null && typeof s === "object") {
        const e = s as Record<string, unknown>;
        recorded.push({ value: e.sha256, key: "sources", of: e.resource });
      }
    }
  }
  // Told only where set can take it out: not of one that was finalized, nor
  // of a version, whose resource comes from what it is made from, nor of one
  // whose phase cannot be told until that is fixed.
  const named = resourceInBundle(bundle, concept, true);
  const inside =
    named !== null &&
    judge(lifecycle(bundle), concept.path, "set", { key: "resource" })
      .verdict !== "refused"
      ? named
      : null;
  if (inside !== null) {
    issues.push({
      severity: "warning",
      code: "resource-in-bundle",
      file: concept.path,
      line: findLine(concept, /^resource\s*:/),
      message: inside.error.slice(`${concept.path}: `.length),
    });
  }
  for (const r of recorded) {
    // The warning above tells what to do with resource.
    if (inside !== null && r.key === "resource_sha256") continue;
    // A record next to a value that is not read as a local file: the file is
    // not tracked, although the user may think it is (often "/pm/..." for
    // "../pm/...").
    if (
      r.value !== undefined &&
      !malformed(r.value) &&
      !localResources(bundle, {
        ...concept,
        frontmatter: { type: fm.type, resource: r.of },
      }).length
    ) {
      issues.push({
        severity: "warning",
        code: "unlinked-sha256",
        file: concept.path,
        line: findLine(concept, new RegExp(`^${r.key}\\s*:`)),
        message: `a sha256 is recorded for '${String(r.of ?? "")}', which is not read as a local file (the document itself is never tracked): write a file from the document as ./ or ../, or as file:///`,
      });
      continue;
    }
    if (!malformed(r.value)) continue;
    issues.push({
      severity: "warning",
      code: "invalid-sha256",
      file: concept.path,
      line: findLine(concept, new RegExp(`^${r.key}\\s*:`)),
      message:
        typeof r.of === "string"
          ? `the sha256 recorded for '${r.of}' is not 64 hex digits`
          : `${r.key === "resource_sha256" ? "resource_sha256" : "a sha256 in sources"} is not 64 hex digits`,
    });
  }
  const fixed = fixedFile(bundle, concept)?.file;
  for (const r of localResources(bundle, concept)) {
    // fixed-file-changed tells of that one.
    if (r.file === fixed || isReadableFile(r.file)) continue;
    if (inside !== null && r.key === "resource") continue;
    issues.push({
      severity: "warning",
      code: "missing-resource",
      file: concept.path,
      line: findLine(concept, new RegExp(`^${r.key}\\s*:`)),
      message: `${r.key === "resource" ? "resource" : "sources"} names '${r.raw}', which does not exist or cannot be read, so stale cannot tell whether it changed`,
    });
  }
}

function checkReserved(bundle: Bundle, issues: Issue[]) {
  for (const file of bundle.reserved) {
    const isRoot = file.path === file.name;
    if (file.name === "index.md" && file.frontmatter !== null) {
      const keys = Object.keys(file.frontmatter);
      if (!isRoot || keys.some((k) => k !== "okf_version")) {
        issues.push({
          severity: "error",
          code: "index-frontmatter",
          file: file.path,
          line: 1,
          message: isRoot
            ? "the root index.md may only carry 'okf_version' in its frontmatter"
            : "index.md must not have frontmatter (only the root index.md may carry 'okf_version')",
        });
      } else if (
        file.frontmatter.okf_version !== undefined &&
        String(file.frontmatter.okf_version) !== OKF_VERSION
      ) {
        issues.push({
          severity: "warning",
          code: "okf-version",
          file: file.path,
          line: 2,
          message: `okf_version is '${file.frontmatter.okf_version}'; Adaptrace targets OKF ${OKF_VERSION}`,
        });
      }
    }
    if (file.name === "log.md") {
      forEachProseLine(file.body, (line, i) => {
        const heading = LOG_DATE_HEADING.exec(line);
        if (heading && !ISO_DATE.test(heading[1]?.trim() ?? "")) {
          issues.push({
            severity: "error",
            code: "log-date",
            file: file.path,
            line: file.bodyLine + i,
            message: `log.md date headings must be YYYY-MM-DD, got '${heading[1]}'`,
          });
        }
      });
    }
  }
}

function checkGraph(bundle: Bundle, graph: Graph, issues: Issue[]) {
  for (const u of graph.unresolved) {
    if (u.kind === "references") {
      issues.push({
        severity: "warning",
        code: "broken-link",
        file: u.from,
        line: u.line,
        message: `link target '${u.target}' does not exist`,
      });
      continue;
    }
    const messages: Record<typeof u.reason, string> = {
      missing: `${u.kind}: '${u.target}' does not exist`,
      "not-a-concept": `${u.kind}: '${u.target}' is not a concept document`,
      "outside-bundle": `${u.kind}: '${u.target}' is a URL or outside the bundle`,
      "invalid-value": `${u.kind} must be a path or a list of paths`,
    };
    issues.push({
      severity: "error",
      code:
        u.reason === "invalid-value"
          ? "invalid-dependency"
          : "dependency-target",
      file: u.from,
      line: u.line,
      message: messages[u.reason],
    });
  }
  const lc = lifecycle(bundle);
  for (const cycle of findCycles(graph, (e) => countsInCycle(lc, e))) {
    const [first] = cycle.edges;
    if (first === undefined) continue;
    const steps = cycle.edges
      .map((e) => `${e.from} ${e.kind} ${e.to}`)
      .join(", ");
    const selfLoop = cycle.edges.length === 1 && first.from === first.to;
    // The component can be larger than the one cycle shown; name the rest so
    // one fix does not reveal the next cycle only on the next run.
    const shown = new Set(cycle.edges.flatMap((e) => [e.from, e.to]));
    const others = cycle.nodes.filter((n) => !shown.has(n));
    const tangle =
      others.length > 0
        ? `. Also caught in the same tangle: ${others.join(", ")}`
        : "";
    if (cycle.group === "deadlock") {
      const waits = cycle.edges
        .map((e) =>
          e.kind === "blocks"
            ? `${e.to} waits for ${e.from} (blocks)`
            : `${e.from} waits for ${e.to} (${e.kind})`,
        )
        .join(", ");
      // The short line names what waits for what; the advice is what to
      // remove, and the other documents caught with them.
      const summary = selfLoop
        ? `deadlock: ${first.from} blocks itself`
        : `deadlock: ${waits}`;
      const advice = selfLoop
        ? "Remove the blocks entry"
        : `Remove one of these dependencies, or split a document so part of the work can start${tangle}`;
      issues.push({
        severity: "warning",
        code: "dependency-deadlock",
        file: first.from,
        line: first.line,
        message: `${summary}. ${advice}`,
        summary,
        advice,
      });
      continue;
    }
    issues.push({
      severity: "error",
      code: "dependency-cycle",
      file: first.from,
      line: first.line,
      message:
        (selfLoop
          ? `${first.from} refers to itself via ${first.kind}. Remove the entry`
          : `cycle: ${steps}`) + (selfLoop ? "" : tangle),
    });
  }
}

export function validate(bundle: Bundle, graph = buildGraph(bundle)): Issue[] {
  const issues: Issue[] = [];
  for (const e of bundle.invalid) {
    issues.push({
      severity: "error",
      code: "frontmatter",
      file: e.path,
      line: 1,
      message: e.message,
    });
  }
  for (const concept of bundle.concepts.values()) {
    checkConcept(concept, issues);
    checkResources(bundle, concept, issues);
  }
  checkReserved(bundle, issues);
  checkGraph(bundle, graph, issues);
  issues.push(...lifecycleIssues(bundle));
  return issues.sort(
    (a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0),
  );
}
