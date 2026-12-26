<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo/adaptrace-logo-dark.svg">
    <img src="docs/images/logo/adaptrace-logo-light.svg" alt="Adaptrace" width="360">
  </picture>
</h1>

[日本語](README.md) | English

**Decide with agility. Trace every change.**

Adaptrace is a tool for managing a project's requirements, decisions, tasks and risks, and the dependencies between them.
All data is stored as Markdown files that conform to the [Open Knowledge Format (OKF)](https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf).
People and AI agents read and write the same information.
The goal is to know right away which documents to review when something changes.

> **Status: v3.3.0**
> Every command under "Usage" below works. The data format and the commands change according to [Semantic Versioning](https://semver.org/). A change that breaks compatibility raises the major version.
> It is not published to npm. Install it from GitHub.
>
> The Japanese README is the original. This English version follows it (ADR-003). The specification and the guides have English versions too. The decision records (`.adaptrace/`) and the skills are in Japanese.

---

## Why Adaptrace

In agile development, decisions change quickly as requests change.
Traditional system development processes, on the other hand, are rigid. Contracts, requirements specifications, baselines and change control procedures assume that what was decided stays the same.

Until now, the gap between the two has been filled by people: system integrators and project managers adjusting things by hand.
Each time a decision changed, they found the documents it reached, asked for reviews and kept the records.
With AI agents, much of that work can now be delegated.
At the same time, customers expect value that is more advanced, more flexible and delivered faster.

When development contracts move from billing by the person-month to billing by outcome, a change of scope stops being revenue and becomes a cost.
What matters then is a way to learn the following quickly and cheaply:

- Which requirements, designs, tasks and tests does this change reach?
- What exactly needs to be reviewed?
- On what grounds do we accept the change, accept it for an extra fee, or decline it?

Adaptrace connects flexible decision-making (requests, agreements, decisions) with rigid development processes.
It records requirements and decisions as typed documents and the dependencies between them.
When a decision changes, you can trace right away which documents to review, and whether the review is done.

### How it relates to AI-driven development

With AI, specifications and code can now be written fast.
Spec-driven development (SDD) tools turn the specification of each feature into a design and tasks, and move the implementation forward.
Kiro and Spec Kit are examples.

Adaptrace covers what comes before that.
It records what was decided, why, when and with whom it was agreed.
When a decision or an agreement changes, it shows the requirements, specifications, tasks and baselines it affects, and tracks whether their review is done.
A specification file can be pointed to from a stand-in document in the bundle (see [the adoption guide](docs/guide/adoption.en.md#place-a-stand-in-document-that-points-to-the-original-file)).
Then, when a decision changes, that specification comes up for review too.

The records are plain Markdown and depend on no particular vendor or tool.
Even when the company you contract with or the AI tools you use change, the records of decisions and changes stay with you.

### Who it is for

It is meant mainly for:

- **The PMO on the ordering side**: people who want to check what several companies and AI tools produce, at the level of requirements, decisions and change requests, and who want to keep the grounds for changes of scope in their own hands
- **Project managers at system integrators working under fixed-price or outcome-based contracts**: people who must explain the impact and cost of a change to the customer and get their agreement, and who want to keep a record of how it went
- **Leads of development teams using SDD tools**: people who want to trace which specifications a change of a decision across features reaches

If you only want to generate code from specifications, an SDD tool is enough.
Adaptrace suits cases where decisions and changes are managed at the level of a project or a contract.

### Where the name comes from

"Adaptrace" is a coined word that combines adapt and trace.

- **adapt**: changing decisions flexibly as requests and circumstances change
- **trace**: keeping track of which requirements, designs, tasks and tests each change reached

It stands for what this tool does: you can change decisions in an agile way without breaking the change tracking that traditional development processes require.
The project was formerly named "Accordant". It was renamed before publication because a developer tool with the same name exists (ADR-036).

## Features

- **OKF native**: all data is Markdown with frontmatter. Frontmatter is the block of YAML fields at the top of a file. Nothing is locked into a particular service, and Git can track and review the changes.
- **Typed documents**: requirements, decisions, tasks, risks, milestones, change requests and more are told apart by `type`.
- **Directed dependencies**: keys such as `depends_on` and `satisfies` give each link between documents a direction and a meaning.
- **Impact analysis**: when a document changes, Adaptrace follows the documents that depend on it and lists the ones to review.
- **Staleness detection**: it finds documents older than what they depend on and marks them "needs review".
- **AI agent integration**: AI agents such as Claude Code read and write the documents through the CLI or MCP. The CLI is the command-line tool. MCP is a protocol that lets AI agents use external tools. Agents can judge the impact of a change and draft updates.
- **Backlog.md integration**: tasks use the same format as [Backlog.md](https://github.com/MrLesk/Backlog.md), and the two convert both ways.

## Data model

### Document types

| `type` | Content |
| --- | --- |
| `Requirement` | Requirements and customer requests |
| `Acceptance` | Acceptance criteria and definitions of done |
| `Decision` | Records of decisions (like ADRs) |
| `Task` | Work items |
| `Risk` | Risks and their responses |
| `Milestone` | Milestones |
| `Change Request` | Change requests |
| `Meeting` | Meeting minutes |
| `Communication` | A record of an exchange outside a meeting (email, phone, and so on) |

An ADR (architecture decision record) is a format for recording design decisions.
Types are not fixed: each project can add its own, following OKF's approach.

The progress of work (`in_progress` and so on) is written in `work_state`, and the state of a decision (`accepted` and so on) in `decision_state`.
`status` is used only for the OKF lifecycle (`draft` / `stable` / `deprecated`).
The last update is recorded in OKF 0.2's `generated: { by, at }`. `generated` moves forward only when the content changes, such as the body, the title or the dependencies.
The date and time a document was created, and the date and time anything in it last changed, are recorded in `created` and `modified`.
See [docs/spec/schema.en.md](docs/spec/schema.en.md) for details.

### Dependency keys

Dependencies are written as keys in a document's frontmatter. In the table, "the target document" is the document written as the key's value.

| Key | Meaning | How a change travels |
| --- | --- | --- |
| `depends_on` | This document depends on the target document | When the target document changes, review this document |
| `derived_from` | This document was derived from the target document | When the target document changes, review this document |
| `satisfies` | This document satisfies the target document (a requirement, for example) | When the target document changes, review this document |
| `blocks` | The target document cannot proceed until this document is done | When this document is late, the target document is affected |
| `supersedes` | This document replaces the target document | Once this document is finalized, the target document is no longer valid |
| `amends` | This document amends part of the target document | Once this document is finalized, the target document is read together with it |
| `changes` | This change request changes the target document | Not passed on (once approved, the target document gets the request in `derived_from`) |


The value is a list of document paths. Paths start with `/` (`/requirements/security-mfa.md`) and are called bundle-absolute paths.
A bundle is the folder that holds Adaptrace's documents.
Ordinary Markdown links in the body are treated as references, kept apart from dependencies.

### Order of work and deadlocks

Besides review, `depends_on` and `blocks` also express **the order of work**: which document waits for which. The two keys wait in opposite directions.

| What you write | Who waits |
| --- | --- |
| `depends_on: B` in A | A waits for B. A cannot proceed until B is done |
| `blocks: B` in A | B waits for A. B cannot proceed until A is done |

`adaptrace board` marks a waiting task with `waiting for`.

Documents that wait for each other are in a **deadlock**: neither piece of work can start.

```text
tasks/a.md: depends_on: /tasks/b.md   -> A waits for B
tasks/a.md: blocks: /tasks/b.md       -> B waits for A
```

`adaptrace validate` warns about a deadlock. It is a warning, not an error, because it can happen for a while in the middle of planning. To resolve it, remove one of the dependencies, or split the work so that part of it can start first.

### Example: a Task document

This is an example of `tasks/task-042-mfa-login.md` in the bundle. The task satisfies the requirement for multi-factor authentication, and depends on the decision that chose the authentication provider (ADR-012).

```markdown
---
type: Task
title: Add multi-factor authentication to the login screen
work_state: in_progress
owner: tanaka
due: 2026-12-15
created: { by: human:tanaka, at: 2026-10-20T10:00:00+09:00 }
modified: { by: human:tanaka, at: 2026-10-29T10:00:00+09:00 }
generated: { by: human:tanaka, at: 2026-10-29T10:00:00+09:00 }
satisfies:
  - /requirements/security-mfa.md
depends_on:
  - /decisions/adr-012-auth-provider.md
---

# Add multi-factor authentication to the login screen

Uses the authentication provider chosen in [ADR-012](../decisions/adr-012-auth-provider.md)
to satisfy [the requirement: multi-factor authentication](../requirements/security-mfa.md).
```

### Bundle layout of the example

This is the layout of a bundle that contains the Task document above. The bundle goes in `.adaptrace/` at the root of the project's repository, with a directory for each type.

```text
.adaptrace/
├── index.md                       # Table of contents (OKF reserved file)
├── log.md                         # Change log, newest first (OKF reserved file)
├── requirements/
│   ├── index.md
│   └── security-mfa.md            # Requirement: MFA (the example Task points to it with satisfies)
├── decisions/
│   ├── index.md
│   └── adr-012-auth-provider.md   # Decision: authentication provider (the example Task points to it with depends_on)
├── tasks/
│   ├── index.md
│   └── task-042-mfa-login.md      # The example Task document above
└── risks/
    ├── index.md
    └── risk-007-vendor-lockin.md  # Risk: lock-in to the authentication provider
```

## Installation

Adaptrace runs on [Bun](https://bun.sh/). Install Bun, then install Adaptrace directly from GitHub. It is not published on npm. Without Bun, use "Download an executable" below.

```bash
bun add -g github:yutaponium/Adaptrace#v3.3.0
adaptrace --version
```

This gives you the `adaptrace` command. To move to a newer version, change the tag after `#` and run the same command.

**Download an executable** (no Bun needed)

From [Releases](https://github.com/yutaponium/Adaptrace/releases), download the file for your platform (`adaptrace-<version>-<platform>.tar.gz`, or `.zip` for Windows). The platforms are `linux-x64`, `linux-arm64`, `darwin-arm64` (Apple silicon), `darwin-x64` (Intel Mac) and `windows-x64`. You can check the file with `SHA256SUMS` on the same page. The Linux builds use glibc, so they do not run on musl systems such as Alpine Linux.

Extracting it creates a folder with the same name. Put the `adaptrace` inside (`adaptrace.exe` on Windows) in a folder on your PATH.

```bash
tar -xzf adaptrace-v3.3.0-linux-x64.tar.gz
sudo mv adaptrace-v3.3.0-linux-x64/adaptrace /usr/local/bin/
adaptrace --version
```

The executables are not signed. On macOS, run `xattr -d com.apple.quarantine adaptrace-v3.3.0-darwin-arm64/adaptrace` before you move it, because a file downloaded with a browser does not open as it is. If Windows shows a warning, choose "More info" and run it.

You can also use a clone of the repository. In that case, read `adaptrace` in this README as `bun <your clone>/src/cli.ts`.

```bash
git clone https://github.com/yutaponium/Adaptrace.git ~/tools/adaptrace
cd ~/tools/adaptrace
git checkout v3.3.0
bun install
```

## Usage

Run the Adaptrace commands at the root of the repository of the project you want to manage. The documents go in `.adaptrace/` (the bundle) of that repository.

### Getting started

```bash
cd my-project

# Create the bundle (.adaptrace/). Existing files are never overwritten
adaptrace init

# Check OKF conformance and dependencies (frontmatter, broken targets, cycles and more)
adaptrace validate
```

How to bring in existing requirements and design documents is in [the adoption guide](docs/guide/adoption.en.md).

Bring a bundle made with an earlier version to the data format of the current version with `adaptrace migrate` before you use it. Until then, most commands only point you to the migration. The steps are in [Migrate a bundle made with an earlier version](docs/guide/adoption.en.md#migrate-a-bundle-made-with-an-earlier-version).

### Main commands

```bash
# Show what a change to a requirement reaches
adaptrace impact requirements/security-mfa.md

# Order them upstream first, so no document is reviewed twice
adaptrace impact requirements/security-mfa.md --order review

# Have an LLM judge whether each affected document needs a change, and draft updates (writes no files)
adaptrace assess requirements/security-mfa.md --llm "claude -p" --by human:sato

# Create a new document; shows missing recommended keys and dependencies that do not exist (--write creates it)
adaptrace new tasks/confirm-csv --type Task --title "Confirm the CSV export format" --set work_state=to_do --set owner=sato

# Draft a decision that replaces another. It takes effect when it is finalized (--write creates it)
adaptrace new decisions/adr-0002-ses --type Decision --title "Send mail with SES" --set supersedes=/decisions/adr-0001-sendgrid.md --by human:sato

# Finalize the draft. The old decision is no longer in effect; shows the documents to review (--write writes it)
adaptrace finalize decisions/adr-0002-ses.md --decision-state accepted --agreed-by yamada --by human:sato

# Take back a decision finalized by mistake. The old decision is in effect again (--write writes it)
adaptrace revoke decisions/adr-0002-ses.md --reason "Finalized before the agreement" --by human:sato

# Record what was decided about a change request (approved, rejected, deferred); earlier decisions stay (--write writes it)
adaptrace decide change-requests/cr-001-sms.md --decision-state approved --agreed-by yamada --by human:sato

# Show one document: its content, dependencies, phase, and what may be done to it
adaptrace show decisions/adr-0002-ses.md

# Change dependencies: the document a dependency is added to gets a review request (--write writes it)
adaptrace link tasks/sender.md --add depends_on=/decisions/adr-0002-ses.md --by human:sato

# Record that you reviewed a document, and settle its review requests; --meaning-changed if the review changed the meaning of the body (--write writes it)
adaptrace review tasks/sender.md --by human:sato

# Change frontmatter keys; dependency keys are changed with link (--write writes it)
adaptrace set tasks/sender.md --set work_state=done --by human:sato

# Record that you edited the body by hand, other than in a review (--write writes it)
adaptrace stamp requirements/security-mfa.md --by human:sato

# Draft decisions, tasks and risks from meeting minutes (--write creates the new files only)
adaptrace extract meetings/2026-10-01-kickoff.md --llm "claude -p"

# What a change request reaches (tasks, owners, work to redo, milestones at risk), with an LLM's effort estimate
adaptrace estimate requirements/security-mfa.md --request change-requests/cr-001-sms.md --llm "claude -p"

# How far the review for a change request has gone (fails in CI until all are reviewed; succeeds when no document points at the request yet)
adaptrace progress change-requests/cr-001-sms.md

# List documents older than what they depend on
adaptrace stale

# Suggest how to tidy the dependencies (dependencies on deprecated documents, redundant dependencies, orphans)
adaptrace health

# List files no document names (to notice a document not yet made to stand in for one; files not to manage go in unrecorded_exclude in adaptrace.yml)
adaptrace unrecorded

# Pairs of open change requests whose reach overlaps (material for discussing whether they conflict)
adaptrace conflicts

# For each requirement, what satisfies it and how far that work is. --milestone narrows to a milestone's scope and shows the work left
adaptrace coverage --milestone milestones/release.md

# Prepare a meeting about overlapping change requests (participants, agenda, a Meeting draft; with --llm, an invitation too)
adaptrace meeting change-requests/cr-001-sms.md change-requests/cr-002-email.md

# A table of risks (saved as CSV, it opens in Excel and the like)
adaptrace list --type Risk --columns work_state,probability,impact,owner --format markdown

# Bring the bundle to the data format of this version (--write writes)
adaptrace migrate

# Record that a person keeps one of the health suggestions (--write writes it)
adaptrace health --keep tasks/a.md:redundant-dependency=depends_on:/tasks/c.md --reason "To make the order explicit" --by human:sato

# Leave once a dependency written twice or more under the same key (--write writes it)
adaptrace link tasks/sender.md --dedupe depends_on=/decisions/adr-0002-ses.md --by human:sato

# Print the dependency graph as Mermaid
adaptrace graph --format mermaid

# Convert tasks to and from Backlog.md (--write writes)
adaptrace sync --backlog backlog --write

# Show tasks as a kanban board
adaptrace board

```

An LLM (large language model) is an AI that generates text.
`--llm` takes a command that calls an LLM.

Example output of `adaptrace impact`:

```text
requirements/security-mfa.md was updated 2026-10-29T10:00:00+09:00 (generated.at)

Direct (2)
  tasks/task-042-mfa-login.md  satisfies  updated 2026-10-20T09:00:00+09:00 (generated.at)  needs review
  acceptance/mfa-acceptance.md  derived_from  updated 2026-10-18T15:30:00+09:00 (generated.at)  needs review

Indirect (1)
  tasks/task-051-mfa-e2e-test.md  depends_on -> tasks/task-042-mfa-login.md  updated 2026-10-30T11:00:00+09:00 (generated.at)

2 documents to review
```

The last update comes from `generated.at`. Documents without `generated` cannot be compared, and `adaptrace validate` warns about them.
Documents older than the changed document are marked `needs review`.

How to bring Adaptrace into an existing repository is in [docs/guide/adoption.en.md](docs/guide/adoption.en.md).
How to use it for project management is in [docs/guide/project-management.en.md](docs/guide/project-management.en.md).
It covers estimating the impact of change requests, regular status checks, replacing decisions and more.
How to set things up when AI agents write documents is in [docs/guide/agents.en.md](docs/guide/agents.en.md).

### Commands that help with the work

The following commands help you create and edit documents. AI agents and the skills use them most. You can also use them by hand.

```bash
# At the start of work, check the version, the bundle, whether it is migrated, the time zone and today's date (writes nothing)
adaptrace info

# Print today's date (in the time zone of adaptrace.yml)
adaptrace today

# Write the time zone in adaptrace.yml (--write writes it)
adaptrace config --set timezone=Asia/Tokyo

# Write the body of an existing document to a .body file beside it
adaptrace body requirements/security-mfa.md --write

# Pass the edited .body file, and write the body and the record at once; review takes it too (--write writes it)
adaptrace stamp requirements/security-mfa.md --body-file .adaptrace/requirements/security-mfa.md.body --by human:sato

# Create a new document and record the SHA-256 of the file its resource names; the path is relative to the document (--write creates it)
adaptrace new baselines/schedule --type "Schedule Baseline" --title "Schedule baseline" --set resource=../../pm/schedule.mpp --files

# Add a line linking to the document to the index.md of its directory (--write writes it)
adaptrace index decisions/adr-0002-ses.md

# Add a line under today's heading in log.md (--write writes it)
adaptrace log --label Decision --message "Decided to send mail with SES"
```

## Adding the MCP server to a coding agent

The Adaptrace CLI also runs as an MCP server. MCP is a protocol that lets AI agents use external tools.
Once you register it with a coding agent, the agent can read the bundle, find the documents to review and draft updates.

- The agent finds the documents to review with `impact`, `progress` and `stale`
- It gets what changed upstream from `assess_context`, and a draft update from `propose_update`. Each draft comes with the problems the change would add and remove
- For a document it reviewed, it gets a draft record from `propose_review`
- It gets drafts for a new document from `propose_document`, a change of dependencies from `propose_link`, a record of a content change outside a review from `propose_stamp`, recording a decision about a change request from `propose_decide`, finalizing a decision or minutes from `propose_finalize`, taking a finalize back from `propose_revoke`, and migrating a document from `propose_migrate`
- The MCP server writes no files. A person, or the agent's own editing tools, applies the changes

For every agent, the command to register is `adaptrace mcp .adaptrace`. `.adaptrace` is the bundle's location from the project root. If you use a clone, replace `adaptrace` with `bun <your clone>/src/cli.ts`.

The ways to register below were checked in each agent's official documentation: Cursor as of November 2026, the others as of December 2026. Adaptrace has been tested only with Claude Code.

| Agent | How to register | Official documentation |
| --- | --- | --- |
| Claude Code | `claude mcp add` | [MCP](https://code.claude.com/docs/en/mcp) |
| OpenAI Codex CLI | `codex mcp add`, or `.codex/config.toml` | [MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) |
| Gemini CLI | `gemini mcp add` | [MCP servers](https://geminicli.com/docs/tools/mcp-server/) |
| Google Antigravity | `agy mcp add`, or `.agents/mcp_config.json` | [MCP](https://antigravity.google/docs/mcp) |
| GitHub Copilot CLI | `copilot mcp add` | [Adding MCP servers](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-mcp-servers) |
| Cursor | Edit `.cursor/mcp.json` | [MCP](https://cursor.com/docs/context/mcp) |

### Claude Code

Installing the Claude Code plugin (see "Adding the skills" below) also registers the MCP server. Then the following command is not needed. If you already registered it with the following command, remove it with `claude mcp remove adaptrace`, so that the tools are not listed twice.

```bash
claude mcp add adaptrace -- adaptrace mcp .adaptrace
```

By default, only you can use it, in this project. With `--scope project`, it is written to `.mcp.json` at the project root, so the team can share it.

### OpenAI Codex CLI

```bash
codex mcp add adaptrace -- adaptrace mcp .adaptrace
```

To write it in a configuration file, use `~/.codex/config.toml` (for yourself) or the project's `.codex/config.toml`.

```toml
[mcp_servers.adaptrace]
command = "adaptrace"
args = ["mcp", ".adaptrace"]
```

### Gemini CLI

```bash
gemini mcp add adaptrace adaptrace mcp .adaptrace
```

By default, it is written to the project's `.gemini/settings.json`. With `--scope user`, it is written to `~/.gemini/settings.json`.

The official Gemini CLI documentation says it was replaced by the Antigravity CLI on June 18, 2026. If you are starting now, register it as in "Google Antigravity" below.

### Google Antigravity

Add it with the `agy` CLI.

```bash
agy mcp add adaptrace -- adaptrace mcp .adaptrace
```

To write it in a settings file, use the project's `.agents/mcp_config.json` (or `~/.gemini/config/mcp_config.json` to use it in all projects). In `agy`, you can also manage it with `/mcp`.

```json
{
  "mcpServers": {
    "adaptrace": {
      "command": "adaptrace",
      "args": ["mcp", ".adaptrace"]
    }
  }
}
```

### GitHub Copilot CLI

```bash
copilot mcp add adaptrace -- adaptrace mcp .adaptrace
```

It is added to `~/.copilot/mcp-config.json`. To share it with the team, write it in the project's `.github/mcp.json`.

### Cursor

Write the same JSON as for Antigravity in the project's `.cursor/mcp.json` (or `~/.cursor/mcp.json` to use it in all projects).

## Adding the skills

Adaptrace has thirteen skills that teach an AI agent the steps of a task. The skills follow the open [Agent Skills](https://agentskills.io/) format.

> **The skills are tested only with Claude Code.** How they work with other agents has not been checked. The skills also contain instructions that assume Claude Code features (such as a tool that asks questions with choices). The skills are written in Japanese; English reference translations are in [docs/skills/](docs/skills/).

### Claude Code

You can install all the released skills together as a Claude Code plugin.

```text
/plugin marketplace add yutaponium/Adaptrace
/plugin install adaptrace@adaptrace
```

The skill names get the prefix `adaptrace:` (for example `/adaptrace:adaptrace-adopt`).

Besides the skills, the plugin has the following two ([ADR-060](.adaptrace/decisions/adr-060-plugin-mcp-hook.md)). Both need the `adaptrace` command installed, of the same version as the plugin or newer.

- **MCP server**: it uses `.adaptrace/` in the directory where Claude Code started as the bundle. In a project without a bundle, its tools say to make one with `adaptrace init`. To stop it, turn this server off in `/mcp`
- **Hook**: after a Claude Code tool changes a file in the project's `.adaptrace/`, it runs `adaptrace validate --strict`. When there are problems, it tells Claude Code to fix them. It compares the files before and after the tool, so a write through a shell command is seen too. But a change the user makes in an editor while the tool runs is also reported as Claude Code's, and writes by commands run in the background are not seen. It reads the bundle's files each time a tool that may write files (a shell command or an MCP tool) is called, so a bundle with many documents adds a little time. To stop it, set `"ADAPTRACE_HOOK": "off"` in `env` of the settings (such as `.claude/settings.json`). The details are in [the guide to having AI agents write documents](docs/guide/agents.en.md)

When the directory where Claude Code started has no `.adaptrace/`, the hook looks at `.adaptrace/` at the git root; the MCP server does not. If your bundle is somewhere else, or you start Claude Code in a subdirectory, turn the plugin's MCP server off and register it with `claude mcp add`.

Without the plugin, you can copy the directories in `skills/` to the project's `.claude/skills/` (or `~/.claude/skills/` to use them in all projects). The details are in [the adoption guide](docs/guide/adoption.en.md#have-claude-code-help-you-bring-in-files).

### Other coding agents

Copy the `skills/adaptrace-*` directories of a clone to where each agent reads skills. The locations below were checked in the official documentation: Cursor as of November 2026, the others as of December 2026. Many agents read the shared `.agents/skills/`.

| Agent | Project location | Personal location | Official documentation |
| --- | --- | --- | --- |
| OpenAI Codex CLI | `.agents/skills/` | `~/.agents/skills/` | [Skills](https://learn.chatgpt.com/docs/build-skills) |
| Gemini CLI | `.agents/skills/` or `.gemini/skills/` | `~/.agents/skills/` or `~/.gemini/skills/` | [Skills](https://geminicli.com/docs/cli/skills/) |
| Google Antigravity | `.agents/skills/` | `~/.gemini/config/skills/` or `~/.agents/skills/` | [Skills](https://antigravity.google/docs/skills) |
| GitHub Copilot CLI | `.agents/skills/`, `.github/skills/` or `.claude/skills/` | `~/.agents/skills/` or `~/.copilot/skills/` | [Adding skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills) |
| Cursor | `.agents/skills/` or `.cursor/skills/` | `~/.agents/skills/` or `~/.cursor/skills/` | [Skills](https://cursor.com/docs/context/skills) |

```bash
mkdir -p .agents/skills
cp -r ~/tools/adaptrace/skills/adaptrace-* .agents/skills/
```

Distribution as plugins or extensions for each agent will be considered later.

### List of skills

Every skill works in a conversation with you. It changes files only after you approve the diff.

| Work | Skill | English reference |
| --- | --- | --- |
| Bring existing files into the bundle and add dependencies. How to use it is in [the adoption guide](docs/guide/adoption.en.md#have-claude-code-help-you-bring-in-files) | `adaptrace-adopt` ([skills/adaptrace-adopt/](skills/adaptrace-adopt/SKILL.md)) | [adaptrace-adopt.en.md](docs/skills/adaptrace-adopt.en.md) |
| Take a request received by e-mail or chat as a change request | `adaptrace-change-request` ([skills/adaptrace-change-request/](skills/adaptrace-change-request/SKILL.md)) | [adaptrace-change-request.en.md](docs/skills/adaptrace-change-request.en.md) |
| Record the decision to approve, reject or defer change requests, and show the overlapping change requests and the next steps | `adaptrace-change-decision` ([skills/adaptrace-change-decision/](skills/adaptrace-change-decision/SKILL.md)) | [adaptrace-change-decision.en.md](docs/skills/adaptrace-change-decision.en.md) |
| Review the documents an approved change request reaches, upstream first | `adaptrace-review` ([skills/adaptrace-review/](skills/adaptrace-review/SKILL.md)) | [adaptrace-review.en.md](docs/skills/adaptrace-review.en.md) |
| Before a regular meeting, sum up the status and draft an agenda | `adaptrace-weekly` ([skills/adaptrace-weekly/](skills/adaptrace-weekly/SKILL.md)) | [adaptrace-weekly.en.md](docs/skills/adaptrace-weekly.en.md) |
| Create documents from meeting minutes, and record what was decided in existing ones | `adaptrace-minutes` ([skills/adaptrace-minutes/](skills/adaptrace-minutes/SKILL.md)) | [adaptrace-minutes.en.md](docs/skills/adaptrace-minutes.en.md) |
| Record an exchange with a customer, such as an email or a phone call, while it is fresh, and link the work and decisions that came from it to the record | `adaptrace-record` ([skills/adaptrace-record/](skills/adaptrace-record/SKILL.md)) | [adaptrace-record.en.md](docs/skills/adaptrace-record.en.md) |
| Replace a decision with a new one, or amend a part of it. Take back a mistaken finalize | `adaptrace-supersede` ([skills/adaptrace-supersede/](skills/adaptrace-supersede/SKILL.md)) | [adaptrace-supersede.en.md](docs/skills/adaptrace-supersede.en.md) |
| Before a milestone, show the work and requirements left and the change requests that touch it, and decide how to handle them | `adaptrace-milestone` ([skills/adaptrace-milestone/](skills/adaptrace-milestone/SKILL.md)) | [adaptrace-milestone.en.md](docs/skills/adaptrace-milestone.en.md) |
| Review the risks past their review date one at a time, and record the assessment, mitigation tasks and the next review date | `adaptrace-risk` ([skills/adaptrace-risk/](skills/adaptrace-risk/SKILL.md)) | [adaptrace-risk.en.md](docs/skills/adaptrace-risk.en.md) |
| Sync with Backlog.md, deciding with the user how to handle conflicts and other problems task by task before writing | `adaptrace-sync` ([skills/adaptrace-sync/](skills/adaptrace-sync/SKILL.md)) | [adaptrace-sync.en.md](docs/skills/adaptrace-sync.en.md) |
| Bring a bundle made with an earlier version to the data format of the current version, asking about what a person decides one by one before writing | `adaptrace-migrate` ([skills/adaptrace-migrate/](skills/adaptrace-migrate/SKILL.md)) | [adaptrace-migrate.en.md](docs/skills/adaptrace-migrate.en.md) |
| Check the health of the dependencies, and tidy dependencies on deprecated documents, redundant dependencies, orphans, deadlocks and more | `adaptrace-health` ([skills/adaptrace-health/](skills/adaptrace-health/SKILL.md)) | [adaptrace-health.en.md](docs/skills/adaptrace-health.en.md) |

## VS Code extension (preview)

`editors/vscode/` holds a preview of a VS Code extension ([ADR-125](.adaptrace/decisions/adr-125-vscode-extension.md)). When you save a file, it runs `adaptrace validate --strict` and `adaptrace stale` and shows the results in the Problems panel and the status bar. When a person edits a document in the editor, they see at once that the change needs a record (`review` or `stamp`). The extension rewrites a document only when a person approves it, in "Recording a change" below.

Documents to record or review get a color and a badge on their name, in the Explorer and on editor tabs. The letters differ from git's (`U`, `M` and so on). The status bar's tooltip shows the counts and the documents.

| Badge | The document | What to do |
| --- | --- | --- |
| `N` | No record of its content, as when added by hand (`missing-generated`) | Record it with `stamp` or `review` |
| `E` | Its content changed after its record (`stale-generated`) | Record it with `review` or `stamp` |
| `S` | Older than a dependency, or a recorded file changed (`stale`) | Review it, and record that with `review` |

When more than one applies, the badge of the upper row is shown. To change the colors, set `adaptrace.addedDocumentForeground`, `adaptrace.editedDocumentForeground` and `adaptrace.staleDocumentForeground` in `workbench.colorCustomizations`. The Problems panel shows the issue behind a badge as information. A document with other warnings or errors takes the Problems color instead, when VS Code's `problems.decorations.enabled` is on. Its badge is still shown, next to the count.

The Problems panel shows a short line for each issue. What to do about it is shown when you hover over the line in the editor.

In a bundle not migrated yet (one that needs `adaptrace migrate`) and the like, no document gets `N` or `E`: neither `stamp` nor `review` records anything then. The Problems panel shows what to do first, as a warning.

### Unrecorded files

The status bar shows how many files no document records, as `$(file) 3 unrecorded` (`adaptrace unrecorded`), and nothing at 0, unless some paths could not be read: then a warning shows, and the paths go to the output. Choosing it lists the files, and the one you choose is shown in the Explorer, not opened. The Problems panel does not show them, as they are no problem of a document.

What is looked in is what `adaptrace unrecorded` looks in by default: the bundle, or its parent, whichever holds `.git`. When the bundle is deeper, such as `docs/adaptrace/`, and its parent holds no `.git` either, only the bundle is looked in, and the output says so. The list is updated when files are created or removed there. A file outside the workspace folders has its path written to the output and is shown in the OS file manager; on a remote host other than WSL, only the output is shown. Files you do not manage can be left out with `unrecorded_exclude` in `adaptrace.yml`. When the list cannot be made, as when `adaptrace.yml` cannot be read, a warning is shown and the reason is written to the output. This too needs the CLI of v3.3.0 or later.

### Recording a change

A document marked `E` can be recorded from the editor ([ADR-130](.adaptrace/decisions/adr-130-record-quick-fix.md)). Choose the Quick Fix "Record the change" on the issue in the Problems panel, or from the light bulb in the editor.

A document marked `N`, added by hand, is recorded with the Quick Fix "Record the document". A document with no record cannot be recorded as a review, so there is nothing to choose: it is recorded as a change that is no review (`stamp`). Check the diff and choose "Record" to write it.

A document marked `E` is recorded as follows.

1. Choose what to record: a review that kept the meaning (`review`), a review that changed the meaning (`review --meaning-changed`), or a change that is no review (`stamp`). For a document whose frontmatter was edited, only a change that is no review can be chosen
2. For a document with review requests, choose the requests to settle. The others stay. If a dependency changed after the document's record, you are asked whether you reviewed against that change too
3. The diff of the record is shown, read-only. Check it and choose "Record" to write it

Set who records in `adaptrace.actor` (for example `human:sato`). When it is empty, nothing is recorded. Changes not saved are saved before the record. If the file changed after the diff was shown, nothing is written. When Adaptrace refuses the record, its reason is shown as it is, and the document stays as it was. This needs the CLI of Adaptrace v3.3.0 or later. With an older CLI, the Quick Fix is not shown.

It is not published on a marketplace yet. With the `adaptrace` command installed, build the package in the cloned repository and install it.

```bash
bun install
bun run package:vscode
code --install-extension editors/vscode/adaptrace-vscode-0.1.0.vsix
```

It has four settings.

| Setting | What it is | Default |
| --- | --- | --- |
| `adaptrace.command` | The `adaptrace` command to run: a command name or an absolute path. On Windows, an `.exe`. Only user settings can change it. In a window connected to WSL, write it in the remote settings ("Preferences: Open Remote Settings") | `adaptrace` |
| `adaptrace.bundle` | The bundle directory, relative to the workspace folder | Empty: `.adaptrace/` at the folder's root |
| `adaptrace.strict` | Whether `validate` runs with `--strict` | `true` |
| `adaptrace.actor` | Who records a change, passed to `--by` of `review` and `stamp`. Only user settings can change it | Empty: nothing is recorded |

It does not run in untrusted workspaces.

## Roadmap

1. **v0.1**: schema definition, OKF conformance checks, backlinks and the dependency graph
2. **v0.2**: impact analysis (`impact`) and staleness detection (`stale`)
3. **v0.3**: conversion to and from Backlog.md tasks, and a kanban view
4. **v0.4**: agent integration through an MCP server
5. **v0.5**: LLM judgment of impact (whether, and how much, a review is needed) and draft updates
6. **v0.6**: creating a bundle (`init`), and extracting decisions and tasks from meeting minutes
7. **v0.7**: support for estimating the cost of change requests
8. **v0.8**: change management support (review order and progress, review records, detecting changes to non-Markdown files, discussing overlapping change requests)
9. **v0.9**: AI agent skills for the work (bringing in existing files, taking change requests, reviewing, preparing regular meetings, taking in minutes)
10. **v1.0**: the remaining skills (replacing decisions, bundle health checks), the rename (from Accordant), and publishing the repository
11. **v1.1**: project management skills (recording change request decisions, judging milestones, reviewing risks, syncing with Backlog.md) and showing requirement coverage (`coverage`)
12. **v2.0**: record accuracy (detecting missed updates by content hashes, commands to change dependencies, record reviews and replace decisions), creating new documents (`new`), a skill to record communications, and the MCP server and hook in the plugin
13. **v3.0**: removing the Git checks (missed updates are found by the content hash `content_sha256` only), migrating a bundle (`migrate`) and one check before every write, commands to record reviews (`review`) and change frontmatter (`set`), the version of each dependency as last reviewed (`dependency_versions`), three commands to record (`review`, `stamp`, `migrate`), MCP tools that propose changes, and one rule for the time of a record
14. **v3.1**: writing the body and the record of an existing document at once (`--body-file`), checking for changes just before writing, the reasons for a refusal in JSON (`refused`), recording that a `health` suggestion is kept (`health --keep`), the start-of-work check (`info`), today's date (`today`) and the time zone in `adaptrace.yml` (`timezone`), writing to `log.md` (`log`), tidying duplicated dependencies (`link --dedupe`), and reorganizing the shared rules of the skills (`reference.md`)
15. **v3.2**: a command that writes the time zone in `adaptrace.yml` (`config`), writing out a body (`body`), adding links to an index (`index`), recording file hashes when creating a document (`new --files`), the mapping of Backlog.md statuses (`statuses` of `sync`), reading links with a CommonMark parser, and generating the shared parts of the skills with a shared "Preparation"
16. **v3.3**: a preview of the VS Code extension (showing what the checks find, badges on documents, a Quick Fix that records a change, and the count of unrecorded files), a short line and advice for `validate` issues (`summary`, `advice`) and the commands that record them (`records`), checking for changes just before a record (`--expect-sha256`), and the list of unrecorded files (`unrecorded`) with `unrecorded_exclude` in `adaptrace.yml`

Everything through v3.3 is implemented and released as v3.3.0. Up to v0.9.0, the project was released under the name Accordant.

## Non-goals

- Relying on a proprietary database or a cloud service. The data is always plain Markdown
- Fully replacing requirements management tools for regulated industries (such as DOORS or Jama Connect)
- Depending on a particular LLM or AI agent

## About OKF and Backlog.md

- Adaptrace is a community project that follows the OKF specification. It is not affiliated with Google or Google Cloud, and it is not an official implementation.
- The task management part uses the same format as [Backlog.md](https://github.com/MrLesk/Backlog.md), published under the MIT License. Adaptrace neither forks nor depends on it. If code is ever taken from it, Backlog.md's copyright notice and license will be kept in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Contributing

Ideas and discussion in Issues are welcome.
We would like to hear your views on topics such as:

- How to design document types and dependency keys
- How to make impact analysis more accurate
- The problems you face when managing changes in real projects

## License

[MIT License](LICENSE)

The name "Adaptrace" and its logo are not covered by the MIT License. The policy for using them is in [TRADEMARKS.en.md](TRADEMARKS.en.md).
