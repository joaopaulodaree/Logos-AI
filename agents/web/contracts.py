from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

WebOperation = Literal["search", "extract"]
WebSearchProvider = Literal["brave", "tavily"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class WebSource(AliasedModel):
    title: str
    url: str
    snippet: str | None = None
    source: str | None = None
    published_at: str | None = Field(default=None, alias="publishedAt")


class WebSearchInput(AliasedModel):
    query: str
    count: int | str = 5
    country: str | None = None
    language: str | None = None


class WebSearchOutput(AliasedModel):
    success: bool
    message: str
    query: str
    provider: WebSearchProvider
    results: list[WebSource]


class WebExtractInput(AliasedModel):
    url: str
    max_chars: int | str | None = Field(default=None, alias="maxChars")


class WebExtractOutput(AliasedModel):
    success: bool
    message: str
    url: str
    final_url: str | None = Field(default=None, alias="finalUrl")
    title: str | None = None
    text: str | None = None
    excerpt: str | None = None
    content_type: str | None = Field(default=None, alias="contentType")
    truncated: bool
    source: WebSource | None = None


class WebRunRequest(AliasedModel):
    request_id: str
    operation: WebOperation
    input: dict[str, Any]


WebRunOutput = WebSearchOutput | WebExtractOutput
