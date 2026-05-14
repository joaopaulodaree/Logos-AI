import base64

from fastapi.testclient import TestClient

from plot_service import app as app_module
from plot_service.app import app
from plot_service.contracts import PlotError, PlotRunResponse


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _request(prompt: str) -> dict:
    return {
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


def test_plot_run_endpoint_returns_success() -> None:
    client = TestClient(app)

    response = client.post(
        "/agents/plot/run",
        json=_request("mes,vendas\njan,10\nfev,20"),
    )

    payload = response.json()
    assert response.status_code == 200
    assert payload["status"] == "ready"
    assert payload["mime_type"] == "image/png"
    assert base64.b64decode(payload["png_base64"]).startswith(PNG_MAGIC)
    assert payload["dataset"]["rowCount"] == 2
    assert "error" not in payload


def test_plot_run_endpoint_returns_recoverable_no_data_error() -> None:
    client = TestClient(app)

    response = client.post("/agents/plot/run", json=_request("gere um grafico"))

    payload = response.json()
    assert response.status_code == 200
    assert payload["status"] == "error"
    assert payload["error"]["code"] == "NO_DATA"
    assert payload["error"]["recoverable"] is True
    assert payload.get("png_base64") is None


def test_plot_run_endpoint_returns_safe_error_for_service_exception(monkeypatch) -> None:
    async def fail_run_plot_request(_request):
        raise RuntimeError("boom")

    monkeypatch.setattr(app_module, "run_plot_request", fail_run_plot_request)
    client = TestClient(app)

    response = client.post("/agents/plot/run", json=_request("mes,vendas\njan,10"))

    payload = response.json()
    assert response.status_code == 200
    assert payload["status"] == "error"
    assert payload["error"]["code"] == "PLOT_FAILED"
    assert payload["error"]["recoverable"] is True


def test_plot_run_endpoint_uses_model_response_aliases() -> None:
    response = PlotRunResponse(
        status="error",
        message="erro",
        error=PlotError(code="NO_DATA", cause="x", recoverable=True),
    )

    assert response.model_dump(by_alias=True)["error"]["code"] == "NO_DATA"
