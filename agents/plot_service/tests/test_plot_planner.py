from types import SimpleNamespace

import pandas as pd
import pytest

from plot_service.contracts import PlotRunRequest
from plot_service.plot_planner import PlotPlanningError, plan_plot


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
                "lucro": [3, 4],
            }
        )
    )

    with pytest.raises(PlotPlanningError) as exc_info:
        plan_plot(dataset, _request("gere um grafico"))

    assert exc_info.value.error.code == "AMBIGUOUS_DATA"
    assert exc_info.value.error.recoverable is True
    assert exc_info.value.error.clarification_prompt is not None
