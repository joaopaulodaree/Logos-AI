from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from plot.contracts import PlotSpec


@dataclass(frozen=True)
class RenderedPlot:
    png: bytes
    width: int
    height: int
    size_bytes: int


def render_plot(
    dataframe: pd.DataFrame,
    spec: PlotSpec,
    title: str | None = None,
    max_png_bytes: int = 2_000_000,
) -> RenderedPlot:
    if dataframe.empty:
        raise ValueError("dataframe must contain at least one row")
    if max_png_bytes <= 0:
        raise ValueError("max_png_bytes must be positive")

    presets = (
        ((8.0, 5.0), 150),
        ((6.4, 4.0), 120),
        ((5.2, 3.4), 100),
        ((4.2, 2.8), 80),
    )

    last_render: RenderedPlot | None = None
    for figsize, dpi in presets:
        fig, ax = plt.subplots(figsize=figsize, dpi=dpi)
        try:
            _draw_plot(ax, dataframe, spec)
            if title:
                ax.set_title(title)
            fig.tight_layout()

            output = BytesIO()
            fig.savefig(output, format="png", dpi=dpi, bbox_inches="tight")
            png = output.getvalue()
            width, height = _png_dimensions(png)
            rendered = RenderedPlot(
                png=png,
                width=width,
                height=height,
                size_bytes=len(png),
            )
            if rendered.size_bytes <= max_png_bytes:
                return rendered
            last_render = rendered
        finally:
            plt.close(fig)

    if last_render is None:
        raise ValueError("plot rendering failed")
    raise ValueError(
        f"rendered PNG exceeds max_png_bytes: {last_render.size_bytes} > {max_png_bytes}"
    )


def _draw_plot(ax: Any, dataframe: pd.DataFrame, spec: PlotSpec) -> None:
    chart_type = spec.chart_type

    if chart_type == "bar":
        x_col = _category_column(dataframe, spec.x)
        series = spec.series or [spec.y]
        if len(series) == 1:
            y_col = _numeric_column(dataframe, series[0], exclude={x_col})
            ax.bar(dataframe[x_col].astype(str), dataframe[y_col])
            _apply_axis_labels(ax, x_col, y_col)
        else:
            x_labels = dataframe[x_col].astype(str).tolist()
            n = len(series)
            x_pos = np.arange(len(x_labels))
            width = 0.8 / n
            for i, col in enumerate(series):
                offset = (i - n / 2 + 0.5) * width
                validated_col = _numeric_column(dataframe, col)
                ax.bar(x_pos + offset, dataframe[validated_col], width, label=col)
            ax.set_xticks(x_pos)
            ax.set_xticklabels(x_labels)
            ax.legend()
            _apply_axis_labels(ax, x_col, "")
        ax.tick_params(axis="x", rotation=30)
        return

    if chart_type == "line":
        x_col = _column(dataframe, spec.x) if spec.x else None
        x_data = dataframe[x_col] if x_col else dataframe.index
        series = spec.series or [spec.y]
        for col in series:
            y_col = _numeric_column(dataframe, col)
            ax.plot(x_data, dataframe[y_col], marker="o", label=col)
        if len(series) > 1:
            ax.legend()
        _apply_axis_labels(ax, x_col or "index", series[0])
        ax.tick_params(axis="x", rotation=30)
        return

    if chart_type == "scatter":
        x_col = _numeric_column(dataframe, spec.x)
        series = spec.series or [spec.y]
        y_series = [col for col in series if col != x_col]
        if not y_series:
            y_series = [_numeric_column(dataframe, spec.y, exclude={x_col})]
        for col in y_series:
            validated_col = _numeric_column(dataframe, col)
            ax.scatter(dataframe[x_col], dataframe[validated_col], label=col)
        if len(y_series) > 1:
            ax.legend()
        _apply_axis_labels(ax, x_col, y_series[0])
        return

    if chart_type in {"pie", "donut"}:
        labels = _category_column(dataframe, spec.x)
        values = _numeric_column(dataframe, spec.y, exclude={labels})
        wedges, _texts, autotexts = ax.pie(
            dataframe[values],
            labels=dataframe[labels].astype(str),
            autopct="%1.1f%%",
            startangle=90,
        )
        for autotext in autotexts:
            autotext.set_fontsize(8)
        if chart_type == "donut":
            centre_circle = plt.Circle((0, 0), 0.55, fc="white")
            ax.add_artist(centre_circle)
        ax.axis("equal")
        ax.set_xlabel(labels)
        ax.set_ylabel(values)
        return

    if chart_type == "histogram":
        series = spec.series or [spec.x or spec.y]
        alpha = 0.6 if len(series) > 1 else 1.0
        for col in series:
            value = _numeric_column(dataframe, col)
            ax.hist(dataframe[value].dropna(), bins="auto", edgecolor="black", alpha=alpha, label=col)
        if len(series) > 1:
            ax.legend()
        ax.set_xlabel(" / ".join(series) if len(series) > 1 else series[0])
        ax.set_ylabel("Frequency")
        return

    raise ValueError(f"unsupported chart_type: {chart_type}")


def _apply_axis_labels(ax: Any, x: str, y: str) -> None:
    ax.set_xlabel(x)
    ax.set_ylabel(y)


def _column(dataframe: pd.DataFrame, requested: str | None) -> str:
    if requested is None:
        raise ValueError("column is required")
    if requested not in dataframe.columns:
        raise ValueError(f"missing column: {requested}")
    return requested


def _numeric_column(
    dataframe: pd.DataFrame,
    requested: str | None,
    exclude: set[str] | None = None,
) -> str:
    exclude = exclude or set()
    if requested is not None:
        column = _column(dataframe, requested)
        if not pd.api.types.is_numeric_dtype(dataframe[column]):
            raise ValueError(f"column must be numeric: {column}")
        return column

    numeric_columns = [
        column
        for column in dataframe.columns
        if column not in exclude and pd.api.types.is_numeric_dtype(dataframe[column])
    ]
    if not numeric_columns:
        raise ValueError("no numeric column available")
    return numeric_columns[0]


def _category_column(dataframe: pd.DataFrame, requested: str | None) -> str:
    if requested is not None:
        return _column(dataframe, requested)

    non_numeric_columns = [
        column
        for column in dataframe.columns
        if not pd.api.types.is_numeric_dtype(dataframe[column])
    ]
    if non_numeric_columns:
        return non_numeric_columns[0]
    if len(dataframe.columns) > 0:
        return str(dataframe.columns[0])
    raise ValueError("no category column available")


def _png_dimensions(png: bytes) -> tuple[int, int]:
    png_magic = b"\x89PNG\r\n\x1a\n"
    if not png.startswith(png_magic):
        raise ValueError("renderer did not emit PNG bytes")
    width = int.from_bytes(png[16:20], "big")
    height = int.from_bytes(png[20:24], "big")
    return width, height
