# Tasks: Stock Chart Analysis Agent

**Feature:** stock-chart-analysis-agent  
**Branch:** feature/stock-chart-analysis-agent  
**Updated:** 2026-05-19

---

## Task Summary

| # | Task | Status | Files |
|---|------|--------|-------|
| T1 | Create module skeleton | ✅ Done | `stock_chart_analysis/__init__.py`, `tests/__init__.py` |
| T2 | Implement contracts | ✅ Done | `stock_chart_analysis/contracts.py` |
| T3 | Write failing tests (TDD red) | ✅ Done | `tests/test_contracts.py`, `tests/test_service.py` |
| T4 | Implement service | ✅ Done | `stock_chart_analysis/service.py` |
| T5 | Add FastAPI endpoint | ✅ Done | `app.py` |
| T6 | Add coordinator routing | ✅ Done | `coordinator/agent.py` |
| T7 | Add tool definition | ✅ Done | `shared/tool_definitions.py` |
| T8 | Update chat agent | ✅ Done | `chat/agent.py` |
| T9 | Update pyproject.toml testpaths | ✅ Done | `pyproject.toml` |
| T10 | Run full test suite | ✅ Done | — |
| T11 | Write spec/design/tasks docs | ✅ Done | `.specs/features/stock-chart-analysis-agent/` |
| T12 | Update STATE.md with AD-033 | ✅ Done | `.specs/project/STATE.md` |

---

## Task Details

### T1 — Module skeleton
- `agents/stock_chart_analysis/__init__.py` (empty)
- `agents/stock_chart_analysis/tests/__init__.py` (empty)

### T2 — Contracts
Models: `StockChartTarget`, `StockChartInput`, `StockChartOutput`, `StockChartRunRequest`, `StockChartRunResponse`.  
All use `AliasedModel` (camelCase aliases via `to_camel`).  
`StockChartOutput` has 9 structured fields for the analysis sections.

### T3 — Tests (TDD)
18 tests written before implementation.  
`test_contracts.py`: 7 tests — camelCase aliases, optional fields, default lists/confidence, model_dump keys.  
`test_service.py`: 11 tests — confidence normalization, fallback, LLM parse, code-fence parse, exception handling, vision guard, risk_notes invariant.

### T4 — Service
`_build_system_prompt()`: stock-market specialist persona, 9-section JSON schema, "analyze ONLY visible elements", no buy/sell, bilingual.  
`_analyze_with_llm()`: ensures `riskNotes` is never empty on success.  
`run_stock_chart_analysis_agent()`: public entry, handles missing config and exceptions.

### T5 — Endpoint
`POST /agents/stock-chart-analysis/run` in `app.py`.  
Same pattern as `plot-analysis/run`: override extraction, response_model_by_alias, logging.

### T6 — Coordinator
New `elif tool == "analyze_stock_chart":` block in `run_coordinator()`.  
Extracts base64 from tool_params, builds `StockChartTarget`, calls service.

### T7 — Tool definition
Added `analyze_stock_chart` to `CHAT_TOOL_DEFINITIONS`.  
Updated `TOOL_USE_GUIDANCE` to distinguish `analyze_plot` (generic) vs `analyze_stock_chart` (stock market).

### T8 — Chat agent
Three changes:
1. Image-detection system hint: routes candlestick/OHLC → `analyze_stock_chart`.
2. `_build_coordinator_request`: includes `analyze_stock_chart` in image-injection condition.
3. Post-tool image stripping: includes `analyze_stock_chart` alongside `analyze_plot`.
Added stock-market keywords to `_TOOL_INTENT_HINTS`.

### T9 — pyproject.toml
Added `"stock_chart_analysis/tests"` to `testpaths`.

### T10 — Test gate
152/152 tests pass (18 new + 134 pre-existing).

---

## Gate

```bash
cd agents && .venv/bin/pytest --tb=short -q
# Expected: 152 passed
```
