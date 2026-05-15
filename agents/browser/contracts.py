from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class BrowserInput(AliasedModel):
    url: str


class BrowserOutput(AliasedModel):
    success: bool
    message: str


class BrowserRunRequest(AliasedModel):
    request_id: str
    input: BrowserInput


class BrowserRunResponse(AliasedModel):
    output: BrowserOutput
