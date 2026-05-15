from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app

client = TestClient(app)


def test_chat_run_returns_sse():
    with patch("app.stream_chat_reply", return_value=iter(["data: {\"type\":\"RUN_STARTED\"}\n\n"])):
        response = client.post(
            "/agents/chat/run",
            json={
                "requestId": "r1",
                "threadId": "t1",
                "runId": "run1",
                "context": {"chatId": "c1", "userId": "u1", "messages": [{"role": "user", "content": "oi"}]},
            },
        )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
