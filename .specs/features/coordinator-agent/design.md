# Coordinator Agent — Design

## Arquitetura — Estado Final

```
Frontend (React)
  │  SSE stream  │  REST (save message, upload, etc.)
  ▼              ▼
TypeScript Backend (Fastify)
  │
  ├── Auth / JWT verification
  ├── DB operations (messages, chats, attachments, plot_artifacts)
  ├── Enrich context (userSettings, projectContext, attachment extractedText)
  ├── build ChatAgentRunRequest
  └── proxy-stream SSE ──────────────────────────────────────────┐
                                                                  ▼
                                              agents/chat/agent.py
                                              Central Chat Agent
                                              (AsyncOpenAI, streaming AG-UI)
                                                  │
                                                  ├── TOOL_CALL → run_coordinator()
                                                  │
                                                  ▼
                                          agents/coordinator/agent.py
                                          Coordinator Agent
                                          (LLM formatter + router)
                                              │
                                              ├── generate_plot  → plot/agent.py
                                              ├── web_search     → web/service.py
                                              ├── web_extract    → web/service.py
                                              ├── image_search   → image_search/service.py
                                              ├── get_weather    → weather/service.py
                                              └── open_browser   → browser/service.py

TypeScript retains:
  ├── generate_dashboard (AD-009, unchanged)
  ├── Metabase tools (AD-009, unchanged)
  └── plot-artifact SSE interceptor (intercepts TOOL_CALL_RESULT for generate_plot)
```

---

## Módulo `agents/coordinator/`

### `contracts.py`

```python
class CoordinatorAiConfig(AliasedModel):
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None

class CoordinatorAttachment(AliasedModel):
    id: str
    name: str
    mime_type: str        # alias mimeType
    size_bytes: int       # alias sizeBytes
    extracted_text: str | None = None  # alias extractedText
    processing_status: ProcessingStatus  # alias processingStatus
    processing_error: str | None = None  # alias processingError

class CoordinatorContext(AliasedModel):
    chat_id: str
    user_id: str
    locale: str = "pt-BR"
    messages: list[AgentMessage] = []
    attachments: list[CoordinatorAttachment] = []

CoordinatorTool = Literal[
    "generate_plot", "web_search", "web_extract",
    "image_search", "get_weather", "open_browser"
]

class CoordinatorRunRequest(AliasedModel):
    request_id: str
    tool: CoordinatorTool
    user_message: str        # ≤4000 chars
    context: CoordinatorContext
    ai_provider: str | None = None
    ai_config: CoordinatorAiConfig | None = None
    tool_params: dict | None = None   # bypass LLM quando presente
```

### `agent.py` — Roteamento por tool

**Passo 1 — Resolução de `ai_config`**:
```python
override = UserAiConfigOverride(
    api_key=request.ai_config.api_key,
    model=request.ai_config.model,
    base_url=request.ai_config.base_url,
) if request.ai_config else None
config = try_get_ai_provider_config_with_override(request.ai_provider, override)
```

**Passo 2 — LLM formatter (quando `tool_params` ausente e `config` disponível)**:
```python
async def _build_tool_input_with_llm(request, config) -> dict:
    # AsyncOpenAI com prompt de extração específico por tool
    # Retorna dict com campos necessários para o especialista alvo
    # Ex: generate_plot → {"prompt": "...[tabular data]...", "chartIntent": "..."}
```

Quando `config is None` (sem API key) e `tool_params` ausente, o coordinator usa extração determinística (regex/heurística) para tools simples (`get_weather`, `open_browser`, `web_extract`) ou retorna erro claro para tools que realmente precisam de LLM (`generate_plot`, `web_search`).

**Passo 3 — Roteadores**:

| Tool | Input construído | Função chamada |
|------|-----------------|----------------|
| `generate_plot` | `PlotRunRequest` com `prompt` = intent + tabular data, `attachments`, `ai_provider`, override | `run_plot_request(request, composition)` — composition criada com override |
| `web_search` | `WebSearchInput(query=...)` | `run_web_search(input, config)` |
| `web_extract` | `WebExtractInput(url=...)` | `run_web_extract(input, config)` |
| `image_search` | target attachment + user_question | `run_image_search_agent(user_question, hints, target)` com override |
| `get_weather` | location string | `run_weather_operation(location)` |
| `open_browser` | url string | `run_browser_operation(url)` |

---

## Extensão `shared/ai_provider_config.py`

```python
@dataclass(slots=True)
class UserAiConfigOverride:
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None

def get_ai_provider_config_with_override(
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> AiProviderConfig:
    base = get_ai_provider_config(preferred_provider)
    if not override:
        return base
    return AiProviderConfig(
        provider=base.provider,
        api_key=override.api_key or base.api_key,
        base_url=override.base_url or base.base_url,
        model=override.model or base.model,
        default_headers=base.default_headers,
    )

def try_get_ai_provider_config_with_override(
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> AiProviderConfig | None:
    try:
        return get_ai_provider_config_with_override(preferred_provider, override)
    except RuntimeError:
        return None
```

Uso nos especialistas:
- `plot/agent.py`: `_make_openai_client(preferred_provider, override)` usa `try_get_ai_provider_config_with_override`
- `image_search/service.py`: `run_image_search_agent(user_question, hints, target, preferred_provider=None, override=None)`

---

## Módulo `agents/chat/`

### `contracts.py`

```python
class ChatContext(AliasedModel):
    chat_id: str
    user_id: str
    locale: str = "pt-BR"
    project_context: str | None = None       # pré-computado pelo TypeScript
    user_instructions: str | None = None     # preferências do usuário
    messages: list[ChatEnrichedMessage]      # mensagens com attachments inline

class ChatEnrichedMessage(AliasedModel):
    id: str | None = None
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    attachments: list[CoordinatorAttachment] = []

class ChatAgentRunRequest(AliasedModel):
    request_id: str
    thread_id: str
    run_id: str
    context: ChatContext
    ai_provider: str | None = None
    ai_config: CoordinatorAiConfig | None = None

class AgUiEventType(str, Enum):
    RUN_STARTED = "RUN_STARTED"
    TEXT_MESSAGE_START = "TEXT_MESSAGE_START"
    TEXT_MESSAGE_CONTENT = "TEXT_MESSAGE_CONTENT"
    TEXT_MESSAGE_END = "TEXT_MESSAGE_END"
    TOOL_CALL_START = "TOOL_CALL_START"
    TOOL_CALL_ARGS = "TOOL_CALL_ARGS"
    TOOL_CALL_END = "TOOL_CALL_END"
    TOOL_CALL_RESULT = "TOOL_CALL_RESULT"
    RUN_FINISHED = "RUN_FINISHED"
    RUN_ERROR = "RUN_ERROR"
```

### `agent.py` — Loop de streaming

```python
async def stream_chat_reply(
    request: ChatAgentRunRequest,
) -> AsyncGenerator[str, None]:
    """Yields AG-UI SSE lines (data: <json>\n\n)"""
    
    config = get_ai_provider_config_with_override(request.ai_provider, override)
    client = AsyncOpenAI(api_key=config.api_key, base_url=config.base_url, ...)
    
    model_messages = _build_model_messages(request)  # system + context + history
    
    yield _sse_event(AgUiEventType.RUN_STARTED, ...)
    assistant_msg_id = str(uuid4())
    yield _sse_event(AgUiEventType.TEXT_MESSAGE_START, messageId=assistant_msg_id, role="assistant")
    
    while True:
        stream = await client.chat.completions.create(
            model=config.model,
            messages=model_messages,
            tools=CHAT_TOOL_DEFINITIONS,   # OpenAI function schema para cada tool
            tool_choice="auto",
            stream=True,
            temperature=0.7,
        )
        
        # Process stream chunks → TEXT_MESSAGE_CONTENT / TOOL_CALL_* events
        content_parts, tool_calls = await _process_stream(stream, yield_fn)
        
        if not tool_calls:
            break  # assistant respondeu sem tool call
        
        # Execute cada tool call via coordinator
        for tool_call in tool_calls:
            yield _sse_event(AgUiEventType.TOOL_CALL_END, toolCallId=tool_call.id)
            
            coordinator_request = CoordinatorRunRequest(
                tool=tool_call.name,
                user_message=tool_call.arguments_str,
                context=_coordinator_context(request.context),
                ai_provider=request.ai_provider,
                ai_config=request.ai_config,
            )
            result = await run_coordinator(coordinator_request)
            result_json = json.dumps(result)
            
            yield _sse_event(AgUiEventType.TOOL_CALL_RESULT,
                messageId=str(uuid4()), toolCallId=tool_call.id,
                role="tool", content=result_json)
            
            model_messages.append(tool_result_message(tool_call, result_json))
    
    yield _sse_event(AgUiEventType.TEXT_MESSAGE_END, messageId=assistant_msg_id)
    yield _sse_event(AgUiEventType.RUN_FINISHED, ...)
```

`CHAT_TOOL_DEFINITIONS`: array de tool schemas OpenAI para `generate_plot`, `web_search`, `web_extract`, `image_search`, `get_weather`, `open_browser` — espelha `modelTools` de `backend/src/tools/index.ts`.

### Endpoint `/agents/chat/run`

```python
@app.post("/agents/chat/run")
async def run_chat(request: ChatAgentRunRequest):
    return StreamingResponse(
        stream_chat_reply(request),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
```

---

## TypeScript — Proxy Fino

### `chat.controller.ts` — `streamAgUiChatReply` simplificado

```typescript
// Responsabilidades que FICAM no TypeScript:
// 1. JWT verification
// 2. DB: userSettings, projectContext, enriched messages, attachments
// 3. Montar ChatAgentRunRequest com contexto pré-processado
// 4. Proxy SSE stream de /agents/chat/run para o frontend
// 5. Interceptar TOOL_CALL_RESULT de generate_plot → persistPlotArtifact

async function streamAgUiChatReply(request, reply) {
    const user = await verifyAuth(request, reply);
    const userSettings = await getUserSettings(user.id);
    const projectContext = await getProjectContextForChat(chatId, user.id);
    const enrichedMessages = await enrichMessagesWithAttachments(messages, context);
    const userAiConfig = await getUserAiConfig(user.id, selectedAiProvider);

    const chatRequest: ChatAgentRunRequest = {
        request_id: randomUUID(),
        thread_id: chatId,
        run_id: runId,
        context: {
            chat_id: chatId,
            user_id: user.id,
            locale: 'pt-BR',
            project_context: buildProjectContextString(projectContext),
            user_instructions: userSettings.instructions,
            messages: enrichedMessages,
        },
        ai_provider: selectedAiProvider,
        ai_config: userAiConfig ? {
            api_key: userAiConfig.apiKey,
            model: userAiConfig.model,
            base_url: userAiConfig.baseUrl,
        } : undefined,
    };

    // Proxy SSE stream com interceptação de generate_plot
    await proxyChatStream(chatRequest, reply, encoder, { chatId, userId: user.id });
}
```

### `proxyChatStream` — Interceptação de artefatos

```typescript
async function proxyChatStream(request, reply, encoder, context) {
    const response = await fetch(getChatAgentUrl(), { body: JSON.stringify(request), ... });
    
    for await (const line of readSSELines(response.body)) {
        const event = parseSSEEvent(line);
        
        if (event.type === 'TOOL_CALL_RESULT' && isGeneratePlotResult(event.content)) {
            // Persiste PNG no banco e substitui base64 por artifactId
            const modified = await interceptPlotResult(event, context);
            reply.raw.write(encoder.encode(modified));
        } else {
            reply.raw.write(encoder.encode(event));
        }
    }
}
```

### O que é REMOVIDO do TypeScript

- `streamAgentReplyWithTools` em `ai.service.ts` (substituída pelo proxy)
- `executeTool` para tools migradas (generate_plot, web_*, image_search, weather, browser)
- `getAiClient` / `getAiModelForProvider` usadas pelo loop de streaming (permanecem apenas para `generateChatTitle` e `repairToolArgs`)
- `maybeRepairToolArgs` — migrado para Python no chat agent

**Permanece no TypeScript:**
- `generate_dashboard` tool completa (AD-009)
- Metabase tools (AD-009)
- `persistPlotArtifact` (chamado pelo interceptor)
- `generateChatTitle`
- Todos os endpoints REST de chat (mensagens, attachments, etc.)

---

## Decisões de Design

**Por que `AsyncOpenAI` diretamente no agente central e não `Agent.run()` do agent-framework?**
O agent-framework usa `agent.run()` como chamada one-shot sem streaming. O loop de streaming do chat precisa de acesso direto ao stream de `chat.completions.create` para emitir eventos AG-UI chunk a chunk. Usar `AsyncOpenAI` diretamente é o padrão correto — é exatamente o que o TypeScript faz. As tool definitions são definidas como schema OpenAI (não como `FunctionTool`) para consistência.

**Por que TypeScript intercepta TOOL_CALL_RESULT de generate_plot e não Python persiste?**
Python não tem acesso ao banco SQLite/PostgreSQL do projeto. TypeScript já tem toda a lógica de `persistPlotArtifact`. O interceptor TypeScript é o ponto de integração limpo: Python retorna PNG base64, TypeScript persiste e envia `artifactId` ao frontend — sem duplicar acesso ao BD.

**Por que manter `generate_dashboard` no TypeScript?**
AD-009: a decisão de migrar `generate_dashboard` está adiada. O interceptor proxy ignora sua `TOOL_CALL_RESULT` (que não tem PNG base64 para persistir no mesmo fluxo) — `generate_dashboard` continua sendo executado pelo TypeScript como tool registrada no `CHAT_TOOL_DEFINITIONS` via `executeTool`.

**Por que `project_context` e `user_instructions` são pré-computados no TypeScript?**
Evitar acesso ao BD dentro do Python. TypeScript serializa o contexto do projeto como string e envia no request. Python só precisa incluir no `system` message.

**Por que `tool_params` no CoordinatorRunRequest?**
Permite que o agente central envie parâmetros já estruturados (ex.: `targetAttachmentId` para plots) quando o LLM os gerou corretamente. O coordinator pula o passo de extração LLM e chama o especialista diretamente — menor latência para casos bem definidos.
