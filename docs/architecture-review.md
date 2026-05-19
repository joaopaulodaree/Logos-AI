# Architecture Review — Logos AI

**Date:** 2026-05-17  
**Scope:** `agents/` (Python/FastAPI) + `backend/src/` (TypeScript/Fastify)  
**Method:** Deletion-test analysis — each candidate was assessed by asking "if deleted, does complexity vanish or reappear across N callers?"

---

## Candidate 1 — Shallow Agent HTTP Clients

**Files:**
- `backend/src/services/browser-agent.client.ts` (~74 lines)
- `backend/src/services/weather-agent.client.ts` (~74 lines)
- `backend/src/services/web-agent.client.ts` (~82 lines)
- `backend/src/services/plot-agent.client.ts` (~100 lines)
- `backend/src/services/image-agent.client.ts` (~74 lines)
- `backend/src/services/chat-agent.client.ts` (~29 lines)

**Problem:** Each wrapper is the same pattern — read `AGENT_TIMEOUT_MS` from env, build `AbortSignal`, call `fetch(agentUrl, { method: 'POST', headers, body, signal })`. Timeout policy, header construction, and error normalization are copy-pasted six times. Deletion test: delete one file and the same code reappears in the next. Pure pass-throughs.

**Solution:** A single `AgentGateway` module with interface `call(agentName, payload)`. All timeout, header, and error-normalization logic lives behind one small interface.

**Benefits:**
- **Locality:** One place to fix timeout bugs or add retry backoff.
- **Leverage:** Callers go from 80 lines to 3.
- **Test surface:** Mock one seam instead of six.

---

## Candidate 2 — Duplicated AI Provider Config

**Files:**
- `agents/shared/ai_provider_config.py` (~154 lines)
- `backend/src/services/ai-provider.config.ts` (~115 lines)

**Problem:** API key validation prefixes (`sk-or-`, `gsk_`), provider names, fallback logic, and `UserAiConfigOverride` merge strategy are replicated in both Python and TypeScript. A new provider requires edits in two places. Drift is already documented — AD-021 records an auth bug caused by incompatible key in the wrong provider slot.

**Solution:** Two options:
- **(A — preferred)** Move all provider resolution to Python. TypeScript fetches a resolved config from `/agents/config/resolve` before each chat. Python is already the AI execution layer.
- **(B)** Extract provider definitions into a shared JSON schema consumed by both languages.

**Benefits:**
- Single source of truth for provider rules.
- The "incompatible key" rule (AD-021) lives in one module.
- TypeScript stops owning AI credential logic it can't test end-to-end.

---

## Candidate 3 — Monolithic Chat Streaming Loop

**Files:**
- `agents/chat/agent.py` (lines 177–370)

**Problem:** One generator function embeds message history mutation, `png_base64` field stripping, tool retry counting, SSE event encoding, and OpenAI SDK calls — all interleaved. No seam exists to test retry policy, message history accumulation, or tool result transforms independently. Any single test requires mocking the entire OpenAI stream.

**Solution:** Extract a `ToolOrchestrator` module with interface:

```python
async def orchestrate(
    messages: list[AgentMessage],
    tool_definitions: list[dict],
) -> AsyncGenerator[ToolEvent, None]: ...
```

The streaming generator becomes a thin emitter. History accumulation and retry policy become testable pure functions.

**Benefits:**
- **Locality:** All retry and tool-result logic in one place.
- **Leverage:** Interface becomes the test surface — inject fake tool events, assert message history state, verify retry limits without a mock stream.

---

## Candidate 4 — Scattered Tool Schemas

**Files:**
- `agents/coordinator/agent.py` lines 47–85 (string prompts for LLM parameter extraction)
- `agents/chat/agent.py` lines 14–66 (`CHAT_TOOL_DEFINITIONS` — OpenAI JSON schemas)
- `backend/src/tools/` (Zod schemas per tool)

**Problem:** Each tool's parameter shape is defined three times, in three formats, with no enforcement of consistency between them. Coordinator uses string prompts for LLM extraction — it cannot be validated against the actual schema. Silent drift is the expected outcome.

**Solution:** One authoritative JSON schema per tool served at `/agents/schema/tools`. Coordinator, chat agent, and TypeScript all consume the same source. Coordinator switches from string prompts to structured schema-based extraction.

**Benefits:**
- **Leverage:** Change a tool parameter in one place; all layers stay consistent.
- **Locality:** Schema drift bugs concentrate at the schema module, not in three separate runtime failures.

---

## Candidate 5 — Config Merging Scattered Across Request Chain

**Files:**
- `backend/src/controllers/chat.controller.ts` (lines 180–190 — reads user config from DB)
- `backend/src/services/user-ai-config.service.ts` (DB read)
- `agents/shared/ai_provider_config.py` (`try_get_ai_provider_config_with_override` — merge/validation)
- `backend/src/controllers/settings.controller.ts` (save-time prefix validation)

**Problem:** User AI config override is read in TypeScript, passed over HTTP to Python, then re-resolved in Python's `try_get_ai_provider_config_with_override()`. The merge strategy (key compatibility, empty-string normalization) lives in Python only. Backend tools calling Python agents re-read config independently. No single module owns "what config does this request run with?"

**Solution:** A `RequestConfig` module in Python as the sole entry point for resolving AI credentials. TypeScript passes raw user override; Python resolves the effective config once, in one function.

**Benefits:**
- **Locality:** The AD-020/AD-021 bug class (empty override wins over valid env key, incompatible prefix bypassed) can only live in one place.
- **Testable:** Mock a `user_ai_configs` row, assert resolved config — no HTTP involved.

---

## Summary Table

| # | Module | Problem type | Effort est. |
|---|--------|-------------|-------------|
| 1 | 6 agent HTTP clients | Shallow — copy-paste interface | Low |
| 2 | AI provider config | Duplication across languages | Medium |
| 3 | Chat streaming loop | Test-hostile monolith | High |
| 4 | Tool schemas | 3 definitions per tool, no source of truth | Medium |
| 5 | Config merging | Scattered across request chain | Medium |

**Highest leverage, lowest risk:** Candidate 1 (unified gateway) and Candidate 5 (single config resolver) — both are isolated refactors with no behavioral change.

**Highest long-term value:** Candidate 3 (streaming loop) — the test surface for tool orchestration, retry policy, and event encoding is currently zero.
