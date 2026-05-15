from fastapi.testclient import TestClient

from app import app


def test_browser_run_success(monkeypatch) -> None:
    import app as app_module
    from browser.contracts import BrowserOutput

    def _fake_run_browser_operation(url: str):
        assert url == "https://example.com"
        return BrowserOutput(success=True, message="ok")

    monkeypatch.setattr(app_module, "run_browser_operation", _fake_run_browser_operation)

    client = TestClient(app)
    response = client.post(
        "/agents/browser/run",
        json={
            "request_id": "req-1",
            "input": {
                "url": "https://example.com",
            },
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["output"]["success"] is True
    assert payload["output"]["message"] == "ok"
