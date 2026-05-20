from __future__ import annotations

import base64
import json
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

import pandas as pd
from agent_framework import Agent, FunctionTool
from agent_framework.openai import OpenAIChatClient

from shared.ai_provider_config import UserAiConfigOverride, try_get_ai_provider_config_with_override
from plot.contracts import PlotError, PlotRunRequest, PlotRunResponse, PlotSpec
from plot.data_loader import LoadedDataset, PlotDataError, load_dataframe
from plot.planner import PlotPlanningError, plan_plot
from plot.renderer import render_plot


PlotRunner = Callable[[PlotRunRequest, str], PlotRunResponse | Awaitable[PlotRunResponse]]


@dataclass
class PlotAgentComposition:
    coordinator: Agent[Any]
    plot_agent: Agent[Any]
    plot_agent_tool: FunctionTool
    plot_runner: PlotRunner
    last_task_context: str | None = None
    task_contexts: list[str] = field(default_factory=list)


def _make_openai_client(
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> OpenAIChatClient | None:
    config = try_get_ai_provider_config_with_override(preferred_provider, override)
    if config is None:
        return None
    return OpenAIChatClient(
        model=config.model,
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )


class _UnavailableChatClient:
    async def get_response(self, *args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("Model client is not configured for plot agent service.")


def _strip_accents(s: str) -> str:
    normalized = unicodedata.normalize("NFKD", s.casefold())
    return "".join(c for c in normalized if not unicodedata.combining(c))


def _sanitize_json(raw: str) -> str:
    trimmed = raw.strip()
    if trimmed.startswith("```"):
        m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", trimmed, re.IGNORECASE)
        if m:
            return m.group(1).strip()
    m = re.search(r"\{[\s\S]*\}", trimmed)
    if m:
        return m.group(0)
    return trimmed


def _make_llm_runner(plot_agent: Agent[Any]) -> PlotRunner:
    async def _run_llm_plot_task(request: PlotRunRequest, task_context: str) -> PlotRunResponse:
        loaded = load_dataframe(request)
        dataframe = loaded.dataframe
        columns = [str(c) for c in dataframe.columns]
        numeric_cols = [c for c in columns if pd.api.types.is_numeric_dtype(dataframe[c])]

        column_info = (
            f"Columns available: {', '.join(columns)}\n"
            f"Numeric columns: {', '.join(numeric_cols) or 'none'}"
        )
        enriched_context = (
            f"{task_context}\n\n"
            f"{column_info}\n\n"
            "Return a JSON PlotSpec with exactly these fields:\n"
            '  "chartType": one of bar|line|scatter|pie|donut|histogram\n'
            '  "x": column name for the x-axis, or null for histogram\n'
            '  "y": the PRIMARY y-axis column name as a single string — NEVER a list\n'
            '  "series": list of ALL y-axis column names to plot (one entry per line/bar-group/scatter-set).\n'
            "           For multi-series charts include every y column here. y must equal series[0].\n"
            "           For single-series charts, series has exactly one element.\n"
            '  "rationale": short explanation\n'
            "CRITICAL: Use the EXACT column names from the list above. "
            "Never add, remove, or change accents or special characters in column names.\n"
            "Return ONLY the JSON object, no other text."
        )

        response = await plot_agent.run(enriched_context)
        raw_text = (response.text or "").strip()

        if not raw_text:
            raise PlotPlanningError(
                PlotError(
                    code="PLOT_FAILED",
                    cause="LLM did not return a PlotSpec.",
                    recoverable=True,
                    clarificationPrompt="Tente reformular o pedido de grafico.",
                )
            )

        try:
            spec_data = json.loads(_sanitize_json(raw_text))
            spec = PlotSpec.model_validate(spec_data)
        except Exception as exc:
            raise PlotPlanningError(
                PlotError(
                    code="PLOT_FAILED",
                    cause=f"LLM returned an invalid PlotSpec: {exc}",
                    recoverable=True,
                    clarificationPrompt="Tente especificar o tipo de grafico e as colunas explicitamente.",
                )
            ) from exc

        # Normalizar nomes de coluna: strip acentos e caixa para tolerar divergências da LLM
        columns_lookup = {_strip_accents(c): c for c in columns}
        if spec.x:
            actual_x = columns_lookup.get(_strip_accents(spec.x))
            if actual_x is None:
                raise PlotPlanningError(
                    PlotError(
                        code="UNSUPPORTED_DATA",
                        cause=f"Column '{spec.x}' not found in dataset.",
                        recoverable=False,
                        clarificationPrompt=f"Coluna '{spec.x}' nao encontrada. Disponiveis: {', '.join(columns)}.",
                    )
                )
            spec = spec.model_copy(update={"x": actual_x})
        if spec.y:
            actual_y = columns_lookup.get(_strip_accents(spec.y))
            if actual_y is None:
                raise PlotPlanningError(
                    PlotError(
                        code="UNSUPPORTED_DATA",
                        cause=f"Column '{spec.y}' not found in dataset.",
                        recoverable=False,
                        clarificationPrompt=f"Coluna '{spec.y}' nao encontrada. Disponiveis: {', '.join(columns)}.",
                    )
                )
            spec = spec.model_copy(update={"y": actual_y})

        if spec.series:
            resolved_series = []
            for s in spec.series:
                actual_s = columns_lookup.get(_strip_accents(s))
                if actual_s is None:
                    raise PlotPlanningError(
                        PlotError(
                            code="UNSUPPORTED_DATA",
                            cause=f"Column '{s}' not found in dataset.",
                            recoverable=False,
                            clarificationPrompt=f"Coluna '{s}' nao encontrada. Disponiveis: {', '.join(columns)}.",
                        )
                    )
                resolved_series.append(actual_s)
            spec = spec.model_copy(update={"series": resolved_series})
        elif spec.y:
            spec = spec.model_copy(update={"series": [spec.y]})

        if spec.series and spec.y != spec.series[0]:
            spec = spec.model_copy(update={"y": spec.series[0]})

        print(f"[PLOT] spec resolved: chartType={spec.chart_type} x={spec.x} y={spec.y} series={spec.series} columns={columns}", flush=True)
        title = _title_for_spec(spec.x, spec.y)
        rendered = render_plot(
            dataframe,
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

    return _run_llm_plot_task


def create_plot_agent_composition(
    client: Any | None = None,
    plot_runner: PlotRunner | None = None,
    preferred_provider: str | None = None,
    override: UserAiConfigOverride | None = None,
) -> PlotAgentComposition:
    auto_client = _make_openai_client(preferred_provider, override) if client is None else None
    chat_client = client or auto_client or _UnavailableChatClient()

    plot_agent = Agent[Any](
        client=chat_client,
        name="plot_agent",
        instructions=(
            "You are PlotAgent. Infer a safe structured plot plan from bounded task context. "
            "Never execute arbitrary user code. Return only plot decisions as JSON."
        ),
    )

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

    if plot_runner is None:
        effective_runner: PlotRunner = (
            _make_llm_runner(plot_agent)
            if auto_client is not None or (client is not None and not isinstance(client, _UnavailableChatClient))
            else _run_deterministic_plot_task
        )
    else:
        effective_runner = plot_runner

    return PlotAgentComposition(
        coordinator=coordinator,
        plot_agent=plot_agent,
        plot_agent_tool=plot_agent_tool,
        plot_runner=effective_runner,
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
        print(
            f"[PLOT] error: code={error.error.code} recoverable={error.error.recoverable}"
            f" cause={error.error.cause}",
            flush=True,
        )
        return _error_response(request, error.error)
    except Exception as error:
        print(f"[PLOT] unhandled error: {type(error).__name__}: {error}", flush=True)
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
