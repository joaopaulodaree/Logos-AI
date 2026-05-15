from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict

WebSearchProvider = Literal["brave", "tavily"]
ImageConfidence = Literal["low", "medium", "high"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class ImageSearchTarget(AliasedModel):
    attachmentId: str
    originalName: str
    mimeType: str
    messageId: str | None = None
    base64Content: str


class ImageSearchInput(AliasedModel):
    userQuestion: str
    hints: list[str] | None = None
    target: ImageSearchTarget


class ImageSearchHypothesis(AliasedModel):
    label: str
    confidence: ImageConfidence
    rationale: str | None = None


class WebSource(AliasedModel):
    title: str
    url: str
    snippet: str | None = None
    source: str | None = None
    publishedAt: str | None = None


class ImageSearchSearch(AliasedModel):
    query: str
    results: list[WebSource]


class WebExtractOutput(AliasedModel):
    success: bool
    message: str
    url: str
    finalUrl: str | None = None
    title: str | None = None
    text: str | None = None
    excerpt: str | None = None
    contentType: str | None = None
    truncated: bool
    source: WebSource | None = None


class ImageSearchOutput(AliasedModel):
    success: bool
    message: str
    target: dict | None
    visualSummary: str | None = None
    hypotheses: list[ImageSearchHypothesis]
    queries: list[str]
    searches: list[ImageSearchSearch]
    extracts: list[WebExtractOutput]
    sources: list[WebSource]
    needsClarification: bool | None = None


class ImageSearchRunRequest(AliasedModel):
    request_id: str
    input: ImageSearchInput


class ImageSearchRunResponse(AliasedModel):
    output: ImageSearchOutput
