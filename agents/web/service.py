from __future__ import annotations

import ipaddress
import os
import re
import socket
from dataclasses import dataclass
from html import unescape
from typing import Any, Literal
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup
from pydantic import ValidationError

from web.contracts import (
    WebExtractInput,
    WebExtractOutput,
    WebSearchInput,
    WebSearchOutput,
    WebSearchProvider,
    WebSource,
)

DEFAULT_WEB_SEARCH_PROVIDER: WebSearchProvider = "brave"
DEFAULT_WEB_SEARCH_COUNT = 5
DEFAULT_WEB_FETCH_TIMEOUT_MS = 10_000
DEFAULT_WEB_EXTRACT_MAX_CHARS = 12_000
DEFAULT_WEB_EXTRACT_MAX_BYTES = 1_500_000
DEFAULT_WEB_USER_AGENT = "LogosAI-TCC/1.0"
MAX_WEB_EXTRACT_REDIRECTS = 5

TAVILY_SEARCH_URL = "https://api.tavily.com/search"
BRAVE_SEARCH_URL = "https://api.search.brave.com/res/v1/web/search"

_ALLOWED_EXTRACT_CONTENT_TYPES = {
    "text/html",
    "text/plain",
    "application/xhtml+xml",
}

_BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
}

_TAVILY_COUNTRY_BY_ISO2 = {
    "ar": "argentina",
    "br": "brazil",
    "ca": "canada",
    "cl": "chile",
    "co": "colombia",
    "de": "germany",
    "es": "spain",
    "fr": "france",
    "gb": "united kingdom",
    "it": "italy",
    "jp": "japan",
    "mx": "mexico",
    "pt": "portugal",
    "us": "united states",
}


@dataclass(slots=True)
class WebToolConfig:
    search_provider: WebSearchProvider
    brave_search_api_key: str | None
    tavily_api_key: str | None
    fetch_timeout_ms: int
    extract_max_chars: int
    extract_max_bytes: int
    user_agent: str


def _read_positive_int(value: str | None, fallback: int) -> int:
    if not value:
        return fallback

    try:
        parsed = int(value)
    except ValueError:
        return fallback

    return parsed if parsed > 0 else fallback


def _read_web_search_provider(value: str | None) -> WebSearchProvider:
    if value in {"brave", "tavily"}:
        return value
    return DEFAULT_WEB_SEARCH_PROVIDER


def get_web_tool_config(env: dict[str, str] | None = None) -> WebToolConfig:
    source = env or os.environ
    return WebToolConfig(
        search_provider=_read_web_search_provider(source.get("WEB_SEARCH_PROVIDER")),
        brave_search_api_key=source.get("BRAVE_SEARCH_API_KEY") or None,
        tavily_api_key=source.get("TAVILY_API_KEY") or None,
        fetch_timeout_ms=_read_positive_int(source.get("WEB_FETCH_TIMEOUT_MS"), DEFAULT_WEB_FETCH_TIMEOUT_MS),
        extract_max_chars=_read_positive_int(source.get("WEB_EXTRACT_MAX_CHARS"), DEFAULT_WEB_EXTRACT_MAX_CHARS),
        extract_max_bytes=_read_positive_int(source.get("WEB_EXTRACT_MAX_BYTES"), DEFAULT_WEB_EXTRACT_MAX_BYTES),
        user_agent=source.get("WEB_USER_AGENT") or DEFAULT_WEB_USER_AGENT,
    )


def _normalize_count(value: int | str) -> int:
    parsed = int(value)
    return min(10, max(1, parsed))


def _normalize_max_chars(value: int | str | None, fallback: int) -> int:
    if value is None:
        return fallback
    parsed = int(value)
    return min(30_000, max(1_000, parsed))


def _as_string(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def _hostname(url: str) -> str | None:
    try:
        return (urlparse(url).hostname or "").removeprefix("www.") or None
    except Exception:
        return None


def _is_private_or_reserved_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return True

    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_reserved
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_unspecified
    )


def _validate_public_http_url(raw_url: str) -> str:
    parsed = urlparse(raw_url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("URL bloqueada: somente HTTP(S) e permitido.")
    if parsed.username or parsed.password:
        raise ValueError("URL bloqueada: credenciais embutidas nao sao permitidas.")

    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not hostname:
        raise ValueError("URL bloqueada: hostname ausente.")
    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(".localhost"):
        raise ValueError("URL bloqueada: hostname local nao e permitido.")

    try:
        ip = ipaddress.ip_address(hostname)
        if _is_private_or_reserved_ip(str(ip)):
            raise ValueError("URL bloqueada: endereco IP privado/reservado nao e permitido.")
        return raw_url
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(hostname, None)
    except socket.gaierror as exc:
        raise ValueError("URL bloqueada: hostname sem endereco resolvido.") from exc

    addresses = {entry[4][0] for entry in infos if entry[4]}
    if not addresses:
        raise ValueError("URL bloqueada: hostname sem endereco resolvido.")

    blocked = next((addr for addr in addresses if _is_private_or_reserved_ip(addr)), None)
    if blocked:
        raise ValueError(f"URL bloqueada: hostname resolve para endereco privado/reservado ({blocked}).")

    return raw_url


async def _fetch_json(url: str, *, method: Literal["GET", "POST"], timeout_ms: int, headers: dict[str, str], payload: dict[str, Any] | None = None) -> dict[str, Any]:
    timeout = httpx.Timeout(timeout_ms / 1000)
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.request(method, url, headers=headers, json=payload)

    if response.status_code >= 400:
        detail = response.text[:300]
        suffix = f" Detalhe: {detail}" if detail else ""
        raise RuntimeError(f"Busca web falhou ({response.status_code}).{suffix}")

    return response.json()


def _clean_text(value: str) -> str:
    return re.sub(r"\n{3,}", "\n\n", re.sub(r"\n\s+", "\n", re.sub(r"[ \t\f\v]+", " ", value.replace("\r", "\n")))).strip()


def _truncate_text(text: str, max_chars: int) -> tuple[str, bool]:
    if len(text) <= max_chars:
        return text, False
    trimmed = f"{text[:max_chars].rstrip()}\n\n[Conteudo truncado por limite de tamanho.]"
    return trimmed, True


def _build_source(url: str, title: str | None = None, snippet: str | None = None) -> WebSource:
    source = WebSource(title=title or _hostname(url) or url, url=url)
    host = _hostname(url)
    if snippet:
        source.snippet = snippet
    if host:
        source.source = host
    return source


def _extract_html_content(html: str, url: str) -> tuple[str | None, str | None, str | None, str]:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup.select("script, style, noscript, svg, canvas, iframe, nav, footer, header"):
        tag.decompose()

    title = _clean_text(
        (soup.select_one('meta[property="og:title"]') or {}).get("content", "")  # type: ignore[union-attr]
        if soup.select_one('meta[property="og:title"]')
        else ""
    ) or _clean_text(soup.title.get_text() if soup.title else "") or None

    desc_tag = soup.select_one('meta[name="description"]') or soup.select_one('meta[property="og:description"]')
    description = _clean_text(desc_tag.get("content", "") if desc_tag else "") or None

    canonical_tag = soup.select_one('link[rel="canonical"]')
    canonical_url = urljoin(url, canonical_tag.get("href")) if canonical_tag and canonical_tag.get("href") else None

    root = soup.find("main") or soup.find("article") or soup.body or soup
    text = _clean_text(unescape(root.get_text("\n")))
    return title, description, canonical_url, text


async def search_tavily(input_data: WebSearchInput, config: WebToolConfig) -> WebSearchOutput:
    if not config.tavily_api_key:
        return WebSearchOutput(success=False, message="TAVILY_API_KEY nao configurada.", query=input_data.query, provider="tavily", results=[])

    country = _TAVILY_COUNTRY_BY_ISO2.get(input_data.country.lower()) if input_data.country else None
    payload: dict[str, Any] = {
        "query": input_data.query,
        "max_results": _normalize_count(input_data.count),
        "search_depth": "basic",
        "include_answer": False,
        "include_raw_content": False,
        "include_images": False,
        "include_favicon": False,
    }
    if country:
        payload["country"] = country

    response = await _fetch_json(
        TAVILY_SEARCH_URL,
        method="POST",
        timeout_ms=config.fetch_timeout_ms,
        headers={
            "Authorization": f"Bearer {config.tavily_api_key}",
            "Content-Type": "application/json",
            "User-Agent": config.user_agent,
        },
        payload=payload,
    )

    results: list[WebSource] = []
    for item in response.get("results", []):
        title = _as_string(item.get("title"))
        url = _as_string(item.get("url"))
        if not title or not url:
            continue

        source = WebSource(title=title, url=url)
        snippet = _as_string(item.get("content"))
        host = _hostname(url)
        published_at = _as_string(item.get("published_date"))
        if snippet:
            source.snippet = snippet
        if host:
            source.source = host
        if published_at:
            source.published_at = published_at
        results.append(source)

    return WebSearchOutput(
        success=True,
        message=f'Busca concluida para "{input_data.query}".',
        query=input_data.query,
        provider="tavily",
        results=results,
    )


async def search_brave(input_data: WebSearchInput, config: WebToolConfig) -> WebSearchOutput:
    if not config.brave_search_api_key:
        return WebSearchOutput(success=False, message="BRAVE_SEARCH_API_KEY nao configurada.", query=input_data.query, provider="brave", results=[])

    params = {
        "q": input_data.query,
        "count": str(_normalize_count(input_data.count)),
    }
    if input_data.country:
        params["country"] = input_data.country.upper()
    if input_data.language:
        params["search_lang"] = input_data.language

    timeout = httpx.Timeout(config.fetch_timeout_ms / 1000)
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get(
            BRAVE_SEARCH_URL,
            params=params,
            headers={
                "Accept": "application/json",
                "Accept-Encoding": "gzip",
                "X-Subscription-Token": config.brave_search_api_key,
                "User-Agent": config.user_agent,
            },
        )

    if response.status_code >= 400:
        detail = response.text[:300]
        suffix = f" Detalhe: {detail}" if detail else ""
        raise RuntimeError(f"Busca web falhou ({response.status_code}).{suffix}")

    data = response.json()
    results: list[WebSource] = []
    for item in data.get("web", {}).get("results", []):
        title = _as_string(item.get("title"))
        url = _as_string(item.get("url"))
        if not title or not url:
            continue

        source = WebSource(title=title, url=url)
        snippet = _as_string(item.get("description"))
        host = _hostname(url)
        published_at = _as_string(item.get("age"))
        if snippet:
            source.snippet = snippet
        if host:
            source.source = host
        if published_at:
            source.published_at = published_at
        results.append(source)

    return WebSearchOutput(
        success=True,
        message=f'Busca concluida para "{input_data.query}".',
        query=input_data.query,
        provider="brave",
        results=results,
    )


async def run_web_search(input_data: WebSearchInput, config: WebToolConfig | None = None) -> WebSearchOutput:
    active_config = config or get_web_tool_config()
    return await (search_tavily(input_data, active_config) if active_config.search_provider == "tavily" else search_brave(input_data, active_config))


async def fetch_extractable_content(raw_url: str, config: WebToolConfig) -> tuple[str, str, str]:
    current_url = raw_url
    timeout = httpx.Timeout(config.fetch_timeout_ms / 1000)

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
        for _ in range(MAX_WEB_EXTRACT_REDIRECTS + 1):
            safe_url = _validate_public_http_url(current_url)
            response = await client.get(
                safe_url,
                headers={
                    "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1",
                    "User-Agent": config.user_agent,
                },
            )

            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                if not location:
                    raise RuntimeError("Redirect sem cabecalho Location.")
                current_url = urljoin(safe_url, location)
                continue

            if response.status_code >= 400:
                raise RuntimeError(f"Extracao web falhou ({response.status_code}).")

            content_type = response.headers.get("content-type", "")
            normalized_content_type = content_type.split(";")[0].strip().lower()
            if normalized_content_type not in _ALLOWED_EXTRACT_CONTENT_TYPES:
                unknown = content_type or "desconhecido"
                raise RuntimeError(f"Tipo de conteudo nao suportado: {unknown}.")

            content_length = int(response.headers.get("content-length", "0") or "0")
            if content_length and content_length > config.extract_max_bytes:
                raise RuntimeError(f"Conteudo excede limite de {config.extract_max_bytes} bytes.")

            body = response.content
            if len(body) > config.extract_max_bytes:
                raise RuntimeError(f"Conteudo excede limite de {config.extract_max_bytes} bytes.")

            text = body.decode("utf-8", errors="replace")
            return text, str(response.url), content_type

    raise RuntimeError(f"Limite de {MAX_WEB_EXTRACT_REDIRECTS} redirects excedido.")


async def run_web_extract(input_data: WebExtractInput, config: WebToolConfig | None = None) -> WebExtractOutput:
    active_config = config or get_web_tool_config()
    max_chars = _normalize_max_chars(input_data.max_chars, active_config.extract_max_chars)

    fetched_text, fetched_url, fetched_content_type = await fetch_extractable_content(input_data.url, active_config)
    normalized_content_type = fetched_content_type.split(";")[0].strip().lower()

    if normalized_content_type == "text/plain":
        title = _hostname(fetched_url)
        description = None
        canonical_url = None
        parsed_text = _clean_text(fetched_text)
    else:
        title, description, canonical_url, parsed_text = _extract_html_content(fetched_text, fetched_url)

    limited_text, truncated = _truncate_text(parsed_text, max_chars)
    excerpt = description or limited_text[:300]

    output = WebExtractOutput(
        success=True,
        message=f"Conteudo extraido de {_hostname(fetched_url) or fetched_url}.",
        url=input_data.url,
        final_url=canonical_url or fetched_url,
        title=title,
        text=limited_text,
        excerpt=excerpt,
        content_type=fetched_content_type,
        truncated=truncated,
        source=_build_source(fetched_url, title, excerpt),
    )

    return output


async def run_web_operation(operation: str, payload: dict[str, Any], config: WebToolConfig | None = None) -> WebSearchOutput | WebExtractOutput:
    active_config = config or get_web_tool_config()

    if operation == "search":
        input_data = WebSearchInput.model_validate(payload)
        try:
            return await run_web_search(input_data, active_config)
        except Exception as exc:
            return WebSearchOutput(
                success=False,
                message=str(exc),
                query=input_data.query,
                provider=active_config.search_provider,
                results=[],
            )

    if operation == "extract":
        input_data = WebExtractInput.model_validate(payload)
        try:
            return await run_web_extract(input_data, active_config)
        except Exception as exc:
            return WebExtractOutput(
                success=False,
                message=str(exc),
                url=input_data.url,
                truncated=False,
            )

    raise ValidationError.from_exception_data(
        "WebRunRequest",
        [{"type": "literal_error", "loc": ("operation",), "msg": "operation must be search|extract", "input": operation}],
    )
