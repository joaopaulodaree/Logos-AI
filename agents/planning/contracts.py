from __future__ import annotations

from pydantic import Field

from plot.contracts import AliasedModel


class PlanStep(AliasedModel):
    id: str
    title: str
    description: str


class PlanningRunRequest(AliasedModel):
    user_message: str = Field(alias="userMessage")
    locale: str = "pt-BR"
    ai_provider: str | None = Field(default=None, alias="aiProvider")


class PlanningRunResponse(AliasedModel):
    success: bool
    steps: list[PlanStep] = []
    message: str = ""
