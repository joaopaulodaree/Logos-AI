TOOL_USE_GUIDANCE = "Use tools only when they materially improve the answer."

CHAT_TOOL_DEFINITIONS: list[dict] = [
    {
        "type": "function",
        "function": {
            "name": "generate_plot",
            "description": "Generate one static PNG plot from tabular data in the current chat.",
            "parameters": {
                "type": "object",
                "properties": {
                    "userRequest": {"type": "string"},
                    "targetAttachmentId": {"type": "string"},
                },
                "required": ["userRequest"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": "Search the public web for current or external information.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}, "count": {"type": "number"}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_extract",
            "description": "Extract readable text from one public HTTP(S) URL.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}, "maxChars": {"type": "number"}},
                "required": ["url"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "Get current weather for a location.",
            "parameters": {
                "type": "object",
                "properties": {"location": {"type": "string"}},
                "required": ["location"],
            },
        },
    },
]
