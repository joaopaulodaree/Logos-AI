# Plot-agent-tool Specification

## Problem Statement

Logos AI currently uses a central TypeScript agent that calls all tools directly. The project needs a first real vertical slice for the planned multiagent migration: a Python Microsoft Agent Framework specialist that receives user chart intent and data, produces a PNG plot, and returns it to the Supervisor so the final chat can show the image inline.

This feature proves cross-language agent delegation, artifact persistence and inline rendering without migrating every existing tool.

## Goals

- [ ] Generate one valid PNG plot from user-provided text or attached data.
- [ ] Use a real Python Microsoft Agent Framework agent service for plot generation.
- [ ] Keep the TypeScript Supervisor/backend responsible for chat streaming, final assistant text and frontend delivery.
- [ ] Persist the generated PNG in the authenticated user's conversation data.
- [ ] Render the PNG inline in chat immediately and after reload.
- [ ] Return structured, user-actionable errors when plot generation cannot proceed.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Migrating every existing Mastra/TypeScript tool | This feature is the first proof slice only. |
| Multi-image dashboards | PlotAgent returns one PNG plot per call. |
| Interactive chart editing | PNG is static for MVP. |
| External object storage | User requested conversation database storage for now. |
| Full handoff conversation ownership by PlotAgent | Supervisor must remain final chat owner for this slice. |
| Arbitrary non-chart image generation | Scope is data visualization plots only. |

---

## User Stories

### P1: Generate Inline PNG Plot From Pasted Data MVP

**User Story:** As a chat user, I want to paste tabular data and ask for a chart so that I can see a generated PNG plot directly in the conversation.

**Why P1:** This is the smallest complete proof of the multiagent plot workflow.

**Acceptance Criteria:**

1. WHEN the latest user message contains analyzable tabular data and asks for a plot THEN system SHALL route the request through the Python PlotAgent.
2. WHEN PlotAgent receives valid data and chart intent THEN it SHALL generate a PNG image with title, axes/labels and readable styling.
3. WHEN PlotAgent completes successfully THEN backend SHALL persist the PNG as conversation-owned data for the authenticated user.
4. WHEN the assistant response is shown THEN frontend SHALL display the PNG inline inside the chat message.
5. WHEN the user reloads or reopens the chat THEN frontend SHALL display the same PNG inline from persisted conversation data.

**Independent Test:** Paste a small CSV into chat, ask "gere um grafico de barras", receive an assistant message with inline PNG, reload page, verify image remains visible.

---

### P1: Generate Inline PNG Plot From Attached Data MVP

**User Story:** As a chat user, I want to upload a tabular file and ask for a plot so that I do not need to paste large datasets into the prompt.

**Why P1:** User explicitly stated that data may come from attached files.

**Acceptance Criteria:**

1. WHEN the user uploads a supported tabular attachment and asks for a plot THEN system SHALL include eligible attachment context in the PlotAgent request.
2. WHEN multiple eligible attachments exist and the prompt clearly identifies one THEN system SHALL use that attachment.
3. WHEN multiple eligible attachments exist and the target is ambiguous THEN system SHALL return a structured clarification error instead of guessing.
4. WHEN an attachment has processing status `error` or `unsupported` THEN system SHALL exclude it and explain the issue if no usable data remains.

**Independent Test:** Upload a CSV, ask for a line chart from it, verify PNG appears inline and is persisted.

---

### P1: Structured Failure And Clarification

**User Story:** As a chat user, I want clear feedback when my plot request is missing data or too ambiguous so that I know how to fix it.

**Why P1:** Plot generation depends on data quality and chart intent; silent failure or generic errors break trust.

**Acceptance Criteria:**

1. WHEN no analyzable data exists in prompt or eligible attachments THEN system SHALL return a structured error with code, cause and clarification prompt.
2. WHEN data exists but chart type/columns cannot be inferred safely THEN system SHALL return a structured error with suggested next question.
3. WHEN PlotAgent fails internally THEN backend SHALL surface a safe user-facing message and log technical details server-side.
4. WHEN the error is recoverable THEN Supervisor SHALL ask the user for the minimum missing information in the user's language.

**Independent Test:** Ask "faça um gráfico" with no data and verify assistant asks for data/columns instead of producing a broken image.

---

### P2: Auto-detect Common Plot Types

**User Story:** As a chat user, I want the system to infer a suitable plot type when I do not specify one so that I can ask naturally.

**Why P2:** Required for good UX, but implementation can start with conservative inference.

**Acceptance Criteria:**

1. WHEN the prompt specifies a common plot type THEN PlotAgent SHALL preserve it when data supports it.
2. WHEN the prompt does not specify type THEN PlotAgent SHALL choose among bar, line, scatter, pie/donut or histogram using data shape and user intent.
3. WHEN selected plot type is unsupported by available data THEN PlotAgent SHALL choose a safer type or return a clarification error.
4. WHEN PlotAgent chooses automatically THEN response metadata SHALL include selected plot type and rationale.

**Independent Test:** Provide monthly sales data and ask "visualize isso"; verify PlotAgent chooses line or bar with rationale in metadata.

---

### P2: Supervisor-compatible Agent Gateway

**User Story:** As a developer, I want the TypeScript backend to call PlotAgent through a reusable gateway contract so that future specialist agents can follow the same pattern.

**Why P2:** User wants architecture faithful to future migration of all tools.

**Acceptance Criteria:**

1. WHEN Supervisor decides to use plot generation THEN backend SHALL call a Python HTTP endpoint with chatId, userId, message text, attachment references/context and locale.
2. WHEN Python service returns success THEN backend SHALL validate the response schema before persisting or streaming it.
3. WHEN Python service returns error THEN backend SHALL normalize it into the shared structured error shape.
4. WHEN Python service is unavailable or times out THEN backend SHALL return a recoverable structured error.

**Independent Test:** Mock Python HTTP success/error/timeout and verify backend produces stable tool results.

---

### P2: Basic Observability

**User Story:** As a developer, I want logs and trace identifiers around plot generation so that cross-service failures can be diagnosed.

**Why P2:** HTTP + generated code + Python plotting adds failure modes not present in local TypeScript tools.

**Acceptance Criteria:**

1. WHEN backend calls Python PlotAgent THEN it SHALL include a request id.
2. WHEN Python service handles a request THEN it SHALL log request id, chart outcome, duration and error code if any.
3. WHEN backend persists a PNG THEN it SHALL record artifact id and message/tool call association.
4. WHEN errors occur THEN logs SHALL not include full sensitive file contents by default.

**Independent Test:** Trigger success and failure, verify correlated request id appears in backend and Python logs.

---

### P3: Future Agent Migration Reuse

**User Story:** As a developer, I want plot-agent contracts documented so that other tools can later migrate to specialized agents with less redesign.

**Why P3:** Valuable after the plot slice works, but not required for first demo.

**Acceptance Criteria:**

1. WHEN plot-agent design is complete THEN it SHALL document request/response envelopes and error shape.
2. WHEN future agents are added THEN they SHOULD reuse the same gateway conventions.

---

## Edge Cases

- WHEN prompt language is Portuguese THEN plot labels, title and clarification text SHALL be Portuguese unless source data labels are already in another language.
- WHEN prompt language is English THEN plot labels, title and clarification text SHALL be English unless source data labels are already in another language.
- WHEN data has more rows than safe rendering limits THEN PlotAgent SHALL sample, aggregate or return a structured limit error with explanation.
- WHEN PNG exceeds configured size limit THEN PlotAgent SHALL reduce resolution/quality or return structured error.
- WHEN generated Python plotting code fails THEN PlotAgent SHALL capture the exception, avoid leaking stack traces to user, and return recoverable error metadata.
- WHEN malicious or unrelated code appears in user data THEN PlotAgent SHALL treat it as data, not trusted instructions.
- WHEN attachments include image files only THEN PlotAgent SHALL not infer tabular data from them for MVP.
- WHEN chat/message/user ids are missing THEN backend SHALL reject the agent call before invoking Python service.
- WHEN persisted artifact no longer exists THEN frontend SHALL show a compact error state in place of the image.
- WHEN user regenerates or edits latest user message THEN regenerated plot SHALL be associated with the new assistant message, not overwrite unrelated prior artifacts.

---

## Proposed Architecture Decisions For Design

These are spec-level decisions from user answers and codebase analysis. Detailed design still requires approval.

- Pattern: `agent-as-tool`, not full handoff, for first slice. Microsoft docs distinguish this as primary agent delegating subtasks and receiving control back.
- Boundary: TypeScript backend calls Python agent service over HTTP.
- Python service: expose `/agents/plot/run` or equivalent endpoint wrapping Microsoft Agent Framework Supervisor/PlotAgent composition.
- Plot library: prefer Python `matplotlib` + `pandas` for MVP because it reliably emits static PNG server-side and handles common tabular data.
- Persistence: create dedicated plot artifact persistence or compatible attachment/artifact table storing PNG `BYTEA`, metadata and authenticated fetch endpoint.
- Frontend: add a renderable `plot_image` tool result type similar to existing persisted tool-result markers used by generated dashboard.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| PLOT-01 | P1: Generate Inline PNG Plot From Pasted Data | Tasks | In Tasks |
| PLOT-02 | P1: Generate Inline PNG Plot From Pasted Data | Tasks | In Tasks |
| PLOT-03 | P1: Generate Inline PNG Plot From Pasted Data | Tasks | In Tasks |
| PLOT-04 | P1: Generate Inline PNG Plot From Attached Data | Tasks | In Tasks |
| PLOT-05 | P1: Structured Failure And Clarification | Tasks | In Tasks |
| PLOT-06 | P2: Auto-detect Common Plot Types | Tasks | In Tasks |
| PLOT-07 | P2: Supervisor-compatible Agent Gateway | Tasks | In Tasks |
| PLOT-08 | P2: Basic Observability | Tasks | In Tasks |
| PLOT-09 | P3: Future Agent Migration Reuse | Tasks | In Tasks |

**Coverage:** 9 total, 9 mapped to tasks, 0 unmapped.

---

## Success Criteria

- [ ] User can generate a plot PNG from pasted CSV/JSON/markdown table data.
- [ ] User can generate a plot PNG from an attached supported tabular file.
- [ ] PNG appears inline immediately in the assistant message.
- [ ] PNG remains visible after chat reload.
- [ ] Missing/ambiguous data returns structured error and clarification prompt.
- [ ] Backend and Python service exchange validated HTTP schemas.
- [ ] Implementation uses real Microsoft Agent Framework Python agent composition.
- [ ] Test suite covers backend gateway, Python plot generation, persistence, frontend rendering, and at least one end-to-end happy path.

## Open Questions For Design Phase

- Exact Python service package layout and process manager.
- Exact Microsoft Agent Framework provider configuration for local development.
- Final image URL strategy: authenticated endpoint vs signed/opaque URL.
- Maximum dataset rows, columns and PNG size for MVP.
