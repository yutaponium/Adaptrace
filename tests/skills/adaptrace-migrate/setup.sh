#!/bin/sh
# Creates the test repository for the adaptrace-migrate skill in <dir>: a git
# repository with the files in repo/, brought to format 2 (what v3.x leaves),
# with one change nobody recorded, committed on 2026-11-26, and the skill
# copied into .claude/skills/.
set -eu
dest=${1:?usage: setup.sh <dir>}
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
root=$(CDPATH= cd -- "$here/../../.." && pwd)
if [ -e "$dest" ]; then
  echo "$dest already exists" >&2
  exit 1
fi
mkdir -p "$dest"
cp -R "$here/repo/." "$dest/"
cd "$dest"
# Not the maintainer's git templates or global ignore file.
git init -q --template=
commit() {
  git -c core.excludesFile=/dev/null add -f .
  GIT_AUTHOR_DATE=2026-11-26T10:00:00+09:00 \
    GIT_COMMITTER_DATE=2026-11-26T10:00:00+09:00 \
    git -c user.name=test -c user.email=test@example.com \
      -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q "$@"
}
commit -m init
# One data format at a time (ADR-149): the first run stops at format 2, whose
# hashes are of the earlier method. The skill does the rest.
bun "$root/src/cli.ts" migrate .adaptrace --by adaptrace/test --at 2026-11-26T10:00:00+09:00 --write >/dev/null
echo "timezone: Asia/Tokyo" >>.adaptrace/adaptrace.yml
# The body changed by hand, with no record.
task=.adaptrace/tasks/password-reset.md
sed 's/有効期限は、30分とする。/有効期限は30分とする。/' "$task" >"$task.new"
mv "$task.new" "$task"
commit --amend --no-edit
# The commit to compare with, even if the runner amends or adds commits.
git -c tag.gpgSign=false tag test-base
# For the commits of the runner, which the skill asks for.
git config user.name test
git config user.email test@example.com
git config commit.gpgsign false
mkdir -p .claude/skills
cp -R "$root/skills/adaptrace-migrate" .claude/skills/
echo "created $dest"
