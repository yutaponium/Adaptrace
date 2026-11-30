#!/bin/sh
# Hooks of the Adaptrace plugin for Claude Code (ADR-060).
#   adaptrace-check.sh pre   PreToolUse: note the state of the bundle
#   adaptrace-check.sh       PostToolUse (and PostToolUseFailure): if the
#                            tool changed the project's .adaptrace/, run
#                            `adaptrace validate --strict` and report
#                            problems to Claude (exit 2)
# Whether the bundle changed is told by a checksum of its files' names and
# contents, not by reading the tool's input (a write through any command or
# path is seen) nor by file times (too coarse on some file systems).
# ADAPTRACE_HOOK=off in the settings' env turns it off.
[ "${ADAPTRACE_HOOK:-}" = off ] && exit 0
input=$(cat)
# The bundle: .adaptrace/ where Claude Code started, as the MCP server uses,
# or else at the git root, for a session started in a subdirectory.
start=${CLAUDE_PROJECT_DIR:-$(pwd)}
if [ -d "$start/.adaptrace" ]; then
  project=$start
else
  project=$(git -C "$start" rev-parse --show-toplevel 2>/dev/null) || exit 0
fi
[ -d "$project/.adaptrace" ] || exit 0
# One mark per tool call, so that calls made at the same time do not mix.
id=$(printf '%s' "$input" | grep -o '"tool_use_id" *: *"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/' | tr -cd '[:alnum:]_-')
[ -n "$id" ] || exit 0
marks=${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}}/adaptrace-marks
mark="$marks/$id"
state() {
  # The trailing slash follows .adaptrace when it is a symbolic link.
  (cd "$project" && find .adaptrace/ -type f -exec cksum {} + 2>/dev/null | sort | cksum)
}
if [ "${1:-}" = pre ]; then
  mkdir -p "$marks" || exit 0
  # Marks of calls that never came back (denied, interrupted).
  find "$marks" -type f -mtime +1 -exec rm -f {} + 2>/dev/null
  # Written whole or not at all: a pre hook stopped by its time limit
  # leaves no half-written mark.
  state > "$mark.tmp" && mv "$mark.tmp" "$mark"
  exit 0
fi
[ -f "$mark" ] || exit 0
before=$(cat "$mark")
rm -f "$mark"
[ -n "$before" ] || exit 0
[ "$(state)" != "$before" ] || exit 0
cd "$project" || exit 0
out=$(adaptrace validate .adaptrace --strict 2>&1)
status=$?
[ "$status" -eq 0 ] && exit 0
# A result is exit 1 with the summary line. Anything else means adaptrace
# could not check: it is missing, too old for --strict, or it failed.
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
if [ "$status" -ne 1 ] || ! printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary"; then
  # Told to the user once a session (systemMessage), not to Claude: the
  # bundle is not the problem.
  session=$(printf '%s' "$input" | grep -o '"session_id" *: *"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/' | tr -cd '[:alnum:]_-')
  told="$marks/told-${session:-none}"
  [ -f "$told" ] && exit 0
  : > "$told"
  first=$(printf '%s\n' "$out" | head -n 1 | tr -d '"\\' | cut -c1-200)
  printf '{"systemMessage": "The Adaptrace hook could not check .adaptrace/ (adaptrace validate --strict exited %s: %s). Is adaptrace installed and up to date? Set ADAPTRACE_HOOK=off in the settings env to turn the hook off."}\n' "$status" "$first"
  exit 0
fi
printf '%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it. A missing occurred_at may stay when the user does not know the time.' "$out" >&2
exit 2
