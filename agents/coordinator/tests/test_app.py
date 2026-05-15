from fastapi.testclient import TestClient
from unittest.mock import AsyncMock, patch

from app import app

client = TestClient(app)

def test_coordinator_run_returns_200():
    with patch("app.run_coordinator", new_callable=AsyncMock, return_value={"success": True, "status": "ready"}) as mock_coordinator:
        response = client.post("/agents/coordinator/run", json={
            "requestId": "r1",
            "tool": "get_weather",
            "userMessage": "What is the weather in São Paulo?",
            "context": {"chatId": "c1", "userId": "u1"},
        })
    assert response.status_code == 200
    assert response.json()["success"] is True

def test_coordinator_run_invalid_body_returns_422():
    response = client.post("/agents/coordinator/run", json={"invalid": "body"})
    assert response.status_code == 422
