from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

SpreadsheetConfidence = Literal["low", "medium", "high"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
    )


class SpreadsheetAnalysisTarget(AliasedModel):
    attachment_id: str
    original_name: str
    mime_type: str
    message_id: str | None = None
    base64_content: str  # raw base64, no data:...;base64, prefix


class SpreadsheetAnalysisInput(AliasedModel):
    user_question: str  # can be empty → auto-summary mode
    target: SpreadsheetAnalysisTarget


class SpreadsheetDataPoint(AliasedModel):
    label: str
    value: str


class SpreadsheetAnalysisOutput(AliasedModel):
    success: bool
    message: str
    row_count: int | None = None
    column_count: int | None = None
    columns: list[str] = []
    summary: str | None = None
    data_points: list[SpreadsheetDataPoint] = []
    insights: list[str] = []
    suggestions: list[str] = []  # filled when no specific question
    available_sheets: list[str] = []  # for .xlsx with multiple sheets
    confidence: SpreadsheetConfidence = "low"


class SpreadsheetAnalysisRunRequest(AliasedModel):
    request_id: str
    input: SpreadsheetAnalysisInput
    ai_provider: str | None = None
    ai_config: dict | None = None  # {"apiKey": ..., "model": ..., "baseUrl": ...}


class SpreadsheetAnalysisRunResponse(AliasedModel):
    output: SpreadsheetAnalysisOutput
