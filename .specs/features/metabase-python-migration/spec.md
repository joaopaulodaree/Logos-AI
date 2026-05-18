# Spec: Migração das Tools Metabase para Python

**Feature:** metabase-python-migration  
**Data:** 2026-05-18  
**Scope:** Large  
**Status:** Em implementação

---

## Contexto

As 7 tools Metabase (`search_metabase`, `list_databases`, `list_dashboards`, `list_cards`, `get_dashboard`, `get_card`, `preview_metabase_query`) existem em TypeScript mas estão mortas: registradas em `staticTools` mas nunca chamadas, pois o fluxo de chat migrou para Python (AD-019). A lógica correspondente em `metabase.service.ts` e `dashboard.tools.ts` (Metabase) precisa ser portada para um novo especialista Python e conectada ao fluxo `chat/agent.py → coordinator → metabase`.

Aproveitando a mesma sessão, os arquivos TypeScript órfãos (web/weather/browser/image) também serão removidos, completando a limpeza iniciada em AD-014.

## Decisões arquiteturais relevantes

- **AD-009**: Metabase excluído das waves anteriores — agora incluído.
- **AD-014**: Implementações TS de web/weather/browser/image já removidas; arquivos wrappers órfãos persistem.
- **AD-019**: Chat agent em Python; TypeScript vira proxy fino.
- **Nova AD-031** (a registrar): Metabase config flui como `metabaseConfig` no `ChatAgentRunRequest` — padrão análogo ao `UserAiConfigOverride`.

---

## Requisitos

### R-01 — Especialista Python `agents/metabase/`
O serviço Python deve implementar as 7 operações Metabase portando a lógica de `metabase.service.ts`:
- `search_metabase(query, config)` — GET `/api/search`
- `list_dashboards(config)` — GET `/api/dashboard?f=all`
- `get_dashboard(dashboard_id, filters, config)` — GET `/api/dashboard/{id}` + geração de embed URL
- `list_cards(config)` — GET `/api/card?f=all`
- `get_card(card_id, config)` — GET `/api/card/{id}?legacy-mbql=true`
- `list_databases(config)` — GET `/api/database`
- `preview_query(database_id, sql, config)` — POST `/api/dataset`

### R-02 — Geração de embed URL (HMAC-HS256)
O embed URL de dashboard usa JWT assinado com HMAC-HS256, idêntico ao TypeScript. Implementação via `hmac` + `hashlib` do stdlib Python — sem dependência externa nova.

### R-03 — Contrato de config Metabase cross-language
`MetabaseConfig` (siteUrl, apiKey, secretKey) deve ser adicionado a:
- `agents/metabase/contracts.py` — modelo base
- `agents/chat/contracts.py` (`ChatContext.metabase_config`)
- `agents/coordinator/contracts.py` (`CoordinatorContext.metabase_config` + 7 novos valores em `CoordinatorTool`)

O TypeScript backend resolve `resolveMetabaseConnectorConfig(userId)` antes de chamar `/agents/chat/run` e inclui o resultado em `metabaseConfig` no body da requisição.

### R-04 — 7 tools Metabase no Chat Agent Python
`agents/shared/tool_definitions.py` deve incluir as 7 definições de tools com os schemas OpenAI corretos. `_should_disable_tools_for_message` deve reconhecer hints Metabase para não suprimir tools em queries como "mostre meu dashboard".

`TOOL_USE_GUIDANCE` deve incluir as regras Metabase (análogas às existentes em `ai.service.ts`).

### R-05 — Roteamento no Coordinator
`coordinator/agent.py` deve rotear as 7 tools para o especialista Metabase, passando a `MetabaseConfig` extraída do `CoordinatorContext`. Sem chamada LLM para extração de parâmetros nas tools simples (`list_*`, `search_metabase`) — os args chegam direto do LLM via `tool_params`. `get_dashboard` e `preview_metabase_query` também chegam com params já formatados pelo LLM.

### R-06 — Endpoint do especialista em `agents/app.py`
Adicionar `POST /agents/metabase/run` para permitir chamada direta (retrocompatibilidade e testabilidade), análogo aos outros especialistas.

### R-07 — Limpeza TypeScript: Metabase
- `backend/src/tools/dashboard.tools.ts` — remover (arquivo inteiro são tools Metabase)
- `backend/src/services/metabase.service.ts` — remover
- `backend/src/tools/index.ts` — remover imports e entradas Metabase de `staticTools`

### R-08 — Limpeza TypeScript: arquivos órfãos (web/weather/browser/image)
Remover os wrappers TypeScript que existem mas não têm chamador:
- `backend/src/tools/web.tools.ts`, `web.schemas.ts`, `web-agent.schema.ts`
- `backend/src/tools/weather.tools.ts`, `weather-agent.schema.ts`
- `backend/src/tools/browser.tools.ts`, `browser-agent.schema.ts`
- `backend/src/tools/image-search.tool.ts`, `image-agent.schema.ts`
- `backend/src/services/web-agent.client.ts`, `weather-agent.client.ts`, `browser-agent.client.ts`, `image-agent.client.ts`, `image-search.service.ts`
- `backend/src/services/agent-gateway.ts` (se usado apenas por esses clients)

### R-09 — Testes Python
- `agents/metabase/tests/test_service.py` — testa as 7 operações com mock httpx
- `agents/metabase/tests/test_contracts.py` — valida serialização de MetabaseConfig e outputs
- `agents/coordinator/tests/test_agent.py` — adicionar casos para as 7 tools Metabase

### R-10 — Atualização de documentação
- `docs/arquitetura.md` — atualizar seções 2 (diagrama), 6 (novo especialista), 7 (tools TS removidas)
- `.specs/project/STATE.md` — registrar AD-031, atualizar tabela de paridade, marcar todos os todos de limpeza TS como concluídos

---

## Fora de escopo

- Migração de `generate_dashboard` para Python (deferred)
- Criação de novo endpoint frontend para Metabase
- Testes de integração end-to-end com Metabase real
