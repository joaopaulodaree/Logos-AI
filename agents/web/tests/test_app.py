from fastapi.testclient import TestClient

from app import app


def test_web_run_search_success(monkeypatch) -> None:
    import app as app_module
    from web.contracts import WebSearchOutput

    async def _fake_run_web_operation(operation, input_data, **_kwargs):
        assert operation == "search"
        return WebSearchOutput(
            success=True,
            message="ok",
            query=input_data["query"],
            provider="tavily",
            results=[],
        )

    monkeypatch.setattr(app_module, "run_web_operation", _fake_run_web_operation)

    client = TestClient(app)
    response = client.post(
        "/agents/web/run",
        json={
            "request_id": "req-1",
            "operation": "search",
            "input": {"query": "latest ai", "count": 5},
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["operation"] == "search"
    assert payload["output"]["success"] is True
    assert payload["output"]["provider"] == "tavily"


def test_web_run_extract_failure_embedded(monkeypatch) -> None:
    import app as app_module
    from web.contracts import WebExtractOutput

    async def _fake_run_web_operation(operation, input_data, **_kwargs):
        assert operation == "extract"
        return WebExtractOutput(
            success=False,
            message="Extracao web falhou.",
            url=input_data["url"],
            truncated=False,
        )

    monkeypatch.setattr(app_module, "run_web_operation", _fake_run_web_operation)

    client = TestClient(app)
    response = client.post(
        "/agents/web/run",
        json={
            "request_id": "req-2",
            "operation": "extract",
            "input": {"url": "https://example.com"},
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["operation"] == "extract"
    assert payload["output"]["success"] is False
    assert payload["output"]["truncated"] is False


def test_web_run_validation_error_for_bad_operation() -> None:
    client = TestClient(app)
    response = client.post(
        "/agents/web/run",
        json={
            "request_id": "req-3",
            "operation": "invalid",
            "input": {},
        },
    )

    assert response.status_code == 422
