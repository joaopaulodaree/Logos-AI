from __future__ import annotations

import pytest

from plot_analysis.contracts import (
    PlotAnalysisAxes,
    PlotAnalysisDataPoint,
    PlotAnalysisInput,
    PlotAnalysisOutput,
    PlotAnalysisRunRequest,
    PlotAnalysisRunResponse,
    PlotAnalysisTarget,
)


# ---------------------------------------------------------------------------
# PlotAnalysisRunRequest — camelCase via alias_generator
# ---------------------------------------------------------------------------


def test_run_request_validates_via_camel_case_aliases():
    """PlotAnalysisRunRequest accepts camelCase keys through alias_generator."""
    request = PlotAnalysisRunRequest.model_validate(
        {
            "requestId": "x",
            "input": {
                "userQuestion": "Q?",
                "targets": [
                    {
                        "attachmentId": "a",
                        "originalName": "c.png",
                        "mimeType": "image/png",
                        "base64Content": "abc",
                    }
                ],
            },
        }
    )
    assert request.request_id == "x"
    assert request.input.user_question == "Q?"
    assert len(request.input.targets) == 1
    assert request.input.targets[0].attachment_id == "a"
    assert request.input.targets[0].original_name == "c.png"
    assert request.input.targets[0].mime_type == "image/png"
    assert request.input.targets[0].base64_content == "abc"


def test_run_request_message_id_defaults_to_none():
    """PlotAnalysisRunRequest accepts a target without messageId (defaults to None)."""
    request = PlotAnalysisRunRequest.model_validate(
        {
            "requestId": "r1",
            "input": {
                "userQuestion": "What trend?",
                "targets": [
                    {
                        "attachmentId": "b",
                        "originalName": "chart.png",
                        "mimeType": "image/png",
                        "base64Content": "xyz",
                    }
                ],
            },
        }
    )
    assert request.input.targets[0].message_id is None


def test_run_request_accepts_optional_ai_provider_and_config():
    """PlotAnalysisRunRequest ai_provider and ai_config are optional."""
    request = PlotAnalysisRunRequest.model_validate(
        {
            "requestId": "r2",
            "input": {
                "userQuestion": "Summary?",
                "targets": [
                    {
                        "attachmentId": "c",
                        "originalName": "data.png",
                        "mimeType": "image/png",
                        "base64Content": "aaa",
                    }
                ],
            },
        }
    )
    assert request.ai_provider is None
    assert request.ai_config is None


# ---------------------------------------------------------------------------
# PlotAnalysisOutput — model_dump with by_alias=True
# ---------------------------------------------------------------------------


def test_output_model_dump_by_alias_contains_expected_keys():
    """PlotAnalysisOutput.model_dump(by_alias=True) returns correct aliased keys."""
    output = PlotAnalysisOutput(success=True, message="ok")
    dumped = output.model_dump(by_alias=True)

    assert dumped["success"] is True
    assert dumped["message"] == "ok"
    # camelCase aliases for multi-word fields
    assert "chartType" in dumped
    assert "dataPoints" in dumped
    assert "confidence" in dumped


def test_output_default_confidence_is_low():
    """PlotAnalysisOutput defaults confidence to 'low'."""
    output = PlotAnalysisOutput(success=True, message="ok")
    assert output.confidence == "low"


def test_output_default_lists_are_empty():
    """PlotAnalysisOutput defaults insights and data_points to empty lists."""
    output = PlotAnalysisOutput(success=True, message="ok")
    assert output.insights == []
    assert output.data_points == []


# ---------------------------------------------------------------------------
# PlotAnalysisAxes
# ---------------------------------------------------------------------------


def test_axes_model_dump_by_alias():
    """PlotAnalysisAxes.model_dump(by_alias=True) returns x and y keys."""
    axes = PlotAnalysisAxes(x="Mês", y="Vendas")
    dumped = axes.model_dump(by_alias=True)
    assert dumped == {"x": "Mês", "y": "Vendas"}


def test_axes_defaults_to_none():
    """PlotAnalysisAxes x and y default to None."""
    axes = PlotAnalysisAxes()
    assert axes.x is None
    assert axes.y is None


# ---------------------------------------------------------------------------
# PlotAnalysisDataPoint
# ---------------------------------------------------------------------------


def test_data_point_model_dump_by_alias():
    """PlotAnalysisDataPoint.model_dump(by_alias=True) returns label and value."""
    dp = PlotAnalysisDataPoint(label="Jan", value="100")
    dumped = dp.model_dump(by_alias=True)
    assert dumped == {"label": "Jan", "value": "100"}


# ---------------------------------------------------------------------------
# PlotAnalysisRunResponse
# ---------------------------------------------------------------------------


def test_run_response_wraps_output():
    """PlotAnalysisRunResponse holds a PlotAnalysisOutput."""
    output = PlotAnalysisOutput(success=False, message="error occurred")
    response = PlotAnalysisRunResponse(output=output)
    assert response.output.success is False
    assert response.output.message == "error occurred"


# ---------------------------------------------------------------------------
# PlotAnalysisInput — targets (list, replaces singular target)
# ---------------------------------------------------------------------------


def _make_target_dict(**overrides) -> dict:
    base = {
        "attachmentId": "att-1",
        "originalName": "chart.png",
        "mimeType": "image/png",
        "base64Content": "abc=",
    }
    return {**base, **overrides}


def test_input_accepts_single_target_in_list():
    """PlotAnalysisInput accepts targets with one item."""
    inp = PlotAnalysisInput.model_validate(
        {"userQuestion": "what?", "targets": [_make_target_dict()]}
    )
    assert len(inp.targets) == 1
    assert inp.targets[0].attachment_id == "att-1"


def test_input_accepts_two_targets():
    """PlotAnalysisInput accepts targets with two items."""
    inp = PlotAnalysisInput.model_validate(
        {
            "userQuestion": "compare?",
            "targets": [_make_target_dict(attachmentId="a"), _make_target_dict(attachmentId="b")],
        }
    )
    assert len(inp.targets) == 2
    assert inp.targets[0].attachment_id == "a"
    assert inp.targets[1].attachment_id == "b"


def test_input_rejects_empty_targets():
    """PlotAnalysisInput rejects an empty targets list (min_length=1)."""
    with pytest.raises(Exception):
        PlotAnalysisInput.model_validate({"userQuestion": "q", "targets": []})
