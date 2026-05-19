# Plot Analysis Agent — Tasks

**Feature:** plot-analysis-agent  
**Spec:** [spec.md](spec.md) | **Design:** [design.md](design.md)  
**Status:** Pronto para implementação  
**Last Updated:** 2026-05-18  

---

## Status Geral

| ID | Descrição | Status | Gate |
|----|-----------|--------|------|
| T1 | `shared/utils.py` — mover `_sanitize_model_json` para compartilhado | `[ ]` | pytest shared/tests/ -v |
| T2 | `plot_analysis/contracts.py` — modelos Pydantic | `[ ]` | pytest plot_analysis/tests/ |
| T3 | `plot_analysis/service.py` — LLM vision + fallback | `[ ]` | pytest plot_analysis/tests/ |
| T4 | `plot_analysis/tests/test_plot_analysis.py` — ≥11 testes | `[ ]` | pytest plot_analysis/tests/ -v (todos passam) |
| T5 | `app.py` — endpoint `POST /agents/plot-analysis/run` | `[ ]` | pytest -v (total ≥ 95) |
| T6 | `shared/tool_definitions.py` — schema + guidance | `[ ]` | pytest -v (sem regressão) |
| T7 | `chat/agent.py` — extração de imagem + intent hints | `[ ]` | pytest chat/tests/ -v |
| T8 | `coordinator/agent.py` + `contracts.py` — case analyze_plot | `[ ]` | pytest coordinator/tests/ -v |
| T9 | `docs/agentes.md` — sincronizar com abordagem final | `[ ]` | revisão manual |

---

## T1 — `agents/shared/utils.py` — mover `_sanitize_model_json`

**O que:** Extrair `_sanitize_model_json` para `shared/utils.py` e atualizar `image_search/service.py` para importar de lá. `plot_analysis` vai importar do mesmo lugar — zero duplicação, zero acoplamento entre especialistas.

**Onde:**
- `agents/shared/utils.py` (criar)
- `agents/image_search/service.py` (modificar — remover definição local, importar de `shared`)

**Por que não importar de `image_search` diretamente?**  
Especialistas devem ser independentes. Importar `_sanitize_model_json` de `image_search` cria dependência circular implícita e viola o princípio de responsabilidade única dos módulos especialistas. `shared/` é o lugar correto para utilitários transversais.

**Alterações em `shared/utils.py`:**

```python
# agents/shared/utils.py
from __future__ import annotations
import re


def sanitize_model_json(raw: str) -> str:
    """Remove code fences e extrai o primeiro objeto JSON válido da string."""
    trimmed = raw.strip()
    if trimmed.startswith("```"):
        m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", trimmed, re.IGNORECASE)
        if m:
            return m.group(1).strip()
    m = re.search(r"\{[\s\S]*\}", trimmed)
    if m:
        return m.group(0)
    return trimmed
```

> Nota: renomear de `_sanitize_model_json` (privada) para `sanitize_model_json` (pública) — a convenção de módulo `shared/` é exportar funções públicas.

**Alterações em `image_search/service.py`:**

```python
# Remover definição local de _sanitize_model_json
# Adicionar import:
from shared.utils import sanitize_model_json as _sanitize_model_json
```

A linha de uso em `image_search/service.py` (`json.loads(_sanitize_model_json(raw_content))`) não muda — só o local da definição.

**Adicionar teste em `shared/tests/test_utils.py`** (criar):
- `test_sanitize_strips_json_code_fence`
- `test_sanitize_strips_bare_code_fence`
- `test_sanitize_extracts_embedded_json`
- `test_sanitize_returns_plain_json_unchanged`

**Done when:**
- `from shared.utils import sanitize_model_json` funciona
- `image_search/service.py` não tem mais definição local de `_sanitize_model_json`
- `python -m pytest image_search/ -v` — todos passando (sem regressão)
- `python -m pytest shared/tests/test_utils.py -v` — 4/4 passando

**Gate:** `cd agents && python -m pytest shared/tests/ image_search/tests/ -v`

---

## T2 — `agents/plot_analysis/contracts.py`

**O que:** Criar o pacote Python e definir todos os modelos Pydantic do especialista.

**Independente de T1** — pode ser feito em paralelo.

**Onde:**
- `agents/plot_analysis/__init__.py` (criar — vazio)
- `agents/plot_analysis/contracts.py` (criar)
- `agents/plot_analysis/tests/__init__.py` (criar — vazio)

**Reusa:** Padrão `AliasedModel` de `image_search/contracts.py`

**Modelos a criar:**

```python
PlotAnalysisConfidence = Literal["low", "medium", "high"]

class PlotAnalysisTarget(AliasedModel):
    attachmentId: str
    originalName: str
    mimeType: str
    messageId: str | None = None
    base64Content: str              # base64 bruto, sem prefixo data:...;base64,

class PlotAnalysisInput(AliasedModel):
    userQuestion: str
    target: PlotAnalysisTarget

class PlotAnalysisAxes(AliasedModel):
    x: str | None = None
    y: str | None = None

class PlotAnalysisDataPoint(AliasedModel):
    label: str
    value: str

class PlotAnalysisOutput(AliasedModel):
    success: bool
    message: str
    chartType: str | None = None
    title: str | None = None
    axes: PlotAnalysisAxes | None = None
    summary: str | None = None
    insights: list[str] = []
    dataPoints: list[PlotAnalysisDataPoint] = []
    confidence: PlotAnalysisConfidence = "low"

class PlotAnalysisRunRequest(AliasedModel):
    request_id: str
    input: PlotAnalysisInput
    ai_provider: str | None = None
    ai_config: dict | None = None   # {"apiKey": ..., "model": ..., "baseUrl": ...}

class PlotAnalysisRunResponse(AliasedModel):
    output: PlotAnalysisOutput
```

**Done when:**
- `PlotAnalysisRunRequest.model_validate({"request_id": "x", "input": {"userQuestion": "...", "target": {"attachmentId": "a", "originalName": "c.png", "mimeType": "image/png", "base64Content": "abc"}}})` valida sem erro
- `PlotAnalysisOutput(success=True, message="ok").model_dump(by_alias=True)` retorna dict com `chartType=None` excluído (por `exclude_none=True` no endpoint)
- `PlotAnalysisAxes`, `PlotAnalysisDataPoint` aceitam e serializam `by_alias=True`

**Gate:** `cd agents && python -m pytest plot_analysis/tests/ -v` (arquivo de testes pode estar vazio nesta etapa)

---

## T2 — `agents/plot_analysis/service.py`

**O que:** Implementar a lógica principal do especialista — chamada LLM com visão, parsing JSON, normalização e fallback.

**Onde:** `agents/plot_analysis/service.py` (criar)

**Depende de:** T1, T2

**Reusa:**
- `sanitize_model_json` de `shared/utils.py` (T1)
- `try_get_ai_provider_config_with_override` de `shared/ai_provider_config.py`
- `AsyncOpenAI` de `openai`

**Funções a implementar:**

```python
# NÃO reimplementar _sanitize_model_json — importar de shared:
from shared.utils import sanitize_model_json

def _normalize_confidence(raw: str) -> PlotAnalysisConfidence:
    # Aceita "low"|"medium"|"high"; retorna "low" para qualquer outro valor

def _build_system_prompt() -> str:
    # System prompt com schema JSON esperado e regras de preenchimento

async def _analyze_with_llm(
    target: PlotAnalysisTarget,
    user_question: str,
    config: AiProviderConfig,
) -> PlotAnalysisOutput:
    # AsyncOpenAI com image_url, temperatura 0.1
    # Parseia JSON retornado pelo LLM
    # Normaliza axes, dataPoints, confidence
    # Retorna PlotAnalysisOutput(success=True, ...)

def _fallback_output(target: PlotAnalysisTarget) -> PlotAnalysisOutput:
    # Retorna PlotAnalysisOutput(success=False, ...) com originalName na mensagem

async def run_plot_analysis_agent(
    user_question: str,
    target: PlotAnalysisTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput:
    # Resolve config → LLM ou fallback
    # Captura Exception de _analyze_with_llm → PlotAnalysisOutput(success=False)
```

**Detalhes do system prompt:**
```
You are a data visualization expert. Analyze the chart image provided by the user.
Return ONLY a valid JSON object:
{"chartType":"...","title":"...","axes":{"x":"...","y":"..."},
"summary":"...","insights":["..."],
"dataPoints":[{"label":"...","value":"..."}],"confidence":"low|medium|high"}

Rules:
- chartType: bar, line, pie, scatter, histogram, area, heatmap, box, or 'unknown'
- title: extracted title text or null
- axes: axis labels or null if not visible
- summary: 2-3 sentences about what the chart shows
- insights: up to 5 key observations
- dataPoints: visible values when legible; empty list if not legible
- confidence: 'high'=all fields extracted, 'medium'=some missing, 'low'=unclear
Respond in the same language as the user question.
```

**Done when:**
- `run_plot_analysis_agent(...)` com `config=None` → `output.success == False` sem crash
- `_analyze_with_llm` com JSON limpo → todos os campos parseados corretamente
- `_analyze_with_llm` com JSON em code fence → parseado via `_sanitize_model_json`
- `_analyze_with_llm` lança exceção → `run_plot_analysis_agent` retorna `success=False`
- `_normalize_confidence("very_high")` → `"low"`

**Gate:** `cd agents && python -m pytest plot_analysis/tests/ -v`

---

## T3 — `agents/plot_analysis/tests/test_plot_analysis.py`

**O que:** Escrever ≥ 11 testes cobrindo parsing, normalização, fallback e integração mockada.

**Onde:** `agents/plot_analysis/tests/test_plot_analysis.py` (criar)

**Depende de:** T2

**Testes obrigatórios:**

| # | Nome | Tipo | O que verifica |
|---|------|------|----------------|
| 1 | `test_sanitize_strips_json_code_fence` | unit | remove ` ```json ... ``` ` |
| 2 | `test_sanitize_strips_bare_code_fence` | unit | remove ` ``` ... ``` ` |
| 3 | `test_sanitize_extracts_embedded_json` | unit | extrai `{...}` de texto misto |
| 4 | `test_sanitize_returns_plain_json_unchanged` | unit | `{"a":1}` → `{"a":1}` |
| 5 | `test_normalize_confidence_valid` | unit | `"low"/"medium"/"high"` preservados |
| 6 | `test_normalize_confidence_invalid_returns_low` | unit | `"very_high"` → `"low"` |
| 7 | `test_fallback_output_contains_original_name` | unit | `success=False`, nome do arquivo na mensagem |
| 8 | `test_run_without_provider_returns_fallback` | async | `config=None` → `success=False` sem exceção |
| 9 | `test_run_with_llm_parses_all_fields` | async mock | LLM retorna JSON limpo → todos campos preenchidos |
| 10 | `test_run_with_code_fence_response` | async mock | LLM retorna JSON em code fence → parseado corretamente |
| 11 | `test_run_handles_llm_exception_gracefully` | async mock | LLM lança Exception → `success=False` sem propagar |

**Helper de fixture:**
```python
def _make_target(name="chart.png") -> PlotAnalysisTarget:
    return PlotAnalysisTarget(
        attachmentId="att-1", originalName=name,
        mimeType="image/png", base64Content="iVBORw0KGgo=",
    )

def _llm_response(**overrides) -> str:
    return json.dumps({
        "chartType": "bar", "title": "Vendas por Mês",
        "axes": {"x": "Mês", "y": "Vendas (R$)"},
        "summary": "Gráfico de barras mostrando vendas mensais.",
        "insights": ["Janeiro teve pico.", "Queda em Fevereiro."],
        "dataPoints": [{"label": "Jan", "value": "1200"}, {"label": "Fev", "value": "800"}],
        "confidence": "high",
        **overrides,
    })
```

**Mocking pattern** (igual ao `image_search/tests/`):
```python
with (
    patch("plot_analysis.service.try_get_ai_provider_config_with_override", return_value=mock_config),
    patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
):
    mock_client = AsyncMock()
    mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
    mock_openai.return_value = mock_client
    result = await run_plot_analysis_agent(...)
```

**Done when:**
- `python -m pytest plot_analysis/tests/ -v` → 11/11 PASSED
- Nenhum teste faz chamada HTTP real ou lê `.env`

**Gate:** `cd agents && python -m pytest plot_analysis/tests/ -v`

---

## T4 — `agents/app.py` — endpoint `POST /agents/plot-analysis/run`

**O que:** Registrar a rota do especialista no FastAPI existente.

**Onde:** `agents/app.py` (modificar)

**Depende de:** T2

**Alterações:**

1. Adicionar imports junto com os demais (após `image_search`):
```python
from plot_analysis.contracts import PlotAnalysisRunRequest, PlotAnalysisRunResponse
from plot_analysis.service import run_plot_analysis_agent
```

2. Adicionar endpoint após `/agents/image-search/run`:
```python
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
        logger.info("plot_analysis_run request_id=%s duration_ms=%s", request.request_id, duration_ms)
```

**Done when:**
- `POST /agents/plot-analysis/run` com body válido → HTTP 200 com JSON `{"output": {...}}`
- `POST /agents/plot-analysis/run` com body inválido (falta `request_id`) → HTTP 422
- `GET /health` continua retornando 200 (sem regressão)

**Gate:** `cd agents && python -m pytest -v` — total de testes ≥ 95, nenhuma regressão

---

## T5 — `agents/shared/tool_definitions.py` — schema `analyze_plot`

**O que:** Adicionar `analyze_plot` ao array de tools do chat agent e ao guidance de uso.

**Onde:** `agents/shared/tool_definitions.py` (modificar)

**Independente de:** T1–T4 (pode ser feito em paralelo)

**Alterações:**

1. Atualizar `TOOL_USE_GUIDANCE` — adicionar bloco antes de "Metabase tools":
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

2. Adicionar ao final de `CHAT_TOOL_DEFINITIONS`:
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

**Done when:**
- `from shared.tool_definitions import CHAT_TOOL_DEFINITIONS` → lista inclui entry com `name == "analyze_plot"`
- `TOOL_USE_GUIDANCE` contém `"analyze_plot"` e `"Chart analysis:"`

**Gate:** `cd agents && python -c "from shared.tool_definitions import CHAT_TOOL_DEFINITIONS; assert any(t['function']['name'] == 'analyze_plot' for t in CHAT_TOOL_DEFINITIONS)"` — sem erro

---

## T6 — `agents/chat/agent.py` — extração de imagem + intent hints

**O que:** Adicionar extração de imagem das mensagens e enriquecimento de `tool_params` para `analyze_plot`. Adicionar hints de intenção para não desativar tools incorretamente.

**Onde:** `agents/chat/agent.py` (modificar)

**Depende de:** T5

**Alterações:**

1. **Nova função** `_extract_image_from_messages()`:
```python
def _extract_image_from_messages(
    messages: list,
) -> tuple[str, str, str]:
    """Retorna (base64, mimeType, originalName) da imagem mais recente nas mensagens."""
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

2. **Modificar `_build_coordinator_request()`** — enriquecer `parsed_args` antes de criar `CoordinatorRunRequest`:
```python
# Adicionar logo antes do `return CoordinatorRunRequest(...)`:
if tool_call["name"] == "analyze_plot":
    b64, mime, name = _extract_image_from_messages(request.context.messages)
    parsed_args = {**parsed_args, "base64Content": b64, "mimeType": mime, "originalName": name}
```

3. **Adicionar a `_TOOL_INTENT_HINTS`**:
```python
"analise",
"analisa",
"interprete",
"interpreta",
"o que mostra",
"extraia os dados",
"leia o gráfico",
```

**Done when:**
- `_extract_image_from_messages([msg_sem_imagem])` → `("", "image/png", "chart.png")`
- `_extract_image_from_messages([msg_com_image_url])` → `(base64, mime, nome_com_extensao)`
- Mensagem "analise este gráfico" → `_should_disable_tools_for_message` retorna `False`
- `_build_coordinator_request` com `tool_call["name"] == "analyze_plot"` → `tool_params` contém `"base64Content"`

**Tests:** Adicionar em `agents/chat/tests/test_agent.py`:
- `test_extract_image_from_messages_returns_empty_when_no_image`
- `test_extract_image_from_messages_returns_base64_from_image_url`
- `test_analyze_plot_tool_params_enriched_with_base64`
- `test_analyze_plot_intent_hint_does_not_disable_tools`

**Gate:** `cd agents && python -m pytest chat/tests/ -v`

---

## T7 — `agents/coordinator/agent.py` + `coordinator/contracts.py` — case `analyze_plot`

**O que:** Registrar `analyze_plot` como tool válida e implementar o roteamento para o especialista.

**Onde:**
- `agents/coordinator/contracts.py` (modificar — `CoordinatorTool` Literal)
- `agents/coordinator/agent.py` (modificar — `_get_tool_user_prompt` + `run_coordinator`)

**Depende de:** T2, T6

**Alterações em `coordinator/contracts.py`:**

Adicionar `"analyze_plot"` ao `CoordinatorTool` Literal:
```python
CoordinatorTool = Literal[
    "generate_plot", "web_search", "web_extract",
    "image_search", "get_weather", "open_browser",
    "search_metabase", "list_dashboards", "list_cards",
    "list_databases", "get_dashboard", "get_card",
    "preview_metabase_query",
    "analyze_plot",
]
```

**Alterações em `coordinator/agent.py`:**

1. Adicionar em `_get_tool_user_prompt()`:
```python
elif tool == "analyze_plot":
    return (
        'Return: {"user_question": "<question about the chart>"}\n'
        f"User message: {user_message}"
    )
```

2. Adicionar em `run_coordinator()` após o case `"open_browser"`:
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

**Done when:**
- `CoordinatorRunRequest(tool="analyze_plot", ...)` valida sem erro
- `run_coordinator` com `tool="analyze_plot"` e `tool_params` sem `base64Content` → `{"success": False, "message": "..."}`
- `run_coordinator` com `tool_params={"base64Content": "abc", "user_question": "o que é?"}` → chama `run_plot_analysis_agent` e retorna dict com `success`

**Tests:** Adicionar em `agents/coordinator/tests/test_agent.py`:
- `test_analyze_plot_returns_error_when_no_base64`
- `test_analyze_plot_calls_specialist_with_target` (mock de `run_plot_analysis_agent`)

**Gate:** `cd agents && python -m pytest coordinator/tests/ -v`

---

## T8 — `docs/agentes.md` — sincronizar com abordagem final

**O que:** Atualizar o guia de criação de agente para refletir a abordagem real implementada (extração de imagem no `chat/agent.py` via `_extract_image_from_messages`, não via `_extract_image_base64_from_messages` do coordinator).

**Onde:** `docs/agentes.md` (modificar)

**Depende de:** T6, T7

**Alterações:**
- Etapa 6 (coordinator): substituir trecho com `_extract_image_base64_from_messages` pela versão com `tool_input.get("base64Content")`
- Etapa 7 (chat/agent.py): adicionar `_extract_image_from_messages` e o enriquecimento de `parsed_args`
- Tabela de arquivos: adicionar `chat/agent.py` com descrição correta

**Done when:** `docs/agentes.md` descreve exatamente o que foi implementado, sem referência ao `image_search` como base

**Gate:** revisão manual

---

## Ordem de Execução

```
T1 (shared/utils.py) ────────────────────────────┐
T2 (contracts.py) ───────────────────────────────┤
                                                  ├──→ T3 (service.py) ──→ T4 (testes) ──→ T5 (endpoint app.py)
T6 (tool_definitions.py) ──→ T7 (chat/agent.py) ─┘                                               │
                                    │                                                             │
                                    └───────────────────────→ T8 (coordinator) ──────────────────┤
                                                                                                  ↓
                                                                                          T9 (agentes.md)
```

**Paralelizável:** T1 e T2 não dependem um do outro — podem rodar juntos. T6 também é independente.  
**Sequencial obrigatório:** T3 depende de T1 + T2. T7 depende de T6. T8 depende de T3 + T7.  
**Gate final:** `cd agents && python -m pytest -v` → ≥ 95 testes passando.
