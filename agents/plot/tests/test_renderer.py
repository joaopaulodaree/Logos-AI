import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import pytest

from plot.contracts import PlotSpec
from plot.renderer import RenderedPlot, _draw_plot, render_plot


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


@pytest.fixture
def multi_series_data() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "month": ["Jan", "Feb", "Mar", "Apr"],
            "sales": [10, 24, 18, 30],
            "profit": [3, 8, 5, 12],
            "expenses": [7, 16, 13, 18],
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


# ---------------------------------------------------------------------------
# T4 — Line multi-series
# ---------------------------------------------------------------------------


def test_line_single_series_produces_valid_png(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="line", x="month", y="sales", series=["sales"])

    rendered = render_plot(chart_data, spec, title="line single")

    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.size_bytes > len(PNG_MAGIC)


def test_line_single_series_draws_one_line(chart_data: pd.DataFrame) -> None:
    """Single series must produce exactly one line on the axes."""
    spec = PlotSpec(chartType="line", x="month", y="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert len(ax.lines) == 1
    plt.close(fig)


def test_line_multi_series_draws_two_lines(multi_series_data: pd.DataFrame) -> None:
    """Two series must produce exactly two lines on the axes."""
    spec = PlotSpec(chartType="line", x="month", y="sales", series=["sales", "profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert len(ax.lines) == 2
    plt.close(fig)


def test_line_multi_series_adds_legend(multi_series_data: pd.DataFrame) -> None:
    """Multi-series line chart must have a legend."""
    spec = PlotSpec(chartType="line", x="month", y="sales", series=["sales", "profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert ax.get_legend() is not None
    plt.close(fig)


def test_line_single_series_no_legend(chart_data: pd.DataFrame) -> None:
    """Single series line chart must NOT have a legend."""
    spec = PlotSpec(chartType="line", x="month", y="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert ax.get_legend() is None
    plt.close(fig)


def test_line_multi_series_three_columns(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(
        chartType="line",
        x="month",
        y="sales",
        series=["sales", "profit", "expenses"],
    )
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert len(ax.lines) == 3
    plt.close(fig)


# ---------------------------------------------------------------------------
# T5 — Bar grouped multi-series
# ---------------------------------------------------------------------------


def test_bar_single_series_produces_valid_png(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="bar", x="month", y="sales", series=["sales"])

    rendered = render_plot(chart_data, spec, title="bar single")

    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.size_bytes > len(PNG_MAGIC)


def test_bar_single_series_draws_n_bars(chart_data: pd.DataFrame) -> None:
    """Single series bar draws one bar per category (4 rows → 4 bars)."""
    spec = PlotSpec(chartType="bar", x="month", y="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert len(ax.patches) == 4
    plt.close(fig)


def test_bar_multi_series_draws_grouped_bars(multi_series_data: pd.DataFrame) -> None:
    """Two series with 4 categories → 8 bars total."""
    spec = PlotSpec(chartType="bar", x="month", y="sales", series=["sales", "profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert len(ax.patches) == 8
    plt.close(fig)


def test_bar_multi_series_adds_legend(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="bar", x="month", y="sales", series=["sales", "profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert ax.get_legend() is not None
    plt.close(fig)


def test_bar_single_series_no_legend(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="bar", x="month", y="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert ax.get_legend() is None
    plt.close(fig)


def test_bar_multi_series_three_columns(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(
        chartType="bar",
        x="month",
        y="sales",
        series=["sales", "profit", "expenses"],
    )
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    # 3 series × 4 categories = 12 bars
    assert len(ax.patches) == 12
    plt.close(fig)


# ---------------------------------------------------------------------------
# T6 — Scatter multi-series
# ---------------------------------------------------------------------------


def test_scatter_single_series_produces_valid_png(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="scatter", x="sales", y="profit", series=["profit"])

    rendered = render_plot(chart_data, spec, title="scatter single")

    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.size_bytes > len(PNG_MAGIC)


def test_scatter_single_series_draws_one_collection(chart_data: pd.DataFrame) -> None:
    """Single scatter series → exactly one PathCollection on the axes."""
    spec = PlotSpec(chartType="scatter", x="sales", y="profit", series=["profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert len(ax.collections) == 1
    plt.close(fig)


def test_scatter_multi_series_draws_two_collections(multi_series_data: pd.DataFrame) -> None:
    """Two y-series → two PathCollections on the axes."""
    spec = PlotSpec(chartType="scatter", x="sales", y="profit", series=["profit", "expenses"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert len(ax.collections) == 2
    plt.close(fig)


def test_scatter_multi_series_adds_legend(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="scatter", x="sales", y="profit", series=["profit", "expenses"])
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert ax.get_legend() is not None
    plt.close(fig)


def test_scatter_single_series_no_legend(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="scatter", x="sales", y="profit", series=["profit"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert ax.get_legend() is None
    plt.close(fig)


# ---------------------------------------------------------------------------
# T7 — Histogram overlaid multi-series
# ---------------------------------------------------------------------------


def test_histogram_single_series_produces_valid_png(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="histogram", x="sales", series=["sales"])

    rendered = render_plot(chart_data, spec, title="histogram single")

    assert rendered.png.startswith(PNG_MAGIC)
    assert rendered.size_bytes > len(PNG_MAGIC)


def test_histogram_single_series_has_patches(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="histogram", x="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert len(ax.patches) > 0
    plt.close(fig)


def test_histogram_multi_series_adds_legend(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(
        chartType="histogram",
        x="sales",
        y="profit",
        series=["sales", "profit"],
    )
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert ax.get_legend() is not None
    plt.close(fig)


def test_histogram_single_series_no_legend(chart_data: pd.DataFrame) -> None:
    spec = PlotSpec(chartType="histogram", x="sales", series=["sales"])
    fig, ax = plt.subplots()
    _draw_plot(ax, chart_data, spec)
    assert ax.get_legend() is None
    plt.close(fig)


def test_histogram_multi_series_more_patches_than_single(multi_series_data: pd.DataFrame) -> None:
    """Overlaid histograms produce more patches than a single series."""
    spec_single = PlotSpec(chartType="histogram", x="sales", series=["sales"])
    spec_multi = PlotSpec(
        chartType="histogram",
        x="sales",
        series=["sales", "profit"],
    )
    fig1, ax1 = plt.subplots()
    _draw_plot(ax1, multi_series_data, spec_single)
    single_patches = len(ax1.patches)
    plt.close(fig1)

    fig2, ax2 = plt.subplots()
    _draw_plot(ax2, multi_series_data, spec_multi)
    multi_patches = len(ax2.patches)
    plt.close(fig2)

    assert multi_patches > single_patches


def test_histogram_multi_series_three_columns(multi_series_data: pd.DataFrame) -> None:
    spec = PlotSpec(
        chartType="histogram",
        x="sales",
        series=["sales", "profit", "expenses"],
    )
    fig, ax = plt.subplots()
    _draw_plot(ax, multi_series_data, spec)
    assert ax.get_legend() is not None
    plt.close(fig)
