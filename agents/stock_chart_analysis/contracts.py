from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

StockChartConfidence = Literal["low", "medium", "high"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
    )


class StockChartTarget(AliasedModel):
    attachment_id: str
    original_name: str
    mime_type: str
    message_id: str | None = None
    base64_content: str  # raw base64, no data:...;base64, prefix


class StockChartInput(AliasedModel):
    user_question: str
    target: StockChartTarget


class StockChartOutput(AliasedModel):
    success: bool
    message: str
    overview: str | None = None
    trend: str | None = None
    upward_movements: list[str] = []
    downward_movements: list[str] = []
    support_resistance: list[str] = []
    volatility_analysis: str | None = None
    patterns: list[str] = []
    risk_notes: list[str] = []
    summary: str | None = None
    confidence: StockChartConfidence = "low"


class StockChartRunRequest(AliasedModel):
    request_id: str
    input: StockChartInput
    ai_provider: str | None = None
    ai_config: dict | None = None  # {"apiKey": ..., "model": ..., "baseUrl": ...}


class StockChartRunResponse(AliasedModel):
    output: StockChartOutput
