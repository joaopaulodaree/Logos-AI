import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from metabase.contracts import MetabaseConfig
from metabase.service import (
    _generate_embed_url,
    _sign_jwt,
    run_metabase_search,
    run_list_dashboards,
    run_get_dashboard,
    run_list_cards,
    run_get_card,
    run_list_databases,
    run_preview_query,
)


VALID_CONFIG = MetabaseConfig(
    site_url="https://metabase.example.com",
    api_key="mb_key_123",
    secret_key="super_secret",
)

EMPTY_CONFIG = MetabaseConfig()


def _mock_response(data, status_code=200):
    import json as _json
    mock = MagicMock()
    mock.is_success = status_code < 400
    mock.status_code = status_code
    mock.text = _json.dumps(data)
    return mock


# --- embed URL ---

def test_generate_embed_url_returns_url():
    url = _generate_embed_url(42, None, VALID_CONFIG)
    assert url is not None
    assert "embed/dashboard" in url
    assert url.startswith("https://metabase.example.com")


def test_generate_embed_url_no_secret_returns_none():
    config = MetabaseConfig(site_url="https://mb.io", api_key="k")
    assert _generate_embed_url(1, None, config) is None


def test_generate_embed_url_no_site_url_returns_none():
    assert _generate_embed_url(1, None, EMPTY_CONFIG) is None


def test_sign_jwt_three_parts():
    token = _sign_jwt({"exp": 9999}, "secret")
    parts = token.split(".")
    assert len(parts) == 3


# --- search ---

@pytest.mark.anyio
async def test_run_metabase_search_success():
    results_data = [{"id": 1, "name": "Revenue Dashboard"}]
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = results_data
        out = await run_metabase_search("revenue", VALID_CONFIG)
    assert out.status == "ready"
    assert len(out.results) == 1


@pytest.mark.anyio
async def test_run_metabase_search_missing_config():
    out = await run_metabase_search("revenue", EMPTY_CONFIG)
    assert out.status == "setup_required"
    assert "siteUrl" in out.message or "Metabase" in out.message


# --- list_dashboards ---

@pytest.mark.anyio
async def test_run_list_dashboards_success():
    raw = [{"id": 1, "name": "Sales", "archived": False}]
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = raw
        out = await run_list_dashboards(VALID_CONFIG)
    assert out.status == "ready"
    assert out.dashboards[0]["id"] == 1


@pytest.mark.anyio
async def test_run_list_dashboards_missing_config():
    out = await run_list_dashboards(EMPTY_CONFIG)
    assert out.status == "setup_required"


# --- get_dashboard ---

@pytest.mark.anyio
async def test_run_get_dashboard_embedding_disabled():
    dashboard_data = {"id": 5, "name": "Q1", "enable_embedding": False}
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = dashboard_data
        out = await run_get_dashboard(5, None, VALID_CONFIG)
    assert out.status == "setup_required"
    assert "Embedding is disabled" in out.message


@pytest.mark.anyio
async def test_run_get_dashboard_success():
    dashboard_data = {"id": 5, "name": "Q1", "enable_embedding": True}
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = dashboard_data
        out = await run_get_dashboard(5, None, VALID_CONFIG)
    assert out.status == "ready"
    assert out.url is not None
    assert "embed/dashboard" in out.url


@pytest.mark.anyio
async def test_run_get_dashboard_no_secret_key():
    config = MetabaseConfig(site_url="https://mb.io", api_key="k")
    dashboard_data = {"id": 5, "name": "Q1", "enable_embedding": True}
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = dashboard_data
        out = await run_get_dashboard(5, None, config)
    assert out.status == "setup_required"
    assert out.url is None


# --- list_cards ---

@pytest.mark.anyio
async def test_run_list_cards_success():
    raw = [{"id": 10, "name": "Revenue Card", "display": "bar"}]
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = raw
        out = await run_list_cards(VALID_CONFIG)
    assert out.status == "ready"
    assert out.cards[0]["id"] == 10


# --- get_card ---

@pytest.mark.anyio
async def test_run_get_card_success():
    card_data = {"id": 7, "name": "Orders", "display": "table"}
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = card_data
        out = await run_get_card(7, VALID_CONFIG)
    assert out.status == "ready"
    assert out.card_id == 7
    assert out.card == card_data


# --- list_databases ---

@pytest.mark.anyio
async def test_run_list_databases_success():
    raw = [{"id": 2, "name": "Production DB", "engine": "postgres", "is_sample": False}]
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = raw
        out = await run_list_databases(VALID_CONFIG)
    assert out.status == "ready"
    assert out.databases[0]["name"] == "Production DB"


# --- preview_query ---

@pytest.mark.anyio
async def test_run_preview_query_success():
    result = {"data": {"rows": [{"revenue": 1000}, {"revenue": 2000}]}}
    with patch("metabase.service._metabase_request", new_callable=AsyncMock) as mock_req:
        mock_req.return_value = result
        out = await run_preview_query(2, "SELECT revenue FROM orders", VALID_CONFIG)
    assert out.status == "ready"
    assert out.rows is not None
    assert len(out.rows) == 2


@pytest.mark.anyio
async def test_run_preview_query_missing_config():
    out = await run_preview_query(1, "SELECT 1", EMPTY_CONFIG)
    assert out.status == "setup_required"
