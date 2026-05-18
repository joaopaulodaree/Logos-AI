# Tasks: Migração das Tools Metabase para Python

**Feature:** metabase-python-migration  
**Data:** 2026-05-18  
**Gate:** `cd agents && .venv/bin/pytest --tb=short -q` + `cd backend && npm run build`

---

## T1 — `agents/metabase/contracts.py` + `__init__.py`

**O que:** Criar o package `agents/metabase/` com contratos Pydantic.  
**Onde:** `agents/metabase/__init__.py` (vazio), `agents/metabase/contracts.py`  
**Depende de:** —  
**Reusa:** Padrão `AliasedModel` de `plot/contracts.py`  
**Done when:**
- `MetabaseConfig` (siteUrl, apiKey, secretKey) com aliases camelCase
- 7 output models: `MetabaseSearchOutput`, `MetabaseDashboardListOutput`, `MetabaseDashboardOutput`, `MetabaseCardListOutput`, `MetabaseCardOutput`, `MetabaseDatabaseListOutput`, `MetabaseQueryPreviewOutput`
- Cada output tem `kind` (literal), `status` (`ready|setup_required`), `message`

**Tests:** `agents/metabase/tests/test_contracts.py` — validação parse/serialização de MetabaseConfig + cada output model  
**Gate:** pytest passa; `from metabase.contracts import MetabaseConfig` sem erro

---

## T2 — `agents/metabase/service.py`

**O que:** Implementar as 7 operações Metabase em Python.  
**Onde:** `agents/metabase/service.py`  
**Depende de:** T1  
**Reusa:** Padrão httpx de `web/service.py`; `_generate_embed_url` com stdlib `hmac`/`hashlib`  
**Done when:**
- `_metabase_request(path, config, method, query, body)` com header `X-API-Key`; lança `ValueError` se `siteUrl` ou `apiKey` ausentes
- `run_metabase_search`, `run_list_dashboards`, `run_get_dashboard`, `run_list_cards`, `run_get_card`, `run_list_databases`, `run_preview_query` — todos async, retornam output model correspondente
- `_generate_embed_url`: JWT HMAC-HS256 com `exp = now + 600s`; retorna `None` se `secretKey` ausente
- `run_get_dashboard`: se `enable_embedding=False` retorna `setup_required`; se sem embed URL retorna `setup_required`
- Erros capturados → retornam output model com `status="setup_required"` e mensagem do erro

**Tests:** `agents/metabase/tests/test_service.py`
- Mock `httpx.AsyncClient` (via `pytest-mock` ou `unittest.mock`)
- Testar sucesso para cada uma das 7 operações
- Testar `config` sem `siteUrl` → `setup_required`
- Testar `_generate_embed_url` com secret presente (verificar prefixo do JWT)
- Testar `run_get_dashboard` com `enable_embedding=False`

**Gate:** pytest metabase passa

---

## T3 — Endpoint `POST /agents/metabase/run` em `agents/app.py`

**O que:** Expor o especialista Metabase via HTTP.  
**Onde:** `agents/app.py` + novo `MetabaseRunRequest` em `metabase/contracts.py`  
**Depende de:** T2  
**Done when:**
- `MetabaseRunRequest`: `tool` (literal das 7 tools), `tool_params: dict`, `metabase_config: MetabaseConfig | None`
- Endpoint roteia `tool` para a função correta do service
- Retorna `{"tool": ..., "output": ..., "success": bool, "message": str}`

**Tests:** smoke test manual (não bloqueia gate)  
**Gate:** `cd agents && .venv/bin/pytest --tb=short -q` continua passando

---

## T4 — Atualizar contratos do Coordinator

**O que:** Adicionar `MetabaseConfig` a `CoordinatorContext` e as 7 tools ao `CoordinatorTool` literal.  
**Onde:** `agents/coordinator/contracts.py`  
**Depende de:** T1  
**Done when:**
- `CoordinatorTool` inclui os 7 novos valores
- `CoordinatorContext` tem `metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")`
- Testes de contratos existentes continuam passando

**Tests:** `agents/coordinator/tests/test_contracts.py` — adicionar caso validando `metabaseConfig` no payload  
**Gate:** pytest coordinator/tests passa

---

## T5 — Roteamento Metabase em `coordinator/agent.py`

**O que:** Adicionar os 7 branches Metabase ao `run_coordinator()`.  
**Onde:** `agents/coordinator/agent.py`  
**Depende de:** T2, T4  
**Done when:**
- Bloco `elif tool in (...)` cobre as 7 tools Metabase
- Extrai `MetabaseConfig` de `request.context.metabase_config` (ou instancia vazio se None)
- Roteia para função correta de `metabase/service.py`
- Tools de listagem (`list_*`, `search_metabase`) aceitam tool_params vazio
- `get_dashboard` recebe `dashboardId` (int), `filters` (dict opcional)
- `preview_metabase_query` recebe `databaseId` (int) e `sql` (str)
- Sem chamada LLM para Metabase tools (params chegam formatados do LLM via `tool_params`)

**Tests:** `agents/coordinator/tests/test_agent.py`
- `search_metabase` com config → mock service → retorna output correto
- `list_dashboards` com config ausente → retorna `setup_required`
- `get_dashboard` com config e dashboardId → retorna output com url

**Gate:** `cd agents && .venv/bin/pytest --tb=short -q` todos passando

---

## T6 — 7 Tools Metabase no Chat Agent Python

**O que:** Adicionar as definições de tools Metabase ao `CHAT_TOOL_DEFINITIONS` e hints ao `_TOOL_INTENT_HINTS`.  
**Onde:** `agents/shared/tool_definitions.py`, `agents/chat/agent.py`  
**Depende de:** T4  
**Done when:**
- 7 entradas adicionadas a `CHAT_TOOL_DEFINITIONS` com schemas OpenAI corretos:
  - `search_metabase`: `{query: string}`
  - `list_databases`, `list_dashboards`, `list_cards`: sem params obrigatórios
  - `get_dashboard`: `{dashboardId: integer, dashboardName?: string, filters?: object}`
  - `get_card`: `{cardId: integer}`
  - `preview_metabase_query`: `{databaseId: integer, sql: string}`
- `TOOL_USE_GUIDANCE` inclui seção Metabase (regras equivalentes às do `ai.service.ts`)
- `_TOOL_INTENT_HINTS` inclui: `"metabase"`, `"dashboard"`, `"card"`, `"query sql"`, `"banco metabase"`, `"database metabase"`

**Tests:** nenhum novo; testes existentes de `chat/tests/test_agent.py` devem continuar passando  
**Gate:** pytest chat passa

---

## T7 — Passar `metabaseConfig` no contrato do Chat Agent

**O que:** Adicionar `MetabaseConfig` ao `ChatContext` e propagar até o `CoordinatorContext`.  
**Onde:** `agents/chat/contracts.py`, `agents/chat/agent.py`  
**Depende de:** T1, T4  
**Done when:**
- `ChatContext.metabase_config: MetabaseConfig | None` com alias `metabaseConfig`
- `_build_coordinator_request()` passa `metabaseConfig` no dict de `CoordinatorContext.model_validate`
- Testes existentes de `chat/tests/test_contracts.py` continuam passando

**Tests:** adicionar caso em `test_contracts.py` validando `metabaseConfig` no `ChatAgentRunRequest`  
**Gate:** pytest chat passa

---

## T8 — TypeScript: passar `metabaseConfig` no body da requisição ao Python

**O que:** O `chat.controller.ts` deve resolver a config Metabase do usuário e incluí-la no request ao Python chat agent.  
**Onde:** `backend/src/controllers/chat.controller.ts`, `backend/src/services/chat-agent-gateway.ts`  
**Depende de:** T7  
**Done when:**
- `streamAgUiChatReply` chama `resolveMetabaseConnectorConfig(user.id)` antes de montar o body
- Se `source !== 'missing'`, inclui `metabaseConfig: { siteUrl, apiKey, secretKey }` no body
- `chat-agent-gateway.ts` aceita e repassa o campo opcional `metabaseConfig`
- `npm run build` passa sem erros de tipo

**Tests:** build TypeScript sem erros  
**Gate:** `cd backend && npm run build` verde

---

## T9 — Limpeza TypeScript: remover Metabase

**O que:** Remover as tools Metabase TypeScript e atualizar `tools/index.ts`.  
**Onde:** `backend/src/tools/dashboard.tools.ts`, `backend/src/services/metabase.service.ts`, `backend/src/tools/index.ts`  
**Depende de:** T8 (Metabase migrado e funcional antes de remover)  
**Done when:**
- `dashboard.tools.ts` deletado
- `metabase.service.ts` deletado
- `tools/index.ts`: imports de `dashboard.tools.ts` removidos; `staticTools` contém apenas `generateDashboardTool` e `generatePlotTool`
- `npm run build` passa sem erros

**Tests:** `cd backend && npm run build` verde  
**Gate:** build verde

---

## T10 — Limpeza TypeScript: remover arquivos órfãos (web/weather/browser/image)

**O que:** Remover todos os arquivos TypeScript órfãos que delegavam para Python mas não têm chamador.  
**Onde:** múltiplos arquivos em `backend/src/tools/` e `backend/src/services/`  
**Depende de:** T9  
**Done when:** Os seguintes arquivos removidos:
- `tools/web.tools.ts`, `tools/web.schemas.ts`, `tools/web-agent.schema.ts`
- `tools/weather.tools.ts`, `tools/weather-agent.schema.ts`
- `tools/browser.tools.ts`, `tools/browser-agent.schema.ts`
- `tools/image-search.tool.ts`, `tools/image-agent.schema.ts`
- `services/web-agent.client.ts`, `services/weather-agent.client.ts`
- `services/browser-agent.client.ts`, `services/image-agent.client.ts`
- `services/image-search.service.ts`
- `services/agent-gateway.ts` (verificar importadores antes — se usado por outro arquivo, manter)
- `npm run build` passa sem erros

**Tests:** `cd backend && npm run build` verde  
**Gate:** build verde

---

## T11 — Atualizar documentação

**O que:** Atualizar `docs/arquitetura.md` e `.specs/project/STATE.md`.  
**Onde:** `docs/arquitetura.md`, `.specs/project/STATE.md`  
**Depende de:** T5, T9, T10  
**Done when:**
- `arquitetura.md` seção 6 inclui `metabase/` na árvore de arquivos do serviço Python
- `arquitetura.md` seção 7 (tools TypeScript) reflete que apenas `generate_dashboard` e `generate_plot` permanecem (Metabase migrado)
- `arquitetura.md` seção 2 (diagrama) atualizada — Metabase aparece nos especialistas Python
- `STATE.md` com AD-031 registrado, tabela de paridade atualizada, todos de limpeza TS marcados como concluídos
- `MEMORY.md` do projeto (fora do repo) atualizado via sistema de memória

---

## Sequência de execução

```
T1 ──┬── T2 ── T3
     └── T4 ──┬── T5 (depende T2+T4)
              ├── T6
              └── T7 ── T8 ── T9 ── T10 ── T11
```

T1 e T4 podem ser feitos em paralelo? Não — T4 importa T1 (`MetabaseConfig`).  
T2 e T4 podem começar em paralelo após T1: T2 não depende de T4, T4 depende de T1.  
T5 só começa após T2 e T4 estarem completos.  
T6 e T7 podem começar após T4.  
T8 começa após T7.  
T9, T10, T11 são sequenciais no final.

**Ordem segura de execução:** T1 → T2 + T4 (paralelo) → T3 + T5 + T6 + T7 (paralelo) → T8 → T9 → T10 → T11
