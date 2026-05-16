# Coordinator Agent — Tasks

## Status

| ID | Descrição | Status | Gate |
|----|-----------|--------|------|
| T1 | `UserAiConfigOverride` em `shared/ai_provider_config.py` | `[x]` | pytest shared/ ✅ |
| T2 | `agents/coordinator/contracts.py` | `[x]` | pytest coordinator/tests/test_contracts.py ✅ |
| T3 | `agents/coordinator/agent.py` — LLM formatter + roteamento | `[x]` | pytest coordinator/ ✅ |
| T4 | Endpoint `/agents/coordinator/run` em `app.py` | `[x]` | pytest (todos 79) ✅ |
| T5 | `agents/chat/contracts.py` + AG-UI event types | `[x]` | pytest chat/tests/test_contracts.py ✅ |
| T6 | `agents/chat/agent.py` — loop de streaming AG-UI | `[x]` | pytest chat/tests ✅ |
| T7 | Endpoint `/agents/chat/run` SSE em `app.py` | `[x]` | pytest coordinator/chat app tests ✅ |
| T8 | TypeScript proxy fino + interceptor `generate_plot` | `[x]` | npm test + npx tsc --noEmit ✅ |
| T9 | Atualizar STATE.md + MEMORY.md | `[x]` | STATE.md atualizado; MEMORY.md não existe no repo |
| T10 | Fallback de credenciais por `.env` + override somente quando configurado | `[x]` | npx tsc --noEmit + pytest chat/tests ✅ |
| T11 | Hardening pós-UAT: OpenRouter, Ollama tools e input UX | `[x]` | pytest 18/18 + backend/frontend build ✅ |

---

## T1 — `UserAiConfigOverride` em `shared/ai_provider_config.py`

**O que**: Suporte a override de api_key/model/base_url sem alterar o comportamento existente.

**Onde**: `agents/shared/ai_provider_config.py`

**Reusa**: `AiProviderConfig`, `get_ai_provider_config()`

**Alterações**:
1. Adicionar `UserAiConfigOverride` dataclass com campos `api_key`, `model`, `base_url` (todos `str | None`)
2. Adicionar `get_ai_provider_config_with_override(preferred_provider, override)` — aplica override sobre a config base
3. Adicionar `try_get_ai_provider_config_with_override(preferred_provider, override)` — versão que retorna `None` em vez de exceção
4. `plot/agent.py`: aceitar `preferred_provider` e `override` em `create_plot_agent_composition()` e `_make_openai_client()` — passar para `try_get_ai_provider_config_with_override`
5. `image_search/service.py`: aceitar `preferred_provider` e `override` em `run_image_search_agent()` — usar `try_get_ai_provider_config_with_override`

**Done when**:
- `UserAiConfigOverride(api_key="test-key")` + provider com env var ausente → `AiProviderConfig.api_key = "test-key"`
- `get_ai_provider_config_with_override(None, None)` → mesmo resultado de `get_ai_provider_config(None)`
- `plot/agent.py` cria `OpenAIChatClient` com a key do override quando fornecida
- `image_search/service.py` usa a key do override quando fornecida

**Tests**: `agents/shared/tests/test_ai_provider_config.py` — novos testes para `get_ai_provider_config_with_override` e os dois caminhos de `try_*`

**Gate**: `cd agents && python -m pytest shared/ -v`

---

## T2 — `agents/coordinator/contracts.py`

**O que**: Modelos Pydantic para o contrato padronizado de entrada do coordinator.

**Onde**: `agents/coordinator/contracts.py`, `agents/coordinator/__init__.py`

**Reusa**: `AgentMessage`, `ProcessingStatus` de `plot/contracts.py`

**Alterações**:
1. Criar `agents/coordinator/__init__.py` (vazio)
2. Criar `agents/coordinator/contracts.py` com:
   - `CoordinatorTool` Literal enum (6 values)
   - `CoordinatorAiConfig` — campos opcionais com aliases camelCase
   - `CoordinatorAttachment` — espelha `PlotAttachmentContext` com aliases camelCase
   - `CoordinatorContext` — `chat_id`, `user_id`, `locale`, `messages`, `attachments`
   - `CoordinatorRunRequest` — todos os campos de COORD-02
   - `CoordinatorRunResponse` — `tool`, `output` (Any), `success`, `message`
3. Criar `agents/coordinator/tests/__init__.py`

**Done when**:
- `CoordinatorRunRequest.model_validate({"tool": "generate_plot", "request_id": "...", "user_message": "...", "context": {"chatId": "...", "userId": "..."}})` → valida sem erro
- Aliases camelCase → snake_case funcionam nos dois sentidos

**Tests**: `agents/coordinator/tests/test_contracts.py` — round-trip JSON com aliases

**Gate**: `cd agents && python -m pytest coordinator/tests/test_contracts.py -v`

---

## T3 — `agents/coordinator/agent.py`

**O que**: Lógica principal do coordinator: LLM formatter + roteamento para especialistas.

**Onde**: `agents/coordinator/agent.py`

**Depende de**: T1, T2

**Reusa**:
- `run_plot_request()`, `create_plot_agent_composition()` de `plot/agent.py`
- `run_web_operation()` de `web/service.py`
- `run_image_search_agent()` de `image_search/service.py`
- `run_weather_operation()` de `weather/service.py`
- `run_browser_operation()` de `browser/service.py`
- `try_get_ai_provider_config_with_override()` de `shared/ai_provider_config.py`

**Alterações**:
1. `_build_tool_input_with_llm(request, config) -> dict`:
   - `AsyncOpenAI` com system prompt de extração específico por tool
   - Trata `tool_params` como bypass (retorna diretamente)
   - Para `generate_plot`: extrai tabular data de attachments/messages e formata como markdown table
   - Para `web_search`: gera query otimizada
   - Para `web_extract`, `get_weather`, `open_browser`: regex antes de chamar LLM
   
2. Roteadores por tool:
   - `_run_generate_plot(request, tool_input, override)` → monta `PlotRunRequest`
   - `_run_web_search(request, tool_input, config)` → `WebSearchInput`
   - `_run_web_extract(request, tool_input, config)` → `WebExtractInput`
   - `_run_image_search(request, tool_input, override)` → identifica attachment
   - `_run_get_weather(request, tool_input)` → extrai location
   - `_run_open_browser(request, tool_input)` → extrai url

3. `run_coordinator(request: CoordinatorRunRequest) -> dict`:
   - Resolve override a partir de `request.ai_config`
   - `try_get_ai_provider_config_with_override(request.ai_provider, override)`
   - Se LLM disponível e `tool_params` ausente → `_build_tool_input_with_llm()`
   - Senão → uso de `tool_params` ou extração determinística mínima
   - Despacha para roteador correto
   - Retorna dict serializado do resultado do especialista

**Done when**:
- `run_coordinator` com `tool=generate_plot` + attachment CSV → retorna dict com `status=ready` e `png_base64`
- `run_coordinator` com `ai_config.api_key` e env var ausente → especialista usa essa key
- `run_coordinator` com `tool_params` → pula LLM e usa params diretamente
- `run_coordinator` com `tool=web_search` e `config is None` → retorna erro estruturado (sem fallback gratuito)

**Tests**: `agents/coordinator/tests/test_agent.py`
- Mock de `AsyncOpenAI.chat.completions.create` para LLM
- Mock de cada função especialista
- `test_generate_plot_extracts_csv_from_attachment`
- `test_web_search_formats_query`
- `test_tool_params_bypass_llm`
- `test_ai_config_propagated_to_specialist`

**Gate**: `cd agents && python -m pytest coordinator/ -v`

---

## T4 — Endpoint `/agents/coordinator/run`

**O que**: Rota POST no FastAPI existente.

**Onde**: `agents/app.py`

**Depende de**: T3

**Alterações**:
1. Importar `run_coordinator`, `CoordinatorRunRequest`
2. Adicionar endpoint `POST /agents/coordinator/run`
3. Tratar exceções com resposta `{"success": false, "message": "..."}` em vez de 500

**Done when**:
- `POST /agents/coordinator/run` com body válido retorna 200
- `POST /agents/coordinator/run` com body inválido retorna 422

**Tests**: `agents/coordinator/tests/test_app.py` — via `TestClient`

**Gate**: `cd agents && python -m pytest -v` — todos os 40+ testes devem passar

---

## T5 — `agents/chat/contracts.py` + AG-UI event types

**O que**: Contratos para o agente central de chat e tipos de eventos AG-UI.

**Onde**: `agents/chat/contracts.py`, `agents/chat/__init__.py`

**Reusa**: `CoordinatorAiConfig`, `CoordinatorAttachment` de `coordinator/contracts.py`

**Alterações**:
1. Criar `agents/chat/__init__.py` (vazio)
2. Criar `agents/chat/contracts.py` com:
   - `AgUiEventType` Enum (todos os event types)
   - `ChatEnrichedMessage` — mensagem com `attachments` inline
   - `ChatContext` — `chat_id`, `user_id`, `locale`, `project_context`, `user_instructions`, `messages`
   - `ChatAgentRunRequest` — `request_id`, `thread_id`, `run_id`, `context`, `ai_provider`, `ai_config`
3. Criar `agents/chat/tests/__init__.py`

**Done when**:
- `ChatAgentRunRequest.model_validate({...})` aceita JSON camelCase
- `AgUiEventType.TEXT_MESSAGE_CONTENT` acessível

**Tests**: `agents/chat/tests/test_contracts.py` — validação de round-trip

**Gate**: `cd agents && python -m pytest chat/tests/test_contracts.py -v`

---

## T6 — `agents/chat/agent.py` — Loop de streaming AG-UI

**O que**: Agente central de chat em Python com streaming AG-UI, espelhando `streamAgentReplyWithTools` do TypeScript.

**Onde**: `agents/chat/agent.py`

**Depende de**: T1, T3, T5

**Reusa**:
- `run_coordinator()` de `coordinator/agent.py`
- `try_get_ai_provider_config_with_override()` de `shared/ai_provider_config.py`
- `AsyncOpenAI` de `openai`

**Alterações**:
1. `CHAT_TOOL_DEFINITIONS: list[dict]` — array de tool schemas OpenAI espelhando `modelTools` do TypeScript:
   - `generate_plot`, `web_search`, `web_extract`, `image_search`, `get_weather`, `open_browser`
   - `generate_dashboard` e Metabase NÃO incluídos (permanecem TypeScript)

2. `TOOL_USE_GUIDANCE: str` — system prompt idêntico ao `ai.service.ts` (copy fiel)

3. `_build_model_messages(request) -> list[dict]`:
   - Inclui `TOOL_USE_GUIDANCE` como primeiro system message
   - `user_instructions` como segundo system message (se presente)
   - `project_context` como terceiro system message (se presente)
   - Messages do contexto (com attachments como imagens base64 quando `mime_type` de imagem)

4. `_sse_event(event_type, **kwargs) -> str`:
   - Serializa evento como `data: <json>\n\n`
   - JSON fields: `type` + campos específicos por event type

5. `stream_chat_reply(request: ChatAgentRunRequest) -> AsyncGenerator[str, None]`:
   - Resolve config via `get_ai_provider_config_with_override`
   - Cria `AsyncOpenAI` client
   - Emite `RUN_STARTED`
   - Emite `TEXT_MESSAGE_START`
   - Loop while:
     - `client.chat.completions.create(stream=True)` com `CHAT_TOOL_DEFINITIONS`
     - Itera stream: texto → `TEXT_MESSAGE_CONTENT`, tool calls → `TOOL_CALL_START/ARGS`
     - Se sem tool calls → break
     - Para cada tool call: `TOOL_CALL_END`, executa via `run_coordinator`, emite `TOOL_CALL_RESULT`
     - Acumula messages para próxima iteração
   - Emite `TEXT_MESSAGE_END`, `RUN_FINISHED`
   - Em erro: emite `RUN_ERROR`

**Done when**:
- `stream_chat_reply` com mensagem simples → sequência correta de eventos AG-UI: `RUN_STARTED`, `TEXT_MESSAGE_START`, N×`TEXT_MESSAGE_CONTENT`, `TEXT_MESSAGE_END`, `RUN_FINISHED`
- Com tool call → inclui `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, `TOOL_CALL_RESULT` antes de segunda iteração
- `ai_config.api_key` propagado para `AsyncOpenAI` client

**Tests**: `agents/chat/tests/test_agent.py`
- Mock de `AsyncOpenAI.chat.completions.create` (retorna stream fake com chunks)
- Mock de `run_coordinator`
- `test_simple_reply_emits_correct_ag_ui_events`
- `test_tool_call_dispatch_to_coordinator`
- `test_ai_config_used_for_openai_client`
- `test_run_error_on_openai_exception`

**Gate**: `cd agents && python -m pytest chat/ -v`

---

## T7 — Endpoint `/agents/chat/run` SSE

**O que**: Rota POST com `StreamingResponse` para o agente central.

**Onde**: `agents/app.py`

**Depende de**: T6

**Alterações**:
1. Importar `stream_chat_reply`, `ChatAgentRunRequest`
2. Adicionar endpoint `POST /agents/chat/run`:
   ```python
   @app.post("/agents/chat/run")
   async def run_chat(request: ChatAgentRunRequest):
       return StreamingResponse(
           stream_chat_reply(request),
           media_type="text/event-stream",
           headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
       )
   ```
3. Tratamento de erro: `StreamingResponse` já emite `RUN_ERROR` internamente pelo generator

**Done when**:
- `POST /agents/chat/run` com body válido retorna `Content-Type: text/event-stream` e stream com eventos AG-UI
- Não quebra nenhum dos 40+ testes existentes

**Tests**: `agents/chat/tests/test_app.py` — via `TestClient` com `stream=True`

**Gate**: `cd agents && python -m pytest -v` — todos passam

---

## T8 — TypeScript proxy fino + interceptor `generate_plot`

**O que**: Simplificar `streamAgUiChatReply` para proxy SSE + remover `streamAgentReplyWithTools`.

**Onde**: `backend/src/controllers/chat.controller.ts`, `backend/src/services/ai.service.ts`, `backend/src/services/chat-proxy.service.ts` (novo)

**Depende de**: T7

**Alterações**:

### `backend/src/services/chat-agent.client.ts` (novo)
- `getChatAgentUrl()` — lê `CHAT_AGENT_BASE_URL` env var
- `streamChatAgent(request: ChatAgentRunRequest, signal?) -> Response` — fetch SSE

### `backend/src/services/chat-proxy.service.ts` (novo)
- `proxyChatStream(chatAgentResponse, reply, encoder, persistenceContext)`:
  - Lê linhas SSE da resposta Python linha a linha
  - Intercepta eventos `TOOL_CALL_RESULT` onde `content` contém resultado de `generate_plot` (detectado por presença de `png_base64` no JSON)
  - Para esses eventos: chama `persistPlotArtifact`, remove `png_base64` do content, adiciona `artifactId` e `image.endpoint`
  - Emite todos os eventos (modificados ou não) para o frontend via `reply.raw.write(encoder.encode(...))`

### `backend/src/controllers/chat.controller.ts` — `streamAgUiChatReply`
Substituir corpo de `streamAgUiChatReply`:
1. Manter: auth, DB reads (userSettings, projectContext, enrichMessages, userAiConfig)
2. Substituir: `streamAgentReplyWithTools(...)` → `streamChatAgent(chatAgentRequest)` + `proxyChatStream(...)`
3. Remover: loop de event emission manual (fica no Python)

### `backend/src/services/ai.service.ts`
- Remover `streamAgentReplyWithTools`
- Manter: `generateChatTitle`, `getAiClient`, `getAiModel`, ferramentas de routing `getForcedVisualizationTool`

### `backend/src/tools/index.ts`
- Remover tools migradas para Python do `availableTools` array e `executeTool`
- Manter: `generate_dashboard`, Metabase tools
- `modelTools` exportado ainda usado por TypeScript apenas para tools remanescentes

**Done when**:
- Chat end-to-end: usuário envia mensagem → frontend recebe SSE AG-UI → resposta exibida corretamente
- `generate_plot` via chat: gráfico gerado, artefato persistido no BD, frontend exibe imagem
- `generate_dashboard` ainda funciona (executado pelo TypeScript)
- `streamAgentReplyWithTools` removida sem referências órfãs
- Testes backend passam

**Gate**: `cd backend && npm test && npx tsc --noEmit`

---

## T9 — Atualizar STATE.md

**O que**: Registrar AD-017, AD-018, AD-019 no STATE.md e atualizar MEMORY.md.

**Onde**: `.specs/project/STATE.md`, memory

**Alterações**:
1. AD-019: Agente central de chat migrado para Python/AsyncOpenAI — TypeScript vira proxy fino
2. Marcar T1-T8 como concluídos quando implementados
3. Atualizar MEMORY.md da sessão

---

## T10 — Fallback `.env` + override condicional de AI config

**O que**: Garantir que o chat agent Python use credenciais do `.env` por padrão e só aplique `ai_config` quando o usuário realmente configurou valores.

**Onde**: `agents/app.py`, `agents/chat/agent.py`, `backend/src/controllers/chat.controller.ts`, `backend/src/services/user-ai-config.service.ts`

**Alterações**:
1. `agents/app.py`: carregar `.env` no bootstrap (`agents/.env`, raiz e `backend/.env`) sem sobrescrever variáveis já definidas.
2. `chat.controller.ts`: parar de forçar fallback para provider “disponível”; usar `requestedProvider ?? userSettings.aiProvider`.
3. `chat.controller.ts`: enviar `aiConfig` para Python somente quando existir ao menos um campo não vazio.
4. `user-ai-config.service.ts`: normalizar strings vazias para `null` ao ler do banco.
5. `chat/agent.py`: sanitizar override (`strip`, vazio -> `None`) antes de aplicar no resolvedor de provider.

**Done when**:
- Usuário sem configuração manual de API key consegue usar provider com chave no `.env`.
- Campos vazios salvos na UI não sobrescrevem env var nem base URL/modelo.
- Override do usuário continua funcionando quando há valor real configurado.

**Gate**:
- `cd backend && npx tsc --noEmit`
- `cd agents && .venv/bin/python -m pytest chat/tests/test_agent.py chat/tests/test_app.py -q`

---

## T11 — Hardening pós-UAT: OpenRouter, Ollama tools e input UX

**O que**: Corrigir regressões observadas em uso real após T10.

**Onde**: `agents/chat/agent.py`, `agents/shared/ai_provider_config.py`, `backend/src/services/ai-provider.config.ts`, `backend/src/controllers/settings.controller.ts`, `frontend/src/components/chat/ChatInput.tsx`, `frontend/src/components/chat/ChatInput.css`

**Alterações**:
1. OpenRouter: validar prefixo `sk-or-` em chaves salvas para impedir troca acidental com chave Groq (`gsk_`).
2. Runtime: ignorar override incompatível quando existe fallback válido por `.env`.
3. Settings API: recusar salvamento de chave incompatível com o provider selecionado.
4. Ollama: para saudações e mensagens curtas sem intenção de tool, omitir completamente `tools` e `tool_choice` da chamada ao modelo.
5. Chat input: reorganizar textarea e ações em rodapé para reduzir sobreposição entre anexo, provider e botão de envio.

**Done when**:
- `OPENROUTER_API_KEY` do `.env` autentica diretamente no OpenRouter.
- Config salva `openrouter` com chave `gsk_...` não é usada pelo runtime.
- Mensagem "oi" no Ollama não dispara `web_search`.
- Frontend compila após o ajuste de layout do input.

**Gate**:
- `cd agents && .venv/bin/python -m pytest chat/tests/test_agent.py coordinator/tests/test_agent.py shared/tests/test_ai_provider_config.py -q`
- `cd backend && npm run build`
- `cd backend && npx tsx --test tests/ai-provider-config.test.ts`
- `cd frontend && npm run build`

**Commit**: `81e6806 fix(chat): harden providers and input UX`

---

## Ordem de Execução

```
T1 (ai_provider_config) ─────────────────────┐
T2 (coordinator contracts) ──────────────────┤
                                              ├──→ T3 (coordinator agent) ──→ T4 (coordinator endpoint)
                                              │                                         │
T5 (chat contracts) ──────────────────────────┤                                         │
                                              └──→ T6 (chat agent) ──→ T7 (chat endpoint) ──→ T8 (TS proxy) ──→ T9
```

T1, T2, T5 podem ser implementados em paralelo.
T3 depende de T1 + T2.
T6 depende de T1 + T3 + T5.
T4 depende de T3.
T7 depende de T6.
T8 depende de T7 (e T4 implicitamente via T3).
T9 depende de T8.
T10 depende de T8.
T11 depende de T10 + UAT manual.
