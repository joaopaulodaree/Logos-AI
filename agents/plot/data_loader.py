from __future__ import annotations

import json
import re
from dataclasses import dataclass
from io import StringIO
from typing import Literal

import pandas as pd

from plot.contracts import PlotAttachmentContext, PlotError, PlotRunRequest, SourceType


DataFormat = Literal["csv", "tsv", "markdown", "json"]


@dataclass(frozen=True)
class LoadedDataset:
    dataframe: pd.DataFrame
    source_type: SourceType
    attachment_id: str | None = None
    attachment_name: str | None = None


class PlotDataError(Exception):
    def __init__(self, error: PlotError) -> None:
        super().__init__(error.cause)
        self.error = error


def load_dataframe(request: PlotRunRequest) -> LoadedDataset:
    inline = _parse_text(request.prompt)
    print(
        f"[PLOT] load_dataframe: inline={'found' if inline is not None else 'none'}"
        f" attachments={len(request.attachments)}"
        f" prompt_preview={request.prompt[:200]!r}",
        flush=True,
    )
    if inline is not None:
        return LoadedDataset(dataframe=inline, source_type="message_text")

    eligible_attachments = [
        attachment
        for attachment in request.attachments
        if attachment.processing_status == "ready" and (attachment.extracted_text or "").strip()
    ]

    if not eligible_attachments:
        raise _no_data("No tabular data found in prompt or ready attachments.")

    referenced_attachments = _referenced_attachments(request.prompt, eligible_attachments)
    if len(referenced_attachments) > 1:
        raise _ambiguous_data("Prompt references multiple eligible attachments.")

    if len(referenced_attachments) == 1:
        return _load_attachment(referenced_attachments[0])

    if len(eligible_attachments) > 1:
        raise _ambiguous_data("Multiple ready attachments contain extracted text; specify which one to plot.")

    return _load_attachment(eligible_attachments[0])


def _load_attachment(attachment: PlotAttachmentContext) -> LoadedDataset:
    dataframe = _parse_text(attachment.extracted_text or "")
    if dataframe is None:
        raise _no_data(f"Attachment {attachment.name!r} does not contain supported tabular data.")

    return LoadedDataset(
        dataframe=dataframe,
        source_type="attachment",
        attachment_id=attachment.id,
        attachment_name=attachment.name,
    )


def _referenced_attachments(
    prompt: str, attachments: list[PlotAttachmentContext]
) -> list[PlotAttachmentContext]:
    prompt_normalized = prompt.casefold()
    referenced = []
    for attachment in attachments:
        identifiers = {attachment.id.casefold(), attachment.name.casefold()}
        name_stem = attachment.name.rsplit(".", 1)[0].casefold()
        if name_stem:
            identifiers.add(name_stem)

        if any(identifier and identifier in prompt_normalized for identifier in identifiers):
            referenced.append(attachment)

    return referenced


def _parse_text(text: str) -> pd.DataFrame | None:
    for parser in (_parse_json_array, _parse_markdown_table, _parse_tsv, _parse_csv):
        dataframe = parser(text)
        if _is_usable(dataframe):
            return dataframe

    return None


def _parse_json_array(text: str) -> pd.DataFrame | None:
    decoder = json.JSONDecoder()
    for match in re.finditer(r"\[", text):
        try:
            value, _ = decoder.raw_decode(text[match.start() :])
        except json.JSONDecodeError:
            continue

        if not isinstance(value, list) or not value or not all(isinstance(row, dict) for row in value):
            continue

        try:
            return pd.DataFrame(value)
        except ValueError:
            continue

    return None


def _parse_markdown_table(text: str) -> pd.DataFrame | None:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    for index in range(len(lines) - 1):
        if "|" not in lines[index] or not _is_markdown_separator(lines[index + 1]):
            continue

        headers = _split_markdown_row(lines[index])
        if len(headers) < 2:
            continue

        rows: list[list[str]] = []
        for line in lines[index + 2 :]:
            if "|" not in line:
                break
            cells = _split_markdown_row(line)
            if len(cells) != len(headers):
                break
            rows.append(cells)

        if rows:
            df = pd.DataFrame(rows, columns=headers)
            for col in df.columns:
                converted = pd.to_numeric(df[col], errors="coerce")
                if converted.notna().all():
                    df[col] = converted
            return df

    return None


def _is_markdown_separator(line: str) -> bool:
    cells = _split_markdown_row(line)
    return len(cells) >= 2 and all(re.fullmatch(r":?-{3,}:?", cell.strip()) for cell in cells)


def _split_markdown_row(line: str) -> list[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    return [cell.strip() for cell in stripped.split("|")]


def _parse_tsv(text: str) -> pd.DataFrame | None:
    return _parse_delimited_blocks(text, "\t")


def _parse_csv(text: str) -> pd.DataFrame | None:
    return _parse_delimited_blocks(text, ",")


def _parse_delimited_blocks(text: str, delimiter: str) -> pd.DataFrame | None:
    for block in _delimited_blocks(text, delimiter):
        try:
            dataframe = pd.read_csv(StringIO(block), sep=delimiter)
        except (pd.errors.ParserError, UnicodeDecodeError, ValueError):
            continue

        if _is_usable(dataframe):
            return dataframe

    return None


def _delimited_blocks(text: str, delimiter: str) -> list[str]:
    blocks: list[list[str]] = []
    current: list[str] = []

    for line in text.splitlines():
        stripped = line.strip()
        if stripped and delimiter in stripped:
            current.append(stripped)
            continue

        if current:
            blocks.append(current)
            current = []

    if current:
        blocks.append(current)

    return ["\n".join(block) for block in blocks if len(block) >= 2]


def _is_usable(dataframe: pd.DataFrame | None) -> bool:
    if dataframe is None or len(dataframe.index) < 1 or len(dataframe.columns) < 2:
        return False
    return any(pd.api.types.is_numeric_dtype(dataframe[col]) for col in dataframe.columns)


def _no_data(cause: str) -> PlotDataError:
    return PlotDataError(
        PlotError.model_validate(
            {
                "code": "NO_DATA",
                "cause": cause,
                "recoverable": True,
                "clarificationPrompt": "Paste CSV, TSV, a markdown table, JSON rows, or reference one attachment.",
            }
        )
    )


def _ambiguous_data(cause: str) -> PlotDataError:
    return PlotDataError(
        PlotError.model_validate(
            {
                "code": "AMBIGUOUS_DATA",
                "cause": cause,
                "recoverable": True,
                "clarificationPrompt": "Tell me which attachment should be used for the chart.",
            }
        )
    )
