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
# A value of the hook's input, from its last occurrence: Claude Code writes
# tool_use_id and session_id after the tool's input, which may hold keys of
# the same name.
field() {
  printf '%s' "$input" | grep -o "\"$1\" *: *\"[^\"]*\"" | tail -n 1 | sed 's/.*"\([^"]*\)"$/\1/' | tr -cd '[:alnum:]_-'
}
# One mark per tool call, so that calls made at the same time do not mix.
id=$(field tool_use_id)
[ -n "$id" ] || exit 0
# The plugin's data directory, or a directory of this user's own.
if [ -n "${CLAUDE_PLUGIN_DATA:-}" ]; then
  marks=$CLAUDE_PLUGIN_DATA/adaptrace-marks
else
  marks=${TMPDIR:-/tmp}/adaptrace-marks-$(id -u)
fi
(umask 077 && mkdir -p "$marks") 2>/dev/null
[ -d "$marks" ] && [ -O "$marks" ] || exit 0
mark="$marks/$id"
# Tells the user once a session (systemMessage), not Claude: the bundle is
# not the problem. The text is kept to printable ASCII, so that the JSON
# stays valid.
tell_user() {
  told="$marks/told-$(field session_id)"
  [ -f "$told" ] && exit 0
  text=$(printf '%s' "$1" | LC_ALL=C tr -cd '[:print:]' | tr -d '"\\' | cut -c1-300)
  printf '{"systemMessage": "The Adaptrace hook could not check .adaptrace/: %s Set ADAPTRACE_HOOK=off in the settings env to turn the hook off."}\n' "$text" && : > "$told"
  exit 0
}
state() {
  # The trailing slash follows .adaptrace when it is a symbolic link.
  (cd "$project" && find .adaptrace/ -type f -exec cksum {} + 2>/dev/null | sort | cksum)
}
if [ "${1:-}" = pre ]; then
  # Marks of calls that never came back (denied, interrupted), after two
  # days; the notes of what the user was told stay.
  find "$marks" -type f ! -name 'told-*' -mtime +1 -exec rm -f {} + 2>/dev/null
  # Written whole or not at all: a pre hook stopped by its time limit
  # leaves only the .tmp file.
  state > "$mark.tmp" && mv "$mark.tmp" "$mark"
  exit 0
fi
if [ ! -f "$mark" ]; then
  if [ -f "$mark.tmp" ]; then
    rm -f "$mark.tmp"
    tell_user "reading the bundle before the tool took too long."
  fi
  exit 0
fi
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
  tell_user "adaptrace validate --strict exited $status ($(printf '%s\n' "$out" | head -n 1)). Is adaptrace installed, and as new as the plugin?"
fi
printf '%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it. A missing occurred_at may stay when the user does not know the time.' "$out" >&2
exit 2
