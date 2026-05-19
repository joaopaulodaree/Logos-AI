# Como Criar um Novo Agente no Logos AI

**Documento:** Guia de desenvolvimento de agentes especialistas Python  
**Projeto:** TCC — Logos AI (Multiagente)  
**Última atualização:** 2026-05-18  

Este documento registra o processo completo de criação do agente `plot_analysis` — um especialista que recebe a imagem de um gráfico e analisa as informações contidas nela usando visão por LLM. O objetivo é servir como referência reproduzível para qualquer novo agente no sistema.

---

## Visão Geral da Arquitetura

O Logos AI tem uma arquitetura multiagente Python + TypeScript:

```
┌─────────────┐   HTTP/SSE    ┌──────────────────────────────────────────┐
│  Frontend   │ ←──────────── │  Backend TypeScript (Fastify, porta 3001) │
│ React+Vite  │               │  - Auth JWT                               │
│  porta 5173 │               │  - PostgreSQL                             │
└─────────────┘               │  - Persistência de artefatos              │
                              └──────────────┬───────────────────────────┘
                                             │ HTTP
                                             ▼
                              ┌──────────────────────────────────────────┐
                              │  Serviço Python (FastAPI, porta 8000)    │
                              │                                          │
                              │  app.py  ← ponto de entrada único        │
                              │                                          │
                              │  ┌──────────┐   ┌────────────────────┐  │
                              │  │coordinator│   │  chat/agent.py     │  │
                              │  │/agent.py │   │  (loop SSE AG-UI)  │  │
                              │  └────┬─────┘   └────────────────────┘  │
                              │       │ roteia para especialistas        │
                              │  ┌────┴─────────────────────────────┐   │
                              │  │  Especialistas                   │   │
                              │  │  plot/ web/ weather/ browser/    │   │
                              │  │  image_search/ metabase/         │   │
                              │  │  plot_analysis/  ← NOVO          │   │
                              │  └──────────────────────────────────┘   │
                              └──────────────────────────────────────────┘
```

**Regras da arquitetura:**
- Toda lógica de IA fica em Python
- TypeScript é responsável por auth, banco e persistência de artefatos
- Cada especialista é um pacote Python independente com `contracts.py` + `service.py`
- O `coordinator` recebe requisições do backend TS e roteia para o especialista correto
- O `chat/agent.py` define quais tools o LLM pode chamar

---

## Pré-requisitos

- Python 3.11+ com `.venv` em `agents/`
- FastAPI + uvicorn rodando em `agents/app.py`
- Variáveis de ambiente configuradas em `agents/.env` ou `backend/.env`

---

## Passo a Passo: Criando o Agente `plot_analysis`

### Etapa 1 — Criar a estrutura de pastas do especialista

Todos os especialistas vivem em `agents/<nome>/`. O padrão é sempre:

```
agents/
└── plot_analysis/
    ├── __init__.py          ← torna o diretório um pacote Python
    ├── contracts.py         ← modelos Pydantic: Request, Response, Output, Target
    ├── service.py           ← lógica principal do agente
    └── tests/
        ├── __init__.py
        └── test_plot_analysis.py
```

**Arquivos criados nesta etapa:**
- `agents/plot_analysis/__init__.py`
- `agents/plot_analysis/contracts.py`
- `agents/plot_analysis/service.py`
- `agents/plot_analysis/tests/__init__.py`
- `agents/plot_analysis/tests/test_plot_analysis.py`

---

### Etapa 2 — Definir os contratos (`contracts.py`)

O `contracts.py` define os modelos Pydantic que descrevem o que o agente recebe e o que ele retorna. É o "contrato" da API do especialista.

**Arquivo criado:** `agents/plot_analysis/contracts.py`

```python
# agents/plot_analysis/contracts.py
from __future__ import annotations
from typing import Literal
from pydantic import BaseModel, ConfigDict

PlotAnalysisConfidence = Literal["low", "medium", "high"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class PlotAnalysisTarget(AliasedModel):
    attachmentId: str
    originalName: str
    mimeType: str
    messageId: str | None = None
    base64Content: str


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
    ai_config: dict | None = None


class PlotAnalysisRunResponse(AliasedModel):
    output: PlotAnalysisOutput
```

**Por que `AliasedModel`?**  
O `populate_by_name=True` permite que os campos Pydantic aceitem tanto `camelCase` (vindo do TypeScript via HTTP) quanto `snake_case` (convencional no Python). Todos os especialistas do projeto usam esse padrão.

---

### Etapa 3 — Implementar a lógica do agente (`service.py`)

O `service.py` contém a função principal do especialista. O padrão do projeto é:

1. Resolver o provider de IA (via `shared/ai_provider_config.py`)
2. Chamar o LLM com a imagem em base64 usando `AsyncOpenAI`
3. Parsear o JSON retornado pelo LLM
4. Retornar um fallback determinístico se não houver LLM disponível

**Arquivo criado:** `agents/plot_analysis/service.py`

```python
# agents/plot_analysis/service.py
from __future__ import annotations

import json
import re

from openai import AsyncOpenAI

from shared.ai_provider_config import (
    AiProviderConfig,
    UserAiConfigOverride,
    try_get_ai_provider_config_with_override,
)
from plot_analysis.contracts import (
    PlotAnalysisAxes,
    PlotAnalysisConfidence,
    PlotAnalysisDataPoint,
    PlotAnalysisOutput,
    PlotAnalysisTarget,
)


def _sanitize_model_json(raw: str) -> str:
    """Remove code fences e extrai o primeiro objeto JSON válido."""
    trimmed = raw.strip()
    if trimmed.startswith("```"):
        m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", trimmed, re.IGNORECASE)
        if m:
            return m.group(1).strip()
    m = re.search(r"\{[\s\S]*\}", trimmed)
    if m:
        return m.group(0)
    return trimmed


def _normalize_confidence(raw: str) -> PlotAnalysisConfidence:
    if raw in {"low", "medium", "high"}:
        return raw  # type: ignore[return-value]
    return "low"


def _build_system_prompt() -> str:
    return (
        "You are a data visualization expert. Analyze the chart image provided by the user. "
        "Return ONLY a valid JSON object with the following fields:\n"
        '{"chartType":"...","title":"...","axes":{"x":"...","y":"..."},'
        '"summary":"...","insights":["..."],'
        '"dataPoints":[{"label":"...","value":"..."}],"confidence":"low|medium|high"}\n\n'
        "Rules:\n"
        "- chartType: bar, line, pie, scatter, histogram, area, heatmap, box, or 'unknown'\n"
        "- title: extracted from the image title text, or null\n"
        "- axes: extracted axis labels, or null if not visible\n"
        "- summary: 2-3 sentences describing what the chart shows\n"
        "- insights: list of up to 5 key observations (trends, peaks, anomalies, correlations)\n"
        "- dataPoints: extract visible data values when legible; empty list if not legible\n"
        "- confidence: 'high' if chart is clear and all fields extracted, "
        "'medium' if some fields missing, 'low' if chart is unclear\n"
        "Respond in the same language as the user question."
    )


async def _analyze_with_llm(
    target: PlotAnalysisTarget,
    user_question: str,
    config: AiProviderConfig,
) -> PlotAnalysisOutput:
    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )

    image_data_url = f"data:{target.mimeType};base64,{target.base64Content}"

    completion = await client.chat.completions.create(
        model=config.model,
        temperature=0.1,
        messages=[
            {"role": "system", "content": _build_system_prompt()},
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": (
                            f"Arquivo: {target.originalName}\n"
                            f"Pergunta do usuário: {user_question}\n"
                            "Analise este gráfico e retorne o JSON."
                        ),
                    },
                    {
                        "type": "image_url",
                        "image_url": {"url": image_data_url},
                    },
                ],
            },
        ],
    )

    raw = (completion.choices[0].message.content or "").strip()
    if not raw:
        raise ValueError("LLM não retornou análise para o gráfico.")

    parsed = json.loads(_sanitize_model_json(raw))

    axes_raw = parsed.get("axes") or {}
    axes = PlotAnalysisAxes(
        x=axes_raw.get("x") or None,
        y=axes_raw.get("y") or None,
    ) if axes_raw else None

    data_points = [
        PlotAnalysisDataPoint(label=str(dp.get("label", "")), value=str(dp.get("value", "")))
        for dp in parsed.get("dataPoints", [])
        if dp.get("label")
    ]

    return PlotAnalysisOutput(
        success=True,
        message="Análise do gráfico concluída.",
        chartType=parsed.get("chartType") or "unknown",
        title=parsed.get("title") or None,
        axes=axes,
        summary=parsed.get("summary") or "",
        insights=[str(i) for i in parsed.get("insights", []) if i],
        dataPoints=data_points,
        confidence=_normalize_confidence(parsed.get("confidence", "low")),
    )


def _fallback_output(target: PlotAnalysisTarget) -> PlotAnalysisOutput:
    return PlotAnalysisOutput(
        success=False,
        message=(
            f"Nenhum provider de IA configurado. "
            f"Não foi possível analisar '{target.originalName}' sem um modelo de visão."
        ),
        confidence="low",
    )


async def run_plot_analysis_agent(
    user_question: str,
    target: PlotAnalysisTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)

    if config is None:
        return _fallback_output(target)

    try:
        return await _analyze_with_llm(target, user_question, config)
    except Exception:
        return PlotAnalysisOutput(
            success=False,
            message="Erro ao analisar o gráfico. Tente novamente com uma imagem mais nítida.",
            confidence="low",
        )
```

---

### Etapa 4 — Escrever os testes (`tests/test_plot_analysis.py`)

O projeto usa TDD. Os testes devem cobrir:
- Parsing do JSON do LLM (com e sem code fences)
- Normalização de `confidence` inválido
- Fallback quando não há LLM disponível

**Arquivo criado:** `agents/plot_analysis/tests/test_plot_analysis.py`

```python
# agents/plot_analysis/tests/test_plot_analysis.py
import json
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from plot_analysis.contracts import PlotAnalysisTarget, PlotAnalysisRunRequest, PlotAnalysisInput
from plot_analysis.service import (
    _sanitize_model_json,
    _normalize_confidence,
    _fallback_output,
    run_plot_analysis_agent,
)


# ── helpers ────────────────────────────────────────────────────────────────

def _make_target(name: str = "chart.png") -> PlotAnalysisTarget:
    return PlotAnalysisTarget(
        attachmentId="att-1",
        originalName=name,
        mimeType="image/png",
        messageId=None,
        base64Content="iVBORw0KGgo=",
    )


def _llm_json_response(**kwargs) -> str:
    payload = {
        "chartType": "bar",
        "title": "Vendas por Mês",
        "axes": {"x": "Mês", "y": "Vendas (R$)"},
        "summary": "Gráfico de barras mostrando vendas mensais.",
        "insights": ["Janeiro teve pico de vendas.", "Queda em Fevereiro."],
        "dataPoints": [{"label": "Jan", "value": "1200"}, {"label": "Fev", "value": "800"}],
        "confidence": "high",
        **kwargs,
    }
    return json.dumps(payload)


# ── unit tests: _sanitize_model_json ──────────────────────────────────────

def test_sanitize_strips_code_fence():
    raw = "```json\n{\"a\": 1}\n```"
    assert _sanitize_model_json(raw) == '{"a": 1}'


def test_sanitize_strips_bare_code_fence():
    raw = "```\n{\"a\": 1}\n```"
    assert _sanitize_model_json(raw) == '{"a": 1}'


def test_sanitize_extracts_embedded_json():
    raw = "Aqui está o JSON: {\"a\": 1} fim."
    assert _sanitize_model_json(raw) == '{"a": 1}'


def test_sanitize_returns_plain_json_unchanged():
    raw = '{"a": 1}'
    assert _sanitize_model_json(raw) == '{"a": 1}'


# ── unit tests: _normalize_confidence ─────────────────────────────────────

def test_normalize_confidence_valid_values():
    assert _normalize_confidence("low") == "low"
    assert _normalize_confidence("medium") == "medium"
    assert _normalize_confidence("high") == "high"


def test_normalize_confidence_invalid_falls_back_to_low():
    assert _normalize_confidence("very_high") == "low"
    assert _normalize_confidence("") == "low"
    assert _normalize_confidence("unknown") == "low"


# ── unit tests: _fallback_output ──────────────────────────────────────────

def test_fallback_output_returns_failure():
    target = _make_target("grafico.png")
    result = _fallback_output(target)
    assert result.success is False
    assert "grafico.png" in result.message
    assert result.confidence == "low"
    assert result.insights == []
    assert result.dataPoints == []


# ── integration tests: run_plot_analysis_agent ────────────────────────────

@pytest.mark.asyncio
async def test_run_without_provider_returns_fallback():
    target = _make_target()
    with patch(
        "plot_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        result = await run_plot_analysis_agent("O que mostra este gráfico?", target)

    assert result.success is False
    assert result.confidence == "low"


@pytest.mark.asyncio
async def test_run_with_llm_returns_parsed_analysis():
    target = _make_target("vendas.png")
    mock_config = MagicMock()
    mock_config.api_key = "test-key"
    mock_config.base_url = "http://localhost"
    mock_config.model = "gpt-4o"
    mock_config.default_headers = {}

    mock_completion = MagicMock()
    mock_completion.choices[0].message.content = _llm_json_response()

    with (
        patch(
            "plot_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        result = await run_plot_analysis_agent("Quais foram as vendas?", target)

    assert result.success is True
    assert result.chartType == "bar"
    assert result.title == "Vendas por Mês"
    assert result.axes is not None
    assert result.axes.x == "Mês"
    assert result.confidence == "high"
    assert len(result.dataPoints) == 2
    assert result.dataPoints[0].label == "Jan"


@pytest.mark.asyncio
async def test_run_with_code_fence_response():
    target = _make_target()
    mock_config = MagicMock()
    mock_config.api_key = "test-key"
    mock_config.base_url = "http://localhost"
    mock_config.model = "gpt-4o"
    mock_config.default_headers = {}

    fenced_response = f"```json\n{_llm_json_response(confidence='medium')}\n```"
    mock_completion = MagicMock()
    mock_completion.choices[0].message.content = fenced_response

    with (
        patch(
            "plot_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        result = await run_plot_analysis_agent("Analise este gráfico.", target)

    assert result.success is True
    assert result.confidence == "medium"


@pytest.mark.asyncio
async def test_run_handles_llm_exception_gracefully():
    target = _make_target()
    mock_config = MagicMock()
    mock_config.api_key = "test-key"
    mock_config.base_url = "http://localhost"
    mock_config.model = "gpt-4o"
    mock_config.default_headers = {}

    with (
        patch(
            "plot_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(side_effect=Exception("timeout"))
        mock_openai.return_value = mock_client

        result = await run_plot_analysis_agent("Analise.", target)

    assert result.success is False
```

---

### Etapa 5 — Registrar o endpoint em `app.py`

O arquivo `app.py` é o ponto de entrada FastAPI do serviço Python. Cada especialista precisa de:
1. Um import das classes de Request/Response
2. Um import da função de serviço
3. Uma rota `@app.post(...)`

**Arquivo modificado:** `agents/app.py`

**O que adicionar:**

```python
# No topo, junto com os outros imports:
from plot_analysis.contracts import PlotAnalysisRunRequest, PlotAnalysisRunResponse
from plot_analysis.service import run_plot_analysis_agent
```

```python
# Após o endpoint /agents/image-search/run, adicionar:
@app.post(
    "/agents/plot-analysis/run",
    response_model=PlotAnalysisRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_plot_analysis(request: PlotAnalysisRunRequest) -> PlotAnalysisRunResponse:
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
```

---

### Etapa 6 — Registrar a tool no coordinator (`coordinator/agent.py`)

O coordinator é o roteador central. Ele recebe a requisição do chat agent com o nome da tool (`"analyze_plot"`) e chama o especialista correto.

**Arquivo modificado:** `agents/coordinator/agent.py`

**O que adicionar em `_get_tool_user_prompt()`:**

```python
elif tool == "analyze_plot":
    return (
        'Return: {"user_question": "<question about the chart>"}\n'
        f"User message: {user_message}"
    )
```

**O que adicionar em `run_coordinator()`, após o case `image_search`:**

```python
elif tool == "analyze_plot":
    from plot_analysis.contracts import PlotAnalysisTarget
    from plot_analysis.service import run_plot_analysis_agent

    base64_content = _extract_image_base64_from_messages(request.context.messages)
    if not base64_content:
        return {"success": False, "message": "Nenhuma imagem de gráfico encontrada na conversa."}

    att = None
    if request.context.attachments:
        att = request.context.attachments[0]

    target = PlotAnalysisTarget(
        attachmentId=att.id if att else "unknown",
        originalName=att.name if att else "chart.png",
        mimeType=att.mime_type if att else "image/png",
        messageId=None,
        base64Content=base64_content,
    )
    result = await run_plot_analysis_agent(
        tool_input.get("user_question", request.user_message),
        target=target,
        preferred_provider=request.ai_provider,
        override=override,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

---

### Etapa 7 — Adicionar a tool no chat agent (`chat/agent.py`)

O `chat/agent.py` define quais tools o LLM central pode chamar. Cada tool tem um schema JSON que o LLM usa para decidir quando e como chamar.

**Arquivo modificado:** `agents/chat/agent.py`

Procurar a lista `_TOOL_SCHEMAS` (ou equivalente) e adicionar:

```python
{
    "type": "function",
    "function": {
        "name": "analyze_plot",
        "description": (
            "Analisa uma imagem de gráfico ou plot enviada pelo usuário. "
            "Use quando o usuário enviar uma imagem de gráfico e pedir análise, "
            "interpretação de dados, tendências ou valores visíveis no gráfico."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "user_question": {
                    "type": "string",
                    "description": "Pergunta do usuário sobre o gráfico.",
                },
            },
            "required": ["user_question"],
        },
    },
},
```

---

### Etapa 8 — Adicionar a tool no backend TypeScript (`backend/src/tools/index.ts`)

O backend TypeScript expõe as tools para o chat agent Python via `ChatAgentRunRequest`. A tool TypeScript chama o coordinator Python.

**Arquivo modificado:** `backend/src/tools/index.ts`

```typescript
// Adicionar junto com as outras tools que delegam ao coordinator:
{
  type: "function",
  function: {
    name: "analyze_plot",
    description:
      "Analisa uma imagem de gráfico ou plot. Use quando o usuário enviar uma imagem e pedir análise, interpretação ou dados do gráfico.",
    parameters: {
      type: "object",
      properties: {
        user_question: {
          type: "string",
          description: "Pergunta do usuário sobre o gráfico.",
        },
      },
      required: ["user_question"],
    },
  },
},
```

> **Nota:** As tools no TypeScript apenas declaram o schema. A execução real acontece no coordinator Python — o chat agent Python chama `/agents/coordinator/run` com `tool: "analyze_plot"` quando o LLM decide usar essa tool.

---

## Resumo dos Arquivos Criados e Modificados

### Arquivos Criados (novos)

| Arquivo | O que contém |
|---------|-------------|
| `agents/plot_analysis/__init__.py` | Marca o diretório como pacote Python |
| `agents/plot_analysis/contracts.py` | Modelos Pydantic: Request, Response, Output, Target, Axes, DataPoint |
| `agents/plot_analysis/service.py` | Lógica principal: chamada LLM com visão, parsing JSON, fallback |
| `agents/plot_analysis/tests/__init__.py` | Marca o diretório de testes como pacote |
| `agents/plot_analysis/tests/test_plot_analysis.py` | ≥10 testes cobrindo parsing, fallback, integração mockada |

### Arquivos Modificados (existentes)

| Arquivo | O que muda |
|---------|-----------|
| `agents/app.py` | +2 imports, +1 rota `POST /agents/plot-analysis/run` |
| `agents/coordinator/agent.py` | +1 case `elif tool == "analyze_plot"` em `run_coordinator()` e em `_get_tool_user_prompt()` |
| `agents/chat/agent.py` | +1 entrada no schema de tools disponíveis |
| `backend/src/tools/index.ts` | +1 definição de tool `analyze_plot` |

### Arquivos de Documentação Atualizados

| Arquivo | O que muda |
|---------|-----------|
| `.specs/features/plot-analysis-agent/spec.md` | Spec completa da feature (criado) |
| `.specs/project/STATE.md` | Nova decisão AD-032 registrada |
| `.specs/project/ROADMAP.md` | Feature `Plot Analysis Agent` adicionada |
| `docs/agentes.md` | Este documento (criado) |

---

## Rotas Expostas

| Método | Rota | Serviço | Descrição |
|--------|------|---------|-----------|
| `POST` | `/agents/plot-analysis/run` | Python FastAPI (porta 8000) | Endpoint direto do especialista |
| `POST` | `/agents/coordinator/run` com `tool: "analyze_plot"` | Python FastAPI (porta 8000) | Entrada via coordinator (usada pelo chat) |

---

## Padrões do Projeto que Todo Agente Deve Seguir

### 1. `AliasedModel` em vez de `BaseModel`

```python
class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
```

Permite receber campos em `camelCase` do TypeScript e retornar em `camelCase` com `model_dump(by_alias=True)`.

### 2. Propagação de AI provider

Sempre usar `try_get_ai_provider_config_with_override(preferred_provider, override)` de `shared/ai_provider_config.py`. Nunca criar `AsyncOpenAI` diretamente com variáveis de ambiente.

### 3. Fallback sem LLM

Quando `config is None`, retornar resultado com `success=False` e mensagem clara. Nunca lançar exceção no caminho de negócio.

### 4. Tratamento de JSON do LLM

Sempre usar `_sanitize_model_json()` antes de `json.loads()`. LLMs frequentemente retornam JSON dentro de code fences markdown.

### 5. Registrar endpoint em `app.py`

Sempre com `response_model_by_alias=True` e `response_model_exclude_none=True` para compatibilidade com o frontend TypeScript.

### 6. Testes sem API key real

Usar `unittest.mock.patch` para mockar `try_get_ai_provider_config_with_override` e `AsyncOpenAI`. Os testes devem passar em qualquer ambiente, inclusive CI.

---

## Como Rodar os Testes do Novo Agente

```bash
cd agents
source .venv/bin/activate

# Rodar apenas os testes do novo especialista:
python -m pytest plot_analysis/tests/ -v

# Rodar todos os testes Python:
python -m pytest -v
```

---

## Como Testar o Endpoint Manualmente

Com o serviço Python rodando (`uvicorn app:app --port 8000`):

```bash
curl -X POST http://localhost:8000/agents/plot-analysis/run \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "test-001",
    "input": {
      "userQuestion": "Qual é a tendência mostrada neste gráfico?",
      "target": {
        "attachmentId": "att-1",
        "originalName": "vendas.png",
        "mimeType": "image/png",
        "base64Content": "<BASE64_DA_IMAGEM>"
      }
    }
  }'
```

---

## Verificação Final (Checklist)

Antes de considerar o agente completo:

- [ ] `python -m pytest plot_analysis/tests/ -v` — todos passando
- [ ] `python -m pytest -v` — total ≥ 95 testes passando
- [ ] `curl /agents/plot-analysis/run` — retorna JSON estruturado
- [ ] `curl /agents/coordinator/run` com `tool: "analyze_plot"` — roteia corretamente
- [ ] Chat com imagem de gráfico → LLM chama `analyze_plot` → análise aparece no chat
- [ ] `cd backend && npm run build` — sem erros TypeScript
