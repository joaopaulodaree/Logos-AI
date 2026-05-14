import pytest
from pydantic import ValidationError

from plot_service.contracts import (
    PlotError,
    PlotRunRequest,
    PlotRunResponse,
)


def test_plot_run_request_accepts_backend_envelope() -> None:
    request = PlotRunRequest.model_validate(
        {
            "request_id": "req-1",
            "chat_id": "chat-1",
            "user_id": "user-1",
            "prompt": "gere um grafico",
            "conversation_context": [
                {
                    "id": "msg-1",
                    "role": "user",
                    "content": "mes,vendas\njan,10",
                }
            ],
            "attachments": [
                {
                    "id": "att-1",
                    "name": "vendas.csv",
                    "mimeType": "text/csv",
                    "sizeBytes": 20,
                    "extractedText": "mes,vendas\njan,10",
                    "processingStatus": "ready",
                }
            ],
            "limits": {
                "maxInputBytes": 1_000_000,
                "maxRows": 10_000,
                "maxPngBytes": 2_000_000,
            },
        }
    )

    assert request.locale == "pt-BR"
    assert request.attachments[0].mime_type == "text/csv"
    assert request.limits.max_png_bytes == 2_000_000


def test_plot_run_response_accepts_ready_envelope() -> None:
    response = PlotRunResponse.model_validate(
        {
            "status": "ready",
            "message": "Grafico gerado.",
            "title": "Vendas por mes",
            "png_base64": "iVBORw0KGgo=",
            "mime_type": "image/png",
            "width": 1200,
            "height": 800,
            "size_bytes": 123456,
            "plot": {
                "chartType": "bar",
                "x": "mes",
                "y": "vendas",
                "series": ["vendas"],
                "rationale": "Mes categorico e vendas numericas.",
            },
            "dataset": {
                "sourceType": "attachment",
                "attachmentId": "att-1",
                "attachmentName": "vendas.csv",
                "rowCount": 2,
                "columnCount": 2,
            },
        }
    )

    assert response.status == "ready"
    assert response.plot is not None
    assert response.plot.chart_type == "bar"
    assert response.dataset is not None
    assert response.dataset.source_type == "attachment"


def test_plot_run_response_accepts_error_envelope() -> None:
    response = PlotRunResponse.model_validate(
        {
            "status": "error",
            "message": "Preciso de dados tabulares.",
            "error": {
                "code": "NO_DATA",
                "cause": "No tabular data found.",
                "recoverable": True,
                "clarificationPrompt": "Envie uma tabela ou CSV.",
            },
        }
    )

    assert response.status == "error"
    assert response.error is not None
    assert response.error.code == "NO_DATA"
    assert response.error.clarification_prompt == "Envie uma tabela ou CSV."


def test_plot_error_rejects_unknown_code() -> None:
    with pytest.raises(ValidationError):
        PlotError.model_validate(
            {
                "code": "BAD_CODE",
                "cause": "Invalid.",
                "recoverable": True,
            }
        )
