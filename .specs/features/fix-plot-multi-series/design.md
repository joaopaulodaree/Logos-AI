# Design: Plot Multi-Series Support

---

## Arquivos afetados

| Arquivo | Tipo de mudança |
|---------|----------------|
| `agents/plot/planner.py` | Modificação — seleção multi-séries, match parcial, nova regra de ambiguidade |
| `agents/plot/renderer.py` | Modificação — renderização multi-séries por tipo |
| `agents/plot/tests/test_planner.py` | Modificação — novos testes R-06, R-07, R-08 |
| `agents/plot/tests/test_renderer.py` | Modificação — novos testes R-01 a R-05 |

`contracts.py` não é alterado — `PlotSpec.series: list[str] | None` já existe.

---

## planner.py — Mudanças

### 1. `_mentioned_columns()` — match parcial por tokens (R-07)

**Antes:** busca match exato do nome normalizado da coluna no prompt.

**Depois:** para cada coluna, divide o nome normalizado em tokens (palavras); considera "mencionada" se qualquer token com ≥ 4 caracteres aparecer no prompt.

```python
def _mentioned_columns(prompt: str, columns: list[str]) -> list[str]:
    prompt_words = set(re.findall(r"[a-z0-9]+", prompt))
    mentioned: list[str] = []
    for column in columns:
        tokens = set(re.findall(r"[a-z0-9]+", _normalize(column)))
        significant = {t for t in tokens if len(t) >= 4}
        if significant and significant & prompt_words:
            mentioned.append(column)
    return mentioned
```

Threshold de 4 caracteres evita matches espúrios em preposições e artigos curtos.

### 2. `_is_ambiguous()` — nova regra (R-08)

**Antes:** ambíguo quando `len(dimension_columns) > 1 AND len(numeric_columns) > 1 AND not mentioned`.

**Depois:** ambíguo **apenas** quando há mais de um candidato a eixo X e nenhum é mencionado.

```python
def _is_ambiguous(
    mentioned_columns: list[str],
    numeric_columns: list[str],
    categorical_columns: list[str],
    date_columns: list[str],
) -> bool:
    dimension_columns = categorical_columns + date_columns
    mentioned_dimensions = [c for c in mentioned_columns if c in dimension_columns]
    return len(dimension_columns) > 1 and not mentioned_dimensions
```

### 3. `_select_series()` — nova função (R-06)

Seleciona todas as colunas numéricas relevantes para `series`.

```python
def _select_series(
    mentioned_columns: list[str],
    numeric_columns: list[str],
) -> list[str]:
    mentioned_numeric = [c for c in mentioned_columns if c in numeric_columns]
    return mentioned_numeric if mentioned_numeric else numeric_columns
```

### 4. `plan_plot()` — atualização (R-06, R-09)

```python
series = _select_series(mentioned_columns, numeric_columns)

# R-05: pie/donut não suportam multi-séries
if chart_type in {"pie", "donut"} and len(series) > 1:
    raise _planning_error(
        "UNSUPPORTED_DATA",
        "Pie/donut charts do not support multiple series.",
        "Escolha um tipo de gráfico diferente para comparar múltiplas séries, como linha ou barra.",
    )

x, y = _select_columns(chart_type, mentioned_columns, numeric_columns, categorical_columns, date_columns)
return PlotSpec(chartType=chart_type, x=x, y=y, series=series, rationale=rationale)
```

`_select_columns()` continua retornando um único `y` para manter compatibilidade. `series` é agora a fonte autoritativa para o renderer.

---

## renderer.py — Mudanças

### Padrão de renderização

Cada branch de `_draw_plot()` receberá uma versão "single-series" (comportamento atual) e uma "multi-series" que itera sobre `spec.series`.

Regra: se `len(series) == 1`, usa o caminho atual (sem legenda). Se `len(series) > 1`, usa o caminho multi-séries (com legenda).

### R-01 — Line multi-séries

```python
if chart_type == "line":
    x_col = _column(dataframe, spec.x) if spec.x else None
    x_data = dataframe[x_col] if x_col else dataframe.index
    series = spec.series or [spec.y]
    for col in series:
        ax.plot(x_data, dataframe[col], marker="o", label=col)
    if len(series) > 1:
        ax.legend()
    _apply_axis_labels(ax, x_col or "index", series[0])
    ax.tick_params(axis="x", rotation=30)
```

### R-02 — Bar grouped

```python
if chart_type == "bar":
    x_col = _category_column(dataframe, spec.x)
    series = spec.series or [spec.y]
    if len(series) == 1:
        ax.bar(dataframe[x_col].astype(str), dataframe[series[0]])
        _apply_axis_labels(ax, x_col, series[0])
    else:
        import numpy as np
        x_labels = dataframe[x_col].astype(str).tolist()
        n = len(series)
        x_pos = np.arange(len(x_labels))
        width = 0.8 / n
        for i, col in enumerate(series):
            offset = (i - n / 2 + 0.5) * width
            ax.bar(x_pos + offset, dataframe[col], width, label=col)
        ax.set_xticks(x_pos)
        ax.set_xticklabels(x_labels)
        ax.legend()
        _apply_axis_labels(ax, x_col, "")
    ax.tick_params(axis="x", rotation=30)
```

### R-03 — Scatter multi-séries

```python
if chart_type == "scatter":
    x_col = _numeric_column(dataframe, spec.x)
    series = spec.series or [spec.y]
    for col in series:
        if col != x_col:
            ax.scatter(dataframe[x_col], dataframe[col], label=col)
    if len(series) > 1:
        ax.legend()
    _apply_axis_labels(ax, x_col, series[0] if series else "")
```

### R-04 — Histogram sobreposição

```python
if chart_type == "histogram":
    series = spec.series or [spec.x or spec.y]
    alpha = 0.6 if len(series) > 1 else 1.0
    for col in series:
        ax.hist(dataframe[col].dropna(), bins="auto", edgecolor="black", alpha=alpha, label=col)
    if len(series) > 1:
        ax.legend()
    ax.set_xlabel(series[0])
    ax.set_ylabel("Frequency")
```

---

## Invariantes mantidos

- `PlotSpec.y` continua apontando para a primeira série (R-09) — compatibilidade com testes existentes e LLM mode.
- Modo LLM (`_make_llm_runner`) não é alterado — o LLM pode retornar `series` com múltiplas colunas e o renderer vai renderizá-las corretamente.
- Caminho determinístico sem LLM funciona para multi-séries sem dependência de API key.
