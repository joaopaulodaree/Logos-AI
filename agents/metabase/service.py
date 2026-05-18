from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any

import httpx

from metabase.contracts import (
    MetabaseConfig,
    MetabaseCardListOutput,
    MetabaseCardOutput,
    MetabaseDatabaseListOutput,
    MetabaseDashboardListOutput,
    MetabaseDashboardOutput,
    MetabaseQueryPreviewOutput,
    MetabaseSearchOutput,
)

_DEFAULT_EMBED_EXP_SECONDS = 600


def _b64url(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode()
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _sign_jwt(payload: dict, secret: str) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")))
    body = _b64url(json.dumps(payload, separators=(",", ":")))
    signing_input = f"{header}.{body}"
    sig = hmac.new(secret.encode(), signing_input.encode(), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url(sig)}"


def _generate_embed_url(
    dashboard_id: int,
    filters: dict | None,
    config: MetabaseConfig,
) -> str | None:
    site_url = (config.site_url or "").rstrip("/")
    secret_key = (config.secret_key or "").strip()
    if not site_url or not secret_key:
        return None

    payload = {
        "resource": {"dashboard": dashboard_id},
        "params": filters or {},
        "exp": int(time.time()) + _DEFAULT_EMBED_EXP_SECONDS,
    }
    token = _sign_jwt(payload, secret_key)
    return f"{site_url}/embed/dashboard/{token}#bordered=true&titled=true"


def _require_config(config: MetabaseConfig) -> tuple[str, str]:
    site_url = (config.site_url or "").rstrip("/")
    api_key = (config.api_key or "").strip()
    if not site_url:
        raise ValueError("Metabase siteUrl não configurado. Abra Configurações > Conectores.")
    if not api_key:
        raise ValueError("Metabase apiKey não configurado. Abra Configurações > Conectores.")
    return site_url, api_key


async def _metabase_request(
    path: str,
    config: MetabaseConfig,
    method: str = "GET",
    query: dict | None = None,
    body: Any = None,
) -> Any:
    site_url, api_key = _require_config(config)
    url = f"{site_url}{path}"
    headers = {"X-API-Key": api_key, "Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.request(
            method=method,
            url=url,
            params=query,
            json=body,
            headers=headers,
        )

    if not response.is_success:
        raise ValueError(f"Metabase API {response.status_code}: {response.text[:300]}")

    text = response.text
    return json.loads(text) if text else None


def _extract_array(response: Any) -> list[dict]:
    if isinstance(response, list):
        return response
    if isinstance(response, dict):
        for key in ("data", "results"):
            if isinstance(response.get(key), list):
                return response[key]
    return []


def _extract_dataset_rows(result: Any) -> list[dict]:
    if not isinstance(result, dict):
        return []
    candidates = [
        result.get("rows"),
        result.get("data"),
        result.get("result"),
        result.get("results"),
        result.get("data_rows"),
    ]
    for candidate in candidates:
        if isinstance(candidate, list):
            return [r for r in candidate if isinstance(r, dict)]
        if isinstance(candidate, dict) and isinstance(candidate.get("rows"), list):
            return [r for r in candidate["rows"] if isinstance(r, dict)]
    return []


async def run_metabase_search(query: str, config: MetabaseConfig) -> MetabaseSearchOutput:
    try:
        response = await _metabase_request(
            "/api/search",
            config,
            query={
                "q": query,
                "archived": "false",
                "model_ancestors": "false",
                "include_dashboard_questions": "false",
                "include_metadata": "true",
            },
        )
        results = _extract_array(response) if response else []
        return MetabaseSearchOutput(
            status="ready",
            results=results,
            message=f'Search complete for "{query}".',
        )
    except Exception as exc:
        return MetabaseSearchOutput(
            status="setup_required",
            results=[],
            message=str(exc),
        )


async def run_list_dashboards(config: MetabaseConfig) -> MetabaseDashboardListOutput:
    try:
        response = await _metabase_request("/api/dashboard", config, query={"f": "all"})
        raw = _extract_array(response)
        dashboards = [
            {
                "id": d["id"],
                "name": d["name"],
                **({"description": d["description"]} if isinstance(d.get("description"), str) else {}),
                **({"collectionId": d["collection_id"]} if isinstance(d.get("collection_id"), int) else {}),
                **({"archived": d["archived"]} if isinstance(d.get("archived"), bool) else {}),
                **({"enableEmbedding": d["enable_embedding"]} if isinstance(d.get("enable_embedding"), bool) else {}),
            }
            for d in raw
            if isinstance(d.get("id"), int) and isinstance(d.get("name"), str)
        ]
        return MetabaseDashboardListOutput(
            status="ready",
            dashboards=dashboards,
            message="Dashboards fetched from Metabase.",
        )
    except Exception as exc:
        return MetabaseDashboardListOutput(
            status="setup_required",
            dashboards=[],
            message=str(exc),
        )


async def run_get_dashboard(
    dashboard_id: int,
    filters: dict | None,
    config: MetabaseConfig,
) -> MetabaseDashboardOutput:
    try:
        dashboard = await _metabase_request(f"/api/dashboard/{dashboard_id}", config)
        title = dashboard.get("name") if isinstance(dashboard.get("name"), str) else f"Dashboard {dashboard_id}"
        description = dashboard.get("description") if isinstance(dashboard.get("description"), str) else None

        if dashboard.get("enable_embedding") is False:
            return MetabaseDashboardOutput(
                dashboard_id=dashboard_id,
                title=title,
                description=description,
                status="setup_required",
                message="Embedding is disabled for this dashboard. In Metabase, open Share > Embed and publish guest embedding.",
            )

        url = _generate_embed_url(dashboard_id, filters, config)
        if not url:
            return MetabaseDashboardOutput(
                dashboard_id=dashboard_id,
                title=title,
                description=description,
                status="setup_required",
                message="Abra Configurações > Conectores para definir a URL, API key e embed secret key do Metabase.",
            )

        return MetabaseDashboardOutput(
            dashboard_id=dashboard_id,
            title=title,
            description=description,
            url=url,
            status="ready",
            message=f'Dashboard "{title}" ready for viewing.',
        )
    except Exception as exc:
        return MetabaseDashboardOutput(
            dashboard_id=dashboard_id,
            title=f"Dashboard {dashboard_id}",
            status="setup_required",
            message=str(exc),
        )


async def run_list_cards(config: MetabaseConfig) -> MetabaseCardListOutput:
    try:
        response = await _metabase_request("/api/card", config, query={"f": "all"})
        raw = _extract_array(response)
        cards = [
            {
                "id": c["id"],
                "name": c["name"],
                **({"description": c["description"]} if isinstance(c.get("description"), str) else {}),
                **({"display": c["display"]} if isinstance(c.get("display"), str) else {}),
                **({"collectionId": c["collection_id"]} if c.get("collection_id") is not None else {}),
                **({"dashboardId": c["dashboard_id"]} if isinstance(c.get("dashboard_id"), int) else {}),
                **({"archived": c["archived"]} if isinstance(c.get("archived"), bool) else {}),
                **({"enableEmbedding": c["enable_embedding"]} if isinstance(c.get("enable_embedding"), bool) else {}),
            }
            for c in raw
            if isinstance(c.get("id"), int) and isinstance(c.get("name"), str)
        ]
        return MetabaseCardListOutput(
            status="ready",
            cards=cards,
            message="Cards fetched from Metabase.",
        )
    except Exception as exc:
        return MetabaseCardListOutput(
            status="setup_required",
            cards=[],
            message=str(exc),
        )


async def run_get_card(card_id: int, config: MetabaseConfig) -> MetabaseCardOutput:
    try:
        card = await _metabase_request(f"/api/card/{card_id}", config, query={"legacy-mbql": "true"})
        return MetabaseCardOutput(
            card_id=card_id,
            card=card,
            status="ready",
            message=f"Card {card_id} loaded.",
        )
    except Exception as exc:
        return MetabaseCardOutput(
            card_id=card_id,
            status="setup_required",
            message=str(exc),
        )


async def run_list_databases(config: MetabaseConfig) -> MetabaseDatabaseListOutput:
    try:
        response = await _metabase_request("/api/database", config)
        raw = _extract_array(response)
        databases = [
            {
                "id": db["id"],
                "name": db["name"],
                **({"engine": db["engine"]} if isinstance(db.get("engine"), str) else {}),
                **({"isSample": db["is_sample"]} if isinstance(db.get("is_sample"), bool) else {}),
            }
            for db in raw
            if isinstance(db.get("id"), int) and isinstance(db.get("name"), str)
        ]
        return MetabaseDatabaseListOutput(
            status="ready",
            databases=databases,
            message="Databases fetched from Metabase.",
        )
    except Exception as exc:
        return MetabaseDatabaseListOutput(
            status="setup_required",
            databases=[],
            message=f"{str(exc)} If dashboard/card access works but database listing fails, the API key group likely lacks database view or query permission.",
        )


async def run_preview_query(
    database_id: int,
    sql: str,
    config: MetabaseConfig,
) -> MetabaseQueryPreviewOutput:
    try:
        body = {
            "database": database_id,
            "type": "native",
            "native": {"query": sql},
            "parameters": [],
        }
        result = await _metabase_request("/api/dataset", config, method="POST", body=body)
        rows = _extract_dataset_rows(result)
        return MetabaseQueryPreviewOutput(
            status="ready",
            rows=rows,
            result=result if isinstance(result, dict) else None,
            message=f"Query executed. {len(rows)} row(s) returned." if rows else "Query executed. No rows returned.",
        )
    except Exception as exc:
        return MetabaseQueryPreviewOutput(
            status="setup_required",
            message=str(exc),
        )
