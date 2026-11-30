#!/bin/sh
# PostToolUse hook of the Adaptrace plugin for Claude Code (ADR-060).
# When a tool call wrote to the project's .adaptrace/, runs
# `adaptrace validate --strict` and reports problems to Claude (exit 2).
# ADAPTRACE_HOOK=off in the settings' env turns it off.
[ "${ADAPTRACE_HOOK:-}" = off ] && exit 0
input=$(cat)
# Most calls have nothing to do with the bundle: leave them before jq.
case "$input" in
  *.adaptrace*) ;;
  *) exit 0 ;;
esac
if ! command -v jq >/dev/null; then
  echo 'The Adaptrace hook needs jq; .adaptrace/ was not checked' >&2
  exit 1
fi
target=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.command // empty')
case "$target" in
  *.adaptrace/* | *'.adaptrace\'*) ;;
  *) exit 0 ;;
esac
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[ -d .adaptrace ] || exit 0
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
printf '%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it.' "$out" >&2
exit 2
