# Feature Spec: Stock Chart Analysis Agent

**Feature ID:** stock-chart-analysis-agent  
**Created:** 2026-05-19  
**Status:** Implemented  
**Branch:** feature/stock-chart-analysis-agent

---

## Overview

A new specialist agent that receives a stock market chart image and returns a structured technical interpretation of the chart's visual content. The agent must not give definitive financial advice.

---

## Requirements

### Functional

| ID | Requirement |
|----|-------------|
| SC-01 | Agent accepts a stock market chart image as input (base64-encoded, any common MIME type). |
| SC-02 | Agent returns a structured analysis covering: general overview, trend direction, upward movements, downward movements, support/resistance zones, volatility, technical patterns, risk notes, and a final summary. |
| SC-03 | Agent analyzes ONLY what is visible in the chart. It must not hallucinate ticker names, exact prices, volume, indicators, or timeframes unless they are visible in the image. |
| SC-04 | If a chart element is not visible, the agent explicitly states it cannot determine it. |
| SC-05 | Agent always includes at least one risk/uncertainty note in the response. |
| SC-06 | Agent must NOT make definitive buy, sell, or hold recommendations. |
| SC-07 | Agent responds in the same language as the user's question. |
| SC-08 | Agent handles vision-incapable models gracefully (returns `success=false` with guidance). |
| SC-09 | Agent handles no-provider-configured state gracefully (returns `success=false` without crash). |
| SC-10 | Agent handles LLM exceptions gracefully (returns `success=false` without re-raising). |

### Integration

| ID | Requirement |
|----|-------------|
| SC-11 | New FastAPI endpoint `POST /agents/stock-chart-analysis/run` registered in `app.py`. |
| SC-12 | Coordinator routes `analyze_stock_chart` tool to the new agent. |
| SC-13 | Chat agent recognises `analyze_stock_chart` as a tool (OpenAI function-calling schema). |
| SC-14 | Chat agent strips the base64 image from model messages after `analyze_stock_chart` completes (same as `analyze_plot`). |
| SC-15 | Chat agent system hint guides the LLM to use `analyze_stock_chart` for candlestick/OHLC charts and `analyze_plot` for generic charts. |

### Non-functional

| ID | Requirement |
|----|-------------|
| SC-16 | All new code follows existing camelCase alias pattern via Pydantic `alias_generator`. |
| SC-17 | Minimum 18 new pytest tests covering contracts and service. |
| SC-18 | Full test suite passes after implementation (no regressions). |

---

## Out of Scope

- Real-time market data integration.
- Ticker identification or price lookup.
- Direct financial recommendations.
- Frontend UI changes (agent is accessible via existing chat interface through the tool).

---

## Response Structure

```json
{
  "overview": "...",
  "trend": "upward | downward | sideways | unclear",
  "upwardMovements": ["..."],
  "downwardMovements": ["..."],
  "supportResistance": ["..."],
  "volatilityAnalysis": "...",
  "patterns": ["..."],
  "riskNotes": ["...", "..."],
  "summary": "...",
  "confidence": "low | medium | high"
}
```

---

## Acceptance Criteria

- `POST /agents/stock-chart-analysis/run` returns `success=true` with structured analysis when a valid image is provided and a vision-capable model is configured.
- `analyze_stock_chart` tool is available in the chat agent and routes correctly through the coordinator.
- Response always includes at least one risk note.
- Response never contains "buy", "sell", or "hold" as definitive recommendations.
- All 152 pytest tests pass (18 new + 134 pre-existing).
