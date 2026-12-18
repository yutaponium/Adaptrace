# Implementation Plan: [FEATURE]

**Branch**: `[###-feature-name]` | **Date**: [DATE] | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: [e.g., Python 3.11, Swift 5.9, Rust 1.75 or NEEDS CLARIFICATION]

**Primary Dependencies**: [e.g., FastAPI, UIKit, LLVM or NEEDS CLARIFICATION]

**Storage**: [if applicable, e.g., PostgreSQL, CoreData, files or N/A]

**Testing**: [e.g., pytest, XCTest, cargo test or NEEDS CLARIFICATION]

**Target Platform**: [e.g., Linux server, iOS 15+, WASM or NEEDS CLARIFICATION]

**Project Type**: [e.g., library/cli/web-service/mobile-app/compiler/desktop-app or NEEDS CLARIFICATION]

**Performance Goals**: [domain-specific, e.g., 1000 req/s, 10k lines/sec, 60 fps or NEEDS CLARIFICATION]

**Constraints**: [domain-specific, e.g., <200ms p95, <100MB memory, offline-capable or NEEDS CLARIFICATION]

**Scale/Scope**: [domain-specific, e.g., 10k users, 1M LOC, 50 screens or NEEDS CLARIFICATION]

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

[Gates determined based on constitution file]

## Existing Rules Check

*GATE (Adaptrace, ADR-131): Must pass before Phase 1 design. Re-check after Phase 1 design.*

<!--
  Adaptrace override. In research.md, under a section "Existing Rules", make from the
  code (not from memory) and from the ADRs:

  1. For each CLI command or MCP tool the feature runs: every refusal it can give
     (the refusal codes of src/checks/refusal.ts, REFUSAL_CODES, and the usage errors), each
     with the condition and what the feature does about it: avoid offering that
     choice, ask the person, or show the refusal. "Show the refusal" only when the
     feature cannot know the condition beforehand.
  2. Every ADR and section of docs/spec/schema.md the feature touches, each with the
     rule it sets. Each rule must appear in spec.md's Existing Rules (ER-###).
  3. What may change between two runs the feature makes (a preview and its write, a
     check and an action): the files, the documents' records, the dependencies.

  The gate fails while any refusal or rule has no decision.
-->

- [ ] Refusals of every command run are listed, each with a decision (research.md "Existing Rules")
- [ ] The ADRs and docs/spec/schema.md sections touched are listed, and each rule is in spec.md (ER-###)
- [ ] What may change between two runs is listed, each with how it is detected

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)
<!--
  Adaptrace override (ADR-132, constitution VII): for each new or moved file
  in src/, name its layer: core/, checks/, records/, analysis/, backlog/,
  llm/, output.ts or features.ts, cli/ or mcp/. A file imports only its own
  layer or a lower one. When a lower layer needs a function of a higher one,
  plan to move the function down. bun run lint (scripts/check-deps.ts)
  checks it.
-->

**Layers**: [each new or moved file in src/, with its layer]

<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
# [REMOVE IF UNUSED] Option 1: Single project (DEFAULT)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [REMOVE IF UNUSED] Option 2: Web application (when "frontend" + "backend" detected)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [REMOVE IF UNUSED] Option 3: Mobile + API (when "iOS/Android" detected)
api/
└── [same as backend above]

ios/ or android/
└── [platform-specific structure: feature modules, UI flows, platform tests]
```

**Structure Decision**: [Document the selected structure and reference the real
directories captured above]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
