// The keys that set never changes, in any document: another command does.
import { DEPENDENCY_KEYS } from "../core/schema";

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

// Why `key` cannot be given to set, or null.
export function refusedKey(key: string): string | null {
  if (key === "supersedes") {
    return `'supersedes' is a dependency key: use adaptrace supersede`;
  }
  if (Object.hasOwn(DEPENDENCY_KEYS, key)) {
    return `'${key}' is a dependency key: use adaptrace link`;
  }
  const why = Object.hasOwn(RECORD_KEYS, key) ? RECORD_KEYS[key] : undefined;
  return why === undefined ? null : `'${key}' is a record: ${why}`;
}
