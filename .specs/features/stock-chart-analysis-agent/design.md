# Design: Stock Chart Analysis Agent

**Feature:** stock-chart-analysis-agent  
**Updated:** 2026-05-19

---

## Architecture

Follows the exact same pattern as `plot_analysis/`:

```
Chat (SSE)
  └─ chat/agent.py          ← detects image, calls analyze_stock_chart tool
       └─ coordinator/agent.py  ← routes analyze_stock_chart → run_stock_chart_analysis_agent
            └─ stock_chart_analysis/service.py  ← calls LLM vision API
                 └─ stock_chart_analysis/contracts.py  ← Pydantic models

FastAPI (direct)
  └─ app.py  POST /agents/stock-chart-analysis/run
       └─ stock_chart_analysis/service.py
```

---

## Module: `agents/stock_chart_analysis/`

### `contracts.py`

| Model | Purpose |
|-------|---------|
| `StockChartTarget` | Image metadata + base64 content |
| `StockChartInput` | user_question + target |
| `StockChartOutput` | Structured analysis result (9 sections) |
| `StockChartRunRequest` | Top-level request (requestId, input, ai_provider, ai_config) |
| `StockChartRunResponse` | Wraps StockChartOutput |

All models use `AliasedModel` (camelCase via `to_camel` alias_generator).

### `service.py`

Key functions:

| Function | Description |
|----------|-------------|
| `_normalize_confidence(raw)` | Maps unrecognised strings to "low" |
| `_supports_vision(config)` | Heuristic: Groq requires explicit vision hint in model name |
| `_fallback_output(target)` | Returns `success=False` when no provider configured |
| `_build_system_prompt()` | Technical analyst prompt — stock-market-specific, no buy/sell recs |
| `_analyze_with_llm(...)` | Builds data URL, calls LLM, parses 9-section JSON, ensures riskNotes |
| `run_stock_chart_analysis_agent(...)` | Public entry point; handles exceptions gracefully |

---

## Prompt Design

The system prompt instructs the model to:
1. Behave as a technical chart analyst.
2. Analyze ONLY visible elements.
3. Return a fixed JSON schema (9 sections).
4. Never hallucinate hidden data.
5. Always include risk/disclaimer notes.
6. Never make definitive investment recommendations.
7. Respond in the same language as the user.

`temperature=0.1` — keeps analysis consistent and reduces hallucination.

---

## Coordinator Integration

New `elif tool == "analyze_stock_chart":` branch in `run_coordinator()`:
- Extracts `base64Content` from `tool_params` (injected by chat agent).
- Builds `StockChartTarget` from attachment metadata.
- Calls `run_stock_chart_analysis_agent()`.

---

## Chat Agent Integration

Three touch points in `chat/agent.py`:

1. **System hint** — when image detected: guides LLM to use `analyze_stock_chart` for candlestick/OHLC and `analyze_plot` for generic charts.
2. **`_build_coordinator_request`** — `analyze_stock_chart` is included alongside `analyze_plot` in the condition that injects base64 image data into `tool_params`.
3. **Post-tool image stripping** — after `analyze_stock_chart` completes, image parts are stripped from model messages to avoid re-sending large payloads.

---

## Tool Definition (`shared/tool_definitions.py`)

```python
{
    "type": "function",
    "function": {
        "name": "analyze_stock_chart",
        "description": "Analyze a stock market chart image (candlestick, OHLC, price chart)...",
        "parameters": {
            "type": "object",
            "properties": {
                "user_question": {"type": "string"}
            },
            "required": ["user_question"]
        }
    }
}
```

`TOOL_USE_GUIDANCE` updated to describe when to use each analysis tool.

---

## Decision: Separate tool from `analyze_plot`

`analyze_stock_chart` is a distinct tool (not an extension of `analyze_plot`) because:
- Different JSON schema (9 stock-specific sections vs. generic chart fields).
- Different system prompt (technical analyst role vs. data visualization expert).
- Allows the LLM to differentiate chart types by name, improving routing accuracy.
- Keeps each tool focused and independently testable.
