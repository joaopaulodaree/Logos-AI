# Plot-agent-tool Tasks

**Design**: `.specs/features/plot-agent-tool/design.md`
**Status**: In Progress

---

## Assumed Test Matrix

`.specs/codebase/TESTING.md` does not exist. Until codebase testing docs are created, use current package scripts:

| Layer | Required Tests | Gate |
| --- | --- | --- |
| Backend TypeScript | Node test runner where behavior is changed | `cd backend && npm test` |
| Frontend React | Vitest/component tests for new renderer | `cd frontend && npm test` |
| Python agent service | Pytest for contracts/planning/rendering | `cd agents/plot_service && pytest` |
| Full build | TypeScript build checks | `cd backend && npm run build`; `cd frontend && npm run build` |

Parallel-safe assumption: independent file/task edits can run in parallel, but final gates run sequentially.

---

## Execution Plan

### Phase 1: Contracts And Storage Foundation

```text
T1 -> T2 -> T3
```

### Phase 2: Independent Implementations

```text
T3 -> T4 -> T5 -> T6 ┐
              ├-> T7 ┼-> T9 -> T10
              └-> T8 ┘

T1 -> T11 -> T12 -> T13
T3 -> T14
T12 + T14 -> T15
```

### Phase 3: Integration And Verification

```text
T10 + T12 -> T17
T15 -> T16
T16 + T17 -> T18
```

---

## Task Breakdown

### T1: Define Shared Plot Contracts

**What**: Define TypeScript schemas/types for plot tool result, Python request envelope and Python response envelope.
**Where**: `backend/src/tools/generate-plot.schema.ts`
**Depends on**: None
**Reuses**: `backend/src/tools/generate-dashboard.schema.ts` schema style.
**Requirement**: PLOT-05, PLOT-07, PLOT-09

**Done when**:

- [x] Zod schemas cover success and error tool results.
- [x] Zod schemas cover Python request/response validation.
- [x] Exported TS types compile.
- [x] Unit tests cover valid success, valid error, invalid response.

**Tests**: backend unit
**Gate**: `cd backend && npm test`

---

### T2: Add Plot Artifact Database Schema

**What**: Add `plot_artifacts` table and indexes to database initialization.
**Where**: `backend/src/database/db.ts`
**Depends on**: T1
**Reuses**: Existing `generated_dashboard_artifacts` and `attachments` table patterns.
**Requirement**: PLOT-03

**Done when**:

- [x] Table matches design fields.
- [x] Ownership indexes exist for `(chat_id, user_id)`.
- [x] `message_id` and `tool_call_id` are nullable.
- [x] Existing database initialization still succeeds.

**Tests**: backend integration/light unit if available
**Gate**: `cd backend && npm test`

---

### T3: Create Plot Artifact Repository

**What**: Implement persistence/retrieval helper for PNG artifacts.
**Where**: `backend/src/services/plot-artifacts.repository.ts`
**Depends on**: T2
**Reuses**: `backend/src/services/attachments.repository.ts`
**Requirement**: PLOT-03, PLOT-08

**Done when**:

- [x] `persistPlotArtifact` inserts PNG bytes and metadata.
- [x] `getPlotArtifactForDisplay` enforces chat/user ownership.
- [x] Unit tests cover persist, fetch, missing artifact.
- [x] No unrelated artifact can be fetched by another user.

**Tests**: backend unit/integration
**Gate**: `cd backend && npm test`

---

### T4: Scaffold Python Plot Service

**What**: Create Python service package, dependency file, app entrypoint and health endpoint.
**Where**: `agents/plot_service/`
**Depends on**: T3
**Reuses**: Root README service conventions.
**Requirement**: PLOT-07, PLOT-08

**Done when**:

- [x] `agents/plot_service` has runnable FastAPI app.
- [x] `GET /health` returns ok.
- [x] Dependencies include `agent-framework`, `fastapi`, `uvicorn`, `pydantic`, `pandas`, `matplotlib`, `pytest`.
- [x] Basic pytest health/app test passes.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T5: Implement Python Pydantic Contracts

**What**: Define Python request/response/error/plot spec models matching backend schemas.
**Where**: `agents/plot_service/contracts.py`
**Depends on**: T4
**Reuses**: Design data models.
**Requirement**: PLOT-05, PLOT-07

**Done when**:

- [x] Pydantic models validate success and error envelopes.
- [x] Error codes match backend schema.
- [x] Tests cover contract examples.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T6: Implement Python Data Loader

**What**: Convert prompt and attachment extracted text into a `pandas.DataFrame`.
**Where**: `agents/plot_service/data_loader.py`
**Depends on**: T5
**Reuses**: Existing backend extracted text contract.
**Requirement**: PLOT-01, PLOT-04, PLOT-05

**Done when**:

- [x] Parses CSV, TSV, markdown table and JSON array from prompt.
- [x] Uses eligible attachment text when prompt references attachment.
- [x] Detects ambiguous multiple attachments.
- [x] Returns structured `NO_DATA`/`AMBIGUOUS_DATA` errors.
- [x] Tests cover pasted CSV, markdown table, JSON, attachment, ambiguity.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T7: Implement Python Plot Renderer

**What**: Render a `PlotSpec` and DataFrame to PNG bytes using `matplotlib`.
**Where**: `agents/plot_service/plot_renderer.py`
**Depends on**: T5
**Reuses**: Design chart type list.
**Requirement**: PLOT-02, PLOT-06

**Done when**:

- [x] Supports bar, line, scatter, pie/donut and histogram.
- [x] Emits valid PNG bytes with width, height, size.
- [x] Applies readable title/labels.
- [x] Enforces size limits or retries smaller output.
- [x] Tests verify PNG magic bytes for each chart family.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T8: Implement Python Plot Planner

**What**: Infer chart type, x/y/series, title and rationale from prompt/data.
**Where**: `agents/plot_service/plot_planner.py`
**Depends on**: T5
**Reuses**: Design inference rules.
**Requirement**: PLOT-02, PLOT-06

**Done when**:

- [x] Preserves explicitly requested chart type when data supports it.
- [x] Infers common chart type when prompt omits type.
- [x] Returns clarification error when required columns are ambiguous.
- [x] Keeps output as structured `PlotSpec`, not executable code.
- [x] Tests cover explicit bar, auto line, auto histogram, ambiguity.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T9: Wire Microsoft Agent Framework Composition

**What**: Create Python Coordinator/Supervisor agent that calls PlotAgent as a tool/specialist.
**Where**: `agents/plot_service/agents.py`
**Depends on**: T6, T7, T8
**Reuses**: Official MAF agent-as-tool pattern.
**Requirement**: PLOT-07, PLOT-09

**Done when**:

- [x] Real `agent-framework` objects are used.
- [x] PlotAgent receives bounded task context.
- [x] Coordinator returns structured `PlotRunResponse`.
- [x] Tests can mock model client/agent output.
- [x] Any API mismatch with installed MAF package is documented in code comments or task note.

**Tests**: Python unit
**Gate**: `cd agents/plot_service && pytest`

---

### T10: Implement Python Plot Run Endpoint

**What**: Expose `POST /agents/plot/run` that validates request, invokes agent composition and returns response.
**Where**: `agents/plot_service/app.py`
**Depends on**: T9
**Reuses**: FastAPI app from T4.
**Requirement**: PLOT-05, PLOT-07, PLOT-08

**Done when**:

- [x] Endpoint accepts backend request schema.
- [x] Success returns PNG base64 + metadata.
- [x] Recoverable failures return structured errors.
- [x] Logs request id, status, duration and error code.
- [x] Tests cover success, no data, service exception.

**Tests**: Python unit/integration
**Gate**: `cd agents/plot_service && pytest`

---

### T11: Implement Backend Python Agent Client

**What**: Add HTTP client for Python plot service with timeout, abort signal and response validation.
**Where**: `backend/src/services/plot-agent.client.ts`
**Depends on**: T1
**Reuses**: Existing backend service patterns.
**Requirement**: PLOT-05, PLOT-07, PLOT-08

**Done when**:

- [x] Reads `PLOT_AGENT_BASE_URL` and `PLOT_AGENT_TIMEOUT_MS`.
- [x] Sends request id.
- [x] Validates Python response with T1 schemas.
- [x] Maps timeout/network/invalid response to structured errors.
- [x] Tests mock success, error, timeout and malformed response.

**Tests**: backend unit
**Gate**: `cd backend && npm test`

---

### T12: Implement Backend Generate Plot Tool

**What**: Register `generate_plot` tool, collect chat/attachment context, call Python client and persist PNG.
**Where**: `backend/src/tools/generate-plot.tool.ts`, `backend/src/tools/index.ts`
**Depends on**: T3, T11
**Reuses**: Existing `generate_dashboard` tool routing/context pattern.
**Requirement**: PLOT-01, PLOT-03, PLOT-04, PLOT-05, PLOT-07

**Done when**:

- [x] Tool input schema exposes prompt/intent fields to Supervisor.
- [x] Tool fetches eligible attachment context for current chat/user.
- [x] Tool calls Python client and persists successful PNG.
- [x] Tool returns `plot_image` success/error envelope.
- [x] Tests cover pasted data, attachment context, Python error and missing chat context.

**Tests**: backend unit/integration
**Gate**: `cd backend && npm test`

---

### T13: Add Plot Routing Guidance

**What**: Update Supervisor tool-use instructions and forced routing heuristics for plot requests.
**Where**: `backend/src/services/ai.service.ts`
**Depends on**: T12
**Reuses**: Existing `generate_dashboard` guidance and `shouldForceGenerateDashboardTool` patterns.
**Requirement**: PLOT-01, PLOT-04, PLOT-05

**Done when**:

- [x] Guidance tells model to use `generate_plot` for single static PNG plot requests.
- [x] Dashboard guidance remains intact for dashboards/multiple artifacts.
- [x] Heuristic forces or strongly routes clear plot + data requests when needed.
- [x] Tests cover routing distinctions between plot and dashboard.

**Tests**: backend unit
**Gate**: `cd backend && npm test`

---

### T14: Add Backend Plot Image Endpoint

**What**: Serve persisted PNG through authenticated chat route.
**Where**: `backend/src/controllers/chat.controller.ts`, `backend/src/routes/chat.routes.ts`
**Depends on**: T3
**Reuses**: `downloadChatAttachment` authorization pattern.
**Requirement**: PLOT-03

**Done when**:

- [x] Adds `GET /chats/:chatId/plot-artifacts/:artifactId/image`.
- [x] Enforces JWT, chat ownership and artifact ownership.
- [x] Returns `Content-Type: image/png`.
- [x] Returns 404 for missing/foreign artifacts.
- [x] Tests cover authorized and unauthorized access.

**Tests**: backend integration
**Gate**: `cd backend && npm test`

---

### T15: Add Frontend Plot Types And Parser

**What**: Add `PlotImageToolResult`, parser, persisted tool result collection and API image URL helper.
**Where**: `frontend/src/services/chat.service.ts`, `frontend/src/components/chat/ChatWindow.tsx`
**Depends on**: T12, T14
**Reuses**: Existing generated dashboard/weather parser and marker flow.
**Requirement**: PLOT-03, PLOT-05

**Done when**:

- [x] `plot_image` tool result parses success and error payloads.
- [x] Parsed plot result persists in hidden marker.
- [x] Reloaded assistant messages restore plot result.
- [x] URL helper points at authenticated backend endpoint.
- [x] Tests cover parsing success and error payloads.

**Tests**: frontend unit
**Gate**: `cd frontend && npm test`

---

### T16: Add Frontend Plot Image Card

**What**: Render plot image inline in assistant message with title, metadata and error state.
**Where**: `frontend/src/components/chat/PlotImageCard.tsx`, `frontend/src/components/chat/PlotImageCard.css`, `frontend/src/components/chat/ChatMessage.tsx`
**Depends on**: T15
**Reuses**: Existing card styling from generated artifacts.
**Requirement**: PLOT-03, PLOT-05

**Done when**:

- [x] Success card displays PNG inline.
- [x] Error card displays safe message and clarification prompt.
- [x] Image has stable responsive dimensions and alt text.
- [x] Chat waiting state accounts for plot result.
- [x] Component tests cover success and error rendering.

**Tests**: frontend component
**Gate**: `cd frontend && npm test`

---

### T17: Add Dev Docs And Environment Wiring

**What**: Document how to run Python agent service and add env examples.
**Where**: `README.md`, `backend/.env.example`, `agents/plot_service/.env.example`
**Depends on**: T10, T12
**Reuses**: Existing README local execution style.
**Requirement**: PLOT-07, PLOT-09

**Done when**:

- [x] README lists Python prerequisites and service command.
- [x] Backend env documents `PLOT_AGENT_BASE_URL` and timeout.
- [x] Python env documents provider keys/model config.
- [x] Docker-compose note added if service remains manual for MVP.

**Tests**: none
**Gate**: Review docs manually

---

### T18: End-to-end Verification

**What**: Verify full user flow across frontend, backend, Python service and database.
**Where**: Cross-repo manual/automated validation.
**Depends on**: T16, T17
**Reuses**: Existing chat flow and upload flow.
**Requirement**: PLOT-01 through PLOT-09

**Done when**:

- [x] Pasted CSV -> plot PNG inline.
- [x] Uploaded CSV -> plot PNG inline.
- [x] Reload chat -> same PNG appears.
- [x] Missing data -> clarification error appears.
- [x] Backend tests pass.
- [x] Frontend tests/build pass.
- [x] Python tests pass.
- [x] Logs show shared request id for one success and one failure.

**Tests**: full validation
**Gate**: `cd backend && npm test && npm run build`; `cd frontend && npm test && npm run build`; `cd agents/plot_service && pytest`

---

## Parallel Execution Map

```text
Sequential foundation:
  T1 -> T2 -> T3

After T3:
  Python lane:
    T4 -> T5 -> (T6, T7, T8 can be parallel if split) -> T9 -> T10

  Backend lane:
    T11 -> T12 -> T13
    T14 can run after T3 and before T15

  Frontend lane:
    T15 after T12+T14
    T16 after T15

Final:
  T10+T12 complete, then T17
  T16+T17 complete, then T18
```

---

## Diagram-Definition Cross-Check

| Task | Depends on | Diagram Match |
| --- | --- | --- |
| T1 | None | OK |
| T2 | T1 | OK |
| T3 | T2 | OK |
| T4 | T3 | OK |
| T5 | T4 | OK |
| T6 | T5 | OK |
| T7 | T5 | OK |
| T8 | T5 | OK |
| T9 | T6, T7, T8 | OK |
| T10 | T9 | OK |
| T11 | T1 | OK |
| T12 | T3, T11 | OK |
| T13 | T12 | OK |
| T14 | T3 | OK |
| T15 | T12, T14 | OK |
| T16 | T15 | OK |
| T17 | T10, T12 | OK |
| T18 | T16, T17 | OK |

---

## Test Co-location Validation

| Task | Code Layer | Test In Same Task | Gate |
| --- | --- | --- | --- |
| T1 | Backend schema | Yes | `npm test` |
| T2 | Backend DB init | Yes if DB harness exists, otherwise covered by T3/T14 integration | `npm test` |
| T3 | Backend repository | Yes | `npm test` |
| T4 | Python service scaffold | Yes | `pytest` |
| T5 | Python contracts | Yes | `pytest` |
| T6 | Python data loader | Yes | `pytest` |
| T7 | Python renderer | Yes | `pytest` |
| T8 | Python planner | Yes | `pytest` |
| T9 | Python MAF composition | Yes | `pytest` |
| T10 | Python HTTP endpoint | Yes | `pytest` |
| T11 | Backend HTTP client | Yes | `npm test` |
| T12 | Backend tool | Yes | `npm test` |
| T13 | Backend routing | Yes | `npm test` |
| T14 | Backend endpoint | Yes | `npm test` |
| T15 | Frontend parser | Yes | `npm test` |
| T16 | Frontend component | Yes | `npm test` |
| T17 | Docs/env | No code test | manual review |
| T18 | Integration | Validation task | full gates |

---

## Tools Before Execution

Before implementation, confirm whether to use only built-in filesystem/shell tools or allow sub-agents for parallel tasks. Available skills in this session include `tlc-spec-driven`, `caveman:caveman`, `openai-docs`, `skill-creator`, `skill-installer`, `plugin-creator`, `technical-design-doc-creator`.
