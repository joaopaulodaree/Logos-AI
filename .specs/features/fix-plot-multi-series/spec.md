# Fix: Plot Multi-Series Support

**Branch:** `fix/plot-multi-series`  
**Date:** 2026-05-19  
**Status:** Specified

---

## Problem

O agente de geração de gráficos (`plot/`) só renderiza **uma série por gráfico**. Quando o usuário pede comparação entre duas ou mais colunas numéricas (ex: PIB Brasil vs EUA ao longo do tempo), o agente silenciosamente descarta todas as séries exceto a primeira.

Dois pontos de falha identificados no código:

1. **`planner.py`** — `_select_columns()` sempre retorna um único `y` via `_first()`. O campo `series` em `PlotSpec` é sempre inicializado com `[y]` (um elemento). Nunca há seleção de múltiplas séries.
2. **`renderer.py`** — `_draw_plot()` ignora completamente `spec.series`; só lê `spec.y` para renderizar uma linha/barra/ponto.

Adicionalmente, `_mentioned_columns()` exige match exato do nome da coluna normalizado, o que falha para colunas com nomes longos (ex: `"Brasil (PIB trilhões USD)"` não é detectada quando o usuário escreve "brasil").

---

## Requirements

### R-01 — Line: múltiplas linhas com legenda
Quando `chart_type = "line"` e `series` contém mais de uma coluna, o renderer deve desenhar uma linha por coluna, com marcadores, e exibir legenda.

### R-02 — Bar: grouped bars
Quando `chart_type = "bar"` e `series` contém mais de uma coluna, o renderer deve desenhar barras agrupadas (side-by-side) por categoria, com legenda.

### R-03 — Scatter: múltiplos conjuntos de pontos
Quando `chart_type = "scatter"` e `series` contém mais de uma coluna numérica para o eixo Y, o renderer deve plotar cada conjunto com cor/marcador distinto e exibir legenda.

### R-04 — Histogram: sobreposição semi-transparente
Quando `chart_type = "histogram"` e `series` contém mais de uma coluna, o renderer deve sobrepor as distribuições com `alpha=0.6` e exibir legenda.

### R-05 — Pie/Donut: erro explícito
Quando `chart_type in {"pie", "donut"}` e `series` contém mais de uma coluna, o planner deve retornar erro `UNSUPPORTED_DATA` com mensagem orientando o usuário a escolher outro tipo de gráfico.

### R-06 — Planner: seleção de múltiplas séries
`plan_plot()` deve popular `series` com **todas** as colunas numéricas mencionadas no prompt. Se nenhuma coluna numérica for mencionada, deve incluir **todas** as colunas numéricas disponíveis.

### R-07 — Planner: match parcial por tokens
`_mentioned_columns()` deve detectar colunas cujo nome **contenha** algum dos tokens do prompt normalizado (não apenas match exato). Ex: "brasil" deve casar com `"Brasil (PIB trilhões USD)"`.

### R-08 — Planner: nova regra de ambiguidade
`_is_ambiguous()` só deve retornar `True` quando houver **mais de um candidato a eixo X** (colunas de dimensão — data/categórica) e nenhum for mencionado no prompt. A quantidade de colunas numéricas deixa de ser critério de ambiguidade.

### R-09 — Planner: `y` aponta para a primeira série
Para manter compatibilidade com o `PlotSpec.y` existente, `plan_plot()` deve definir `spec.y` como a primeira coluna de `series`.

### R-10 — Testes: cobertura de cenários multi-séries
Cada caso de chart type multi-séries (R-01 a R-05) deve ter ao menos um teste unitário cobrindo o comportamento esperado. R-07 e R-08 devem ter testes no `test_planner.py`.

---

## Out of Scope

- Stacked bar charts (pode ser adicionado futuramente)
- Séries em eixo Y secundário (dual-axis)
- LLM como forma de seleção de séries (mantém abordagem determinística)
- Mudança no `PlotSpec` JSON serializado (campo `series` já existe no contrato)
