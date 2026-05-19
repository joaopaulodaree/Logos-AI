from types import SimpleNamespace

import pandas as pd
import pytest

from plot.contracts import PlotRunRequest
from plot.planner import PlotPlanningError, _mentioned_columns, plan_plot


def _request(prompt: str) -> PlotRunRequest:
    return PlotRunRequest.model_validate(
        {
            "request_id": "req-1",
            "chat_id": "chat-1",
            "user_id": "user-1",
            "prompt": prompt,
            "limits": {
                "maxInputBytes": 1_000_000,
                "maxRows": 10_000,
                "maxPngBytes": 2_000_000,
            },
        }
    )


def test_preserves_explicit_bar_when_supported() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "vendas": [10, 20],
            }
        )
    )

    spec = plan_plot(dataset, _request("grafico de barra por produto e vendas"))

    assert spec.chart_type == "bar"
    assert spec.x == "produto"
    assert spec.y == "vendas"
    assert spec.series == ["vendas"]
    assert "Tipo solicitado preservado" in (spec.rationale or "")


def test_infers_line_for_date_like_x_and_numeric_y() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "receita": [100, 120],
            }
        )
    )

    spec = plan_plot(dataset, _request("mostre receita ao longo do tempo"))

    assert spec.chart_type == "line"
    assert spec.x == "data"
    assert spec.y == "receita"
    assert spec.series == ["receita"]


def test_infers_histogram_for_single_numeric_column() -> None:
    dataset = SimpleNamespace(dataframe=pd.DataFrame({"idade": [20, 30, 40]}))

    spec = plan_plot(dataset, _request("mostre distribuicao"))

    assert spec.chart_type == "histogram"
    assert spec.x is None
    assert spec.y == "idade"
    assert spec.series == ["idade"]


def test_returns_clarification_error_when_columns_are_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "regiao": ["Sul", "Norte"],
                "vendas": [10, 20],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("gere um grafico"))

    assert exc_info.value.error.code == "AMBIGUOUS_DATA"
    assert exc_info.value.error.recoverable is True
    assert exc_info.value.error.clarification_prompt is not None


# --- _mentioned_columns partial token match tests ---


def test_partial_token_match_returns_columns_whose_significant_tokens_appear_in_prompt() -> None:
    columns = ["Brasil (PIB trilhões USD)", "Estados Unidos (PIB trilhões USD)", "Ano"]
    result = _mentioned_columns(
        "comparar brasil e estados unidos", columns
    )
    assert result == ["Brasil (PIB trilhões USD)", "Estados Unidos (PIB trilhões USD)"]


def test_short_tokens_do_not_generate_false_positives() -> None:
    columns = ["Ano", "PIB", "USD"]
    result = _mentioned_columns("ano pib usd", columns)
    assert result == []


def test_single_significant_token_is_enough_to_match() -> None:
    columns = ["Receita Bruta", "Custo"]
    result = _mentioned_columns("mostre receita", columns)
    assert result == ["Receita Bruta"]


def test_column_with_no_significant_tokens_is_never_matched() -> None:
    columns = ["PIB", "GDP"]
    result = _mentioned_columns("pib gdp", columns)
    assert result == []


def test_token_match_is_accent_insensitive() -> None:
    columns = ["Receita (milhões)"]
    result = _mentioned_columns("mostre receita em milhoes", columns)
    assert result == ["Receita (milhões)"]


def test_unrelated_prompt_matches_no_columns() -> None:
    columns = ["Brasil (PIB trilhões USD)", "Estados Unidos (PIB trilhões USD)", "Ano"]
    result = _mentioned_columns("gere um grafico de barras", columns)
    assert result == []


def test_shared_unit_token_in_prompt_matches_multiple_columns():
    # Shared long tokens (e.g. "milhoes") match all columns that contain them.
    # This is the accepted tradeoff of token-based matching over exact-name matching.
    columns = ["Receita (milhões BRL)", "Lucro (milhões BRL)", "Ano"]
    result = _mentioned_columns("mostre em milhoes", columns)
    assert "Receita (milhões BRL)" in result
    assert "Lucro (milhões BRL)" in result
    assert "Ano" not in result


# --- _is_ambiguous new dimension rule tests ---


def test_one_date_two_numeric_columns_is_not_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    spec = plan_plot(dataset, _request("mostre dados"))

    assert spec.chart_type == "line"
    assert spec.x == "data"


def test_one_categorical_two_numeric_without_mention_is_not_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    spec = plan_plot(dataset, _request("mostre dados"))

    assert spec.chart_type == "bar"
    assert spec.x == "produto"


def test_two_dimension_one_numeric_without_mention_is_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "produto": ["A", "B"],
                "receita": [100, 120],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("mostre dados"))

    assert exc_info.value.error.code == "AMBIGUOUS_DATA"


def test_two_date_two_numeric_without_mention_is_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "mes": pd.to_datetime(["2026-01-01", "2026-02-01"]),
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("mostre dados"))

    assert exc_info.value.error.code == "AMBIGUOUS_DATA"


def test_two_date_two_numeric_with_date_mentioned_is_not_ambiguous() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "mes": pd.to_datetime(["2026-01-01", "2026-02-01"]),
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    spec = plan_plot(dataset, _request("mostre receita por data"))

    assert spec.x == "data"


# --- T3: _select_series and multi-series support ---


def test_multi_series_returns_mentioned_numeric_columns() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "Ano": pd.to_datetime(["2020-01-01", "2021-01-01"]),
                "Brasil": [100, 120],
                "China": [200, 220],
            }
        )
    )

    spec = plan_plot(dataset, _request("comparar brasil e china"))

    assert sorted(spec.series) == ["Brasil", "China"]
    assert spec.y == spec.series[0]


def test_no_numeric_mentioned_series_contains_all_numeric_columns() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "data": pd.to_datetime(["2026-01-01", "2026-01-02"]),
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    spec = plan_plot(dataset, _request("mostre dados"))

    assert sorted(spec.series) == ["custo", "receita"]
    assert spec.y == spec.series[0]


def test_pie_with_two_numeric_columns_raises_unsupported_data() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("grafico de pizza com receita e custo"))

    assert exc_info.value.error.code == "UNSUPPORTED_DATA"


def test_donut_with_two_numeric_columns_raises_unsupported_data() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "receita": [100, 120],
                "custo": [40, 50],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("grafico de rosca com receita e custo"))

    assert exc_info.value.error.code == "UNSUPPORTED_DATA"


def test_spec_y_equals_series_first_element() -> None:
    dataset = SimpleNamespace(
        dataframe=pd.DataFrame(
            {
                "produto": ["A", "B"],
                "vendas": [10, 20],
            }
        )
    )

    spec = plan_plot(dataset, _request("grafico de barra"))

    assert spec.y == spec.series[0]
