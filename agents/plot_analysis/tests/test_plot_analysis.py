from __future__ import annotations

import json

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from plot_analysis.contracts import PlotAnalysisTarget


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_target(name="chart.png") -> PlotAnalysisTarget:
    return PlotAnalysisTarget(
        attachment_id="att-1",
        original_name=name,
        mime_type="image/png",
        base64_content="iVBORw0KGgo=",
    )


def _llm_response(**overrides) -> str:
    return json.dumps(
        {
            "chartType": "bar",
            "title": "Vendas por Mês",
            "axes": {"x": "Mês", "y": "Vendas (R$)"},
            "summary": "Gráfico de barras mostrando vendas mensais.",
            "insights": ["Janeiro teve pico.", "Queda em Fevereiro."],
            "dataPoints": [
                {"label": "Jan", "value": "1200"},
                {"label": "Fev", "value": "800"},
            ],
            "confidence": "high",
            **overrides,
        }
    )


def _make_mock_config():
    from shared.ai_provider_config import AiProviderConfig

    return AiProviderConfig(
        provider="groq",
        api_key="sk-test",
        model="gpt-4o",
        base_url=None,
    )


def _make_mock_completion(content: str):
    mock_completion = MagicMock()
    mock_completion.choices = [MagicMock()]
    mock_completion.choices[0].message.content = content
    return mock_completion


# ---------------------------------------------------------------------------
# Tests for _normalize_confidence (sync, private function)
# ---------------------------------------------------------------------------


def test_normalize_confidence_valid_values():
    """'low', 'medium', 'high' are preserved as-is."""
    from plot_analysis.service import _normalize_confidence

    assert _normalize_confidence("low") == "low"
    assert _normalize_confidence("medium") == "medium"
    assert _normalize_confidence("high") == "high"


def test_normalize_confidence_invalid_returns_low():
    """Any unrecognised value (e.g. 'very_high', '') maps to 'low'."""
    from plot_analysis.service import _normalize_confidence

    assert _normalize_confidence("very_high") == "low"
    assert _normalize_confidence("") == "low"


# ---------------------------------------------------------------------------
# Tests for _fallback_output (sync, private function)
# ---------------------------------------------------------------------------


def test_fallback_output_success_is_false():
    """_fallback_output always returns success=False."""
    from plot_analysis.service import _fallback_output

    result = _fallback_output([_make_target()])
    assert result.success is False


def test_fallback_output_contains_original_name():
    """_fallback_output includes the file name in the message."""
    from plot_analysis.service import _fallback_output

    result = _fallback_output([_make_target(name="myplot.png")])
    assert "myplot.png" in result.message


# ---------------------------------------------------------------------------
# Async tests for run_plot_analysis_agent
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_run_without_provider_returns_fallback():
    """When config is None (no API key), agent returns fallback without raising."""
    with patch(
        "plot_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("o que é isso?", targets=[_make_target()])

    assert result.success is False


@pytest.mark.anyio
async def test_run_with_llm_parses_all_fields():
    """A clean JSON response is parsed and all output fields are set correctly."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("o que é isso?", targets=[_make_target()])

    assert result.success is True
    assert result.chart_type == "bar"
    assert result.title == "Vendas por Mês"
    assert result.axes is not None
    assert result.axes.x == "Mês"
    assert result.axes.y == "Vendas (R$)"
    assert result.summary == "Gráfico de barras mostrando vendas mensais."
    assert result.confidence == "high"


@pytest.mark.anyio
async def test_run_with_code_fence_response():
    """JSON wrapped in ```json...``` code fences is parsed correctly."""
    raw = "```json\n" + _llm_response() + "\n```"
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(raw)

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("que gráfico é esse?", targets=[_make_target()])

    assert result.success is True
    assert result.chart_type == "bar"


@pytest.mark.anyio
async def test_run_handles_llm_exception_gracefully():
    """If the LLM call raises, agent returns success=False without re-raising."""
    mock_config = _make_mock_config()

    with (
        patch(
            "plot_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=Exception("network error")
        )
        mock_openai.return_value = mock_client

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("análise", targets=[_make_target()])

    assert result.success is False


@pytest.mark.anyio
async def test_run_parses_data_points():
    """dataPoints in the LLM response are mapped to output.data_points."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("valores?", targets=[_make_target()])

    assert len(result.data_points) == 2
    assert result.data_points[0].label == "Jan"
    assert result.data_points[0].value == "1200"


@pytest.mark.anyio
async def test_run_parses_insights():
    """insights list in the LLM response is mapped to output.insights."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("insights?", targets=[_make_target()])

    assert len(result.insights) == 2
    assert "Janeiro teve pico." in result.insights


def test_supports_vision_groq_text_only_model_returns_false():
    """Groq provider with a text-only model name must return False."""
    from shared.ai_provider_config import AiProviderConfig
    from plot_analysis.service import _supports_vision

    config = AiProviderConfig(provider="groq", api_key="k", model="llama-3.1-8b-instant", base_url=None)
    assert _supports_vision(config) is False


def test_supports_vision_groq_vision_model_returns_true():
    """Groq provider with a vision-capable model name must return True."""
    from shared.ai_provider_config import AiProviderConfig
    from plot_analysis.service import _supports_vision

    config = AiProviderConfig(provider="groq", api_key="k", model="llama-3.2-11b-vision-preview", base_url=None)
    assert _supports_vision(config) is True


def test_supports_vision_openrouter_always_true():
    """Non-Groq providers are assumed vision-capable regardless of model name."""
    from shared.ai_provider_config import AiProviderConfig
    from plot_analysis.service import _supports_vision

    config = AiProviderConfig(provider="openrouter", api_key="k", model="some-text-only-model", base_url=None)
    assert _supports_vision(config) is True


@pytest.mark.anyio
async def test_run_with_non_vision_groq_model_returns_error_without_llm_call():
    """When Groq model doesn't support vision, agent returns error without calling LLM."""
    from shared.ai_provider_config import AiProviderConfig

    config = AiProviderConfig(provider="groq", api_key="k", model="llama-3.1-8b-instant", base_url=None)

    with (
        patch(
            "plot_analysis.service.try_get_ai_provider_config_with_override",
            return_value=config,
        ),
        patch("plot_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("analise", targets=[_make_target()])

    mock_openai.assert_not_called()
    assert result.success is False
    assert "visão" in result.message.lower() or "vision" in result.message.lower() or "suporta" in result.message.lower()


@pytest.mark.anyio
async def test_run_with_invalid_confidence_normalizes():
    """An unrecognised confidence value from the LLM is normalised to 'low'."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response(confidence="extreme"))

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("confiança?", targets=[_make_target()])

    assert result.confidence == "low"


# ---------------------------------------------------------------------------
# CC-14: Testes de comparação multi-target
# ---------------------------------------------------------------------------


def _comparison_llm_response(**overrides) -> str:
    return json.dumps(
        {
            "chartType": "comparison",
            "title": None,
            "axes": None,
            "summary": "Gráfico A cresce; Gráfico B é estável.",
            "insights": ["A sobe 20% mais rápido que B"],
            "dataPoints": [],
            "confidence": "high",
            **overrides,
        }
    )


@pytest.mark.anyio
async def test_comparison_two_charts_sends_two_image_url_parts():
    """Com 2 targets, _analyze_with_llm envia 2 image_url parts no messages do usuário."""
    t1 = _make_target("chart1.png")
    t2 = _make_target("chart2.png")
    mock_config = _make_mock_config()

    with patch("plot_analysis.service.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(_comparison_llm_response())
        )
        mock_openai.return_value = mock_client

        from plot_analysis.service import _analyze_with_llm

        await _analyze_with_llm([t1, t2], "compare esses gráficos", mock_config)

    call_kwargs = mock_client.chat.completions.create.call_args.kwargs
    user_content = call_kwargs["messages"][1]["content"]
    image_parts = [p for p in user_content if p.get("type") == "image_url"]
    assert len(image_parts) == 2


@pytest.mark.anyio
async def test_comparison_mode_returns_comparison_chart_type():
    """Com 2 targets, output tem chart_type='comparison' e data_points vazio."""
    mock_config = _make_mock_config()

    with patch("plot_analysis.service.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(_comparison_llm_response())
        )
        mock_openai.return_value = mock_client

        from plot_analysis.service import _analyze_with_llm

        result = await _analyze_with_llm(
            [_make_target("a.png"), _make_target("b.png")], "compare", mock_config
        )

    assert result.chart_type == "comparison"
    assert result.data_points == []
    assert result.success is True


@pytest.mark.anyio
async def test_single_target_backward_compat_via_public_api():
    """Com 1 target via API pública, comportamento idêntico ao original."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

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

        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent("o que mostra?", targets=[_make_target()])

    assert result.chart_type == "bar"
    assert result.success is True


@pytest.mark.anyio
async def test_comparison_three_charts_sends_three_image_parts():
    """Com 3 targets, envia 3 image_url parts."""
    targets = [_make_target(f"chart{i}.png") for i in range(3)]
    mock_config = _make_mock_config()

    with patch("plot_analysis.service.AsyncOpenAI") as mock_openai:
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            return_value=_make_mock_completion(_comparison_llm_response())
        )
        mock_openai.return_value = mock_client

        from plot_analysis.service import _analyze_with_llm

        await _analyze_with_llm(targets, "compare todos", mock_config)

    call_kwargs = mock_client.chat.completions.create.call_args.kwargs
    image_parts = [
        p for p in call_kwargs["messages"][1]["content"] if p.get("type") == "image_url"
    ]
    assert len(image_parts) == 3


@pytest.mark.anyio
async def test_fallback_no_provider_multi_target():
    """Sem LLM configurado, retorna success=False com múltiplos targets."""
    with patch(
        "plot_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        from plot_analysis.service import run_plot_analysis_agent

        result = await run_plot_analysis_agent(
            "compare", targets=[_make_target("a.png"), _make_target("b.png")]
        )

    assert result.success is False
