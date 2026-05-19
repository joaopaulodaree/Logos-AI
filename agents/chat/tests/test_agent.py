from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from chat.agent import (
    _build_coordinator_request,
    _extract_image_from_messages,
    _should_disable_tools_for_message,
    stream_chat_reply,
)
from chat.contracts import ChatAgentRunRequest


def _request(content: str = "oi") -> ChatAgentRunRequest:
    return ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [{"role": "user", "content": content}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )


def _text_chunk(content: str):
    delta = SimpleNamespace(content=content, tool_calls=None)
    choice = SimpleNamespace(delta=delta)
    return SimpleNamespace(choices=[choice])


def _tool_chunk(tool_id: str, name: str, args: str):
    function = SimpleNamespace(name=name, arguments=args)
    tc = SimpleNamespace(index=0, id=tool_id, function=function)
    delta = SimpleNamespace(content=None, tool_calls=[tc])
    choice = SimpleNamespace(delta=delta)
    return SimpleNamespace(choices=[choice])


async def _collect_events(request: ChatAgentRunRequest) -> list[dict]:
    rows: list[dict] = []
    async for event in stream_chat_reply(request):
        if not event.startswith("data: "):
            continue
        rows.append(json.loads(event[len("data: ") :].strip()))
    return rows


def test_simple_reply_emits_correct_ag_ui_events():
    request = _request()

    async def fake_stream():
        yield _text_chunk("Olá")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(return_value=fake_stream())

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    types = [event["type"] for event in events]
    assert types == [
        "RUN_STARTED",
        "TEXT_MESSAGE_START",
        "TEXT_MESSAGE_CONTENT",
        "TEXT_MESSAGE_END",
        "RUN_FINISHED",
    ]


def test_tool_call_dispatch_to_coordinator():
    request = _request("Qual o clima em São Paulo?")

    async def first_stream():
        yield _tool_chunk("tc1", "get_weather", '{"location":"São Paulo"}')

    async def second_stream():
        yield _text_chunk("ok")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(side_effect=[first_stream(), second_stream()])

    with patch("chat.agent.AsyncOpenAI", return_value=client), patch(
        "chat.agent.run_coordinator", new_callable=AsyncMock, return_value={"temperature": 25}
    ) as run_coord:
        events = asyncio.run(_collect_events(request))

    run_coord.assert_called_once()
    types = [event["type"] for event in events]
    assert "TOOL_CALL_START" in types
    assert "TOOL_CALL_ARGS" in types
    assert "TOOL_CALL_END" in types
    assert "TOOL_CALL_RESULT" in types


def test_run_error_on_openai_exception():
    request = _request()
    client = AsyncMock()
    client.chat.completions.create = AsyncMock(side_effect=RuntimeError("boom"))

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    assert events[-1]["type"] == "RUN_ERROR"


def test_short_greeting_disables_tools():
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [{"role": "user", "content": "oi"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    async def fake_stream():
        yield _text_chunk("Olá!")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(return_value=fake_stream())

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    assert events[-1]["type"] == "RUN_FINISHED"
    assert "tool_choice" not in client.chat.completions.create.call_args.kwargs
    assert "tools" not in client.chat.completions.create.call_args.kwargs


# ── T7 tests ────────────────────────────────────────────────────────────────


def test_extract_image_from_messages_returns_empty_when_no_image():
    # Arrange: mensagem sem imagem (só texto)
    msg = MagicMock()
    msg.content = "texto simples sem imagem"

    # Act
    result = _extract_image_from_messages([msg])

    # Assert
    assert result == ("", "image/png", "chart.png")


def test_extract_image_from_messages_returns_base64_from_image_url():
    # Arrange: mensagem com content=[{"type": "image_url", "image_url": {"url": "data:image/png;base64,abc123"}}]
    msg = MagicMock()
    msg.content = [{"type": "image_url", "image_url": {"url": "data:image/png;base64,abc123"}}]

    # Act
    result = _extract_image_from_messages([msg])

    # Assert
    assert result == ("abc123", "image/png", "chart.png")


def test_analyze_plot_intent_hint_does_not_disable_tools():
    # "analise este gráfico" → _should_disable_tools_for_message retorna False
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [{"role": "user", "content": "analise este gráfico"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    result = _should_disable_tools_for_message(request)

    assert result is False


def test_analyze_plot_tool_params_enriched_with_base64():
    # Mock de _extract_image_from_messages retornando ("b64data", "image/png", "chart.png")
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [{"role": "user", "content": "analise este gráfico"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )
    tool_call = {"id": "tc1", "name": "analyze_plot", "arguments": '{"question": "quais os valores?"}'}
    parsed_args = {"question": "quais os valores?"}

    with patch("chat.agent._extract_image_from_messages", return_value=("b64data", "image/png", "chart.png")):
        coordinator_req = _build_coordinator_request(request, tool_call, parsed_args)

    assert coordinator_req.tool_params is not None
    assert coordinator_req.tool_params.get("base64Content") == "b64data"
    assert coordinator_req.tool_params.get("mimeType") == "image/png"
    assert coordinator_req.tool_params.get("originalName") == "chart.png"
