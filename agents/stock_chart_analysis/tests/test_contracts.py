from __future__ import annotations

import pytest

from stock_chart_analysis.contracts import (
    StockChartInput,
    StockChartOutput,
    StockChartRunRequest,
    StockChartRunResponse,
    StockChartTarget,
)


def test_run_request_validates_via_camel_case_aliases():
    """StockChartRunRequest accepts camelCase keys through alias_generator."""
    request = StockChartRunRequest.model_validate(
        {
            "requestId": "req-1",
            "input": {
                "userQuestion": "What is the trend?",
                "target": {
                    "attachmentId": "att-1",
                    "originalName": "chart.png",
                    "mimeType": "image/png",
                    "base64Content": "abc123",
                },
            },
        }
    )
    assert request.request_id == "req-1"
    assert request.input.user_question == "What is the trend?"
    assert request.input.target.attachment_id == "att-1"
    assert request.input.target.original_name == "chart.png"
    assert request.input.target.mime_type == "image/png"
    assert request.input.target.base64_content == "abc123"


def test_run_request_message_id_defaults_to_none():
    """StockChartTarget accepts a target without messageId (defaults to None)."""
    request = StockChartRunRequest.model_validate(
        {
            "requestId": "r1",
            "input": {
                "userQuestion": "Trend?",
                "target": {
                    "attachmentId": "b",
                    "originalName": "stock.png",
                    "mimeType": "image/png",
                    "base64Content": "xyz",
                },
            },
        }
    )
    assert request.input.target.message_id is None


def test_run_request_ai_provider_and_config_are_optional():
    """StockChartRunRequest ai_provider and ai_config are optional."""
    request = StockChartRunRequest.model_validate(
        {
            "requestId": "r2",
            "input": {
                "userQuestion": "Support zones?",
                "target": {
                    "attachmentId": "c",
                    "originalName": "candle.png",
                    "mimeType": "image/png",
                    "base64Content": "aaa",
                },
            },
        }
    )
    assert request.ai_provider is None
    assert request.ai_config is None


def test_output_default_confidence_is_low():
    """StockChartOutput defaults confidence to 'low'."""
    output = StockChartOutput(success=True, message="ok")
    assert output.confidence == "low"


def test_output_default_lists_are_empty():
    """StockChartOutput defaults all list fields to empty lists."""
    output = StockChartOutput(success=True, message="ok")
    assert output.upward_movements == []
    assert output.downward_movements == []
    assert output.support_resistance == []
    assert output.patterns == []
    assert output.risk_notes == []


def test_output_model_dump_by_alias_contains_expected_camel_keys():
    """StockChartOutput.model_dump(by_alias=True) returns camelCase keys."""
    output = StockChartOutput(success=True, message="ok")
    dumped = output.model_dump(by_alias=True)

    assert dumped["success"] is True
    assert dumped["message"] == "ok"
    assert "upwardMovements" in dumped
    assert "downwardMovements" in dumped
    assert "supportResistance" in dumped
    assert "volatilityAnalysis" in dumped
    assert "riskNotes" in dumped
    assert "confidence" in dumped


def test_run_response_wraps_output():
    """StockChartRunResponse holds a StockChartOutput."""
    output = StockChartOutput(success=False, message="error")
    response = StockChartRunResponse(output=output)
    assert response.output.success is False
    assert response.output.message == "error"
