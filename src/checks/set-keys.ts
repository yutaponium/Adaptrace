// The keys that set never changes, in any document: another command does.
import { DEPENDENCY_KEYS } from "../core/schema";

// Those that format 3 adds, or changes with another command (ADR-134 to
// ADR-139). What a connector writes (ADR-137) comes with it.
const LIFECYCLE_KEYS: Record<string, string> = {
  // What a document may have and become follows from it (ADR-147).
  type: "'type' is given when a document is made: make a new one of the type, and cancel this one if it is no longer needed",
  state:
    "'state' is two keys: use work_state for progress, or decision_state for a decision",
  decisions: "'decisions' is a record: use adaptrace decide",
  work_events: "'work_events' is a record: use adaptrace event",
  origin: "'origin' is a record of where the document came from",
  snapshot: "'snapshot' is a record: use adaptrace snapshot",
  finalized: "'finalized' is a record: use adaptrace finalize",
  moved: "'moved' is a record: use adaptrace move",
  superseded_by: "'superseded_by' is a copy: finalize writes it",
  amended_by: "'amended_by' is a copy: finalize writes it",
};

// Keys set does not change, with the command that does.
const RECORD_KEYS: Record<string, string> = {
  created: "it is the creation record, which no change rewrites",
  generated: "use adaptrace stamp",
  verified: "use adaptrace review",
  modified: "it is written with every change",
  // Told whatever the bundle's state, as a usage error is (ADR-095): a
  // bundle not migrated yet migrates whole first.
  timestamp:
    "the legacy timestamp is no record of this version: in a bundle not migrated yet, run adaptrace migrate on the whole bundle first; then review the document and run adaptrace migrate <document> --reviewed --by <you>, which removes it",
  review_requested: "use adaptrace review",
  content_sha256:
    "the hash of the content Adaptrace last wrote or recorded, written with every record; use adaptrace stamp or adaptrace review",
  resource_sha256:
    "the hash of the file at its last review; use adaptrace review --files",
  dependency_versions:
    "the versions of the dependencies at the last review (ADR-088); use adaptrace review",
  health_kept:
    "the suggestions of health a person decided to keep (ADR-106); use adaptrace health --keep or --unkeep",
};

// Why a new document cannot be given `key`, or null: the keys other commands
// write, and state, which is two keys. The dates given are replaced, and the
// dependency keys are its own to give.
export function refusedInNew(key: string): string | null {
  return key !== "type" && Object.hasOwn(LIFECYCLE_KEYS, key)
    ? (LIFECYCLE_KEYS[key] ?? null)
    : null;
}

// Why `key` cannot be given to set, or taken out (`unset`), or null.
export function refusedKey(key: string, unset = false): string | null {
  // One left after the migration may go.
  if (key === "state" && unset) return null;
  if (Object.hasOwn(LIFECYCLE_KEYS, key)) return LIFECYCLE_KEYS[key] ?? null;
  if (Object.hasOwn(DEPENDENCY_KEYS, key)) {
    return `'${key}' is a dependency key: use adaptrace link`;
  }
  const why = Object.hasOwn(RECORD_KEYS, key) ? RECORD_KEYS[key] : undefined;
  return why === undefined ? null : `'${key}' is a record: ${why}`;
}
