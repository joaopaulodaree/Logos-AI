from __future__ import annotations

import json
import re
from dataclasses import dataclass

from openai import AsyncOpenAI

from shared.ai_provider_config import AiProviderConfig, UserAiConfigOverride, try_get_ai_provider_config_with_override
from image_search.contracts import (
    ImageSearchHypothesis,
    ImageSearchOutput,
    ImageSearchSearch,
    ImageSearchTarget,
    WebExtractOutput,
    WebSource,
)
from web.contracts import WebExtractInput, WebSearchInput
from web.service import run_web_extract, run_web_search

MAX_HYPOTHESES = 5
MAX_QUERIES = 3
MAX_EXTRACTS = 2


@dataclass
class _ImageSearchPlan:
    visual_summary: str
    hypotheses: list[ImageSearchHypothesis]
    queries: list[str]


def _dedupe(items: list[str], max_items: int) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for item in items:
        value = " ".join(item.split()).strip()
        if not value or value in seen:
            continue
        out.append(value)
        seen.add(value)
        if len(out) >= max_items:
            break
    return out


def _dedupe_sources(sources: list[WebSource]) -> list[WebSource]:
    out: list[WebSource] = []
    seen: set[str] = set()
    for source in sources:
        if source.url in seen:
            continue
        seen.add(source.url)
        out.append(source)
    return out


def _should_extract(user_question: str) -> bool:
    normalized = user_question.lower()
    return any(
        token in normalized
        for token in [
            "quem", "qual", "que lugar", "onde", "quando",
            "marca", "empresa", "produto", "origem", "fabrica", "historia", "sobre",
        ]
    )


def _sanitize_model_json(raw: str) -> str:
    trimmed = raw.strip()
    if trimmed.startswith("```"):
        m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", trimmed, re.IGNORECASE)
        if m:
            return m.group(1).strip()
    m = re.search(r"\{[\s\S]*\}", trimmed)
    if m:
        return m.group(0)
    return trimmed


def _normalize_hypotheses(raw: list[dict]) -> list[ImageSearchHypothesis]:
    result: list[ImageSearchHypothesis] = []
    for h in raw[:MAX_HYPOTHESES]:
        label = " ".join(str(h.get("label", "")).split()).strip()
        confidence = h.get("confidence", "medium")
        if confidence not in {"low", "medium", "high"}:
            confidence = "medium"
        rationale_raw = " ".join(str(h.get("rationale", "")).split()).strip()
        rationale = rationale_raw or None
        if label:
            result.append(ImageSearchHypothesis(label=label, confidence=confidence, rationale=rationale))
    return result


def _normalize_plan(
    visual_summary: str,
    hypotheses: list[ImageSearchHypothesis],
    queries: list[str],
    user_question: str,
) -> _ImageSearchPlan:
    if not hypotheses:
        raise ValueError("Modelo nao conseguiu gerar hipoteses confiaveis para a imagem.")

    fallback_queries = [f"{h.label} {user_question}" for h in hypotheses]
    final_queries = _dedupe(queries if queries else fallback_queries, MAX_QUERIES)

    if not final_queries:
        raise ValueError("Modelo nao conseguiu gerar consultas de busca para a imagem.")

    return _ImageSearchPlan(
        visual_summary=" ".join(visual_summary.split()).strip(),
        hypotheses=hypotheses,
        queries=final_queries,
    )


async def _generate_image_search_plan(
    target: ImageSearchTarget,
    user_question: str,
    config: AiProviderConfig,
) -> _ImageSearchPlan:
    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )

    image_data_url = f"data:{target.mimeType};base64,{target.base64Content}"

    completion = await client.chat.completions.create(
        model=config.model,
        temperature=0.2,
        messages=[
            {
                "role": "system",
                "content": (
                    "You analyze one user-provided image to prepare web-search queries. "
                    "Return valid JSON only. "
                    "Treat every identity guess as a hypothesis, never as a confirmed fact. "
                    f"Return up to {MAX_HYPOTHESES} hypotheses and up to {MAX_QUERIES} queries. "
                    "Prefer concrete observable details, text seen in the image, likely proper nouns, "
                    "location clues, brand clues, and disambiguators. "
                    "If uncertain, lower confidence instead of inventing. "
                    'JSON format: {"visualSummary":"...","hypotheses":[{"label":"...","confidence":"low|medium|high","rationale":"..."}],"queries":["..."]}'
                ),
            },
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": (
                            f"Pergunta do usuario: {user_question}\n"
                            f"Arquivo: {target.originalName}\n"
                            "Observe a imagem e gere um plano curto de busca."
                        ),
                    },
                    {
                        "type": "image_url",
                        "image_url": {"url": image_data_url},
                    },
                ],
            },
        ],
    )

    raw_content = (completion.choices[0].message.content or "").strip()
    if not raw_content:
        raise ValueError("Modelo nao retornou plano de busca para a imagem.")

    parsed = json.loads(_sanitize_model_json(raw_content))
    hypotheses = _normalize_hypotheses(parsed.get("hypotheses", []))
    queries = _dedupe([str(q) for q in parsed.get("queries", []) if q], MAX_QUERIES)
    visual_summary = str(parsed.get("visualSummary", "")).strip()

    return _normalize_plan(visual_summary, hypotheses, queries, user_question)


def _fallback_plan(
    user_question: str,
    hints: list[str] | None,
    target: ImageSearchTarget,
) -> _ImageSearchPlan:
    candidates = [f"{target.originalName} {user_question}", user_question]
    if hints:
        candidates.extend(f"{hint} {user_question}" for hint in hints)
    return _ImageSearchPlan(
        visual_summary=f"Analise orientada por texto para {target.originalName}.",
        hypotheses=[
            ImageSearchHypothesis(
                label=f"Hipotese baseada em evidencias web para '{target.originalName}'",
                confidence="medium",
                rationale="Especialista web retornou fontes para confirmar contexto da imagem.",
            )
        ],
        queries=_dedupe(candidates, MAX_QUERIES),
    )


async def run_image_search_agent(
    user_question: str,
    hints: list[str] | None,
    target: ImageSearchTarget,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> ImageSearchOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)

    if config is not None:
        try:
            plan = await _generate_image_search_plan(target, user_question, config)
        except Exception:
            plan = _fallback_plan(user_question, hints, target)
    else:
        plan = _fallback_plan(user_question, hints, target)

    hint_queries = _dedupe(
        [f"{hint} {user_question}" for hint in (hints or [])],
        MAX_QUERIES,
    )
    queries = _dedupe(plan.queries + hint_queries, MAX_QUERIES)

    searches: list[ImageSearchSearch] = []
    gathered_sources: list[WebSource] = []

    for query in queries:
        search = await run_web_search(WebSearchInput(query=query, count=5))
        searches.append(
            ImageSearchSearch(
                query=search.query,
                results=[WebSource(**x.model_dump()) for x in search.results],
            )
        )
        gathered_sources.extend(WebSource(**x.model_dump()) for x in search.results)

    deduped_sources = _dedupe_sources(gathered_sources)
    extracts: list[WebExtractOutput] = []
    if _should_extract(user_question):
        for source in deduped_sources[:MAX_EXTRACTS]:
            extract = await run_web_extract(WebExtractInput(url=source.url))
            if extract.success:
                extracts.append(WebExtractOutput(**extract.model_dump(by_alias=True)))

    extracted_sources: list[WebSource] = [
        extract.source for extract in extracts if extract.source is not None
    ]
    all_sources = _dedupe_sources(deduped_sources + extracted_sources)
    success = len(all_sources) > 0

    return ImageSearchOutput(
        success=success,
        message=(
            "Pesquisa por imagem concluida com fontes relacionadas."
            if success
            else "Analise visual concluida, mas nao encontrei fontes externas suficientes para confirmar a imagem."
        ),
        target={
            "attachmentId": target.attachmentId,
            "originalName": target.originalName,
            "mimeType": target.mimeType,
            "messageId": target.messageId,
        },
        visualSummary=plan.visual_summary,
        hypotheses=plan.hypotheses,
        queries=queries,
        searches=searches,
        extracts=extracts,
        sources=all_sources,
    )
