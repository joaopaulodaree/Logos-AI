from __future__ import annotations

import pytest

from spreadsheet_analysis.contracts import (
    SpreadsheetAnalysisInput,
    SpreadsheetAnalysisOutput,
    SpreadsheetAnalysisRunRequest,
    SpreadsheetAnalysisRunResponse,
    SpreadsheetAnalysisTarget,
    SpreadsheetDataPoint,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_target(**overrides) -> SpreadsheetAnalysisTarget:
    defaults = dict(
        attachment_id="att-1",
        original_name="data.csv",
        mime_type="text/csv",
        base64_content="Y29udGVudA==",
    )
    defaults.update(overrides)
    return SpreadsheetAnalysisTarget(**defaults)


# ---------------------------------------------------------------------------
# 1. SpreadsheetAnalysisTarget — camelCase aliases
# ---------------------------------------------------------------------------


def test_target_serializes_camel_case_aliases():
    """SpreadsheetAnalysisTarget.model_dump(by_alias=True) returns camelCase keys."""
    target = _make_target(message_id="msg-42")
    dumped = target.model_dump(by_alias=True)

    assert dumped["attachmentId"] == "att-1"
    assert dumped["originalName"] == "data.csv"
    assert dumped["mimeType"] == "text/csv"
    assert dumped["base64Content"] == "Y29udGVudA=="
    assert dumped["messageId"] == "msg-42"


# ---------------------------------------------------------------------------
# 2. SpreadsheetAnalysisInput — userQuestion in camelCase
# ---------------------------------------------------------------------------


def test_input_serializes_user_question_in_camel_case():
    """SpreadsheetAnalysisInput.model_dump(by_alias=True) returns userQuestion."""
    inp = SpreadsheetAnalysisInput(user_question="What is the total?", target=_make_target())
    dumped = inp.model_dump(by_alias=True)

    assert "userQuestion" in dumped
    assert dumped["userQuestion"] == "What is the total?"


# ---------------------------------------------------------------------------
# 3. SpreadsheetAnalysisOutput — correct defaults
# ---------------------------------------------------------------------------


def test_output_has_correct_defaults():
    """SpreadsheetAnalysisOutput defaults match specification."""
    output = SpreadsheetAnalysisOutput(success=True, message="ok")

    assert output.suggestions == []
    assert output.available_sheets == []
    assert output.columns == []
    assert output.insights == []
    assert output.data_points == []
    assert output.confidence == "low"
    assert output.row_count is None
    assert output.column_count is None
    assert output.summary is None


# ---------------------------------------------------------------------------
# 4. SpreadsheetAnalysisOutput — camelCase keys via model_dump(by_alias=True)
# ---------------------------------------------------------------------------


def test_output_model_dump_by_alias_returns_camel_case_keys():
    """SpreadsheetAnalysisOutput.model_dump(by_alias=True) returns camelCase keys."""
    output = SpreadsheetAnalysisOutput(
        success=True,
        message="ok",
        row_count=10,
        column_count=3,
        data_points=[SpreadsheetDataPoint(label="Total", value="100")],
        available_sheets=["Sheet1", "Sheet2"],
    )
    dumped = output.model_dump(by_alias=True)

    assert "rowCount" in dumped
    assert "columnCount" in dumped
    assert "dataPoints" in dumped
    assert "availableSheets" in dumped
    assert dumped["rowCount"] == 10
    assert dumped["columnCount"] == 3
    assert dumped["availableSheets"] == ["Sheet1", "Sheet2"]


# ---------------------------------------------------------------------------
# 5. SpreadsheetDataPoint — serializes label and value correctly
# ---------------------------------------------------------------------------


def test_data_point_serializes_label_and_value():
    """SpreadsheetDataPoint.model_dump(by_alias=True) returns label and value."""
    dp = SpreadsheetDataPoint(label="Revenue", value="42000")
    dumped = dp.model_dump(by_alias=True)

    assert dumped == {"label": "Revenue", "value": "42000"}


# ---------------------------------------------------------------------------
# 6. SpreadsheetAnalysisRunRequest — camelCase for requestId, aiProvider, aiConfig
# ---------------------------------------------------------------------------


def test_run_request_serializes_camel_case_aliases():
    """SpreadsheetAnalysisRunRequest.model_dump(by_alias=True) returns camelCase keys."""
    request = SpreadsheetAnalysisRunRequest(
        request_id="req-1",
        input=SpreadsheetAnalysisInput(user_question="Q?", target=_make_target()),
        ai_provider="openrouter",
        ai_config={"apiKey": "sk-test", "model": "gpt-4o"},
    )
    dumped = request.model_dump(by_alias=True)

    assert "requestId" in dumped
    assert "aiProvider" in dumped
    assert "aiConfig" in dumped
    assert dumped["requestId"] == "req-1"
    assert dumped["aiProvider"] == "openrouter"
    assert dumped["aiConfig"]["apiKey"] == "sk-test"


# ---------------------------------------------------------------------------
# 7. SpreadsheetAnalysisRunResponse — wraps output and serializes by alias
# ---------------------------------------------------------------------------


def test_run_response_wraps_output_and_serializes_by_alias():
    """SpreadsheetAnalysisRunResponse holds output and serializes correctly."""
    output = SpreadsheetAnalysisOutput(success=False, message="error occurred")
    response = SpreadsheetAnalysisRunResponse(output=output)

    assert response.output.success is False
    assert response.output.message == "error occurred"

    dumped = response.model_dump(by_alias=True)
    assert "output" in dumped
    assert dumped["output"]["success"] is False


# ---------------------------------------------------------------------------
# 8. Confidence defaults to "low" when not provided
# ---------------------------------------------------------------------------


def test_confidence_defaults_to_low_when_not_provided():
    """SpreadsheetAnalysisOutput confidence defaults to 'low'."""
    output = SpreadsheetAnalysisOutput(success=True, message="ok")
    assert output.confidence == "low"
