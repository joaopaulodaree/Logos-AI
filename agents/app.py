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
from chat.contracts import ChatAgentRunRequest
from image_search.contracts import ImageSearchRunRequest, ImageSearchRunResponse
from image_search.service import run_image_search_agent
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
                    "provider": "brave",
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


@app.post("/agents/coordinator/run")
async def run_coordinator_endpoint(request: CoordinatorRunRequest) -> dict:
    try:
        return await run_coordinator(request)
    except Exception:
        logger.exception("coordinator_run_unhandled_exception request_id=%s", request.request_id)
        return {"success": False, "message": "Coordinator service temporarily unavailable."}


@app.post("/agents/chat/run")
async def run_chat(request: ChatAgentRunRequest) -> StreamingResponse:
    return StreamingResponse(
        stream_chat_reply(request),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )
