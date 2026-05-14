from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import pandas as pd

from plot_service.contracts import PlotSpec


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
        x = _category_column(dataframe, spec.x)
        y = _numeric_column(dataframe, spec.y, exclude={x})
        ax.bar(dataframe[x].astype(str), dataframe[y])
        _apply_axis_labels(ax, x, y)
        ax.tick_params(axis="x", rotation=30)
        return

    if chart_type == "line":
        x = _column(dataframe, spec.x) if spec.x else dataframe.index
        y = _numeric_column(dataframe, spec.y)
        ax.plot(dataframe[x] if isinstance(x, str) else x, dataframe[y], marker="o")
        _apply_axis_labels(ax, x if isinstance(x, str) else "index", y)
        ax.tick_params(axis="x", rotation=30)
        return

    if chart_type == "scatter":
        x = _numeric_column(dataframe, spec.x)
        y = _numeric_column(dataframe, spec.y, exclude={x})
        ax.scatter(dataframe[x], dataframe[y])
        _apply_axis_labels(ax, x, y)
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
        value = _numeric_column(dataframe, spec.x or spec.y)
        ax.hist(dataframe[value].dropna(), bins="auto", edgecolor="black")
        ax.set_xlabel(value)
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
