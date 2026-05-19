from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Any

import pandas as pd
from pandas.api.types import is_datetime64_any_dtype, is_numeric_dtype

from plot.contracts import PlotError, PlotRunRequest, PlotSpec


@dataclass
class PlotPlanningError(Exception):
    error: PlotError


# tokens shorter than this are too generic to identify columns (e.g. pib, usd, ano)
_MIN_TOKEN_LENGTH = 4

_CHART_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("histogram", ("histogram", "histograma")),
    ("scatter", ("scatter", "dispersao")),
    ("donut", ("donut", "rosca")),
    ("line", ("line", "linha")),
    ("bar", ("bar", "barra")),
    ("pie", ("pie", "pizza")),
)


def plan_plot(dataset: Any, request: PlotRunRequest) -> PlotSpec:
    dataframe = getattr(dataset, "dataframe", None)
    if dataframe is None or not isinstance(dataframe, pd.DataFrame) or dataframe.empty:
        raise _planning_error(
            "NO_DATA",
            "Dataset has no pandas DataFrame with rows.",
            "Envie uma tabela com dados para gerar o grafico.",
        )

    columns = [str(column) for column in dataframe.columns]
    if not columns:
        raise _planning_error(
            "NO_DATA",
            "Dataset has no columns.",
            "Envie uma tabela com colunas nomeadas.",
        )

    prompt = _normalize(request.prompt)
    explicit_chart = _explicit_chart_type(prompt)
    numeric_columns = [column for column in columns if is_numeric_dtype(dataframe[column])]
    date_columns = [column for column in columns if _is_date_like(dataframe[column], column)]
    categorical_columns = [
        column
        for column in columns
        if column not in numeric_columns and column not in date_columns
    ]
    mentioned_columns = _mentioned_columns(prompt, columns)

    if _is_ambiguous(mentioned_columns, categorical_columns, date_columns):
        raise _planning_error(
            "AMBIGUOUS_DATA",
            "Multiple categorical/date-like and numeric columns need x/y selection.",
            "Quais colunas devo usar para eixo x e valor y?",
        )

    chart_type = explicit_chart or _infer_chart_type(
        numeric_columns, categorical_columns, date_columns
    )

    series = _select_series(mentioned_columns, numeric_columns)

    if chart_type in {"pie", "donut"} and len(series) > 1:
        raise _planning_error(
            "UNSUPPORTED_DATA",
            "Pie/donut charts do not support multiple series.",
            "Escolha um tipo de grafico diferente para comparar multiplas series, como linha ou barra.",
        )

    x, _ = _select_columns(
        chart_type,
        mentioned_columns,
        numeric_columns,
        categorical_columns,
        date_columns,
    )

    if not _supports(chart_type, x, series[0]):
        raise _planning_error(
            "UNSUPPORTED_DATA",
            f"Dataset does not have enough supported columns for {chart_type}.",
            "Peça outro tipo de grafico ou envie colunas compativeis.",
        )

    rationale = _rationale(chart_type, x, series[0], explicit_chart is not None)
    return PlotSpec(chartType=chart_type, x=x, y=series[0], series=series, rationale=rationale)


def _explicit_chart_type(prompt: str) -> str | None:
    words = set(re.findall(r"[a-z0-9_]+", prompt))
    for chart_type, keywords in _CHART_KEYWORDS:
        if any(keyword in words for keyword in keywords):
            return chart_type
    return None


def _infer_chart_type(
    numeric_columns: list[str],
    categorical_columns: list[str],
    date_columns: list[str],
) -> str:
    if date_columns and numeric_columns:
        return "line"
    if len(numeric_columns) == 1 and not categorical_columns and not date_columns:
        return "histogram"
    if categorical_columns and numeric_columns:
        return "bar"
    if len(numeric_columns) >= 2:
        return "scatter"
    raise _planning_error(
        "UNSUPPORTED_DATA",
        "Could not infer chart type from available columns.",
        "Envie ao menos uma coluna numerica e uma coluna para comparar.",
    )


def _select_series(
    mentioned_columns: list[str],
    numeric_columns: list[str],
) -> list[str]:
    mentioned_numeric = [c for c in mentioned_columns if c in numeric_columns]
    return mentioned_numeric if mentioned_numeric else list(numeric_columns)


def _select_columns(
    chart_type: str,
    mentioned_columns: list[str],
    numeric_columns: list[str],
    categorical_columns: list[str],
    date_columns: list[str],
) -> tuple[str | None, str]:
    mentioned_numeric = [column for column in mentioned_columns if column in numeric_columns]
    mentioned_date = [column for column in mentioned_columns if column in date_columns]
    mentioned_categorical = [
        column for column in mentioned_columns if column in categorical_columns
    ]

    if chart_type == "histogram":
        return None, _first(mentioned_numeric, numeric_columns)

    if chart_type == "scatter":
        selected = _unique(mentioned_numeric + numeric_columns)
        if len(selected) < 2:
            raise _unsupported(chart_type)
        return selected[0], selected[1]

    y = _first(mentioned_numeric, numeric_columns)

    if chart_type == "line":
        x = _first(mentioned_date, date_columns, mentioned_categorical, categorical_columns)
        return x, y

    if chart_type in {"bar", "pie", "donut"}:
        x = _first(mentioned_categorical, categorical_columns, mentioned_date, date_columns)
        return x, y

    raise _unsupported(chart_type)


def _supports(chart_type: str, x: str | None, y: str | None) -> bool:
    if chart_type == "histogram":
        return y is not None
    return x is not None and y is not None


def _is_ambiguous(
    mentioned_columns: list[str],
    categorical_columns: list[str],
    date_columns: list[str],
) -> bool:
    dimension_set = set(categorical_columns + date_columns)
    mentioned_dimensions = [c for c in mentioned_columns if c in dimension_set]
    return len(dimension_set) > 1 and not mentioned_dimensions


def _mentioned_columns(prompt: str, columns: list[str]) -> list[str]:
    prompt_words = set(re.findall(r"[a-z0-9]+", _normalize(prompt)))
    mentioned: list[str] = []
    for column in columns:
        tokens = set(re.findall(r"[a-z0-9]+", _normalize(column)))
        significant = {t for t in tokens if len(t) >= _MIN_TOKEN_LENGTH}
        if significant and significant & prompt_words:
            mentioned.append(column)
    return mentioned


def _is_date_like(series: pd.Series, column: str) -> bool:
    if is_datetime64_any_dtype(series):
        return True

    normalized = _normalize(column)
    if normalized in {"date", "data", "datetime", "timestamp", "time", "tempo"}:
        return True
    if normalized in {"month", "mes", "ano", "year", "dia", "day"}:
        return True

    return False


def _normalize(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value.casefold())
    without_accents = "".join(
        char for char in normalized if not unicodedata.combining(char)
    )
    return re.sub(r"\s+", " ", without_accents).strip()


def _unique(columns: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for column in columns:
        if column not in seen:
            seen.add(column)
            result.append(column)
    return result


def _first(*groups: list[str]) -> str:
    for group in groups:
        if group:
            return group[0]
    raise _planning_error(
        "UNSUPPORTED_DATA",
        "Required column is missing.",
        "Envie colunas compativeis com o grafico solicitado.",
    )


def _unsupported(chart_type: str) -> PlotPlanningError:
    return _planning_error(
        "UNSUPPORTED_DATA",
        f"Dataset does not support {chart_type}.",
        "Envie colunas compativeis com o grafico solicitado.",
    )


def _planning_error(
    code: str,
    cause: str,
    clarification_prompt: str,
) -> PlotPlanningError:
    return PlotPlanningError(
        PlotError(
            code=code,
            cause=cause,
            recoverable=True,
            clarificationPrompt=clarification_prompt,
        )
    )


def _rationale(
    chart_type: str,
    x: str | None,
    y: str,
    explicit: bool,
) -> str:
    source = "Tipo solicitado preservado" if explicit else "Tipo inferido"
    if x is None:
        return f"{source}: {chart_type} usa a coluna numerica {y}."
    return f"{source}: {chart_type} usa {x} como x e {y} como y."
