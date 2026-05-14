import base64

import pytest
from agent_framework import Agent, FunctionTool

from plot_service.agents import create_plot_agent_composition, run_plot_request
from plot_service.contracts import PlotRunRequest, PlotRunResponse


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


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


def test_composition_uses_real_agent_framework_objects() -> None:
    composition = create_plot_agent_composition()

    assert isinstance(composition.coordinator, Agent)
    assert isinstance(composition.plot_agent, Agent)
    assert isinstance(composition.plot_agent_tool, FunctionTool)


@pytest.mark.anyio
async def test_run_plot_request_returns_structured_success() -> None:
    response = await run_plot_request(_request("mes,vendas\njan,10\nfev,20"))

    assert response.status == "ready"
    assert response.mime_type == "image/png"
    assert response.plot is not None
    assert response.dataset is not None
    assert response.dataset.row_count == 2
    assert base64.b64decode(response.png_base64 or "").startswith(PNG_MAGIC)


@pytest.mark.anyio
async def test_run_plot_request_returns_structured_no_data_error() -> None:
    response = await run_plot_request(_request("gere um grafico"))

    assert response.status == "error"
    assert response.error is not None
    assert response.error.code == "NO_DATA"


@pytest.mark.anyio
async def test_run_plot_request_accepts_mocked_agent_output_and_records_bounded_context() -> None:
    def fake_runner(request: PlotRunRequest, task_context: str) -> PlotRunResponse:
        assert request.request_id == "req-1"
        assert "prompt:" in task_context
        assert "limits:" in task_context
        return PlotRunResponse.model_validate(
            {
                "status": "error",
                "message": "mocked",
                "error": {
                    "code": "NO_DATA",
                    "cause": "mocked",
                    "recoverable": True,
                },
            }
        )

    composition = create_plot_agent_composition(plot_runner=fake_runner)

    response = await run_plot_request(_request("sem dados"), composition=composition)

    assert response.status == "error"
    assert composition.last_task_context is not None
    assert "request_id: req-1" in composition.last_task_context
