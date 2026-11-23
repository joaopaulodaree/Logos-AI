TOOL_USE_GUIDANCE = (
    "You have access to tools. Call a tool ONLY when the user message explicitly requires it.\n\n"
    "DO NOT call any tool for:\n"
    "- Greetings, small talk, or conversational messages (e.g. 'hello', 'bom dia', 'how are you', 'testing').\n"
    "- Questions you can answer accurately from your training data alone.\n"
    "- Short or ambiguous messages that do not mention a specific action, location, URL, or dataset.\n"
    "When in doubt, respond in plain text without calling any tool.\n\n"
    "WHEN to call a tool:\n"
    "- create_plan: user asks to create a plan, roadmap, checklist, or step-by-step guide — regardless of whether a file is attached. "
    "Triggers: 'planeje', 'monte um planejamento', 'crie um roteiro', 'monte as etapas', 'quais são os passos para', "
    "'me dê um passo a passo', 'liste as etapas', 'como fazer', 'make a plan', 'create a roadmap'. "
    "Use create_plan even when the user mentions a file (e.g. 'monte um planejamento de análises para este CSV'). "
    "The distinction: create_plan = user wants a WORKFLOW or SEQUENCE OF STEPS; "
    "analyze_spreadsheet = user wants ANSWERS FROM THE DATA (totals, trends, statistics). "
    "Call create_plan ONCE and pass the user's full message as the query. Do NOT call create_plan more than once per message.\n"
    "- web_search: user explicitly asks to search the web, or needs current/real-time information that no other tool provides. "
    "Never call it when the user asks not to search, when the data is already in the message, "
    "or before generate_plot, get_weather or create_plan.\n"
    "- web_extract: user provides a URL and asks to read or summarise it.\n"
    "- get_weather: user asks for current weather in a specific location. ALWAYS use it instead of web_search for weather.\n"
    "- generate_plot: user asks to generate a chart. Call it directly and rewrite the data from the message "
    "as a Markdown table inside userRequest, even when the user wrote it as running text.\n"
    "- analyze_plot: user sends a generic chart image (bar, line, pie, scatter, etc.) and asks about its content, data, or trends. "
    "Call analyze_plot ONLY — do NOT combine with web_search.\n"
    "- analyze_stock_chart: user sends a stock market chart image (candlestick, OHLC, price chart) and asks for technical analysis, "
    "trend interpretation, support/resistance, patterns, or volatility. "
    "Call analyze_stock_chart ONLY — do NOT combine with web_search.\n"
    "- analyze_spreadsheet: user sends a spreadsheet (.xlsx, .xls, .csv) and asks DATA QUESTIONS — totals, averages, statistics, comparisons, or summaries of the actual values. "
    "Do NOT use for planning or workflow requests, even if a file is attached. "
    "Call analyze_spreadsheet ONLY — do NOT combine with web_search.\n"
    "- analyze_pdf: user sends a PDF file and asks questions about its content. "
    "Call analyze_pdf ONLY — do NOT combine with web_search.\n"
    "- Metabase tools: user asks for dashboard, card, or database data from Metabase. "
    "Use search_metabase / list_* to discover ids before calling get_dashboard or get_card. "
    "Do not invent ids. Do not create or edit anything. "
    "If Metabase is not configured, tell the user to open Configurações > Conectores.\n"
    "- read_project_source: use quando o usuário pedir para analisar, referenciar ou usar um arquivo do projeto. "
    "Você pode chamar esta tool múltiplas vezes para ler fontes diferentes. "
    "Só chame read_project_source se há fontes de projeto disponíveis no contexto.\n"
    "IMPORTANTE — imagens de projeto: quando as fontes do projeto contêm imagens (tipo image/*), "
    "chame read_project_source para cada imagem ANTES de chamar analyze_plot. "
    "Depois de ler todas as imagens necessárias, chame analyze_plot UMA ÚNICA VEZ com todas elas juntas."
)

CHAT_TOOL_DEFINITIONS: list[dict] = [
    {
        "type": "function",
        "function": {
            "name": "create_plan",
            "description": (
                "Create a structured action plan with clear, numbered steps for complex tasks, projects, or trips. "
                "Use when the user asks to plan, create a roadmap, list the steps for something, or build a checklist. "
                "Pass the user's full message as the query. "
                "Do NOT use for simple questions or tasks you can answer directly."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The user's full request describing what they want to plan.",
                    }
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_plot",
            "description": "Generate one static PNG plot from tabular data in the current chat.",
            "parameters": {
                "type": "object",
                "properties": {
                    "userRequest": {
                        "type": "string",
                        "description": (
                            "What to plot, followed by the data as a Markdown table "
                            "(header row, separator row and one line per record)."
                        ),
                    },
                    # Opcional: alguns modelos enviam null quando nao ha anexo,
                    # e provedores com validacao estrita rejeitam a chamada.
                    "targetAttachmentId": {"type": ["string", "null"]},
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
                "Analyze a generic chart or graph image (bar, line, pie, scatter, histogram, area, etc.) sent by the user. "
                "Use when the user sends a chart image and asks for analysis, "
                "data interpretation, trends, values, or insights from the chart. "
                "Do NOT use for stock market / candlestick charts — use analyze_stock_chart for those. "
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
    {
        "type": "function",
        "function": {
            "name": "analyze_stock_chart",
            "description": (
                "Analyze a stock market chart image (candlestick, OHLC, price chart) sent by the user. "
                "Use when the user sends a stock chart and asks about price movements, trends, "
                "support and resistance zones, volatility, technical patterns, or short/medium-term outlook. "
                "Returns a structured technical interpretation. "
                "Does NOT provide definitive buy/sell recommendations. "
                "Do NOT use for generic charts (bar, pie, line, etc.) — use analyze_plot for those."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "user_question": {
                        "type": "string",
                        "description": "The user's question about the stock market chart.",
                    },
                },
                "required": ["user_question"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_project_source",
            "description": (
                "Lê o conteúdo completo de uma fonte do projeto pelo seu ID. "
                "Use quando o usuário pedir para analisar, referenciar ou usar um arquivo do projeto. "
                "Você pode chamar esta tool múltiplas vezes para ler fontes diferentes."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "source_id": {
                        "type": "string",
                        "description": "ID da fonte a ser lida (campo 'id' listado nas fontes do projeto)",
                    }
                },
                "required": ["source_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_spreadsheet",
            "description": (
                "Analisa uma planilha (.xlsx ou .csv) e responde perguntas sobre seus dados em linguagem natural. "
                "Suporta soma, média, mínimo, máximo, contagem e percentual. "
                "Se nenhuma pergunta específica for feita, retorna um resumo automático da planilha com sugestões."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "userQuestion": {
                        "type": "string",
                        "description": "Pergunta do usuário sobre os dados da planilha (pode ser vazia para resumo automático)"
                    },
                    "target": {
                        "type": "object",
                        "description": "Metadados e conteúdo do arquivo",
                        "properties": {
                            "attachmentId": {"type": "string"},
                            "originalName": {"type": "string"},
                            "mimeType": {"type": "string"},
                            "messageId": {"type": ["string", "null"]},
                            "base64Content": {"type": "string"}
                        },
                        "required": ["attachmentId", "originalName", "mimeType", "base64Content"]
                    }
                },
                "required": ["userQuestion", "target"]
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_pdf",
            "description": (
                "Analyze a PDF document and answer questions about its content. "
                "Returns a response with cited excerpts showing which parts of the "
                "document the answer came from. "
                "Call analyze_pdf ONLY when the user has uploaded a PDF and asks "
                "about its content — do NOT combine with web_search."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "user_question": {
                        "type": "string",
                        "description": "The user's question about the PDF content.",
                    },
                },
                "required": ["user_question"],
            },
        },
    },
]
