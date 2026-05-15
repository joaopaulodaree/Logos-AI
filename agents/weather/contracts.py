from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class WeatherInput(AliasedModel):
    location: str


class WeatherOutput(AliasedModel):
    temperature: float
    feelsLike: float
    humidity: float
    windSpeed: float
    windGust: float
    conditions: str
    location: str


class WeatherRunRequest(AliasedModel):
    request_id: str
    input: WeatherInput


class WeatherRunResponse(AliasedModel):
    output: WeatherOutput
