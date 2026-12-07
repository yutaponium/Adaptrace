// MCP server over stdio (ADR-012). Every tool reads the bundle from disk on
// each call. Tools never write files: the propose_* tools return the new
// content, a diff and what validate would say, and a person or the agent's
// own editor applies them (design principle 6 in AGENTS.md).
import { readFile } from "node:fs/promises";
import { posix } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import pkg from "../../../package.json";
import { nowIso } from "../../backlog";
import { notBeforeLatest } from "../../drift";
import {
  addVerified,
  DELIMITER,
  editFrontmatter,
  parseDocument,
} from "../../frontmatter";
import { textHashedStamp } from "../../hash";
import { reviewRequests } from "../../history";
import { findConcept } from "../../impact";
import {
  ackedDocuments,
  partialSettle,
  removedDependencies,
  settledBecause,
} from "../../link";
import { withoutFrontmatter } from "../../llm";
import { newDocument, withoutKeys } from "../../propose";
import {
  fileSha256,
  localResources,
  recordResources,
  resolveLocal,
} from "../../resource";
import { hiddenError } from "../../stamp";
import {
  bodyText,
  canonical,
  contentChanged,
  withModified,
} from "../../stamps";

import {
  fail,
  json,
  proposeIfReadable,
  READ_ONLY,
  type ToolContext,
} from "../shared";

// Whether two versions read the same: the frontmatter as parsed, and the
// body as compared for content (bodyText).
function sameDocument(a: string, b: string): boolean {
  const x = parseDocument(a);
  const y = parseDocument(b);
  return (
    x.ok &&
    y.ok &&
    canonical(x.frontmatter) === canonical(y.frontmatter) &&
    bodyText(x.body) === bodyText(y.body)
  );
}

const REQUESTS_NOT_EDITABLE =
  "review_requested cannot be changed safely in this frontmatter (a quoted key, or a comment at column 0 inside the list, for example); edit it by hand";

// Whether review_requested reads back from `text` as `kept` (absent when
// empty), written under one key. Undefined kept: left as it was, checked
// only for one key.
function requestsReadBack(text: string, kept: unknown[] | undefined): boolean {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && DELIMITER.test(l));
  const keys = lines
    .slice(1, end === -1 ? lines.length : end)
    .filter((l) => /^(["']?)review_requested\1\s*:/.test(l)).length;
  if (keys > 1) return false;
  if (kept === undefined) return true;
  const back = parseDocument(text);
  if (!back.ok) return false;
  const value = back.frontmatter?.review_requested;
  return kept.length === 0
    ? value === undefined
    : canonical(value) === canonical(kept);
}

const KEPT_REQUESTS_ONLY =
  "set review_requested only to entries it has now (the requests not settled), each once; use unset to remove them all. Entries stale cannot read stay anyway. While a readable request without a sha256 is there, every readable request is removed together";

// What set and unset of review_requested leave (ADR-067): only removals
// of the requests there now. No kept when neither names the key.
function settleRequests(
  written: unknown,
  set: Record<string, unknown> | undefined,
  unset: string[] | undefined,
): { kept?: unknown[] } | { error: string } {
  const inSet = set !== undefined && "review_requested" in set;
  const inUnset = unset?.includes("review_requested") ?? false;
  if (!inSet && !inUnset) return {};
  if (inSet && inUnset) {
    return { error: "give review_requested in set or in unset, not both" };
  }
  if (written !== undefined && written !== null && !Array.isArray(written)) {
    return {
      error:
        "review_requested is not a list; fix it by hand (validate reports it)",
    };
  }
  // unset removes every request; entries stale cannot read would stay
  // without anyone being told, so they are fixed by hand first.
  if (
    inUnset &&
    Array.isArray(written) &&
    written.some(
      (e) =>
        reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1,
    )
  ) {
    return {
      error:
        "review_requested has entries that cannot be read (validate reports them); fix or remove them by hand first, or set the entries to keep",
    };
  }
  const kept = keptRequests(written, inSet ? set?.review_requested : []);
  return kept === null ? { error: KEPT_REQUESTS_ONLY } : { kept };
}

// The review_requested to write when `sent` lists the requests to keep
// (ADR-067): the entries written now, in their order and as written,
// that `sent` names by by, at and because, each once. Entries stale
// cannot read stay, since nobody could have reviewed them. Null when
// `sent` is not a list of entries there now.
function keptRequests(written: unknown, sent: unknown): unknown[] | null {
  if (!Array.isArray(sent)) return null;
  const key = (e: unknown) => {
    if (typeof e !== "object" || e === null || Array.isArray(e)) return null;
    const o = e as Record<string, unknown>;
    const at = typeof o.at === "string" ? new Date(o.at).getTime() : Number.NaN;
    return JSON.stringify([
      o.by,
      Number.isNaN(at) ? o.at : at,
      typeof o.because === "string" ? o.because : null,
    ]);
  };
  const entries = Array.isArray(written) ? written : [];
  const readable = entries.map(
    (e) => reviewRequests({ frontmatter: { review_requested: [e] } }).length,
  );
  const keys = entries.map((e, n) => (readable[n] === 1 ? key(e) : null));
  const keep = entries.map((_, n) => readable[n] !== 1);
  for (const e of sent) {
    // An entry stale cannot read stays anyway: one sent as it is written
    // is fine; any other is a mistake, not a removal.
    if (
      reviewRequests({ frontmatter: { review_requested: [e] } }).length !== 1
    ) {
      const same = entries.some(
        (w, n) => readable[n] !== 1 && canonical(w) === canonical(e),
      );
      if (!same) return null;
      continue;
    }
    const k = key(e);
    const n = keys.findIndex((x, m) => x !== null && x === k && !keep[m]);
    if (k === null || n === -1) return null;
    keep[n] = true;
  }
  return entries.filter((_, n) => keep[n]);
}

export function registerProposeDocument(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "propose_document",
    {
      title: "Propose a new document",
      description:
        "Draft a new concept document. Returns its content, a diff, the validate issues it would have, and missingRecommended: the keys recommended for its type that it lacks (e.g. state and owner for a Task; occurred_at, channel and participants for a Communication). Ask the user for those rather than guessing. For the basis of a Requirement, Decision or Acceptance, ask for the documents in the bundle (derived_from, depends_on) or the material outside it, such as an RFP or a proposal (sources, a list of mappings such as [{title: 'RFP v2'}] or [{resource: '../rfp.pdf'}]); if the user says there is none, set derived_from to null. Likewise, set any other recommended key to null when the user confirms it has no value (no owner yet, or no changes for a request for something new); never null to silence the warning. Nothing is written: apply the content yourself after review.",
      inputSchema: {
        path: z
          .string()
          .describe("Bundle path for the new file, e.g. tasks/mfa.md"),
        type: z.string().describe("e.g. Requirement, Decision, Task"),
        title: z.string(),
        frontmatter: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("More keys, e.g. state, depends_on, satisfies"),
        body: z.string().optional(),
        by: z
          .string()
          .optional()
          .describe(
            "Actor for by of created, modified and generated, e.g. claude-code/1.0 or human:tanaka",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({ path, type, title, frontmatter, body, by }) => {
      const bundle = await open();
      const drafted = newDocument(bundle, {
        path,
        type,
        title,
        frontmatter,
        body,
        by: by ?? `adaptrace/${pkg.version}`,
        at: nowIso(new Date()),
      });
      if ("error" in drafted) {
        return fail(
          drafted.exists
            ? `${drafted.error}; use propose_update`
            : drafted.error,
        );
      }
      return json({
        ...drafted.proposal,
        missingRecommended: drafted.missingRecommended,
      });
    },
  );
}

export function registerProposeUpdate(
  server: McpServer,
  { options, open, readConfig }: ToolContext,
): void {
  server.registerTool(
    "propose_update",
    {
      title: "Propose a change to a document",
      description:
        "Draft a change to an existing document: set or remove frontmatter keys and/or replace the body. modified is set to now; generated is set to now only when the content changes: the body, title, a dependency key or sources (ADR-063), not state, owner or tags alone. created, generated, modified and timestamp in set or unset are ignored (timestamp goes when generated is written), and an edit left with nothing else is refused. With review: true, record a review that needed no change of meaning instead: an entry for now is added to verified and generated stays; with it, set or unset may only touch review_requested, to remove the review requests this review settles, and body may fix the wording. With or without review, set of review_requested only keeps entries there now (entries stale cannot read stay; unset is refused while there are any); while a readable request without a sha256 is there, every readable request is removed together (ADR-072), and an edit that removes requests without changing the content is refused: use review: true (ADR-067: a request stays until its entry is removed; dates do not settle it). Either way, the SHA-256 of the local files named in resource and sources (resource_sha256, sources[].sha256) is set to what they are now with review: true, or with resources: true for an edit. generated and verified are written with the sha256 of the content they record (ADR-064). Returns the new content, a diff and the validate issues. Nothing is written. A review (review: true, or an edit that removes review requests) is refused while the document is older than a dependency not named in ack, other than the documents of its review requests (settled or kept) and the dependencies the edit removes: name in ack each dependency the document was reviewed against (the assessed document, for example), after reviewing it against any other one listed (ADR-072).",
      inputSchema: {
        path: z.string(),
        set: z.record(z.string(), z.unknown()).optional(),
        unset: z.array(z.string()).optional(),
        body: z.string().optional().describe("New body, replacing the old one"),
        by: z
          .string()
          .optional()
          .describe(
            "Actor for by of modified, and of generated (or verified with review); at is set to now",
          ),
        resources: z
          .boolean()
          .optional()
          .describe(
            "With an edit: also record the SHA-256 the files named in resource and sources have now (review: true always does)",
          ),
        review: z
          .boolean()
          .optional()
          .describe(
            "Record a review that needed no change of meaning in verified; set or unset only for review_requested (the requests it settles), and body only to fix the wording",
          ),
        ack: z
          .array(z.string())
          .optional()
          .describe(
            "With review: true, or an edit that removes review requests: dependencies (bundle paths) that changed after the document and that the person reviewed it against too. Such a call is refused while the document is older than a dependency not named here, other than the documents of its review requests (settled or kept) and the dependencies the edit removes (ADR-072). Refused with other calls",
          ),
      },
      annotations: READ_ONLY,
    },
    async ({
      path,
      set: setIn,
      unset: unsetIn,
      body,
      by,
      review,
      resources,
      ack,
    }) => {
      let set = setIn;
      let unset = unsetIn;
      const bundle = await open();
      const found = findConcept(bundle, path);
      if (found === null) return fail(`'${path}' is not a document`);
      if (unset?.includes("type")) {
        return fail("'type' is required by OKF and cannot be removed");
      }
      if (
        set &&
        "type" in set &&
        (typeof set.type !== "string" || set.type.trim() === "")
      ) {
        return fail("'type' must be a non-empty string");
      }
      const concept = bundle.concepts.get(found);
      const before = await readFile(posix.join(bundle.root, found), "utf8");
      // Not before its latest record (ADR-064): modified and the record
      // written then share one time.
      const stamp = notBeforeLatest(
        { by: by ?? `adaptrace/${pkg.version}`, at: nowIso(new Date()) },
        before,
      );
      if (review) {
        // Empty values change nothing; agents often send them. Only the
        // review requests the review settles may go with it (ADR-067), and
        // a body that fixes the wording only (ADR-063).
        const other = (k: string) => k !== "review_requested";
        if (Object.keys(set ?? {}).some(other) || (unset ?? []).some(other)) {
          return fail(
            "review records a review that needed no change of meaning: set or unset nothing but review_requested (a body that only fixes the wording may go with it)",
          );
        }
        // A wording fix keeps the text: an empty body would erase it.
        if (body !== undefined && withoutFrontmatter(body).trim() === "") {
          return fail(
            "an empty body is no wording fix; leave out body to record the review, or edit without review: true",
          );
        }
        let settleSet: Record<string, unknown> = {};
        let settleUnset: string[] = [];
        const settling = settleRequests(
          concept?.frontmatter.review_requested,
          set,
          unset,
        );
        if ("error" in settling) return fail(settling.error);
        const current = concept?.frontmatter.review_requested;
        // A key left with no value (null) or an empty list goes too.
        const removes =
          settling.kept !== undefined &&
          (current === null ||
            (settling.kept.length === 0 && current !== undefined) ||
            settling.kept.length !==
              (Array.isArray(current) ? current.length : 0));
        if (settling.kept !== undefined && removes) {
          const partial = partialSettle(
            found,
            Array.isArray(current) ? current : [],
            settling.kept,
            "remove every readable request",
          );
          if (partial !== null) return fail(partial);
          if (settling.kept.length === 0) settleUnset = ["review_requested"];
          else settleSet = { review_requested: settling.kept };
        }
        // A review covers every dependency changed since: those not
        // reviewed must not be settled with it (ADR-072).
        const settledFrom = [
          ...(removes
            ? settledBecause(
                bundle,
                found,
                Array.isArray(current) ? current : [],
                settling.kept ?? [],
              )
            : []),
        ];
        const acked = ackedDocuments(bundle, ack ?? [], "ack");
        if ("error" in acked) return fail(acked.error);
        const hidden = hiddenError(
          bundle,
          found,
          [...acked, ...settledFrom],
          "ack",
        );
        if (hidden !== null) return fail(hidden);
        const settled =
          Object.keys(settleSet).length > 0 || settleUnset.length > 0
            ? editFrontmatter(before, settleSet, settleUnset)
            : before;
        if (
          settling.kept !== undefined &&
          !requestsReadBack(settled, removes ? settling.kept : undefined)
        ) {
          return fail(REQUESTS_NOT_EDITABLE);
        }
        // A wording fix keeps generated: the meaning did not change.
        const worded =
          body === undefined
            ? settled
            : editFrontmatter(settled, {}, [], withoutFrontmatter(body));
        // With the hash of the content it reviewed (ADR-064).
        const reviewed = addVerified(
          worded,
          textHashedStamp(stamp, worded, found),
        );
        if (reviewed === null) {
          return fail(
            "could not add to verified without losing an earlier entry; edit it by hand",
          );
        }
        // Reviewed against the files it names as they are now (ADR-022).
        const record = concept ? recordResources(bundle, concept) : {};
        const text = withModified(
          Object.keys(record).length > 0
            ? editFrontmatter(reviewed, record)
            : reviewed,
          stamp,
        );
        return proposeIfReadable(bundle, found, before, text);
      }
      // Settling requests with an edit: only removals, as with review.
      const settling = settleRequests(
        concept?.frontmatter.review_requested,
        set,
        unset,
      );
      if ("error" in settling) return fail(settling.error);
      // Whether the edit settles requests, and whether it removes any: an
      // edit that keeps them all leaves the key as written.
      let settles = false;
      if (settling.kept !== undefined) {
        const current = concept?.frontmatter.review_requested;
        const count = Array.isArray(current) ? current.length : 0;
        // A key left with no value (null) or an empty list goes too.
        settles =
          current === null ||
          (settling.kept.length === 0 && current !== undefined) ||
          settling.kept.length !== count;
        set = { ...(set ?? {}) };
        delete set.review_requested;
        unset = (unset ?? []).filter((k) => k !== "review_requested");
        if (settles) {
          const partial = partialSettle(
            found,
            Array.isArray(current) ? current : [],
            settling.kept,
            "remove every readable request",
          );
          if (partial !== null) return fail(partial);
          if (settling.kept.length === 0) unset.push("review_requested");
          else set.review_requested = settling.kept;
          // Settling with an edit moves generated past every dependency,
          // as settle --changed: the others must have been looked at
          // (ADR-072).
          const acked = ackedDocuments(bundle, ack ?? [], "ack");
          if ("error" in acked) return fail(acked.error);
          const hidden = hiddenError(
            bundle,
            found,
            [
              ...acked,
              ...removedDependencies(
                bundle,
                found,
                concept?.frontmatter ?? {},
                set,
                unset,
              ),
              ...settledBecause(
                bundle,
                found,
                Array.isArray(current) ? current : [],
                settling.kept,
              ),
            ],
            "ack",
          );
          if (hidden !== null) return fail(hidden);
        }
      }
      if ((ack ?? []).length > 0 && !settles) {
        return fail(
          "ack is for a review (review: true) or an edit that settles review requests",
        );
      }
      // The dates are Adaptrace's to set (ADR-063): created is the
      // creation record, which no edit rewrites, and timestamp goes only
      // when generated replaces it.
      const managed = ["created", "generated", "modified", "timestamp"];
      set = withoutKeys(set ?? {}, managed);
      unset = (unset ?? []).filter((k) => !managed.includes(k));
      // Nothing left to change: resources alone records the files' SHA-256
      // with a review instead.
      if (
        Object.keys(set).length === 0 &&
        unset.length === 0 &&
        body === undefined
      ) {
        return fail(
          resources
            ? "resources records the files' sha256 along with an edit; to record them without one, use review: true"
            : settling.kept !== undefined
              ? "keeping every review request changes nothing: remove the requests a review settles, with review: true when nothing else changes"
              : "nothing to change: created, modified, generated and timestamp are set by Adaptrace (fix a malformed created or modified by hand); give the keys or the body to change",
        );
      }
      // With resources: hash the files as the edit leaves the frontmatter,
      // so the caller's own resource and sources are what get hashed, and
      // drop a resource_sha256 left without a local resource.
      const edited = concept && {
        ...concept,
        frontmatter: {
          ...withoutKeys(concept.frontmatter, unset ?? []),
          ...(set ?? {}),
        },
      };
      const record = resources && edited ? recordResources(bundle, edited) : {};
      // A record describes only the file it was computed from: drop it when
      // no local resource is left, or when resource now names a file that
      // cannot be hashed yet.
      const top =
        edited === undefined
          ? undefined
          : localResources(bundle, edited).find((r) => r.key === "resource");
      // The old record goes when resource is removed or moved, unless the
      // new file is hashed (resources) and matches it.
      // Moved means it names another file now (not just written another
      // way), or it is gone.
      const moved =
        concept !== undefined &&
        (unset?.includes("resource") ||
          (set?.resource !== undefined &&
            resolveLocal(bundle, concept, set.resource) !==
              resolveLocal(bundle, concept, concept.frontmatter.resource)));
      const leftover =
        moved &&
        edited !== undefined &&
        edited.frontmatter.resource_sha256 !== undefined &&
        !(set && "resource_sha256" in set) &&
        (top === undefined || !resources || fileSha256(top.file) === null)
          ? ["resource_sha256"]
          : [];
      // An empty body erases the document: no edit means that.
      if (body !== undefined && withoutFrontmatter(body).trim() === "") {
        return fail(
          "an empty body would erase the document; give the new body, or leave out body to change only keys",
        );
      }
      const rewritten = editFrontmatter(
        before,
        { ...withoutKeys(set, leftover), ...record },
        [...unset, ...leftover],
        body === undefined ? undefined : withoutFrontmatter(body),
      );
      // An edit that leaves the file as it was changes nothing: modified
      // would record a change that did not happen.
      if (rewritten === before || sameDocument(before, rewritten)) {
        return fail(
          "nothing to change: the document already has these values and this body",
        );
      }
      // generated moves only when the content changed: the body, title, a
      // dependency key or sources, as read (ADR-063). modified always.
      const changed = contentChanged(before, rewritten, found);
      const text = withModified(
        changed
          ? editFrontmatter(
              rewritten,
              {
                generated: textHashedStamp(stamp, rewritten, found),
              },
              ["timestamp"],
            )
          : rewritten,
        stamp,
      );
      if (
        settling.kept !== undefined &&
        settles &&
        !requestsReadBack(text, settling.kept)
      ) {
        return fail(REQUESTS_NOT_EDITABLE);
      }
      // A request is settled with a review or a change of the content
      // (ADR-067): an edit that changes no content records neither.
      // Naming the requests but keeping them all, with nothing else
      // changed, is no edit either.
      if (
        settling.kept !== undefined &&
        !changed &&
        (settles || rewritten === before)
      ) {
        return fail(
          "this edit changes no content (body, title, dependency keys or sources), so it records no review: settle review_requested with review: true, and make the other changes in another call",
        );
      }
      return proposeIfReadable(bundle, found, before, text);
    },
  );
}
