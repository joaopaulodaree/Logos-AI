import pandas as pd
import pytest

from plot_service.contracts import PlotSpec
from plot_service.plot_renderer import RenderedPlot, render_plot


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


@pytest.fixture
def chart_data() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "month": ["Jan", "Feb", "Mar", "Apr"],
            "sales": [10, 24, 18, 30],
            "profit": [3, 8, 5, 12],
        }
    )


@pytest.mark.parametrize(
    ("chart_type", "x", "y"),
    [
        ("bar", "month", "sales"),
        ("line", "month", "sales"),
        ("scatter", "sales", "profit"),
        ("pie", "month", "sales"),
        ("donut", "month", "sales"),
        ("histogram", "sales", None),
    ],
)
def test_render_plot_returns_png_for_chart_families(
    chart_data: pd.DataFrame,
    chart_type: str,
    x: str,
    y: str | None,
) -> None:
    spec = PlotSpec(chartType=chart_type, x=x, y=y)

    rendered = render_plot(chart_data, spec, title=f"{chart_type} chart")

    assert isinstance(rendered, RenderedPlot)
    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.width > 0
    assert rendered.height > 0
    assert rendered.size_bytes == len(rendered.png)
    assert rendered.size_bytes > len(PNG_MAGIC)


def test_render_plot_retries_smaller_output_to_respect_size_limit(
    chart_data: pd.DataFrame,
) -> None:
    spec = PlotSpec(chartType="bar", x="month", y="sales")

    rendered = render_plot(chart_data, spec, max_png_bytes=40_000)

    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.size_bytes <= 40_000


def test_render_plot_rejects_missing_required_numeric_column(
    chart_data: pd.DataFrame,
) -> None:
    spec = PlotSpec(chartType="scatter", x="month", y="profit")

    with pytest.raises(ValueError, match="numeric"):
        render_plot(chart_data, spec)
