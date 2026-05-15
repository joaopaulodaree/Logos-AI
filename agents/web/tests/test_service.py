from web.contracts import WebExtractInput, WebSearchInput
from web.service import WebToolConfig, run_web_extract, run_web_search


def _config(provider: str = "brave") -> WebToolConfig:
    return WebToolConfig(
        search_provider=provider,  # type: ignore[arg-type]
        brave_search_api_key="key",
        tavily_api_key="key",
        fetch_timeout_ms=10_000,
        extract_max_chars=12_000,
        extract_max_bytes=1_500_000,
        user_agent="test-agent",
    )


async def _fake_brave(*_args, **_kwargs):
    return {
        "web": {
            "results": [
                {
                    "title": "Example",
                    "url": "https://example.com/post",
                    "description": "snippet",
                    "age": "2026-01-01",
                }
            ]
        }
    }


async def _fake_tavily(*_args, **_kwargs):
    return {
        "results": [
            {
                "title": "Tavily",
                "url": "https://tavily.com/x",
                "content": "snippet2",
                "published_date": "2026-02-01",
            }
        ]
    }


def test_run_web_search_brave_success(monkeypatch):
    import web.service as web_service

    async def _fake_get(self, *_args, **_kwargs):
        payload = await _fake_brave()

        class _Resp:
            status_code = 200
            text = ""

            @staticmethod
            def json():
                return payload

        return _Resp()

    monkeypatch.setattr("httpx.AsyncClient.get", _fake_get)

    import asyncio

    output = asyncio.run(run_web_search(WebSearchInput(query="python", count=3), _config("brave")))
    assert output.success is True
    assert output.provider == "brave"
    assert len(output.results) == 1
    assert output.results[0].source == "example.com"


def test_run_web_search_tavily_success(monkeypatch):
    import web.service as web_service

    async def _fake_fetch_json(*_args, **_kwargs):
        return await _fake_tavily()

    monkeypatch.setattr(web_service, "_fetch_json", _fake_fetch_json)

    import asyncio

    output = asyncio.run(run_web_search(WebSearchInput(query="python", count=3), _config("tavily")))
    assert output.success is True
    assert output.provider == "tavily"
    assert len(output.results) == 1


def test_run_web_extract_success(monkeypatch):
    import web.service as web_service

    async def _fake_fetch_extractable_content(*_args, **_kwargs):
        return (
            "<html><head><title>Title</title></head><body><main>Hello world body</main></body></html>",
            "https://example.com/final",
            "text/html; charset=utf-8",
        )

    monkeypatch.setattr(web_service, "fetch_extractable_content", _fake_fetch_extractable_content)

    import asyncio

    output = asyncio.run(run_web_extract(WebExtractInput(url="https://example.com"), _config()))
    assert output.success is True
    assert output.url == "https://example.com"
    assert output.final_url == "https://example.com/final"
    assert output.text is not None and "Hello world body" in output.text
    assert output.truncated is False
