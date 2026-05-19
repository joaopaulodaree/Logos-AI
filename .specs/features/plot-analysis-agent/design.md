# Plot Analysis Agent — Design

**Feature:** plot-analysis-agent  
**Spec:** [spec.md](spec.md)  
**Status:** Design aprovado  
**Last Updated:** 2026-05-18  

---

## Arquitetura — Posição do `plot_analysis` no sistema

```
Frontend (React)
  │
  ▼
TypeScript Backend (Fastify, porta 3001)
  │  Auth / JWT / DB / persist artefatos
  └── proxy SSE ──────────────────────────────────────────────┐
                                                              ▼
                                          agents/chat/agent.py   (porta 8000)
                                          Loop de streaming AG-UI
                                              │
                                              │  LLM decide chamar analyze_plot
                                              ▼
                                          run_coordinator()
                                              │
                                              ▼
                          agents/coordinator/agent.py
                          case "analyze_plot"
                              │
                              │  extrai base64 das mensagens
                              │  monta PlotAnalysisTarget
                              ▼
                          agents/plot_analysis/service.py
                          run_plot_analysis_agent()
                              │
                              ├── LLM disponível → AsyncOpenAI com image_url
                              │   └── parseia JSON → PlotAnalysisOutput(success=True)
                              │
                              └── sem LLM → fallback PlotAnalysisOutput(success=False)
                              
                          resultado sobe como dict
                          → TOOL_CALL_RESULT no stream SSE
                          → TypeScript proxy encaminha ao frontend
```

**Diferença chave em relação ao `generate_plot`:**  
O `generate_plot` retorna `png_base64`, que o TypeScript intercepta para persistir no banco antes de encaminhar ao frontend. O `analyze_plot` retorna apenas JSON textual — sem binários, sem interceptação TypeScript, sem persistência extra. O resultado flui diretamente no SSE como qualquer outra tool.

**O TypeScript não precisa mudar.** `tools/index.ts` só registra tools que o TypeScript executa diretamente (`generate_dashboard`, `generate_plot`). `analyze_plot` é executado inteiramente em Python.

---

## Módulo `agents/plot_analysis/`

### Estrutura de arquivos

```
agents/plot_analysis/
├── __init__.py
├── contracts.py
├── service.py
└── tests/
    ├── __init__.py
    └── test_plot_analysis.py
```

### `contracts.py` — Modelos Pydantic

```python
PlotAnalysisConfidence = Literal["low", "medium", "high"]

class PlotAnalysisTarget(AliasedModel):
    attachmentId: str
    originalName: str
    mimeType: str                    # "image/png" | "image/jpeg" | "image/webp"
    messageId: str | None = None
    base64Content: str               # conteúdo bruto, sem prefixo data:...;base64,

class PlotAnalysisInput(AliasedModel):
    userQuestion: str
    target: PlotAnalysisTarget

class PlotAnalysisAxes(AliasedModel):
    x: str | None = None             # rótulo do eixo X, se visível
    y: str | None = None             # rótulo do eixo Y, se visível

class PlotAnalysisDataPoint(AliasedModel):
    label: str                       # ex: "Janeiro", "Categoria A"
    value: str                       # ex: "1.200", "42%"

class PlotAnalysisOutput(AliasedModel):
    success: bool
    message: str
    chartType: str | None = None     # "bar" | "line" | "pie" | "scatter" | ...
    title: str | None = None         # título visível no gráfico
    axes: PlotAnalysisAxes | None = None
    summary: str | None = None       # parágrafo descritivo
    insights: list[str] = []         # até 5 observações relevantes
    dataPoints: list[PlotAnalysisDataPoint] = []  # valores extraídos
    confidence: PlotAnalysisConfidence = "low"

class PlotAnalysisRunRequest(AliasedModel):
    request_id: str
    input: PlotAnalysisInput
    ai_provider: str | None = None
    ai_config: dict | None = None    # {"apiKey": ..., "model": ..., "baseUrl": ...}

class PlotAnalysisRunResponse(AliasedModel):
    output: PlotAnalysisOutput
```

**Por que `ai_config: dict` em vez de um modelo tipado?**  
O endpoint direto (`/agents/plot-analysis/run`) é chamado ocasionalmente por testes manuais ou integrações externas onde o schema do override pode variar. O coordinator já resolve o override antes de chamar `run_plot_analysis_agent()` — o campo `dict` é apenas para o endpoint REST direto, que converte para `UserAiConfigOverride` internamente.

---

### `service.py` — Fluxo de execução

```
run_plot_analysis_agent(user_question, target, preferred_provider, override)
    │
    ├── try_get_ai_provider_config_with_override(preferred_provider, override)
    │       │
    │       ├── config obtido → _analyze_with_llm(target, user_question, config)
    │       │       │
    │       │       ├── AsyncOpenAI com image_url (data:{mimeType};base64,{content})
    │       │       ├── system prompt com schema JSON esperado
    │       │       ├── temperatura 0.1 (respostas determinísticas)
    │       │       ├── parseia resposta com _sanitize_model_json()
    │       │       └── retorna PlotAnalysisOutput(success=True)
    │       │
    │       └── exceção em _analyze_with_llm → PlotAnalysisOutput(success=False, message="Erro...")
    │
    └── config None (sem provider) → _fallback_output(target)
            └── PlotAnalysisOutput(success=False, message="Nenhum provider...")
```

**System prompt enviado ao LLM:**

```
You are a data visualization expert. Analyze the chart image provided by the user.
Return ONLY a valid JSON object with the following fields:
{"chartType":"...","title":"...","axes":{"x":"...","y":"..."},
"summary":"...","insights":["..."],
"dataPoints":[{"label":"...","value":"..."}],"confidence":"low|medium|high"}

Rules:
- chartType: bar, line, pie, scatter, histogram, area, heatmap, box, or 'unknown'
- title: extracted from the image title text, or null
- axes: extracted axis labels, or null if not visible
- summary: 2-3 sentences describing what the chart shows
- insights: list of up to 5 key observations (trends, peaks, anomalies, correlations)
- dataPoints: extract visible data values when legible; empty list if not legible
- confidence: 'high' if chart is clear and all fields extracted,
  'medium' if some fields missing, 'low' if chart is unclear
Respond in the same language as the user question.
```

**Por que temperatura 0.1?**  
O objetivo é extração estruturada e reproduzível, não geração criativa. Temperatura baixa reduz variação no JSON retornado e melhora o rate de parse sem falhas.

**Tratamento de `confidence` inválido:**  
```python
def _normalize_confidence(raw: str) -> PlotAnalysisConfidence:
    if raw in {"low", "medium", "high"}:
        return raw
    return "low"          # fallback seguro para qualquer valor inesperado
```

**Tratamento de code fences no retorno do LLM:**  
Reutiliza o mesmo padrão de `_sanitize_model_json()` já adotado em `image_search/service.py`:
```python
def _sanitize_model_json(raw: str) -> str:
    # Remove ```json ... ``` ou ``` ... ```
    # Extrai primeiro {objeto} da string se nenhum fence for encontrado
```

---

## Integração 1 — `agents/app.py`

Adicionar após o endpoint `/agents/image-search/run`:

```python
from plot_analysis.contracts import PlotAnalysisRunRequest, PlotAnalysisRunResponse
from plot_analysis.service import run_plot_analysis_agent

@app.post(
    "/agents/plot-analysis/run",
    response_model=PlotAnalysisRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_plot_analysis(request: PlotAnalysisRunRequest) -> PlotAnalysisRunResponse:
    start = time.perf_counter()
    try:
        override = None
        if request.ai_config:
            from shared.ai_provider_config import UserAiConfigOverride
            override = UserAiConfigOverride(
                api_key=request.ai_config.get("apiKey"),
                model=request.ai_config.get("model"),
                base_url=request.ai_config.get("baseUrl"),
            )
        output = await run_plot_analysis_agent(
            request.input.userQuestion,
            request.input.target,
            preferred_provider=request.ai_provider,
            override=override,
        )
        return PlotAnalysisRunResponse(output=output)
    except Exception:
        logger.exception("plot_analysis_run_unhandled_exception request_id=%s", request.request_id)
        from plot_analysis.contracts import PlotAnalysisOutput
        return PlotAnalysisRunResponse(
            output=PlotAnalysisOutput(
                success=False,
                message="Serviço de análise de gráficos temporariamente indisponível.",
                confidence="low",
            )
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info(
            "plot_analysis_run request_id=%s duration_ms=%s",
            request.request_id,
            duration_ms,
        )
```

**Por que o `finally` com log?**  
Padrão já estabelecido em `run_plot` e `run_web`. Permite rastrear latência e identificar timeouts de LLM vision em produção sem instrumentação adicional.

---

## Integração 2 — `agents/coordinator/agent.py`

**Abordagem: `tool_params` bypass — sem varredura de mensagens no coordinator.**

O `chat/agent.py` já tem acesso à lista completa de mensagens. Quando o LLM decide chamar `analyze_plot`, o `chat/agent.py` enriquece o `parsed_args` com `base64Content`, `mimeType` e `originalName` antes de montar o `CoordinatorRunRequest`. O coordinator recebe tudo via `tool_params` e chama o especialista diretamente — sem LLM formatter, sem varredura de mensagens.

### Adição em `_get_tool_user_prompt()`

```python
elif tool == "analyze_plot":
    return (
        'Return: {"user_question": "<question about the chart>"}\n'
        f"User message: {user_message}"
    )
```

> Esta função só é chamada quando `tool_params` está ausente. Para `analyze_plot`, o `chat/agent.py` sempre injeta `tool_params`, então este path é um fallback defensivo.

### Adição em `run_coordinator()` — após o case `image_search`

```python
elif tool == "analyze_plot":
    from plot_analysis.contracts import PlotAnalysisTarget
    from plot_analysis.service import run_plot_analysis_agent

    base64_content = tool_input.get("base64Content", "")
    if not base64_content:
        return {
            "success": False,
            "message": "Nenhuma imagem de gráfico encontrada. Por favor envie uma imagem de gráfico.",
        }

    att = next(iter(request.context.attachments), None)
    target = PlotAnalysisTarget(
        attachmentId=att.id if att else "unknown",
        originalName=tool_input.get("originalName") or (att.name if att else "chart.png"),
        mimeType=tool_input.get("mimeType") or (att.mime_type if att else "image/png"),
        messageId=None,
        base64Content=base64_content,
    )
    user_q = tool_input.get("user_question") or request.user_message
    result = await run_plot_analysis_agent(
        user_q,
        target=target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

**Por que `tool_params` e não `_extract_image_base64_from_messages`?**  
`_extract_image_base64_from_messages` varre as partes `image_url` do content das mensagens — mecanismo frágil que depende de como o TypeScript serializa imagens. Passar o base64 explicitamente via `tool_params` é determinístico, testável e não tem dependência implícita do formato das mensagens.

### Adição em `CoordinatorTool` (em `coordinator/contracts.py`)

```python
CoordinatorTool = Literal[
    "generate_plot", "web_search", "web_extract",
    "image_search", "get_weather", "open_browser",
    "search_metabase", "list_dashboards", "list_cards",
    "list_databases", "get_dashboard", "get_card",
    "preview_metabase_query",
    "analyze_plot",   # ← adicionar
]
```

---

## Integração 3 — `agents/shared/tool_definitions.py`

Adicionar ao final de `CHAT_TOOL_DEFINITIONS`:

```python
{
    "type": "function",
    "function": {
        "name": "analyze_plot",
        "description": (
            "Analyze a chart or graph image sent by the user. "
            "Use when the user sends a chart image and asks for analysis, "
            "data interpretation, trends, values, or insights from the chart. "
            "Do NOT use for generating new charts — use generate_plot for that."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "user_question": {
                    "type": "string",
                    "description": "The user's question about the chart.",
                },
            },
            "required": ["user_question"],
        },
    },
},
```

**Por que a description é em inglês?**  
Mesmo padrão de todas as outras tools em `tool_definitions.py`. O LLM lê os schemas em inglês; as respostas para o usuário continuam em português.

**Por que incluir "Do NOT use for generating new charts"?**  
Evita ambiguidade quando o usuário diz "faça um gráfico com estes dados" — sem essa instrução, o LLM com capacidade de visão pode chamar `analyze_plot` em vez de `generate_plot` quando há imagem no contexto.

### Adição ao `TOOL_USE_GUIDANCE`

```python
TOOL_USE_GUIDANCE = (
    "Use tools only when they materially improve the answer.\n\n"
    "Chart analysis:\n"
    "- Use analyze_plot when the user sends a chart image and asks about its content, data, or trends.\n"
    "- Do not use analyze_plot to generate new charts — use generate_plot for that.\n\n"
    "Metabase tools:\n"
    ...
)
```

---

## Integração 4 — `agents/chat/agent.py`

### Nova função `_extract_image_from_messages()`

```python
def _extract_image_from_messages(
    messages: list,
) -> tuple[str, str, str]:
    """
    Percorre mensagens em ordem reversa e retorna (base64, mimeType, originalName)
    da primeira imagem encontrada. Retorna ("", "image/png", "chart.png") se não achar.
    """
    for msg in reversed(messages):
        content = msg.content if hasattr(msg, "content") else ""
        if not isinstance(content, list):
            continue
        for part in content:
            if not isinstance(part, dict) or part.get("type") != "image_url":
                continue
            url = part.get("image_url", {}).get("url", "")
            if url.startswith("data:") and ";base64," in url:
                header, b64 = url.split(";base64,", 1)
                mime = header.replace("data:", "")
                ext = mime.split("/")[-1] if "/" in mime else "png"
                return b64, mime, f"chart.{ext}"
    return "", "image/png", "chart.png"
```

### Enriquecimento de `tool_params` em `_build_coordinator_request()`

Adicionar após `parsed_args` ser montado, antes de criar `CoordinatorRunRequest`:

```python
if tool_call["name"] == "analyze_plot":
    b64, mime, name = _extract_image_from_messages(request.context.messages)
    parsed_args = {
        **parsed_args,
        "base64Content": b64,
        "mimeType": mime,
        "originalName": name,
    }
```

**Por que fazer a extração no `chat/agent.py` e não no coordinator?**  
O `chat/agent.py` tem acesso direto às mensagens com conteúdo `image_url` tal como o TypeScript as serializa. O coordinator recebe as mensagens como parte do `CoordinatorContext`, mas o campo `content` é `str | list` e a varredura é mais frágil lá. Fazer a extração antes do coordinator garante que `tool_params` chega já preenchido, ativando o bypass de LLM do coordinator e tornando o fluxo totalmente determinístico.

### Adição em `_TOOL_INTENT_HINTS`

```python
_TOOL_INTENT_HINTS = (
    ...
    "analise",        # "analise este gráfico"
    "analisa",
    "interprete",     # "interprete os dados do gráfico"
    "interpreta",
    "o que mostra",   # "o que mostra este gráfico"
    "extraia os dados",
    "leia o gráfico",
    ...
)
```

**Por que?**  
`_should_disable_tools_for_message()` desativa tools para mensagens curtas sem hint de intenção. Sem essas palavras, "analise este gráfico" seria incorretamente classificada como conversacional.

### Adição em `_model_content_for_tool_result()`

Nenhuma alteração necessária. `analyze_plot` retorna JSON puro sem binário, então o path padrão (`return json.dumps(tool_result, ...)`) funciona corretamente.

---

## O que NÃO muda no TypeScript

| Arquivo | Status | Razão |
|---------|--------|-------|
| `backend/src/tools/index.ts` | **Inalterado** | `analyze_plot` é executado inteiramente em Python; TypeScript não o executa |
| `backend/src/services/chat-proxy.service.ts` | **Inalterado** | Sem binário para interceptar; o resultado SSE é encaminhado transparentemente |
| Banco de dados / migrações | **Inalterado** | Sem persistência de artefatos; resultado é texto JSON no stream |
| Frontend React | **Inalterado** | Análise retorna como `TOOL_CALL_RESULT` JSON, que o frontend já exibe como Markdown |

---

## Decisões de Design

**Por que não reusar `image_search` para análise de gráficos?**  
`image_search` é otimizado para identificar **o que** é o objeto na imagem e preparar queries de busca web ("brand clues, location clues, proper nouns"). Aplicado a um gráfico, o LLM tentaria identificar a empresa ou produto, não extrair eixos e data points. Além disso, `run_image_search_agent` sempre executa a busca web — exatamente a parte que não funciona bem. Prompts, contratos e saídas são incompatíveis; reutilizar criaria acoplamento desnecessário e exigiria uma segunda chamada LLM para obter os campos específicos de gráfico.

**Por que `_sanitize_model_json` vai para `shared/utils.py`?**  
É a única função genuinamente comum entre `image_search` e `plot_analysis`. Duplicar 10 linhas em cada especialista cria divergência silenciosa. Importar de `image_search` cria acoplamento errado entre dois especialistas independentes. `shared/` é o lugar correto para utilitários transversais sem dono de negócio.

**Por que extrair o base64 das mensagens e não do `CoordinatorAttachment`?**  
`CoordinatorAttachment` não tem campo `base64Content` — esse campo existe apenas em `ImageSearchTarget`. Adicionar o campo ao modelo compartilhado afetaria todos os contratos sem benefício. `_extract_image_base64_from_messages()` já existe no coordinator e já é o padrão para `image_search` (AD-024). Reutilizar é consistente.

**Por que temperatura 0.1 e não 0?**  
Temperatura `0` pode produzir outputs idênticos em chamadas repetidas, o que é bom para testes mas pode travar LLMs locais (Ollama) em loops determinísticos quando o JSON retornado é ligeiramente malformado. Temperatura `0.1` dá margem mínima de variação sem comprometer a qualidade da extração.

**Por que `PlotAnalysisOutput.dataPoints` é `list[PlotAnalysisDataPoint]` e não `list[dict]`?**  
Consistência com `ImageSearchHypothesis` e `WebSource` — todos os itens de lista em outputs do projeto são modelos Pydantic tipados. Facilita validação automática e serialização `by_alias=True`.

**Por que não persistir a análise no banco?**  
`generate_plot` persiste porque o PNG seria perdido ao fechar o chat (não dá para re-gerar a mesma imagem sem os dados). A análise de gráfico é texto puro que fica na mensagem do assistente — já persistida pelo TypeScript backend como parte normal do histórico de chat. Nenhuma persistência extra necessária.

---

## Testes

### Cobertura mínima (≥ 10 testes)

| # | Teste | Tipo |
|---|-------|------|
| 1 | `_sanitize_model_json` remove code fence `json` | unit |
| 2 | `_sanitize_model_json` remove code fence bare | unit |
| 3 | `_sanitize_model_json` extrai JSON embutido em texto | unit |
| 4 | `_sanitize_model_json` retorna JSON puro inalterado | unit |
| 5 | `_normalize_confidence` aceita `"low"/"medium"/"high"` | unit |
| 6 | `_normalize_confidence` retorna `"low"` para valor inválido | unit |
| 7 | `_fallback_output` retorna `success=False` com `originalName` na mensagem | unit |
| 8 | `run_plot_analysis_agent` sem provider → fallback `success=False` | async mock |
| 9 | `run_plot_analysis_agent` com LLM → parseia todos os campos | async mock |
| 10 | `run_plot_analysis_agent` com JSON em code fence → parseia corretamente | async mock |
| 11 | `run_plot_analysis_agent` com exceção no LLM → `success=False` sem crash | async mock |

### Strategy

- **Unit tests:** chamam funções puras diretamente, sem mock
- **Async mock tests:** usam `unittest.mock.patch` em `try_get_ai_provider_config_with_override` e `AsyncOpenAI`
- **Zero dependências externas:** nenhum teste requer API key ou serviço rodando
- **Framework:** `pytest` + `pytest-asyncio` (já usados no projeto)

---

## Checklist de Verificação

- [ ] `python -m pytest plot_analysis/tests/ -v` — todos passando
- [ ] `python -m pytest -v` — total ≥ 95 testes passando
- [ ] `curl POST /agents/plot-analysis/run` retorna JSON estruturado
- [ ] `curl POST /agents/coordinator/run` com `"tool": "analyze_plot"` roteia corretamente
- [ ] Chat com imagem de gráfico + "analise este gráfico" → LLM chama `analyze_plot`
- [ ] Resultado da análise aparece como texto no chat (não como binário)
- [ ] `cd backend && npm run build` — sem erros TypeScript
