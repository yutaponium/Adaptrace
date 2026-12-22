// What each command makes of a document, by its class and status (ADR-134).
// What is not listed is refused: transitions.test.ts tries every pair.
import type { Class, Status } from "./lifecycle";

export const COMMANDS = [
  "review",
  "review --meaning-changed",
  "link --add",
  "link --remove",
  "set status=deprecated",
  "set status=draft",
  "set --unset status",
  "snapshot",
  "finalize",
  "revoke",
] as const;
export type Command = (typeof COMMANDS)[number];
type Row = Partial<Record<Command, Status>>;

export const TRANSITIONS: Record<Class, Partial<Record<Status, Row>>> = {
  // Requirements, tasks, risks, change requests: changed as they are.
  living: {
    draft: {
      review: "draft",
      "review --meaning-changed": "draft",
      "link --add": "draft",
      "link --remove": "draft",
      "set --unset status": "updating",
      "set status=deprecated": "cancelled",
    },
    updating: {
      review: "updating",
      "review --meaning-changed": "updating",
      "link --add": "updating",
      "link --remove": "updating",
      "set status=deprecated": "cancelled",
    },
    cancelled: {
      "link --remove": "cancelled",
      "set status=draft": "draft",
      "set --unset status": "updating",
    },
  },
  // Decisions, minutes, agreements: fixed by a finalize.
  record: {
    draft: {
      review: "draft",
      "review --meaning-changed": "draft",
      "link --add": "draft",
      "link --remove": "draft",
      finalize: "fixed",
      "set status=deprecated": "cancelled draft",
    },
    "cancelled draft": {
      "link --remove": "cancelled draft",
      "set --unset status": "draft",
    },
    fixed: {
      review: "fixed",
      "link --remove": "fixed",
      "set status=deprecated": "cancelled",
      revoke: "revoked",
    },
    cancelled: { "link --remove": "cancelled", revoke: "revoked" },
    superseded: { "link --remove": "superseded" },
    ended: { "link --remove": "ended", "set status=deprecated": "cancelled" },
    revoked: { "link --remove": "revoked" },
  },
  // Versions: made from the items, never edited.
  version: {
    draft: {
      snapshot: "draft",
      finalize: "fixed",
      "set status=deprecated": "cancelled draft",
    },
    "cancelled draft": {
      "set --unset status": "draft",
    },
    fixed: {
      review: "fixed",
      "set status=deprecated": "cancelled",
      revoke: "revoked",
    },
    cancelled: { revoke: "revoked" },
    superseded: {},
    revoked: {},
  },
};
