from __future__ import annotations

import logging
import time

from fastapi import FastAPI

from plot_service.agents import run_plot_request
from plot_service.contracts import PlotError, PlotRunRequest, PlotRunResponse

app = FastAPI(title="Logos Plot Agent Service")
logger = logging.getLogger("plot_service")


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
