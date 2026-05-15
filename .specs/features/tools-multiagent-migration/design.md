# Tools-multiagent-migration Design

**Spec**: `.specs/features/tools-multiagent-migration/spec.md`
**Status**: Draft

## Current Tool Inventory

- Migrate to specialist agents:
  - `get_weather`
  - `browser_tool`
  - `image_search`
  - `web_search`
  - `web_extract`
- Already in agent pattern: `generate_plot`
- Deferred: `generate_dashboard`, all Metabase tools (`search_metabase`, `list_databases`, `list_dashboards`, `list_cards`, `get_dashboard`, `get_card`, `preview_metabase_query`)

## Multiagent Target Architecture

1. TypeScript Supervisor remains chat owner.
2. Supervisor calls one Agent Gateway (`backend/src/services/agent-gateway/*`).
3. Gateway routes to Python specialist services via stable envelope.
4. Specialists can call each other through orchestration layer, not direct hardcoded HTTP.
5. Result returns as structured tool artifact/event to Supervisor.

## Agent-to-Agent Communication

Primary decision:
- Use Microsoft Agent Framework workflow/orchestration for inter-agent delegation in-process.
- Keep HTTP between TypeScript backend and Python agent runtime boundary.
- Avoid direct specialist-to-specialist HTTP fanout as default.

Why:
- Reduz acoplamento entre endpoints específicos.
- Permite governança de timeout, retry e tracing em um ponto.
- Facilita cenários de handoff e subagentes sem mudar o contrato do backend.

Pattern for examples:
- `image-search` can request complementary `web-search` via workflow node/tool delegation.

## Incremental Migration Plan (Execution-Ready)

1. Wave 1: `web_search` + `web_extract`
2. Wave 2: `image_search` delegating to `web_search` specialist when needed
3. Wave 3: `browser_tool` (if still needed after Wave 1/2 behavior parity check)
4. Wave 4: `get_weather`

Out of current wave:
- Metabase tools (deferred by user)
- `generate_dashboard` (deferred by user)

## AG-UI + Microsoft Agent Framework Guidance

Use AG-UI wrapper for tools/agents that need:
- Human-in-the-loop approval.
- Shared state sync with frontend.
- Predictive/tool-argument streaming for optimistic UI.
- Backend tool rendering and long-running progress events.

Use plain gateway request/response for tools that are:
- Deterministic and fast.
- No UI state synchronization needed.
- No approval loop required.

Research basis:
- AG-UI protocol overview: https://docs.ag-ui.com/
- AG-UI concepts/tools architecture: https://docs.ag-ui.com/concepts/tools and https://docs.ag-ui.com/concepts/architecture
- Microsoft AG-UI integration (supported features and `MapAGUI`): https://learn.microsoft.com/en-us/agent-framework/integrations/ag-ui/
- Microsoft Agent Framework overview (agents/workflows/tooling): https://learn.microsoft.com/en-us/agent-framework/overview/
- AG-UI wrapper class in Python (`AgentFrameworkAgent`): https://learn.microsoft.com/en-us/python/api/agent-framework-core/agent_framework.ag_ui.agentframeworkagent

## Python Environment Layout

Move shared runtime files to:
- `agents/.venv`
- `agents/requirements.txt`
- `agents/pyproject.toml`

Keep per-agent folders minimal:
- Agent code (`app.py`, packages, tests, local `.env.example`)
- Agent-specific assets/config only

## Contract Direction

Introduce unified envelope:
- `agent_type`
- `request_id`, `chat_id`, `user_id`, `locale`
- `prompt`, `conversation_context`, `attachments`
- `capabilities` (optional AG-UI/HITL flags)
- `limits`, `timeouts`

Response:
- `status: ready|error|needs_approval|needs_clarification`
- `artifacts`
- `tool_events` (optional, AG-UI-like)
- `error` normalized

## Risks

- API churn of Agent Framework/AG-UI wrappers.
- Larger operational surface (multi-service observability).
- Migration sequencing across many tools can regress behavior if done in big batches.

Mitigation:
- One tool family per increment.
- Contract tests before and after migration.
- Keep fallback route to legacy implementation until each specialist is stable.
