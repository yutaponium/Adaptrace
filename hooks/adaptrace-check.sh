#!/bin/sh
# Hooks of the Adaptrace plugin for Claude Code (ADR-060).
#   adaptrace-check.sh pre   PreToolUse: note the state of the bundle
#   adaptrace-check.sh reset SessionStart (compact, resume): give the
#                            advice whole again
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
# A top-level value of the hook's input. With jq, read exactly; without it,
# take the first match, as Claude Code writes its own keys before the
# tool's input, which may hold keys of the same name.
field() {
  if command -v jq >/dev/null; then
    printf '%s' "$input" | jq -r --arg k "$1" '.[$k] // empty' 2>/dev/null
  else
    printf '%s' "$input" | grep -o "\"$1\" *: *\"[^\"]*\"" | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/'
  fi | tr -cd '[:alnum:]_-'
}
session=$(field session_id)
# One mark per tool call, so that calls made at the same time do not mix.
id=$(field tool_use_id)
# The plugin's data directory, or a directory of this user's own.
if [ -n "${CLAUDE_PLUGIN_DATA:-}" ]; then
  marks=$CLAUDE_PLUGIN_DATA/adaptrace-marks
else
  marks=${TMPDIR:-/tmp}/adaptrace-marks-$(id -u)
fi
(umask 077 && mkdir -p "$marks") 2>/dev/null
[ -d "$marks" ] && [ ! -L "$marks" ] && [ -O "$marks" ] || exit 0
# SessionStart after the context is compacted or a session is resumed:
# the advice given earlier is no longer in the context, so it is given
# whole again. The marks of the session's subagents go too. A
# subagent whose own context is compacted keeps its marks, as Claude Code
# gives it no SessionStart: it has the core rules and the short forms.
if [ "${1:-}" = reset ]; then
  [ -n "$session" ] && rm -f "$marks"/told-advice-*-"$session"-* 2>/dev/null
  exit 0
fi
[ -n "$id" ] || exit 0
mark="$marks/$id"
# Tells the user once a session for each reason (systemMessage), not
# Claude: the bundle is not the problem. The text is kept to printable
# ASCII, so that the JSON stays valid.
tell_user() {
  told="$marks/told-$1-$session"
  [ -n "$session" ] && [ -f "$told" ] && exit 0
  text=$(printf '%s' "$2" | LC_ALL=C tr -cd '[:print:]' | tr -d '"\\' | cut -c1-300)
  printf '{"systemMessage": "The Adaptrace hook could not check .adaptrace/: %s Set ADAPTRACE_HOOK=off in the settings env to turn the hook off."}\n' "$text" && [ -n "$session" ] && : > "$told"
  exit 0
}
state() {
  # The trailing slash follows .adaptrace when it is a symbolic link.
  # A .body file is the body of a document `adaptrace new` has not created
  # yet (ADR-110): skills write it before the user approves, so it is left
  # out, and checking waits until the document is created.
  (cd "$project" && find .adaptrace/ -type f ! -name '*.body' -exec cksum {} + 2>/dev/null | sort | cksum)
}
if [ "${1:-}" = pre ]; then
  # Marks of calls that never came back (denied, interrupted), after two
  # days; notes of sessions, after a week.
  find "$marks" -type f ! -name 'told-*' ! -name 'last-*' -mtime +1 -exec rm -f {} + 2>/dev/null
  find "$marks" -type f -mtime +7 -exec rm -f {} + 2>/dev/null
  # Written whole or not at all: a pre hook stopped by its time limit
  # leaves only the .tmp file.
  state > "$mark.tmp" && mv "$mark.tmp" "$mark"
  exit 0
fi
if [ ! -f "$mark" ]; then
  if [ -f "$mark.tmp" ]; then
    rm -f "$mark.tmp"
    tell_user slow "reading the bundle before the tool took too long."
  fi
  exit 0
fi
before=$(cat "$mark")
rm -f "$mark"
[ -n "$before" ] || exit 0
after=$(state)
[ "$after" != "$before" ] || exit 0
# Calls made at the same time see the same change: check it once.
last="$marks/last-${session:-none}"
[ -n "$session" ] && [ -f "$last" ] && [ "$(cat "$last")" = "$after" ] && exit 0
[ -n "$session" ] && printf '%s' "$after" > "$last"
cd "$project" || exit 0
out=$(adaptrace validate .adaptrace --strict 2>&1)
status=$?
[ "$status" -eq 0 ] && exit 0
# A bundle of a newer data format is refused whole (ADR-141), with no
# summary line: Claude is told, so that it does not go on editing.
if [ "$status" -eq 1 ] && printf '%s\n' "$out" | grep -Eq '^adaptrace: adaptrace\.yml has format [0-9]+, newer than .*update Adaptrace'; then
  printf '%s\n%s\n' 'adaptrace validate --strict could not check .adaptrace/: adaptrace.yml is newer than this version. Do not edit documents or adaptrace.yml to get past the check; tell the user what its message says.' "$out" >&2
  exit 2
fi
# A result is exit 1 with the summary line. Anything else means adaptrace
# could not check: it is missing, too old for --strict, or it failed.
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
if [ "$status" -ne 1 ] || ! printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary"; then
  tell_user cli "adaptrace validate --strict exited $status ($(printf '%s\n' "$out" | head -n 1)). Is adaptrace installed, and as new as the plugin?"
fi
# The rules every report gives, short, so that they hold after the context
# is compacted and in subagents; then the detailed advice for the problems
# found, each piece whole once a session (and once for each subagent, which
# has a context of its own), or in one sentence or not at all later.
core='Do not edit a document by hand to get past a check or a refusal: tell the user (adaptrace migrate, or what the message says). Create a new document with adaptrace new --body-file, not by hand (ADR-110); change an existing one with set, link and supersede for the frontmatter (ADR-078) and with review or stamp --body-file for the body (ADR-111). Run each command without --write to preview it, show the preview to the user, and run it with --write only after the user approves. Never write content_sha256 or a sha256 by hand.'
codes=$(printf '%s\n' "$out" | grep -oE '\[[a-z0-9-]+\]$' | sort -u)
has() { printf '%s\n' "$codes" | grep -qx "\[$1\]"; }
agent=$(field agent_id)
advice=''
advise() {
  told="$marks/told-advice-$1-$session-$agent"
  if [ -n "$session" ] && [ -f "$told" ]; then
    text=$2
  else
    text=$3
    [ -n "$session" ] && : > "$told"
  fi
  [ -n "$text" ] && advice="$advice
$text"
}
if has missing-recommended; then
  advise recommended \
    'For missing-recommended, ask the user for the value instead of guessing it; do not add status: draft.' \
    'For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it.'
  if printf '%s\n' "$out" | grep -Eq "no '(created|modified)'"; then
    advise dates \
      'For missing created and modified in a bundle without adaptrace.yml, tell the user to run adaptrace migrate --write once (ADR-063).' \
      'For created and modified (ADR-063): when many existing documents lack them in a bundle without adaptrace.yml, the bundle has not had its dates migrated, so tell the user to run adaptrace migrate --write once (outside git, with --no-git), rather than asking for each date (in a bundle with adaptrace.yml, migrate writes no dates: ask the user about documents you did not create).'
  fi
fi
if has missing-content-hash || has missing-generated || has frontmatter || has stale-generated || has invalid-content-hash; then
  advise new '' \
    'Create a new document with adaptrace new, not by hand (ADR-110): write its body (no frontmatter) to the bundle directory plus the document path with .md plus .body, such as .adaptrace/tasks/x.md.body, run adaptrace new tasks/x --type <type> --title <title> --body-file .adaptrace/tasks/x.md.body --by <you> without --write to preview it, show the preview to the user, and only after the user approves run it again with --write, which writes created, modified, generated and content_sha256 and removes the .body file (--at, --created-at and --created-by keep the times of a source). If you have just written a new document by hand (only a path that did not exist before you wrote it in this session: overwriting or editing an existing document does not count, a file git tracks never counts, and its records would be lost; ask the user when unsure), move it to that .body path, remove its frontmatter and create it with new in the same way, giving type and title with --type and --title and the other keys you wrote with --set (leave out the record keys such as created, modified, generated and content_sha256); a source with a resource or url, which --set cannot give, is added by hand after new and recorded with adaptrace stamp; another key --set cannot give, such as a nested value, is added by hand and recorded by setting only modified (it is not in content_sha256, so stamp refuses it).'
fi
if has missing-content-hash; then
  advise hash \
    'For missing-content-hash in existing documents, do not edit them: tell the user about adaptrace migrate.' \
    'missing-content-hash fails --strict: a document adaptrace new created has content_sha256; for existing documents, do not edit them, and tell the user that adaptrace migrate --write (outside git, with --no-git) brings a bundle without adaptrace.yml to the rules once and lists the documents left to a person.'
fi
if has stale-generated; then
  advise edit 'For stale-generated, follow the advice in its message.' \
    'Change the frontmatter of an existing document with commands, not by hand (ADR-078): adaptrace set <document> --set key=value --by <you> --write for keys such as title, sources, state, owner and tags (it writes modified, or generated and content_sha256 when title or sources change), adaptrace link for the dependency keys (it also removes supersedes) and adaptrace supersede to add supersedes; what no command changes (a new source with a resource or url) is edited by hand and recorded with adaptrace stamp, and removing one of two same dependency entries is recorded by setting only modified by hand. Change the body of an existing document with commands too (ADR-111): write the whole new body (no frontmatter) to the document path with .md plus .body, such as .adaptrace/tasks/x.md.body, and pass it with --body-file to adaptrace review <document> --by <who reviewed it> for a review, a wording fix included (add --meaning-changed when the meaning changed, --keep-requests to leave its review requests), or to adaptrace stamp <document> --by <you> for a change that is no review; run it without --write to preview the body and the record, show it to the user, and run it again with --write after the user approves, which writes both and removes the .body file. A body already changed by hand is recorded with the same commands without --body-file; with MCP, propose_update, propose_review and propose_stamp. For stale-generated, follow the advice in its message.'
fi
# occurred_at: missing-recommended when it is missing, invalid-datetime
# when it has only a date (ADR-059).
# Only the two messages --strict lets pass: a malformed time is to fix.
if printf '%s\n' "$out" | grep -Eq "no 'occurred_at':|'occurred_at' has a date but no time"; then
  advice="$advice
A missing occurred_at, or one with only a date, may stay when the user does not know the time: do not make up a time."
fi
# Frontmatter that cannot be read: a document written by hand, or an
# existing one broken by a hand edit, which must not be created again.
if has frontmatter; then
  advice="$advice
For a frontmatter error in a document that existed before, repair its YAML as it was, keeping its record keys; do not create it again."
fi
# A bundle whose adaptrace.yml is missing or older than this version: told
# in the messages of other codes, not by a code of its own. An
# unreadable adaptrace.yml is not for migrate: its messages say what to do.
if [ ! -e .adaptrace/adaptrace.yml ] || printf '%s\n' "$out" | grep -q 'run adaptrace migrate on the whole bundle'; then
  advice="$advice
When a command refuses a bundle without adaptrace.yml, or a document that does not follow the rules (ADR-082), do not edit it to get past the check: tell the user, who runs adaptrace migrate."
elif printf '%s\n' "$out" | grep -Eq 'adaptrace\.yml.*fix it by hand'; then
  advice="$advice
adaptrace.yml cannot be read: do not edit documents to get past the check; tell the user what its message says."
fi
if has unknown-hash-method; then
  advice="$advice
Do not edit documents for unknown-hash-method: tell the user to update Adaptrace."
fi
if has broken-link; then
  advice="$advice
Do not edit log.md, a record, for a broken link."
fi
printf '%s %s%s\n%s\n' 'adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest.' "$core" "$advice" "$out" >&2
exit 2
