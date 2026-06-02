from __future__ import annotations

import re

from openai import AsyncOpenAI

from pdf_analysis.contracts import PdfAnalysisOutput, PdfAnalysisTarget, PdfCitedExcerpt
from shared.ai_provider_config import (
    UserAiConfigOverride,
    try_get_ai_provider_config_with_override,
)

MAX_CHUNKS = 100

_SYSTEM_PROMPT = (
    "Você é um assistente especializado em análise de documentos.\n"
    "Responda a pergunta do usuário baseado APENAS no documento fornecido.\n"
    "No final da sua resposta, liste os IDs dos chunks usados como:\n"
    "CITED_CHUNKS: 0,3,7"
)


def chunk_text(text: str, size: int = 1000, overlap: int = 100) -> list[str]:
    assert size > overlap, f"size ({size}) must be > overlap ({overlap})"
    if not text:
        return []
    chunks: list[str] = []
    advance = size - overlap
    i = 0
    while i < len(text):
        chunks.append(text[i : i + size])
        i += advance
    return chunks


def parse_cited_chunks(response: str, total: int) -> tuple[str, list[int]]:
    match = re.search(r"CITED_CHUNKS:\s*([\d,\s]+)", response)
    if not match:
        return response.strip(), []
    raw_ids = [x.strip() for x in match.group(1).split(",")]
    ids = [int(x) for x in raw_ids if x.isdigit()]
    valid_ids = [i for i in ids if 0 <= i < total]
    message = response[: match.start()].strip()
    return message, valid_ids


async def run_pdf_analysis_agent(
    user_question: str,
    target: PdfAnalysisTarget,
    preferred_provider: str,
    override: UserAiConfigOverride | None,
) -> PdfAnalysisOutput:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)
    if config is None:
        return PdfAnalysisOutput(
            success=False,
            message="AI provider não configurado. Verifique as configurações.",
        )

    chunks = chunk_text(target.extracted_text)
    truncated = len(chunks) > MAX_CHUNKS
    chunks = chunks[:MAX_CHUNKS]

    numbered = "\n\n".join(f"[Chunk {i}]\n{c}" for i, c in enumerate(chunks))
    user_prompt = f"Documento: {target.original_name}\n\n{numbered}\n\nPergunta: {user_question}"

    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )

    completion = await client.chat.completions.create(
        model=config.model,
        temperature=0,
        messages=[
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    )

    raw_response = (completion.choices[0].message.content or "").strip()
    message, cited_ids = parse_cited_chunks(raw_response, len(chunks))

    cited_excerpts = [
        PdfCitedExcerpt(chunk_id=i, text=chunks[i]) for i in cited_ids
    ]

    warning_parts: list[str] = []
    if not cited_excerpts:
        warning_parts.append("Citações não disponíveis — resposta baseada no documento completo.")
    if truncated:
        warning_parts.append("Documento truncado a 100 chunks. Últimas seções não analisadas.")
    warning: str | None = " ".join(warning_parts) if warning_parts else None

    return PdfAnalysisOutput(
        success=True,
        message=message,
        cited_excerpts=cited_excerpts,
        document_name=target.original_name,
        total_chunks=len(chunks),
        chunks_cited=len(cited_excerpts),
        warning=warning,
    )
