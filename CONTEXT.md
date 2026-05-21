# Logos AI — Domain Glossary

## Thinking Panel

A collapsible UI element attached to an assistant message that displays the sequence of **Agent Steps** the AI performed while generating that response. Appears **above** the message text.

- **During streaming**: expanded automatically, shows steps arriving in real time.
- **After streaming completes**: collapses automatically into a compact chip.
- **When loaded from history**: always starts collapsed.

The user can expand/collapse the panel manually at any time.

## Agent Step

A single tool call executed by the LLM during a response. Captured from the AG-UI events `TOOL_CALL_START` → `TOOL_CALL_END` pair. Each step has:
- `toolCallId` — unique ID from the LLM
- `toolName` — canonical tool name (e.g. `web_search`, `generate_plot`)
- `status` — `running` | `done` | `error`
- `startedAt` — timestamp when `TOOL_CALL_START` was received
- `duration` — milliseconds between start and end (only when `done`)

## Activity Status

A transient text label shown in the chat input area **during** streaming (e.g. "Pesquisando na web…"). Separate from the Thinking Panel — this disappears when streaming ends. Already implemented.

## AG-UI Event Stream

The SSE (Server-Sent Events) stream emitted by the Python chat agent over `/agents/chat/run`. Events relevant to the Thinking Panel: `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, `TOOL_CALL_RESULT`.

## Coordinator

The Python component (`agents/coordinator/agent.py`) that receives a tool call from the LLM, interprets intent, and delegates to a specialist agent (web, plot, weather, etc.). Internal to the Python service — does **not** emit AG-UI events of its own.
