# Plot-agent-tool Design

**Spec**: `.specs/features/plot-agent-tool/spec.md`
**Status**: Draft

---

## Architecture Overview

Build the plot feature as a real cross-language agent vertical slice:

- The existing TypeScript chat Supervisor remains the only user-facing chat owner.
- The TypeScript backend registers a new `generate_plot` tool and calls a Python HTTP agent service.
- The Python service hosts Microsoft Agent Framework composition: a Coordinator/Supervisor agent with PlotAgent exposed as a tool.
- PlotAgent infers a structured `PlotSpec`; deterministic Python code parses data and renders PNG with `pandas` + `matplotlib`.
- Backend persists PNG bytes in PostgreSQL and streams a renderable `plot_image` tool result to the frontend.
- Frontend renders the image inline and restores it from persisted hidden tool-result markers after reload.

Microsoft docs used for design:

- Agent Framework supports Python via `pip install agent-framework` and provides agents, sessions, middleware, tools and workflows: https://learn.microsoft.com/en-us/agent-framework/overview/
- Microsoft distinguishes handoff from agent-as-tools; agent-as-tools keeps the primary agent responsible while specialist agents handle subtasks: https://learn.microsoft.com/en-us/agent-framework/workflows/orchestrations/handoff
- Agent Framework supports using an agent as a function tool via `as_tool`: https://learn.microsoft.com/en-us/agent-framework/agents/tools/
- Workflows are available when explicit graph routing is needed; this slice does not need a graph yet: https://learn.microsoft.com/en-us/agent-framework/workflows/workflows

```mermaid
sequenceDiagram
    participant U as User
    participant FE as React Chat
    participant BE as Fastify Supervisor
    participant PY as Python Agent Service
    participant PA as PlotAgent
    participant DB as PostgreSQL

    U->>FE: asks for plot + pasted/attached data
    FE->>BE: AG-UI chat stream request
    BE->>BE: Supervisor selects generate_plot
    BE->>PY: POST /agents/plot/run
    PY->>PA: delegate task via Microsoft Agent Framework
    PA->>PY: PlotSpec or structured error
    PY->>PY: parse data + render PNG
    PY-->>BE: plot result with PNG base64 + metadata
    BE->>DB: persist plot artifact bytes
    BE-->>FE: TOOL_CALL_RESULT plot_image envelope
    FE->>BE: authenticated image URL when rendering
    BE->>DB: load artifact
    BE-->>FE: image/png
```

---

## Code Reuse Analysis

### Existing Components To Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| Chat stream/tool loop | `backend/src/services/ai.service.ts` | Add routing guidance for `generate_plot`; reuse `executeTool` path. |
| Tool registry | `backend/src/tools/index.ts` | Register `generate_plot` beside current tools. |
| Tool result persistence marker | `frontend/src/components/chat/ChatWindow.tsx` | Reuse hidden `<!--LOGOS_TOOL_RESULT:...-->` marker flow for reload persistence. |
| Chat message renderer | `frontend/src/components/chat/ChatMessage.tsx` | Add `plotImage` prop and render component above Markdown. |
| Attachment repository | `backend/src/services/attachments.repository.ts` | Fetch eligible attachment summaries/content for Python request. |
| Upload processing | `backend/src/services/file-processing.service.ts` | Reuse extracted text from CSV/XLSX/JSON attachments where possible. |
| Database init pattern | `backend/src/database/db.ts` | Add `plot_artifacts` table and indexes with `CREATE TABLE IF NOT EXISTS`. |
| Authenticated file endpoint pattern | `backend/src/controllers/chat.controller.ts` | Add secure artifact fetch endpoint, similar attachment download. |
| Frontend API helper | `frontend/src/services/chat.service.ts` | Add plot types and authenticated image URL helper. |

### Integration Points

| System | Integration Method |
| --- | --- |
| TypeScript Supervisor | New OpenAI-compatible function tool `generate_plot`. |
| Python agents | HTTP request from backend to Python service with validated JSON envelope. |
| Microsoft Agent Framework | Python `ChatAgent`/agent-as-tool composition; exact imports verified during implementation against installed package. |
| PostgreSQL | New `plot_artifacts` table with `BYTEA` PNG content, metadata JSONB, ownership columns. |
| React chat | New `PlotImageCard` rendered from parsed persisted tool result. |

---

## Components

### Backend Plot Tool

- **Purpose**: Expose `generate_plot` to the existing Supervisor as a normal tool.
- **Location**: `backend/src/tools/generate-plot.tool.ts`
- **Interfaces**:
  - `generatePlotTool.execute(input, context): Promise<PlotToolResult>` - validates chat/user context, calls gateway, persists PNG, returns renderable envelope.
- **Dependencies**: `plot-agent.client.ts`, `plot-artifacts.repository.ts`, `zod`.
- **Reuses**: Existing tool registry and execution path.

### Backend Plot Agent Client

- **Purpose**: Call Python agent service over HTTP with timeout, request id and schema validation.
- **Location**: `backend/src/services/plot-agent.client.ts`
- **Interfaces**:
  - `runPlotAgent(request: PlotAgentRequest, signal?: AbortSignal): Promise<PlotAgentResponse>`
- **Dependencies**: `fetch`, env vars `PLOT_AGENT_BASE_URL`, `PLOT_AGENT_TIMEOUT_MS`.
- **Reuses**: Existing service style and structured error approach.

### Backend Plot Artifacts Repository

- **Purpose**: Persist and retrieve PNG artifacts owned by a chat/user.
- **Location**: `backend/src/services/plot-artifacts.repository.ts`
- **Interfaces**:
  - `persistPlotArtifact(input): Promise<PlotArtifactRecord>`
  - `getPlotArtifactForDisplay(chatId, userId, artifactId): Promise<PlotArtifactBlob | null>`
- **Dependencies**: `db`.
- **Reuses**: Attachment/generated artifact persistence patterns.

### Chat Controller Plot Endpoint

- **Purpose**: Serve persisted PNG inline to authenticated users.
- **Location**: `backend/src/controllers/chat.controller.ts`, `backend/src/routes/chat.routes.ts`
- **Interfaces**:
  - `GET /chats/:chatId/plot-artifacts/:artifactId/image`
- **Dependencies**: JWT auth, plot artifact repository.
- **Reuses**: `verifyAuth`, `sanitizeDownloadFilename` pattern.

### Python Agent Service

- **Purpose**: Host real Microsoft Agent Framework plot agent composition behind HTTP.
- **Location**: `agents/plot_service/`
- **Interfaces**:
  - `POST /agents/plot/run`
  - `GET /health`
- **Dependencies**: `agent-framework`, `fastapi`, `uvicorn`, `pydantic`, `pandas`, `matplotlib`, `python-dotenv`.
- **Reuses**: Project env style; no existing Python service to reuse.

### Python Plot Coordinator

- **Purpose**: Own MAF composition and call PlotAgent as specialist/tool.
- **Location**: `agents/plot_service/agents.py`
- **Interfaces**:
  - `run_plot_request(request: PlotRunRequest): PlotRunResponse`
- **Dependencies**: model client configuration, PlotAgent tool.
- **Reuses**: MAF agent-as-tool pattern from official docs.

### Python Data Loader

- **Purpose**: Convert prompt/attachment text into a `pandas.DataFrame`.
- **Location**: `agents/plot_service/data_loader.py`
- **Interfaces**:
  - `load_dataframe(request: PlotRunRequest): LoadedDataset`
- **Dependencies**: `pandas`, `io`, optional Excel parsing if bytes are later passed.
- **Reuses**: Backend extracted text to avoid sending raw binary in MVP.

### Python Plot Planner

- **Purpose**: Infer chart type, columns, labels and transforms into structured `PlotSpec`.
- **Location**: `agents/plot_service/plot_planner.py`
- **Interfaces**:
  - `plan_plot(dataset: LoadedDataset, request: PlotRunRequest): PlotSpec`
- **Dependencies**: PlotAgent LLM call plus deterministic fallback heuristics.
- **Reuses**: No existing code.

### Python Plot Renderer

- **Purpose**: Render `PlotSpec` + DataFrame into PNG bytes.
- **Location**: `agents/plot_service/plot_renderer.py`
- **Interfaces**:
  - `render_plot(dataframe: DataFrame, spec: PlotSpec): RenderedPlot`
- **Dependencies**: `matplotlib`, `pandas`.
- **Reuses**: None.

### Frontend Plot Types And Renderer

- **Purpose**: Parse plot tool result and render inline PNG card.
- **Location**: `frontend/src/services/chat.service.ts`, `frontend/src/components/chat/PlotImageCard.tsx`, `frontend/src/components/chat/PlotImageCard.css`
- **Interfaces**:
  - `PlotImageToolResult`
  - `getPlotArtifactImageUrl(chatId, artifactId)`
  - `<PlotImageCard plotImage={...} chatId={...} />`
- **Dependencies**: Existing auth token fetch behavior via image URL strategy.
- **Reuses**: Generated artifact card style density, existing tool-result parsing.

---

## Data Models

### Backend Tool Result

```typescript
type PlotToolResult =
  | {
      kind: 'plot_image';
      version: '1';
      status: 'ready';
      message: string;
      title: string;
      artifactId: string;
      image: {
        mimeType: 'image/png';
        width: number;
        height: number;
        sizeBytes: number;
        endpoint: string;
      };
      plot: {
        chartType: 'bar' | 'line' | 'scatter' | 'pie' | 'donut' | 'histogram';
        x?: string;
        y?: string;
        series?: string[];
        rationale?: string;
      };
      dataset?: {
        sourceType: 'message_text' | 'attachment' | 'conversation_context';
        attachmentId?: string;
        attachmentName?: string;
        rowCount?: number;
        columnCount?: number;
      };
    }
  | {
      kind: 'plot_image';
      version: '1';
      status: 'error';
      message: string;
      error: {
        code: 'NO_DATA' | 'AMBIGUOUS_DATA' | 'UNSUPPORTED_DATA' | 'PLOT_FAILED' | 'AGENT_UNAVAILABLE' | 'VALIDATION_FAILED';
        cause: string;
        recoverable: boolean;
        clarificationPrompt?: string;
      };
    };
```

### Python Agent Request

```python
class PlotRunRequest(BaseModel):
    request_id: str
    chat_id: str
    user_id: str
    locale: str = "pt-BR"
    prompt: str
    conversation_context: list[AgentMessage] = []
    attachments: list[PlotAttachmentContext] = []
    limits: PlotLimits
```

### Python Agent Response

```python
class PlotRunResponse(BaseModel):
    status: Literal["ready", "error"]
    message: str
    title: str | None = None
    png_base64: str | None = None
    mime_type: Literal["image/png"] | None = None
    width: int | None = None
    height: int | None = None
    size_bytes: int | None = None
    plot: PlotSpec | None = None
    dataset: DatasetSummary | None = None
    error: PlotError | None = None
```

### Database Table

```sql
CREATE TABLE IF NOT EXISTS plot_artifacts (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  tool_call_id TEXT,
  mime_type TEXT NOT NULL CHECK(mime_type = 'image/png'),
  file_name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  content BYTEA NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL
);
```

**Relationships**: `plot_artifacts.chat_id` and `user_id` enforce conversation ownership. Optional `message_id`/`tool_call_id` links artifact to final assistant/tool execution when available.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| No data in prompt/attachments | Python or backend returns `NO_DATA` recoverable error. | Assistant asks user to paste/upload data. |
| Multiple possible attachments | Return `AMBIGUOUS_DATA` with names. | Assistant asks which file to use. |
| Python service timeout | Backend maps to `AGENT_UNAVAILABLE`. | Assistant says plot service timed out and user can retry. |
| Invalid Python response | Backend rejects with `VALIDATION_FAILED`. | Assistant shows safe failure; logs include request id. |
| Renderer exception | Python returns `PLOT_FAILED` without stack trace. | Assistant asks for simpler chart/columns if recoverable. |
| Oversized PNG | Python retries lower DPI/size, then returns `PLOT_FAILED`. | User sees size/complexity explanation. |
| Unauthorized artifact fetch | Backend returns 401/404. | Frontend card shows image unavailable. |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Multiagent pattern | Agent-as-tool | Supervisor keeps chat control; PlotAgent performs specialist subtask. |
| Python HTTP framework | FastAPI + Uvicorn | Simple typed HTTP boundary; common with Pydantic. |
| Plot generation | Structured `PlotSpec` + deterministic `matplotlib` renderer | Safer and testable; avoids arbitrary code execution for MVP while preserving LLM planning. |
| Data handling | Backend sends extracted text and metadata, not raw DB credentials | Keeps Python service stateless and avoids direct DB access. |
| Persistence | Dedicated `plot_artifacts` table | Clear ownership, content-type limits and endpoint control; avoids overloading user attachments. |
| Image delivery | Authenticated backend endpoint | Works with private chats; avoids exposing base64 in persisted message content. |
| Frontend persistence | Existing hidden tool-result marker flow | Smallest change to preserve inline cards after reload. |
| Observability | Request id in backend + Python logs | Enough for cross-service debugging without full tracing setup. |

---

## Security And Limits

- Do not execute arbitrary Python code in MVP. PlotAgent returns structured JSON only.
- Treat user prompt and attachment contents as untrusted data.
- Configure default limits in backend/Python:
  - max prompt/attachment text sent to Python: 1 MB total
  - max rows rendered directly: 10,000
  - max PNG size: 2 MB
  - default figure size: 1200x800-ish at bounded DPI
  - backend timeout: 60 seconds
- Redact full dataset contents from logs.
- Only authenticated users can fetch plot artifact images from their own chats.

---

## Requirement Mapping

| Requirement | Design Coverage |
| --- | --- |
| PLOT-01 | `generate_plot` tool routing + Python service call. |
| PLOT-02 | Plot planner + deterministic renderer. |
| PLOT-03 | `plot_artifacts` persistence and image endpoint. |
| PLOT-04 | Attachment context included in backend request. |
| PLOT-05 | Structured error schema across Python/backend/frontend. |
| PLOT-06 | Plot planner chart-type inference. |
| PLOT-07 | HTTP gateway request/response envelope. |
| PLOT-08 | Request id logs and artifact association. |
| PLOT-09 | Documented reusable agent gateway pattern. |

---

## Open Implementation Checks

- Verify exact `agent-framework` Python APIs against installed package during implementation. Official docs show `ChatAgent`, `as_tool`, workflow support and package install, but local version may differ.
- Decide whether to use Azure Foundry, OpenAI-compatible provider, or existing project model config for Python service environment.
- Add `.env.example` entries after final env names settle.
