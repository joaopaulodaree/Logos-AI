from __future__ import annotations

import json
import logging
from typing import Literal

from openai import AsyncOpenAI

from shared.ai_provider_config import (
    AiProviderConfig,
    UserAiConfigOverride,
    try_get_ai_provider_config_with_override,
)
from shared.utils import sanitize_model_json
from plot_analysis.contracts import (
    PlotAnalysisAxes,
    PlotAnalysisConfidence,
    PlotAnalysisDataPoint,
    PlotAnalysisOutput,
    PlotAnalysisTarget,
)

logger = logging.getLogger(__name__)


def _normalize_confidence(raw: str) -> PlotAnalysisConfidence:
    if raw in ("low", "medium", "high"):
        return raw  # type: ignore[return-value]
    return "low"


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
            "- confidence: 'high' if all charts are clear, 'medium' if some unclear, 'low' if illegible\n"
            "Respond in the same language as the user question."
        )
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


def _fallback_output(targets: list[PlotAnalysisTarget]) -> PlotAnalysisOutput:
    name = targets[0].original_name if targets else "chart"
    return PlotAnalysisOutput(
        success=False,
        message=(
            f"Não foi possível analisar '{name}': "
            "nenhum provedor de IA configurado."
        ),
        confidence="low",
    )


_VISION_MODEL_HINTS = ("vision", "vl", "llava", "claude-3", "gpt-4o", "gpt-4-turbo", "gemini", "llama-4", "pixtral")


def _supports_vision(config: AiProviderConfig) -> bool:
    """Heuristic: return False only when we are certain the model can't handle images."""
    provider = (config.provider or "").lower()
    model = (config.model or "").lower()
    if provider == "groq":
        return any(hint in model for hint in _VISION_MODEL_HINTS)
    return True


async def _analyze_with_llm(
    targets: list[PlotAnalysisTarget],
    user_question: str,
    config: AiProviderConfig,
) -> PlotAnalysisOutput:
    if not _supports_vision(config):
        return PlotAnalysisOutput(
            success=False,
            message=(
                f"O modelo '{config.model}' (via {config.provider}) não suporta análise de imagens. "
                "Configure um modelo com suporte a visão em Configurações > Modelos "
                "(ex: llava no Ollama, llama-3.2-11b-vision-preview no Groq, ou use OpenRouter)."
            ),
            confidence="low",
        )

    mode: Literal["single", "comparison"] = "comparison" if len(targets) > 1 else "single"

    image_parts = [
        {
            "type": "image_url",
            "image_url": {"url": f"data:{t.mime_type};base64,{''.join(t.base64_content.split())}"},
        }
        for t in targets
    ]

    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url or None,
        default_headers=config.default_headers or {},
    )
    print(
        f"[PLOT_ANALYSIS] calling LLM mode={mode!r} targets={len(targets)} "
        f"provider={config.provider!r} model={config.model!r}",
        flush=True,
    )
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
    raw = response.choices[0].message.content or ""
    parsed = json.loads(sanitize_model_json(raw))

    raw_axes = parsed.get("axes") or {}
    axes = PlotAnalysisAxes(
        x=raw_axes.get("x") if isinstance(raw_axes, dict) else None,
        y=raw_axes.get("y") if isinstance(raw_axes, dict) else None,
    ) if raw_axes else None

    raw_points = parsed.get("dataPoints") or []
    data_points = [
        PlotAnalysisDataPoint(label=str(p.get("label", "")), value=str(p.get("value", "")))
        for p in raw_points
        if isinstance(p, dict)
    ]

    return PlotAnalysisOutput(
        success=True,
        message="Análise concluída com sucesso.",
        chart_type=parsed.get("chartType"),
        title=parsed.get("title"),
        axes=axes,
        summary=parsed.get("summary"),
        insights=parsed.get("insights") or [],
        data_points=data_points,
        confidence=_normalize_confidence(parsed.get("confidence", "low")),
    )


async def run_plot_analysis_agent(
    user_question: str,
    targets: list[PlotAnalysisTarget],
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAnalysisOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)
    if config is None:
        return _fallback_output(targets)
    first_name = targets[0].original_name if targets else "chart"
    try:
        return await _analyze_with_llm(targets, user_question, config)
    except Exception as exc:
        print(
            f"[PLOT_ANALYSIS] exception caught type={type(exc).__name__!r} msg={str(exc)[:300]}",
            flush=True,
        )
        logger.exception("plot_analysis_llm_error original_name=%s", first_name)
        return PlotAnalysisOutput(
            success=False,
            message=f"Erro ao analisar '{first_name}'. Tente novamente.",
            confidence="low",
        )
