from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ChartType = Literal["bar", "line", "scatter", "pie", "donut", "histogram"]
SourceType = Literal["message_text", "attachment", "conversation_context"]
ErrorCode = Literal[
    "NO_DATA",
    "AMBIGUOUS_DATA",
    "UNSUPPORTED_DATA",
    "PLOT_FAILED",
    "AGENT_UNAVAILABLE",
    "VALIDATION_FAILED",
]
MessageRole = Literal["system", "user", "assistant", "tool"]
ProcessingStatus = Literal["ready", "error", "unsupported"]


class AliasedModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class AgentMessage(AliasedModel):
    id: str | None = None
    role: MessageRole
    content: str | list


class PlotAttachmentContext(AliasedModel):
    id: str
    name: str
    mime_type: str = Field(alias="mimeType")
    size_bytes: int = Field(alias="sizeBytes", ge=0)
    extracted_text: str | None = Field(default=None, alias="extractedText")
    processing_status: ProcessingStatus = Field(alias="processingStatus")
    processing_error: str | None = Field(default=None, alias="processingError")


class PlotLimits(AliasedModel):
    max_input_bytes: int = Field(alias="maxInputBytes", gt=0)
    max_rows: int = Field(alias="maxRows", gt=0)
    max_png_bytes: int = Field(alias="maxPngBytes", gt=0)


class PlotSpec(AliasedModel):
    chart_type: ChartType = Field(alias="chartType")
    x: str | None = None
    y: str | None = None
    series: list[str] | None = None
    rationale: str | None = None


class DatasetSummary(AliasedModel):
    source_type: SourceType = Field(alias="sourceType")
    attachment_id: str | None = Field(default=None, alias="attachmentId")
    attachment_name: str | None = Field(default=None, alias="attachmentName")
    row_count: int | None = Field(default=None, alias="rowCount", ge=0)
    column_count: int | None = Field(default=None, alias="columnCount", ge=0)


class PlotError(AliasedModel):
    code: ErrorCode
    cause: str
    recoverable: bool
    clarification_prompt: str | None = Field(default=None, alias="clarificationPrompt")


class PlotRunRequest(AliasedModel):
    request_id: str
    chat_id: str
    user_id: str
    ai_provider: str | None = None
    locale: str = "pt-BR"
    prompt: str
    conversation_context: list[AgentMessage] = Field(default_factory=list)
    attachments: list[PlotAttachmentContext] = Field(default_factory=list)
    limits: PlotLimits


class PlotRunResponse(AliasedModel):
    status: Literal["ready", "error"]
    message: str
    title: str | None = None
    png_base64: str | None = None
    mime_type: Literal["image/png"] | None = None
    width: int | None = Field(default=None, gt=0)
    height: int | None = Field(default=None, gt=0)
    size_bytes: int | None = Field(default=None, gt=0)
    plot: PlotSpec | None = None
    dataset: DatasetSummary | None = None
    error: PlotError | None = None

    @model_validator(mode="after")
    def validate_status_payload(self) -> "PlotRunResponse":
        if self.status == "ready":
            missing = [
                field
                for field in (
                    "title",
                    "png_base64",
                    "mime_type",
                    "width",
                    "height",
                    "size_bytes",
                    "plot",
                )
                if getattr(self, field) is None
            ]
            if missing:
                raise ValueError(f"ready response missing required fields: {', '.join(missing)}")
            if self.error is not None:
                raise ValueError("ready response must not include error")

        if self.status == "error" and self.error is None:
            raise ValueError("error response requires error")

        return self
