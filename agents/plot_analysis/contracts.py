from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

PlotAnalysisConfidence = Literal["low", "medium", "high"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        alias_generator=to_camel,
    )


class PlotAnalysisTarget(AliasedModel):
    attachment_id: str
    original_name: str
    mime_type: str
    message_id: str | None = None
    base64_content: str  # raw base64, no data:...;base64, prefix


class PlotAnalysisInput(AliasedModel):
    user_question: str
    targets: list[PlotAnalysisTarget] = Field(min_length=1)


class PlotAnalysisAxes(AliasedModel):
    x: str | None = None
    y: str | None = None


class PlotAnalysisDataPoint(AliasedModel):
    label: str
    value: str


class PlotAnalysisOutput(AliasedModel):
    success: bool
    message: str
    chart_type: str | None = None
    title: str | None = None
    axes: PlotAnalysisAxes | None = None
    summary: str | None = None
    insights: list[str] = []
    data_points: list[PlotAnalysisDataPoint] = []
    confidence: PlotAnalysisConfidence = "low"


class PlotAnalysisRunRequest(AliasedModel):
    request_id: str
    input: PlotAnalysisInput
    ai_provider: str | None = None
    ai_config: dict | None = None  # {"apiKey": ..., "model": ..., "baseUrl": ...}


class PlotAnalysisRunResponse(AliasedModel):
    output: PlotAnalysisOutput
