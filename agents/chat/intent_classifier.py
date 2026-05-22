from __future__ import annotations

import json
import logging
import re
import uuid

from openai import AsyncOpenAI

from chat.contracts import ClassifyIntentResponse, PlanningStep

logger = logging.getLogger(__name__)

_MAX_PLANNING_STEPS = 8
_CLASSIFY_TIMEOUT_SECS = 15.0
_CLASSIFY_MODEL_FALLBACK = "meta-llama/llama-4-scout-17b-16e-instruct"

_SYSTEM_PROMPT_PT = (
    "Você é um classificador de intenção. "
    "Analise a mensagem do usuário e decida se ela pede explicitamente um plano, "
    "lista de etapas, passos, roteiro ou checklist de tarefas. "
    "Se sim, retorne um JSON com as etapas propostas. "
    "Se não (ex: pergunta, geração de gráfico, análise, conversa), retorne is_planning=false. "
    "Responda APENAS com JSON válido, sem markdown, sem explicação. "
    'Formato: {"is_planning": true, "steps": [{"title": "...", "description": "..."}]} '
    'ou {"is_planning": false, "steps": []}'
)

_SYSTEM_PROMPT_EN = (
    "You are an intent classifier. "
    "Analyze the user message and decide if it explicitly requests a plan, "
    "list of steps, roadmap, or task checklist. "
    "If yes, return a JSON with the proposed steps. "
    "If no (e.g. question, chart generation, analysis, conversation), return is_planning=false. "
    "Reply ONLY with valid JSON, no markdown, no explanation. "
    'Format: {"is_planning": true, "steps": [{"title": "...", "description": "..."}]} '
    'or {"is_planning": false, "steps": []}'
)

_FALLBACK = ClassifyIntentResponse(is_planning=False, steps=[])

_MARKDOWN_FENCE_RE = re.compile(r"^```(?:json)?\s*\n?(.*?)\n?```\s*$", re.DOTALL)


def _system_prompt(locale: str) -> str:
    return _SYSTEM_PROMPT_EN if locale.startswith("en") else _SYSTEM_PROMPT_PT


def _strip_markdown_fence(raw: str) -> str:
    """Remove ```json ... ``` wrapper that some models add despite being told not to."""
    stripped = raw.strip()
    m = _MARKDOWN_FENCE_RE.match(stripped)
    return m.group(1).strip() if m else stripped


async def classify_planning_intent(
    message: str,
    locale: str,
    client: AsyncOpenAI,
    model: str = _CLASSIFY_MODEL_FALLBACK,
) -> ClassifyIntentResponse:
    try:
        completion = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": _system_prompt(locale)},
                {"role": "user", "content": message},
            ],
            temperature=0,
            timeout=_CLASSIFY_TIMEOUT_SECS,
        )
        raw = completion.choices[0].message.content or ""
        raw = _strip_markdown_fence(raw)
        data = json.loads(raw)
    except Exception as exc:
        logger.warning("classify_planning_intent failed, returning fallback: %s", exc)
        return _FALLBACK

    if not data.get("is_planning"):
        return _FALLBACK

    steps_raw = data.get("steps") or []
    if not steps_raw or len(steps_raw) > _MAX_PLANNING_STEPS:
        return _FALLBACK

    steps = [
        PlanningStep(
            id=str(uuid.uuid4()),
            title=s.get("title", ""),
            description=s.get("description", ""),
            enabled=True,
        )
        for s in steps_raw
        if s.get("title")
    ]

    if not steps:
        return _FALLBACK

    logger.info("classify_planning_intent is_planning=True steps=%d model=%s", len(steps), model)
    return ClassifyIntentResponse(is_planning=True, steps=steps)
