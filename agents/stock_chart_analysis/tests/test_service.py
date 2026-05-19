from __future__ import annotations

import json

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from stock_chart_analysis.contracts import StockChartTarget


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_target(name: str = "stock_chart.png") -> StockChartTarget:
    return StockChartTarget(
        attachment_id="att-1",
        original_name=name,
        mime_type="image/png",
        base64_content="iVBORw0KGgo=",
    )


def _llm_response(**overrides) -> str:
    return json.dumps(
        {
            "overview": "Gráfico de candles do ativo XYZ mostrando movimento de alta.",
            "trend": "Tendência de alta no curto prazo.",
            "upwardMovements": ["Alta forte de ~5% na sessão anterior."],
            "downwardMovements": ["Pequena correção no início do período."],
            "supportResistance": ["Suporte próximo ao nível 100.", "Resistência em 120."],
            "volatilityAnalysis": "Volatilidade moderada com ATR visível.",
            "patterns": ["Possível padrão de martelo (hammer) na base."],
            "riskNotes": [
                "Análise baseada apenas no visual do gráfico.",
                "Não constitui recomendação de compra ou venda.",
            ],
            "summary": "O gráfico indica momentum de alta, mas com cautela.",
            "confidence": "medium",
            **overrides,
        }
    )


def _make_mock_config():
    from shared.ai_provider_config import AiProviderConfig

    return AiProviderConfig(
        provider="openrouter",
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
# _normalize_confidence
# ---------------------------------------------------------------------------


def test_normalize_confidence_valid_values():
    """'low', 'medium', 'high' are preserved as-is."""
    from stock_chart_analysis.service import _normalize_confidence

    assert _normalize_confidence("low") == "low"
    assert _normalize_confidence("medium") == "medium"
    assert _normalize_confidence("high") == "high"


def test_normalize_confidence_invalid_returns_low():
    """Any unrecognised value maps to 'low'."""
    from stock_chart_analysis.service import _normalize_confidence

    assert _normalize_confidence("extreme") == "low"
    assert _normalize_confidence("") == "low"


# ---------------------------------------------------------------------------
# _fallback_output
# ---------------------------------------------------------------------------


def test_fallback_output_success_is_false():
    from stock_chart_analysis.service import _fallback_output

    result = _fallback_output(_make_target())
    assert result.success is False


def test_fallback_output_contains_original_name():
    from stock_chart_analysis.service import _fallback_output

    target = _make_target(name="btc_chart.png")
    result = _fallback_output(target)
    assert "btc_chart.png" in result.message


# ---------------------------------------------------------------------------
# run_stock_chart_analysis_agent
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_run_without_provider_returns_fallback():
    """When config is None (no API key), agent returns fallback without raising."""
    with patch(
        "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("What trend?", target=_make_target())

    assert result.success is False


@pytest.mark.anyio
async def test_run_with_llm_parses_all_fields():
    """A clean JSON response is parsed and all output fields are set correctly."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("What trend?", target=_make_target())

    assert result.success is True
    assert result.trend == "Tendência de alta no curto prazo."
    assert result.confidence == "medium"
    assert len(result.upward_movements) == 1
    assert len(result.support_resistance) == 2
    assert len(result.risk_notes) == 2


@pytest.mark.anyio
async def test_run_with_code_fence_response():
    """JSON wrapped in ```json...``` code fences is parsed correctly."""
    raw = "```json\n" + _llm_response() + "\n```"
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(raw)

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("Trend?", target=_make_target())

    assert result.success is True
    assert result.trend is not None


@pytest.mark.anyio
async def test_run_handles_llm_exception_gracefully():
    """If the LLM call raises, agent returns success=False without re-raising."""
    mock_config = _make_mock_config()

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=Exception("network error")
        )
        mock_openai.return_value = mock_client

        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("análise", target=_make_target())

    assert result.success is False


@pytest.mark.anyio
async def test_run_with_invalid_confidence_normalizes():
    """An unrecognised confidence value from the LLM is normalised to 'low'."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response(confidence="extreme"))

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("confiança?", target=_make_target())

    assert result.confidence == "low"


@pytest.mark.anyio
async def test_run_with_non_vision_groq_model_returns_error():
    """When Groq text-only model is used, agent returns error without calling LLM."""
    from shared.ai_provider_config import AiProviderConfig

    config = AiProviderConfig(
        provider="groq", api_key="k", model="llama-3.1-8b-instant", base_url=None
    )

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("analise", target=_make_target())

    mock_openai.assert_not_called()
    assert result.success is False
    assert any(
        word in result.message.lower()
        for word in ("visão", "vision", "suporta", "imagem")
    )


@pytest.mark.anyio
async def test_run_risk_notes_always_present_in_successful_response():
    """Successful analysis always includes at least one risk/disclaimer note."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

    with (
        patch(
            "stock_chart_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("stock_chart_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        from stock_chart_analysis.service import run_stock_chart_analysis_agent

        result = await run_stock_chart_analysis_agent("risks?", target=_make_target())

    assert len(result.risk_notes) >= 1
