# Tasks: Plot Multi-Series Support

**Branch:** `fix/plot-multi-series`  
**Status:** Ready to implement

---

## T1 — Melhorar `_mentioned_columns()` com match parcial por tokens

**What:** Substituir o match exato do nome de coluna normalizado por match parcial baseado em tokens significativos (≥ 4 chars).

**Where:** `agents/plot/planner.py` — função `_mentioned_columns()`

**Reuses:** Padrão `_normalize()` existente. `re.findall(r"[a-z0-9]+", ...)` já usado na função.

**Done when:**
- `_mentioned_columns("comparar brasil e estados unidos", ["Brasil (PIB trilhões USD)", "Estados Unidos (PIB trilhões USD)", "Ano"])` retorna as duas colunas de PIB
- Tokens curtos (< 4 chars) não geram false positives

**Tests:** `test_planner.py` — casos de match parcial por token (R-07)

**Gate:** `cd agents && python -m pytest plot/tests/test_planner.py -x -q`

---

## T2 — Atualizar `_is_ambiguous()` com nova regra de dimensão

**What:** Remover `len(numeric_columns) > 1` como critério. Ambiguidade = múltiplos candidatos a eixo X sem menção explícita.

**Where:** `agents/plot/planner.py` — função `_is_ambiguous()`

**Depends on:** T1 (a nova regra usa `mentioned_columns` para checar dimensões mencionadas)

**Done when:**
- CSV com 1 coluna de data + 2 colunas numéricas → não é ambíguo
- CSV com 2 colunas de data + 2 colunas numéricas + sem menção → é ambíguo
- CSV com 2 colunas de data + 2 colunas numéricas + uma data mencionada → não é ambíguo

**Tests:** `test_planner.py` — casos da nova regra (R-08)

**Gate:** `cd agents && python -m pytest plot/tests/test_planner.py -x -q`

---

## T3 — Adicionar `_select_series()` e atualizar `plan_plot()`

**What:**
1. Nova função `_select_series()` que retorna todas as colunas numéricas mencionadas, ou todas as disponíveis se nenhuma mencionada.
2. Atualizar `plan_plot()` para usar `series = _select_series(...)`.
3. Adicionar guard para pie/donut com `len(series) > 1` → erro `UNSUPPORTED_DATA`.
4. `spec.y` continua sendo `series[0]` para compatibilidade.

**Where:** `agents/plot/planner.py`

**Depends on:** T1, T2

**Done when:**
- `plan_plot()` com PIB CSV e prompt "comparar brasil e estados unidos" retorna `series` com 2 colunas
- `plan_plot()` para pie com 2 numéricas levanta `PlotPlanningError(UNSUPPORTED_DATA)`
- `spec.y == spec.series[0]` em todos os casos

**Tests:** `test_planner.py` — cenários multi-séries (R-06), erro pie (R-05), compatibilidade série única

**Gate:** `cd agents && python -m pytest plot/tests/test_planner.py -x -q`

---

## T4 — Renderer: line multi-séries (R-01)

**What:** Atualizar branch `line` em `_draw_plot()` para iterar sobre `spec.series`, plotar uma linha por coluna com `label=col`, e chamar `ax.legend()` quando `len(series) > 1`.

**Where:** `agents/plot/renderer.py` — `_draw_plot()`, branch `line`

**Done when:**
- DataFrame com `Ano`, `Brasil`, `EUA` → PNG com 2 linhas e legenda
- DataFrame com `Ano`, `Vendas` (série única) → comportamento igual ao atual (sem legenda)

**Tests:** `test_renderer.py` — line single-series (regressão) + line multi-series

**Gate:** `cd agents && python -m pytest plot/tests/test_renderer.py -x -q`

---

## T5 — Renderer: bar grouped (R-02)

**What:** Atualizar branch `bar` para usar `numpy.arange` + offset de barras quando `len(series) > 1`.

**Where:** `agents/plot/renderer.py` — `_draw_plot()`, branch `bar`

**Done when:**
- DataFrame com `Pais`, `2023`, `2024` → PNG com barras agrupadas e legenda
- DataFrame com `Pais`, `Vendas` (série única) → comportamento igual ao atual

**Tests:** `test_renderer.py` — bar single-series (regressão) + bar grouped

**Gate:** `cd agents && python -m pytest plot/tests/test_renderer.py -x -q`

---

## T6 — Renderer: scatter multi-séries (R-03)

**What:** Atualizar branch `scatter` para iterar sobre `spec.series` (excluindo o eixo X), usando `ax.scatter` com `label=col` por série.

**Where:** `agents/plot/renderer.py` — `_draw_plot()`, branch `scatter`

**Done when:**
- DataFrame com `X`, `Y1`, `Y2` → PNG com 2 conjuntos de pontos e legenda
- DataFrame com `X`, `Y` (série única) → comportamento igual ao atual

**Tests:** `test_renderer.py` — scatter single-series (regressão) + scatter multi-series

**Gate:** `cd agents && python -m pytest plot/tests/test_renderer.py -x -q`

---

## T7 — Renderer: histogram sobreposição (R-04)

**What:** Atualizar branch `histogram` para iterar sobre `spec.series`, usando `alpha=0.6` quando `len(series) > 1`.

**Where:** `agents/plot/renderer.py` — `_draw_plot()`, branch `histogram`

**Done when:**
- DataFrame com `A`, `B` (duas distribuições) → PNG com histogramas sobrepostos, alpha=0.6, legenda
- DataFrame com `A` (única) → comportamento igual ao atual (sem legenda, alpha=1.0)

**Tests:** `test_renderer.py` — histogram single-series (regressão) + histogram overlaid

**Gate:** `cd agents && python -m pytest plot/tests/test_renderer.py -x -q`

---

## T8 — Gate final: todos os testes passando

**What:** Rodar a suite completa de testes Python e confirmar que nenhuma regressão foi introduzida.

**Depends on:** T1–T7

**Done when:** Todos os testes passam sem falhas.

**Gate:** `cd agents && python -m pytest -x -q`

---

## Ordem de execução

```
T1 → T2 → T3   (planner, sequencial — cada um depende do anterior)
T4, T5, T6, T7  (renderer, paralelos — cada branch é independente)
T8              (gate final)
```
