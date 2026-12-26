// The features of this version the skills rely on, by name (ADR-115): a
// skill stops on a version without the names it needs, in place of
// matching lines of --help. A name is added with its feature, and never
// taken away while the feature stays.
export const FEATURES = [
  // adaptrace body writes the body of a document to its .body (ADR-119).
  "body",
  // review and stamp take the new body with --body-file (ADR-111).
  "body-file",
  // adaptrace config --set timezone and info --timezone (ADR-118).
  "config",
  // adaptrace decide (ADR-136).
  "decide",
  // link --dedupe (ADR-113).
  "dedupe",
  // review, stamp and decide tell readSha256, and take --expect-sha256 (ADR-130).
  "expect-sha256",
  // adaptrace finalize, and new --finalize (ADR-138).
  "finalize",
  // adaptrace index (ADR-120).
  "index",
  // adaptrace info (ADR-115).
  "info",
  // validate --format json tells the commands that record an issue's
  // document as it is (records, ADR-130).
  "issue-records",
  // adaptrace log (ADR-116).
  "log",
  // new takes --at, --created-at and --created-by (ADR-110).
  "new-at",
  // new --files records the SHA-256 of the files named (ADR-122).
  "new-files",
  // A refusal is printed as JSON with --format json (ADR-107).
  "refused-json",
  // adaptrace revoke (ADR-138).
  "revoke",
  // adaptrace show, and lifecycle and actions of read_document
  // (specs/004-format3-migration).
  "show",
  // work_state and decision_state in place of state (ADR-136).
  "split-state",
  // The sync plan's statuses, and linked on unmapped-state (ADR-122).
  "sync-statuses",
  // adaptrace.yml's timezone (ADR-112).
  "timezone",
  // adaptrace today (ADR-114).
  "today",
  // adaptrace unrecorded and the MCP tool unrecorded_files
  // (specs/002-unrecorded-files).
  "unrecorded",
] as const;
