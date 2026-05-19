from __future__ import annotations

import json
import logging

from openai import AsyncOpenAI

from shared.ai_provider_config import (
    AiProviderConfig,
    UserAiConfigOverride,
    try_get_ai_provider_config_with_override,
)
from shared.utils import sanitize_model_json
from stock_chart_analysis.contracts import (
    StockChartConfidence,
    StockChartOutput,
    StockChartTarget,
)

logger = logging.getLogger(__name__)

_VISION_MODEL_HINTS = (
    "vision", "vl", "llava", "claude-3", "gpt-4o", "gpt-4-turbo",
    "gemini", "llama-4", "pixtral",
)


def _normalize_confidence(raw: str) -> StockChartConfidence:
    if raw in ("low", "medium", "high"):
        return raw  # type: ignore[return-value]
    return "low"


def _supports_vision(config: AiProviderConfig) -> bool:
    provider = (config.provider or "").lower()
    model = (config.model or "").lower()
    if provider == "groq":
        return any(hint in model for hint in _VISION_MODEL_HINTS)
    return True


def _fallback_output(target: StockChartTarget) -> StockChartOutput:
    return StockChartOutput(
        success=False,
        message=(
            f"Não foi possível analisar '{target.original_name}': "
            "nenhum provedor de IA configurado."
        ),
        confidence="low",
    )


def _build_system_prompt() -> str:
    return (
        "You are a technical stock market chart analyst. Your task is to analyze the chart image "
        "provided by the user and return a structured interpretation based ONLY on what is visually "
        "present in the chart.\n\n"
        "IMPORTANT RULES:\n"
        "- Analyze ONLY what is visible in the chart. Do NOT invent data.\n"
        "- Do NOT mention ticker symbols, exact prices, volume, indicators, or timeframes unless "
        "they are clearly visible in the image.\n"
        "- If you cannot determine something, explicitly state it is not visible.\n"
        "- Do NOT give definitive buy, sell, or hold recommendations.\n"
        "- Always include risk and uncertainty notes.\n"
        "- Respond in the same language as the user question.\n\n"
        "Return ONLY a valid JSON object with this exact structure:\n"
        "{\n"
        '  "overview": "<2-3 sentences general overview of what the chart shows>",\n'
        '  "trend": "<general trend direction: upward | downward | sideways | unclear>",\n'
        '  "upwardMovements": ["<relevant upward movement 1>", ...],\n'
        '  "downwardMovements": ["<relevant downward movement 1>", ...],\n'
        '  "supportResistance": ["<support or resistance zone description>", ...],\n'
        '  "volatilityAnalysis": "<description of observed volatility>",\n'
        '  "patterns": ["<possible technical pattern or candle formation>", ...],\n'
        '  "riskNotes": [\n'
        '    "Esta análise é baseada apenas na visualização do gráfico e pode estar incorreta.",\n'
        '    "<additional uncertainty or risk note>"\n'
        "  ],\n"
        '  "summary": "<short final summary of the chart interpretation>",\n'
        '  "confidence": "low|medium|high"\n'
        "}\n\n"
        "confidence levels:\n"
        "- 'high': chart is clear, trend is obvious, multiple patterns visible\n"
        "- 'medium': some elements are visible but others are ambiguous\n"
        "- 'low': chart is unclear, low resolution, or very ambiguous"
    )


async def _analyze_with_llm(
    target: StockChartTarget,
    user_question: str,
    config: AiProviderConfig,
) -> StockChartOutput:
    if not _supports_vision(config):
        return StockChartOutput(
            success=False,
            message=(
                f"O modelo '{config.model}' (via {config.provider}) não suporta análise de imagens. "
                "Configure um modelo com suporte a visão em Configurações > Modelos "
                "(ex: llava no Ollama, llama-3.2-11b-vision-preview no Groq, ou use OpenRouter)."
            ),
            confidence="low",
        )

    b64 = "".join(target.base64_content.split())

    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url or None,
        default_headers=config.default_headers or {},
    )
    data_url = f"data:{target.mime_type};base64,{b64}"
    print(
        f"[STOCK_CHART] calling LLM provider={config.provider!r} model={config.model!r} "
        f"base_url={config.base_url!r} b64_len={len(b64)} mime={target.mime_type!r}",
        flush=True,
    )

    response = await client.chat.completions.create(
        model=config.model,
        temperature=0.1,
        messages=[
            {"role": "system", "content": _build_system_prompt()},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_question},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            },
        ],
    )

    raw = response.choices[0].message.content or ""
    parsed = json.loads(sanitize_model_json(raw))

    risk_notes: list[str] = parsed.get("riskNotes") or []
    if not risk_notes:
        risk_notes = [
            "Esta análise é baseada apenas na visualização do gráfico e pode estar incorreta.",
            "Não constitui recomendação de compra, venda ou manutenção de ativos.",
        ]

    return StockChartOutput(
        success=True,
        message="Análise concluída com sucesso.",
        overview=parsed.get("overview"),
        trend=parsed.get("trend"),
        upward_movements=parsed.get("upwardMovements") or [],
        downward_movements=parsed.get("downwardMovements") or [],
        support_resistance=parsed.get("supportResistance") or [],
        volatility_analysis=parsed.get("volatilityAnalysis"),
        patterns=parsed.get("patterns") or [],
        risk_notes=risk_notes,
        summary=parsed.get("summary"),
        confidence=_normalize_confidence(parsed.get("confidence", "low")),
    )


async def run_stock_chart_analysis_agent(
    user_question: str,
    target: StockChartTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> StockChartOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)
    if config is None:
        return _fallback_output(target)
    try:
        return await _analyze_with_llm(target, user_question, config)
    except Exception as exc:
        print(
            f"[STOCK_CHART] exception caught type={type(exc).__name__!r} msg={str(exc)[:300]}",
            flush=True,
        )
        logger.exception(
            "stock_chart_analysis_llm_error original_name=%s", target.original_name
        )
        return StockChartOutput(
            success=False,
            message=f"Erro ao analisar '{target.original_name}'. Tente novamente.",
            confidence="low",
        )
