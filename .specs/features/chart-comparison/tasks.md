# Tasks: Chart Comparison

**Feature:** chart-comparison  
**Branch:** feat/chart-comparison  
**Status:** TODO  
**Last Updated:** 2026-05-23

---

## Ordem de execução

```
T1 (contracts) → T2 (service) → T3 (app.py) → T4 (chat agent) → T5 (coordinator) → T6 (testes coordinator) → T7 (testes service)
```

T1 é o ponto de partida — todos os demais dependem dos contratos atualizados.
T4 e T5 podem rodar em paralelo após T1-T3.
T6 e T7 são os gates finais.

---

## T1 — Atualizar contracts.py: target → targets

**Status:** TODO  
**Arquivo:** `agents/plot_analysis/contracts.py`  
**Reqs:** CC-01, CC-02, CC-03  
**Depende de:** nada  

**O que fazer:**

Substituir `target: PlotAnalysisTarget` por `targets: list[PlotAnalysisTarget]`
em `PlotAnalysisInput`:

```python
# antes
class PlotAnalysisInput(AliasedModel):
    user_question: str
    target: PlotAnalysisTarget

# depois
from pydantic import Field

class PlotAnalysisInput(AliasedModel):
    user_question: str
    targets: list[PlotAnalysisTarget] = Field(min_length=1)
```

`PlotAnalysisOutput` e demais classes: não mudar.

**Done when:**
- `PlotAnalysisInput` tem `targets: list[PlotAnalysisTarget]`
- `from plot_analysis.contracts import PlotAnalysisInput; PlotAnalysisInput(user_question="x", targets=[...])` funciona
- `PlotAnalysisInput(user_question="x", target=...)` lança `ValidationError` (campo removido)

**Gate:** `python -m pytest agents/plot_analysis/tests/ -v` — os testes existentes que constroem `PlotAnalysisInput` via `target=` vão quebrar → esperado, serão corrigidos em T7.

---

## T2 — Atualizar service.py: multi-target + prompt comparação

**Status:** TODO  
**Arquivo:** `agents/plot_analysis/service.py`  
**Reqs:** CC-04, CC-05, CC-06, CC-07, CC-08  
**Depende de:** T1  

**O que fazer:**

1. Mudar assinatura de `_build_system_prompt` para aceitar `mode: Literal["single", "comparison"]`:

```python
from typing import Literal

def _build_system_prompt(mode: Literal["single", "comparison"] = "single") -> str:
    if mode == "comparison":
        return (
            "You are a data visualization expert. Compare the chart images provided by the user.\n"
            "Return ONLY a valid JSON object:\n"
            '{"chartType":"comparison","title":null,"axes":null,\n'
            '"summary":"...","insights":["..."],"dataPoints":[],"confidence":"low|medium|high"}\n\n'
            "Rules for comparison:\n"
            "- chartType: always 'comparison'\n"
            "- title: always null\n"
            "- axes: always null\n"
            "- summary: 3-5 sentences describing key differences and similarities between charts\n"
            "- insights: up to 7 comparative observations (trends, patterns, scale, outliers)\n"
            "- dataPoints: always empty list\n"
            "- confidence: 'high' if all charts are clear, 'medium' if some details are unclear, 'low' if charts are illegible\n"
            "Respond in the same language as the user question."
        )
    # existing single-chart prompt (unchanged)
    return (
        "You are a data visualization expert. Analyze the chart image provided by the user.\n"
        "Return ONLY a valid JSON object:\n"
        '{"chartType":"...","title":"...","axes":{"x":"...","y":"..."},\n'
        '"summary":"...","insights":["..."],\n'
        '"dataPoints":[{"label":"...","value":"..."}],"confidence":"low|medium|high"}\n\n'
        "Rules:\n"
        "- chartType: bar, line, pie, scatter, histogram, area, heatmap, box, or 'unknown'\n"
        "- title: extracted title text or null\n"
        "- axes: axis labels or null if not visible\n"
        "- summary: 2-3 sentences about what the chart shows\n"
        "- insights: up to 5 key observations\n"
        "- dataPoints: visible values when legible; empty list if not legible\n"
        "- confidence: 'high'=all fields extracted, 'medium'=some missing, 'low'=unclear\n"
        "Respond in the same language as the user question."
    )
```

2. Mudar `_analyze_with_llm` para receber `targets: list[PlotAnalysisTarget]`:

```python
async def _analyze_with_llm(
    targets: list[PlotAnalysisTarget],
    user_question: str,
    config: AiProviderConfig,
) -> PlotAnalysisOutput:
    if not _supports_vision(config):
        return PlotAnalysisOutput(
            success=False,
            message=f"O modelo '{config.model}' não suporta análise de imagens...",
            confidence="low",
        )

    mode = "comparison" if len(targets) > 1 else "single"

    image_parts = [
        {
            "type": "image_url",
            "image_url": {"url": f"data:{t.mime_type};base64,{''.join(t.base64_content.split())}"},
        }
        for t in targets
    ]

    response = await client.chat.completions.create(
        model=config.model,
        temperature=0.1,
        messages=[
            {"role": "system", "content": _build_system_prompt(mode)},
            {
                "role": "user",
                "content": [{"type": "text", "text": user_question}] + image_parts,
            },
        ],
    )
    # ... parsing JSON igual ao atual
```

3. Mudar assinatura pública:
```python
async def run_plot_analysis_agent(
    user_question: str,
    targets: list[PlotAnalysisTarget],   # era: target: PlotAnalysisTarget
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput:
```

4. Atualizar `_fallback_output` para receber `targets` (usar `targets[0]` para nome no msg).

**Done when:**
- `run_plot_analysis_agent("q", targets=[t1])` funciona como antes
- `run_plot_analysis_agent("q", targets=[t1, t2])` chama LLM com 2 `image_url` parts
- `_build_system_prompt("comparison")` retorna prompt com `"chartType":"comparison"`

**Gate:** `python -m pytest agents/plot_analysis/tests/ -v` (T7 vai adicionar os novos testes; por ora os existentes ainda falham em CC-04 — esperado).

---

## T3 — Atualizar app.py: chamar run_plot_analysis_agent com targets

**Status:** TODO  
**Arquivo:** `agents/app.py`  
**Reqs:** CC-13  
**Depende de:** T1, T2  

**O que fazer:**

Localizar o handler `run_plot_analysis` (endpoint `POST /agents/plot-analysis/run`) e
atualizar a chamada:

```python
# antes
output = await run_plot_analysis_agent(
    request.input.user_question,
    request.input.target,          # <-- trocar
    preferred_provider=request.ai_provider,
    override=override,
)

# depois
output = await run_plot_analysis_agent(
    request.input.user_question,
    request.input.targets,         # <-- targets (list)
    preferred_provider=request.ai_provider,
    override=override,
)
```

**Done when:**
- `app.py` não tem mais referência a `request.input.target` (singular)
- O servidor FastAPI sobe sem erros: `cd agents && python -m uvicorn app:app --port 8000`

**Gate:** `python -c "from app import app; print('OK')"` no diretório `agents/`.

---

## T4 — Atualizar chat/agent.py: extrair todas as imagens

**Status:** TODO  
**Arquivo:** `agents/chat/agent.py`  
**Reqs:** CC-09, CC-10  
**Depende de:** T1  
**Paralelo com:** T5  

**O que fazer:**

1. Adicionar `_extract_all_images_from_messages`:

```python
def _extract_all_images_from_messages(messages: list) -> list[dict]:
    """Retorna todas as imagens base64 presentes nas mensagens, em ordem cronológica."""
    results = []
    for msg in messages:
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
                results.append({"base64Content": b64, "mimeType": mime, "originalName": f"chart.{ext}"})
    return results
```

2. Em `_build_coordinator_request`, trocar o enriquecimento de `analyze_plot`:

```python
# antes
if tool_call["name"] in ("analyze_plot", "analyze_stock_chart"):
    b64, mime, name = _extract_image_from_messages(request.context.messages)
    parsed_args = {**parsed_args, "base64Content": b64, "mimeType": mime, "originalName": name}

# depois
if tool_call["name"] == "analyze_stock_chart":
    b64, mime, name = _extract_image_from_messages(request.context.messages)
    parsed_args = {**parsed_args, "base64Content": b64, "mimeType": mime, "originalName": name}
elif tool_call["name"] == "analyze_plot":
    images = _extract_all_images_from_messages(request.context.messages)
    parsed_args = {**parsed_args, "images": images}
```

**Done when:**
- `_extract_all_images_from_messages` existe e retorna lista
- `analyze_plot` usa `images` list; `analyze_stock_chart` continua usando `base64Content` singular

**Gate:** `python -m pytest agents/chat/tests/ -v` — testes existentes de chat devem passar.

---

## T5 — Atualizar coordinator/agent.py: construir targets a partir de images list

**Status:** TODO  
**Arquivo:** `agents/coordinator/agent.py`  
**Reqs:** CC-11, CC-12  
**Depende de:** T1, T2  
**Paralelo com:** T4  

**O que fazer:**

1. Em `_get_tool_user_prompt` para `analyze_plot`, incluir contagem de imagens:

```python
elif tool == "analyze_plot":
    image_count = sum(
        1 for att in request.context.attachments
        if att.mime_type.startswith("image/")
    )
    return (
        f'Return: {{"user_question": "<question about the {image_count} chart(s)>"}}\n'
        f"User message: {user_message}"
    )
```

2. Substituir o branch `analyze_plot` em `run_coordinator`:

```python
elif tool == "analyze_plot":
    from plot_analysis.contracts import PlotAnalysisTarget
    from plot_analysis.service import run_plot_analysis_agent

    # CC-12: ler lista de imagens; fallback para base64Content singular (backward compat)
    images = tool_input.get("images") or []
    if not images:
        b64 = tool_input.get("base64Content", "")
        if b64:
            images = [{
                "base64Content": b64,
                "mimeType": tool_input.get("mimeType", "image/png"),
                "originalName": tool_input.get("originalName", "chart.png"),
            }]

    targets = [
        PlotAnalysisTarget(
            attachment_id=f"img-{i}",
            original_name=img.get("originalName", f"chart-{i}.png"),
            mime_type=img.get("mimeType", "image/png"),
            message_id=None,
            base64_content=img.get("base64Content", ""),
        )
        for i, img in enumerate(images)
        if img.get("base64Content")
    ]

    if not targets:
        return {
            "success": False,
            "message": "Nenhuma imagem de gráfico encontrada. Por favor envie uma imagem de gráfico.",
        }

    print(
        f"[COORDINATOR][ANALYZE_PLOT] targets={len(targets)} provider={request.ai_provider!r}",
        flush=True,
    )
    user_q = tool_input.get("user_question") or request.user_message
    result = await run_plot_analysis_agent(
        user_q,
        targets=targets,
        preferred_provider=request.ai_provider,
        override=override,
    )
    print(
        f"[COORDINATOR][ANALYZE_PLOT] result success={result.success} msg={result.message!r}",
        flush=True,
    )
    return result.model_dump(by_alias=True, exclude_none=True)
```

**Done when:**
- Coordinator constrói `targets` a partir de `images` list
- Backward compat: `tool_input` com `base64Content` (sem `images`) ainda funciona
- `targets` vazio → retorna erro claro

**Gate:** `python -m pytest agents/coordinator/tests/ -v`

---

## T6 — Novos testes: coordinator

**Status:** TODO  
**Arquivo:** `agents/coordinator/tests/test_agent.py`  
**Reqs:** CC-15, CC-16  
**Depende de:** T5  

**O que fazer:**

Adicionar ao arquivo de testes existente:

```python
@pytest.mark.asyncio
async def test_analyze_plot_multi_image_passes_two_targets(make_request):
    """Quando tool_input tem images=[img1, img2], coordinator chama run_plot_analysis_agent
    com targets de length 2."""
    from unittest.mock import AsyncMock, patch
    from plot_analysis.contracts import PlotAnalysisOutput

    mock_output = PlotAnalysisOutput(
        success=True,
        message="ok",
        chart_type="comparison",
        summary="Gráfico A tem tendência crescente; B é estável.",
        insights=["A cresce 20% mais rápido que B"],
        confidence="high",
    )

    images = [
        {"base64Content": "aaa=", "mimeType": "image/png", "originalName": "chart1.png"},
        {"base64Content": "bbb=", "mimeType": "image/png", "originalName": "chart2.png"},
    ]

    request = make_request(tool="analyze_plot", tool_params={"images": images, "user_question": "compare"})

    with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_svc:
        mock_svc.return_value = mock_output
        result = await run_coordinator(request)

    call_kwargs = mock_svc.call_args
    targets_arg = call_kwargs.kwargs.get("targets") or call_kwargs.args[1]
    assert len(targets_arg) == 2
    assert targets_arg[0].base64_content == "aaa="
    assert targets_arg[1].base64_content == "bbb="


@pytest.mark.asyncio
async def test_analyze_plot_backward_compat_single_base64(make_request):
    """tool_input com base64Content singular (sem images) ainda funciona."""
    from unittest.mock import AsyncMock, patch
    from plot_analysis.contracts import PlotAnalysisOutput

    mock_output = PlotAnalysisOutput(success=True, message="ok", chart_type="bar", confidence="high")

    request = make_request(tool="analyze_plot", tool_params={
        "base64Content": "abc=", "mimeType": "image/png", "originalName": "chart.png",
        "user_question": "o que mostra?"
    })

    with patch("plot_analysis.service.run_plot_analysis_agent", new_callable=AsyncMock) as mock_svc:
        mock_svc.return_value = mock_output
        result = await run_coordinator(request)

    call_kwargs = mock_svc.call_args
    targets_arg = call_kwargs.kwargs.get("targets") or call_kwargs.args[1]
    assert len(targets_arg) == 1
    assert targets_arg[0].base64_content == "abc="
```

**Done when:**
- 2 novos testes passando
- `python -m pytest agents/coordinator/tests/ -v` 100%

**Gate:** `python -m pytest agents/coordinator/tests/ -v`

---

## T7 — Novos testes: service + atualizar testes existentes

**Status:** TODO  
**Arquivo:** `agents/plot_analysis/tests/test_plot_analysis.py`  
**Reqs:** CC-14, CC-16, CC-17  
**Depende de:** T1, T2  

**O que fazer:**

1. **Corrigir testes existentes** que usam `target=` singular:
   - Qualquer construção `PlotAnalysisInput(user_question=..., target=...)` → trocar para `targets=[...]`
   - Qualquer chamada `run_plot_analysis_agent(..., target=...)` → trocar para `targets=[...]`

2. **Adicionar novos testes:**

```python
# CC-14a
@pytest.mark.asyncio
async def test_comparison_two_charts_calls_llm_with_two_image_parts():
    """Com 2 targets, _analyze_with_llm envia 2 image_url parts no messages array."""
    t1 = _make_target("chart1.png")
    t2 = _make_target("chart2.png")
    config = _make_mock_config()
    comparison_response = json.dumps({
        "chartType": "comparison", "title": None, "axes": None,
        "summary": "Gráfico 1 é crescente; Gráfico 2 é estável.",
        "insights": ["1 sobe 20% mais rápido"], "dataPoints": [], "confidence": "high"
    })

    with patch("openai.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_openai.return_value = mock_client
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(comparison_response)
        )
        from plot_analysis.service import _analyze_with_llm
        result = await _analyze_with_llm([t1, t2], "compare esses gráficos", config)

    call_args = mock_client.chat.completions.create.call_args
    messages = call_args.kwargs["messages"]
    user_msg = messages[1]
    image_parts = [p for p in user_msg["content"] if p.get("type") == "image_url"]
    assert len(image_parts) == 2


# CC-14b
@pytest.mark.asyncio
async def test_comparison_mode_returns_comparison_chart_type():
    """Com 2 targets, o output tem chart_type='comparison'."""
    t1 = _make_target("a.png")
    t2 = _make_target("b.png")
    config = _make_mock_config()
    comparison_response = json.dumps({
        "chartType": "comparison", "title": None, "axes": None,
        "summary": "Diferenças detectadas.", "insights": ["A sobe"], "dataPoints": [], "confidence": "medium"
    })
    with patch("openai.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_openai.return_value = mock_client
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(comparison_response)
        )
        from plot_analysis.service import _analyze_with_llm
        result = await _analyze_with_llm([t1, t2], "compare", config)

    assert result.chart_type == "comparison"
    assert result.data_points == []


# CC-14c
@pytest.mark.asyncio
async def test_single_chart_backward_compat():
    """Com 1 target, comportamento idêntico ao original."""
    t = _make_target()
    config = _make_mock_config()

    with patch("openai.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_openai.return_value = mock_client
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(_llm_response())
        )
        from plot_analysis.service import _analyze_with_llm
        result = await _analyze_with_llm([t], "o que mostra?", config)

    assert result.chart_type == "bar"
    assert result.success is True


# CC-14d
@pytest.mark.asyncio
async def test_comparison_three_charts_sends_three_image_parts():
    """Com 3 targets, envia 3 image_url parts."""
    targets = [_make_target(f"chart{i}.png") for i in range(3)]
    config = _make_mock_config()
    response = json.dumps({
        "chartType": "comparison", "title": None, "axes": None,
        "summary": "3 gráficos comparados.", "insights": [], "dataPoints": [], "confidence": "low"
    })
    with patch("openai.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_openai.return_value = mock_client
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(response)
        )
        from plot_analysis.service import _analyze_with_llm
        result = await _analyze_with_llm(targets, "compare todos", config)

    call_args = mock_client.chat.completions.create.call_args
    messages = call_args.kwargs["messages"]
    image_parts = [p for p in messages[1]["content"] if p.get("type") == "image_url"]
    assert len(image_parts) == 3


# CC-14e
@pytest.mark.asyncio
async def test_fallback_no_provider_multi_target():
    """Sem LLM configurado, retorna success=False mesmo com múltiplos targets."""
    from plot_analysis.service import run_plot_analysis_agent

    targets = [_make_target("a.png"), _make_target("b.png")]
    with patch("plot_analysis.service.try_get_ai_provider_config_with_override", return_value=None):
        result = await run_plot_analysis_agent("compare", targets=targets)

    assert result.success is False
```

**Done when:**
- Todos os testes existentes corrigidos e passando
- 5 novos testes passando
- `python -m pytest agents/plot_analysis/tests/ -v` 100%

**Gate:** `python -m pytest agents/ -v` — suite completa 100%.

---

## Checklist final

- [ ] T1 — contracts.py atualizado
- [ ] T2 — service.py: multi-target + prompt comparação
- [ ] T3 — app.py: chamada atualizada
- [ ] T4 — chat/agent.py: extrair todas imagens
- [ ] T5 — coordinator/agent.py: construir targets
- [ ] T6 — testes coordinator: 2 novos passando
- [ ] T7 — testes service: 5 novos + existentes corrigidos
- [ ] `python -m pytest agents/ -v` → 100%
- [ ] Commit na branch `feat/chart-comparison`
