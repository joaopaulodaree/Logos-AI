from __future__ import annotations

import logging
import time
from pathlib import Path

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv

from browser.contracts import BrowserRunRequest, BrowserRunResponse
from browser.service import run_browser_operation
from coordinator.agent import run_coordinator
from coordinator.contracts import CoordinatorRunRequest, CoordinatorRunResponse
from chat.agent import stream_chat_reply
from chat.contracts import ChatAgentRunRequest, ClassifyIntentRequest, ClassifyIntentResponse
from chat.intent_classifier import classify_planning_intent
from image_search.contracts import ImageSearchRunRequest, ImageSearchRunResponse
from image_search.service import run_image_search_agent
from plot_analysis.contracts import PlotAnalysisRunRequest, PlotAnalysisRunResponse, PlotAnalysisOutput
from plot_analysis.service import run_plot_analysis_agent
from stock_chart_analysis.contracts import StockChartRunRequest, StockChartRunResponse, StockChartOutput
from stock_chart_analysis.service import run_stock_chart_analysis_agent
from spreadsheet_analysis.contracts import SpreadsheetAnalysisRunRequest, SpreadsheetAnalysisRunResponse
from spreadsheet_analysis.service import run_spreadsheet_analysis_agent
from metabase.contracts import MetabaseRunRequest, MetabaseRunResponse, MetabaseConfig
from metabase.service import (
    run_metabase_search,
    run_list_dashboards,
    run_get_dashboard,
    run_list_cards,
    run_get_card,
    run_list_databases,
    run_preview_query,
)
from planning.contracts import PlanningRunRequest, PlanningRunResponse
from planning.service import run_planning_agent
from plot.agent import run_plot_request
from plot.contracts import PlotError, PlotRunRequest, PlotRunResponse
from weather.contracts import WeatherRunRequest, WeatherRunResponse
from weather.service import run_weather_operation
from web.contracts import WebRunRequest
from web.service import run_web_operation

app = FastAPI(title="Logos Agent Service")
logger = logging.getLogger("agents")


def _load_environment() -> None:
    """Load env vars from the most relevant local files without overriding existing values."""
    current_dir = Path(__file__).resolve().parent
    candidate_paths = [
        current_dir / ".env",
        current_dir.parent / ".env",
        current_dir.parent / "backend" / ".env",
    ]
    for env_path in candidate_paths:
        if env_path.exists():
            load_dotenv(dotenv_path=env_path, override=False)


_load_environment()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/agents/plot/run",
    response_model=PlotRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_plot(request: PlotRunRequest) -> PlotRunResponse:
    start = time.perf_counter()
    status = "error"
    error_code: str | None = None

    try:
        response = await run_plot_request(request)
        status = response.status
        error_code = response.error.code if response.error else None
        return response
    except Exception:
        error_code = "PLOT_FAILED"
        logger.exception("plot_run_unhandled_exception request_id=%s", request.request_id)
        return PlotRunResponse(
            status="error",
            message="Nao foi possivel gerar o grafico.",
            error=PlotError(
                code="PLOT_FAILED",
                cause="Unhandled plot service error.",
                recoverable=True,
                clarificationPrompt="Tente novamente ou solicite um grafico mais simples.",
            ),
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info(
            "plot_run request_id=%s status=%s duration_ms=%s error_code=%s",
            request.request_id,
            status,
            duration_ms,
            error_code,
        )


@app.post("/agents/web/run")
async def run_web(request: WebRunRequest) -> dict:
    start = time.perf_counter()
    status = "error"

    try:
        response = await run_web_operation(request.operation, request.input)
        status = "ready" if response.success else "error"
        return {
            "operation": request.operation,
            "output": response.model_dump(by_alias=True, exclude_none=True),
        }
    except RequestValidationError:
        raise
    except Exception as exc:
        logger.exception("web_run_unhandled_exception request_id=%s", request.request_id)
        if request.operation == "search":
            return {
                "operation": request.operation,
                "output": {
                    "success": False,
                    "message": str(exc),
                    "query": request.input.get("query", ""),
                    "provider": "tavily",
                    "results": [],
                },
            }
        return {
            "operation": request.operation,
            "output": {
                "success": False,
                "message": str(exc),
                "url": request.input.get("url", ""),
                "truncated": False,
            },
        }
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info(
            "web_run request_id=%s operation=%s status=%s duration_ms=%s",
            request.request_id,
            request.operation,
            status,
            duration_ms,
        )


@app.post(
    "/agents/image-search/run",
    response_model=ImageSearchRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_image_search(request: ImageSearchRunRequest) -> ImageSearchRunResponse:
    try:
        output = await run_image_search_agent(
            request.input.userQuestion, request.input.hints, request.input.target
        )
        return ImageSearchRunResponse(output=output)
    except Exception:
        logger.exception("image_search_run_unhandled_exception request_id=%s", request.request_id)
        return JSONResponse(
            status_code=500,
            content={"error": "Serviço de busca por imagem temporariamente indisponível."},
        )


@app.post(
    "/agents/plot-analysis/run",
    response_model=PlotAnalysisRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_plot_analysis(request: PlotAnalysisRunRequest) -> PlotAnalysisRunResponse:
    start = time.perf_counter()
    try:
        override = None
        if request.ai_config:
            from shared.ai_provider_config import UserAiConfigOverride
            override = UserAiConfigOverride(
                api_key=request.ai_config.get("apiKey"),
                model=request.ai_config.get("model"),
                base_url=request.ai_config.get("baseUrl"),
            )
        output = await run_plot_analysis_agent(
            request.input.user_question,
            request.input.targets,
            preferred_provider=request.ai_provider,
            override=override,
        )
        return PlotAnalysisRunResponse(output=output)
    except Exception:
        logger.exception("plot_analysis_run_unhandled_exception request_id=%s", request.request_id)
        return PlotAnalysisRunResponse(
            output=PlotAnalysisOutput(
                success=False,
                message="Serviço de análise de gráficos temporariamente indisponível.",
                confidence="low",
            )
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info("plot_analysis_run request_id=%s duration_ms=%s", request.request_id, duration_ms)


@app.post(
    "/agents/browser/run",
    response_model=BrowserRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_browser(request: BrowserRunRequest) -> BrowserRunResponse:
    try:
        output = await run_browser_operation(request.input.url)
        return BrowserRunResponse(output=output)
    except Exception:
        logger.exception("browser_run_unhandled_exception request_id=%s", request.request_id)
        return JSONResponse(
            status_code=500,
            content={"error": "Serviço de browser temporariamente indisponível."},
        )


@app.post(
    "/agents/weather/run",
    response_model=WeatherRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_weather(request: WeatherRunRequest) -> WeatherRunResponse:
    try:
        output = await run_weather_operation(request.input.location)
        return WeatherRunResponse(output=output)
    except ValueError as exc:
        logger.warning("weather_run_location_not_found request_id=%s error=%s", request.request_id, exc)
        return JSONResponse(
            status_code=404,
            content={"error": str(exc)},
        )
    except Exception:
        logger.exception("weather_run_unhandled_exception request_id=%s", request.request_id)
        return JSONResponse(
            status_code=500,
            content={"error": "Serviço de clima temporariamente indisponível."},
        )


@app.post("/agents/metabase/run")
async def run_metabase(request: MetabaseRunRequest) -> dict:
    config = request.metabase_config or MetabaseConfig()
    params = request.tool_params
    try:
        if request.tool == "search_metabase":
            result = await run_metabase_search(params.get("query", ""), config)
        elif request.tool == "list_dashboards":
            result = await run_list_dashboards(config)
        elif request.tool == "list_cards":
            result = await run_list_cards(config)
        elif request.tool == "list_databases":
            result = await run_list_databases(config)
        elif request.tool == "get_dashboard":
            result = await run_get_dashboard(int(params.get("dashboardId", 0)), params.get("filters"), config)
        elif request.tool == "get_card":
            result = await run_get_card(int(params.get("cardId", 0)), config)
        elif request.tool == "preview_metabase_query":
            result = await run_preview_query(int(params.get("databaseId", 0)), params.get("sql", ""), config)
        else:
            return {"tool": request.tool, "output": {}, "success": False, "message": f"Unknown tool: {request.tool}"}
        output = result.model_dump(by_alias=True, exclude_none=True)
        return {"tool": request.tool, "output": output, "success": result.status == "ready", "message": result.message}
    except Exception as exc:
        logger.exception("metabase_run_unhandled_exception tool=%s", request.tool)
        return {"tool": request.tool, "output": {}, "success": False, "message": str(exc)}


@app.post(
    "/agents/stock-chart-analysis/run",
    response_model=StockChartRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_stock_chart_analysis(request: StockChartRunRequest) -> StockChartRunResponse:
    start = time.perf_counter()
    try:
        override = None
        if request.ai_config:
            from shared.ai_provider_config import UserAiConfigOverride
            override = UserAiConfigOverride(
                api_key=request.ai_config.get("apiKey"),
                model=request.ai_config.get("model"),
                base_url=request.ai_config.get("baseUrl"),
            )
        output = await run_stock_chart_analysis_agent(
            request.input.user_question,
            request.input.target,
            preferred_provider=request.ai_provider,
            override=override,
        )
        return StockChartRunResponse(output=output)
    except Exception:
        logger.exception(
            "stock_chart_analysis_run_unhandled_exception request_id=%s", request.request_id
        )
        return StockChartRunResponse(
            output=StockChartOutput(
                success=False,
                message="Serviço de análise de gráficos de mercado temporariamente indisponível.",
                confidence="low",
            )
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info(
            "stock_chart_analysis_run request_id=%s duration_ms=%s",
            request.request_id,
            duration_ms,
        )


@app.post(
    "/agents/spreadsheet-analysis/run",
    response_model=SpreadsheetAnalysisRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_spreadsheet_analysis(request: SpreadsheetAnalysisRunRequest) -> SpreadsheetAnalysisRunResponse:
    start = time.perf_counter()
    try:
        override = None
        if request.ai_config:
            from shared.ai_provider_config import UserAiConfigOverride
            override = UserAiConfigOverride(
                api_key=request.ai_config.get("apiKey"),
                model=request.ai_config.get("model"),
                base_url=request.ai_config.get("baseUrl"),
            )
        output = await run_spreadsheet_analysis_agent(
            user_question=request.input.user_question,
            target=request.input.target,
            preferred_provider=request.ai_provider,
            override=override,
        )
        return SpreadsheetAnalysisRunResponse(output=output)
    except Exception:
        from spreadsheet_analysis.contracts import SpreadsheetAnalysisOutput
        logger.exception(
            "spreadsheet_analysis_run_unhandled_exception request_id=%s", request.request_id
        )
        return SpreadsheetAnalysisRunResponse(
            output=SpreadsheetAnalysisOutput(
                success=False,
                message="Serviço de análise de planilhas temporariamente indisponível.",
                confidence="low",
            )
        )
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info(
            "spreadsheet_analysis_run request_id=%s duration_ms=%s",
            request.request_id,
            duration_ms,
        )


@app.post(
    "/agents/planning/run",
    response_model=PlanningRunResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def run_planning(request: PlanningRunRequest) -> PlanningRunResponse:
    start = time.perf_counter()
    try:
        from shared.ai_provider_config import get_ai_provider_config
        config = get_ai_provider_config(request.ai_provider)
        logger.info(
            "planning_run provider=%s model=%s locale=%s",
            config.provider, config.model, request.locale,
        )
        result = await run_planning_agent(request.user_message, request.locale, config)
        logger.info("planning_run success=%s steps=%d", result.success, len(result.steps))
        return result
    except Exception:
        logger.exception("planning_run_unhandled_exception")
        return PlanningRunResponse(success=False, message="Serviço de planejamento temporariamente indisponível.")
    finally:
        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info("planning_run duration_ms=%s", duration_ms)


@app.post("/agents/coordinator/run")
async def run_coordinator_endpoint(request: CoordinatorRunRequest) -> dict:
    try:
        return await run_coordinator(request)
    except Exception:
        logger.exception("coordinator_run_unhandled_exception request_id=%s", request.request_id)
        return {"success": False, "message": "Coordinator service temporarily unavailable."}


@app.post("/agents/chat/classify-intent", response_model_by_alias=True)
async def classify_intent_endpoint(request: ClassifyIntentRequest) -> ClassifyIntentResponse:
    from openai import AsyncOpenAI
    from shared.ai_provider_config import get_ai_provider_config
    config = get_ai_provider_config(request.ai_provider)
    logger.info(
        "classify_intent provider=%s model=%s locale=%s",
        config.provider, config.model, request.locale,
    )
    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url,
        default_headers=config.default_headers or {},
    )
    result = await classify_planning_intent(request.message, request.locale, client, model=config.model)
    logger.info("classify_intent result is_planning=%s steps=%d", result.is_planning, len(result.steps))
    return result


@app.post("/agents/chat/run")
async def run_chat(request: ChatAgentRunRequest) -> StreamingResponse:
    return StreamingResponse(
        stream_chat_reply(request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
