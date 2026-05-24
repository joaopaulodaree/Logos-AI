from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import Field

from coordinator.contracts import CoordinatorAiConfig, CoordinatorAttachment
from metabase.contracts import MetabaseConfig
from plot.contracts import AliasedModel


class AgUiEventType(str, Enum):
    RUN_STARTED = "RUN_STARTED"
    TEXT_MESSAGE_START = "TEXT_MESSAGE_START"
    TEXT_MESSAGE_CONTENT = "TEXT_MESSAGE_CONTENT"
    TEXT_MESSAGE_END = "TEXT_MESSAGE_END"
    TOOL_CALL_START = "TOOL_CALL_START"
    TOOL_CALL_ARGS = "TOOL_CALL_ARGS"
    TOOL_CALL_END = "TOOL_CALL_END"
    TOOL_CALL_RESULT = "TOOL_CALL_RESULT"
    RUN_FINISHED = "RUN_FINISHED"
    RUN_ERROR = "RUN_ERROR"


class ProjectSource(AliasedModel):
    id: str
    name: str
    mime_type: str = Field(alias="mimeType")
    extracted_text: str | None = Field(default=None, alias="extractedText")
    base64_content: str | None = Field(default=None, alias="base64Content")


class ChatEnrichedMessage(AliasedModel):
    id: str | None = None
    role: Literal["system", "user", "assistant", "tool"]
    content: str | list
    attachments: list[CoordinatorAttachment] = Field(default_factory=list)


class PlanningStep(AliasedModel):
    id: str
    title: str
    description: str
    enabled: bool = True


class ClassifyIntentRequest(AliasedModel):
    message: str
    locale: str = "pt-BR"
    ai_provider: str | None = Field(default=None, alias="aiProvider")


class ClassifyIntentResponse(AliasedModel):
    is_planning: bool = Field(alias="isPlanning")
    steps: list[PlanningStep] = Field(default_factory=list)


class ChatContext(AliasedModel):
    chat_id: str = Field(alias="chatId")
    user_id: str = Field(alias="userId")
    locale: str = "pt-BR"
    project_context: str | None = Field(default=None, alias="projectContext")
    user_instructions: str | None = Field(default=None, alias="userInstructions")
    planning_context: str | None = Field(default=None, alias="planningContext")
    enable_web_search: bool = Field(default=False, alias="enableWebSearch")
    tavily_api_key: str | None = Field(default=None, alias="tavilyApiKey")
    metabase_config: MetabaseConfig | None = Field(default=None, alias="metabaseConfig")
    messages: list[ChatEnrichedMessage] = Field(default_factory=list)
    project_sources: list[ProjectSource] = Field(default_factory=list, alias="projectSources")


class ChatAgentRunRequest(AliasedModel):
    request_id: str = Field(alias="requestId")
    thread_id: str = Field(alias="threadId")
    run_id: str = Field(alias="runId")
    context: ChatContext
    ai_provider: str | None = Field(default=None, alias="aiProvider")
    ai_config: CoordinatorAiConfig | None = Field(default=None, alias="aiConfig")
