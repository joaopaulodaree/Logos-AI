from __future__ import annotations

import base64
import io
import json
import logging

import pandas as pd
from openai import AsyncOpenAI

from shared.ai_provider_config import (
    AiProviderConfig,
    UserAiConfigOverride,
    try_get_ai_provider_config_with_override,
)
from shared.utils import sanitize_model_json
from spreadsheet_analysis.contracts import (
    SpreadsheetAnalysisInput,
    SpreadsheetAnalysisOutput,
    SpreadsheetAnalysisTarget,
    SpreadsheetConfidence,
    SpreadsheetDataPoint,
)

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _normalize_confidence(raw: str) -> SpreadsheetConfidence:
    if raw in ("low", "medium", "high"):
        return raw  # type: ignore[return-value]
    return "low"


def _parse_file(target: SpreadsheetAnalysisTarget) -> tuple[pd.DataFrame, list[str]]:
    raw = base64.b64decode(target.base64_content)
    is_xlsx = "spreadsheetml" in target.mime_type or target.original_name.endswith(".xlsx")

    if is_xlsx:
        xf = pd.ExcelFile(io.BytesIO(raw))
        sheet_names: list[str] = xf.sheet_names
        df = xf.parse(sheet_name=0)
        return df, sheet_names
    else:
        df = pd.read_csv(io.StringIO(raw.decode("utf-8", errors="replace")))
        return df, []


def _extract_stats(df: pd.DataFrame) -> dict:
    numeric_cols = df.select_dtypes(include="number").columns
    if len(numeric_cols) == 0:
        return {}

    stats: dict = {}
    for col in numeric_cols:
        series = df[col].dropna()
        col_sum = float(series.sum())
        col_mean = float(series.mean())
        col_min = float(series.min())
        col_max = float(series.max())
        col_count = int(series.count())

        stats[col] = {
            "sum": round(col_sum, 2),
            "mean": round(col_mean, 2),
            "min": round(col_min, 2),
            "max": round(col_max, 2),
            "count": col_count,
        }
    return stats


def _build_context(df: pd.DataFrame, stats: dict, available_sheets: list[str]) -> str:
    sheet_name = available_sheets[0] if available_sheets else "data"
    rows, cols = df.shape

    col_descriptions = ", ".join(f"{col} ({df[col].dtype})" for col in df.columns)

    lines: list[str] = [
        f"SHEET: {sheet_name}",
        f"SHAPE: {rows} rows x {cols} columns",
        f"COLUMNS: {col_descriptions}",
        "",
        "SAMPLE (first 5 rows):",
        df.head(5).to_csv(index=False),
        "",
        "NUMERIC STATS:",
    ]

    for col, col_stats in stats.items():
        lines.append(
            f"{col}: sum={col_stats['sum']}, mean={col_stats['mean']}, "
            f"min={col_stats['min']}, max={col_stats['max']}, count={col_stats['count']}"
        )

    if len(available_sheets) > 1:
        lines.append("")
        lines.append(f"OTHER SHEETS AVAILABLE: {', '.join(available_sheets[1:])}")

    return "\n".join(lines)


def _auto_summary_output(
    df: pd.DataFrame,
    stats: dict,
    available_sheets: list[str],
) -> SpreadsheetAnalysisOutput:
    row_count = len(df)
    column_count = len(df.columns)
    columns = list(df.columns.astype(str))
    numeric_count = len(stats)

    summary = (
        f"Planilha com {row_count} linhas e {column_count} colunas. "
        f"Colunas: {', '.join(columns)}. "
        f"{numeric_count} colunas numéricas encontradas."
    )

    data_points: list[SpreadsheetDataPoint] = []
    for col in stats:
        data_points.append(
            SpreadsheetDataPoint(label=f"Total {col}", value=str(round(stats[col]["sum"], 2)))
        )
        data_points.append(
            SpreadsheetDataPoint(label=f"Média {col}", value=str(round(stats[col]["mean"], 2)))
        )

    numeric_cols = list(stats.keys())
    suggestions: list[str] = []
    if numeric_cols:
        suggestions.append(f"Qual é o total de {numeric_cols[0]}?")
        suggestions.append(f"Qual é a média de {numeric_cols[0]}?")
        suggestions.append(f"Quais são os valores máximo e mínimo de {numeric_cols[0]}?")
    else:
        suggestions.append("Quais são os dados disponíveis nesta planilha?")
        suggestions.append("Qual é a distribuição dos valores nas colunas?")
        suggestions.append("Existem valores ausentes ou inconsistentes?")

    return SpreadsheetAnalysisOutput(
        success=True,
        message="Resumo automático gerado. Faça uma pergunta específica para análise detalhada.",
        row_count=row_count,
        column_count=column_count,
        columns=columns,
        summary=summary,
        data_points=data_points,
        suggestions=suggestions,
        available_sheets=available_sheets,
        confidence="high",
    )


def _fallback_output(target: SpreadsheetAnalysisTarget) -> SpreadsheetAnalysisOutput:
    return SpreadsheetAnalysisOutput(
        success=False,
        message=(
            f"Não foi possível analisar '{target.original_name}': "
            "nenhum provedor de IA configurado."
        ),
        confidence="low",
    )


def _build_system_prompt() -> str:
    return (
        "You are a data analyst. "
        "You will receive a spreadsheet context (schema, sample rows, statistics) and a user question.\n\n"
        "Return ONLY valid JSON with this exact structure:\n"
        "{\n"
        '  "message": "narrative answer in user\'s language",\n'
        '  "data_points": [{"label": "...", "value": "..."}],\n'
        '  "insights": ["..."],\n'
        '  "suggestions": ["..."],\n'
        '  "confidence": "low|medium|high"\n'
        "}\n\n"
        "RULES:\n"
        "- Answer based on the provided stats/data only. Do NOT invent data.\n"
        "- Respond in the user's language.\n"
        "- Do not include anything outside the JSON object."
    )


async def _analyze_with_llm(
    input: SpreadsheetAnalysisInput,
    config: AiProviderConfig,
) -> SpreadsheetAnalysisOutput:
    df, available_sheets = _parse_file(input.target)
    stats = _extract_stats(df)
    context = _build_context(df, stats, available_sheets)

    if input.user_question.strip() == "":
        return _auto_summary_output(df, stats, available_sheets)

    user_message = f"Contexto da planilha:\n{context}\n\nPergunta: {input.user_question}"

    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url or None,
    )

    response = await client.chat.completions.create(
        model=config.model,
        temperature=0.1,
        messages=[
            {"role": "system", "content": _build_system_prompt()},
            {"role": "user", "content": user_message},
        ],
    )

    raw = response.choices[0].message.content or ""
    parsed = json.loads(sanitize_model_json(raw))

    return SpreadsheetAnalysisOutput(
        success=True,
        message=parsed["message"],
        data_points=[
            SpreadsheetDataPoint(label=d["label"], value=d["value"])
            for d in parsed.get("data_points", [])
        ],
        insights=parsed.get("insights", []),
        suggestions=parsed.get("suggestions", []),
        row_count=len(df),
        column_count=len(df.columns),
        columns=list(df.columns.astype(str)),
        available_sheets=available_sheets,
        confidence=_normalize_confidence(parsed.get("confidence", "low")),
    )


async def run_spreadsheet_analysis_agent(
    user_question: str,
    target: SpreadsheetAnalysisTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> SpreadsheetAnalysisOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)

    if user_question.strip() == "":
        # Auto-summary: no LLM needed regardless of config
        try:
            df, available_sheets = _parse_file(target)
            stats = _extract_stats(df)
            return _auto_summary_output(df, stats, available_sheets)
        except Exception as exc:
            logger.exception(
                "spreadsheet_analysis_parse_error original_name=%s", target.original_name
            )
            return SpreadsheetAnalysisOutput(
                success=False,
                message=f"Erro ao analisar '{target.original_name}'. Tente novamente.",
                confidence="low",
            )

    if config is None:
        return _fallback_output(target)

    try:
        return await _analyze_with_llm(
            SpreadsheetAnalysisInput(user_question=user_question, target=target),
            config,
        )
    except Exception as exc:
        logger.exception(
            "spreadsheet_analysis_llm_error original_name=%s", target.original_name
        )
        return SpreadsheetAnalysisOutput(
            success=False,
            message=f"Erro ao analisar '{target.original_name}'. Tente novamente.",
            confidence="low",
        )
