from __future__ import annotations

import base64
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from agent_framework import Agent, FunctionTool

from plot_service.contracts import PlotError, PlotRunRequest, PlotRunResponse
from plot_service.data_loader import LoadedDataset, PlotDataError, load_dataframe
from plot_service.plot_planner import PlotPlanningError, plan_plot
from plot_service.plot_renderer import render_plot


PlotRunner = Callable[[PlotRunRequest, str], PlotRunResponse | Awaitable[PlotRunResponse]]


@dataclass
class PlotAgentComposition:
    coordinator: Agent[Any]
    plot_agent: Agent[Any]
    plot_agent_tool: FunctionTool
    plot_runner: PlotRunner
    last_task_context: str | None = None
    task_contexts: list[str] = field(default_factory=list)


class _UnavailableChatClient:
    async def get_response(self, *args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("Model client is not configured for plot agent service.")


def create_plot_agent_composition(
    client: Any | None = None,
    plot_runner: PlotRunner | None = None,
) -> PlotAgentComposition:
    chat_client = client or _UnavailableChatClient()
    plot_agent = Agent[Any](
        client=chat_client,
        name="plot_agent",
        instructions=(
            "You are PlotAgent. Infer a safe structured plot plan from bounded task context. "
            "Never execute arbitrary user code. Return only plot decisions."
        ),
    )

    # agent-framework 1.3.0 exposes Agent.as_tool(); earlier public examples mention
    # ChatAgent/top-level as_tool names, but those are not present in this installed package.
    plot_agent_tool = plot_agent.as_tool(
        name="plot_agent",
        description="Specialist agent for producing one static data visualization plan.",
        arg_name="task",
        arg_description="Bounded chart task context with prompt and attachment summaries.",
    )

    coordinator = Agent[Any](
        client=chat_client,
        name="plot_coordinator",
        instructions=(
            "You are the plot coordinator. Delegate plot planning to PlotAgent as a tool "
            "and return control with a structured response."
        ),
        tools=[plot_agent_tool],
    )

    return PlotAgentComposition(
        coordinator=coordinator,
        plot_agent=plot_agent,
        plot_agent_tool=plot_agent_tool,
        plot_runner=plot_runner or _run_deterministic_plot_task,
    )


async def run_plot_request(
    request: PlotRunRequest,
    composition: PlotAgentComposition | None = None,
) -> PlotRunResponse:
    active_composition = composition or create_plot_agent_composition()
    task_context = build_bounded_task_context(request)
    active_composition.last_task_context = task_context
    active_composition.task_contexts.append(task_context)

    try:
        result = active_composition.plot_runner(request, task_context)
        if hasattr(result, "__await__"):
            return await result  # type: ignore[misc]
        return result
    except (PlotDataError, PlotPlanningError) as error:
        return _error_response(request, error.error)
    except Exception as error:
        return _error_response(
            request,
            PlotError(
                code="PLOT_FAILED",
                cause=f"Plot generation failed for request {request.request_id}: {error}",
                recoverable=True,
                clarificationPrompt="Tente um grafico mais simples ou indique colunas especificas.",
            ),
        )


def build_bounded_task_context(request: PlotRunRequest) -> str:
    prompt = _clip(request.prompt, 4_000)
    attachment_lines = []
    for attachment in request.attachments[:10]:
        status = attachment.processing_status
        text_bytes = len((attachment.extracted_text or "").encode("utf-8"))
        attachment_lines.append(
            f"- id={attachment.id}; name={attachment.name}; status={status}; textBytes={text_bytes}"
        )

    attachments = "\n".join(attachment_lines) if attachment_lines else "- none"
    return (
        f"request_id: {request.request_id}\n"
        f"ai_provider: {request.ai_provider or 'default'}\n"
        f"locale: {request.locale}\n"
        f"prompt:\n{prompt}\n\n"
        f"attachments:\n{attachments}\n\n"
        f"limits: maxRows={request.limits.max_rows}; maxPngBytes={request.limits.max_png_bytes}"
    )


def _run_deterministic_plot_task(request: PlotRunRequest, task_context: str) -> PlotRunResponse:
    del task_context
    loaded = load_dataframe(request)
    spec = plan_plot(loaded, request)
    title = _title_for_spec(spec.x, spec.y)
    rendered = render_plot(
        loaded.dataframe,
        spec,
        title=title,
        max_png_bytes=request.limits.max_png_bytes,
    )

    return PlotRunResponse(
        status="ready",
        message="Grafico gerado.",
        title=title,
        png_base64=base64.b64encode(rendered.png).decode("ascii"),
        mime_type="image/png",
        width=rendered.width,
        height=rendered.height,
        size_bytes=rendered.size_bytes,
        plot=spec,
        dataset=_dataset_summary(loaded),
    )


def _dataset_summary(loaded: LoadedDataset) -> dict[str, Any]:
    return {
        "sourceType": loaded.source_type,
        "attachmentId": loaded.attachment_id,
        "attachmentName": loaded.attachment_name,
        "rowCount": len(loaded.dataframe.index),
        "columnCount": len(loaded.dataframe.columns),
    }


def _error_response(request: PlotRunRequest, error: PlotError) -> PlotRunResponse:
    return PlotRunResponse(
        status="error",
        message=_message_for_error(error, request.locale),
        error=error,
    )


def _message_for_error(error: PlotError, locale: str) -> str:
    if locale.casefold().startswith("pt"):
        return error.clarification_prompt or "Nao foi possivel gerar o grafico."
    return error.clarification_prompt or "Could not generate the plot."


def _title_for_spec(x: str | None, y: str | None) -> str:
    if x and y:
        return f"{y} por {x}"
    if y:
        return f"Distribuicao de {y}"
    return "Grafico gerado"


def _clip(value: str, max_chars: int) -> str:
    if len(value) <= max_chars:
        return value
    return f"{value[:max_chars]}...[truncated]"
