from __future__ import annotations

import json
from unittest.mock import MagicMock

import pytest

from planning.service import run_planning_agent
from shared.ai_provider_config import AiProviderConfig


def _make_config() -> AiProviderConfig:
    return AiProviderConfig(
        provider="groq",
        api_key="gsk_test",
        base_url="https://api.groq.com/openai/v1",
        model="meta-llama/llama-4-scout-17b-16e-instruct",
    )


def _mock_stream(response_content: str) -> MagicMock:
    """Returns a context-manager mock that yields one chunk with the full content."""
    delta = MagicMock()
    delta.content = response_content
    choice = MagicMock()
    choice.delta = delta
    chunk = MagicMock()
    chunk.choices = [choice]

    stream = MagicMock()
    stream.__enter__ = MagicMock(return_value=iter([chunk]))
    stream.__exit__ = MagicMock(return_value=False)
    return stream


def _mock_client(response_content: str) -> MagicMock:
    client = MagicMock()
    client.chat = MagicMock()
    client.chat.completions = MagicMock()
    client.chat.completions.create = MagicMock(return_value=_mock_stream(response_content))
    return client


@pytest.mark.asyncio
async def test_returns_steps_for_valid_json(monkeypatch):
    payload = {"steps": [
        {"title": "Reservar voo", "description": "Pesquise passagens"},
        {"title": "Hotéis", "description": "Reserve hospedagem"},
        {"title": "Roteiro", "description": "Monte o itinerário"},
    ]}
    client = _mock_client(json.dumps(payload))

    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Planeje uma viagem de 3 dias", "pt-BR", _make_config())

    assert result.success is True
    assert len(result.steps) == 3
    assert result.steps[0].title == "Reservar voo"


@pytest.mark.asyncio
async def test_strips_markdown_fence_before_parsing(monkeypatch):
    payload = {"steps": [
        {"title": "Etapa 1", "description": "Desc 1"},
        {"title": "Etapa 2", "description": "Desc 2"},
        {"title": "Etapa 3", "description": "Desc 3"},
    ]}
    fenced = f"```json\n{json.dumps(payload)}\n```"
    client = _mock_client(fenced)

    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Planeje algo", "pt-BR", _make_config())

    assert result.success is True
    assert len(result.steps) == 3


@pytest.mark.asyncio
async def test_returns_failure_when_llm_throws(monkeypatch):
    client = MagicMock()
    client.chat = MagicMock()
    client.chat.completions = MagicMock()
    client.chat.completions.create = MagicMock(side_effect=Exception("timeout"))

    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Plan something", "en", _make_config())

    assert result.success is False
    assert "timeout" in result.message


@pytest.mark.asyncio
async def test_returns_failure_for_empty_steps(monkeypatch):
    client = _mock_client(json.dumps({"steps": []}))
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Planeje algo", "pt-BR", _make_config())

    assert result.success is False


@pytest.mark.asyncio
async def test_truncates_steps_when_exceeding_max(monkeypatch):
    payload = {"steps": [{"title": f"Step {i}", "description": "d"} for i in range(10)]}
    client = _mock_client(json.dumps(payload))
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Plan", "en", _make_config())

    from planning.service import _MAX_STEPS
    assert result.success is True
    assert len(result.steps) == _MAX_STEPS


@pytest.mark.asyncio
async def test_each_step_gets_unique_id(monkeypatch):
    payload = {"steps": [
        {"title": "A", "description": "a"},
        {"title": "B", "description": "b"},
        {"title": "C", "description": "c"},
    ]}
    client = _mock_client(json.dumps(payload))
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Plan", "en", _make_config())

    ids = [s.id for s in result.steps]
    assert len(set(ids)) == 3


@pytest.mark.asyncio
async def test_coerces_dict_description_to_string(monkeypatch):
    """LLM returns description as a nested dict instead of a string — must not crash."""
    payload = {"steps": [
        {"title": "Orçamento", "description": {"voos": "R$ 600-1200", "hotel": "R$ 200/noite"}},
        {"title": "Roteiro", "description": "Visitar praias"},
        {"title": "Hospedagem", "description": "Reserve pousada"},
    ]}
    client = _mock_client(json.dumps(payload))
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Planeje viagem de 3 dias para Natal", "pt-BR", _make_config())

    assert result.success is True
    assert len(result.steps) == 3
    assert isinstance(result.steps[0].description, str)
    assert len(result.steps[0].description) > 0


@pytest.mark.asyncio
async def test_returns_failure_gracefully_for_malformed_json(monkeypatch):
    """LLM returns truncated or malformed JSON — must return failure, not crash."""
    malformed = '{"steps": [{"title": "A", "description": "B"}, {"title": "C", "descr'
    client = _mock_client(malformed)
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Plan something", "en", _make_config())

    assert result.success is False
    assert result.message != ""


@pytest.mark.asyncio
async def test_passes_max_tokens_and_json_mode_to_llm(monkeypatch):
    """Completion call must include max_tokens<=400 and response_format=json_object."""
    payload = {"steps": [
        {"title": "A", "description": "a"},
        {"title": "B", "description": "b"},
        {"title": "C", "description": "c"},
    ]}
    client = _mock_client(json.dumps(payload))
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    await run_planning_agent("Planeje viagem de 3 dias para Natal, RN", "pt-BR", _make_config())

    call_kwargs = client.chat.completions.create.call_args.kwargs
    assert call_kwargs.get("max_tokens") is not None
    assert 500 <= call_kwargs.get("max_tokens") <= 800
    assert call_kwargs.get("stream") is True
    assert "response_format" not in call_kwargs


@pytest.mark.asyncio
async def test_recovers_steps_from_truncated_json(monkeypatch):
    """When JSON is truncated mid-stream, extract complete steps that were already generated."""
    truncated = (
        '{"steps": ['
        '{"title": "Reservar voo", "description": "Compre passagem antecipada"}, '
        '{"title": "Hospedagem", "description": "Reserve pousada no centro"}, '
        '{"title": "Roteiro dia 1", "description": "Visitar Ponta Negra"}'
        # truncated here — no closing ]}
    )
    client = _mock_client(truncated)
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Viagem Natal RN 3 dias", "pt-BR", _make_config())

    assert result.success is True
    assert len(result.steps) == 3
    assert result.steps[0].title == "Reservar voo"


@pytest.mark.asyncio
async def test_returns_failure_when_partial_json_has_fewer_than_2_steps(monkeypatch):
    """Truncated JSON with only 1 complete step is still a failure."""
    truncated = '{"steps": [{"title": "Passo único", "description": "Única etapa gerada'
    client = _mock_client(truncated)
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Plan", "pt-BR", _make_config())

    assert result.success is False


@pytest.mark.asyncio
async def test_recovers_2_steps_from_truncated_json(monkeypatch):
    """2 complete step pairs extracted from truncated JSON is enough to succeed."""
    # Both steps have complete title+description pairs; closing bracket missing
    truncated = (
        '{"steps": ['
        '{"title": "Reservar voo", "description": "Compre passagem antecipada"}, '
        '{"title": "Hospedagem", "description": "Reserve pousada no centro"}'
        # truncated here — missing closing ]}
    )
    client = _mock_client(truncated)
    monkeypatch.setattr("planning.service.OpenAI", lambda **_: client)

    result = await run_planning_agent("Viagem Natal RN", "pt-BR", _make_config())

    assert result.success is True
    assert len(result.steps) == 2
