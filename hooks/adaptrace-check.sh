#!/bin/sh
# PostToolUse hook of the Adaptrace plugin for Claude Code (ADR-060).
# When a tool call wrote to the project's .adaptrace/, runs
# `adaptrace validate --strict` and reports problems to Claude (exit 2).
# ADAPTRACE_HOOK=off in the settings' env turns it off.
[ "${ADAPTRACE_HOOK:-}" = off ] && exit 0
# The project's root: the git root of where Claude Code started, so that a
# session started in a subdirectory still finds the bundle.
start=${CLAUDE_PROJECT_DIR:-$(pwd)}
project=$(git -C "$start" rev-parse --show-toplevel 2>/dev/null || printf '%s' "$start")
project=${project%/}
input=$(cat)
[ -d "$project/.adaptrace" ] || exit 0
if ! command -v jq >/dev/null; then
  # Without jq, tell only when a file in the bundle was written.
  if printf '%s' "$input" | grep -Eq '"file_path" *: *"[^"]*[.]adaptrace(/|\\\\)'; then
    echo 'The Adaptrace hook needs jq; .adaptrace/ was not checked' >&2
    exit 1
  fi
  exit 0
fi
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
# Whether a command names the project's bundle: .adaptrace/ at the start of
# a word, or under the project's root, not inside another directory.
names_bundle() {
  case "$1" in
    *"$project/.adaptrace/"*) return 0 ;;
  esac
  printf '%s' "$1" | grep -Eq "(^|[[:space:]\"'=]|[.]/)[.]adaptrace/"
}
if [ -n "$path" ]; then
  # Only the project's own bundle, not another .adaptrace/ (a fixture, or
  # another checkout).
  case "$path" in
    "$project/.adaptrace/"* | "$project\\.adaptrace\\"*) ;;
    *) exit 0 ;;
  esac
elif [ -n "$command" ]; then
  # A shell command that names the bundle and may write: a redirection or
  # a command that changes files. Reading it (cat, ls, grep, even with
  # 2>/dev/null or 2>&1) is left alone.
  writes=$(printf '%s' "$command" | sed -E 's/[0-9]*>&[0-9-]+//g; s#[0-9]*>>?[[:space:]]*/dev/null##g')
  names_bundle "$writes" || exit 0
  printf '%s' "$writes" | grep -Eq '>|(^|[^[:alnum:]_-])(tee|mv|cp|rm|touch)([[:space:]]|$)|(sed|perl)[[:space:]]+-[[:alnum:]]*i' || exit 0
else
  exit 0
fi
cd "$project" || exit 0
out=$(adaptrace validate .adaptrace --strict 2>&1)
status=$?
[ "$status" -eq 0 ] && exit 0
# A result is exit 1 with the summary line. Anything else means adaptrace
# could not check: it is missing, too old for --strict, or it failed.
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
if [ "$status" -ne 1 ] || ! printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary"; then
  printf 'adaptrace validate --strict could not check .adaptrace/ (exit %s):\n%s\n' "$status" "$out" >&2
  exit 1
fi
printf '%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it. A missing occurred_at may stay when the user does not know the time.' "$out" >&2
exit 2
