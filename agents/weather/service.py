from __future__ import annotations

from typing import Any
from urllib.parse import quote_plus

import httpx

from weather.contracts import WeatherOutput

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"


def _condition(code: int) -> str:
    conditions: dict[int, str] = {
        0: "Clear sky",
        1: "Mainly clear",
        2: "Partly cloudy",
        3: "Overcast",
        45: "Foggy",
        48: "Depositing rime fog",
        51: "Light drizzle",
        53: "Moderate drizzle",
        55: "Dense drizzle",
        56: "Light freezing drizzle",
        57: "Dense freezing drizzle",
        61: "Slight rain",
        63: "Moderate rain",
        65: "Heavy rain",
        66: "Light freezing rain",
        67: "Heavy freezing rain",
        71: "Slight snow fall",
        73: "Moderate snow fall",
        75: "Heavy snow fall",
        77: "Snow grains",
        80: "Slight rain showers",
        81: "Moderate rain showers",
        82: "Violent rain showers",
        85: "Slight snow showers",
        86: "Heavy snow showers",
        95: "Thunderstorm",
        96: "Thunderstorm with slight hail",
        99: "Thunderstorm with heavy hail",
    }
    return conditions.get(code, "Unknown")


async def run_weather_operation(location: str) -> WeatherOutput:
    timeout = httpx.Timeout(15.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        geo = await client.get(f"{GEOCODING_URL}?name={quote_plus(location)}&count=1")
        geo.raise_for_status()
        geo_payload: dict[str, Any] = geo.json()

        first = (geo_payload.get("results") or [None])[0]
        if not first:
            raise ValueError(f"Location '{location}' not found")

        latitude = first["latitude"]
        longitude = first["longitude"]
        name = first["name"]

        weather = await client.get(
            f"{WEATHER_URL}?latitude={latitude}&longitude={longitude}"
            "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,weather_code"
        )
        weather.raise_for_status()
        weather_payload: dict[str, Any] = weather.json()
        current = weather_payload["current"]

    return WeatherOutput(
        temperature=current["temperature_2m"],
        feelsLike=current["apparent_temperature"],
        humidity=current["relative_humidity_2m"],
        windSpeed=current["wind_speed_10m"],
        windGust=current["wind_gusts_10m"],
        conditions=_condition(current["weather_code"]),
        location=name,
    )
