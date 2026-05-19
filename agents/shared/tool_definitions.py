TOOL_USE_GUIDANCE = (
    "Use tools only when they materially improve the answer.\n\n"
    "Chart analysis:\n"
    "- Use analyze_plot when the user sends a chart image and asks about its content, data, or trends.\n"
    "- Do not use analyze_plot to generate new charts — use generate_plot for that.\n"
    "- When the user sends an image for analysis, call analyze_plot ONLY. "
    "Do NOT call web_search alongside analyze_plot — the chart is the data source, not the web.\n\n"
    "Metabase tools:\n"
    "- Use search_metabase, list_dashboards, list_cards, or list_databases when you do not know an id.\n"
    "- For dashboards, call get_dashboard with a real id from Metabase.\n"
    "- For cards/questions, call get_card.\n"
    "- For data tables from SQL, use list_databases then preview_metabase_query.\n"
    "- Do not invent ids.\n"
    "- Do not create, edit, or add anything in Metabase.\n"
    "- If Metabase is not configured, tell the user to open Configurações > Conectores."
)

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
    {
        "type": "function",
        "function": {
            "name": "search_metabase",
            "description": "Search Metabase items by name (dashboards, cards, collections, databases). Use to discover items when you do not know the id.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string", "description": "Search term"}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_dashboards",
            "description": "List all Metabase dashboards visible to the current API key. Use when you do not know the dashboard id.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_cards",
            "description": "List Metabase cards/questions visible to the current API key.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_databases",
            "description": "List Metabase databases visible to the current API key. Use to discover database ids for SQL queries.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_dashboard",
            "description": "Return an embeddable Metabase dashboard by id. Use list_dashboards first if you do not know the id.",
            "parameters": {
                "type": "object",
                "properties": {
                    "dashboardId": {"type": "integer", "description": "Metabase dashboard id"},
                    "dashboardName": {"type": "string"},
                    "filters": {"type": "object", "description": "Optional dashboard filter values"},
                },
                "required": ["dashboardId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_card",
            "description": "Fetch a Metabase card/question by id.",
            "parameters": {
                "type": "object",
                "properties": {"cardId": {"type": "integer", "description": "Metabase card id"}},
                "required": ["cardId"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "preview_metabase_query",
            "description": "Execute SQL against a Metabase database and return the result rows. Use only for reading data.",
            "parameters": {
                "type": "object",
                "properties": {
                    "databaseId": {"type": "integer", "description": "Metabase database id"},
                    "sql": {"type": "string", "description": "SQL query to execute"},
                },
                "required": ["databaseId", "sql"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_plot",
            "description": (
                "Analyze a chart or graph image sent by the user. "
                "Use when the user sends a chart image and asks for analysis, "
                "data interpretation, trends, values, or insights from the chart. "
                "Do NOT use for generating new charts — use generate_plot for that."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "user_question": {
                        "type": "string",
                        "description": "The user's question about the chart.",
                    },
                },
                "required": ["user_question"],
            },
        },
    },
]
