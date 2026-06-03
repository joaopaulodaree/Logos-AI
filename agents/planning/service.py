from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid

from openai import OpenAI

from planning.contracts import PlanStep, PlanningRunResponse
from shared.ai_provider_config import AiProviderConfig

logger = logging.getLogger(__name__)

_MAX_STEPS = 8
_MIN_STEPS = 2
_MAX_TOKENS = 600
_TIMEOUT_SECS = 30.0

_MARKDOWN_FENCE_RE = re.compile(r"^```(?:json)?\s*\n?(.*?)\n?```\s*$", re.DOTALL)
_STEP_RE = re.compile(
    r'"title"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"description"\s*:\s*"((?:[^"\\]|\\.)*)"'
)

_SYSTEM_PT = (
    "Você é um agente de planejamento. "
    "Retorne um plano de ação com 3 a 6 etapas simples e diretas. "
    "Título: máximo 5 palavras. Descrição: máximo 8 palavras. "
    "NUNCA use markdown, explicações ou qualquer texto fora do JSON. "
    'Formato EXATO: {"steps": [{"title": "...", "description": "..."}]}'
)

_SYSTEM_EN = (
    "You are a planning agent. "
    "Return an action plan with 3 to 6 short steps. "
    "Title: max 5 words. Description: max 8 words. "
    "Output ONLY valid JSON, no markdown, no extra text. "
    'Exact format: {"steps": [{"title": "...", "description": "..."}]}'
)


def _to_str(value: object) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return "; ".join(f"{k}: {v}" for k, v in value.items())
    return str(value)


def _system_prompt(locale: str) -> str:
    return _SYSTEM_EN if locale.startswith("en") else _SYSTEM_PT


def _strip_fence(raw: str) -> str:
    stripped = raw.strip()
    m = _MARKDOWN_FENCE_RE.match(stripped)
    return m.group(1).strip() if m else stripped


def _extract_steps_partial(raw: str) -> list[dict[str, str]]:
    """Extract complete step objects from truncated or malformed JSON via regex."""
    return [
        {"title": m.group(1), "description": m.group(2)}
        for m in _STEP_RE.finditer(raw)
        if m.group(1).strip()
    ]


def _call_llm_sync(
    api_key: str,
    base_url: str,
    default_headers: dict,
    model: str,
    messages: list,
    temperature: float,
    max_tokens: int,
    timeout: float,
) -> str:
    """Streams the completion in a thread, accumulating all tokens into a string."""
    client = OpenAI(
        api_key=api_key,
        base_url=base_url,
        default_headers=default_headers,
        max_retries=0,
    )
    chunks: list[str] = []
    with client.chat.completions.create(
        model=model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        timeout=timeout,
        stream=True,
    ) as stream:
        for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                chunks.append(delta)
    return "".join(chunks)


async def run_planning_agent(
    user_message: str,
    locale: str,
    config: AiProviderConfig,
) -> PlanningRunResponse:
    messages = [
        {"role": "system", "content": _system_prompt(locale)},
        {"role": "user", "content": user_message},
    ]

    try:
        raw = await asyncio.wait_for(
            asyncio.to_thread(
                _call_llm_sync,
                config.api_key,
                config.base_url,
                config.default_headers or {},
                config.model,
                messages,
                0.3,
                _MAX_TOKENS,
                _TIMEOUT_SECS,
            ),
            timeout=_TIMEOUT_SECS,
        )
        raw = _strip_fence(raw)

        try:
            data = json.loads(raw)
            steps_raw = data.get("steps") or []
        except json.JSONDecodeError:
            steps_raw = _extract_steps_partial(raw)

        if not steps_raw or len(steps_raw) < _MIN_STEPS:
            return PlanningRunResponse(success=False, message="Invalid steps from model")
        if len(steps_raw) > _MAX_STEPS:
            steps_raw = steps_raw[:_MAX_STEPS]

        steps = [
            PlanStep(
                id=str(uuid.uuid4()),
                title=s.get("title", ""),
                description=_to_str(s.get("description", "")),
            )
            for s in steps_raw
            if s.get("title")
        ]

        if not steps:
            return PlanningRunResponse(success=False, message="No valid steps returned")

        logger.info("run_planning_agent success steps=%d model=%s", len(steps), config.model)
        return PlanningRunResponse(success=True, steps=steps)
    except asyncio.TimeoutError:
        logger.warning("run_planning_agent timed out after %ss", _TIMEOUT_SECS)
        return PlanningRunResponse(success=False, message="timeout")
    except Exception as exc:
        logger.warning("run_planning_agent failed: %s", exc)
        return PlanningRunResponse(success=False, message=str(exc))
