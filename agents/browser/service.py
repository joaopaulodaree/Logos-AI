from __future__ import annotations

from urllib.parse import urlparse

from browser.contracts import BrowserOutput


def run_browser_operation(url: str) -> BrowserOutput:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return BrowserOutput(success=False, message="Somente URLs HTTP(S) sao permitidas.")

    if not parsed.netloc:
        return BrowserOutput(success=False, message="URL invalida para browser tool.")

    return BrowserOutput(
        success=True,
        message=f"URL validada pelo browser specialist: {url}",
    )
