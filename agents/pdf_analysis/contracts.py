from __future__ import annotations
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
    )


class PdfAnalysisTarget(AliasedModel):
    attachment_id: str
    original_name: str
    extracted_text: str


class PdfAnalysisInput(AliasedModel):
    user_question: str
    target: PdfAnalysisTarget


class PdfCitedExcerpt(AliasedModel):
    chunk_id: int
    text: str


class PdfAnalysisOutput(AliasedModel):
    success: bool
    message: str
    cited_excerpts: list[PdfCitedExcerpt] = []
    document_name: str | None = None
    total_chunks: int | None = None
    chunks_cited: int | None = None
    warning: str | None = None
