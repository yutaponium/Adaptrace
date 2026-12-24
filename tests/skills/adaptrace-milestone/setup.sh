#!/bin/sh
# Creates the test repository for the adaptrace-milestone skill in <dir>:
# a git repository with the files in repo/ (due dates relative to today),
# committed on 2026-11-26, and
# the skill copied into .claude/skills/.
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
# Due dates relative to today (ADAPTRACE_TEST_DAY to fix the day): what is
# late or past due depends on it. expected/ is rendered for 2026-11-26.
bun "$here/../render-dates.ts" "$dest" ${ADAPTRACE_TEST_DAY:+"$ADAPTRACE_TEST_DAY"}
cd "$dest"
# Not the maintainer's git templates or global ignore file.
git init -q --template=
git -c core.excludesFile=/dev/null add -f .
GIT_AUTHOR_DATE=2026-11-26T10:00:00+09:00 \
  GIT_COMMITTER_DATE=2026-11-26T10:00:00+09:00 \
  git -c user.name=test -c user.email=test@example.com \
    -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q -m init
# A bundle of the current version: the hash of the content in each latest
# record (ADR-064), amended into the same commit. migrate goes one data
# format at a time, to 2 and then to 3 (ADR-135). modified is the start of
# the day the dates were rendered for, so it is not in the future.
for _ in 2 3; do
  bun "$root/src/cli.ts" migrate .adaptrace --by adaptrace/test \
    --at "${ADAPTRACE_TEST_DAY:-$(TZ=Asia/Tokyo date +%F)}T00:00:00+09:00" --write >/dev/null
  git -c core.excludesFile=/dev/null add -f .
  GIT_AUTHOR_DATE=2026-11-26T10:00:00+09:00 \
    GIT_COMMITTER_DATE=2026-11-26T10:00:00+09:00 \
    git -c user.name=test -c user.email=test@example.com \
      -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q --amend --no-edit
done
# The commit to compare with, even if the runner amends or adds commits.
git -c tag.gpgSign=false tag test-base
mkdir -p .claude/skills
cp -R "$root/skills/adaptrace-milestone" .claude/skills/
echo "created $dest"
