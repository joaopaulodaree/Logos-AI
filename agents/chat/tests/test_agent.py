from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from chat.agent import (
    _build_coordinator_request,
    _build_model_messages,
    _extract_image_from_messages,
    _extract_project_source_images,
    _last_user_message_has_image,
    _project_source_attachments,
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


def _request_with_planning_context(content: str = "planeje uma viagem") -> ChatAgentRunRequest:
    return ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [{"role": "user", "content": content}],
                "planningContext": "O usuário aprovou este plano. Execute cada etapa: 1. Pesquise voos",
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


def _image_request(question: str = "interprete esse gráfico") -> ChatAgentRunRequest:
    return ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": question},
                            {"type": "image_url", "image_url": {"url": "data:image/png;base64,abc123"}},
                        ],
                    }
                ],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )


def test_last_user_message_has_image_returns_true_when_image_present():
    request = _image_request()
    assert _last_user_message_has_image(request) is True


def test_last_user_message_has_image_returns_false_when_no_image():
    request = _request("só texto")
    assert _last_user_message_has_image(request) is False


def test_build_model_messages_injects_image_system_message():
    request = _image_request()
    messages = _build_model_messages(request)
    system_contents = [m["content"] for m in messages if m["role"] == "system"]
    assert any("analyze_plot" in c and "web_search" not in c.split("analyze_plot")[0] for c in system_contents)
    assert any("NÃO" in c and "web_search" in c for c in system_contents)


def test_build_model_messages_no_image_system_message_without_image():
    request = _request("o que é machine learning?")
    messages = _build_model_messages(request)
    system_contents = [m["content"] for m in messages if m["role"] == "system"]
    assert not any("NÃO chame web_search" in c for c in system_contents)


def test_analyze_plot_tool_params_enriched_with_images_list():
    """analyze_plot enriches tool_params with images list (not singular base64Content)."""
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

    fake_images = [
        {"base64Content": "b64data", "mimeType": "image/png", "originalName": "chart.png"}
    ]
    with patch("chat.agent._extract_all_images_from_messages", return_value=fake_images):
        coordinator_req = _build_coordinator_request(request, tool_call, parsed_args)

    assert coordinator_req.tool_params is not None
    images = coordinator_req.tool_params.get("images")
    assert images is not None
    assert len(images) == 1
    assert images[0]["base64Content"] == "b64data"


def test_image_stripped_from_model_messages_after_analyze_plot():
    """After analyze_plot completes, the image_url part is removed from model_messages
    so the follow-up LLM call doesn't resend the base64 payload."""
    request = _image_request()

    async def first_stream():
        yield _tool_chunk("tc1", "analyze_plot", '{"user_question": "o que mostra?"}')

    async def second_stream():
        yield _text_chunk("O gráfico mostra vendas mensais.")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(side_effect=[first_stream(), second_stream()])

    coordinator_result = {
        "success": True,
        "message": "Análise concluída com sucesso.",
        "chartType": "bar",
        "confidence": "high",
    }

    with patch("chat.agent.AsyncOpenAI", return_value=client), patch(
        "chat.agent.run_coordinator", new_callable=AsyncMock, return_value=coordinator_result
    ):
        events = asyncio.run(_collect_events(request))

    # Second LLM call should NOT contain an image_url in the messages
    second_call_messages = client.chat.completions.create.call_args_list[1][1]["messages"]
    for msg in second_call_messages:
        content = msg.get("content")
        if isinstance(content, list):
            assert not any(
                isinstance(p, dict) and p.get("type") == "image_url" for p in content
            ), "image_url should be stripped before the follow-up LLM call"

    assert events[-1]["type"] == "RUN_FINISHED"


# ── read_project_source tests ────────────────────────────────────────────────


def _request_with_sources(content: str = "leia o arquivo") -> ChatAgentRunRequest:
    return ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectContext": (
                    "Projeto ativo: Teste\n"
                    "<project_sources_list>\n"
                    "[Fonte]\nid: src-1\nnome: dados.csv\ntipo: text/csv\n"
                    "</project_sources_list>"
                ),
                "projectSources": [
                    {
                        "id": "src-1",
                        "name": "dados.csv",
                        "mimeType": "text/csv",
                        "extractedText": "col1,col2\n1,2\n3,4",
                    }
                ],
                "messages": [{"role": "user", "content": content}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )


def test_build_model_messages_includes_project_context_when_sources_present():
    """Quando há project_sources, _build_model_messages deve incluir o project_context no system prompt."""
    request = _request_with_sources()
    messages = _build_model_messages(request)
    system_contents = " ".join(m["content"] for m in messages if m["role"] == "system")
    assert "Projeto ativo" in system_contents or "project_sources_list" in system_contents


def test_read_project_source_resolves_without_calling_coordinator():
    """read_project_source deve ser resolvida diretamente no chat agent, sem chamar o coordinator."""
    request = _request_with_sources("leia o arquivo dados.csv")

    async def first_stream():
        yield _tool_chunk("tc1", "read_project_source", '{"source_id": "src-1"}')
        yield _tool_chunk("tc1", "", "")

    async def second_stream():
        yield _text_chunk("O arquivo contém 2 linhas de dados.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        return second_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client), patch(
        "chat.agent.run_coordinator", new_callable=AsyncMock
    ) as run_coord:
        events = asyncio.run(_collect_events(request))

    run_coord.assert_not_called()
    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1


def test_read_project_source_returns_extracted_text_for_valid_id():
    """read_project_source deve retornar o extractedText da fonte com o id correto."""
    request = _request_with_sources()

    async def first_stream():
        yield _tool_chunk("tc1", "read_project_source", '{"source_id": "src-1"}')
        yield _tool_chunk("tc1", "", "")

    async def second_stream():
        yield _text_chunk("Ok.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        return second_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result = json.loads(tool_result_events[0]["content"])
    assert "col1,col2" in result.get("content", "")
    assert result.get("source_name") == "dados.csv"


def test_read_project_source_returns_error_for_invalid_id():
    """read_project_source deve retornar erro descritivo quando source_id não existe."""
    request = _request_with_sources()

    async def first_stream():
        yield _tool_chunk("tc2", "read_project_source", '{"source_id": "nao-existe"}')
        yield _tool_chunk("tc2", "", "")

    async def second_stream():
        yield _text_chunk("Não encontrei.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        return second_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result = json.loads(tool_result_events[0]["content"])
    assert "error" in result


def test_read_project_source_called_multiple_times_reads_different_sources():
    """O LLM deve poder chamar read_project_source múltiplas vezes para fontes diferentes."""
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectSources": [
                    {"id": "src-a", "name": "a.csv", "mimeType": "text/csv", "extractedText": "dados A"},
                    {"id": "src-b", "name": "b.txt", "mimeType": "text/plain", "extractedText": "regras B"},
                ],
                "messages": [{"role": "user", "content": "compare os dois arquivos"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    async def first_stream():
        yield _tool_chunk("tc-a", "read_project_source", '{"source_id": "src-a"}')
        yield _tool_chunk("tc-a", "", "")

    async def second_stream():
        yield _tool_chunk("tc-b", "read_project_source", '{"source_id": "src-b"}')
        yield _tool_chunk("tc-b", "", "")

    async def third_stream():
        yield _text_chunk("Comparação feita.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        if call_count == 2:
            return second_stream()
        return third_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 2

    result_a = json.loads(tool_result_events[0]["content"])
    result_b = json.loads(tool_result_events[1]["content"])
    assert "dados A" in result_a.get("content", "")
    assert "regras B" in result_b.get("content", "")


def test_read_project_source_returns_error_when_no_extracted_text():
    """read_project_source deve retornar erro quando a fonte não tem texto extraído (ex: imagem sem OCR)."""
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectSources": [
                    {"id": "img-1", "name": "foto.jpg", "mimeType": "image/jpeg"},
                ],
                "messages": [{"role": "user", "content": "leia a foto"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    async def first_stream():
        yield _tool_chunk("tc1", "read_project_source", '{"source_id": "img-1"}')
        yield _tool_chunk("tc1", "", "")

    async def second_stream():
        yield _text_chunk("Não consigo ler.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        return second_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result = json.loads(tool_result_events[0]["content"])
    assert "error" in result


def test_project_source_attachments_extracted_from_model_messages() -> None:
    """read_project_source results must be forwarded to generate_plot as synthetic attachments."""
    model_messages = [
        {
            "role": "assistant",
            "content": "",
            "tool_calls": [
                {
                    "id": "tc-rps-1",
                    "type": "function",
                    "function": {"name": "read_project_source", "arguments": json.dumps({"source_id": "src-1"})},
                }
            ],
        },
        {
            "role": "tool",
            "tool_call_id": "tc-rps-1",
            "content": json.dumps({
                "source_name": "vendas.csv",
                "mime_type": "text/csv",
                "content": "Produto,Vendas 2022,Vendas 2023\nNotebook,520,680\nSmartphone,910,1050",
            }),
        },
    ]

    attachments = _project_source_attachments(model_messages)

    assert len(attachments) == 1
    att = attachments[0]
    assert att.name == "vendas.csv"
    assert att.mime_type == "text/csv"
    assert att.processing_status == "ready"
    assert "Produto" in att.extracted_text


def test_project_source_attachments_empty_when_no_read_project_source_call() -> None:
    model_messages = [
        {"role": "user", "content": "gere um grafico"},
        {"role": "assistant", "content": "", "tool_calls": [
            {"id": "tc-1", "type": "function", "function": {"name": "generate_plot", "arguments": "{}"}}
        ]},
    ]
    assert _project_source_attachments(model_messages) == []


# ── read_project_source image tests ──────────────────────────────────────────


def test_read_project_source_image_with_base64_returns_image_available():
    """read_project_source for an image source with base64Content returns image_available=True."""
    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectSources": [
                    {
                        "id": "img-1",
                        "name": "chart.png",
                        "mimeType": "image/png",
                        "base64Content": "iVBORw0KGgo=",
                    }
                ],
                "messages": [{"role": "user", "content": "analise o gráfico"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    async def first_stream():
        yield _tool_chunk("tc1", "read_project_source", '{"source_id": "img-1"}')
        yield _tool_chunk("tc1", "", "")

    async def second_stream():
        yield _text_chunk("Imagem carregada.")

    call_count = 0

    async def fake_create(**_kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return first_stream()
        return second_stream()

    client = AsyncMock()
    client.chat.completions.create = fake_create

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    tool_result_events = [e for e in events if e["type"] == "TOOL_CALL_RESULT"]
    assert len(tool_result_events) == 1
    result = json.loads(tool_result_events[0]["content"])
    assert result.get("image_available") is True
    assert "error" not in result


def test_extract_project_source_images_from_model_messages():
    """_extract_project_source_images collects images for sources referenced via read_project_source."""
    from chat.contracts import ProjectSource

    model_messages = [
        {
            "role": "assistant",
            "content": "",
            "tool_calls": [
                {"id": "tc1", "type": "function", "function": {"name": "read_project_source", "arguments": '{"source_id": "img-1"}'}},
            ],
        },
    ]
    sources = [
        ProjectSource.model_validate({"id": "img-1", "name": "bar.png", "mimeType": "image/png", "base64Content": "abc123"}),
        ProjectSource.model_validate({"id": "img-2", "name": "line.png", "mimeType": "image/png", "base64Content": "def456"}),
    ]

    images = _extract_project_source_images(model_messages, sources)

    assert len(images) == 1
    assert images[0]["base64Content"] == "abc123"
    assert images[0]["originalName"] == "bar.png"


def test_analyze_plot_safety_net_includes_all_image_sources_when_no_attached_images():
    """When analyze_plot is called with no attached images, all image project sources are included."""
    from chat.contracts import ChatEnrichedMessage, ChatContext, ProjectSource

    request = ChatAgentRunRequest.model_validate(
        {
            "requestId": "r1",
            "threadId": "t1",
            "runId": "run1",
            "context": {
                "chatId": "c1",
                "userId": "u1",
                "projectSources": [
                    {"id": "img-1", "name": "chart1.png", "mimeType": "image/png", "base64Content": "aaa"},
                    {"id": "img-2", "name": "chart2.png", "mimeType": "image/png", "base64Content": "bbb"},
                ],
                "messages": [{"role": "user", "content": "compare os gráficos"}],
            },
            "aiProvider": "openrouter",
            "aiConfig": {"apiKey": "sk-or-v1-test", "baseUrl": "https://example.com/v1", "model": "m1"},
        }
    )

    tool_call = {"id": "tc1", "name": "analyze_plot", "arguments": '{"user_question": "compare"}'}
    parsed_args = {"user_question": "compare"}

    with patch("chat.agent.run_coordinator", new_callable=AsyncMock):
        coordinator_req = _build_coordinator_request(request, tool_call, parsed_args, model_messages=[])

    images = coordinator_req.tool_params.get("images", [])
    assert len(images) == 2
    b64_values = {img["base64Content"] for img in images}
    assert b64_values == {"aaa", "bbb"}


def test_planning_context_disables_tools_so_llm_cannot_call_create_plan_again():
    """When planning_context is set, tools must be omitted from the completion call.

    Root cause of the infinite-planning bug: the execution stream sent tools with
    tool_choice=auto, so the LLM re-called create_plan instead of generating text.
    """
    request = _request_with_planning_context("planeje 5 perguntas para um suspeito")

    async def fake_stream():
        yield _text_chunk("1. Onde você estava na noite do crime?")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(return_value=fake_stream())

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        asyncio.run(_collect_events(request))

    call_kwargs = client.chat.completions.create.call_args.kwargs
    assert "tools" not in call_kwargs, (
        "planning_context must disable tools — LLM must generate text, not call create_plan again"
    )
    assert "tool_choice" not in call_kwargs


def test_planning_context_stream_emits_text_and_run_finished():
    """With planning_context, the stream produces text chunks and closes correctly."""
    request = _request_with_planning_context("execute o plano")

    async def fake_stream():
        yield _text_chunk("Etapa 1: pesquise voos.")
        yield _text_chunk(" Etapa 2: reserve hotel.")

    client = AsyncMock()
    client.chat.completions.create = AsyncMock(return_value=fake_stream())

    with patch("chat.agent.AsyncOpenAI", return_value=client):
        events = asyncio.run(_collect_events(request))

    types = [e["type"] for e in events]
    assert types == [
        "RUN_STARTED",
        "TEXT_MESSAGE_START",
        "TEXT_MESSAGE_CONTENT",
        "TEXT_MESSAGE_CONTENT",
        "TEXT_MESSAGE_END",
        "RUN_FINISHED",
    ]
    text = "".join(e.get("delta", "") for e in events if e["type"] == "TEXT_MESSAGE_CONTENT")
    assert "Etapa 1" in text

