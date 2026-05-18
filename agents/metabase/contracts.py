from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from plot.contracts import AliasedModel


class MetabaseConfig(AliasedModel):
    site_url: str | None = Field(default=None, alias="siteUrl")
    api_key: str | None = Field(default=None, alias="apiKey")
    secret_key: str | None = Field(default=None, alias="secretKey")


class MetabaseSearchOutput(AliasedModel):
    kind: Literal["metabase_search"] = "metabase_search"
    status: Literal["ready", "setup_required"]
    results: list[dict[str, Any]]
    message: str


class MetabaseDashboardListOutput(AliasedModel):
    kind: Literal["metabase_dashboard_list"] = "metabase_dashboard_list"
    status: Literal["ready", "setup_required"]
    dashboards: list[dict[str, Any]]
    message: str


class MetabaseDashboardOutput(AliasedModel):
    kind: Literal["metabase_dashboard"] = "metabase_dashboard"
    status: Literal["ready", "setup_required"]
    dashboard_id: int = Field(alias="dashboardId")
    title: str
    description: str | None = None
    url: str | None = None
    height: int = 560
    message: str


class MetabaseCardListOutput(AliasedModel):
    kind: Literal["metabase_card_list"] = "metabase_card_list"
    status: Literal["ready", "setup_required"]
    cards: list[dict[str, Any]]
    message: str


class MetabaseCardOutput(AliasedModel):
    kind: Literal["metabase_card"] = "metabase_card"
    status: Literal["ready", "setup_required"]
    card_id: int = Field(alias="cardId")
    card: dict[str, Any] | None = None
    message: str


class MetabaseDatabaseListOutput(AliasedModel):
    kind: Literal["metabase_database_list"] = "metabase_database_list"
    status: Literal["ready", "setup_required"]
    databases: list[dict[str, Any]]
    message: str


class MetabaseQueryPreviewOutput(AliasedModel):
    kind: Literal["metabase_query_preview"] = "metabase_query_preview"
    status: Literal["ready", "setup_required"]
    rows: list[dict[str, Any]] | None = None
    result: dict[str, Any] | None = None
    message: str


MetabaseTool = Literal[
    "search_metabase",
    "list_databases",
    "list_dashboards",
    "list_cards",
    "get_dashboard",
    "get_card",
    "preview_metabase_query",
]


class MetabaseRunRequest(AliasedModel):
    tool: MetabaseTool
    tool_params: dict[str, Any] = Field(default_factory=dict, alias="toolParams")
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")


class MetabaseRunResponse(AliasedModel):
    tool: MetabaseTool
    output: Any
    success: bool
    message: str
