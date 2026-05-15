from fastapi.testclient import TestClient

from app import app


def test_weather_run_success(monkeypatch) -> None:
    import app as app_module
    from weather.contracts import WeatherOutput

    async def _fake_run_weather_operation(location: str):
        assert location == "Sao Paulo"
        return WeatherOutput(
            temperature=24,
            feelsLike=25,
            humidity=80,
            windSpeed=10,
            windGust=15,
            conditions="Clear sky",
            location="Sao Paulo",
        )

    monkeypatch.setattr(app_module, "run_weather_operation", _fake_run_weather_operation)

    client = TestClient(app)
    response = client.post(
        "/agents/weather/run",
        json={
            "request_id": "req-1",
            "input": {
                "location": "Sao Paulo",
            },
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["output"]["location"] == "Sao Paulo"
    assert payload["output"]["temperature"] == 24
