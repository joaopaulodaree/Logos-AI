from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app import app
from planning.contracts import PlanStep, PlanningRunResponse


def _request(user_message: str = "Planeje uma viagem de 3 dias", ai_provider: str | None = None) -> dict:
    payload: dict = {"userMessage": user_message, "locale": "pt-BR"}
    if ai_provider:
        payload["aiProvider"] = ai_provider
    return payload


class TestPlanningRunEndpoint:
    def test_returns_steps_when_agent_succeeds(self):
        client = TestClient(app)
        mock_resp = PlanningRunResponse(
            success=True,
            steps=[
                PlanStep(id="s1", title="Reservar voo", description="Pesquise passagens"),
                PlanStep(id="s2", title="Hotéis", description="Reserve hospedagem"),
                PlanStep(id="s3", title="Roteiro", description="Monte o itinerário"),
            ],
        )

        with patch("app.run_planning_agent", new_callable=AsyncMock, return_value=mock_resp):
            response = client.post("/agents/planning/run", json=_request())

        assert response.status_code == 200
        body = response.json()
        assert body["success"] is True
        assert len(body["steps"]) == 3
        assert body["steps"][0]["title"] == "Reservar voo"

    def test_returns_failure_when_agent_fails(self):
        client = TestClient(app)
        mock_resp = PlanningRunResponse(success=False, message="LLM timeout")

        with patch("app.run_planning_agent", new_callable=AsyncMock, return_value=mock_resp):
            response = client.post("/agents/planning/run", json=_request())

        assert response.status_code == 200
        body = response.json()
        assert body["success"] is False
        assert body["message"] == "LLM timeout"

    def test_returns_500_on_unhandled_exception(self):
        client = TestClient(app)

        with patch("app.run_planning_agent", new_callable=AsyncMock, side_effect=RuntimeError("boom")):
            response = client.post("/agents/planning/run", json=_request())

        assert response.status_code == 200
        body = response.json()
        assert body["success"] is False

    def test_rejects_missing_user_message(self):
        client = TestClient(app)
        response = client.post("/agents/planning/run", json={"locale": "pt-BR"})
        assert response.status_code == 422
