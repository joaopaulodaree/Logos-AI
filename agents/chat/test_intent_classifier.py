from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock

import pytest

from chat.contracts import ClassifyIntentResponse


def _mock_client(response_json: dict) -> MagicMock:
    """Build an AsyncOpenAI mock that returns response_json as the LLM message content."""
    message = MagicMock()
    message.content = json.dumps(response_json)
    choice = MagicMock()
    choice.message = message
    completion = MagicMock()
    completion.choices = [choice]

    client = MagicMock()
    client.chat = MagicMock()
    client.chat.completions = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=completion)
    return client


def _mock_client_raises(exc: Exception) -> MagicMock:
    client = MagicMock()
    client.chat = MagicMock()
    client.chat.completions = MagicMock()
    client.chat.completions.create = AsyncMock(side_effect=exc)
    return client


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_planning_message_returns_steps():
    """Mensagem de planejamento retorna is_planning=True com 1-8 steps válidos."""
    from chat.intent_classifier import classify_planning_intent

    steps_payload = [
        {"title": "Instalar Python", "description": "Baixar e instalar Python 3.11"},
        {"title": "Aprender sintaxe básica", "description": "Variáveis, loops, funções"},
        {"title": "Praticar projetos", "description": "Fazer pequenos projetos para fixar"},
    ]
    client = _mock_client({"is_planning": True, "steps": steps_payload})

    result = await classify_planning_intent("Me dê um plano para aprender Python", "pt-BR", client)

    assert isinstance(result, ClassifyIntentResponse)
    assert result.is_planning is True
    assert 1 <= len(result.steps) <= 8
    for step in result.steps:
        assert step.id  # uuid gerado pelo classifier
        assert step.title
        assert step.description
        assert step.enabled is True


@pytest.mark.asyncio
async def test_non_planning_message_returns_false():
    """Mensagem sem intenção de planejamento retorna is_planning=False."""
    from chat.intent_classifier import classify_planning_intent

    client = _mock_client({"is_planning": False, "steps": []})

    result = await classify_planning_intent("Gere um gráfico de barras", "pt-BR", client)

    assert result.is_planning is False
    assert result.steps == []


@pytest.mark.asyncio
async def test_markdown_fence_wrapped_json_is_parsed():
    """Llama/Groq models often return ```json ... ``` despite being told not to.

    Regression test: before _strip_markdown_fence, json.loads failed on the fenced
    output and the classifier silently returned isPlanning=False for every planning
    request when running on Groq/Llama.
    """
    from chat.intent_classifier import classify_planning_intent

    steps_payload = [
        {"title": "Dia 1", "description": "Chegar e se instalar"},
        {"title": "Dia 2", "description": "Pontos turísticos"},
    ]
    fenced = f"```json\n{json.dumps({'is_planning': True, 'steps': steps_payload})}\n```"

    message = MagicMock()
    message.content = fenced
    choice = MagicMock()
    choice.message = message
    completion = MagicMock()
    completion.choices = [choice]

    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=completion)

    result = await classify_planning_intent("Planeje uma viagem de 3 dias para São Paulo", "pt-BR", client)

    assert result.is_planning is True
    assert len(result.steps) == 2


@pytest.mark.asyncio
async def test_invalid_json_response_returns_false():
    """LLM retornando JSON malformado resulta em graceful degradation."""
    from chat.intent_classifier import classify_planning_intent

    message = MagicMock()
    message.content = "não é JSON válido {{{}"
    choice = MagicMock()
    choice.message = message
    completion = MagicMock()
    completion.choices = [choice]

    client = MagicMock()
    client.chat.completions.create = AsyncMock(return_value=completion)

    result = await classify_planning_intent("Me dê um plano", "pt-BR", client)

    assert result.is_planning is False
    assert result.steps == []


@pytest.mark.asyncio
async def test_empty_steps_with_is_planning_true_returns_false():
    """LLM retorna is_planning=True mas steps vazia → graceful degradation."""
    from chat.intent_classifier import classify_planning_intent

    client = _mock_client({"is_planning": True, "steps": []})

    result = await classify_planning_intent("Me dê um plano", "pt-BR", client)

    assert result.is_planning is False
    assert result.steps == []


@pytest.mark.asyncio
async def test_too_many_steps_returns_false():
    """LLM retorna mais de 8 steps → graceful degradation."""
    from chat.intent_classifier import classify_planning_intent

    steps_payload = [{"title": f"Step {i}", "description": f"Desc {i}"} for i in range(9)]
    client = _mock_client({"is_planning": True, "steps": steps_payload})

    result = await classify_planning_intent("Me dê um plano", "pt-BR", client)

    assert result.is_planning is False
    assert result.steps == []


@pytest.mark.asyncio
async def test_api_exception_returns_false():
    """Exceção da API (ex: timeout) resulta em graceful degradation."""
    from chat.intent_classifier import classify_planning_intent

    client = _mock_client_raises(Exception("connection timeout"))

    result = await classify_planning_intent("Me dê um plano", "pt-BR", client)

    assert result.is_planning is False
    assert result.steps == []


@pytest.mark.asyncio
async def test_english_locale_sends_prompt_in_english():
    """locale='en' → prompt enviado em inglês (system message contém 'English' ou 'english')."""
    from chat.intent_classifier import classify_planning_intent

    steps_payload = [{"title": "Step one", "description": "Do it"}]
    client = _mock_client({"is_planning": True, "steps": steps_payload})

    await classify_planning_intent("Give me a plan to learn Python", "en", client)

    call_kwargs = client.chat.completions.create.call_args
    messages = call_kwargs.kwargs.get("messages") or call_kwargs.args[0] if call_kwargs.args else []
    if not messages and call_kwargs.kwargs:
        messages = call_kwargs.kwargs.get("messages", [])
    system_content = " ".join(m.get("content", "") for m in messages if m.get("role") == "system")
    # Prompt EN contém "intent classifier"; PT contém "classificador de intenção"
    assert "intent classifier" in system_content.lower()
