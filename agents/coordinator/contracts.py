from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from metabase.contracts import MetabaseConfig
from plot.contracts import AliasedModel, AgentMessage, ProcessingStatus

CoordinatorTool = Literal[
    "generate_plot",
    "analyze_plot",
    "analyze_stock_chart",
    "analyze_spreadsheet",
    "web_search",
    "web_extract",
    "image_search",
    "get_weather",
    "open_browser",
    "search_metabase",
    "list_databases",
    "list_dashboards",
    "list_cards",
    "get_dashboard",
    "get_card",
    "preview_metabase_query",
    "create_plan",
    "analyze_pdf",
]


class CoordinatorAiConfig(AliasedModel):
    api_key: str | None = Field(default=None, alias="apiKey")
    model: str | None = None
    base_url: str | None = Field(default=None, alias="baseUrl")


class CoordinatorAttachment(AliasedModel):
    # same fields as PlotAttachmentContext but imported standalone
    id: str
    name: str
    mime_type: str = Field(alias="mimeType")
    size_bytes: int = Field(alias="sizeBytes", ge=0)
    extracted_text: str | None = Field(default=None, alias="extractedText")
    processing_status: ProcessingStatus = Field(alias="processingStatus")
    processing_error: str | None = Field(default=None, alias="processingError")


class CoordinatorContext(AliasedModel):
    chat_id: str = Field(alias="chatId")
    user_id: str = Field(alias="userId")
    locale: str = "pt-BR"
    messages: list[AgentMessage] = Field(default_factory=list)
    attachments: list[CoordinatorAttachment] = Field(default_factory=list)
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")
    tavily_api_key: str | None = Field(default=None, alias="tavilyApiKey")


class CoordinatorRunRequest(AliasedModel):
    request_id: str = Field(alias="requestId")
    tool: CoordinatorTool
    user_message: str = Field(alias="userMessage", max_length=4000)
    context: CoordinatorContext
    ai_provider: str | None = Field(default=None, alias="aiProvider")
    ai_config: CoordinatorAiConfig | None = Field(default=None, alias="aiConfig")
    tool_params: dict[str, Any] | None = Field(default=None, alias="toolParams")


class CoordinatorRunResponse(AliasedModel):
    tool: CoordinatorTool
    output: Any
    success: bool
    message: str
