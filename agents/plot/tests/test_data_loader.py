import pytest

from plot.contracts import PlotRunRequest
from plot.data_loader import PlotDataError, load_dataframe


def _request(prompt: str, attachments: list[dict] | None = None) -> PlotRunRequest:
    return PlotRunRequest.model_validate(
        {
            "request_id": "req-1",
            "chat_id": "chat-1",
            "user_id": "user-1",
            "prompt": prompt,
            "attachments": attachments or [],
            "limits": {
                "maxInputBytes": 1_000_000,
                "maxRows": 10_000,
                "maxPngBytes": 2_000_000,
            },
        }
    )


def _attachment(
    attachment_id: str,
    name: str,
    extracted_text: str,
    processing_status: str = "ready",
) -> dict:
    return {
        "id": attachment_id,
        "name": name,
        "mimeType": "text/csv",
        "sizeBytes": len(extracted_text),
        "extractedText": extracted_text,
        "processingStatus": processing_status,
    }


def test_load_dataframe_parses_pasted_csv() -> None:
    loaded = load_dataframe(_request("Plot this:\nmonth,sales\njan,10\nfeb,20"))

    assert loaded.source_type == "message_text"
    assert loaded.dataframe.to_dict("records") == [
        {"month": "jan", "sales": 10},
        {"month": "feb", "sales": 20},
    ]


def test_load_dataframe_parses_markdown_table() -> None:
    loaded = load_dataframe(
        _request(
            """
            | month | sales |
            | --- | ---: |
            | jan | 10 |
            | feb | 20 |
            """
        )
    )

    assert loaded.source_type == "message_text"
    assert list(loaded.dataframe.columns) == ["month", "sales"]
    assert loaded.dataframe.to_dict("records") == [
        {"month": "jan", "sales": 10},
        {"month": "feb", "sales": 20},
    ]


def test_load_dataframe_parses_json_array_of_objects() -> None:
    loaded = load_dataframe(
        _request('Please chart [{"month":"jan","sales":10},{"month":"feb","sales":20}]')
    )

    assert loaded.source_type == "message_text"
    assert loaded.dataframe.to_dict("records") == [
        {"month": "jan", "sales": 10},
        {"month": "feb", "sales": 20},
    ]


def test_load_dataframe_uses_referenced_attachment() -> None:
    loaded = load_dataframe(
        _request(
            "Plot vendas.csv",
            [
                _attachment("att-sales", "vendas.csv", "month,sales\njan,10\nfeb,20"),
                _attachment("att-costs", "custos.csv", "month,cost\njan,3\nfeb,4"),
            ],
        )
    )

    assert loaded.source_type == "attachment"
    assert loaded.attachment_id == "att-sales"
    assert loaded.attachment_name == "vendas.csv"
    assert loaded.dataframe.to_dict("records") == [
        {"month": "jan", "sales": 10},
        {"month": "feb", "sales": 20},
    ]


def test_load_dataframe_raises_ambiguous_data_for_multiple_eligible_attachments() -> None:
    with pytest.raises(PlotDataError) as exc_info:
        load_dataframe(
            _request(
                "Plot the attached data",
                [
                    _attachment("att-sales", "vendas.csv", "month,sales\njan,10"),
                    _attachment("att-costs", "custos.csv", "month,cost\njan,3"),
                ],
            )
        )

    assert exc_info.value.error.code == "AMBIGUOUS_DATA"
    assert exc_info.value.error.recoverable is True


def test_load_dataframe_raises_no_data_for_empty_prompt_and_no_eligible_attachment() -> None:
    with pytest.raises(PlotDataError) as exc_info:
        load_dataframe(
            _request(
                "Plot something",
                [_attachment("att-1", "bad.csv", "month,sales\njan,10", "error")],
            )
        )

    assert exc_info.value.error.code == "NO_DATA"
    assert exc_info.value.error.recoverable is True


def test_load_dataframe_rejects_bullet_point_data_without_numeric_columns() -> None:
    # LLM-formatted bullet points must not be misidentified as inline CSV.
    # Each line has commas but no actual numeric column after CSV parsing.
    prompt = (
        "Generate a bar chart with:\n"
        "- Notebook: 2022=520, 2023=680\n"
        "- Smartphone: 2022=910, 2023=1050\n"
        "- Tablet: 2022=280, 2023=310\n"
    )
    with pytest.raises(PlotDataError) as exc_info:
        load_dataframe(_request(prompt))

    assert exc_info.value.error.code == "NO_DATA"


def test_load_dataframe_uses_attachment_when_prompt_has_no_numeric_inline_data() -> None:
    # Synthetic project-source attachment must be used when inline parsing yields no numeric data.
    prompt = (
        "Generate a grouped bar chart comparing sales of 2022 and 2023 per product.\n"
        "- Notebook: 2022=520, 2023=680\n"
    )
    result = load_dataframe(
        _request(
            prompt,
            [_attachment("project-source-vendas.csv", "vendas.csv", "Produto,Vendas 2022,Vendas 2023\nNotebook,520,680\nSmartphone,910,1050")],
        )
    )

    assert result.source_type == "attachment"
    assert list(result.dataframe.columns) == ["Produto", "Vendas 2022", "Vendas 2023"]
