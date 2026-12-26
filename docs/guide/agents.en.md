# Having AI agents write documents

[日本語](agents.md) | English

This guide explains how to set things up when AI agents such as Claude Code, Codex and Antigravity write Adaptrace documents.

Agents sometimes read the specification and write the files directly, without Adaptrace's commands. Keys in the frontmatter may then be missing or misspelled.
Instructions alone cannot fully prevent this. So prepare in three layers:

1. Instructions: tell the agent to use Adaptrace's commands to make documents
2. Hooks: check the bundle right after the agent writes a file, and have the agent fix any problems
3. Commits and CI: check on commit and in pull requests, so that documents with problems are not merged

Each layer uses `adaptrace validate --strict`. With `--strict`, it also warns about the recommended keys of each type that a document lacks. It exits 1 on any warning ([the schema specification](../spec/schema.en.md#validation-adaptrace-validate)). The recommended keys of documents with `status: draft` and of deprecated documents (`status: deprecated`) are not checked. These warnings do not change the exit code: `broken-link` in `log.md`, which is a record, an `occurred_at` that is missing or has only a date, since the time may be unknown, and `unknown-hash-method`, about a `content_sha256` a later version wrote. A document without a content hash (`content_sha256`), or with one of an unknown method (`missing-content-hash`), makes it exit 1: add the hash with `adaptrace migrate <document>... --by human:<ID> --write` where the content is as recorded, or review the document and record it with `--reviewed`. [Migrate](adoption.en.md#migrate-a-bundle-made-with-an-earlier-version) a bundle made with an earlier version first. Until then, `validate` ends without checking it.

- `validate --strict` is available from v2.0.0
- This guide assumes that the bundle is `.adaptrace/` at the root of the repository and that the `adaptrace` command is installed. How to install it is in [the adoption guide](adoption.en.md#1-get-adaptrace-ready-to-use)
- With `--strict`, a `resource` or `sources` entry that points to a file outside the repository fails as `missing-resource` in CI and other environments. Keep the files that documents refer to in the repository
- In an existing bundle, run `adaptrace validate .adaptrace --strict` once first. While warnings remain, the hooks ask the agent to fix them every time. If you cannot fix them right away, drop `--strict` in the hooks and CI and use `adaptrace validate .adaptrace`. The hook of the Claude Code plugin cannot be changed, so until they are fixed, turn it off with `"ADAPTRACE_HOOK": "off"` in `env` of the settings

## 1. Instruct the agent

Add the following to `AGENTS.md` in your repository. For Claude Code, write it in `CLAUDE.md`, or import it from `CLAUDE.md` with `@AGENTS.md`.

```markdown
## Requirement and decision documents (Adaptrace)

- Requirements, decisions, tasks, risks and other documents are in `.adaptrace/` (an Adaptrace bundle)
- Do not write new documents as files directly. Use the MCP tool `propose_document` if it is available. Otherwise, check the content with `adaptrace new <path> --type <type> --title <title> --set key=value`, then create it with `--write`. Write the body to the bundle directory plus the document path with `.md.body` (example: `.adaptrace/tasks/x.md.body`) and pass it with `--body-file`; `new` removes that file once the document is written
- For existing documents, make a proposed update with the MCP tool `propose_update`. A person decides whether to apply it. Do not write the frontmatter by hand
- To change dependencies, use the MCP tool `propose_link`. Record a review with `propose_review`; the same write settles the review requests. If the review changed the meaning of the body, add `meaningChanged: true`. To record a change to the body that is not a review, use `propose_stamp`. Record the approval, rejection or deferral of a change request with `propose_decide`. Draft the finalizing of a decision or minutes with `propose_finalize`, and taking back a mistaken one with `propose_revoke`. A finalized body cannot change, so finalize only after the user has approved the content and what finalizing does. If they are not available, check the change with `adaptrace set`, `adaptrace link`, `adaptrace review`, `adaptrace stamp`, `adaptrace decide`, `adaptrace finalize` or `adaptrace revoke`, then run it with `--by` and `--write` after the user approves. Add `--meaning-changed` to `review` if the review changed the meaning of the body
- Change the body of an existing document without writing the file directly, too. Write the whole new body to a file named as the document's path plus `.body` (example: `.adaptrace/tasks/x.md.body`), and pass it to `adaptrace review` or `adaptrace stamp` with `--body-file`. Run without `--write`, it shows the diff of the body and the record. Run with `--write` after the user approves, it writes the body and the record at once and removes the `.body`
- After writing or editing a file in `.adaptrace/` directly, run `adaptrace validate .adaptrace --strict` and fix the problems it reports
- If you do not know the value of a recommended key (an owner, a date, participants and so on), ask the user instead of guessing it. If the user says there is none, write `null` for that key (such as `owner: null`)
- Write the progress of work in `work_state`, and the state of a decision in `decision_state`. Do not use `state`
- Do not change the body of a finalized document (an approved decision, minutes and so on). To change a decision, create a new one with `supersedes`. Check what can be done to a document with `adaptrace show <document>`
- Write the basis of requirements and decisions. Name documents in the bundle (such as hearing records) with `derived_from`, and material such as an RFP or a proposal with `sources`. If the user says there is none, write `derived_from: null`
```

With the MCP server registered, the agent can use `propose_document`. How to register it is in ["Use it from AI agents" in the adoption guide](adoption.en.md#use-it-from-ai-agents).

## 2. Check right after a file is written (hooks)

A hook runs a command automatically after the agent does something.
Here, after the agent writes a file in `.adaptrace/`, the hook runs `validate --strict` and tells the agent about any problems. The agent reads them and fixes the documents. It is told to ask the user for the values of recommended keys instead of guessing them.

The write itself is not blocked. Editing the body is a legitimate operation. Also, when a write is refused, an agent may get around it by writing with a shell command.

### The shared script

A script for Claude Code and Codex. Put it in your repository as `scripts/adaptrace-check.sh`. It uses [jq](https://jqlang.org/).

```sh
#!/bin/sh
# Run by an agent's hook after a tool call. Checks the bundle when the
# call wrote to .adaptrace/, and reports problems to the agent (exit 2).
if ! command -v jq >/dev/null; then
  echo 'adaptrace-check.sh needs jq; .adaptrace/ was not checked' >&2
  exit 1
fi
target=$(jq -r '.tool_input.file_path // .tool_input.command // empty')
case "$target" in
  *.adaptrace/* | *'.adaptrace\'*) ;;
  *) exit 0 ;;
esac
cd "$(git rev-parse --show-toplevel)" || exit 0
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
```

- The hook passes the tool's input as JSON on standard input. The script checks the bundle only when `.adaptrace/` appears in the path written to (`tool_input.file_path`) or in the command (`tool_input.command`). It does not check when `.adaptrace/` only appears in the content written to another file
- With exit code 2, the standard error output reaches the agent. Claude Code and Codex behave the same way here
- When `adaptrace` is not found, is an old version without `--strict`, or fails while running, the bundle is not the problem, so the agent is not told. The script exits 1 to let the user know. It tells a result by the summary on the last line (such as `0 errors, 1 warning in 6 files`)
- Paths written with the Windows separator (`\`) are covered too
- Including shell commands (`Bash`) also catches an agent that writes with `cat > .adaptrace/...`. A command that only reads `.adaptrace/` runs the check too, but nothing is reported when there are no problems
- A write whose command does not contain the text `.adaptrace/` is not checked, such as one after `cd .adaptrace`, or `adaptrace new --write`. `adaptrace new` does not write documents with errors. Commits and CI catch the rest
- Without `jq`, the script exits 1 to let the user know
- The problems may include ones that were there before. So the agent is told to fix only what it wrote and to tell the user about the rest. It is also told not to silence recommended-key warnings with `status: draft`, since documents with `status: draft` are not checked for them

### Claude Code

The Adaptrace plugin already has a hook for the same purpose ([README](../../README.en.md#adding-the-skills)), so nothing needs to be set. It differs from the script below: it compares the names and contents of the files in the project's `.adaptrace/` before and after the tool, and checks only when they changed. So it sees writes through shell commands, and leaves reads alone. It does not need `jq`. It gives the agent the basic rules every time, and the detailed advice for the problems found once a session. It is turned off with `ADAPTRACE_HOOK=off` in `env` of the settings. Without the plugin, add this to `.claude/settings.json` ([Hooks reference](https://code.claude.com/docs/en/hooks)).

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write|Edit|MultiEdit|Bash",
        "hooks": [
          {
            "type": "command",
            "command": "sh \"$CLAUDE_PROJECT_DIR\"/scripts/adaptrace-check.sh"
          }
        ]
      }
    ]
  }
}
```

### Codex

Add this to `.codex/hooks.json` ([Hooks](https://developers.openai.com/codex/hooks)).

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "^(apply_patch|Bash)$",
        "hooks": [
          {
            "type": "command",
            "command": "sh \"$(git rev-parse --show-toplevel)\"/scripts/adaptrace-check.sh",
            "timeout": 120,
            "statusMessage": "adaptrace validate"
          }
        ]
      }
    ]
  }
}
```

- Codex edits files with `apply_patch`. The matcher can also say `Edit` or `Write`. The patch text is in `tool_input.command` on standard input, and it includes the paths of the edited files
- The project's `.codex/hooks.json` is loaded only when the project is trusted. New and changed hooks do not run until you review and trust them with `/hooks`
- With exit code 2, Codex replaces the tool result with the standard error output and continues the agent

### Antigravity

Add this to `.agents/hooks.json` ([Hooks](https://antigravity.google/docs/hooks)). In Antigravity's documentation, the output of `PostToolUse` is only an empty JSON object (`{}`). It does not describe a way to pass a hook's result to the agent.
So after a tool that writes files (`PostToolUse`), only note that it wrote to `.adaptrace/`. When the agent is about to finish (`Stop`), check the bundle if there is such a note. When there are problems, keep the agent working with `decision: "continue"`, and tell it the problems in `reason`.

```json
{
  "adaptrace-validate": {
    "PostToolUse": [
      {
        "matcher": "write_to_file|replace_file_content|multi_replace_file_content",
        "hooks": [
          {
            "type": "command",
            "command": "sh scripts/adaptrace-stop.sh touched",
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "type": "command",
        "command": "sh scripts/adaptrace-stop.sh",
        "timeout": 120
      }
    ]
  }
}
```

`scripts/adaptrace-stop.sh`. It uses [jq](https://jqlang.org/).

```sh
#!/bin/sh
# Run by Antigravity's hooks. At Stop, when the turn wrote to .adaptrace/
# and the bundle has problems, keeps the agent working and tells it what to fix. Gives up after 3 tries, or when
# the same problems come back, so that the agent is not kept in a loop.
input=$(cat)
root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
cd "${root:-.}" || { echo '{}'; exit 0; }
state=.agents/.adaptrace-validate
# After a write tool (PostToolUse): note whether it wrote to .adaptrace/.
if [ "$1" = touched ]; then
  case "$(printf '%s' "$input" | jq -r '.toolCall.args.TargetFile // empty')" in
    *.adaptrace/* | *'.adaptrace\'*) mkdir -p "$state" && : > "$state/touched" ;;
  esac
  echo '{}'
  exit 0
fi
stop() {
  rm -rf "$state"
  echo '{"decision":"stop"}'
  exit 0
}
# Only when this turn wrote to .adaptrace/.
[ -f "$state/touched" ] || stop
out=$(adaptrace validate .adaptrace --strict 2>&1)
# A result is exit 1 with the summary line. Otherwise there are no
# problems (0), or adaptrace could not check.
[ "$?" -eq 1 ] || stop
summary='^[0-9]+ errors?, [0-9]+ warnings? in [0-9]+ files?$'
printf '%s\n' "$out" | tail -n 1 | grep -Eq "$summary" || stop
mkdir -p "$state"
count=$(cat "$state/count" 2>/dev/null || echo 0)
[ "$count" -ge 3 ] && stop
[ -f "$state/last" ] && [ "$(cat "$state/last")" = "$out" ] && stop
printf '%s' "$out" > "$state/last"
echo $((count + 1)) > "$state/count"
jq -n --arg out "$out" \
  '{decision: "continue", reason: ("adaptrace validate --strict found problems in .adaptrace/. Some may come from earlier work: fix only what you wrote, and tell the user about the rest. For a missing recommended key (missing-recommended), ask the user for the value instead of guessing it; do not add status: draft to silence it.\n" + $out)}'
```

- With any `decision` other than `continue`, the agent finishes
- When the turn did not write to `.adaptrace/`, nothing is checked, so that existing problems do not stop other work. Writes by shell commands are not noted, so commits and CI catch them
- After 3 tries, or when the same problems come back twice in a row, the script takes it that the agent cannot fix them and lets it finish. It deletes its record (`.agents/.adaptrace-validate/`) then, and when the problems are gone. Add this directory to `.gitignore`
- When `adaptrace` cannot check, the script does nothing and lets the agent finish
- This setup is put together from the documentation and has not been tried in Antigravity. There are also reports that `Stop` and `PostToolUse` hooks do not run in the IDE. In the CLI (`agy`), `/hooks` shows the hooks that were loaded
- The Antigravity CLI does not load the hooks in Gemini CLI's `settings.json` (`AfterTool`)

## 3. Check on commit and in CI

The last check. It also covers agents without hooks and documents that people edit directly.

### pre-commit

If you use [pre-commit](https://pre-commit.com/), add this to `.pre-commit-config.yaml`. It runs only when files in `.adaptrace/` are committed.

```yaml
repos:
  - repo: local
    hooks:
      - id: adaptrace-validate
        name: adaptrace validate --strict
        entry: adaptrace validate .adaptrace --strict
        language: system
        files: ^\.adaptrace/
        pass_filenames: false
```

### CI

An example for GitHub Actions. Replace `<version>` with the tag of the version you use.

```yaml
name: adaptrace
on: [pull_request]
jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
      - run: bun add -g github:yutaponium/Adaptrace#<version>
      - run: adaptrace validate .adaptrace --strict
```

With `--strict`, a document whose content (the body, `title`, a dependency key, `sources`) changed without a new `generated` (`stale-generated`) also fails. A document without a content hash (`content_sha256`) cannot be checked for missed updates, so it fails with `missing-content-hash`. Add the hash with `adaptrace migrate <document>... --by human:<ID> --write` where the content is as recorded, or review the document and record it with `--reviewed`. Up to v2.x, such documents were checked with the git history, which needed the whole history (`fetch-depth: 0`). From v3.0.0, `validate` needs no history.
