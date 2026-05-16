# Tasks: Agent Bugs Fix

**Feature:** agent-bugs-fix  
**Spec:** spec.md  
**Gate global:** `cd agents && .venv/bin/pytest --tb=short -q` → todos passando (≥ 92 testes, baseline pós-T4)

---

## Task Map (dependências)

```
T1 (contracts) → T2 (coordinator) → T3 (browser)
T1             → T4 (testes)
T2             → T4
T3             → T4
```

---

## T1 — Corrigir tipos de `content` em `ChatEnrichedMessage` e `AgentMessage`

**Arquivo:** `agents/chat/contracts.py`, `agents/plot/contracts.py`

**O que fazer:**

Em `agents/chat/contracts.py`, linha `content: str`, mudar para:
```python
content: str | list
```

Em `agents/plot/contracts.py`, `AgentMessage.content: str`, mudar para:
```python
content: str | list
```

**Por quê:** TypeScript envia `content` como array OpenAI quando há imagens. Python rejeita → 422. O chat agent precisa aceitar ambos os formatos e repassar ao LLM (OpenAI API aceita `str | list` nativamente).

**Verificação:** `ChatAgentRunRequest` aceita mensagens com `content` array sem erro de validação.

**Gate:** Testes existentes continuam passando.

---

## T2 — Corrigir roteamento de `image_search` e `generate_plot` no coordinator

**Arquivo:** `agents/coordinator/agent.py`

### T2a — Helpers de extração de conteúdo

Adicionar duas funções privadas no topo do arquivo:

```python
def _extract_text_from_content(content: str | list) -> str:
    """Extrai texto de content string ou lista de partes OpenAI."""
    if isinstance(content, str):
        return content
    for part in content:
        if isinstance(part, dict) and part.get("type") == "text":
            return part.get("text", "")
    return ""

def _extract_image_base64_from_messages(messages: list) -> str:
    """Percorre mensagens em ordem reversa e retorna o primeiro base64 de image_url encontrado."""
    for msg in reversed(messages):
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if isinstance(part, dict) and part.get("type") == "image_url":
                url = part.get("image_url", {}).get("url", "")
                if url.startswith("data:") and ";base64," in url:
                    return url.split(";base64,", 1)[1]
    return ""
```

### T2b — Fix `generate_plot`

No bloco `if tool == "generate_plot":`:

1. Substituir `prompt=tool_input.get("prompt", request.user_message)` por:
```python
# LLM retorna "userRequest" (camelCase da tool definition)
user_request = tool_input.get("userRequest") or tool_input.get("prompt") or ""
# Usa conteúdo enriquecido da última mensagem do usuário (inclui <attached_files_context>)
enriched_text = ""
for msg in reversed(request.context.messages):
    if msg.role == "user":
        enriched_text = _extract_text_from_content(msg.content)
        break
plot_prompt = user_request + ("\n\n" + enriched_text if enriched_text else "") or request.user_message
```

2. `conversation_context` no `PlotRunRequest` já está correto — só usar `plot_prompt` como `prompt`.

**Por quê:** LLM retorna `userRequest` (camelCase), não `prompt`. Sem o conteúdo enriquecido, o `prompt` não tem os dados do attachment (CSV/TSV embutido em `<attached_files_context>`), então `load_dataframe` falha com `NO_DATA`.

### T2c — Fix `image_search`

No bloco `elif tool == "image_search":`:

1. Fixar lookup de attachment ID (camelCase do LLM vs snake_case esperado):
```python
target_id = tool_input.get("targetAttachmentId") or tool_input.get("target_attachment_id")
```

2. Extrair base64 da imagem das mensagens:
```python
base64_content = _extract_image_base64_from_messages(request.context.messages)
```

3. Usar `base64_content` no `ImageSearchTarget`:
```python
target = ImageSearchTarget(
    attachmentId=att.id,
    originalName=att.name,
    mimeType=att.mime_type,
    messageId=None,
    base64Content=base64_content,
)
```

**Por quê:** `base64Content=""` desabilita a análise visual LLM. A chave snake_case não existe nos args do LLM → attachment never found.

**Gate:** Testes existentes continuam passando.

---

## T3 — Fazer browser service buscar conteúdo da página

**Arquivos:** `agents/browser/contracts.py`, `agents/browser/service.py`

### T3a — Adicionar campo `text` em `BrowserOutput`

Em `agents/browser/contracts.py`:
```python
class BrowserOutput(AliasedModel):
    success: bool
    message: str
    text: str | None = None      # conteúdo extraído da página
    title: str | None = None     # título da página
    final_url: str | None = Field(default=None, alias="finalUrl")
```

### T3b — Implementar fetch em `browser/service.py`

Substituir `run_browser_operation` para delegar ao `run_web_extract`:

```python
from web.contracts import WebExtractInput
from web.service import run_web_extract

async def run_browser_operation(url: str) -> BrowserOutput:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return BrowserOutput(success=False, message="Somente URLs HTTP(S) sao permitidas.")
    if not parsed.netloc:
        return BrowserOutput(success=False, message="URL invalida para browser tool.")
    try:
        extract = await run_web_extract(WebExtractInput(url=url))
        return BrowserOutput(
            success=extract.success,
            message=extract.message,
            text=extract.text,
            title=extract.title,
            finalUrl=extract.final_url,
        )
    except Exception as exc:
        return BrowserOutput(success=False, message=f"Falha ao acessar a pagina: {exc}")
```

**Atenção:** `run_browser_operation` passa a ser `async`. Verificar que o chamador em `app.py` (`run_browser_operation`) já é chamado dentro de uma rota async, e que o coordinator também usa `await`.

**Arquivos a verificar/atualizar:**
- `agents/app.py` linha `output = run_browser_operation(request.input.url)` → `output = await run_browser_operation(...)`
- `agents/coordinator/agent.py` linha `result = run_browser_operation(tool_input["url"])` → `result = await run_browser_operation(...)`

**Gate:** Testes `browser/tests/test_app.py` continuam passando (mock de `run_browser_operation` já abstrai a chamada). Testes existentes passando.

---

## T4 — Atualizar/adicionar testes para cobrir os fixes

**Arquivos:** `agents/chat/tests/test_contracts.py`, `agents/coordinator/tests/test_agent.py`, `agents/browser/tests/test_app.py`

### T4a — `chat/tests/test_contracts.py`

Adicionar teste verificando que `ChatAgentRunRequest` aceita `content` como lista:
```python
def test_chat_enriched_message_accepts_list_content():
    msg = ChatEnrichedMessage(
        role="user",
        content=[{"type": "text", "text": "oi"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,abc"}}],
    )
    assert isinstance(msg.content, list)
```

### T4b — `coordinator/tests/test_agent.py`

Adicionar testes:
- `test_extract_text_from_content_string` — str retorna str
- `test_extract_text_from_content_list` — lista extrai text part
- `test_extract_image_base64_from_messages` — extrai base64 de image_url
- `test_image_search_uses_camelcase_attachment_id` — `targetAttachmentId` é reconhecido
- `test_generate_plot_uses_user_request_key` — `userRequest` é usado como prompt base

### T4c — `browser/tests/test_app.py`

Atualizar mock de `_fake_run_browser_operation` para ser `async def` e retornar `BrowserOutput` com `text` e `title`.

**Gate:** `pytest --tb=short -q` → ≥ 84 + novos testes passando, 0 falhas.

---

## Ordem de execução

| Ordem | Task | Estimativa |
|-------|------|------------|
| 1 | T1 — Tipos `content` | 5 min |
| 2 | T2a — Helpers coordinator | 5 min |
| 3 | T2b — Fix generate_plot | 10 min |
| 4 | T2c — Fix image_search | 10 min |
| 5 | T3a — BrowserOutput contracts | 5 min |
| 6 | T3b — browser service async + callers | 10 min |
| 7 | T4 — Testes | 15 min |

**Total estimado:** ~60 min

---

## Critério de Done (T1-T4 — COMPLETO)

- [x] R-01: Mensagem com imagem não retorna 422
- [x] R-02: Chat não trava após image_search (fix anterior de type)
- [x] R-03: image_search recebe base64 da imagem
- [x] R-04: generate_plot usa prompt com dados de attachment
- [x] R-05: generate_plot funciona com CSV em attachment
- [x] R-06: open_browser retorna conteúdo da página
- [x] R-07: `pytest -q` ≥ 84 testes passando (92 pós-T4)

---

## Wave 2 — Bugs descobertos pós-T4 (via grill-me, 2026-05-16)

### T5 — Fix crash em `_should_disable_tools_for_message` e `user_message` com content list

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

1. Adicionar helper local no topo do arquivo (após imports, antes das funções):
```python
def _extract_text_from_content(content: str | list) -> str:
    if isinstance(content, str):
        return content
    for part in content:
        if isinstance(part, dict) and part.get("type") == "text":
            return part.get("text", "")
    return ""
```

2. Linha 164 — substituir:
```python
latest_user_message = (message.content or "").strip()
```
por:
```python
latest_user_message = _extract_text_from_content(message.content or "").strip()
```

3. Linha 298 — substituir:
```python
user_message=request.context.messages[-1].content if request.context.messages else "",
```
por:
```python
user_message=_extract_text_from_content(request.context.messages[-1].content) if request.context.messages else "",
```

**Por quê:** Após T1, `content` pode ser list. `(non-empty-list or "")` retorna a lista; `.strip()` em lista → AttributeError. Também: `user_message: str` no `CoordinatorRunRequest` rejeitaria uma lista.

**Gate:** `pytest --tb=short -q` ≥ 92 passando, 0 falhas.

---

### T6 — Fix generate_plot sem gráfico: remover `messageId` sintético do TOOL_CALL_RESULT

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

Linha 321-327 — no `yield _sse_event(AgUiEventType.TOOL_CALL_RESULT.value, ...)`, remover o parâmetro `messageId`:

```python
yield _sse_event(
    AgUiEventType.TOOL_CALL_RESULT.value,
    toolCallId=tool_call["id"],
    role="tool",
    content=tool_content,
)
```

**Por quê:** O proxy TypeScript (`chat-proxy.service.ts`) passa `messageId` ao `persistPlotArtifact`. A função `assertMessageBelongsToChat` faz query no banco pelo ID `"tool-{tool_call_id}"` — esse ID sintético não existe na tabela `messages` → exceção → catch externo envia frame bruto com `png_base64` → `parsePlotImageToolResult` no frontend não reconhece → nenhum gráfico exibido.

**Gate:** `pytest --tb=short -q` ≥ 92 passando.

---

### T7 — Fix generate_plot CSV loop: case-insensitive column matching

**Arquivo:** `agents/plot/agent.py`

**O que fazer:**

Na função `_run_llm_plot_task`, após obter `spec`, normalizar os nomes de coluna antes da validação:

```python
# Antes da validação de spec.x / spec.y, adicionar:
columns_lower = {c.lower(): c for c in columns}
if spec.x:
    actual_x = columns_lower.get(spec.x.lower())
    if actual_x is None:
        raise PlotPlanningError(
            PlotError(
                code="UNSUPPORTED_DATA",
                cause=f"Column '{spec.x}' not found in dataset.",
                recoverable=False,  # não-recuperável: evita loop infinito
                clarificationPrompt=f"Coluna '{spec.x}' nao encontrada. Disponiveis: {', '.join(columns)}.",
            )
        )
    spec = spec.model_copy(update={"x": actual_x})
if spec.y:
    actual_y = columns_lower.get(spec.y.lower())
    if actual_y is None:
        raise PlotPlanningError(
            PlotError(
                code="UNSUPPORTED_DATA",
                cause=f"Column '{spec.y}' not found in dataset.",
                recoverable=False,
                clarificationPrompt=f"Coluna '{spec.y}' nao encontrada. Disponiveis: {', '.join(columns)}.",
            )
        )
    spec = spec.model_copy(update={"y": actual_y})
```

Remover (ou manter como dead code nunca atingido) as verificações case-sensitive originais das linhas 114-129.

**Por quê:** LLM retorna coluna com case diferente (ex: `"date"` quando o CSV tem `"Date"`). Validação case-sensitive falha → `PlotPlanningError(recoverable=True)` → chat agent retorna tool result de erro → LLM vê `"recoverable": true` → gera novo tool call → loop infinito. Dois fixes: normalização elimina a maioria dos erros; `recoverable=False` quebra o loop se ainda ocorrer.

**Gate:** `pytest --tb=short -q` ≥ 92 passando.

---

### T8 — Fix context pollution: strip image_url de mensagens não-recentes em `_build_model_messages`

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

Substituir a função `_build_model_messages` para filtrar partes `image_url` de todas as mensagens exceto a última do usuário:

```python
def _build_model_messages(request: ChatAgentRunRequest) -> list[dict]:
    model_messages: list[dict] = [{"role": "system", "content": TOOL_USE_GUIDANCE}]
    if request.context.user_instructions:
        model_messages.append({"role": "system", "content": request.context.user_instructions})
    if request.context.project_context:
        model_messages.append({"role": "system", "content": request.context.project_context})

    messages = request.context.messages
    last_user_idx = next(
        (i for i in reversed(range(len(messages))) if messages[i].role == "user"),
        None,
    )
    for i, message in enumerate(messages):
        content = message.content
        if isinstance(content, list) and i != last_user_idx:
            content = [p for p in content if isinstance(p, dict) and p.get("type") != "image_url"]
            if not content:
                content = ""
            elif len(content) == 1 and content[0].get("type") == "text":
                content = content[0].get("text", "")
        model_messages.append({"role": message.role, "content": content})
    return model_messages
```

**Por quê:** Após T1 fix, mensagens com imagem passam validação e ficam no histórico. `_build_model_messages` enviava o base64 completo (potencialmente MB de dados) para cada chamada LLM, poluindo o contexto e aumentando custo/latência. Apenas a mensagem atual do usuário precisa da imagem.

**Gate:** `pytest --tb=short -q` ≥ 92 passando.

---

## Ordem de execução Wave 2

| Ordem | Task | Depends | Estimativa |
|-------|------|---------|------------|
| 1 | T5 — crash _should_disable_tools | — | 5 min |
| 2 | T6 — remove messageId TOOL_CALL_RESULT | — | 3 min |
| 3 | T7 — case-insensitive columns | — | 10 min |
| 4 | T8 — strip image_url context | T5 (usa _extract_text_from_content) | 5 min |

T5, T6, T7 paralelos. T8 após T5 (reusa helper).

## Critério de Done Wave 2

- [ ] R-08: image_search não crasha com content lista
- [ ] R-09: generate_plot exibe gráfico (sem loop, sem frame bruto)
- [ ] R-10: generate_plot com CSV converge (não loopa)
- [ ] R-11: Mensagens antigas não enviam base64 ao LLM
- [ ] R-12: `pytest -q` ≥ 92 testes passando, 0 falhas

---

## Wave 3 — Robustez e observabilidade (via grill-with-docs, 2026-05-16)

**Contexto:** Testes de Wave 1+2 passam mas tools continuam falhando em produção.
Diagnóstico: (1) loop do generate_plot não é quebrado por código — depende do LLM obedecer
`recoverable: false`; (2) image_search e open_browser não têm valor suficiente para manter;
(3) sem logs, impossível saber o que chega às LLMs das tools.

**Decisões de design registradas:**
- D-06: Limite de 2 chamadas por tool no chat agent (por tool, não global) — garante que o loop
  quebre por código independente do modelo usado.
- D-07: image_search e open_browser removidos do `CHAT_TOOL_DEFINITIONS` apenas — módulos
  preservados para evitar quebra de imports.
- D-08: Logs em stdout com prefixos `[CHAT]`, `[COORDINATOR]`, `[PLOT]` — diagnóstico de runtime
  sem dependência de infraestrutura de log.

---

### T9 — Limite de tentativas por tool no chat agent

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

1. Adicionar constante no topo do arquivo (após imports):
```python
_MAX_TOOL_CALLS_PER_NAME = 2
```

2. Antes do `while True:`, inicializar contador:
```python
tool_call_counts: dict[str, int] = {}
```

3. Dentro do `for tool_call in completed_tool_calls:`, antes de executar o tool:
```python
tool_name = tool_call["name"]
tool_call_counts[tool_name] = tool_call_counts.get(tool_name, 0) + 1
if tool_call_counts[tool_name] > _MAX_TOOL_CALLS_PER_NAME:
    yield _sse_event(
        AgUiEventType.TEXT_MESSAGE_CONTENT.value,
        messageId=assistant_message_id,
        delta=f"Não foi possível completar '{tool_name}' após {_MAX_TOOL_CALLS_PER_NAME} tentativas.",
    )
    tool_calls_by_index.clear()  # força saída do while True na próxima checagem
    break
```

4. Após o `for tool_call in completed_tool_calls:`, adicionar checagem:
```python
if not tool_calls_by_index:
    break
```

**Por quê:** O `while True:` só sai quando o LLM não emite tool calls. Se o LLM continua
chamando `generate_plot` mesmo com `recoverable: false` no resultado, o loop nunca termina.
O limite por código garante saída independente do modelo.

**Gate:** Testes existentes continuam passando. Loop manual de generate_plot com CSV quebra
após 2 tentativas.

---

### T10 — Remover image_search e open_browser do CHAT_TOOL_DEFINITIONS

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

Remover os dois blocos de `CHAT_TOOL_DEFINITIONS` correspondentes a `image_search` e
`open_browser`. Manter os módulos Python intactos.

**Por quê:** image_search não encontra imagem anexada mesmo com o fix de base64. open_browser
não agrega valor além do web_extract. Remover do tool list é suficiente e reversível (D-07).

**Gate:** `CHAT_TOOL_DEFINITIONS` contém apenas `generate_plot`, `web_search`, `web_extract`,
`get_weather`. Testes existentes passando.

---

### T11 — Logs de diagnóstico em stdout

**Arquivos:** `agents/chat/agent.py`, `agents/coordinator/agent.py`, `agents/plot/agent.py`,
`agents/plot/data_loader.py`

**O que fazer:**

**`chat/agent.py`** — logar tentativa de tool call e contagem:
```python
print(f"[CHAT] tool_call: name={tool_name} attempt={tool_call_counts[tool_name]}", flush=True)
```

**`coordinator/agent.py`** — logar tool recebida e tool_input resolvido:
```python
print(f"[COORDINATOR] tool={tool} tool_input={json.dumps(tool_input)[:500]}", flush=True)
```

Para generate_plot, logar também o plot_prompt:
```python
print(f"[COORDINATOR][PLOT] plot_prompt={plot_prompt[:500]!r}", flush=True)
```

**`plot/data_loader.py`** — logar resultado do load_dataframe (sucesso ou erro):
```python
# no início de load_dataframe, após _parse_text:
print(f"[PLOT] load_dataframe: inline={'found' if inline is not None else 'none'} attachments={len(request.attachments)}", flush=True)
```

**`plot/agent.py`** — logar PlotRunResponse ao final de _run_llm_plot_task:
```python
print(f"[PLOT] response: status=ready columns={columns} spec={spec.model_dump()}", flush=True)
```

E em run_plot_request, logar erros:
```python
except (PlotDataError, PlotPlanningError) as error:
    print(f"[PLOT] error: code={error.error.code} recoverable={error.error.recoverable} cause={error.error.cause}", flush=True)
```

**Por quê:** Sem logs, impossível saber se o `plot_prompt` chega com o CSV, se `attachments`
está vazio, ou qual erro o LLM está vendo. Logs em stdout com `flush=True` são visíveis
imediatamente no terminal de desenvolvimento.

**Gate:** Ao rodar manualmente um pedido de plot, stdout mostra linhas `[CHAT]`,
`[COORDINATOR]`, `[PLOT]` com os valores esperados.

---

### T12 — Deletar testes triviais

**Arquivos:** ver lista abaixo

**Critério de deleção:** teste que apenas verifica que uma função foi chamada (mock puro),
ou que testa validação de campo Pydantic que já está coberta pelo próprio Pydantic.

**Manter obrigatoriamente:**
- `plot/tests/test_data_loader.py` — lógica de parsing CSV/TSV/markdown
- `plot/tests/test_planner.py` — lógica de planejamento de plot
- `plot/tests/test_renderer.py` — lógica de renderização
- `plot/tests/test_agent.py` — fluxo do agente de plot
- `plot/tests/test_contracts.py` — validadores customizados (model_validator)
- `coordinator/tests/test_agent.py` — helpers de extração e roteamento

**Avaliar e deletar se triviais:**
- `chat/tests/test_app.py` — se só verifica que a rota chama stream_chat_reply
- `chat/tests/test_contracts.py` — manter só testes com lógica não-óbvia
- `coordinator/tests/test_app.py` — se só verifica que a rota retorna 200
- `coordinator/tests/test_contracts.py` — deletar se só testa campos Pydantic
- `browser/tests/test_app.py` — deletar (open_browser removido das tools)
- `image_search/tests/test_app.py` — deletar (image_search removido das tools)
- `weather/tests/test_app.py` — avaliar se tem lógica real
- `tests/test_health.py` — deletar (testa apenas `/health` retorna 200)

**Gate:** `pytest -q` continua passando. Número total de testes reduzido.

---

## Ordem de execução Wave 3

| Ordem | Task | Depends | Estimativa |
|-------|------|---------|------------|
| 1 | T9 — retry limit por tool | — | 10 min |
| 2 | T10 — remover image_search e open_browser | — | 5 min |
| 3 | T11 — logs stdout | — | 15 min |
| 4 | T12 — deletar testes triviais | T9, T10 (não quebrar o que resta) | 20 min |

T9, T10, T11 paralelos. T12 após os três.

### T13 — Strip pngBase64 do contexto do LLM para generate_plot

**Arquivo:** `agents/chat/agent.py`

**O que fazer:**

Após `tool_result = await run_coordinator(coordinator_request)`, separar o conteúdo enviado
ao TypeScript do conteúdo adicionado ao `model_messages`:

```python
if tool_name == "generate_plot" and tool_result.get("status") == "ready":
    model_result = {k: v for k, v in tool_result.items() if k != "pngBase64"}
    model_result["message"] = "Gráfico gerado e exibido com sucesso."
    model_content = json.dumps(model_result, ensure_ascii=False)
else:
    model_content = tool_content

# TOOL_CALL_RESULT SSE → TypeScript recebe tool_content completo (com pngBase64)
# model_messages → LLM recebe model_content sem pngBase64
```

**Por quê:** Diagnóstico via logs (2026-05-16) revelou que o plot é gerado com sucesso na
primeira tentativa, mas o LLM vê o `pngBase64` no tool result e não entende que o gráfico
foi exibido ao usuário — chama `generate_plot` de novo. Stripping o blob e substituindo
por `"Gráfico gerado e exibido com sucesso."` faz o LLM parar na primeira tentativa.

**Gate:** `pytest -q` 85 passando. Logs mostram apenas 1 `tool_call: name=generate_plot attempt=1`.

---

## Ordem de execução Wave 3

| Ordem | Task | Depends | Estimativa |
|-------|------|---------|------------|
| 1 | T9 — retry limit por tool | — | 10 min |
| 2 | T10 — remover image_search e open_browser | — | 5 min |
| 3 | T11 — logs stdout | — | 15 min |
| 4 | T12 — deletar testes triviais | T9, T10 | 20 min |
| 5 | T13 — strip pngBase64 do LLM context | T11 (diagnóstico via logs) | 10 min |

T9, T10, T11 paralelos. T12 após os três. T13 após diagnóstico.

## Critério de Done Wave 3

- [x] R-13: generate_plot loop quebra após 2 tentativas com mensagem de erro visível
- [x] R-14: image_search e open_browser não aparecem como opções para o LLM
- [x] R-15: stdout mostra `[CHAT]`, `[COORDINATOR]`, `[PLOT]` em cada tool call
- [x] R-16: testes triviais deletados, `pytest -q` ainda passa
- [x] R-17: generate_plot com CSV converge em 1 tentativa (LLM não vê png_base64)
- [x] R-18: markdown table infere tipos numéricos (Habitantes como int, não str)
- [x] R-19: modelo não adiciona imagem quebrada nem disclaimer de visualização
