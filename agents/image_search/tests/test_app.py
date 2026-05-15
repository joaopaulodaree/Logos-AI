from fastapi.testclient import TestClient

from app import app


def test_image_search_run_success(monkeypatch) -> None:
    import app as app_module
    from image_search.contracts import (
        ImageSearchHypothesis,
        ImageSearchOutput,
        WebSource,
    )

    async def _fake_run_image_search_agent(user_question, hints, target):
        assert user_question == "quem aparece na imagem?"
        assert hints == ["uniforme vermelho"]
        assert target.originalName == "photo.png"
        return ImageSearchOutput(
            success=True,
            message="ok",
            target={
                "attachmentId": target.attachmentId,
                "originalName": target.originalName,
                "mimeType": target.mimeType,
            },
            visualSummary="sumario",
            hypotheses=[ImageSearchHypothesis(label="hipotese", confidence="medium")],
            queries=["consulta"],
            searches=[],
            extracts=[],
            sources=[WebSource(title="x", url="https://example.com")],
        )

    monkeypatch.setattr(app_module, "run_image_search_agent", _fake_run_image_search_agent)

    client = TestClient(app)
    response = client.post(
        "/agents/image-search/run",
        json={
            "request_id": "req-1",
            "input": {
                "userQuestion": "quem aparece na imagem?",
                "hints": ["uniforme vermelho"],
                "target": {
                    "attachmentId": "11111111-1111-4111-8111-111111111111",
                    "originalName": "photo.png",
                    "mimeType": "image/png",
                    "base64Content": "aGVsbG8=",
                },
            },
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["output"]["success"] is True
    assert payload["output"]["target"]["originalName"] == "photo.png"
