# Fix: Plot Multi-Series Support

**Branch:** `fix/plot-multi-series`
**Date:** 2026-05-19
**Status:** Implemented — 192/192 tests passing

---

## Problem

O agente de geração de gráficos (`plot/`) só renderizava **uma série por gráfico**. O campo `series` em `PlotSpec` existia mas era ignorado pelo renderer e hardcodado como `[y]` no planner.

Dois pontos de falha:
1. **`planner.py`** — `_select_columns()` retorna único `y`; `plan_plot()` hardcodeia `series = [y]`
2. **`renderer.py`** — `_draw_plot()` ignora `spec.series`; só lê `spec.y`

Adicionalmente, `_mentioned_columns()` exigia match exato do nome normalizado, falhando para colunas com nomes longos como `"Brasil (PIB trilhões USD)"`.

---

## Requirements

### R-01 — Line: múltiplas linhas com legenda
Quando `chart_type = "line"` e `series` tem > 1 coluna, renderer desenha uma linha por coluna com legenda.

### R-02 — Bar: grouped bars
Quando `chart_type = "bar"` e `series` tem > 1 coluna, renderer desenha barras agrupadas (side-by-side) com legenda.

### R-03 — Scatter: múltiplos conjuntos de pontos
Quando `chart_type = "scatter"` e `series` tem > 1 coluna Y, renderer plota cada conjunto com cor distinto e legenda.

### R-04 — Histogram: sobreposição semi-transparente
Quando `chart_type = "histogram"` e `series` tem > 1 coluna, renderer sobrepõe as distribuições com `alpha=0.6` e legenda.

### R-05 — Pie/Donut: erro explícito
Quando `chart_type in {"pie", "donut"}` e `series` tem > 1 coluna → erro `UNSUPPORTED_DATA`.

### R-06 — Planner: seleção de múltiplas séries
`plan_plot()` popula `series` com todas as colunas numéricas mencionadas, ou todas disponíveis como fallback.

### R-07 — Planner: match parcial por tokens
`_mentioned_columns()` usa tokens significativos (≥ 4 chars) em vez de match exato.

### R-08 — Planner: nova regra de ambiguidade
`_is_ambiguous()` só dispara quando há > 1 candidato a eixo X (dimensão), não quando há > 1 numérica.

### R-09 — Planner: `y` aponta para a primeira série
`spec.y = series[0]` para compatibilidade com testes e modo LLM existentes.

### R-10 — Testes: cobertura de cenários multi-séries
Cada caso (R-01 a R-05, R-07, R-08) tem ao menos um teste unitário. Total: +39 novos testes.

---

## Out of Scope

- Stacked bar charts
- Séries em eixo Y secundário (dual-axis)
- LLM como forma de seleção de séries
