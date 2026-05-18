import pytest

from metabase.contracts import (
    MetabaseConfig,
    MetabaseSearchOutput,
    MetabaseDashboardListOutput,
    MetabaseDashboardOutput,
    MetabaseCardListOutput,
    MetabaseCardOutput,
    MetabaseDatabaseListOutput,
    MetabaseQueryPreviewOutput,
    MetabaseRunRequest,
)


def test_metabase_config_camel_case_aliases():
    config = MetabaseConfig.model_validate({
        "siteUrl": "https://metabase.example.com",
        "apiKey": "mb_key_123",
        "secretKey": "secret_abc",
    })
    assert config.site_url == "https://metabase.example.com"
    assert config.api_key == "mb_key_123"
    assert config.secret_key == "secret_abc"


def test_metabase_config_empty():
    config = MetabaseConfig()
    assert config.site_url is None
    assert config.api_key is None
    assert config.secret_key is None


def test_metabase_config_serializes_camel_case():
    config = MetabaseConfig(site_url="https://mb.io", api_key="key", secret_key="sec")
    data = config.model_dump(by_alias=True)
    assert data["siteUrl"] == "https://mb.io"
    assert data["apiKey"] == "key"
    assert data["secretKey"] == "sec"


def test_search_output_ready():
    out = MetabaseSearchOutput(
        status="ready",
        results=[{"id": 1, "name": "test"}],
        message="ok",
    )
    assert out.kind == "metabase_search"
    assert out.status == "ready"
    assert len(out.results) == 1


def test_dashboard_output_aliases():
    out = MetabaseDashboardOutput(
        status="ready",
        dashboard_id=42,
        title="Sales",
        message="ok",
    )
    data = out.model_dump(by_alias=True)
    assert data["dashboardId"] == 42
    assert data["kind"] == "metabase_dashboard"


def test_card_output_aliases():
    out = MetabaseCardOutput(status="ready", card_id=7, message="ok")
    data = out.model_dump(by_alias=True)
    assert data["cardId"] == 7


def test_query_preview_output():
    out = MetabaseQueryPreviewOutput(
        status="ready",
        rows=[{"col": "val"}],
        message="1 row",
    )
    assert out.rows == [{"col": "val"}]


def test_run_request_camel_case():
    req = MetabaseRunRequest.model_validate({
        "tool": "search_metabase",
        "toolParams": {"query": "revenue"},
        "metabaseConfig": {"siteUrl": "https://mb.io", "apiKey": "k"},
    })
    assert req.tool == "search_metabase"
    assert req.tool_params == {"query": "revenue"}
    assert req.metabase_config is not None
    assert req.metabase_config.site_url == "https://mb.io"
