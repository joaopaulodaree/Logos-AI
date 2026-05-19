from __future__ import annotations

import base64
import io
import json

import pandas as pd
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from spreadsheet_analysis.contracts import SpreadsheetAnalysisTarget


# ---------------------------------------------------------------------------
# Helpers — in-memory file builders
# ---------------------------------------------------------------------------


def _csv_base64(data: dict) -> str:
    df = pd.DataFrame(data)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return base64.b64encode(buf.getvalue().encode()).decode()


def _xlsx_base64(data: dict, sheet_name: str = "Sheet1") -> str:
    df = pd.DataFrame(data)
    buf = io.BytesIO()
    df.to_excel(buf, index=False, sheet_name=sheet_name)
    buf.seek(0)
    return base64.b64encode(buf.read()).decode()


def _xlsx_multisheet_base64(sheets: dict[str, dict]) -> str:
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        for sheet_name, data in sheets.items():
            pd.DataFrame(data).to_excel(writer, sheet_name=sheet_name, index=False)
    buf.seek(0)
    return base64.b64encode(buf.read()).decode()


def _make_target(
    base64_content: str,
    original_name: str = "data.csv",
    mime_type: str = "text/csv",
) -> SpreadsheetAnalysisTarget:
    return SpreadsheetAnalysisTarget(
        attachment_id="att-1",
        original_name=original_name,
        mime_type=mime_type,
        base64_content=base64_content,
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


def _llm_response(**overrides) -> str:
    return json.dumps(
        {
            "message": "The spreadsheet contains sales data for Q1.",
            "data_points": [
                {"label": "Total Revenue", "value": "150000"},
                {"label": "Units Sold", "value": "3000"},
            ],
            "insights": [
                "Revenue peaked in March.",
                "Product A is the top seller.",
            ],
            "confidence": "medium",
            **overrides,
        }
    )


# ---------------------------------------------------------------------------
# Parsing tests
# ---------------------------------------------------------------------------


def test_parse_csv_file():
    """_parse_file with a CSV returns correct DataFrame and empty available_sheets."""
    from spreadsheet_analysis.service import _parse_file

    data = {"name": ["Alice", "Bob"], "age": [30, 25], "score": [88.5, 91.0]}
    b64 = _csv_base64(data)
    target = _make_target(b64, original_name="data.csv", mime_type="text/csv")

    df, available_sheets = _parse_file(target)

    assert list(df.columns) == ["name", "age", "score"]
    assert len(df) == 2
    assert available_sheets == []


def test_parse_xlsx_file_single_sheet():
    """_parse_file with a single-sheet .xlsx returns correct DataFrame and sheet name."""
    from spreadsheet_analysis.service import _parse_file

    data = {"product": ["A", "B", "C"], "revenue": [1000, 2000, 3000]}
    b64 = _xlsx_base64(data, sheet_name="Sales")
    target = _make_target(b64, original_name="sales.xlsx", mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    df, available_sheets = _parse_file(target)

    assert list(df.columns) == ["product", "revenue"]
    assert len(df) == 3
    assert "Sales" in available_sheets


def test_parse_xlsx_file_multiple_sheets():
    """_parse_file with multiple sheets returns first sheet data and all sheet names."""
    from spreadsheet_analysis.service import _parse_file

    sheets = {
        "Sheet1": {"col_a": [1, 2, 3], "col_b": [4, 5, 6]},
        "Sheet2": {"x": [10, 20], "y": [30, 40]},
    }
    b64 = _xlsx_multisheet_base64(sheets)
    target = _make_target(b64, original_name="multi.xlsx", mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    df, available_sheets = _parse_file(target)

    # first sheet data
    assert list(df.columns) == ["col_a", "col_b"]
    assert len(df) == 3
    # both sheet names present
    assert "Sheet1" in available_sheets
    assert "Sheet2" in available_sheets


# ---------------------------------------------------------------------------
# Stats tests
# ---------------------------------------------------------------------------


def test_extract_stats_numeric():
    """_extract_stats returns sum, mean, min, max, count for each numeric column."""
    from spreadsheet_analysis.service import _extract_stats

    df = pd.DataFrame({"revenue": [100.0, 200.0, 300.0], "units": [10, 20, 30]})
    stats = _extract_stats(df)

    assert "revenue" in stats
    assert "units" in stats

    for col in ("revenue", "units"):
        assert "sum" in stats[col]
        assert "mean" in stats[col]
        assert "min" in stats[col]
        assert "max" in stats[col]
        assert "count" in stats[col]

    assert stats["revenue"]["sum"] == pytest.approx(600.0)
    assert stats["units"]["mean"] == pytest.approx(20.0)


def test_extract_stats_no_numeric_columns():
    """_extract_stats returns empty dict when DataFrame has only string columns."""
    from spreadsheet_analysis.service import _extract_stats

    df = pd.DataFrame({"name": ["Alice", "Bob"], "city": ["NY", "LA"]})
    stats = _extract_stats(df)

    assert stats == {}


# ---------------------------------------------------------------------------
# Auto-summary tests (no LLM needed)
# ---------------------------------------------------------------------------


def test_auto_summary_output_populates_row_count():
    """_auto_summary_output sets row_count and column_count from the DataFrame."""
    from spreadsheet_analysis.service import _auto_summary_output

    df = pd.DataFrame({"a": [1, 2, 3, 4, 5], "b": [10, 20, 30, 40, 50]})
    stats = {"a": {"sum": 15, "mean": 3, "min": 1, "max": 5, "count": 5}}
    output = _auto_summary_output(df, stats, [])

    assert output.row_count == 5
    assert output.column_count == 2


def test_auto_summary_output_populates_columns():
    """_auto_summary_output sets columns list matching DataFrame.columns."""
    from spreadsheet_analysis.service import _auto_summary_output

    df = pd.DataFrame({"alpha": [1], "beta": [2], "gamma": [3]})
    output = _auto_summary_output(df, {}, [])

    assert output.columns == ["alpha", "beta", "gamma"]


def test_auto_summary_output_has_summary_text():
    """_auto_summary_output returns a non-empty summary string."""
    from spreadsheet_analysis.service import _auto_summary_output

    df = pd.DataFrame({"value": [1, 2, 3]})
    output = _auto_summary_output(df, {}, [])

    assert output.summary is not None
    assert len(output.summary) > 0


def test_auto_summary_output_has_suggestions():
    """_auto_summary_output returns at least 3 suggestions."""
    from spreadsheet_analysis.service import _auto_summary_output

    df = pd.DataFrame({"value": [1, 2, 3], "category": ["A", "B", "C"]})
    output = _auto_summary_output(df, {}, [])

    assert len(output.suggestions) >= 3


# ---------------------------------------------------------------------------
# Fallback test
# ---------------------------------------------------------------------------


def test_fallback_output_returns_failure():
    """_fallback_output returns success=False with a non-empty message."""
    from spreadsheet_analysis.service import _fallback_output

    b64 = _csv_base64({"x": [1]})
    target = _make_target(b64, original_name="report.csv")
    result = _fallback_output(target)

    assert result.success is False
    assert isinstance(result.message, str)
    assert len(result.message) > 0


# ---------------------------------------------------------------------------
# run_spreadsheet_analysis_agent tests
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_run_agent_no_provider_returns_fallback():
    """When no AI provider is configured, agent returns success=False."""
    with patch(
        "spreadsheet_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

        b64 = _csv_base64({"col": [1, 2, 3]})
        target = _make_target(b64)
        result = await run_spreadsheet_analysis_agent(
            user_question="What is the total?",
            target=target,
            preferred_provider=None,
            override=None,
        )

    assert result.success is False


@pytest.mark.anyio
async def test_run_agent_empty_question_returns_auto_summary():
    """Empty user_question triggers auto-summary mode (no LLM) with row_count set."""
    with patch(
        "spreadsheet_analysis.service.try_get_ai_provider_config_with_override",
        return_value=None,
    ):
        from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

        data = {"product": ["A", "B", "C"], "price": [10.0, 20.0, 30.0]}
        b64 = _csv_base64(data)
        target = _make_target(b64)
        result = await run_spreadsheet_analysis_agent(
            user_question="",
            target=target,
            preferred_provider=None,
            override=None,
        )

    assert result.row_count is not None
    assert result.row_count == 3
    assert len(result.suggestions) > 0


@pytest.mark.anyio
async def test_run_agent_with_llm_mock():
    """A successful LLM response populates message, data_points, insights."""
    mock_config = _make_mock_config()
    mock_completion = _make_mock_completion(_llm_response())

    with (
        patch(
            "spreadsheet_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("spreadsheet_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(return_value=mock_completion)
        mock_openai.return_value = mock_client

        from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

        data = {"month": ["Jan", "Feb", "Mar"], "revenue": [50000, 60000, 40000]}
        b64 = _csv_base64(data)
        target = _make_target(b64)
        result = await run_spreadsheet_analysis_agent(
            user_question="What is the total revenue?",
            target=target,
            preferred_provider=None,
            override=None,
        )

    assert result.success is True
    assert len(result.data_points) == 2
    assert result.data_points[0].label == "Total Revenue"


@pytest.mark.anyio
async def test_run_agent_llm_exception_returns_failure():
    """If the LLM raises, agent returns success=False without re-raising."""
    mock_config = _make_mock_config()

    with (
        patch(
            "spreadsheet_analysis.service.try_get_ai_provider_config_with_override",
            return_value=mock_config,
        ),
        patch("spreadsheet_analysis.service.AsyncOpenAI") as mock_openai,
    ):
        mock_client = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=Exception("network error")
        )
        mock_openai.return_value = mock_client

        from spreadsheet_analysis.service import run_spreadsheet_analysis_agent

        b64 = _csv_base64({"col": [1, 2]})
        target = _make_target(b64)
        result = await run_spreadsheet_analysis_agent(
            user_question="Analyze this",
            target=target,
            preferred_provider=None,
            override=None,
        )

    assert result.success is False


# ---------------------------------------------------------------------------
# Confidence normalization
# ---------------------------------------------------------------------------


def test_normalize_confidence_invalid_value():
    """_normalize_confidence maps unknown values to 'low'."""
    from spreadsheet_analysis.service import _normalize_confidence

    assert _normalize_confidence("unknown") == "low"
    assert _normalize_confidence("extreme") == "low"
    assert _normalize_confidence("") == "low"
