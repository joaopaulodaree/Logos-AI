from __future__ import annotations

from urllib.parse import urlparse

from browser.contracts import BrowserOutput
from web.contracts import WebExtractInput
from web.service import run_web_extract


async def run_browser_operation(url: str) -> BrowserOutput:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return BrowserOutput(success=False, message="Somente URLs HTTP(S) sao permitidas.")
    if not parsed.netloc:
        return BrowserOutput(success=False, message="URL invalida para browser tool.")
    try:
        extract = await run_web_extract(WebExtractInput(url=url))
        return BrowserOutput(
            success=extract.success,
            message=extract.message,
            text=extract.text,
            title=extract.title,
            finalUrl=extract.final_url,
        )
    except Exception as exc:
        return BrowserOutput(success=False, message=f"Falha ao acessar a pagina: {exc}")
